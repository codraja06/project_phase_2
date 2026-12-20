# CivicTrack AI — API Discovery, Integration & Chatbot Report

> **Security notice:** No API keys, passwords, tokens, connection strings, or private credentials are included in this report.

---

## 1. Providers Discovered, Compared & Selected

### A. AI & Machine Learning

| Capability | Candidates Compared | Selected | Official Documentation | Free Tier / Pricing Notes |
|---|---|---|---|---|
| **Object Detection** | Self-hosted Ultralytics YOLO vs. Google Cloud Vision vs. Roboflow Hosted | **Self-hosted FastAPI + Ultralytics YOLO** | https://docs.ultralytics.com/ | $0 per inference (local/server compute). Four weights loaded (`pothole`, `road_damage`, `garbage_overflow`, `dead_animal_broken_tree`). `broken_streetlight` and `water_leakage` weights not supplied yet. |
| **Before/After Image Comparison** | Self-hosted OpenCV/NumPy vs. paid vision LLM | **Self-hosted OpenCV + NumPy (`visual-diff-v1`)** | https://docs.opencv.org/ | $0 per comparison; deterministic pixel/luminance/RGB-histogram diff. Supporting evidence only—never auto-resolves complaints. |
| **Severity Prediction & Draft Descriptions** | Rule-based triage vs. paid vision APIs | **Deterministic rule-based `detection-triage-v1`** | Internal (`ai-service/app/assessment.py`) | $0 per request; zero hallucinated measurements or locations. Explicitly marked experimental. |
| **Duplicate Image Similarity** | dHash64 + RGB48 vs. cloud embedding APIs | **Self-hosted `dhash64-rgb48-v1`** | Internal (`ai-service/app/image_signature.py`) | $0 per request; paired with GPS radius, category, and lookback window. |
| **Conversational AI Chatbot** | Google Gemini (`gemini-2.5-flash`) vs. OpenAI (`gpt-4o-mini`) vs. Custom OpenAI-compatible server | **Provider-agnostic adapter** supporting **Gemini OpenAI-compat** (primary recommendation), **OpenAI**, or **Custom URL**, with verified local DB tool fallback | https://ai.google.dev/gemini-api/docs · https://platform.openai.com/docs/overview · https://ai.google.dev/gemini-api/docs/openai | **Gemini API**: Free tier available via Google AI Studio (data may improve products on free tier; paid tier does not train on data); native Tamil/Tanglish & function calling. **OpenAI `gpt-4o-mini`**: ~$0.15/1M input, ~$0.60/1M output tokens; 128K context; tool calling. **Current status**: No external key configured locally; controlled backend DB tools + built-in factual guide run cleanly. |

### B. Maps, GPS & Geocoding

| Capability | Candidates Compared | Selected | Official Documentation | Terms / Limits |
|---|---|---|---|---|
| **Map Display** | Google Maps Platform vs. Mapbox vs. OpenStreetMap/Leaflet | **OpenStreetMap / Leaflet** | https://operations.osmfoundation.org/policies/tiles/ | Free with mandatory `© OpenStreetMap contributors` attribution; no API key required. Commercial tile CDN recommended for high-traffic production. |
| **Reverse Geocoding** | Google Geocoding vs. Mapbox vs. OSM Nominatim | **Server-side proxied OSM Nominatim** (`GET /api/ai/reverse-geocode`) | https://operations.osmfoundation.org/policies/nominatim/ | Strictly ≤ 1 req/sec global throttle, custom `User-Agent`, 15-min TTL cache (~11 m grid), and graceful fallback to raw GPS coordinates. |

### C. Email & OTP Delivery

