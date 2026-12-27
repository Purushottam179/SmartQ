#include "config.h"
#include "mqtt_client.h"
#include "sensor_ir.h"

DualIRPeopleCounter irCounter(
    IR_ENTRY_PIN,
    IR_EXIT_PIN,
    IR_OBSTACLE_ACTIVE_STATE,
    IR_DEBOUNCE_MS,
    IR_STUCK_FAULT_MS,
    IR_CHATTER_WINDOW_MS,
    IR_CHATTER_MAX_EDGES);

SmartQMqttTransport mqttTransport(
    MQTT_BROKER_HOST,
    MQTT_BROKER_PORT,
    MQTT_USERNAME,
    MQTT_PASSWORD,
    DEVICE_ID,
    VENUE_CODE,
    ZONE_ID);

unsigned long lastHeartbeatMs = 0;
unsigned long lastLedToggleMs = 0;
bool prevHealthOk = true;
bool ledState = false;

void updateStatusLed(unsigned long now) {
  if (!irCounter.isHealthy()) {
    // Fast blink (150ms) indicates sensor error/obstruction
    if (now - lastLedToggleMs >= 150) {
      lastLedToggleMs = now;
      ledState = !ledState;
      digitalWrite(STATUS_LED_PIN, ledState ? HIGH : LOW);
    }
  } else if (!mqttTransport.isWifiConnected() || !mqttTransport.isMqttConnected()) {
    // Slow blink (600ms) indicates reconnecting
    if (now - lastLedToggleMs >= 600) {
      lastLedToggleMs = now;
      ledState = !ledState;
      digitalWrite(STATUS_LED_PIN, ledState ? HIGH : LOW);
    }
  } else {
    // Solid ON indicates healthy & connected
    digitalWrite(STATUS_LED_PIN, HIGH);
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n=== SmartQ ESP32 Dual-IR People Counter ===");
  Serial.printf("Device: %s | Venue: %s | Zone: %s\n", DEVICE_ID, VENUE_CODE, ZONE_ID);

  pinMode(STATUS_LED_PIN, OUTPUT);
  digitalWrite(STATUS_LED_PIN, LOW);

  irCounter.begin();
  mqttTransport.begin(
      WIFI_SSID,
      WIFI_PASSWORD,
      NTP_SERVER_1,
      NTP_SERVER_2,
      WIFI_RETRY_INTERVAL_MS,
      MQTT_RETRY_INTERVAL_MS);
}

void loop() {
  unsigned long now = millis();

  // 1. Poll IR sensors continuously with software debouncing & fault monitoring
  irCounter.update();

  // 2. Maintain automatic Wi-Fi & MQTT reconnection
  mqttTransport.loop();

  // 3. Update status LED diagnostic indicator
  updateStatusLed(now);

  bool currentHealthy = irCounter.isHealthy();
  const char* statusStr = currentHealthy ? "Online" : "Error";
  String errSummary = irCounter.buildErrorSummary();

  // 4. Immediately publish entry/exit events when MQTT is connected
  if (irCounter.hasPendingEvent() && mqttTransport.isMqttConnected()) {
    int inDelta = 0;
    int outDelta = 0;
    irCounter.consumePendingDeltas(inDelta, outDelta);

    const char* eventType =
        (inDelta > 0 && outDelta > 0) ? "ENTRY_EXIT" : (inDelta > 0 ? "ENTRY" : "EXIT");

    mqttTransport.publishSensorMessage(
        mqttTransport.eventsTopic(),
        eventType,
        SENSOR_TYPE,
        ZONE_NAME,
        statusStr,
        errSummary,
        inDelta,
        outDelta,
        irCounter.totalIn(),
        irCounter.totalOut(),
        irCounter.netOccupancy(),
        irCounter.isEntrySensorHealthy(),
        irCounter.isExitSensorHealthy(),
        FIRMWARE_VERSION);
  }

  // 5. Immediately publish sensor health state transitions (Healthy <-> Error)
  if (currentHealthy != prevHealthOk && mqttTransport.isMqttConnected()) {
    prevHealthOk = currentHealthy;
    mqttTransport.publishSensorMessage(
        mqttTransport.heartbeatTopic(),
        currentHealthy ? "HEALTH_RECOVERED" : "ERROR",
        SENSOR_TYPE,
        ZONE_NAME,
        statusStr,
        errSummary,
        0,
        0,
        irCounter.totalIn(),
        irCounter.totalOut(),
        irCounter.netOccupancy(),
        irCounter.isEntrySensorHealthy(),
        irCounter.isExitSensorHealthy(),
        FIRMWARE_VERSION);
  }

  // 6. Send periodic device heartbeat messages
  if (now - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeatMs = now;
    if (mqttTransport.isMqttConnected()) {
      mqttTransport.publishSensorMessage(
          mqttTransport.heartbeatTopic(),
          "HEARTBEAT",
          SENSOR_TYPE,
          ZONE_NAME,
          statusStr,
          errSummary,
          0,
          0,
          irCounter.totalIn(),
          irCounter.totalOut(),
          irCounter.netOccupancy(),
          irCounter.isEntrySensorHealthy(),
          irCounter.isExitSensorHealthy(),
          FIRMWARE_VERSION);
    }
  }
}
