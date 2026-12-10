const mongoose = require('mongoose');

async function connectDB(mongoUri) {
  try {
    await mongoose.connect(mongoUri);
    console.log('[DB] Da ket noi MongoDB thanh cong');
  } catch (err) {
    console.error('[DB] Loi ket noi MongoDB:', err.message);
    process.exit(1);
  }
}

module.exports = { connectDB };
