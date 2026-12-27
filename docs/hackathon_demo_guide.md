# SmartQ Live Hackathon Demo Playbook

Follow this 4-minute script during live hackathon judging to showcase every SmartQ subsystem cleanly without physical hardware failures.

---

## Pre-Demo Verification (1 Minute)

1. Start Backend: `cd backend && uvicorn app.main:app --host 0.0.0.0 --port 8000`
2. Start Frontend: `cd frontend && npm run dev`
3. Open `http://localhost:5173` and complete **Initialize Super Admin** (or sign in). Optionally create a **Queue Manager** (`manager`) and **Counter Operator** (`operator1` assigned to `cnt-hub-1`) under **Users & Roles**.
4. Open two browser tabs side-by-side for live WebSocket synchronization:
   - Tab A: Main Dashboard (`http://localhost:5173`)
   - Tab B: Standalone Lobby TV Display (`http://localhost:5173/?mode=tv`)

---

## 4-Minute Judging Walkthrough

1. **Multi-Domain Architecture & Role Security (0:00 – 0:45)**
   - Switch between seeded venues in the top selector (**SmartQ Service Hub**, **City General Hospital**, **Metro Central Bank**, **Central Railway Station**).
   - Briefly highlight **Users & Roles** (`PBKDF2-SHA256` hashing, session revocation, Counter Operator desk scoping).

2. **Token Issuance, Live Tracking & Browser Notifications (0:45 – 1:45)**
   - Go to **Token Generation**, issue a `standard` token and a `priority` / `emergency` token, and click **Print Digital Receipt** or **Track Live**.
   - Click **Enable Browser Alerts** in **Visitor Token Tracker**, then call tokens ahead in **Live Queue Monitor** → watch **Turn Approaching**, **Token Called (Counter X)**, **Completed**, and Web Speech voice announcement (`?mode=tv`) update live over WebSockets!

3. **IoT People-Counting Simulator & Bottleneck Optimization (1:45 – 2:45)**
   - Open **IoT Device Monitor** showing clear distinction between **Virtual Simulation Mode** and **Real Hardware Mode** (`GPIO 32/33` IR + MQTT wiring).
   - Click **Simulate Surge** on Dashboard or IoT Monitor → inspect the **Queue Congestion (`High` / `Critical`)** tier and the **Intelligent Queue Optimization** recommendation (*"Consider activating standby counter..."*).
   - Click **Confirm & Apply** to prove human-in-the-loop administrator confirmation activates the counter safely while respecting service compatibility and priority order.

4. **ML Predictions & Database Analytics Export (2:45 – 4:00)**
   - Open **Analytics & Reports**: switch between **Today**, **Last 7 Days**, **Last 30 Days**, and **Custom Range** filters; inspect interactive Chart.js graphs (**Visitors/Day & Week**, **Peak Hours**, **Counter Utilization**, **Congestion History**) powered by SQLite, and click **Download CSV Report**.
   - Run a **What-If ML Prediction** (`POST /api/v1/ml/predict`) showing confidence intervals and experimental vs calibrated model transparency.
