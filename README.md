# LastMile Delivery Tracker

Live Deployment: https://last-mile-delivery-tracker-eosin.vercel.app/

## 1. Project Overview

**LastMile Delivery Tracker** is a full-stack, multi-platform logistics and last-mile fulfillment platform spanning **Web (React + Vite)**, **Mobile (React Native + Expo)**, and a centralized **Node.js + Express 5 + Socket.IO + PostgreSQL (Neon / Prisma)** backend.

The platform connects three role-based portals in real time:
- **Administrator (Web & Mobile):** Supervises fleet operations, uses an **AI Logistics Recommendation Agent** (SQL analytics + statistical forecasting + Gemini-grounded advisor), executes **Weighted Intelligent Agent Assignment** and overrides, monitors **Live GPS Fleet Maps**, configures **AI Dynamic Pricing Policies**, tracks COD/failed deliveries, and audits order chat history.
- **Customer — Sender & Receiver (Web & Mobile):** Books shipments with separate Sender and Receiver details, scans parcels via **Live Camera AI Dimension & Object Detection**, estimates dynamic shipping costs, tracks live order milestones with **Multi-Factor AI ETA**, confirms deliveries, submits ratings, and uses a **Floating 1-on-1 Delivery Chat** popup.
- **Delivery Agent (Web & Mobile):** Toggles availability, streams real-time device GPS coordinates, manages assigned deliveries, logs recipient delivery confirmation or structured failure reasons, and communicates directly with Senders and Receivers via the **Floating Delivery Chat** popup.

---

## 2. System Architecture Diagram

![System Architecture Diagram](architecture_diagram.png)

---

## 3. Core & AI Features

### AI & Machine Learning Subsystems

1. **AI Logistics Recommendation Agent (Admin Only)**
   - **SQL Analytics Engine (`prisma.$queryRaw`):** Aggregates live shipment volume, fulfillment duration (`AVG` & `PERCENTILE_CONT` median hours), failure rates, customer ratings, pincode zone clusters, origin-destination route corridors, IST hourly traffic windows, and agent performance metrics.
   - **7-Day Zone Demand Forecasting:** Combines Ordinary Least Squares (OLS) linear trend regression (`slope`, `rSquared`), Exponential Smoothing ($\alpha = 0.35$), day-of-week seasonality multipliers, and confidence intervals (`lowerBound` / `upperBound`) across top zones.
   - **Spatial Agent Coverage & Route Diagnostics:** Uses Haversine distance (`6.5 km` radius) from online agents' live coordinates (`AgentLocation`) to active zone centroids to pinpoint deployment deficits, delay-prone zones, and inefficient corridors.
   - **Fleet Utilization Classification:** Applies Bayesian-smoothed reliability scoring and fleet mean/standard-deviation thresholds to classify agents as `OVERLOADED`, `UNDERUTILIZED`, `BALANCED`, or `TOP` performers, suggesting concrete workload rebalancing.
   - **Time-Slot Optimization:** Evaluates 3-hour IST dispatch slots (`06:00–09:00` through `00:00–06:00`) to highlight optimal low-delay windows and peak rush hours.
   - **Grounded LLM Explanations & Conversational Q&A:** Uses **Google Gemini (`gemini-2.5-flash`)** strictly grounded in verified SQL context (with deterministic SQL fallback), interactive SVG forecast & risk charts, priority/confidence badges, and persistent **Accept / Reject** decision tracking (`LogisticsRecommendationDecision`).

2. **Weighted Intelligent Delivery Agent Assignment**
   - Deterministic scoring algorithm (0–100) evaluating all online agents using actual database history:
     - **Pickup Proximity:** `30%` (exponential decay over Haversine GPS distance; neutral `50/100` fallback if GPS is missing)
     - **Delivery Success Rate:** `25%` (Bayesian-smoothed around an `80%` baseline)
     - **Current Workload:** `20%` (active job queue vs capacity)
     - **Customer Rating:** `15%`
     - **On-Time Delivery Rate:** `10%` (within 24h SLA)
   - Supports Admin **Auto-Assign Recommended** and **Manual Override** with transparent score breakdowns, duplicate-assignment protection, delivered-order lock, and full `AssignmentHistory` audit logging.

3. **Multi-Factor AI Delivery ETA Prediction**
   - Prioritizes real-time traffic and active route legs alongside historical fleet travel time, agent's previous delivery durations, area/pincode delay & failure history, package size/weight, object handling time, COD collection friction, and active driver queue depth.

