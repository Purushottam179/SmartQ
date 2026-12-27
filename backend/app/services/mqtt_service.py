import asyncio
from datetime import datetime
import json
from typing import Optional

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import logger
from app.db.database import SessionLocal
from app.schemas.telemetry import (
    MqttBridgeStatusResponse,
    MqttIncomingMessageSchema,
    TelemetryIngestRequest,
)
from app.services.iot_simulator_service import (
    build_iot_ws_payload,
    process_telemetry_ingest,
)
from app.services.ws_manager import ws_manager
from app.utils.time_utils import utc_now


def _parse_topic_parts(topic: str) -> tuple[Optional[str], Optional[str]]:
    """Extract (venue_code, zone_id) from topics like smartq/{venue_code}/{zone_id}/events."""
    parts = [p for p in topic.split("/") if p]
    if len(parts) >= 3 and parts[0] == "smartq":
        return parts[1], parts[2]
    return None, None


class MqttBridgeService:
    """Subscribes to ESP32 MQTT events, validates payloads, persists to SQLite, and broadcasts WS."""

    def __init__(self) -> None:
        self._client = None
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self.connected: bool = False
        self.messages_received: int = 0
        self.validation_errors: int = 0
        self.last_message_at: Optional[datetime] = None
        self.last_error: Optional[str] = None

    def status_snapshot(self) -> MqttBridgeStatusResponse:
        return MqttBridgeStatusResponse(
            enabled=settings.SMARTQ_MQTT_ENABLED,
            connected=self.connected,
            broker_host=settings.MQTT_BROKER_HOST,
            broker_port=settings.MQTT_BROKER_PORT,
            subscribed_topic=settings.MQTT_TELEMETRY_TOPIC,
            messages_received=self.messages_received,
            validation_errors=self.validation_errors,
            last_message_at=self.last_message_at,
            last_error=self.last_error,
        )

    def handle_incoming_message(
        self, topic: str, raw_payload: bytes, db: Session
    ) -> Optional[str]:
        """Validate MQTT JSON message, update occupancy in SQLite, and return venue_id for WS broadcast."""
        try:
            decoded = raw_payload.decode("utf-8")
            raw_dict = json.loads(decoded)
            if not isinstance(raw_dict, dict):
                raise ValueError("MQTT payload must be a JSON object")
        except Exception as exc:
            self.validation_errors += 1
            self.last_error = f"Malformed JSON on {topic}: {exc}"
            logger.warning(self.last_error)
            return None

        topic_venue, topic_zone = _parse_topic_parts(topic)
        if not raw_dict.get("venue_code") and topic_venue:
            raw_dict["venue_code"] = topic_venue
        if not raw_dict.get("zone_id") and topic_zone:
            raw_dict["zone_id"] = topic_zone

        try:
            validated = MqttIncomingMessageSchema(**raw_dict)
        except ValidationError as exc:
            self.validation_errors += 1
            self.last_error = f"Validation failed on {topic}: {exc.errors()[0]['msg']}"
            logger.warning(self.last_error)
            return None

        if not validated.venue_code or not validated.zone_id:
            self.validation_errors += 1
            self.last_error = f"Missing venue_code or zone_id on topic {topic}"
            logger.warning(self.last_error)
            return None

        ir_nested = validated.ir or {}
        us_nested = validated.ultrasonic or {}

        err_msg = validated.error_message
        if not err_msg and validated.sensor_health:
            entry_h = validated.sensor_health.get("entry_ir")
            exit_h = validated.sensor_health.get("exit_ir")
            if entry_h == "error" or exit_h == "error":
                err_msg = "ESP32 IR sensor health check reported error"

        try:
            in_delta_raw = ir_nested.get("in_delta", validated.ir_in_delta)
            out_delta_raw = ir_nested.get("out_delta", validated.ir_out_delta)
            net_occ_raw = ir_nested.get("net_occupancy", validated.net_occupancy)
            dist_raw = us_nested.get("distance_cm", 80.0)
            density_raw = us_nested.get("queue_density_pct", 30)

            in_delta = int(in_delta_raw)
            out_delta = int(out_delta_raw)
            net_occ_val = int(net_occ_raw) if net_occ_raw is not None else None
            dist_val = float(dist_raw)
            density_val = int(round(float(density_raw)))

            ingest_req = TelemetryIngestRequest(
                device_id=validated.device_id,
                venue_code=validated.venue_code,
                zone_id=validated.zone_id,
                zone_name=validated.zone_name,
                sensor_type=validated.sensor_type,
                source_mode=validated.source_mode,
                event_type=validated.event_type,
                status=validated.status,
                error_message=err_msg,
                ir_in_delta=in_delta,
                ir_out_delta=out_delta,
                net_occupancy=net_occ_val,
                ultrasonic_distance_cm=dist_val,
                lane_occupied=bool(us_nested.get("lane_occupied", False)),
                queue_density_pct=density_val,
                rssi_dbm=validated.rssi_dbm,
                uptime_sec=validated.uptime_sec,
                firmware_version=validated.firmware_version,
                timestamp=validated.timestamp,
            )
        except (ValidationError, ValueError, TypeError) as exc:
            self.validation_errors += 1
            self.last_error = f"Invalid sensor reading on {topic}: {exc}"
            logger.warning(self.last_error)
            return None

        node_resp, _log = process_telemetry_ingest(db, ingest_req)
        self.messages_received += 1
        self.last_message_at = utc_now()
        self.last_error = None
        return node_resp.venue_id

    def start(self, loop: Optional[asyncio.AbstractEventLoop] = None) -> None:
        self._loop = loop
        if not settings.SMARTQ_MQTT_ENABLED:
            logger.info("MQTT subscriber disabled via SMARTQ_MQTT_ENABLED=false.")
            return

        try:
            import paho.mqtt.client as mqtt
        except ImportError:
            self.last_error = "paho-mqtt package not installed"
            logger.info("paho-mqtt not installed; HTTP ingestion remains active.")
            return

        callback_api = getattr(mqtt, "CallbackAPIVersion", None)
        if callback_api is not None:
            client = mqtt.Client(callback_api.VERSION2)
        else:
            client = mqtt.Client()

        if settings.MQTT_USERNAME:
            client.username_pw_set(settings.MQTT_USERNAME, settings.MQTT_PASSWORD or None)

        def on_connect(mqtt_client, _userdata, _flags, reason_code, _properties=None):
            if reason_code == 0:
                self.connected = True
                self.last_error = None
                mqtt_client.subscribe(settings.MQTT_TELEMETRY_TOPIC, qos=1)
                logger.info(
                    "MQTT subscriber connected to %s:%s (%s)",
                    settings.MQTT_BROKER_HOST,
                    settings.MQTT_BROKER_PORT,
                    settings.MQTT_TELEMETRY_TOPIC,
                )
            else:
                self.connected = False
                self.last_error = f"MQTT broker refused connection (rc={reason_code})"

        def on_disconnect(_mqtt_client, _userdata, _disconnect_flags, reason_code=0, _properties=None):
            self.connected = False
            if reason_code != 0:
                self.last_error = f"MQTT disconnected unexpectedly (rc={reason_code}); reconnecting"
                logger.warning(self.last_error)

        def on_message(_mqtt_client, _userdata, msg):
            db = SessionLocal()
            try:
                venue_id = self.handle_incoming_message(msg.topic, msg.payload, db)
                if venue_id and self._loop is not None and not self._loop.is_closed():
                    ws_payload = build_iot_ws_payload(db, venue_id)
                    asyncio.run_coroutine_threadsafe(
                        ws_manager.broadcast_event(venue_id, ws_payload),
                        self._loop,
                    )
            except Exception as exc:
                self.last_error = f"MQTT handler error: {exc}"
                logger.warning(self.last_error)
            finally:
                db.close()

        client.on_connect = on_connect
        client.on_disconnect = on_disconnect
        client.on_message = on_message
        client.reconnect_delay_set(min_delay=1, max_delay=15)

        try:
            client.connect_async(settings.MQTT_BROKER_HOST, settings.MQTT_BROKER_PORT, keepalive=60)
            client.loop_start()
            self._client = client
        except Exception as exc:
            self.connected = False
            self.last_error = f"MQTT startup failed: {exc}"
            logger.warning(self.last_error)

    def stop(self) -> None:
        if self._client is not None:
            try:
                self._client.loop_stop()
                self._client.disconnect()
            except Exception:
                pass
            self._client = None
            self.connected = False


mqtt_bridge = MqttBridgeService()
