# SmartQ IoT & MQTT Communication Protocol

## Topic Hierarchy

```text
smartq/{venue_code}/{zone_id}/telemetry   # Periodic sensor telemetry (QoS 0/1)
smartq/{venue_code}/{zone_id}/status      # Online/Offline heartbeat via MQTT LWT (Retained)
```

Example topics:
- `smartq/hosp-city-01/opd-lobby/telemetry`
- `smartq/rail-ctrl-01/ticket-lane-1/telemetry`

## Telemetry Payload Contract (`JSON`)

```json
{
  "device_id": "esp32-node-01",
  "venue_code": "hosp-city-01",
  "zone_id": "opd-lobby",
  "ir": {
    "in_delta": 3,
    "out_delta": 1,
    "total_in": 142,
    "total_out": 115,
    "net_occupancy": 27
  },
  "ultrasonic": {
    "distance_cm": 38.4,
    "lane_occupied": true,
    "queue_density_pct": 76.0
  },
  "timestamp": "2026-12-24T15:10:00Z"
}
```

## Sensor Logic on ESP32

1. **Dual IR Sensors (Entry / Exit Gate)**:
   - Beam-break sequence (`IR_A -> IR_B` = Entry `+1`; `IR_B -> IR_A` = Exit `-1`) with software debounce to avoid double-counting.
2. **Ultrasonic Sensor (HC-SR04 Queue Lane Monitor)**:
   - Samples distance every 500 ms and applies a sliding median filter to reject noise.
   - Distance below calibrated lane threshold (`< 100 cm`) indicates physical presence/queue buildup at the lane tail; combined with zone bounds, produces `queue_density_pct`.
3. **Fault Tolerance**:
   - MQTT Last Will and Testament (`LWT`) publishes `{"status": "offline"}` to `.../status` if an ESP32 node loses Wi-Fi/power, triggering a dashboard hardware warning.
