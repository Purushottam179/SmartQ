# SmartQ Database Schema (SQLite + SQLAlchemy)

SmartQ runs on **SQLite** configured with `WAL` (Write-Ahead Logging), `foreign_keys=ON`, and `busy_timeout=5000` in [database.py](../backend/app/db/database.py). All 9 ORM models live in [backend/app/models/](../backend/app/models/).

## Entity-Relationship Diagram

```mermaid
erDiagram
    VENUES ||--o{ COUNTERS : "contains"
    VENUES ||--o{ TOKENS : "issues"
    VENUES ||--o{ SENSOR_EVENTS : "monitors"
    VENUES ||--o{ SENSOR_EVENT_LOGS : "logs telemetry"
    VENUES ||--o{ NOTIFICATION_EVENTS : "notifies"
    VENUES ||--o{ SERVICE_LOGS : "records analytics"
    COUNTERS ||--o{ TOKENS : "serves"
    COUNTERS ||--o{ USERS : "assigned_counter_id"
    USERS ||--o{ AUTH_SESSIONS : "holds active/revoked"

    VENUES {
        string id PK
        string code UK
        string name
        string short_name
        string domain
        string location
        int sla_wait_minutes
        int max_zone_capacity
        int total_visitors_today
        int yesterday_visitors
        text services_json
        text settings_json
        datetime created_at
    }

    COUNTERS {
        string id PK
        string venue_id FK
        string code
        string name
        string operator_name
        string operator_initials
        text service_types_json
        string status "online | paused | offline"
        int current_token_id
        string current_token_number
        int served_today
        float avg_handle_min
        int efficiency_pct
        datetime active_since
    }

    TOKENS {
        int id PK
        string token_id UK "e.g. GEN-101"
        string venue_id FK
        string counter_id FK
        string counter_code
        string visitor_name
        string phone_masked
        string service_category
        string service_code "GEN | BNK | DOC | SUP | PRI"
        string priority "emergency | priority | standard"
        string status "Waiting | Called | Serving | Completed | Skipped | Cancelled"
        string source "kiosk | mobile | reception | walk-in"
        int stage
        int total_stages
        float estimated_wait_min
        float actual_wait_min
        int recall_count
        datetime last_recalled_at
        datetime created_at
        datetime called_at
        datetime completed_at
        text notes
    }

    SERVICE_LOGS {
        int id PK
        string venue_id FK
        string counter_id
        string token_id
        string service_code
        string priority
        int queue_length_at_issue
        int active_counters_at_issue
        int sensor_occupancy_at_issue
        float actual_wait_min
        float service_duration_min
        datetime logged_at
    }

    SENSOR_EVENTS {
        int id PK
        string venue_id FK
        string device_id UK
        string zone_id
        string zone_name
        string sensor_type
        string source_mode "simulation | hardware"
        string status "Online | Offline | Error"
        string error_message
        int ir_in_count
        int ir_out_count
        int net_occupancy
        int arrival_rate_5m
        float ultrasonic_distance_cm
        bool lane_occupied
        int queue_density_pct
        int rssi_dbm
        string firmware_version
        float uptime_hours
        datetime recorded_at
    }

    SENSOR_EVENT_LOGS {
        int id PK
        string venue_id FK
        string device_id
        string sensor_type
        string source_mode
        string event_type "ENTRY | EXIT | HEARTBEAT | SURGE | ERROR | OFFLINE"
        string status
        int in_delta
        int out_delta
        int occupancy_after
        float ultrasonic_distance_cm
        int queue_density_pct
        string message
        datetime recorded_at
    }

    NOTIFICATION_EVENTS {
        int id PK
        string token_id
        string venue_id FK
        string event_type "turn_approaching | token_called | token_recalled | token_completed"
        string severity "info | warning | success"
        string title
        text message
        string channel
        string dedup_key "Unique per token_id"
        bool is_read
        datetime created_at
    }

    USERS {
        string id PK
        string username UK
        string full_name
        string email
        string role "super_admin | queue_manager | counter_operator"
        string assigned_counter_id FK
        string password_hash "pbkdf2_sha256 salted digest"
        bool is_active
        datetime last_login_at
        datetime created_at
    }

    AUTH_SESSIONS {
        string id PK "JWT jti"
        string user_id FK
        datetime expires_at
        datetime revoked_at
        datetime created_at
    }
```