| Candidates Compared | Selected | Official Documentation | Free Tier / Pricing Notes |
|---|---|---|---|
| **SMTP / Nodemailer** vs. Resend (3,000/mo free, 100/day cap) vs. SendGrid (60-day trial only) vs. Amazon SES ($0.10/1,000 pay-as-you-go) | **SMTP / Nodemailer** *(already configured in `backend/.env`)* | https://nodemailer.com/ · https://resend.com/pricing · https://www.twilio.com/en-us/pricing/email-api · https://aws.amazon.com/ses/pricing/ | Works directly with any SMTP relay (Gmail App Password, Resend SMTP, Amazon SES SMTP, Brevo, etc.) without code changes. |

### D. SMS Notifications (Optional — India Context)

| Candidates Compared | Selected | Official Documentation | Pricing / Compliance Notes |
|---|---|---|---|
| **Twilio** vs. **MSG91** vs. **Exotel** | **Twilio Programmable Messaging** *(already configured in `backend/.env`, optional/non-blocking)* | https://www.twilio.com/docs/messaging · https://docs.msg91.com/ · https://developer.exotel.com/ | Twilio (~$0.0832/segment USD to India) is unified globally. For high-volume Indian domestic traffic, **MSG91** (~₹0.16–₹0.25/SMS + GST) or **Exotel** with full **TRAI DLT** template compliance is recommended. SMS never blocks core complaint flows and requires explicit citizen consent + verified phone. |

### E. Image Storage

| Candidates Compared | Selected | Official Documentation | Free Tier / Pricing Notes |
|---|---|---|---|
| **Cloudinary** vs. Supabase Storage (1 GB free, pauses after 1 wk inactive) vs. AWS S3 (5 GB 12-mo free tier) | **Cloudinary** (production) with **local `uploads/` fallback** | https://cloudinary.com/documentation · https://supabase.com/docs/guides/storage/pricing · https://aws.amazon.com/s3/pricing/ | Cloudinary free tier includes 10 GB storage, 20 GB bandwidth, 20k transformations/mo (permanent free tier). Local disk active until `CLOUDINARY_*` is set. |

### F. Analytics & Reporting

- All complaint, SLA, resolution-time, hotspot, feedback, and duplicate metrics are calculated directly from MongoDB aggregations (zero fabricated third-party analytics).
- Power BI-compatible CSV export (`GET /api/authority/analytics/export`) supports external BI reporting with formula-injection protection.

---

## 2. Required Environment Variable Names

### Backend (`backend/.env`)

