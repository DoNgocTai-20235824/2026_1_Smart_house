#include "rest_client.h"
#include "config.h"
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// Giao tiếp HTTP GET để đồng bộ cấu hình/điều khiển từ Server (mục 3.2.5a)
bool rest_sync_config(char* mode, bool* fan, bool* pump, int* temp_threshold, int* soil_threshold)
{
    if (WiFi.status() != WL_CONNECTED)
        return false;

    HTTPClient http;
    String url = String(SERVER_BASE_URL) + "/api/devices/" + DEVICE_ID + "/config";
    http.begin(url);
    http.setTimeout(3000);

    int httpCode = http.GET();
    if (httpCode == HTTP_CODE_OK)
    {
        String payload = http.getString();
        JsonDocument doc;
        DeserializationError error = deserializeJson(doc, payload);
        if (!error)
        {
            const char* m = doc["mode"] | "auto";
            strncpy(mode, m, 9);
            mode[9] = '\0';

            *fan = doc["fan"] | false;
            *pump = doc["pump"] | false;
            *temp_threshold = doc["temp_threshold"] | 33;
            *soil_threshold = doc["soil_threshold"] | 40;

            Serial.printf("[REST] GET config OK: mode=%s, tempTh=%d, soilTh=%d\n",
                          mode, *temp_threshold, *soil_threshold);
            http.end();
            return true;
        }
    }
    else
    {
        Serial.printf("[REST] GET config error: %d\n", httpCode);
    }

    http.end();
    return false;
}

// Giao tiếp HTTP POST JSON gửi telemetry lên Server (mục 3.2.5b)
bool rest_post_telemetry(float temp, float humi, int soil_pct, bool fan, bool pump, const char* mode)
{
    if (WiFi.status() != WL_CONNECTED)
        return false;

    HTTPClient http;
    String url = String(SERVER_BASE_URL) + "/api/telemetry";
    http.begin(url);
    http.setTimeout(3000);
    http.addHeader("Content-Type", "application/json");

    JsonDocument doc;
    doc["deviceId"] = DEVICE_ID;
    doc["temp"] = roundf(temp * 10.0f) / 10.0f;
    doc["humi"] = roundf(humi * 10.0f) / 10.0f;
    doc["soil"] = soil_pct;
    doc["fan"] = fan;
    doc["pump"] = pump;
    doc["mode"] = mode;

    String body;
    serializeJson(doc, body);

    int httpCode = http.POST(body);
    bool success = (httpCode == HTTP_CODE_OK || httpCode == HTTP_CODE_CREATED);
    if (success)
    {
        Serial.printf("[REST] POST telemetry OK (%d)\n", httpCode);
    }
    else
    {
        Serial.printf("[REST] POST telemetry error: %d\n", httpCode);
    }

    http.end();
    return success;
}
