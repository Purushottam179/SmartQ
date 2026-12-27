#ifndef SMARTQ_MQTT_CLIENT_H
#define SMARTQ_MQTT_CLIENT_H

#include <Arduino.h>
#include <ArduinoJson.h>
#include <PubSubClient.h>
#include <WiFi.h>
#include <time.h>

class SmartQMqttTransport {
public:
  SmartQMqttTransport(
      const char* brokerHost,
      uint16_t brokerPort,
      const char* mqttUser,
      const char* mqttPassword,
      const char* deviceId,
      const char* venueCode,
      const char* zoneId)
      : _brokerHost(brokerHost),
        _brokerPort(brokerPort),
        _mqttUser(mqttUser),
        _mqttPassword(mqttPassword),
        _deviceId(deviceId),
        _venueCode(venueCode),
        _zoneId(zoneId),
        _mqttClient(_wifiClient) {
    _eventsTopic = String("smartq/") + _venueCode + "/" + _zoneId + "/events";
    _heartbeatTopic = String("smartq/") + _venueCode + "/" + _zoneId + "/heartbeat";
    _statusTopic = String("smartq/") + _venueCode + "/" + _zoneId + "/status";
  }

  void begin(
      const char* ssid,
      const char* password,
      const char* ntp1,
      const char* ntp2,
      unsigned long wifiRetryMs,
      unsigned long mqttRetryMs) {
    _ssid = ssid;
    _password = password;
    _wifiRetryMs = wifiRetryMs;
    _mqttRetryMs = mqttRetryMs;

    WiFi.mode(WIFI_STA);
    WiFi.setAutoReconnect(true);
    WiFi.begin(_ssid, _password);

    Serial.print("[Wi-Fi] Connecting");
    unsigned long startWait = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - startWait < 10000) {
      delay(250);
      Serial.print(".");
    }
    Serial.println();

    if (WiFi.status() == WL_CONNECTED) {
      Serial.printf("[Wi-Fi] Connected! IP=%s RSSI=%d dBm\n",
                    WiFi.localIP().toString().c_str(), WiFi.RSSI());
      configTime(0, 0, ntp1, ntp2);
    } else {
      Serial.println("[Wi-Fi] Initial connect timed out; continuing with non-blocking retry.");
    }

    _mqttClient.setServer(_brokerHost, _brokerPort);
    _mqttClient.setBufferSize(768);
    ensureConnected();
  }

  void loop() {
    unsigned long now = millis();

    if (WiFi.status() != WL_CONNECTED) {
      if (now - _lastWifiAttemptMs >= _wifiRetryMs) {
        _lastWifiAttemptMs = now;
        Serial.println("[Wi-Fi] Disconnected — attempting automatic reconnection...");
        WiFi.disconnect();
        WiFi.begin(_ssid, _password);
      }
      return;
    }

    if (!_ntpConfigured) {
      struct tm timeinfo;
      if (getLocalTime(&timeinfo, 10)) {
        _ntpConfigured = true;
        Serial.println("[NTP] UTC clock synchronized.");
      }
    }

    if (!_mqttClient.connected()) {
      if (now - _lastMqttAttemptMs >= _mqttRetryMs) {
        _lastMqttAttemptMs = now;
        ensureConnected();
      }
    } else {
      _mqttClient.loop();
    }
  }

  bool isWifiConnected() const { return WiFi.status() == WL_CONNECTED; }
  bool isMqttConnected() { return _mqttClient.connected(); }
  int rssi() const { return WiFi.status() == WL_CONNECTED ? WiFi.RSSI() : -100; }

  String getIsoTimestamp() const {
    struct tm timeinfo;
    if (getLocalTime(&timeinfo, 5)) {
      char buf[32];
      strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &timeinfo);
      return String(buf);
    }
    return "";  // Backend assigns authoritative UTC receive time if NTP not yet synced
  }

  bool publishSensorMessage(
      const char* topic,
      const char* eventType,
      const char* sensorType,
      const char* zoneName,
      const char* statusStr,
      const String& errorMessage,
      int inDelta,
      int outDelta,
      int totalIn,
      int totalOut,
      int netOccupancy,
      bool entryHealthy,
      bool exitHealthy,
      const char* firmwareVersion) {
    if (!_mqttClient.connected()) {
      return false;
    }

    JsonDocument doc;
    doc["device_id"] = _deviceId;
    doc["venue_code"] = _venueCode;
    doc["zone_id"] = _zoneId;
    doc["zone_name"] = zoneName;
    doc["sensor_type"] = sensorType;
    doc["source_mode"] = "hardware";
    doc["event_type"] = eventType;
    doc["status"] = statusStr;
    if (errorMessage.length() > 0) {
      doc["error_message"] = errorMessage;
    }
    doc["ir_in_delta"] = inDelta;
    doc["ir_out_delta"] = outDelta;
    doc["ir_in_total"] = totalIn;
    doc["ir_out_total"] = totalOut;
    doc["net_occupancy"] = netOccupancy;
    doc["rssi_dbm"] = rssi();
    doc["free_heap_bytes"] = (uint32_t)ESP.getFreeHeap();
    doc["uptime_sec"] = (uint32_t)(millis() / 1000UL);
    doc["firmware_version"] = firmwareVersion;

    JsonObject health = doc["sensor_health"].to<JsonObject>();
    health["entry_ir"] = entryHealthy ? "ok" : "error";
    health["exit_ir"] = exitHealthy ? "ok" : "error";

    String ts = getIsoTimestamp();
    if (ts.length() > 0) {
      doc["timestamp"] = ts;
    }

    String jsonPayload;
    serializeJson(doc, jsonPayload);
    bool published = _mqttClient.publish(topic, jsonPayload.c_str());
    if (published) {
      Serial.printf("[MQTT -> %s] %s\n", topic, jsonPayload.c_str());
    }
    return published;
  }

  const char* eventsTopic() const { return _eventsTopic.c_str(); }
  const char* heartbeatTopic() const { return _heartbeatTopic.c_str(); }

