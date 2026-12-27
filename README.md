# SmartQ — IoT-Enabled Intelligent Queue Management System

SmartQ is a full-stack, multi-domain intelligent queue management platform built for **hospitals, banks, railway stations, and public citizen service centers**. It unifies digital ticketing, priority-aware per-category queues, WebSocket synchronization, browser/in-app visitor notifications, role-based access control, IoT physical occupancy monitoring (ESP32 + Dual IR + Ultrasonic over MQTT + Simulation fallback), Scikit-learn wait-time prediction, rule-based counter optimization, and database-backed analytics.

---

## 1. Project Overview

Conventional token dispensers manage virtual ticket numbers blindly without knowing whether physical waiting halls are overflowing or whether counters are unevenly saturated. **SmartQ** bridges **virtual digital queue workflows** with **live physical crowd telemetry** and **machine learning** inside a modern React + FastAPI commercial SaaS console.

---

## 2. Problem Statement

Public-service lobbies (hospital OPDs, bank branches, railway reservation halls, government offices) frequently experience:
- **Invisible physical congestion:** Walk-in crowds gather without digital visibility until hallways bottleneck.
- **Static counter bottlenecks:** Busy service lines wait 20+ minutes while adjacent counters sit idle or paused.
- **Blind wait estimates:** Visitors do not know real waiting times or when their turn is approaching, causing crowded counter fronts and missed calls.
- **Manual spreadsheet reporting:** Administrators lack live metrics on peak hours, counter utilization, and SLA compliance across time ranges.

---

## 3. Proposed Solution

SmartQ resolves these bottlenecks using four coordinated pillars:
1. **Priority & Category-Aware Digital Queue Engine:** Transaction-safe SQLite locking (`BEGIN IMMEDIATE` + per-venue lock) prevents double-assignment of tokens, preserves `emergency > priority > standard` ordering, and syncs Lobby TV displays and Visitor Trackers instantaneously via WebSockets.
2. **Physical + Virtual IoT Crowd Sensing:** Dual IR obstacle sensors connected to an ESP32 track people entering and leaving (`IR Entry` − `IR Exit`), publishing debounced JSON events & heartbeats over **MQTT** (`Mosquitto`)—with a built-in configurable **Virtual Simulator** when physical hardware is disconnected.
3. **Scikit-learn Wait Prediction & Human-in-the-Loop Optimization:** Predicts wait times with uncertainty ranges (clearly flagged `Experimental` until ≥30 real `ServiceLog` completions exist), detects congested/inactive counters and overdue visitors, and surfaces one-click recommendations that **require explicit administrator confirmation**.
4. **Secure RBAC & Database Analytics:** Protects staff and admin operations with salted PBKDF2-SHA256 authentication, revocable sessions, and real-time analytics (`Today`, `7d`, `30d`, `Custom Range`) with multi-section CSV export.

---

## 4. System Architecture

```text
+-----------------------------------------------------------------------------+
|                    1. EDGE / IoT TIER (iot/)                                |
|  [Physical Hardware] ESP32 + Dual IR (GPIO 32/33) -> Wi-Fi + MQTT TCP/1883  |
|  [Simulation Mode]   Python CLI Simulator OR Built-in FastAPI Asyncio Loop  |
+--------------------------------------+--------------------------------------+
                                       | JSON Telemetry & Heartbeats
                                       v
+-----------------------------------------------------------------------------+
|                 2. BACKEND & INTELLIGENCE TIER (backend/, ml/)              |
|  [FastAPI REST + WebSockets]   Auth/RBAC · Tokens · Counters · Optimization |
|  [MQTT Bridge Service]         Payload validation · Occupancy persistence   |
|  [Scikit-learn Engine]         RandomForest Regressor & Surge Classifier    |
|  [SQLite WAL Database]         9 tables (Venues, Tokens, Logs, Users, etc.) |
+--------------------------------------+--------------------------------------+
                                       | HTTP REST (/api/v1) + WebSockets
                                       v
+-----------------------------------------------------------------------------+
|                    3. PRESENTATION TIER (frontend/)                         |
|  [Admin & Manager Console]     Dashboard · Live Queue · Analytics · Users   |
|  [Counter Operator Desk]       Assigned-counter queue dispatch & controls   |
|  [Self-Service Kiosk]          Digital ticket issuance & printable receipt  |
|  [Visitor Token Tracker]       ?mode=track live status + Browser/In-App UI  |
|  [Lobby TV Display]            ?mode=tv fullscreen board + SpeechSynthesis  |
+-----------------------------------------------------------------------------+
```