4. **Dynamic AI Pricing, Object Category & Distance Rate Engine**
   - Combines **10 Object Category Base Prices** (`Electronics ₹200`, `Furniture & Home Decor ₹250`, `Home Appliances ₹150`, `Sports & Fitness ₹120`, `Medical & Healthcare ₹100`, `Other ₹100`, `Beauty & Personal Care ₹80`, `Food & Groceries ₹60`, `Clothing & Apparel ₹50`, `Documents & Stationery ₹40`), **Dynamic Route Distance Fare** (`₹30` minimum for first `1.5 km` + `₹20/km` thereafter), **Admin-Policy-Bounded AI Adjustments**, and optional COD charges.

5. **Live Camera Parcel Dimension & Object Scanner (`gemini-2.5-flash`)**
   - Evaluates live camera framing/lighting, estimates `lengthCm`, `widthCm`, `heightCm`, and `estimatedWeightKg`, calculates volumetric weight ($L \times W \times H / 5000$), and classifies `objectType` directly into the booking form on both Web and Mobile.

### Operations, Communication & Performance

6. **Separate Sender & Receiver Lifecycle**
   - Stores independent Sender and Receiver details (`Name`, `Phone`, `Email`, `Address`) on every `Order` while linking both the booking customer (`customerId`) and matched receiver account (`receiverCustomerId`) for dual tracking, email alerts, and delivery recipient confirmation (`deliveredToName`, `deliveryConfirmedAt`).

7. **Floating 1-on-1 Delivery Chat Assistant (Web & Mobile)**
   - Bottom-right chatbot-style popup widget supporting isolated 1-on-1 channels (`SENDER_AGENT`, `RECEIVER_AGENT`, `SENDER_RECEIVER`) enforced by RBAC and per-channel Socket.IO rooms (`chat:order:<id>:<channel>`).
   - **Role-Filtered Contact Numbers:** Sender and Receiver interfaces display only the assigned Delivery Agent's phone number and click-to-call button; Delivery Agent interfaces display Sender and Receiver phone numbers and click-to-call buttons.
   - Includes quick-reply chips, real-time Socket.IO delivery, `SENDER ↔ RECEIVER` messaging before agent assignment, auto-archiving on `DELIVERED` / `CANCELLED`, and Admin read-only audit reference.

8. **Live GPS Tracking, Automated Emails & Printable Receipts**
   - Real-time driver GPS broadcasting (`agent:location` Socket.IO event), interactive **Leaflet** (Web) and **WebView Leaflet** (Mobile) maps, **Geoapify** address autocomplete/routing, HTML milestone emails via **Nodemailer**, and printable/shareable receipts on Mobile (`expo-print`, `expo-sharing`).

9. **Backend Latency & Caching Optimizations**
   - In-memory TTL caching with in-flight request deduplication (`TtlCache`: `sharedOrdersCache`, `sharedCustomersCache`, `authUserCache`), flat batch database hydration, Neon PostgreSQL warmup/keepalive pings, and non-blocking background GPS sync on login.

---

## 4. Tech Stack

| Component | Technologies | Description |
|---|---|---|
| **Web Frontend** | React 19, Vite 8, CSS Variables, SVG Charts, Lucide React, Leaflet, Socket.IO Client | Multi-role SPA with dark/light mode, SVG analytics charts, maps, and floating chat |
| **Mobile App** | React Native 0.88, Expo ~58, Expo Camera/Location/Print/Sharing, React Native SVG & WebView, AsyncStorage, Socket.IO Client | Cross-platform Android/iOS client via Expo Go with live camera scanning, GPS, and floating chat |
| **Backend** | Node.js (ESM), Express 5, Socket.IO 4, Zod, Morgan | Modular controller/service REST API, RBAC middleware, caching, and WebSocket server |
| **Database & ORM** | PostgreSQL (Neon), Prisma ORM 6 (`@prisma/client`, `pg`) | Schema management, relational queries, and raw SQL analytical aggregations |
| **AI & Vision** | Google Gemini (`gemini-2.5-flash`), OLS Linear Regression, Exponential Smoothing, Bayesian Scoring | Parcel vision metrology, dynamic pricing, ETA prediction, demand forecasting, and Admin AI Q&A |
| **Maps & Notifications** | Geoapify API, Leaflet.js, Nodemailer SMTP | Address autocomplete, routing, live maps, and automated HTML status emails |