| Variable | Purpose | Local State |
|---|---|---|
| `MONGODB_URI` | MongoDB connection string | Configured |
| `JWT_SECRET` | Auth & evidence signing key (≥32 random chars in prod) | Configured |
| `AI_SERVICE_URL` | FastAPI YOLO service base URL | Configured |
| `BACKEND_PUBLIC_URL` | Public URL for local uploaded images | Configured |
| `GOOGLE_CLIENT_ID` | Verified Google Sign-In OAuth audience | Configured |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Transactional email & OTP delivery | Configured |
| `SMS_PROVIDER`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Optional SMS OTP & consented resolution alerts | Configured |
| `GEMINI_API_KEY` *(optional)* | Enables Google Gemini tool-calling chatbot | Not configured |
| `GEMINI_MODEL` *(optional)* | Default `gemini-2.5-flash` | Default |
| `OPENAI_API_KEY` *(optional)* | Enables OpenAI tool-calling chatbot | Not configured |
| `OPENAI_MODEL` *(optional)* | Default `gpt-4o-mini` | Default |
| `CHAT_PROVIDER_URL`, `CHAT_PROVIDER_MODEL`, `CHAT_PROVIDER_API_KEY` *(optional)* | Any custom OpenAI-compatible chat provider (Groq, OpenRouter, Ollama, vLLM) | Not configured |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` *(optional)* | Cloud CDN image storage | Not configured (local disk active) |
| `NOMINATIM_URL`, `NOMINATIM_USER_AGENT` *(optional)* | Reverse geocoding endpoint & compliant User-Agent | Defaults configured |
| `GOOGLE_MAPS_API_KEY` *(optional)* | Optional if switching away from OSM | Not configured (OSM active) |

---

## 3. Backend Integration Modules

- [`integrationRegistry.ts`](backend/src/services/integrationRegistry.ts) — Central registry returning health, configuration state, official doc links, and safe error notes for all 10 integrations (exposed admin-only at `GET /api/admin/integrations`; zero secrets exposed).
- [`geocodingService.ts`](backend/src/services/geocodingService.ts) — OSM Nominatim proxy with custom `User-Agent`, 1.1s global rate limiter, 15-min TTL cache, and GPS fallback (`GET /api/ai/reverse-geocode`).
- [`civicKnowledgeBase.ts`](backend/src/services/civicKnowledgeBase.ts) — Verified CivicTrack documentation & FAQ store (English, Tamil, and Tanglish keyword indexing; zero invented official contacts or deadlines).
- [`chatbotTools.ts`](backend/src/services/chatbotTools.ts) — Seven controlled read-only tools strictly scoped by authenticated JWT `userId`:
  1. `get_my_complaints`
  2. `get_complaint_status`
  3. `get_complaint_details` *(excludes `internalNotes`)*
  4. `get_complaint_timeline`
  5. `get_my_notifications`
  6. `get_department_information` *(reads live `DepartmentRule` records)*
  7. `get_reporting_guidance` *(RAG lookup)*
- [`civicAssistantService.ts`](backend/src/services/civicAssistantService.ts) — Provider abstraction (Gemini / OpenAI / Custom / Local verified-tool fallback), multi-round tool-calling loop, retry on 429/5xx, prompt-injection defense, secret redaction, and aggregate telemetry logging.
- [`ChatTelemetry.ts`](backend/src/models/ChatTelemetry.ts) — Aggregate-only observability (provider, latency, tokens, tools called, errors, thumbs up/down feedback; **no private message text**).
- [`chatController.ts`](backend/src/controllers/chatController.ts) & [`chatRoutes.ts`](backend/src/routes/chatRoutes.ts) — `GET /api/chat/conversation`, `POST /api/chat/messages` (rate-limited), `DELETE /api/chat/conversation`, `POST /api/chat/feedback`.

## 4. Frontend Integration Changes

- [`chatApi.ts`](mobile/src/api/chatApi.ts) — Typed client for `send`, `getConversation`, `clearConversation`, and `submitFeedback`.
- [`CivicAssistantScreen.tsx`](mobile/src/screens/citizen/CivicAssistantScreen.tsx) — Full-screen responsive assistant with welcome prompt, 5 quick-suggestion buttons, timestamps, source labels, tools-checked line, thumbs up/down feedback, clear chat, typing indicator, retry on error, and Tamil/Tanglish input support.
- [`FloatingAssistantLauncher.tsx`](mobile/src/components/FloatingAssistantLauncher.tsx) — Floating bottom-right launcher mounted in `CitizenNavigator.tsx` for instant access across citizen tabs.
- [`AdminPortalScreen.tsx`](mobile/src/screens/authority/AdminPortalScreen.tsx) — Added **Integration Registry** and **Chatbot Observability** cards in the **Health** tab.

---

## 5. Chatbot Architecture & Security

```text
Citizen UI (Floating Launcher / CivicAssistantScreen)
  → POST /api/chat/messages (JWT Auth + RBAC 'citizen' + Rate Limit)
  → Conversation Manager (owned MongoDB Conversation, bounded history)
  → Prompt-Injection Guard (blocks secret/override/shell/DB probes)
  → RAG Retrieval (civicKnowledgeBase.ts — verified docs & timestamps)
  → LLM Provider Adapter (Gemini / OpenAI / Custom OpenAI-compatible)
      ⇄ Controlled Read-Only Backend Tools (strict userId scoping, no internalNotes)
  → Secret Redaction + Response Validation + Aggregate Telemetry
  → Citizen UI (source label + feedback + explicit Report Issue confirmation)
