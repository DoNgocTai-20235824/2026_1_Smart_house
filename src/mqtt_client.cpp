#include "mqtt_client.h"
#include "config.h"
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

static WiFiClient espClient;
static PubSubClient client(espClient);

static ControlCallback controlCb = nullptr;
static SettingCallback settingCb = nullptr;
static unsigned long lastReconnectAttempt = 0;

// Hàm callback xử lý bản tin đến từ MQTT Broker (mục 3.2.7)
static void mqtt_callback(char* topic, byte* payload, unsigned int length)
{
    String message;
    message.reserve(length + 1);
    for (unsigned int i = 0; i < length; i++)
    {
        message += (char)payload[i];
    }

    Serial.printf("[MQTT] Nhan tu [%s]: %s\n", topic, message.c_str());

    JsonDocument doc;
    DeserializationError error = deserializeJson(doc, message);
    if (error)
    {
        Serial.printf("[MQTT] Loi parse JSON: %s\n", error.c_str());
        return;
    }

    if (strcmp(topic, TOPIC_CONTROL) == 0 && controlCb != nullptr)
    {
        const char* mode = doc["mode"] | "auto";
        bool fan = doc["fan"] | false;
        bool pump = doc["pump"] | false;
        controlCb(mode, fan, pump);
    }
    else if (strcmp(topic, TOPIC_SETTING) == 0 && settingCb != nullptr)
    {
        int tempThres = doc["temp_threshold"] | 33;
        int soilThres = doc["soil_threshold"] | 40;
        settingCb(tempThres, soilThres);
    }
}

static bool mqtt_reconnect()
{
    if (WiFi.status() != WL_CONNECTED)
        return false;

    String clientId = String(DEVICE_ID) + "-" + String((uint32_t)ESP.getEfuseMac(), HEX);
    Serial.printf("[MQTT] Dang ket noi toi %s:%d...\n", MQTT_SERVER, MQTT_PORT);

    if (client.connect(clientId.c_str()))
    {
        Serial.println("[MQTT] Da ket noi Broker!");
        client.subscribe(TOPIC_CONTROL);
        client.subscribe(TOPIC_SETTING);
        Serial.printf("[MQTT] Da subscribe: %s, %s\n", TOPIC_CONTROL, TOPIC_SETTING);
        return true;
    }
    else
    {
        Serial.printf("[MQTT] Ket noi that bai, rc=%d\n", client.state());
        return false;
    }
}

void mqtt_init(ControlCallback onControl, SettingCallback onSetting)
{
    controlCb = onControl;
    settingCb = onSetting;

    // Kết nối Wi-Fi (mục 3.2.4)
    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    Serial.print("[WiFi] Dang ket noi");
    int timeout = 0;
    while (WiFi.status() != WL_CONNECTED && timeout < 20)
    {
        delay(500);
        Serial.print(".");
        timeout++;
    }
    Serial.println();

    if (WiFi.status() == WL_CONNECTED)
    {
        Serial.print("[WiFi] Da ket noi! IP: ");
        Serial.println(WiFi.localIP());
    }
    else
    {
        Serial.println("[WiFi] Chua ket noi duoc, se thu lai trong loop.");
    }

    // Cấu hình MQTT Broker (mục 3.2.7)
    client.setServer(MQTT_SERVER, MQTT_PORT);
    client.setCallback(mqtt_callback);
    client.setBufferSize(512);
}

void mqtt_loop()
{
    if (WiFi.status() != WL_CONNECTED)
        return;

    if (!client.connected())
    {
        unsigned long now = millis();
        if (now - lastReconnectAttempt >= 5000)
        {
            lastReconnectAttempt = now;
            if (mqtt_reconnect())
            {
                lastReconnectAttempt = 0;
            }
        }
    }
    else
    {
        client.loop();
    }
}

bool mqtt_is_connected()
{
    return (WiFi.status() == WL_CONNECTED) && client.connected();
}

bool mqtt_publish_telemetry(float temp, float humi, int soil_pct, bool fan, bool pump, const char* mode)
{
    if (!mqtt_is_connected())
        return false;

    JsonDocument doc;
    doc["deviceId"] = DEVICE_ID;
    doc["temp"] = roundf(temp * 10.0f) / 10.0f;
    doc["humi"] = roundf(humi * 10.0f) / 10.0f;
    doc["soil"] = soil_pct;
    doc["fan"] = fan;
    doc["pump"] = pump;
    doc["mode"] = mode;

    char payload[256];
    serializeJson(doc, payload, sizeof(payload));

    bool ok = client.publish(TOPIC_TELEMETRY, payload);
    if (ok)
    {
        Serial.printf("[MQTT] Publish -> %s: %s\n", TOPIC_TELEMETRY, payload);
    }
    return ok;
}
