# SmartFarm IoT — Kiến trúc MQTT Broker + Server API + MongoDB + Web Client

Dự án được tái cấu trúc từ mô hình Firebase sang kiến trúc **ESP32 ↔ MQTT Broker ↔ Server (Node.js) ↔ MongoDB ↔ Client (HTML/CSS/JS)** kết hợp **REST API**, áp dụng các kiến thức trong môn **IT4735 - IoT và Ứng dụng (Chương 3)**.

## 1. Kiến trúc hệ thống

- **Sensors → ESP32**: Đọc cảm biến DHT11 (`GPIO 4`), độ ẩm đất (`GPIO 34`), điều khiển Relay Quạt (`GPIO 25`), Bơm (`GPIO 26`) và hiển thị LCD I2C (`0x27`).
- **ESP32 ↔ MQTT Broker (PC)**: Giao tiếp 2 chiều qua **MQTT** (`PubSubClient` + `ArduinoJson`, cổng `1883`):
  - Publish telemetry: `smartfarm/esp32-farm-01/telemetry`
  - Subscribe điều khiển & ngưỡng: `smartfarm/esp32-farm-01/control`, `smartfarm/esp32-farm-01/setting`
- **ESP32 ↔ Server (REST API)**: Giao tiếp HTTP (`HTTPClient`) để đồng bộ cấu hình ban đầu (`GET /api/devices/esp32-farm-01/config`) và làm kênh dự phòng gửi telemetry (`POST /api/telemetry`) khi mất MQTT.
- **MQTT Broker ↔ Server ↔ MongoDB**: Server (`Node.js + Express + Mongoose`) nhận dữ liệu từ Broker, kiểm tra hợp lệ, lưu vào **MongoDB** (có composite index `(deviceId, timestamp)` và TTL index), đồng thời hỗ trợ truy vấn chuỗi thời gian (`from`, `to`, `limit`, `interval` downsampling, nạp theo lô `/batch`).
- **Client (HTML/CSS/JS) ↔ Server**: Giao diện `dashboard/` giao tiếp qua **REST API** (`fetch`) và **Socket.IO** thời gian thực.

## 2. Hướng dẫn chạy trên PC (Docker Compose)

1. Tạo file `.env` từ mẫu:
   ```bash
   cp .env.example .env
   ```
2. Khởi chạy toàn bộ hệ thống (Mosquitto MQTT Broker + MongoDB + Node.js Server):
   ```bash
   docker compose up -d --build
   ```
3. Truy cập Dashboard trên trình duyệt tại: `http://localhost:3000`
4. (Tùy chọn) Mở ra Internet qua **Cloudflare Tunnel** (`PC hoặc Cloudflare`):
   ```bash
   cloudflared tunnel --url http://localhost:3000
   ```

## 3. Cấu hình & Nạp code ESP32 (PlatformIO)

1. Mở file `include/config.h`, cập nhật `WIFI_SSID`, `WIFI_PASSWORD`, `MQTT_SERVER` (IP LAN của PC chạy Docker) và `SERVER_BASE_URL` (IP LAN hoặc domain Cloudflare).
2. Build & Upload bằng PlatformIO.

## 4. Kiểm thử API bằng Postman

Import file `postman/SmartFarm_API.postman_collection.json` vào Postman để kiểm thử toàn bộ REST API (`health`, `config`, `telemetry`, `batch`, `control`, `settings`).
