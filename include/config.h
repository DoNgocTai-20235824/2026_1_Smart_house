#ifndef CONFIG_H
#define CONFIG_H

// ==========================================
// 1. CẤU HÌNH WI-FI
// ==========================================
#define WIFI_SSID       "Embedded Lab"
#define WIFI_PASSWORD   "ptitlab@123"

// ==========================================
// 2. CẤU HÌNH MQTT BROKER (Chạy trên PC)
// ==========================================
#define MQTT_SERVER     "192.168.1.100"   // Thay bằng IP LAN của PC chạy Mosquitto Broker
#define MQTT_PORT       1883
#define DEVICE_ID       "esp32-farm-01"

// Các topic MQTT theo chuẩn phân cấp (mục 3.2.7 & 3.4.4.3)
#define TOPIC_TELEMETRY "smartfarm/esp32-farm-01/telemetry"
#define TOPIC_CONTROL   "smartfarm/esp32-farm-01/control"
#define TOPIC_SETTING   "smartfarm/esp32-farm-01/setting"

// ==========================================
// 3. CẤU HÌNH REST API SERVER (PC hoặc Cloudflare)
// ==========================================
// Ví dụ LAN: "http://192.168.1.100:3000"
// Ví dụ Cloudflare Tunnel: "https://iot-api.yourdomain.com"
#define SERVER_BASE_URL "http://192.168.1.100:3000"

// ==========================================
// 4. SƠ ĐỒ CHÂN PHẦN CỨNG (GPIO)
// ==========================================
#define DHT11_PIN       4
#define SOIL_PIN        34
#define PIN_PUMP        26
#define PIN_FAN         25

#define LCD_ADDR        0x27
#define LCD_COLS        16
#define LCD_ROWS        2

#endif