---

## 5. Database Design ([`backend/prisma/schema.prisma`](backend/prisma/schema.prisma))

- `User`, `AdminProfile`, `CustomerProfile`, `AgentProfile`, `AgentLocation`
- `Order` (dimensions, billable weight, object type, pricing breakdown, separate sender/receiver metadata, recipient confirmation, ratings)
- `TrackingHistory`, `AssignmentHistory`, `Reschedule`, `Notification`
- `DeliveryChatSession`, `DeliveryChatMessage` (per-channel 1-on-1 threads + message types)
- `LogisticsRecommendationDecision` (Admin `ACCEPTED` / `REJECTED` decision audit & metric snapshots)

---

## 6. Key API Endpoints

| Area | Method & Endpoint | Access | Description |
|---|---|---|---|
| **Auth** | `POST /api/auth/login` | Public | Authenticates user, returns JWT (`7d`), profile, and optional agent GPS sync |
| **Auth** | `POST /api/auth/activate-agent` | Public | Sets initial password for pre-registered customer/agent accounts |
| **Auth** | `POST /api/auth/change-password` | Private | Updates account password |
| **Admin AI Agent** | `GET /api/admin/ai-agent/insights` | Admin | Runs SQL analytics, 7-day forecast, slot/route/fleet models, and LLM briefing |
| **Admin AI Agent** | `POST /api/admin/ai-agent/chat` | Admin | Conversational logistics Q&A grounded in live SQL metrics |
| **Admin AI Agent** | `POST /api/admin/ai-agent/recommendations/:key/decision` | Admin | Saves `ACCEPTED` / `REJECTED` recommendation decision |
| **Admin Ops** | `GET /api/admin/dashboard`, `GET /api/admin/live-map` | Admin | Fleet metrics and live agent/order map coordinates |
| **Orders** | `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id` | Admin, Customer | Creates and retrieves shipments scoped by role/party |
| **Orders** | `POST /api/orders/estimate`, `POST /api/orders/detect-dimensions` | Admin, Customer | Dynamic pricing estimate and Gemini camera parcel metrology |
| **Orders** | `GET /api/orders/:id/eta` | Admin, Customer, Agent | Multi-factor AI ETA prediction |
| **Orders** | `GET /api/orders/:id/agent-recommendations`, `PATCH /api/orders/:id/assign-agent` | Admin | Weighted driver ranking, auto-assign, and override |
| **Orders** | `PATCH /api/orders/:id/status`, `PATCH /api/orders/:id/price`, `POST /api/orders/:id/feedback` | Role-scoped | Status/price updates and post-delivery customer rating |
| **Delivery Chat** | `GET /api/orders/:id/chat`, `POST /api/orders/:id/chat/messages` | Admin (RO), Customer, Agent | Channel-isolated 1-on-1 chat (`SENDER_AGENT`, `RECEIVER_AGENT`, `SENDER_RECEIVER`) |
| **AI Pricing** | `GET/PUT /api/rates/ai-policy`, `POST /api/rates/ai-policy/reset`, `POST /api/rates/ai-simulate` | Admin | Manages and simulates AI pricing rules |
| **Users** | `/api/customers`, `/api/agents`, `/api/agent-dashboard/*` | Admin / Agent | Customer/agent CRUD, availability, live GPS updates, and driver orders |

---

## 7. Project Structure

