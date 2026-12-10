#ifndef REST_CLIENT_H
#define REST_CLIENT_H

#include <Arduino.h>

// Đồng bộ cấu hình & trạng thái điều khiển từ Server qua HTTP GET (REST API)
bool rest_sync_config(char* mode, bool* fan, bool* pump, int* temp_threshold, int* soil_threshold);

// Gửi dữ liệu cảm biến lên Server qua HTTP POST (REST API fallback khi MQTT mất kết nối)
bool rest_post_telemetry(float temp, float humi, int soil_pct, bool fan, bool pump, const char* mode);

#endif
