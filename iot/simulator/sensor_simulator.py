"""SmartQ Virtual ESP32 + Dual-IR + Ultrasonic Sensor Simulator.

Simulates people entering and leaving a waiting area at configurable intervals
and streams realistic sensor events to the SmartQ FastAPI backend (HTTP) or
Mosquitto broker (MQTT) with clear `source_mode="simulation"` tagging.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import os
import random
import time
from typing import Optional
import urllib.error
import urllib.request


@dataclass
class SimulatedZoneNode:
    device_id: str
    venue_code: str
    zone_id: str
    zone_name: str
    sensor_type: str = "ESP32 + Dual IR + Ultrasonic"
    max_capacity: int = 60
    occupancy: int = 24
    total_in: int = 320
    total_out: int = 296
    status: str = "Online"
    error_message: Optional[str] = None


def build_telemetry_payload(node: SimulatedZoneNode, fault_prob: float = 0.0) -> dict:
    """Advance simulated IR entry/exit state and produce an ESP32-compatible JSON payload."""
    # Optional transient fault / recovery simulation
    if node.status == "Error" and random.random() < 0.65:
        node.status = "Online"
        node.error_message = None
    elif fault_prob > 0.0 and node.status == "Online" and random.random() < fault_prob:
        node.status = "Error"
        node.error_message = "Simulated IR beam obstruction timeout"
        return {
            "device_id": node.device_id,
            "venue_code": node.venue_code,
            "zone_id": node.zone_id,
            "zone_name": node.zone_name,
            "sensor_type": node.sensor_type,
            "source_mode": "simulation",
            "status": "Error",
            "error_message": node.error_message,
            "ir_in_delta": 0,
            "ir_out_delta": 0,
            "net_occupancy": node.occupancy,
            "ultrasonic_distance_cm": 80.0,
            "lane_occupied": node.occupancy > 5,
            "queue_density_pct": min(98, int((node.occupancy / max(1, node.max_capacity)) * 100)),
            "rssi_dbm": -64,
            "firmware_version": "v2.4.1-sim",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    in_delta = random.choices([0, 1, 2, 3], weights=[0.25, 0.45, 0.22, 0.08])[0]
    out_raw = random.choices([0, 1, 2], weights=[0.35, 0.45, 0.20])[0]
    out_delta = min(out_raw, node.occupancy + in_delta)

    node.total_in += in_delta
    node.total_out += out_delta
    node.occupancy = max(0, node.occupancy + in_delta - out_delta)

    density_pct = int(min(98, max(8, round((node.occupancy / max(1, node.max_capacity)) * 100))))
    distance_cm = round(max(14.0, min(160.0, 155.0 - density_pct * 1.38)), 1)

    return {
        "device_id": node.device_id,
        "venue_code": node.venue_code,
        "zone_id": node.zone_id,
        "zone_name": node.zone_name,
        "sensor_type": node.sensor_type,
        "source_mode": "simulation",
        "status": "Online",
        "error_message": None,
        "ir_in_delta": in_delta,
        "ir_out_delta": out_delta,
        "net_occupancy": node.occupancy,
        "ultrasonic_distance_cm": distance_cm,
        "lane_occupied": distance_cm < 110.0,
        "queue_density_pct": density_pct,
        "rssi_dbm": random.randint(-62, -46),
        "firmware_version": "v2.4.1-sim",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def send_http_telemetry(api_url: str, payload: dict, api_key: str = "") -> dict:
    endpoint = f"{api_url.rstrip('/')}/iot/telemetry"
    headers = {"Content-Type": "application/json"}
    if api_key.strip():
        headers["X-API-Key"] = api_key.strip()
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=5) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> None:
    parser = argparse.ArgumentParser(description="SmartQ Virtual ESP32 + IR Sensor Simulator")
    parser.add_argument("--api-url", default="http://127.0.0.1:8000/api/v1", help="FastAPI base URL")
    parser.add_argument("--venue-code", default="smartq-hub-01", help="Target venue code")
    parser.add_argument("--device-id", default="ESP32-HUB-LOBBY-01", help="Simulated device ID")
    parser.add_argument("--zone-id", default="main-lobby", help="Zone identifier")
    parser.add_argument("--zone-name", default="Main Service Waiting Atrium", help="Zone display name")
    parser.add_argument("--interval", type=float, default=3.0, help="Seconds between sensor events")
    parser.add_argument("--fault-prob", type=float, default=0.04, help="Transient sensor fault probability")
    parser.add_argument("--api-key", default=os.getenv("IOT_INGEST_API_KEY", ""), help="Optional X-API-Key for /iot/telemetry")
    parser.add_argument("--once", action="store_true", help="Send one simulated packet and exit")
    args = parser.parse_args()

    node = SimulatedZoneNode(
        device_id=args.device_id,
        venue_code=args.venue_code,
        zone_id=args.zone_id,
        zone_name=args.zone_name,
    )

    print(
        f"[SmartQ Virtual Simulator] Starting {node.device_id} "
        f"(venue={node.venue_code}, interval={args.interval}s, mode=SIMULATION)"
    )

    while True:
        payload = build_telemetry_payload(node, fault_prob=args.fault_prob)
        try:
            result = send_http_telemetry(args.api_url, payload, api_key=args.api_key)
            print(
                f"[{payload['timestamp']}] {result['device_id']} status={result['status']} "
                f"in=+{payload['ir_in_delta']} out=-{payload['ir_out_delta']} "
                f"occ={result['net_occupancy']} total_in={result['ir_in_count']} "
                f"total_out={result['ir_out_count']}"
            )
        except urllib.error.URLError as exc:
            print(f"[Simulator] Backend unreachable ({exc}); retrying in {args.interval}s...")

        if args.once:
            break
        time.sleep(max(0.5, args.interval))


if __name__ == "__main__":
    main()