```text
LastMile-Delivery-Tracker/
├── backend/
│   ├── prisma/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── config/
│   │   │   ├── ai-pricing-policy.json
│   │   │   └── prisma.js
│   │   ├── controllers/
│   │   │   ├── admin.controller.js
│   │   │   ├── agent.controller.js
│   │   │   ├── agentDashboard.controller.js
│   │   │   ├── auth.controller.js
│   │   │   ├── customer.controller.js
│   │   │   ├── deliveryChat.controller.js
│   │   │   ├── logisticsAiAgent.controller.js
│   │   │   ├── order.controller.js
│   │   │   └── rate.controller.js
│   │   ├── middleware/
│   │   │   ├── auth.middleware.js
│   │   │   └── role.middleware.js
│   │   ├── routes/
│   │   │   ├── admin.routes.js
│   │   │   ├── agent.routes.js
│   │   │   ├── agentDashboard.routes.js
│   │   │   ├── auth.routes.js
│   │   │   ├── customer.routes.js
│   │   │   ├── order.routes.js
│   │   │   └── rate.routes.js
│   │   ├── services/
│   │   │   ├── agent.service.js
│   │   │   ├── agentAssignment.service.js
│   │   │   ├── aiPricing.service.js
│   │   │   ├── customer.service.js
│   │   │   ├── deliveryChat.service.js
│   │   │   ├── email.service.js
│   │   │   ├── etaPrediction.service.js
│   │   │   ├── logisticsAiAgent.service.js
│   │   │   ├── order.service.js
│   │   │   └── visionDimension.service.js
│   │   ├── utils/
│   │   │   ├── cache.js
│   │   │   ├── generateToken.js
│   │   │   ├── orderNumber.js
│   │   │   └── partyValidation.js
│   │   ├── app.js
│   │   └── server.js
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── AiEtaCard.jsx
│   │   │   ├── AssignAgentModal.jsx
│   │   │   ├── DeliveryChatPanel.jsx
│   │   │   ├── FloatingDeliveryChat.jsx
│   │   │   ├── Header.jsx
│   │   │   ├── LiveCameraDimensionScanner.jsx
│   │   │   ├── LiveRouteMap.jsx
│   │   │   └── Sidebar.jsx
│   │   ├── modules/
│   │   │   ├── AgentDashboard.jsx
│   │   │   ├── AgentsModule.jsx
│   │   │   ├── AiLogisticsAgentModule.jsx
│   │   │   ├── AnalyticsModule.jsx
│   │   │   ├── CODChargesModule.jsx
│   │   │   ├── CustomerDashboard.jsx
│   │   │   ├── CustomersModule.jsx
│   │   │   ├── DashboardHome.jsx
│   │   │   ├── FailedDeliveriesModule.jsx
│   │   │   ├── LiveMapModule.jsx
│   │   │   ├── NotificationsModule.jsx
│   │   │   ├── OrdersModule.jsx
│   │   │   ├── RatesModule.jsx
│   │   │   ├── SettingsModule.jsx
│   │   │   └── TrackingHistoryModule.jsx
│   │   ├── utils/
│   │   │   ├── addressAndVision.js
│   │   │   ├── api.js
│   │   │   ├── mapTiles.js
│   │   │   └── objectTypes.js
│   │   └── App.jsx
│   └── package.json
└── mobile/
    ├── App.js
    ├── package.json
    └── src/
        ├── components/
        │   ├── admin/
        │   ├── customer/
        │   ├── AiEtaCard.jsx
        │   ├── DeliveryChatPanel.jsx
        │   ├── FloatingDeliveryChat.jsx
        │   ├── LeafletMapView.jsx
        │   ├── LiveCameraDimensionModal.jsx
        │   ├── SelectPickerModal.jsx
        │   ├── SidebarDrawer.jsx
        │   ├── StatusBadge.jsx
        │   ├── Toast.jsx
        │   └── TopHeader.jsx
        ├── screens/
        │   ├── AdminDashboardScreen.jsx
        │   ├── AgentDashboardScreen.jsx
        │   ├── AuthScreen.jsx
        │   └── CustomerDashboardScreen.jsx
        ├── theme/
        │   └── colors.js
        └── utils/
            ├── addressAndVision.js
            ├── api.js
            ├── location.js
            └── objectTypes.js
```

---

## 8. Setup & Running Locally

### 1. Environment Variables
Create `backend/.env` from [`backend/.env.example`](backend/.env.example):
```text
DATABASE_URL="postgresql://username:password@host:5432/neondb?sslmode=require"
JWT_SECRET="your_jwt_secret_key"
PORT=5000
GEOAPIFY_API_KEY="your_geoapify_api_key"
GEMINI_API_KEY="your_gemini_api_key"
SMTP_HOST="smtp.gmail.com"
SMTP_PORT=587
SMTP_USER="your_email@gmail.com"
SMTP_PASS="your_app_password"
SMTP_FROM="LastMile Logistics <your_email@gmail.com>"
```

### 2. Backend Setup
```bash
cd backend
npm install
npx prisma generate
npx prisma db push
npm run dev
```

### 3. Web Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173 in your browser.

### 4. Mobile App Setup (Expo Go)
```bash
cd mobile
npm install
npm start
```
Ensure your phone and computer are on the same Wi-Fi network, open **Expo Go**, and scan the QR code or enter the `exp://<your-lan-ip>:8081` URL. [`mobile/src/utils/api.js`](mobile/src/utils/api.js) automatically detects your Expo LAN host and connects to port `5000`.
