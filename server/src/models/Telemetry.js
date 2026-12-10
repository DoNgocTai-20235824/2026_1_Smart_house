const mongoose = require('mongoose');

// Schema dữ liệu chuỗi thời gian (Time-Series Telemetry) theo mục 3.3.4
const telemetrySchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true, trim: true },
    temp: { type: Number, required: true, min: -40, max: 100 },
    humi: { type: Number, required: true, min: 0, max: 100 },
    soil: { type: Number, required: true, min: 0, max: 100 },
    fan: { type: Boolean, default: false },
    pump: { type: Boolean, default: false },
    mode: { type: String, enum: ['auto', 'manual'], default: 'auto' },
    timestamp: { type: Date, default: Date.now, required: true }
  },
  { versionKey: false }
);

// Nguyên tắc 4 (mục 3.3.4): Chỉ số kết hợp trên cặp (deviceId, timestamp)
telemetrySchema.index({ deviceId: 1, timestamp: -1 });

// Chính sách lưu trữ (TTL Index - tự động xóa dữ liệu thô sau 30 ngày)
telemetrySchema.index({ timestamp: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

module.exports = mongoose.model('Telemetry', telemetrySchema);