For architectural details, see [docs/architecture.md](docs/architecture.md).

---

## 5. Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript (strict), Tailwind CSS, Chart.js (`react-chartjs-2`), Lucide React Icons, Vite |
| **Backend** | Python 3.13, FastAPI, Uvicorn, Pydantic v2 (`pydantic-settings`), WebSockets |
| **Database** | SQLite (WAL mode, foreign keys enabled, schema migrations) + SQLAlchemy 2.0 ORM |
| **Security & Auth** | PBKDF2-HMAC-SHA256 (`310,000` iterations + CSPRNG salt), HS256 JWT + DB `AuthSession` revocation, RBAC |
| **IoT & Messaging** | ESP32 DevKit V1 (Arduino C++: `PubSubClient`, `ArduinoJson`), Dual IR Sensors, Eclipse Mosquitto MQTT, Virtual Simulator |
| **Machine Learning** | Scikit-learn (`RandomForestRegressor`, `GradientBoostingRegressor`, `Ridge`, `RandomForestClassifier`), pandas, NumPy, joblib |
| **Testing & DevOps** | Pytest (`fastapi.testclient`), Docker, Docker Compose, Nginx reverse proxy |

---

## 6. Key Features

- **Digital Token Generation & Printable Receipts:** Unique non-duplicate IDs (`GEN-101`, `BNK-101`, `DOC-101`, `SUP-101`, `PRI-101`), QR pass preview, print/save receipt actions.
- **Real-Time Per-Category Queue Engine:** Independent waiting lines per category, Call Next, Recall (with recall counter), Serve, Complete, Skip, Cancel, Stage Transfer, and concurrency lock safety.
- **Public Lobby TV Display (`?mode=tv`):** Fullscreen waiting-hall board displaying active counter token, next 5 upcoming tokens, recently completed tokens, total waiting, estimated wait, visual call highlighting, and browser `SpeechSynthesis` voice announcements.
- **Visitor Tracking & Notifications (`?mode=track`):** Live status, queue position, people ahead, estimated wait time, automatic **Turn Approaching** / **Token Called** / **Service Completed** alerts via WebSockets, HTML5 Browser Push Notifications, in-app notification center + header bell, and extensible SMS/WhatsApp payload preview hooks.
- **Intelligent Queue Optimization:** Classifies congestion (`Low` / `Medium` / `High` / `Critical`), computes per-counter utilization %, flags inactive counters and overdue SLA tokens, previews compatible visitor distribution plans, and requires explicit administrator confirmation before applying changes.
- **ML Wait-Time Prediction:** Combines 7+ live queue, counter, temporal, IoT occupancy, and historical features; displays predicted vs actual average wait time, confidence intervals, and honest `Experimental` vs `Calibrated` status.
- **IoT Hardware & Simulation Telemetry:** Live occupancy, entry/exit counters, sensor health (`Online` / `Offline` / `Error`), fault detection, and 1-click switch between Simulation Mode and Hardware Mode.
- **Comprehensive DB Analytics & CSV Export:** Interactive Chart.js dashboards with `Today`, `Last 7 Days`, `Last 30 Days`, and `Custom Date Range` filters, all computed directly from SQLite tables with downloadable CSV reports.
- **Authentication & RBAC:** First-time Super Admin bootstrap wizard, login/logout session revocation, and strict role permissions for **Super Admin**, **Queue Manager**, and **Counter Operator**.

---

## 7. Hardware vs. Simulation Mode Matrix

SmartQ clearly separates software-only evaluation capabilities from physical ESP32 hardware features:

| Feature / Capability | Simulation Mode (No Hardware Required) | Physical ESP32 Hardware Mode |
| :--- | :--- | :--- |
| **Token Issuance, Queues, TV Display & Visitor Tracker** | Full functionality via FastAPI + SQLite + WebSockets | Full functionality via FastAPI + SQLite + WebSockets |
| **Auth, RBAC, Optimization Engine, ML & Analytics CSV** | Full functionality backed by SQLite & Scikit-learn | Full functionality backed by SQLite & Scikit-learn |
| **Zone Occupancy, Entry/Exit & Lane Density Streams** | Generated by built-in FastAPI virtual simulator loop + manual dashboard triggers + `iot/simulator/sensor_simulator.py` | Measured by **physical ESP32 DevKit V1 + Two IR Obstacle Sensors (`GPIO 32` & `GPIO 33`)** via local Wi-Fi |
| **Sensor Fault / Obstruction & LWT Offline Detection** | Tested via manual `Error`/`Offline`/`Surge` triggers in IoT Monitor | Triggered physically by continuous IR beam obstruction (>8s) or power loss via **Mosquitto MQTT LWT** |
| **Hardware Requirement** | PC / Laptop running Python + Node.js (or Docker) | **ESP32 board + 2× IR sensors + Mosquitto MQTT broker (`tcp/1883`)** |

---

## 8. Database Schema

SQLite persists 9 normalized tables via SQLAlchemy ORM (`venues`, `counters`, `tokens`, `service_logs`, `sensor_events`, `sensor_event_logs`, `notification_events`, `users`, `auth_sessions`).

See full ER diagram and column specifications in [docs/database_schema.md](docs/database_schema.md).

---

## 9. API Documentation

REST & WebSocket endpoints under `/api/v1` cover authentication/RBAC, venues, tokens, category queues, counter operations, visitor tracking & notifications, optimization recommendations, ML inference, analytics + CSV export, and IoT ingestion.

- Full endpoint reference: [docs/api_spec.md](docs/api_spec.md)
- Live Swagger UI (when backend runs): `http://127.0.0.1:8000/docs`

---

## 10. IoT Hardware Setup Guide

Physical hardware uses an **ESP32 DevKit V1** wired to **two IR obstacle sensors** (`GPIO 32` = Entry, `GPIO 33` = Exit) communicating with **Eclipse Mosquitto** over Wi-Fi (`smartq/{venue_code}/{zone_id}/events` and `/heartbeat`).

- Wiring schematic & pinout: [iot/esp32/wiring_diagram.md](iot/esp32/wiring_diagram.md)
- Firmware setup, Arduino libraries (`PubSubClient`, `ArduinoJson`), credentials template (`secrets.h.example`), and `mosquitto_pub` test steps: [iot/esp32/HARDWARE_SETUP.md](iot/esp32/HARDWARE_SETUP.md)
- MQTT payload & LWT spec: [docs/mqtt_protocol.md](docs/mqtt_protocol.md)

---

## 11. Machine Learning Model Explanation

The ML module in [ml/src/](ml/src/) predicts visitor wait time and classifies surge pressure using **Scikit-learn**:
- Shared preprocessing pipeline (`ml/src/features.py`) computes `load_per_counter`, cyclical `hour_sin`/`hour_cos`, `dow_sin`/`dow_cos`, `is_weekend`, priority encoding, and service category features.
- Candidate models (`RandomForestRegressor`, `GradientBoostingRegressor`, `Ridge`) are benchmarked on MAE and RMSE (`RandomForestRegressor` selected with `MAE = 1.002m`, `RMSE = 1.718m`, `R² = 0.990` on bootstrap data; `RandomForestClassifier` surge accuracy `91.2%`).
- Until 30+ real `ServiceLog` completions are collected, predictions remain explicitly flagged `experimental` and blend cleanly with Little's-Law queueing baselines before graduating to calibrated `sklearn_regressor` inference.

See full pipeline notes in [docs/ml_pipeline.md](docs/ml_pipeline.md).

---

## 12. Installation & Running Locally

### Option A: Run Locally (Python + Node.js)

1. **Configure Environment Variables (Optional):**
   Copy [`.env.example`](.env.example) to `backend/.env` and customize `AUTH_SECRET_KEY` (never commit `.env` files).
   ```bash
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

2. **Install & Start Backend (`backend/`):**
   ```bash
   cd backend
   pip install -r requirements.txt
   uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
   ```

3. **Install & Start Frontend (`frontend/`):**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

4. **Access Application URLs:**
   - **Staff / Admin Dashboard:** `http://localhost:5173` *(Use the First-Time Super Admin Bootstrap wizard on initial launch to create your admin login)*
   - **Public Visitor Kiosk:** Accessible from the login page (**Visitor Kiosk** button)
   - **Public Lobby TV Display:** `http://localhost:5173/?mode=tv`
   - **Public Visitor Token Tracker:** `http://localhost:5173/?mode=track&token=GEN-101`
   - **Swagger API Docs:** `http://127.0.0.1:8000/docs`

