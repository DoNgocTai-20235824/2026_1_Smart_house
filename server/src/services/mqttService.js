const mqtt = require('mqtt');
const Telemetry = require('../models/Telemetry');
const DeviceState = require('../models/DeviceState');

let client = null;
let ioRef = null;

function isValidTelemetry(data) {
  return (
    data &&
    typeof data.temp === 'number' && !Number.isNaN(data.temp) && data.temp >= -40 && data.temp <= 100 &&
    typeof data.humi === 'number' && !Number.isNaN(data.humi) && data.humi >= 0 && data.humi <= 100 &&
    typeof data.soil === 'number' && !Number.isNaN(data.soil) && data.soil >= 0 && data.soil <= 100
  );
}

function initMqtt(brokerUrl, io) {
  ioRef = io;
  client = mqtt.connect(brokerUrl, {
    clientId: `smartfarm-server-${Math.random().toString(16).slice(2, 8)}`,
    reconnectPeriod: 3000
  });

  client.on('connect', () => {
    console.log(`[MQTT] Server da ket noi Broker: ${brokerUrl}`);
    client.subscribe('smartfarm/+/telemetry', (err) => {
      if (err) {
        console.error('[MQTT] Loi subscribe:', err.message);
      } else {
        console.log('[MQTT] Dang lang nghe topic: smartfarm/+/telemetry');
      }
    });
  });

  client.on('message', async (topic, messageBuffer) => {
    try {
      const parts = topic.split('/');
      const topicDeviceId = parts[1] || 'esp32-farm-01';
      const payload = JSON.parse(messageBuffer.toString('utf8'));
      const deviceId = payload.deviceId || topicDeviceId;

      // Nguyên tắc mục 3.4.4.3: Kiểm tra tính hợp lệ dữ liệu trước khi ghi vào DB
      if (!isValidTelemetry(payload)) {
        console.warn('[MQTT] Du lieu khong hop le, bo qua:', payload);
        return;
      }

      const record = await Telemetry.create({
        deviceId,
        temp: payload.temp,
        humi: payload.humi,
        soil: payload.soil,
        fan: Boolean(payload.fan),
        pump: Boolean(payload.pump),
        mode: payload.mode === 'manual' ? 'manual' : 'auto',
        timestamp: payload.ts ? new Date(payload.ts) : new Date()
      });

      await DeviceState.findOneAndUpdate(
        { deviceId },
        {
          $set: {
            fan: record.fan,
            pump: record.pump,
            mode: record.mode,
            lastSeen: record.timestamp
          }
        },
        { upsert: true, new: true }
      );

      // Đẩy dữ liệu thời gian thực tới nhóm trình duyệt quan tâm thiết bị này (mục 3.3.5)
      if (ioRef) {
        ioRef.to(deviceId).emit('telemetry', record);
      }
    } catch (err) {
      console.error('[MQTT] Loi xu ly ban tin:', err.message);
    }
  });

  client.on('error', (err) => {
    console.error('[MQTT] Loi ket noi Broker:', err.message);
  });

  return client;
}

function publishControl(deviceId, { mode, fan, pump }) {
  if (!client || !client.connected) return false;
  const topic = `smartfarm/${deviceId}/control`;
  const payload = JSON.stringify({ mode, fan, pump });
  client.publish(topic, payload, { qos: 1 });
  console.log(`[MQTT] Publish -> ${topic}: ${payload}`);
  return true;
}

function publishSetting(deviceId, { temp_threshold, soil_threshold }) {
  if (!client || !client.connected) return false;
  const topic = `smartfarm/${deviceId}/setting`;
  const payload = JSON.stringify({ temp_threshold, soil_threshold });
  client.publish(topic, payload, { qos: 1 });
  console.log(`[MQTT] Publish -> ${topic}: ${payload}`);
  return true;
}

function isMqttConnected() {
  return Boolean(client && client.connected);
}

module.exports = {
  initMqtt,
  publishControl,
  publishSetting,
  isMqttConnected
};
