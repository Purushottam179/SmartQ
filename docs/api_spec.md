# SmartQ REST & WebSocket API Documentation

Base HTTP prefix: `/api/v1` · Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

Protected endpoints require an HTTP `Authorization: Bearer <jwt>` header linked to an unrevoked server session.

---

## 1. Authentication & RBAC (`/api/v1/auth`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/auth/bootstrap-status` | Public | Returns `{ needs_bootstrap, total_users }` |
| `POST` | `/auth/bootstrap` | Public (0 users only) | Creates initial `super_admin` (`409` once initialized) |
| `POST` | `/auth/login` | Public | Verifies PBKDF2 hash and issues revocable session JWT |
| `POST` | `/auth/logout` | Authenticated | Immediately revokes active session `jti` in SQLite |
| `GET` | `/auth/me` | Authenticated | Returns current user profile and derived permissions |
| `GET` | `/auth/users` | `super_admin` | Lists staff accounts (never exposes password hashes) |
| `POST` | `/auth/users` | `super_admin` | Creates `super_admin`, `queue_manager`, or `counter_operator` |
| `PATCH` | `/auth/users/{user_id}` | `super_admin` | Updates role, assigned counter, active status, or password |
| `DELETE` | `/auth/users/{user_id}` | `super_admin` | Removes non-self account |

---

## 2. Health, Venues & Services
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Liveness probe and SQLite connectivity verification |
| `GET` | `/services` | Public | Supported service categories (`GEN`, `BNK`, `DOC`, `SUP`, `PRI`) |
| `GET` | `/venues` | Public | List configured multi-domain service venues |
| `GET` | `/venues/{venue_id}` | Public | Retrieve single venue configuration |
| `PATCH` | `/venues/{venue_id}` | `super_admin` | Update `sla_wait_minutes` and `max_zone_capacity` |
| `GET` | `/venues/{venue_id}/settings` | Public | Retrieve persisted operational, IoT, display & AI settings |
| `PUT` | `/venues/{venue_id}/settings` | `super_admin` | Persist operational, routing, IoT, display & AI settings in SQLite |

---

## 3. Tokens, Queues & Counters
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/tokens` | Public / Staff | Generate unique digital token, queue position & wait estimate |
| `GET` | `/tokens/{token_identifier}` | Public / Staff | Retrieve token receipt status & queue position |
| `GET` | `/venues/{venue_id}/queues` | Public / Staff | Independent waiting/serving snapshots per service category |
| `GET` | `/venues/{venue_id}/counters` | Public / Staff | List counters and active desk assignments |
| `GET` | `/tokens`, `/venues/{venue_id}/tokens` | Authenticated Staff | Filterable visitor/token directory |
| `POST` | `/counters` | `super_admin`, `queue_manager` | Create service counter (`409` on duplicate venue code) |
| `POST` | `/venues/{venue_id}/queues/{service_category}/call-next` | `super_admin`, `queue_manager` | Call next Waiting token for a category |
| `POST` | `/counters/{counter_id}/call-next` | Admin / Manager / Assigned Operator | Transactionally call next compatible token (`BEGIN IMMEDIATE`) |
| `POST` | `/counters/{counter_id}/recall`, `complete`, `skip` | Admin / Manager / Assigned Operator | Manage current desk token & broadcast WS updates |
| `PATCH` | `/counters/{counter_id}/status` | Admin / Manager / Assigned Operator | Toggle `online`, `paused`, or `offline` |
| `POST` | `/tokens/{id}/recall`, `complete`, `skip` | Admin / Manager / Assigned Counter Token | Direct token lifecycle transitions |
| `PATCH` | `/tokens/{id}/status` | Admin / Manager / Assigned Counter Token | Transition status (validates counter requirement on `Serving`) |
| `POST` | `/tokens/{id}/cancel`, `PATCH /tokens/{id}` | `super_admin`, `queue_manager` | Cancel, update priority/notes, or transfer service stage |

---

## 4. Visitor Notifications & Token Tracking
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/tokens/{token_identifier}/track` | Public | Live position, `people_ahead`, `turn_approaching`, wait & alerts |
| `GET` | `/tokens/{token_identifier}/notifications` | Public | Persisted deduplicated in-app notifications for token |
| `POST` | `/tokens/{token_identifier}/notifications/read-all` | Public | Mark token notifications read |
| `GET` | `/notifications/channels` | Public | Active (`in_app`, `browser_push`) & future (`sms`, `whatsapp`) channels |
| `POST` | `/notifications/extensions/preview` | Public | Preview optional SMS/WhatsApp message payload |