```

- The model **never** queries MongoDB directly, executes shell commands, modifies records, or submits complaints autonomously.
- Every complaint tool enforces `{ createdBy: authenticatedUserId }` on the server (IDOR-safe).
- Accidental secret/token patterns (`AIza...`, `sk-...`, `mongodb://...`, JWTs) are redacted before returning.

---

## 6. Setup Instructions (Enabling External LLM Chatbot)

To activate live generative tool-calling responses in Tamil, Tanglish, and English:

**Option A — Google Gemini (Recommended Free Tier for Prototyping):**
1. Create an API key at [Google AI Studio](https://aistudio.google.com).
2. Add to `backend/.env` (never commit):
   ```env
   GEMINI_API_KEY=<your-key>
   GEMINI_MODEL=gemini-2.5-flash
   ```
3. Restart the backend. Check **Admin Console → Health → Integration registry** to verify `chat_llm` is configured.

**Option B — OpenAI:**
```env
OPENAI_API_KEY=<your-key>
OPENAI_MODEL=gpt-4o-mini
```

**Option C — Any OpenAI-Compatible Endpoint (Groq, OpenRouter, Ollama):**
```env
CHAT_PROVIDER_URL=https://api.your-provider.com/v1/chat/completions
CHAT_PROVIDER_MODEL=<model-id>
CHAT_PROVIDER_API_KEY=<your-key>
```

---

## 7. Integration & Chatbot Test Results

Executed via `backend/tests/chatbotAndIntegrations.test.ts` and `backend/tests/features456.test.ts` (isolated DB `civictrack_isolated_test` + local HTTP OpenAI-compatible tool-calling contract server).

- **Verified final run:**
  - `backend` `tsc` build: **PASS** (exit `0`)
  - `tests/chatbotAndIntegrations.test.ts` + `tests/features456.test.ts`: **2/2 suites, 16/16 tests passed** (8.947s)
  - Full backend Jest run (prior to the 2-line `provider-guided` label fix): **22/23 suites, 142/143 passed**; the single mismatch was fixed and re-verified green above
  - `mobile` `tsc --noEmit`: **PASS** (exit `0`)
  - `npx expo export --platform web --output-dir dist-verify`: **PASS** (exit `0`, 3.5s)

- **Scenario 1** (pothole reporting instructions via RAG KB)
- **Scenario 2** (real DB status for authenticated citizen; `internalNotes` excluded)
- **Scenario 3** (IDOR check blocking another citizen's complaint)
- **Scenario 4** (department routing lookup from live `DepartmentRule`)
- **Scenario 5** (safe refusal for unconfigured municipal helpline/contacts)
- **Scenario 6** (Tamil query handled with honest fallback notice when LLM unconfigured)
- **Scenario 7** (real multi-round tool-calling loop, HTTP 503 fallback, malformed-response fallback, secret redaction)
- **Scenario 8 & 9** (multi-turn context, no auto-submitted complaints, feedback recording, conversation clear)
- **Scenario 10** (prompt-injection & secret-extraction defense)
- **Admin & Geocoding checks** (`GET /api/admin/integrations` RBAC + secret-free output, `GET /api/admin/chatbot-metrics`, `GET /api/ai/reverse-geocode` coordinate validation)

## 8. Blocked / External Limitations

- **External LLM key not yet configured** in `backend/.env`; live calls to Google Gemini / OpenAI servers were not made (tool-calling loop was verified against a real local HTTP OpenAI-compatible contract server).
- **Cloudinary credentials not configured**; local `uploads/` storage is active (switch to Cloudinary before ephemeral cloud deployment such as Render).
- **Missing YOLO weights**: compatible `broken_streetlight` and `water_leakage` weights are not present.
- **India SMS DLT**: Before sending high-volume domestic Indian SMS, review MSG91/Exotel with TRAI DLT header/template registration.
