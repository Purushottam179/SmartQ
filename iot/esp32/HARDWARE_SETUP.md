# SmartQ ESP32 Hardware Setup & Testing Guide

## 1. Required Arduino IDE Setup & Libraries

### Board Support Package
1. Open **Arduino IDE** (v2.x recommended).
2. Go to **File → Preferences → Additional Boards Manager URLs** and add:
   `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json`
3. Open **Tools → Board → Boards Manager**, install **`esp32` by Espressif Systems**.
4. Select **Tools → Board → ESP32 Arduino → ESP32 Dev Module** (or **DOIT ESP32 DEVKIT V1**).

### Required Arduino Libraries
Install both libraries from **Sketch → Include Library → Manage Libraries...**:
1. **`PubSubClient`** by **Nick O'Leary** (v2.8+) — MQTT transport & Last-Will-Testament.
2. **`ArduinoJson`** by **Benoit Blanchon** (v7.x+) — JSON telemetry & heartbeat serialization.

*(Standard built-in ESP32 libraries used automatically: `WiFi.h` and `time.h`.)*

---

## 2. Configure Credentials (No Hardcoded Secrets)

1. Open folder `iot/esp32/smartq_node/`.
2. Copy **`secrets.h.example`** → **`secrets.h`**:
   ```c
   #define WIFI_SSID "YourOfficeOrHotspotSSID"
   #define WIFI_PASSWORD "YourWiFiPassword"
   #define MQTT_BROKER_HOST "192.168.1.100"  // LAN IP of the laptop running Mosquitto
   #define MQTT_BROKER_PORT 1883
   #define MQTT_USERNAME ""                  // Optional if Mosquitto auth enabled
   #define MQTT_PASSWORD ""
   ```
3. Review non-secret device identity in `config.h` (`DEVICE_ID`, `VENUE_CODE`, `ZONE_ID`).
4. `secrets.h` is excluded by `.gitignore` so credentials are never committed.

---

## 3. Start MQTT Broker & Backend

### Step A — Start Mosquitto Broker
On Windows/macOS/Linux where Mosquitto is installed:
```powershell
mosquitto -c iot/mqtt/mosquitto.conf -v
```
*(Ensure Windows Firewall allows inbound TCP port `1883` on your private/local Wi-Fi network so the ESP32 can reach your PC's LAN IP.)*

### Step B — Enable Backend MQTT Subscriber
Copy `backend/.env.example` → `backend/.env` (or set environment variables):
```env
SMARTQ_MQTT_ENABLED=true
MQTT_BROKER_HOST=127.0.0.1
MQTT_BROKER_PORT=1883
```
Start the FastAPI backend:
```powershell
cd backend
C:\ProgramData\anaconda3\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Step C — Switch Frontend to Real Hardware Mode (Optional)
Open **IoT Device Monitor** in the SmartQ UI (`http://localhost:5173`) and click **Real Hardware Mode** so synthetic simulator ticks stop while physical ESP32 devices stream live occupancy. *(If no hardware is attached, switch back to **Simulation Mode** anytime.)*

---

## 4. Upload Firmware & Verify Hardware

1. Wire IR Sensor 1 (`OUT` → `GPIO 32`) and IR Sensor 2 (`OUT` → `GPIO 33`) per [wiring_diagram.md](wiring_diagram.md).
2. Open `iot/esp32/smartq_node/smartq_node.ino` in Arduino IDE and click **Upload**.
3. Open **Tools → Serial Monitor** at **`115200 baud`**:
   - Confirm `[Wi-Fi] Connected! IP=...`
   - Confirm `[NTP] UTC clock synchronized.`
   - Confirm `[MQTT] Connected to ...:1883`
4. **Functional Tests:**
   - **Entry Test:** Wave your hand across **Sensor 1 (GPIO 32)** → Serial prints `[MQTT -> smartq/smartq-hub-01/main-lobby/events] {"event_type":"ENTRY","ir_in_delta":1,...}` and Dashboard occupancy increases by `+1`.
   - **Exit Test:** Wave your hand across **Sensor 2 (GPIO 33)** → Serial prints `{"event_type":"EXIT","ir_out_delta":1,...}` and Dashboard occupancy decreases by `-1`.
   - **Debounce Test:** Hold your hand in front of Sensor 1 for 2 seconds → counts **only 1** entry until cleared.
   - **Health Fault Test:** Keep Sensor 1 blocked for **>8 seconds** → Status LED blinks rapidly, ESP32 publishes `status: "Error"` (`Sensor 1 (Entry IR) continuous obstruction >8s`), and UI highlights the Error alert. Removing the obstruction restores `status: "Online"`.
   - **Heartbeat Test:** Leave idle for 10 seconds → ESP32 publishes `event_type: "HEARTBEAT"` with `uptime_sec`, `rssi_dbm`, and `free_heap_bytes`.
   - **Offline LWT Test:** Unplug ESP32 USB power → Mosquitto automatically publishes `status: "Offline"` via Last-Will-Testament.

---

## 5. Testing Backend MQTT Without Physical ESP32 (CLI Check)

You can test the exact backend MQTT pipeline using `mosquitto_pub`:
```bash
mosquitto_pub -h 127.0.0.1 -p 1883 -t "smartq/smartq-hub-01/main-lobby/events" \
  -m '{"device_id":"ESP32-HW-NODE-01","venue_code":"smartq-hub-01","zone_id":"main-lobby","source_mode":"hardware","event_type":"ENTRY","status":"Online","ir_in_delta":1,"ir_out_delta":0,"timestamp":"2026-12-25T15:10:00Z"}'
```
The backend validates the payload, updates SQLite occupancy, records the event in `sensor_event_logs`, and broadcasts the update over WebSockets to all connected browsers.
