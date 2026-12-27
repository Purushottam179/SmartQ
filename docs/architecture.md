# SmartQ System Architecture

## 1. Problem Analysis & Multi-Domain Requirements

Queue friction looks different across public-service environments, yet shares common root causes: lack of real-time visibility, static counter allocation, and inability to account for walk-in physical congestion alongside digital/printed tokens.

| Domain | Core Queue Challenges | SmartQ Adaptations |
| :--- | :--- | :--- |
| **Hospitals (OPD / Lab / Pharmacy)** | Urgent triage cases, elderly/pregnant priority, variable consultation lengths, patient privacy | Priority tiers (`emergency`, `priority`, `standard`), anonymized token codes (`OPD-104`), department routing |
| **Banks (Teller / Loans / KYC)** | Multi-service counter specialization, lunch/closing surges, high variance between cash vs loan queries | Skill-based counter mapping, ML wait-time prediction per service type, counter load balancing |
| **Railway Stations (PRS / Unreserved / Enquiry)** | High footfall density, physical lines without digital tokens, sudden train-arrival bursts | **Ultrasonic physical line depth** + **IR directional counters** estimate crowd size even without tokens |
| **Government Offices (Passport / RTO / Citizen Centers)** | Multi-stage verification workflows, uneven counter utilization, compliance SLA tracking | Multi-stage token transfers (`stage_1 -> stage_2`), SLA breach alerts, bottleneck detection |

---

## 2. High-Level Architecture

SmartQ uses a **decoupled 4-tier event-driven architecture**:

```text
+-------------------------------------------------------------------------+
|                        1. EDGE / IoT TIER (iot/)                        |
|  [ESP32 + Dual IR Sensors]  ---> Directional Footfall (In / Out)        |
|  [ESP32 + Ultrasonic HC-SR04] -> Physical Queue Depth & Occupancy       |
|  [Python IoT Simulator] -------> Demo & Load-Test Telemetry             |
+-----------------------------------+-------------------------------------+
                                    | MQTT (JSON over TCP/1883)
                                    v
+-------------------------------------------------------------------------+
|                      2. INTELLIGENCE TIER (ml/)                         |
|  [Feature Engineering] <---- Historical SQLite Service Logs & Telemetry |
|  [Wait-Time Regressor] ----> Scikit-learn RandomForest / GBR (.joblib)  |
|  [Surge Classifier]    ----> Normal / Moderate / Bottleneck Risk        |
+-----------------------------------+-------------------------------------+
                                    | Model Artifacts & Feature Contract
                                    v
+-------------------------------------------------------------------------+
|                    3. BACKEND & DATA TIER (backend/)                    |
|  [MQTT Ingest Worker] ---> Parses telemetry -> Persists SensorEvents    |
|  [Queue & Routing Engine] -> Priority scheduling & Counter matching     |
|  [ML Inference Service] ---> Live wait-time & surge predictions         |
|  [Alert Engine] -----------> SLA & overcrowding triggers                |
|  [FastAPI REST API] -------> /venues, /counters, /tokens, /iot, /analytics |
|  [SQLite Database] --------> Venues, Counters, Tokens, SensorEvents, Logs|
+-----------------------------------+-------------------------------------+
                                    | HTTP / JSON (REST APIs)
                                    v
+-------------------------------------------------------------------------+
|                   4. PRESENTATION TIER (frontend/)                      |
|  [Admin Command Center]   -> Multi-venue KPIs, alerts, counter control  |
|  [Self-Service Kiosk]     -> Token issuance + live ML wait estimate     |
|  [Counter Staff Console]  -> Call Next, Serve, Skip, Transfer stage     |
|  [Public TV Display Board]-> Now Serving + Physical Zone Occupancy      |
|  [Analytics Studio]       -> Chart.js trends, forecasts & accuracy      |
+-------------------------------------------------------------------------+
```

---

## 3. Core Architectural Principles

1. **Hybrid Physical + Digital Awareness**: IR sensors measure net people inside a waiting hall (`in - out`), while Ultrasonic sensors mounted at queue lanes measure physical occupancy/depth. Both feed into the ML feature vector so predictions stay accurate even during un-ticketed surges.
2. **Domain-Agnostic Core, Configurable Presets**: Switching between Hospital, Bank, Railway Station, and Government Office happens via database venue profiles and service configurations rather than duplicating code.
3. **Training-Serving Feature Parity**: `ml/src/features.py` defines the feature extraction contract shared by offline Scikit-learn training and online FastAPI inference.
4. **Hardware Resilience for Hackathon Demos**: `backend/app/services/mqtt_service.py` ingests live ESP32 MQTT messages seamlessly, while `iot/simulator/sensor_simulator.py` and an optional REST telemetry endpoint (`/api/v1/iot/telemetry`) guarantee zero single points of failure during live judging.
5. **Clear Upgrade Path (Scalability)**:
   - **Database**: SQLAlchemy repository abstraction enables migrating from SQLite to PostgreSQL with a connection-string change.
   - **Messaging**: Mosquitto can be swapped for a managed MQTT broker (HiveMQ / EMQX / AWS IoT Core) via `.env`.
   - **Real-time UI**: Frontend polling hooks (`usePolling.ts`) can later upgrade cleanly to WebSockets or Server-Sent Events without altering page components.
