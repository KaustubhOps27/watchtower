# Watchtower

**Automated Competitor & Price Change Intelligence System**

[![Live Demo](https://img.shields.io/badge/Live_Demo-watchtower--neon--ten.vercel.app-E89B3C?style=for-the-badge)](https://watchtower-neon-ten.vercel.app/)
[![Orchestration](https://img.shields.io/badge/Orchestration-n8n-EA4B71?style=for-the-badge&logo=n8n&logoColor=white)](https://n8n.io/)
[![Local LLM](https://img.shields.io/badge/Local_LLM-Ollama_Llama_3.1_8B-12151C?style=for-the-badge)](https://ollama.com/)
[![Frontend](https://img.shields.io/badge/Frontend-Vite_%2B_TypeScript-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)

**Live Interactive Console:** [https://watchtower-neon-ten.vercel.app/](https://watchtower-neon-ten.vercel.app/)

Watchtower is an end-to-end competitive intelligence pipeline that monitors competitor pricing, feature, and blog pages on a 6-hour automated schedule—as well as on-demand from a browser Command Console—without recurring LLM API fees. It strips non-semantic DOM clutter, gates unchanged pages through a baseline diff check in Google Sheets, and uses a locally hosted **Llama 3.1 8B** model via **Ollama** to classify updates, score competitive severity (`1–10`), generate line-by-line diffs, and route alerts by urgency.

---

## Table of Contents

1. [Why Watchtower](#why-watchtower)
2. [System Architecture](#system-architecture)
3. [Repository Structure](#repository-structure)
4. [The 5-Stage Triage Pipeline](#the-5-stage-triage-pipeline)
5. [n8n Workflows Breakdown](#n8n-workflows-breakdown)
6. [Google Sheets Data Schema](#google-sheets-data-schema)
7. [Command Console & Decoupled Hybrid Mode](#command-console--decoupled-hybrid-mode)
8. [Webhook JSON Contract](#webhook-json-contract)
9. [Local Setup Guide](#local-setup-guide)
10. [Production Deployment (Vercel / Cloudflare Pages)](#production-deployment-vercel--cloudflare-pages)
11. [Engineering Challenges & Resolutions](#engineering-challenges--resolutions)

---

## Why Watchtower

Tracking competitor pricing and positioning typically fails in one of three ways:

* **Alert Fatigue from Raw Page Monitors:** Simple HTML hash checkers trigger false alarms whenever dynamic footers, session tokens, cookie banners, or blog timestamps refresh. Watchtower strips boilerplate markup and short-circuits identical baselines before invoking any AI inference.
* **Lack of Strategic Context:** Raw HTML diffs show *which tag moved*, not *whether an entry-tier price drop threatens conversion*. Watchtower translates page changes into structured executive briefs: **What changed**, **Why it matters**, **Recommended action**, and clean `+` / `-` line diffs.
* **Recurring API Costs & Privacy Exposure:** Metered cloud LLM APIs add ongoing cost as target lists grow, while exposing private watchlists to external providers. Watchtower runs inference locally on `127.0.0.1:11434` via Ollama and decouples the public web frontend using a build-time simulation bridge.

---

## System Architecture

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│                        LAYER 1: COMMAND CONSOLE (FRONTEND)                  │
│   Vite + TypeScript + HTML/CSS  ·  [https://watchtower-neon-ten.vercel.app](https://watchtower-neon-ten.vercel.app)   │
│   • Watched Outposts Roster       • Severity & Category Filters             │
│   • Add Target URL Modal          • Live Webhook / Offline Simulator Bridge │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │ POST /webhook/watchtower-scan
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                    LAYER 2: ORCHESTRATION ENGINE (n8n)                      │
│   [Workflow 1] 6-Hour Cron Watcher   [Workflow 2] Monday 8 AM Weekly Brief  │
│   [Workflow 3] Real-Time On-Demand Scan Webhook                             │
│   • HTTP / Jina Reader (r.jina.ai) Fetch   • JS DOM & Boilerplate Stripper  │
│   • Baseline Diff Gate                     • Severity Router (1–10)         │
└───────────────────┬─────────────────────────────────────┬───────────────────┘
                    │ HTTP POST 127.0.0.1:11434           │ Google Sheets &
                    ▼                                     │ Gmail APIs
┌───────────────────────────────────────┐                 ▼
│   LAYER 3: LOCAL INFERENCE (OLLAMA)   │   ┌─────────────────────────────────┐
│   Model: llama3.1:8b                  │   │   LAYER 4: STATE & DISPATCH     │
│   • Temperature: 0                    │   │   • Google Sheets:              │
│   • Native JSON Mode (format: "json") │   │     - watched_targets           │
│   • Semantic Triage & Diff Extraction │   │     - snapshots                 │
└───────────────────────────────────────┘   │   • Gmail:                      │
                                            │     - Instant Alerts (Sev 8–10) │
                                            │     - Monday Digest (Sev 4–7)   │
                                            └─────────────────────────────────┘
```

---

## Repository Structure

```text
Watchtower/
├── frontend/
│   ├── index.html          # Dark-editorial Command Console UI, inline hero art, modal & diff renderer
│   ├── lib/
│   │   └── scan.ts         # Hybrid webhook client with 120s timeout & deterministic simulator fallback
│   ├── package.json        # Vite dependencies and Node-invoked Linux-safe build script
│   ├── package-lock.json   # Locked dependency tree
│   └── vite.config.ts      # Build-time injection of NEXT_PUBLIC_N8N_WEBHOOK_URL via loadEnv
├── workflows/
│   ├── scheduled-watcher.json   # Workflow 1: 6-hour automated polling & instant high-severity alerts
│   ├── weekly-brief.json        # Workflow 2: Monday 8:00 AM digest for medium-severity updates
│   └── on-demand-scan.json      # Workflow 3: Live browser webhook + parallel Google Sheets upsert
├── .gitignore              # Excludes node_modules, dist, .env.local, and local archives
└── README.md               # Complete system and deployment documentation
```

---

## The 5-Stage Triage Pipeline

Every monitored URL passes through five sequential stages before an alert is dispatched:

| Stage | Operation | Implementation Details |
| :--- | :--- | :--- |
| **1. Check** | Scheduled or Live Trigger | Polls active rows (`active = true`) from `watched_targets` every 6 hours, or accepts a live `POST` payload from the Command Console. |
| **2. Clean** | HTML & DOM Sanitization | Fetches page content (via direct HTTP or `https://r.jina.ai/<url>` for JS-rendered pages), strips `<script>`, `<style>`, `<nav>`, `<footer>`, `<header>`, and `<svg>` tags, collapses whitespace, and caps payload length at ~6,000 characters. |
| **3. Compare** | Noise-Gating Diff Check | Compares newly cleaned text against the latest baseline stored in `snapshots`. Unchanged snapshots terminate immediately, avoiding unnecessary LLM compute. |
| **4. Score** | Local LLM Triage | Sends changed content to `llama3.1:8b` (`Temperature: 0`, native `json` mode) to classify the change, assign a `1–10` severity score, write executive takeaways, and extract `+` / `-` diff lines. |
| **5. Notify** | Severity-Based Routing | **Severity 8–10:** Immediate Gmail alert.<br>**Severity 4–7:** Batched into the Monday 8:00 AM executive digest.<br>**Severity 1–3:** Logged quietly to Google Sheets without interrupting the team. |

---

## n8n Workflows Breakdown

### Workflow 1: 6-Hour Scheduled Watcher (`workflows/scheduled-watcher.json`)
* **Trigger:** Cron schedule executing every 6 hours.
* **Flow:** Reads active rows from `watched_targets` → fetches and sanitizes webpage text → looks up the prior baseline in `snapshots` → short-circuits if text is identical → evaluates changed text with `llama3.1:8b` → appends the new snapshot and triage result to `snapshots` → dispatches an instant Gmail alert when `severity >= 8`.

### Workflow 2: Monday 8:00 AM Executive Weekly Brief (`workflows/weekly-brief.json`)
* **Trigger:** Cron schedule executing every Monday at `08:00`.
* **Flow:** Queries `snapshots` for all medium-severity updates (`severity` between `4` and `7`) logged over the trailing 7 days → synthesizes cross-competitor positioning trends with `llama3.1:8b` → sends one consolidated briefing email via Gmail to prevent mid-week alert fatigue.

### Workflow 3: Real-Time On-Demand Scan Webhook (`workflows/on-demand-scan.json`)
* **Trigger:** `POST /webhook/watchtower-scan` with `Allowed Origins (CORS): *` and `Response Mode: Using 'Respond to Webhook' Node`.
* **Flow:**
  1. **Fetch & Clean:** Scrapes the target URL (supporting `https://r.jina.ai/{{ $json.body.url }}`) and strips HTML boilerplate.
  2. **Basic LLM Chain + Ollama Chat Model:** Runs `llama3.1:8b` (`Temperature: 0`, `Format: json`) to extract the structured 7-field intelligence card.
  3. **Format Card Payload (Code Node):** Strips markdown fences, unwraps nested `output` objects if emitted by the 8B model, generates a deterministic slug ID (`competitor-pagetype`), capitalizes category badges, and clamps severity between `1` and `10`.
  4. **Parallel Branching:**
     * **Google Sheets (`Append or Update Row` matched on `url`):** Enrolls newly tested companies into `watched_targets` without creating duplicate rows on re-scans.
     * **Respond to Webhook:** Returns the formatted intelligence card JSON directly to the browser in ~4–8 seconds.

---

## Google Sheets Data Schema

Watchtower uses a two-tab Google Sheet as a lightweight, zero-maintenance relational state store:

### Tab 1: `watched_targets`

| Column | Type | Example | Description |
| :--- | :--- | :--- | :--- |
| `id` | String / Int | `posthog-pricing` | Deterministic slug (`competitor-pagetype`) or auto-numbered row ID |
| `competitor_name` | String | `PostHog` | Display name of the tracked company |
| `url` | String | `https://posthog.com/pricing` | Target endpoint URL (match key for `Append or Update Row`) |
| `page_type` | String | `pricing` | Endpoint category (`pricing`, `features`, `blog`, `other`) |
| `active` | Boolean | `true` | Controls whether the 6-hour scheduled watcher polls this row |

### Tab 2: `snapshots`

| Column | Type | Example | Description |
| :--- | :--- | :--- | :--- |
| `target_id` | String | `posthog-pricing` | Foreign key referencing `watched_targets.id` |
| `timestamp` | ISO String | `2026-12-16T14:00:00Z` | Execution timestamp of the scan |
| `cleaned_text` | Text | `Start free, scale when...` | Normalized plain text used for baseline diffing |
| `category` | String | `Pricing` | LLM-assigned classification badge |
| `severity` | Integer | `8` | Competitive impact score from `1` to `10` |
| `headline` | String | `Entry plan price lowered` | Concise summary headline |
| `summary_json` | JSON String | `{"what_changed":...}` | Full serialized triage payload for weekly digest synthesis |

---

## Command Console & Decoupled Hybrid Mode

The frontend (`frontend/index.html` and `frontend/lib/scan.ts`) operates in three states controlled at build time via `NEXT_PUBLIC_N8N_WEBHOOK_URL`:

| Mode | Configuration | Runtime Behavior |
| :--- | :--- | :--- |
| **Live Local Mode** | `NEXT_PUBLIC_N8N_WEBHOOK_URL` set in `frontend/.env.local` | Sends an asynchronous `POST` request with a 120-second `AbortSignal.timeout` to local n8n and renders the live `Triaged locally · Llama 3.1 8B` card. |
| **Graceful Fallback Mode** | Local webhook unreachable, inactive, or timed out | Catches network/HTTP errors cleanly without throwing unhandled console exceptions and displays a category-matched sample card. |
| **Public Static Simulator** | `NEXT_PUBLIC_N8N_WEBHOOK_URL=""` during production build | Strips all `localhost` URLs from the compiled bundle and runs the instant client-side simulator (`Simulated sample · no model was run`), powering [watchtower-neon-ten.vercel.app](https://watchtower-neon-ten.vercel.app/). |

---

## Webhook JSON Contract

### Request (`POST /webhook/watchtower-scan`)
```json
{
  "competitor_name": "PostHog",
  "url": "[https://posthog.com/pricing](https://posthog.com/pricing)",
  "page_type": "pricing"
}
```

### Response (`200 OK`)
```json
{
  "id": "posthog-pricing",
  "competitor_name": "PostHog",
  "url": "[https://posthog.com/pricing](https://posthog.com/pricing)",
  "page_type": "pricing",
  "category": "Pricing",
  "severity": 5,
  "headline": "PostHog pricing - Start free, scale when you need",
  "what_changed": "Usage-based pricing model with a generous free tier across all product analytics tools.",
  "why_it_matters": "Lowers entry friction for developer-led teams evaluating self-serve analytics.",
  "recommended_action": "Benchmark free-tier event limits against PostHog's entry allowance.",
  "diff_lines": [
    "+ 97% of companies use PostHog for free.",
    "+ Billing limits can be capped at $0 to prevent surprise bills."
  ]
}
```

---

## Local Setup Guide

### Prerequisites
* **Node.js 20+**
* **Ollama** running locally with `llama3.1:8b` pulled:
  ```bash
  ollama pull llama3.1:8b
  ```
* **Self-Hosted n8n** (`npx n8n` or Docker) with Google Sheets and Gmail OAuth2 credentials configured

### 1. Clone the Repository & Install Frontend Dependencies
```bash
git clone [https://github.com/KaustubhOps27/Watchtower.git](https://github.com/KaustubhOps27/Watchtower.git)
cd Watchtower/frontend
npm install
```

### 2. Configure Ollama & Import n8n Workflows
1. Confirm Ollama is reachable at `http://127.0.0.1:11434` (on Windows, prefer `127.0.0.1` over `localhost` to avoid IPv6 `::1` resolution mismatches in Node.js).
2. Import the three workflow JSON files from `workflows/` into n8n.
3. Attach your Google Sheets document ID, Gmail account, and Ollama credential (`Base URL: http://127.0.0.1:11434`).
4. Save each workflow and toggle its status switch to **Active**.

### 3. Connect the Local Frontend
Create `frontend/.env.local`:
```env
NEXT_PUBLIC_N8N_WEBHOOK_URL=http://localhost:5678/webhook/watchtower-scan
```
Start the Vite development server:
```bash
npm run dev
```
Open `http://localhost:5173` and click **Scan now** on any outpost—or click **Add target URL** to scrape, triage, and persist a new competitor endpoint.

---

## Production Deployment (Vercel / Cloudflare Pages)

Watchtower deploys as a static single-page application from the `frontend/` directory:

1. **Framework Preset:** `Vite`
2. **Root Directory:** `frontend`
3. **Build Command:** `node ./node_modules/vite/bin/vite.js build`
4. **Output Directory:** `dist`
5. **Environment Variables:** Leave `NEXT_PUBLIC_N8N_WEBHOOK_URL` unset (or empty) so the hosted bundle runs the client-side simulator rather than attempting requests to `localhost:5678`.

---

## Engineering Challenges & Resolutions

| Challenge | Root Cause | Resolution |
| :--- | :--- | :--- |
| **Strict Output Parser Errors on 8B Models** | `llama3.1:8b` occasionally prepended conversational prose or nested fields inside an `"output"` wrapper, failing n8n's strict parser node. | Disabled the strict parser sub-node, enabled Ollama's token-level `format: "json"` mode, and added regex fence-stripping plus `parsed.output` unwrapping in `Format Card Payload`. |
| **Windows `localhost` `ECONNREFUSED`** | Node.js (n8n) resolves `localhost` to IPv6 (`::1`), while Ollama binds to IPv4 (`127.0.0.1:11434`). | Configured all n8n Ollama credentials and HTTP endpoints to target `http://127.0.0.1:11434` explicitly. |
| **Duplicate Sheet Rows on Re-Scans** | Using `Append Row` inserted duplicate entries whenever an existing competitor was scanned again from the UI. | Switched to `Append or Update Row` matched on `url` and generated deterministic slug IDs (`competitor-pagetype`). |
| **Downstream Payload Stripping** | Chaining `Respond to Webhook` after Google Sheets returned spreadsheet row metadata instead of the intelligence card JSON. | Branched `Format Card Payload` directly to `Respond to Webhook` in parallel with Google Sheets persistence. |
| **Vercel Linux Build Exit Code `126`** | Windows-generated `.bin` shims lack Unix `+x` execute permissions inside Linux build containers. | Updated `package.json` build script to invoke `node ./node_modules/vite/bin/vite.js build` directly and excluded `node_modules` via `.gitignore`. |

---

## Author

**Kaustubh Kishor Nikam**  
* GitHub: [@KaustubhOps27](https://github.com/KaustubhOps27) / [@KaustubhOps](https://github.com/KaustubhOps)
* LinkedIn: [linkedin.com/in/kaustubhnikam](https://www.linkedin.com/in/kaustubhnikam)
* Live Deployment: [https://watchtower-neon-ten.vercel.app/](https://watchtower-neon-ten.vercel.app/)
