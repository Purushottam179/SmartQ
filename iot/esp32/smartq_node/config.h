#ifndef SMARTQ_CONFIG_H
#define SMARTQ_CONFIG_H

// Pull private Wi-Fi & MQTT credentials from secrets.h (never hardcoded here)
#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #error "Missing secrets.h! Copy secrets.h.example to secrets.h and set your Wi-Fi & MQTT credentials."
#endif

// Node Identity & Venue Mapping
#define DEVICE_ID "ESP32-HW-NODE-01"
#define VENUE_CODE "smartq-hub-01"
#define ZONE_ID "main-lobby"
#define ZONE_NAME "Main Service Waiting Atrium"
#define SENSOR_TYPE "ESP32 + Dual IR Obstacle"
#define FIRMWARE_VERSION "v2.5.0-esp32"

// Hardware GPIO Pin Mapping (ESP32 DevKit V1)
#define IR_ENTRY_PIN 32    // Sensor 1: Detects people entering waiting area
#define IR_EXIT_PIN 33     // Sensor 2: Detects people leaving waiting area
#define STATUS_LED_PIN 2   // Built-in blue LED on most ESP32 DevKit boards

// IR Obstacle Sensor Polarity (most FC-51 / LM393 IR modules pull OUT LOW on obstacle)
#define IR_OBSTACLE_ACTIVE_STATE LOW

// Debouncing, Health Monitoring & Timing (milliseconds)
#define IR_DEBOUNCE_MS 150
#define IR_STUCK_FAULT_MS 8000
#define IR_CHATTER_WINDOW_MS 2000
#define IR_CHATTER_MAX_EDGES 12

#define HEARTBEAT_INTERVAL_MS 10000
#define WIFI_RETRY_INTERVAL_MS 5000
#define MQTT_RETRY_INTERVAL_MS 4000

// NTP Time Synchronization (UTC)
#define NTP_SERVER_1 "pool.ntp.org"
#define NTP_SERVER_2 "time.nist.gov"

#endif
