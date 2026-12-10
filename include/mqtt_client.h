#ifndef MQTT_CLIENT_H
#define MQTT_CLIENT_H

#include <Arduino.h>

// Callback cập nhật trạng thái khi nhận lệnh từ Broker
typedef void (*ControlCallback)(const char* mode, bool fan, bool pump);
typedef void (*SettingCallback)(int temp_threshold, int soil_threshold);

void mqtt_init(ControlCallback onControl, SettingCallback onSetting);
void mqtt_loop();
bool mqtt_is_connected();
bool mqtt_publish_telemetry(float temp, float humi, int soil_pct, bool fan, bool pump, const char* mode);

#endif