5. **Optional Standalone Tools & Tests:**
   ```bash
   # Standalone CLI sensor simulator
   python iot/simulator/sensor_simulator.py --api-url http://127.0.0.1:8000/api/v1 --interval 3

   # Retrain ML models offline
   python ml/src/train_wait_time.py

   # Run full backend unit + integration test suite
   cd backend && pytest -v

   # Run frontend TypeScript check & production bundle
   cd frontend && npm run lint && npm run build
   ```

### Option B: Run with Docker Compose

Includes **Mosquitto MQTT Broker**, **FastAPI Backend + ML Engine**, and **Nginx Frontend Proxy**:

```bash
cp .env.example .env
# Edit .env to set a strong AUTH_SECRET_KEY before starting
docker compose up --build
```
- Web UI & Proxied API/WebSockets: `http://localhost:8080`
- FastAPI Backend direct: `http://localhost:8000/docs`
- Mosquitto MQTT Broker: `mqtt://localhost:1883`

### Option C: Streamlit Community Cloud (`streamlit_app.py`)

For quick one-click cloud Python hosting via `https://share.streamlit.io/deploy`:
- Repository: `Purushottam179/SmartQ` · Branch: `main` · Main file path: `streamlit_app.py`
- Or run locally: `streamlit run streamlit_app.py`
- *Runs on SQLite + Virtual IoT Simulation Mode (set optional `GEMINI_API_KEY` in Streamlit Secrets for live Gemini LLM replies).*

---

## 13. Application Screens (Demo Gallery)

Capture screenshots from a live local run and place PNGs inside `docs/screenshots/` for GitHub showcase:

| Screen / Module | Route / Mode | Highlights |
| :--- | :--- | :--- |
| **Staff Login & RBAC Bootstrap** | `/` (Unauthenticated) | PBKDF2-SHA256 login, First-Time Super Admin setup, public Kiosk/TV shortcuts |
| **Operations Overview Dashboard** | Dashboard Tab | 6 KPI cards, live DB hourly/wait charts, optimization recommendations |
| **Live Queue & Category Monitor** | Live Queue Tab | Independent category queues, Call Next/Recall/Complete/Skip controls |
| **Digital Kiosk & Printable Receipt** | Token Generation Tab | Auto unique ID, QR verification pass, thermal/A5 print + Track Live link |
| **Public Lobby TV Display** | `/?mode=tv` | Fullscreen TV signage, next 5 queue, recently completed, Web Speech voice alerts |
| **Visitor Token Tracker & Alerts** | `/?mode=track` | Live position, approaching-turn alerts, Browser Push & In-App notification feed |
| **IoT Device Monitor** | IoT Monitor Tab | Clear Simulation vs Hardware mode switch, live IR occupancy, fault/recovery logs |
| **Comprehensive Analytics Studio** | Analytics Tab | Today/7d/30d/Custom filters, Chart.js graphs, CSV export & ML predictor |
| **Users & Roles Console** | Users & Roles Tab | Super Admin creation/suspension of Queue Managers and Counter Operators |

---

## 14. Future Scope

- **Active SMS & WhatsApp Delivery:** Wire Twilio / MSG91 / WhatsApp Business Cloud API credentials to the ready webhook adapters in [notification_service.py](backend/app/services/notification_service.py).
- **PostgreSQL + Redis Multi-Branch Cluster:** Swap `DATABASE_URL` to managed PostgreSQL and back WebSocket broadcasts with Redis Pub/Sub for horizontally scaled multi-building deployments.
- **BLE / QR Self Check-In Geofencing:** Auto-verify physical arrival inside the lobby zone via mobile check-in paired with ESP32 proximity telemetry.
- **Edge AI Camera Footfall Calibration:** Fuse optical crowd-density estimation alongside IR beams for wide-corridor railway concourses.
