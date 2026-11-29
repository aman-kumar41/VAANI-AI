# VAANI-AI (वाणी AI)
### Multilingual Voice Intelligence & Telephony Platform for Bharat

[![Node.js](https://img.shields.io/badge/Node.js-20_LTS-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19.3-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.4-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Express](https://img.shields.io/badge/Express-5.3-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Gemini](https://img.shields.io/badge/Google_Gemini-2.5_Flash-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL_Mode-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Tests](https://img.shields.io/badge/Automated_Tests-122_Passing-success)](file:///D:/Vaani-AI)
[![Accessibility](https://img.shields.io/badge/Accessibility-WCAG_2.1_AA_Aligned-blueviolet)](file:///D:/Vaani-AI)

**VAANI-AI** is a voice-first multilingual intelligence platform engineered specifically for the linguistic and digital accessibility landscape of India. By pairing **Google Gemini 2.5 Flash** with **Google Cloud Neural Indic Text-to-Speech** and an **Express Telephony State Machine**, VAANI-AI enables conversational access to digital services across **Hindi (हिन्दी)**, **Gujarati (ગુજરાતી)**, and **Indian English (en-IN)** through standard web browsers or plain telephone calls.

---

## 1. Project Overview & Problem Statement

### The Digital Linguistic Divide
Over 900 million Indian citizens are native speakers of regional Indic languages, yet the majority of e-governance portals, banking platforms, and healthcare booking services remain designed English-first for desktop browsers and high-end smartphones.

When a rural artisan in Gujarat, an elderly citizen in Uttar Pradesh, or a user with visual or motor impairments attempts to book a clinic appointment, submit a municipal grievance, or track an essential delivery, they encounter three core barriers:
1. **The Vernacular Chasm:** Rigid web forms lack real-time conversational understanding in Indic languages and code-mixed speech ("Hinglish" and "Gujlish").
2. **Telephony Exclusion:** Most AI assistants require a browser, JavaScript runtime, and high-speed data, leaving feature phone users on 2G/PSTN networks disconnected from automated digital services.
3. **Form Friction & Drop-Off:** Complex multi-field forms experience high abandonment rates among first-time digital users due to dense input schemas and validation errors.

### The VAANI-AI Solution
VAANI-AI replaces manual typing and multi-step menu navigation with a **spoken conversational interface**. A user speaks naturally — whether in Devanagari Hindi, Gujarati script, or code-mixed phrases — and VAANI-AI's streaming NLP engine extracts structured data, validates required parameters, asks clarifying questions, and commits transactional records with two-phase verbal confirmation.

---

## 2. Application Screenshots

### Unified Multilingual Operations Dashboard
![VAANI-AI Multilingual Dashboard](docs/screenshots/dashboard_overview.png)
*The central operations cockpit featuring live language switching (English, Hindi, Gujarati), daily voice briefing audio controls, upcoming appointments, real-time logistics tracking, and support ticket triage.*

---

### Dual-Pane AI Phone Agent Simulator & Real-Time TwiML Inspector
![AI Phone Agent Simulator](docs/screenshots/phone_agent_simulator.png)
*Developer and evaluation console featuring an interactive virtual smartphone on the left (keypad, audio waveform, active call state) and live TwiML XML telemetry stream on the right.*

---

### Dual-Speaker Multilingual Conversational Translator
![Live Multilingual Translator](docs/screenshots/multilingual_translator.png)
*Two-way interpreter facilitating real-time dialogue between Gujarati, Hindi, and English with one-click neural audio playback and low-latency script translation.*

---

### Voice-Based Form Assistant & Accessibility Toolbar
![Voice Form Assistant & Accessibility](docs/screenshots/form_assistant_and_a11y.png)
*Zero-typing form assistant extracting structured JSON entities from natural speech alongside the Accessibility toolbar with high-contrast palette and fluid speech controls.*

---

### Verified Mobile Viewport (375×812 Responsive Layout)
![Mobile Responsive Verification](docs/screenshots/phone_agent_mobile.png)
*Mobile view audit on iPhone Mini viewport (375×812) demonstrating clean zero-overflow layout, fluid touch targets, and full access to phone simulation and TwiML inspection.*

---

## 3. Key Capabilities

VAANI-AI is structured into 8 cohesive, independently verifiable feature domains:

| # | Feature | Primary Technology | Description |
| :-: | :--- | :--- | :--- |
| **1** | **AI Phone Call Agent** | Twilio TwiML + State Machine | Inbound and outbound voice agent with interactive DTMF keypad, live speech transcription, and real-time TwiML XML inspection. |
| **2** | **Appointment Booking MVP** | Gemini Intent Engine + SQLite | Hands-free scheduling with natural date/time parsing, slot conflict checking, and two-phase verbal confirmation. |
| **3** | **AI Customer Support Caller** | Grounded FAQ Engine + Ticket Store | Conversational issue reporting in Gujarati, Hindi, and English; generates tracked support tickets with category and priority triage. |
| **4** | **Live Multilingual Translator** | Gemini 2.5 Flash + Cloud TTS | Real-time dual-speaker translation across English, Hindi, and Gujarati with instant neural audio synthesis. |
| **5** | **Voice-Based Form Assistant** | Few-Shot Extraction + Schema Validator | Transforms unstructured spoken speech into validated, structured form records with live confidence preview and manual override. |
| **6** | **Order & Service Tracking** | SQLite Queries + Milestone Engine | Package lookup by tracking number (`VN-4091-EXP`) with visual 5-step delivery pipeline and estimated dispatch ETA. |
| **7** | **Smart Call Summary & Action** | Daily Briefing Engine + Cloud TTS | Morning audio digest synthesizing pending tasks, scheduled appointments, and delivery alerts into a personalized brief. |
| **8** | **Voice Accessibility Assistant** | WCAG 2.1 AA Aligned Engine + Web Speech | High-contrast visual palette (>12:1 contrast ratio), fluid text-scaling controls, screen reader ARIA labels, and voice-assisted navigation. |

---

## 4. How VAANI-AI Works

```
  Caller (Web / PSTN)
         │
         ▼
┌──────────────────┐      Spoken Audio / DTMF
│  Ingress Gateway │ ──────────────────────────────┐
└──────────────────┘                               │
         │                                         ▼
         │ HTTP / JSON                     ┌───────────────┐
         ▼                                 │ Speech-to-Text│
┌──────────────────┐                       │  (Web Speech) │
│ Express 5 Backend│                       └───────────────┘
│  Security Layer  │                               │ Transcript Text
└──────────────────┘                               ▼
         │                                 ┌───────────────┐
         ├────────────────────────────────►│ Google Gemini │
         │                                 │   2.5 Flash   │
         │                                 └───────────────┘
         │                                         │ Structured JSON
         ▼                                         ▼
┌──────────────────┐                       ┌───────────────┐
│ SQLite 3 (WAL)   │◄──────────────────────│ Deterministic │
│ Parameterized DB │   Verified Action     │ Validation &  │
└──────────────────┘                       │ Confirmation  │
         │                                 └───────────────┘
         │ Response Text                           ▲
         ▼                                         │
┌──────────────────┐                               │
│Google Cloud TTS /│───────────────────────────────┘
│ TwiML Generator  │  Synthesized Indic Audio / Carrier XML
└──────────────────┘
```

1. **Audio Ingress:** Spoken user input is captured through the browser's Web Speech Recognition API or via Twilio's telephony `<Gather>` verb.
2. **Intent Parsing & Reasoning:** The transcript is analyzed by Google Gemini 2.5 Flash using few-shot prompts tailored for Indian colloquial phrasing, code-mixed dialects, and script transliteration.
3. **Deterministic Guardrails:** The LLM's output is strictly validated against a typed schema. If essential parameters (e.g. appointment date, patient name, contact number) are missing, the assistant prompts specifically for the missing fields.
4. **Two-Phase Action Confirmation:** Destructive or transactional mutations (e.g. creating a support ticket or cancelling an appointment) require explicit confirmation ("हाँ, कन्फर्म करें" or DTMF `1`) before database commit.
5. **Persistence & Speech Generation:** The verified action is committed to SQLite (WAL mode). Response text is converted to natural Indic speech using Google Cloud Neural2/Wavenet voices or packaged into standard TwiML `<Say>` instructions.

---

## 5. Technical Architecture

VAANI-AI is decoupled into three primary tiers:

### Client Tier (React 19 + Vite 8)
- Single Page Application built on React 19, Vite 8, and semantic CSS (Tailwind-free for granular responsive control).
- Real-time client-side speech processing via HTML5 `webkitSpeechRecognition` and `SpeechSynthesis`.
- Accessibility engine designed to align with WCAG 2.1 AA specifications (high-contrast mode, dynamic rem typography, and ARIA landmarks; formal third-party certification pending).

### Application Tier (Node.js 20 LTS + Express 5)
- RESTful routing strictly organized under `/api` with unified error handling and request logging.
- Authentication layer utilizing signed JSON Web Tokens (JWT) verified against active SQLite user records.
- In-memory sliding-window rate limiters preventing brute-force authentication attempts.
- Telephony controller implementing Twilio HMAC-SHA1 signature verification (`validateTwilioSignature`) and an in-browser telephony state machine.

### Intelligence & Persistence Tier
- **Language Intelligence:** Google Gemini 2.5 Flash SDK (`@google/genai` v3.6) configured for deterministic entity extraction (`temperature: 0.1`, `responseMimeType: 'application/json'`).
- **Speech Synthesis:** Dual-layer architecture combining server-side Google Cloud Text-to-Speech (`@google-cloud/text-to-speech` v7.2) with client-side Web Speech fallback.
- **Relational Storage:** SQLite 3 configured with Write-Ahead Logging (`WAL`), 5000ms busy timeout, and strict foreign key constraints.

---

## 6. Technology Stack

| Layer | Component | Version / Library | Purpose |
| :--- | :--- | :--- | :--- |
| **Frontend** | React SPA | 19.3.1 | Reactive component hierarchy |
| | Build Tooling | Vite 8.4.0 | Development server & production bundling |
| | Icons | Lucide React 1.82.0 | Accessible iconography |
| | Animation | Framer Motion 14.14.0 | Smooth status transitions |
| | Linter | Oxlint 1.94.0 | High-performance AST linting |
| **Backend** | Runtime | Node.js 20 LTS | Asynchronous event-driven backend |
| | Web Framework | Express 5.3.0 | API routing & middleware pipeline |
| | Database Driver | Better-SQLite3 / SQLite3 | Synchronous/asynchronous WAL database |
| | Cryptography | Bcryptjs 3.0.3 & JsonWebToken 9.0.3 | Password hashing & session signing |
| **AI & Speech** | LLM Engine | Google Gemini 2.5 Flash | Multilingual NLU, entity extraction |
| | Cloud TTS | Google Cloud Text-to-Speech 7.2.0 | Neural2 & Wavenet Indic voice generation |
| | Browser STT | Web Speech Recognition API | Live microphone transcription |
| **Telephony** | Voice SDK | Twilio Node Helper 6.3.1 | TwiML XML construction & signature checks |

---

## 7. Project Folder Structure

```
D:\Vaani-AI\
├── backend/
│   ├── data/
│   │   ├── vaani.sqlite               # Active SQLite WAL database
│   │   └── vaani.sqlite.backup-*      # Timestamped recovery checkpoints
│   ├── src/
│   │   ├── config/                    # Environment, CORS, and Twilio configs
│   │   ├── controllers/               # Route controllers (Auth, Appt, Orders, etc.)
│   │   ├── db/                        # Database connection & schema initialization
│   │   ├── middleware/                # JWT auth, Twilio HMAC validation, rate limiting
│   │   ├── routes/                    # Express route declarations under /api
│   │   └── services/                  # Business logic (Gemini, Telephony, TTS, etc.)
│   ├── .env.example                   # Variable templates without credentials
│   ├── package.json                   # Backend dependencies & npm scripts
│   ├── server.js                      # Express HTTP server entrypoint
│   └── test-*.js                      # 7 automated regression test suites (122 tests)
├── frontend/
│   ├── public/                        # Static assets & favicon
│   ├── src/
│   │   ├── components/                # Reusable UI widgets (Orb, Appointments, etc.)
│   │   ├── hooks/                     # Custom hooks (STT, TTS, Audio preview)
│   │   ├── styles/                    # Semantic CSS & accessibility themes
│   │   ├── views/                     # Top-level view modules (Dashboard, PhoneAgent, etc.)
│   │   ├── App.jsx                    # Root application component & view router
│   │   └── main.jsx                   # React DOM initialization
│   ├── package.json                   # Frontend dependencies & npm scripts
│   └── vite.config.js                 # Vite bundler configuration
├── docs/
│   └── screenshots/                   # Authentic project screenshots for GitHub docs
└── README.md                          # Repository documentation
```

---

## 8. Prerequisites

Before installing and running VAANI-AI locally, ensure your environment meets the following requirements:

- **Node.js:** v18.0.0 or v20 LTS (Recommended: Node.js v20.x)
- **npm:** v9.0.0 or higher
- **Browser:** Google Chrome, Microsoft Edge, or any Chromium-based browser supporting the HTML5 Web Speech Recognition API (`webkitSpeechRecognition`)
- **API Keys (Optional for local simulated testing; required for live cloud features):**
  - Google Gemini API Key ([Google AI Studio](https://aistudio.google.com/))
  - Google Cloud Service Account credentials (for Google Cloud Indic TTS)
  - Twilio Account SID & Auth Token (for live carrier telephony webhook validation)

---

## 9. Installation & Local Setup

### Step 1: Clone or Navigate to Project
```bash
cd D:\Vaani-AI
```

### Step 2: Install Backend Dependencies
```bash
cd backend
npm install
```

### Step 3: Configure Environment Variables
Copy `.env.example` to `.env` in the `backend/` directory:
```bash
cp .env.example .env
```
*(On Windows PowerShell: `Copy-Item .env.example .env`)*

Open `backend/.env` and supply your Gemini API key:
```env
PORT=5000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173
GEMINI_API_KEY=your_actual_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
JWT_SECRET=your_super_secret_jwt_key_min_32_characters
DATABASE_PATH=./data/vaani.sqlite
```
*(See Section 10 for complete variable documentation. Optional services can remain blank.)*

### Step 4: Install Frontend Dependencies
```bash
cd ../frontend
npm install
```

---

## 10. Environment Variables

All backend configuration is managed through `backend/.env`. The application contains fail-safe defaults for optional services:

| Variable | Required | Default / Example | Purpose |
| :--- | :-: | :--- | :--- |
| `PORT` | No | `5000` | HTTP port for the Express backend server |
| `NODE_ENV` | No | `development` | Environment mode (`development` or `production`) |
| `CORS_ORIGIN` | No | `http://localhost:5173` | Allowed origin for client requests |
| `MAX_REQUEST_SIZE`| No | `50kb` | Request payload limit to prevent DoS |
| `GEMINI_API_KEY` | **Yes** | `AIzaSy...` | API key powering multilingual NLU & translation |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Target Gemini model version |
| `JWT_SECRET` | **Yes** | `your_secret_key` | Secret used to sign and verify user JWTs |
| `DATABASE_PATH` | No | `./data/vaani.sqlite` | Filepath to persistent SQLite database |
| `TWILIO_ACCOUNT_SID` | Optional | `AC...` | Twilio SID (Required only for live carrier webhooks) |
| `TWILIO_AUTH_TOKEN` | Optional | `auth_token` | Twilio token used for HMAC-SHA1 webhook checks |
| `TWILIO_WEBHOOK_BASE_URL` | Optional | `https://...` | Public webhook URL for Twilio signature validation |
| `GOOGLE_CLOUD_TTS_ENABLED`| Optional | `false` | Set `true` if Google Cloud ADC is configured |

---

## 11. Running the Application

### Start the Backend Server
In a terminal window:
```bash
cd D:\Vaani-AI\backend
npm start
```
*The backend server will start on `http://localhost:5000`.*

### Start the Frontend Client
In a second terminal window:
```bash
cd D:\Vaani-AI\frontend
npm run dev
```
*The Vite development server will start on `http://localhost:5173`.*

Open `http://localhost:5173` in Google Chrome or Edge.

---

## 12. Pre-Configured Demo Credentials

For immediate evaluation, the local SQLite database includes a seeded demo account:

- **Email:** `demo@vaani.ai`
- **Password:** `Demo@1234`
- **One-Click Login:** Click the **"Use Pre-configured Demo Account"** button on the sign-in screen to populate credentials automatically.

---

## 13. Available Scripts

### Backend (`D:\Vaani-AI\backend`)
- `npm start`: Starts the Express server using Node.js (`node server.js`).
- `npm run dev`: Starts the server with Nodemon for hot-reloading during development.
- `node test-day5-phone-agent.js`: Runs Phone Agent simulator automated tests (11 tests).
- `node test-day4-form-accessibility.js`: Runs Form Assistant & A11y tests (10 tests).
- `node test-day3-translator.js`: Runs Multilingual Translator tests (9 tests).
- `node test-day2-support-briefing.js`: Runs Support Tickets & Voice Briefing tests (9 tests).
- `node test-day1-appointments-orders.js`: Runs Appointments & Order Tracking tests (9 tests).
- `node test-telephony-security.js`: Runs HMAC-SHA1 security & header tests (19 tests).
- `node test-telephony-phase9-2.js`: Runs Telephony state machine tests (55 tests).

### Frontend (`D:\Vaani-AI\frontend`)
- `npm run dev`: Launches the Vite local dev server with HMR.
- `npm run build`: Compiles production assets into `frontend/dist/`.
- `npm run lint`: Runs Oxlint over all React components.
- `npm run preview`: Locally previews the compiled production build.

---

## 14. API Overview

All backend endpoints are prefixed with `/api` and return standardized JSON responses:

### Authentication (`/api/auth`)
- `POST /api/auth/register`: Create a new user account.
- `POST /api/auth/login`: Authenticate with email and password; returns JWT token.
- `GET /api/auth/me`: Retrieve profile of currently authenticated user (Bearer token required).

### Appointment Booking (`/api/appointments`)
- `GET /api/appointments`: List appointments belonging to authenticated user.
- `POST /api/appointments`: Book an appointment (validates date format, provider, and conflicts).
- `GET /api/appointments/:id`: Retrieve appointment details by ID.
- `PATCH /api/appointments/:id/cancel`: Cancel an appointment owned by the caller.

### Customer Support Tickets (`/api/support`)
- `POST /api/support/faq`: Grounded FAQ query answering.
- `GET /api/support/tickets`: List caller's support tickets.
- `POST /api/support/tickets`: Create a new support ticket with issue category and priority.
- `GET /api/support/tickets/:id`: Retrieve ticket details by ID.
- `PATCH /api/support/tickets/:id`: Update ticket status or resolution notes.
- `POST /api/support/tickets/:id/escalate`: Escalate ticket to a human representative.

### Order Tracking (`/api/orders`)
- `GET /api/orders`: List user's active orders.
- `POST /api/orders`: Create a tracked order entry.
- `GET /api/orders/track/:trackingNumber`: Lookup real-time tracking milestones by order code.

### AI Intelligence Services (`/api/ai`)
- `POST /api/ai/forms/extract`: Extracts structured form JSON from raw speech transcripts.
- `POST /api/ai/translate`: Translates text between English, Hindi, and Gujarati with zero-overhead identity passthrough.
- `POST /api/ai/briefing`: Synthesizes user's daily morning audio briefing.
- `GET /api/ai/status`: Health and model configuration status.

### Telephony & Simulator (`/api/telephony`)
- `POST /api/telephony/simulate/call`: Initiates a simulated inbound or outbound voice session.
- `POST /api/telephony/simulate/interact`: Sends speech transcript or DTMF digits to the session state machine.
- `POST /api/telephony/simulate/hangup`: Gracefully terminates the session and returns goodbye TwiML.
- `POST /api/telephony/outbound/initiate`: Dispatches a simulated outbound call.
- `POST /api/telephony/incoming`: Public webhook entrypoint strictly validating `X-Twilio-Signature`.

---

## 15. Database Architecture

VAANI-AI uses an embedded **SQLite 3** engine configured with Write-Ahead Logging (`WAL`).

```
┌────────────────────────────────────────────────────────┐
│                        users                           │
│ id (PK) | email | name | password_hash | created_at    │
└────────────────────────────────────────────────────────┘
       │                  │                  │
       ▼                  ▼                  ▼
┌──────────────┐   ┌──────────────┐   ┌──────────────┐
│ appointments │   │    orders    │   │support_ticket│
│ id (PK)      │   │ id (PK)      │   │ id (PK)      │
│ user_id (FK) │   │ user_id (FK) │   │ user_id (FK) │
│ provider_name│   │ tracking_num │   │ issue        │
│ appointment_d│   │ item_name    │   │ category     │
│ start_time   │   │ current_step │   │ priority     │
│ status       │   │ eta_date     │   │ status       │
└──────────────┘   └──────────────┘   └──────────────┘
```

- **Referential Integrity:** All child tables enforce `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`.
- **Query Optimization:** Indexed on `user_id`, `tracking_number`, `status`, and `appointment_date`.
- **Zero In-Memory Bloat:** The database file is located at `backend/data/vaani.sqlite` and backed up regularly via timestamped snapshots.

---

## 16. Security Considerations

VAANI-AI is engineered with a **defense-in-depth security model**:

1. **HMAC-SHA1 Telephony Webhook Verification:** All public telephony webhooks validate incoming requests using official Twilio HMAC-SHA1 signatures (`validateTwilioSignature.js`). Requests with missing or forged `X-Twilio-Signature` headers are rejected with HTTP 403.
2. **Cryptographic User Boundary Isolation:** Users can never access or modify another caller's tickets, orders, or appointments. Every database query enforces explicit `WHERE user_id = ?` parameterization.
3. **Password Security:** Passwords are never stored in plaintext; hashing uses `bcryptjs` with salt rounds = 10.
4. **Credential Isolation:** The `password_hash` column is explicitly excluded from user fetch projections, preventing credential leakage in JSON responses or memory dumps.
5. **Two-Phase Transaction Safeguards:** Sensitive or destructive voice operations (such as cancelling bookings or filing urgent complaints) require explicit verbal or DTMF confirmation before any database record is mutated.
6. **XSS Protection:** Zero instances of `dangerouslySetInnerHTML`, `innerHTML`, or `eval()` exist across the frontend code. All dynamic text is safely escaped through standard React JSX bindings.

---

## 17. Live vs. Simulated Integrations Disclosure

In compliance with hackathon evaluation standards and engineering transparency, the following matrix outlines what runs live against production cloud APIs versus what is simulated safely:

| Subsystem | Verified Mode | Provider / Technology | Architectural Disclosure |
| :--- | :--- | :--- | :--- |
| **Conversational Reasoning** | **LIVE REAL** | Google Gemini 2.5 Flash | Live cloud LLM inference for entity extraction, multilingual translation, and intent classification. |
| **Indic Speech Synthesis** | **LIVE REAL** | Google Cloud Text-to-Speech | Cloud neural synthesis (`hi-IN-Neural2-A`, `gu-IN-Standard-A`) with native Web Speech API fallback. |
| **Microphone Recognition** | **LIVE REAL** | Web Speech API | Native browser microphone transcription in Chrome/Chromium. |
| **Database & Transactions** | **LIVE REAL** | SQLite 3 (WAL Mode) | Persistent relational ACID transactions and parameterized queries. |
| **TwiML Generation Engine** | **LIVE REAL** | Twilio Voice Response SDK | Constructs valid XML TwiML instructions (`<Gather>`, `<Say>`, `<Hangup>`). |
| **Carrier PSTN Telephone Calling** | **SAFELY SIMULATED** | Browser Phone Simulator | Safely simulated in-browser to prevent live carrier toll fraud, spam, and unexpected billing during evaluation. |
| **SMS OTP Delivery** | **SAFELY SIMULATED** | Mock Verification Engine | Controlled verification loop (`123456`) verifying ownership logic without third-party SMS provider charges. |
| **Courier Logistics APIs** | **SAFELY SIMULATED** | Seeded SQLite Timelines | Realistic package checkpoints (`VN-4091-EXP`) avoiding reliance on external courier rate limits. |

---

## 18. Known Limitations

- **Browser Audio Permissions:** The Web Speech Recognition API requires an active microphone permission grant in Chromium-based browsers (Chrome, Edge, Brave). Safari and Firefox provide limited native support for `webkitSpeechRecognition`.
- **Telecom Carrier Calling:** Real mobile network calling (dialing a 10-digit Indian cellular number) is not enabled out of the box because Indian Department of Telecommunications (DoT) and TRAI regulations require commercial DLT entity registration, KYC clearance, and approved SMS sender headers.
- **Local Storage Sessions:** The current hackathon MVP stores the JWT token in `localStorage`. Production hardening will migrate session management to HttpOnly, SameSite=Strict cookies.

---

## 19. Future Roadmap

- [ ] **Phase 1 (Q1 2027):** Upgrade telephony engine from TwiML `<Gather>` to bidirectional WebSocket audio streaming (Twilio Media Streams) for sub-500ms voice interruption.
- [ ] **Phase 2 (Q2 2027):** Complete TRAI DLT registration and integrate Indian telecom SIP trunking (Jio / Airtel) for real +91 cellular voice calling.
- [ ] **Phase 3 (Q3 2027):** Expand language models to 12 additional scheduled Indic languages (Tamil, Telugu, Bengali, Marathi, Kannada, Malayalam, Punjabi, Odia).
- [ ] **Phase 4 (Q4 2027):** Migrate backend persistence to a distributed PostgreSQL cluster (Neon / AWS Aurora) with multi-region read replicas.

---

## 20. Acknowledgements & License

- Built with [Google Gemini 2.5 Flash](https://ai.google.dev/) and [Google Cloud Text-to-Speech](https://cloud.google.com/text-to-speech).
- Interface powered by [React](https://react.dev/), [Vite](https://vitejs.dev/), and [Lucide Icons](https://lucide.dev/).
- Telephony specifications modeled on [Twilio Voice & TwiML](https://www.twilio.com/docs/voice).

This project is developed for hackathon evaluation and licensed under the **MIT License**.