private:
  void ensureConnected() {
    if (WiFi.status() != WL_CONNECTED || _mqttClient.connected()) return;

    JsonDocument lwtDoc;
    lwtDoc["device_id"] = _deviceId;
    lwtDoc["venue_code"] = _venueCode;
    lwtDoc["zone_id"] = _zoneId;
    lwtDoc["source_mode"] = "hardware";
    lwtDoc["event_type"] = "STATUS";
    lwtDoc["status"] = "Offline";
    lwtDoc["error_message"] = "ESP32 Last-Will-Testament triggered";
    String lwtPayload;
    serializeJson(lwtDoc, lwtPayload);

    bool ok = false;
    if (strlen(_mqttUser) > 0) {
      ok = _mqttClient.connect(
          _deviceId, _mqttUser, _mqttPassword, _statusTopic.c_str(), 1, true, lwtPayload.c_str());
    } else {
      ok = _mqttClient.connect(
          _deviceId, nullptr, nullptr, _statusTopic.c_str(), 1, true, lwtPayload.c_str());
    }

    if (ok) {
      Serial.printf("[MQTT] Connected to %s:%u\n", _brokerHost, _brokerPort);
      JsonDocument onlineDoc;
      onlineDoc["device_id"] = _deviceId;
      onlineDoc["venue_code"] = _venueCode;
      onlineDoc["zone_id"] = _zoneId;
      onlineDoc["source_mode"] = "hardware";
      onlineDoc["event_type"] = "STATUS";
      onlineDoc["status"] = "Online";
      String onlinePayload;
      serializeJson(onlineDoc, onlinePayload);
      _mqttClient.publish(_statusTopic.c_str(), onlinePayload.c_str(), true);
    } else {
      Serial.printf("[MQTT] Connect failed (rc=%d), will retry.\n", _mqttClient.state());
    }
  }

  const char* _brokerHost;
  uint16_t _brokerPort;
  const char* _mqttUser;
  const char* _mqttPassword;
  const char* _deviceId;
  const char* _venueCode;
  const char* _zoneId;
  const char* _ssid = "";
  const char* _password = "";

  unsigned long _wifiRetryMs = 5000;
  unsigned long _mqttRetryMs = 4000;
  unsigned long _lastWifiAttemptMs = 0;
  unsigned long _lastMqttAttemptMs = 0;
  bool _ntpConfigured = false;

  String _eventsTopic;
  String _heartbeatTopic;
  String _statusTopic;

  WiFiClient _wifiClient;
  PubSubClient _mqttClient;
};

#endif