---

## 5. Queue Optimization, ML Prediction & Analytics
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/venues/{venue_id}/optimization` | `super_admin`, `queue_manager` | Read-only bottlenecks, utilization %, long waits & recommendations |
| `POST` | `/venues/{venue_id}/optimization/apply` | `super_admin`, `queue_manager` | Execute admin-confirmed recommendation (`activate_counter`, etc.) |
| `GET` | `/ml/status` | `super_admin`, `queue_manager` | Model maturity (`experimental`/`calibrated`), MAE, RMSE, R², logs |
| `GET` | `/venues/{venue_id}/ml/predict` | `super_admin`, `queue_manager` | Live ML wait-time + confidence interval prediction |
| `POST` | `/ml/predict` | `super_admin`, `queue_manager` | Interactive custom what-if prediction |
| `POST` | `/ml/retrain` | `super_admin` | Retrain Scikit-learn wait & surge models from SQLite `ServiceLog` |
| `GET` | `/venues/{venue_id}/analytics/summary` | `super_admin`, `queue_manager` | Summary status/category counts |
| `GET` | `/venues/{venue_id}/analytics/dashboard` | `super_admin`, `queue_manager` | Full DB analytics filtered by `today`, `7d`, `30d`, or `custom` |
| `GET` | `/venues/{venue_id}/analytics/export` | `super_admin`, `queue_manager` | Download multi-section CSV analytics & token audit report |

---

## 6. IoT Telemetry & Simulator (`/api/v1/iot`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/iot/mqtt/status` | `super_admin`, `queue_manager` | Live MQTT bridge connection & validation error stats |
| `GET` | `/venues/{venue_id}/iot/status` | `super_admin`, `queue_manager` | Sensor nodes (`Online`/`Offline`/`Error`, occupancy, in/out counts) |
| `GET` | `/venues/{venue_id}/iot/logs` | `super_admin`, `queue_manager` | Persisted `SensorEventLog` stream |
| `GET` | `/iot/simulator` | `super_admin`, `queue_manager` | Current simulation vs hardware mode & tick interval |
| `POST` | `/iot/telemetry` | `super_admin` or `X-API-Key` | Validated HTTP telemetry ingestion for ESP32/CLI simulator |
| `POST` | `/iot/simulator/config`, `tick` | `super_admin` | Switch simulation/hardware mode or trigger simulation tick |
| `POST` | `/iot/devices/{device_id}/action` | `super_admin` | Manual `+entry`, `-exit`, `surge`, `reset`, or fault state simulation |

---

## 7. AI Copilot & Visitor Support (`/api/v1/ai`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/ai/status` | Public | Non-secret Gemini API integration status & active model |
| `POST` | `/venues/{venue_id}/ai/insights` | `super_admin`, `queue_manager` | Natural-language queue insights (Gemini API or deterministic DB fallback) |
| `POST` | `/venues/{venue_id}/ai/visitor-support` | Public | Visitor support concierge grounded in safe venue & optional token status |

---

## 8. Real-Time WebSockets (`/api/v1/ws`)
- `WS /api/v1/ws/queue?venue_id={venue_id}` — Streams `queue_synced`, `token_created`, `token_called`, `token_recalled`, `token_serving`, `token_completed`, `token_skipped`, `token_cancelled`, `counter_updated`, and `iot_telemetry` payloads (supports `"ping"`/`"pong"` keepalive).
- `WS /api/v1/ws/track/{token_identifier}` — Streams `tracking_synced` and live token position, wait-time, and new notification updates exclusively for that visitor token.
