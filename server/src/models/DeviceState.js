const mongoose = require('mongoose');

const deviceStateSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true, unique: true },
    mode: { type: String, enum: ['auto', 'manual'], default: 'auto' },
    fan: { type: Boolean, default: false },
    pump: { type: Boolean, default: false },
    temp_threshold: { type: Number, default: 33, min: 0, max: 60 },
    soil_threshold: { type: Number, default: 40, min: 0, max: 100 },
    lastSeen: { type: Date, default: Date.now }
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model('DeviceState', deviceStateSchema);
