require('dotenv').config();
const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const { connectDB } = require('./config/db');
const { initMqtt } = require('./services/mqttService');
const apiRoutes = require('./routes/api');

const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smartfarm';
const MQTT_BROKER_URL = process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883';

async function bootstrap() {
  await connectDB(MONGO_URI);

  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST', 'PUT'] }
  });

  app.set('io', io);
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Phục vụ giao diện Dashboard (HTML/CSS/JS)
  const publicDir = path.join(__dirname, '../public');
  const devDashboardDir = path.join(__dirname, '../../dashboard');
  const fs = require('fs');
  const staticDir = fs.existsSync(publicDir) ? publicDir : devDashboardDir;
  app.use(express.static(staticDir));

  // REST API endpoints
  app.use('/api', apiRoutes);

  // Socket.IO: Chia nhóm theo deviceId (mục 3.3.5)
  io.on('connection', (socket) => {
    const deviceId = socket.handshake.query.deviceId || 'esp32-farm-01';
    socket.join(deviceId);
    console.log(`[WS] Client ${socket.id} tham gia nhom thiet bi: ${deviceId}`);

    socket.on('disconnect', () => {
      console.log(`[WS] Client ${socket.id} da ngat ket noi`);
    });
  });

  // Kết nối MQTT Broker
  initMqtt(MQTT_BROKER_URL, io);

  server.listen(PORT, () => {
    console.log(`[Server] Dang chay tai http://localhost:${PORT}`);
  });
}

bootstrap();
