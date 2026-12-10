const express = require('express');
const Telemetry = require('../models/Telemetry');
const DeviceState = require('../models/DeviceState');
const { publishControl, publishSetting, isMqttConnected } = require('../services/mqttService');

const router = express.Router();

const DEFAULT_DEVICE_ID = 'esp32-farm-01';
const MAX_LIMIT = 5000;
const MAX_BATCH = 1000;
const MAX_RANGE_MS = 366 * 24 * 60 * 60 * 1000;

function getIntervalMs(interval) {
  switch (interval) {
    case '1m': return 60 * 1000;
    case '5m': return 5 * 60 * 1000;
    case '1h': return 60 * 60 * 1000;
    case '1d': return 24 * 60 * 60 * 1000;
    default: return null;
  }
}

// Health check
router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    mqttConnected: isMqttConnected(),
    timestamp: new Date().toISOString()
  });
});

// Lấy cấu hình & trạng thái hiện tại (ESP32 dùng qua REST API hoặc Dashboard lúc khởi động)
router.get('/devices/:deviceId/config', async (req, res) => {
  try {
    const deviceId = req.params.deviceId || DEFAULT_DEVICE_ID;
    let state = await DeviceState.findOne({ deviceId }).lean();
    if (!state) {
      state = await DeviceState.create({ deviceId });
    }
    res.json(state);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Nạp 1 bản ghi telemetry qua REST API (ESP32 fallback khi mất MQTT)
router.post('/telemetry', async (req, res) => {
  try {
    const { deviceId = DEFAULT_DEVICE_ID, temp, humi, soil, fan = false, pump = false, mode = 'auto', ts } = req.body;
    if (typeof temp !== 'number' || typeof humi !== 'number' || typeof soil !== 'number') {
      return res.status(400).json({ error: 'Thieu hoac sai dinh dang temp, humi, soil' });
    }

    const record = await Telemetry.create({
      deviceId,
      temp,
      humi,
      soil,
      fan: Boolean(fan),
      pump: Boolean(pump),
      mode: mode === 'manual' ? 'manual' : 'auto',
      timestamp: ts ? new Date(ts) : new Date()
    });

    await DeviceState.findOneAndUpdate(
      { deviceId },
      { $set: { fan: record.fan, pump: record.pump, mode: record.mode, lastSeen: record.timestamp } },
      { upsert: true }
    );

    const io = req.app.get('io');
    if (io) io.to(deviceId).emit('telemetry', record);

    res.status(201).json(record);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Nguyên tắc 3 (mục 3.3.4): Nạp dữ liệu theo lô (Batch ingest, giới hạn 1000 bản ghi)
router.post('/telemetry/batch', async (req, res) => {
  try {
    const items = Array.isArray(req.body) ? req.body : req.body.records;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Payload phai la mang ban ghi khong rong' });
    }
    if (items.length > MAX_BATCH) {
      return res.status(400).json({ error: `Vuot qua gioi han ${MAX_BATCH} ban ghi moi lo` });
    }

    const docs = items.map((item) => ({
      deviceId: item.deviceId || DEFAULT_DEVICE_ID,
      temp: Number(item.temp),
      humi: Number(item.humi),
      soil: Number(item.soil),
      fan: Boolean(item.fan),
      pump: Boolean(item.pump),
      mode: item.mode === 'manual' ? 'manual' : 'auto',
      timestamp: item.ts ? new Date(item.ts) : new Date()
    }));

    const inserted = await Telemetry.insertMany(docs, { ordered: false });
    res.status(201).json({ insertedCount: inserted.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Nguyên tắc 1 & 2 (mục 3.3.4): Truy vấn chuỗi thời gian có giới hạn cứng, phân trang keyset & downsampling
router.get('/telemetry', async (req, res) => {
  try {
    const deviceId = req.query.deviceId || DEFAULT_DEVICE_ID;
    const now = new Date();
    const to = req.query.to ? new Date(req.query.to) : now;
    const from = req.query.from ? new Date(req.query.from) : new Date(to.getTime() - 24 * 60 * 60 * 1000);

    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return res.status(400).json({ error: 'Tham so from/to khong hop le' });
    }
    if (to - from > MAX_RANGE_MS) {
      return res.status(400).json({ error: 'Khoang truy van toi da 366 ngay' });
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 200, 1), MAX_LIMIT);
    const intervalMs = getIntervalMs(req.query.interval);

    // Nếu có tham số interval -> Downsampling ở phía máy chủ (Nguyên tắc 2)
    if (intervalMs) {
      const aggregated = await Telemetry.aggregate([
        { $match: { deviceId, timestamp: { $gte: from, $lte: to } } },
        {
          $group: {
            _id: {
              $toDate: {
                $subtract: [
                  { $toLong: '$timestamp' },
                  { $mod: [{ $toLong: '$timestamp' }, intervalMs] }
                ]
              }
            },
            temp: { $avg: '$temp' },
            humi: { $avg: '$humi' },
            soil: { $avg: '$soil' },
            count: { $sum: 1 }
          }
        },
        { $sort: { _id: 1 } },
        { $limit: limit },
        {
          $project: {
            _id: 0,
            timestamp: '$_id',
            temp: { $round: ['$temp', 1] },
            humi: { $round: ['$humi', 1] },
            soil: { $round: ['$soil', 0] },
            count: 1
          }
        }
      ]);

      return res.json({ deviceId, interval: req.query.interval, data: aggregated });
    }

    // Phân trang theo con trỏ (keyset pagination) bằng cursor (timestamp ISO)
    const query = { deviceId, timestamp: { $gte: from, $lte: to } };
    if (req.query.cursor) {
      const cursorDate = new Date(req.query.cursor);
      if (!Number.isNaN(cursorDate.getTime())) {
        query.timestamp.$lt = cursorDate;
      }
    }

    const rows = await Telemetry.find(query)
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();

    const nextCursor = rows.length === limit ? rows[rows.length - 1].timestamp.toISOString() : null;
    res.json({
      deviceId,
      count: rows.length,
      nextCursor,
      data: rows.reverse()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Điều khiển thiết bị (Client -> Server -> MQTT Broker -> ESP32)
router.post('/devices/:deviceId/control', async (req, res) => {
  try {
    const deviceId = req.params.deviceId || DEFAULT_DEVICE_ID;
    const current = await DeviceState.findOne({ deviceId }).lean();

    const nextMode = req.body.mode !== undefined ? (req.body.mode === 'manual' ? 'manual' : 'auto') : (current?.mode || 'auto');
    const nextFan = req.body.fan !== undefined ? Boolean(req.body.fan) : Boolean(current?.fan);
    const nextPump = req.body.pump !== undefined ? Boolean(req.body.pump) : Boolean(current?.pump);

    const updated = await DeviceState.findOneAndUpdate(
      { deviceId },
      { $set: { mode: nextMode, fan: nextFan, pump: nextPump } },
      { upsert: true, new: true }
    ).lean();

    publishControl(deviceId, { mode: updated.mode, fan: updated.fan, pump: updated.pump });

    const io = req.app.get('io');
    if (io) io.to(deviceId).emit('control', updated);

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Cập nhật ngưỡng cài đặt (Client -> Server -> MQTT Broker -> ESP32)
router.put('/devices/:deviceId/settings', async (req, res) => {
  try {
    const deviceId = req.params.deviceId || DEFAULT_DEVICE_ID;
    const tempThreshold = Number(req.body.temp_threshold);
    const soilThreshold = Number(req.body.soil_threshold);

    if (Number.isNaN(tempThreshold) || Number.isNaN(soilThreshold)) {
      return res.status(400).json({ error: 'temp_threshold va soil_threshold phai la so' });
    }

    const updated = await DeviceState.findOneAndUpdate(
      { deviceId },
      { $set: { temp_threshold: tempThreshold, soil_threshold: soilThreshold } },
      { upsert: true, new: true }
    ).lean();

    publishSetting(deviceId, {
      temp_threshold: updated.temp_threshold,
      soil_threshold: updated.soil_threshold
    });

    const io = req.app.get('io');
    if (io) io.to(deviceId).emit('settings', updated);

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
