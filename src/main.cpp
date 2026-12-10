#include <Arduino.h>
#include <WiFi.h>
#include "config.h"
#include "dht11.h"
#include "soil.h"
#include "lcd.h"
#include "relay.h"
#include "mqtt_client.h"
#include "rest_client.h"

// Thời gian (ms)
#define SENSOR_READ_INTERVAL    1000    // Đọc cảm biến mỗi 1s
#define TELEMETRY_SEND_INTERVAL 3000    // Gửi dữ liệu mỗi 3s qua MQTT (hoặc REST fallback)
#define REST_SYNC_INTERVAL      30000   // Đồng bộ cấu hình qua REST API mỗi 30s
#define LCD_UPDATE_INTERVAL     500     // Cập nhật LCD mỗi 500ms

// Dữ liệu cảm biến
static float current_temp = 0.0f;
static float current_humi = 0.0f;
static int current_soil = 0;        // Giá trị ADC raw (0-4095)
static int current_soil_pct = 0;    // Độ ẩm đất quy đổi sang % (0-100)

// Trạng thái điều khiển & cài đặt
static bool pump_state = false;
static bool fan_state = false;
static char mode[10] = "auto";
static int temp_threshold = 33;
static int soil_threshold = 40;

// Timer
static unsigned long last_sensor_read = 0;
static unsigned long last_telemetry_send = 0;
static unsigned long last_rest_sync = 0;
static unsigned long last_lcd_update = 0;

// Callback khi nhận lệnh điều khiển qua MQTT
static void on_mqtt_control(const char* new_mode, bool new_fan, bool new_pump)
{
    strncpy(mode, new_mode, sizeof(mode) - 1);
    mode[sizeof(mode) - 1] = '\0';

    if (strcmp(mode, "manual") == 0)
    {
        fan_state = new_fan;
        pump_state = new_pump;
        relay_fan(fan_state);
        relay_pump(pump_state);
    }
    Serial.printf("[CTRL] Cap nhat: mode=%s, fan=%s, pump=%s\n",
                  mode, fan_state ? "ON" : "OFF", pump_state ? "ON" : "OFF");
}

// Callback khi nhận ngưỡng cài đặt mới qua MQTT
static void on_mqtt_setting(int new_temp_thres, int new_soil_thres)
{
    temp_threshold = new_temp_thres;
    soil_threshold = new_soil_thres;
    Serial.printf("[SET] Cap nhat nguong: temp=%d, soil=%d%%\n", temp_threshold, soil_threshold);
}

void setup()
{
    Serial.begin(115200);
    delay(500);

    // Khởi tạo phần cứng
    dht11_init();
    soil_init();
    relay_init();
    lcd_init();

    // Khởi tạo Wi-Fi & MQTT Client (mục 3.2.7)
    mqtt_init(on_mqtt_control, on_mqtt_setting);

    // Đồng bộ cấu hình ban đầu từ Server qua REST API (mục 3.2.5)
    rest_sync_config(mode, &fan_state, &pump_state, &temp_threshold, &soil_threshold);

    Serial.println("Smart Farm IoT (MQTT + REST API) initialized!");
}

void loop()
{
    unsigned long current_time = millis();

    // Duy trì kết nối & nhận bản tin MQTT
    mqtt_loop();

    // 1. Đọc dữ liệu từ cảm biến
    if (current_time - last_sensor_read >= SENSOR_READ_INTERVAL)
    {
        last_sensor_read = current_time;
        float t = 0, h = 0;
        dht11_read(&t, &h);
        if (!isnan(t) && !isnan(h))
        {
            current_temp = t;
            current_humi = h;
        }
        current_soil = soil_read();
        // Cảm biến đọc CAO khi KHÔ: 4095=khô(0%), 0=ướt(100%)
        current_soil_pct = constrain((int)((4095 - current_soil) * 100.0f / 4095.0f), 0, 100);

        // Logic tự động (nếu ở chế độ Auto)
        if (strcmp(mode, "auto") == 0)
        {
            fan_state = (current_temp > (float)temp_threshold);
            pump_state = (current_soil_pct < soil_threshold);
        }

        // Áp dụng trạng thái relay thực tế
        relay_pump(pump_state);
        relay_fan(fan_state);
    }

    // 2. Cập nhật LCD
    if (current_time - last_lcd_update >= LCD_UPDATE_INTERVAL)
    {
        last_lcd_update = current_time;
        bool net_ok = (WiFi.status() == WL_CONNECTED);
        lcd_update(current_temp, current_humi, current_soil, net_ok);
    }

    // 3. Gửi dữ liệu telemetry qua MQTT (hoặc fallback sang REST API nếu mất MQTT)
    if (current_time - last_telemetry_send >= TELEMETRY_SEND_INTERVAL)
    {
        last_telemetry_send = current_time;
        bool sent = false;

        if (mqtt_is_connected())
        {
            sent = mqtt_publish_telemetry(current_temp, current_humi, current_soil_pct, fan_state, pump_state, mode);
        }
        else if (WiFi.status() == WL_CONNECTED)
        {
            // Fallback qua HTTP REST API (đường nét đứt trên sơ đồ)
            sent = rest_post_telemetry(current_temp, current_humi, current_soil_pct, fan_state, pump_state, mode);
        }

        Serial.printf("[%s][%s] Temp: %.1f (Thres:%d) | Humi: %.1f%% | Soil: %d%% (Thres:%d%%) | Fan:%s | Pump:%s\n",
                      mode, sent ? "SYNC" : "OFFLINE",
                      current_temp, temp_threshold, current_humi,
                      current_soil_pct, soil_threshold,
                      fan_state ? "ON" : "OFF", pump_state ? "ON" : "OFF");
    }

    // 4. Đồng bộ định kỳ cấu hình qua REST API
    if (current_time - last_rest_sync >= REST_SYNC_INTERVAL)
    {
        last_rest_sync = current_time;
        rest_sync_config(mode, &fan_state, &pump_state, &temp_threshold, &soil_threshold);
    }
}
