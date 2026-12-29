# AskSauce — the one question that decides *(repository previously named AllergyLens)*

**AWS Amplify Your Ideas Hackathon 2027** · Category: **Daily life enhancement** (default; `Social good` and `Commercial potential` are the alternates — see [Choosing a category](#choosing-a-category))
**License:** [MIT](./LICENSE) (OSI-approved — shown at the top of this repository, as the rules require)
**Live URL:** _to be added after the first `aws amplifygen3 deploy`_ · **Demo video:** _to be added_ · **Article:** [`article-draft-en.md`](./article-draft-en.md)

> **What AskSauce is not.** It does not decide whether a food is safe. A photo can never prove what is in a
> restaurant kitchen. AskSauce shows the **hidden allergen chain** behind a Korean dish name from its open 60-dish
> ledger (`src/data/asksauce-korean-hidden-allergens-60-v2.json`, data v2, 2026-12-29) and hands the guest **the one
> question whose answer changes the conclusion** — then records the staff answer for that visit only.
>
> **v3 upgrade (this branch).** T-1: the 60-dish ledger v2 is wired into the app (25 allergen codes: current 19 +
> 2 extra + 4 added for 2028; `shellfish` is now labelled `조개류`, crab is `게`). T-2: the Staff Question Card takes
> 3 answers (네/아니요/모름) with a deterministic **contradiction badge** and a narrower next question (max 2).
> All misleading "safe" wording (`Safe places`, `안전한 곳`, `verdict: 'safe'`) is removed → `확인 필요` /
> `staff-confirmed` / `Checked with staff`.
>
> **v3.1 — real AWS wiring in code (this branch).** ① **Bedrock Guardrails adapter** (`server/guardrails.mjs`, fail-closed:
> `ApplyGuardrail` on the model output when `BEDROCK_GUARDRAIL_ID` is set, otherwise `status: 'unconfirmed'` + a reason
> code; blocked output is never served — the ledger result replaces it). ② **Amazon Polly `Seoyeon` Korean TTS**
> (`POST /api/tts`, `SynthesizeSpeech` ko-KR mp3 → Web Speech API → text card fallback). ③ **Kitchen Answer Card**
> (`KitchenAnswerCard.jsx` + `src/lib/answerCard.js`): the 3-button staff answer becomes one shareable card that is
> always `unconfirmed`, never reusable, red + locked when the answer contradicts the recipe.

---

## 1. The product in 60 seconds

A person with a food allergy sits down at a Korean restaurant. The menu is a wall of stews, pastes and fried things,
and the server is already on the way.

1. **Profile.** Once: pick your allergens from **all 25 ledger codes** (current 19 labelling items + 2 extra safety
   codes + 4 added for 2028-01-01: sesame, perilla, almond, cashew) and how severe they are. Stored in your account,
   private to you by row-level security.
2. **Scan.** Take a photo of the menu board or a dish. AskSauce returns **「확인 필요 후보」 (needs confirmation)** —
   never one "safe/unsafe" verdict — each with the hidden chain from the ledger: `된장찌개 → 고추장 → 밀 + 대두`,
   `AL60-01` source id, per-allergen cross-contact and the record's **one deciding question**. Three
   **real Korean menu scenarios** (한정식·된장찌개 / 분식·김밥 / 해산물·칼국수) can be opened with one tap.
3. **Ask.** Tap a candidate and the screen becomes a **Staff Question Card**: ONE large question to hold up to the
   server, the allergens to confirm as chips, and three big buttons — **네, 들어가요 / 아니요, 없어요 / 잘 모르겠어요**.
   `네` → do not order this dish. `아니요` → the asked ingredient is out, but other hidden paths may remain; if a
   *common* recipe source contains the allergen, a **contradiction badge** blocks the answer ("다시 확인해 주세요").
   `모름` → a narrower next question (max 2), then stop recommending. A **one-tap read-aloud button** speaks the
   question through the browser's built-in Web Speech API (`ko-KR` / `en-US`).
4. **Choose.** **같은 메뉴의 다른 선택** — other options on the same menu, with the reason each path was removed.
5. **Remember.** `직원 확인 기록하기` logs a **staff-confirmed** check for that visit only (never "safe", never reused
   on a later visit; answers are scoped to this dish + session + day and expire).
6. **Cost, honestly.** A footnote shows what this scan cost to run — tokens, USD and KRW — and what the same scan
   would cost **at 1,000 scans a month**. It is the same number the article reports.

Designed mobile-first (390 px), with a Korean / English toggle. Every string exists in both languages because the
question card has to be readable by the person behind the counter.

### The data behind it — AskSauce ledger v2 (2026-12-29)

- File: `src/data/asksauce-korean-hidden-allergens-60-v2.json` (60 dishes, 25 allergen codes, data version 2.0.0).
- Every dish has: visible / hidden allergens, hidden source ingredients (`common` | `varies`), **exactly one deciding
  question** (one `?`, unique, ≤ 40 chars, only chain ingredients), `severity_note` naming **every** allergen in the
  dish (KO + EN), `cross_contamination_by_allergen` for every allergen (dish-level risk = max), `basis_note_en`,
  per-dish disclaimer, `review_status: unreviewed`.
- Coverage: **19/19** current labelling items (mackerel added via a kimchi-stew variant; sulfites via dried fruit /
  dried persimmon) and **4/4** added for 2028-01-01 (cashew on dakgangjeong).
- Verify: `python3 scripts/verify_asksauce_v2.py src/data/asksauce-korean-hidden-allergens-60-v2.json` → 0 violations.
- Honest limit: the ledger is a **common-recipe possibility map**, not a legal label and not a restaurant's recipe;
  accuracy % is not claimed, recipe citations and human review are still 0 (`review_status: unreviewed`).

---

## 2. Repository layout

```
aws-allergylens/
├── README.md                  ← you are here (architecture, setup, rubric strategy)
├── LICENSE                    ← MIT (OSI-approved)
├── article-draft-en.md        ← 500+ word Builder Center article draft (includes running costs)
├── amplify.jsonc              ← AWS Amplify Gen 3 app config (build, envs, auth)
├── package.json / vite.config.js / index.html
├── migrations/
│   └── 0001_init.sql          ← Postgres tables + row-level security + grants
├── server/
│   ├── index.mjs              ← Hono app factory (createApp): /api/health · /api/scan · /api/tts
│   ├── prompt.mjs             ← system prompt, output schema, cost estimator
│   ├── analyzer.mjs           ← local demo engine (no-key fallback: menu text → candidates)
│   ├── guardrails.mjs         ← Bedrock Guardrails ApplyGuardrail adapter + wording screen (fail-closed)
│   ├── voice.mjs              ← Amazon Polly Seoyeon (ko-KR) SynthesizeSpeech adapter + Korean 이/가 question builder
│   ├── aws.mjs                ← shared region / credential-hint helpers for the AWS adapters
│   └── serve.mjs              ← local Node server for dev/demo (npm run server, :8787)
├── tests/                     ← node:test suites (npm test)
│   ├── prompt.test.mjs · analyzer.test.mjs · api.test.mjs · migration.test.mjs · upgrade.test.mjs
│   └── asksauce-v2.test.mjs · guardrails.test.mjs · voice.test.mjs · kitchen-card.test.mjs
├── src/
│   ├── App.jsx                ← screens & state machine
│   ├── styles.css             ← design system (also used by prototype/index.html)
│   ├── lib/
│   │   ├── backend.js         ← Amplify client wrapper + local server / mock fallback
│   │   ├── i18n.js            ← ko / en strings
│   │   ├── mock.js            ← sample scan result (demo mode)
│   │   ├── tts.js             ← Web Speech API read-aloud state machine (ko-KR / en-US)
│   │   ├── voiceClient.js     ← Polly /api/tts first → Web Speech → text-card fallback player
│   │   ├── answerCard.js      ← Kitchen Answer Card model (unconfirmed · never reusable · contradiction lock)
│   │   ├── cost.js            ← per-scan + 1,000-scans/month cost math & formatting
│   │   └── presets.js         ← 3 real Korean menu scenarios with full results and expected cost
│   └── components/
│       ├── TopBar.jsx           ├── ProfileCard.jsx      ├── ScanPanel.jsx
│       ├── ResultView.jsx       ├── StaffQuestionCard.jsx ├── CheckedJournal.jsx
│       └── KitchenAnswerCard.jsx ← the post-answer card (guest + kitchen), copy/share text, red contradiction
│       └── src/lib/ledger.js · src/lib/decision.js · src/lib/answerStore.js (T-1 ledger, M1 decision engine, expiring staff answers)
│       └── CostFootnote.jsx
├── docs/
│   └── submission-evidence/   ← screenshot slots for the Amplify skill and Ship Gate items
└── prototype/
    └── index.html             ← zero-dependency clickable prototype (open in any browser)
```

The **`prototype/index.html`** file is the design reference: it needs no build step, runs the full flow on sample
data (profile → scan → candidates → staff card → alternatives → journal → cost footnote), and is what to show in
the first 30 seconds of a design walkthrough or record before the backend exists.

---

## 3. Architecture (AWS Amplify Gen 3)

The hackathon requires **AWS Amplify Gen 3** (`aws amplifygen3`, AWS CLI v2.43.0+). Gen 3 is the 2026-11-30 redesign
of Amplify: managed hosting + **PostgreSQL 17** + **Better Auth** sign-in + a PostgREST-compatible **Data API** +
service **integrations** (S3, Bedrock) — configured with one `amplify.jsonc`, SQL migrations and a `server/` folder,
with no CloudFormation/CDK to own.

> **Note on "Amplify AI Kit".** The Gen 2 AI Kit (`a.generation()` / `a.conversation()` in
> `amplify/data/resource.ts`) is a Gen 2 (AppSync + DynamoDB) feature and does not exist in Gen 3. On Gen 3 the
> equivalent, and what this project uses, is the **Amazon Bedrock integration
> (`aws amplifygen3 integration connect bedrock`)** pinned to one model, called from a Node server route with the
> Bedrock **Converse API**. Same capabilities — model output is structured against a JSON schema, no API keys in code —
> on the Gen 3 stack the rules ask for.

```mermaid
flowchart LR
  subgraph Browser["Browser (React + Vite, mobile-first)"]
    UI["Screens: Profile · Scan · Result · Staff Question Card · Journal"]
    SDK["@aws-amplifygen3/backend-client-js<br/>auth · Data API (user JWT) · /api fetch"]
  end

  subgraph Amplify["AWS Amplify Gen 3 app (preview / production)"]
    CDN["Global CDN hosting (static dist/)"]
    API["Node.js server route /api/*<br/>Hono app: /api/health · /api/scan · /api/tts"]
    AUTH["Managed auth (Better Auth)<br/>email + password"]
    DB[("PostgreSQL 17<br/>allergy_profiles · safe_places · scan_events<br/>+ row-level security")]
    DATA["Data API (PostgREST-compatible)"]
  end

  subgraph AWS["AWS integrations (scoped, no keys in app code)"]
    BR["Amazon Bedrock<br/>Nova 2 Lite (image + text)"]
    GR["Amazon Bedrock Guardrails<br/>ApplyGuardrail (source OUTPUT)"]
    PO["Amazon Polly<br/>Seoyeon · ko-KR TTS"]
  end

  UI --> SDK
  SDK -- "HTTPS: sign-up / sign-in / session" --> AUTH
  SDK -- "HTTPS: select / insert (RLS applies)" --> DATA --> DB
  SDK -- "POST /api/scan {image, profile, lang}" --> API
  SDK -- "POST /api/tts {text}" --> API
  API -- "ConverseCommand (image + prompt → JSON)" --> BR
  API -- "ApplyGuardrail (fail-closed)" --> GR
  API -- "SynthesizeSpeech → mp3 (fallback: Web Speech)" --> PO
  API -- "records scan_events via user JWT or service client" --> DB
  CDN --- UI
```

**Why this shape**

| Need | Amplify Gen 3 piece | Why it is the right fit |
|---|---|---|
| Who is this? My allergens are private | **Auth** (managed Better Auth, email + password) | Each row has `owner_id text not null default auth.uid()` — RLS means a user can only ever read their own profile, journal and scan log. No custom authorization code. |
| Profile, journal, cost log | **Data** — Postgres + SQL migrations + Data API | `text[]` for allergens, a `numeric` for cost per scan, plain SQL to query "where did I eat safely". Deploys by applying `migrations/` in order. |
| Seeing the menu photo | **Server route** (`server/index.mjs` behind `@aws-amplifygen3/adapter-nodejs`) | Holds the Bedrock call, the prompt and the JSON validation. The browser never talks to Bedrock. |
| Vision model, no API keys | **Amazon Bedrock integration** | `aws amplifygen3 integration connect bedrock … --arn …/us.amazon.nova-2-lite-v1:0` injects `BEDROCK_MODEL_ID` + `BEDROCK_REGION` and adds a least-privilege statement for that one model. |
| Cheap, accurate per-scan cost | `response.usage` from Converse | Input/output token counts are real numbers, stored in `scan_events` and shown in the UI. |

**Request flow of one scan**

1. The client sends `POST /api/scan` with `{ imageBase64?, imageMime?, menuText?, lang, profile: { allergens, severity } }`.
   A photo is compressed in the browser first (canvas, JPEG q=0.82, 1600 px long edge). Either a photo or typed
   menu text (`menuText`, one dish per line) is enough — both can be sent together.
2. `server/index.mjs` validates the body, builds the prompt with the user's allergen list (and typed menu text),
   and calls the configured AI provider:
   - **Amazon Bedrock** when `BEDROCK_MODEL_ID` is set (Converse API, image block + text block, `temperature: 0.2`, `maxTokens: 1200`);
   - **OpenAI / OpenAI-compatible** when `OPENAI_API_KEY` is set (`OPENAI_MODEL`, optional `OPENAI_BASE_URL`);
   - **Local demo engine** (`server/analyzer.mjs`) when no key is configured (or `AI_PROVIDER=local`): a transparent
     Korean-kitchen rule base analyzes the typed menu, or the six-dish sample menu when only a photo was sent. Cost is ₩0.
3. Cloud providers must answer in JSON matching the schema in `server/prompt.mjs` (candidates with reasons, evidence,
   a Korean + English question, a follow-up question for "not sure", two safer alternatives, a one-line note).
4. Server parses/validates the JSON (one repair retry if it is not JSON), computes `costUsd` from real token counts,
   returns `{ result, usage, costUsd, modelLabel, mode, guardrail }` (`mode: 'local' | 'bedrock' | 'openai'`).
5. **Guardrails (fail-closed).** `server/guardrails.mjs` screens every model-proposed string with a deterministic
   wording screen (no "safe / 안전해요 / allergen-free" verdict) and then calls Bedrock **`ApplyGuardrail`**
   (`source: 'OUTPUT'`, `BEDROCK_GUARDRAIL_ID` + `BEDROCK_GUARDRAIL_VERSION`, default `DRAFT`). `allowed: true` only when
   the wording screen is clean **and** Guardrails answers `action: 'NONE'`; anything else returns
   `{ status: 'unconfirmed' | 'blocked', allowed: false, reason }` — `guardrail_not_configured`,
   `guardrail_credentials_unavailable`, `guardrail_error`, `guardrail_intervened`, `policy_forbidden_wording`.
   A blocked model answer is never shown: the deterministic ledger result is served instead (`fallback: 'local_engine'`).
   Local-engine scans report `guardrail: { applied: false, status: 'not_applicable', reason: 'local_engine_deterministic' }`
   after the same wording screen passes.
6. **Read-aloud — Amazon Polly `Seoyeon`.** `POST /api/tts` takes the Korean question (`text`, or `dishKo` + `allergenKo`
   → `이 된장찌개에 고추장이 들어가나요?`, with the 이/가 particle picked by batchim) and calls Polly
   `SynthesizeSpeech` (`VoiceId: 'Seoyeon'`, `LanguageCode: 'ko-KR'`, `OutputFormat: 'mp3'`, `Engine: 'standard'`)
   → `{ mode: 'polly', audioBase64, contentType: 'audio/mpeg', voiceId, engine }`. Without AWS credentials or on any
   Polly failure it answers 200 `{ mode: 'fallback', reason: 'polly_not_configured' | 'polly_error', fallback: 'web-speech', text }`;
   the client (`src/lib/voiceClient.js`) then speaks with the browser Web Speech API and, if that is missing too, falls
   back to the question card text (`ttsTextCardFallback`). Forbidden wording is refused with 422 `guardrail_blocked`.
7. The signed-in client inserts a `scan_events` row (tokens, cost, model) through the Data API — RLS scopes it to the
   user. (In local demo mode profile/journal use localStorage.)
8. The UI renders candidates → staff card → **Kitchen Answer Card** (`KitchenAnswerCard.jsx` + `src/lib/answerCard.js`)
   → alternatives/journal. The card is always `confirmation: 'unconfirmed'` and `reusable: false`; a contradiction
   (staff says "no" while a common recipe contains the ingredient) turns it red and adds the no-record lock. It can
   be copied or shared as plain text (menu · question · answer · result · locks).

**Failure handling built in** (Craft & execution is 25 % of the score): image too large → 413 with a plain message;
model returns non-JSON → one repair retry (re-ask with "return only JSON") then a friendly "could not read this menu"
state with a retry button; Bedrock/OpenAI throttling/403 → logged with the provider's error body and a clear UI message
("The model did not answer — your photo was not stored"); offline → the UI falls back to the bundled mock result and
the journal still saves to localStorage. No photo is stored on the server after the request finishes.

---

## 4. Setting up the Amplify Gen 3 backend

### 4.1 Prerequisites (also submission item ①)

```bash
# AWS CLI v2.43.0+ (includes the `aws amplifygen3` command)
aws amplifygen3 help
aws sts get-caller-identity            # or: aws login

# Node.js 24+
node --version

# Submission requirement ①: install the Amplify skill for AWS Agent Toolkit
aws agent-toolkit add-skill --skill-name aws-amplify
# → take a screenshot of the install/usage output and keep it for the submission
```

Docker (or Finch) is needed only for `aws amplifygen3 local run`.

### 4.2 What is in `amplify.jsonc`

```jsonc
{
  "name": "allergylens",
  "deploy": {
    "install": "npm ci",
    "build": "npx @aws-amplifygen3/adapter-nodejs build --entrypoint server/index.mjs --route /api --static-dir dist",
    "output_directory": ".amplify"
  },
  "env": { "preview": {}, "production": {} },
  "backend": {
    "auth": { "appName": "AllergyLens", "emailAndPassword": { "enabled": true } }
  }
}
```

`amplify.jsonc` is committed. `.amplify/`, `.secrets/`, `amplify.local.json` and `.env*.local` are not.

### 4.3 Database — `migrations/0001_init.sql`

Three tables, all private to their owner through RLS:

| Table | Purpose | Columns that matter |
|---|---|---|
| `allergy_profiles` | the visitor's allergen profile (one active row per user) | `allergens text[]`, `severity`, `is_active` |
| `safe_places` | the "ate safely here" journal | `restaurant_name`, `dish_name`, `verdict`, `eaten_on` |
| `scan_events` | per-scan usage and cost (drives the cost footnote) | `model`, `input_tokens`, `output_tokens`, `cost_usd` |

Every policy is `((select auth.uid()) = owner_id)` with `grant select, insert, update, delete … to authenticated`.
Apply locally with `aws amplifygen3 local migration apply`; a deploy applies pending migrations to the target
environment's backend branch.

### 4.4 Integrations — Bedrock (and optionally S3)

```bash
# Amazon Bedrock — one model, image-capable. ARN is an inference profile (geo/global).
aws amplifygen3 integration connect bedrock \
  --name allergy-vision \
  --arn arn:aws:bedrock:us-east-1:<ACCOUNT_ID>:inference-profile/us.amazon.nova-2-lite-v1:0 \
  --env preview
aws amplifygen3 integration connect bedrock \
  --name allergy-vision \
  --arn arn:aws:bedrock:us-east-1:<ACCOUNT_ID>:inference-profile/us.amazon.nova-2-lite-v1:0 \
  --env production

# Optional: S3 bucket for photo history (not required for the MVP — photos are processed, not stored)
aws amplifygen3 integration connect s3 --name allergen-photos --id <bucket-name> --env preview

# Pull the environment's variables for local development
aws amplifygen3 var download .env.local --env preview
```

The Bedrock integration injects `BEDROCK_MODEL_ID` and `BEDROCK_REGION` into the deployment's server runtime and
grants only the actions that model needs. The model is fixed when the integration is created — pick an
**image-capable** model (Nova 2 Lite does text + image). Anthropic models on Bedrock need an AWS Marketplace
subscription on first use; Nova models do not.

### 4.5 Run locally → preview → production

```bash
# Local: real Postgres + auth + Data API in Docker, plus the Vite dev server
aws amplifygen3 local run

# If this folder has never been initialised:
#   aws amplifygen3 local init --type fullstack
#   aws amplifygen3 local migration create --description "create allergy profile, safe places, scan events"

# Deploy to preview (default environment)
aws amplifygen3 deploy

# Deploy to production (the URL that goes on the submission form)
aws amplifygen3 deploy --env production

# Runtime logs, when the model says no
aws amplifygen3 logs get --env preview --deployment-id <id>
```

**The live URL must answer 200 for the whole judging period** (the Ship Gate fails a dead URL). On the free **Basic**
plan a backend **pauses after 7 days without activity** — check the environment before the submission deadline and
again before the judging window ends. The Basic plan allows 2 environments per app (preview + production) — that is
exactly what this project has.

**Demo mode (no backend).** With no `AMPLIFY_BACKEND_URL` in the page (plain `npm run dev`), the UI talks to the
local Node server when it is running and falls back to `src/lib/mock.js` when it is not.

### 4.6 Run locally without AWS (no AI key needed)

```bash
npm install
npm test                 # 98 tests: prompt, local analyzer, API validation, OpenAI mock, migration/RLS checks,
                         # ledger v2 + decision engine, TTS state machine, scenario presets, cost math,
                         # Guardrails fail-closed adapter, Polly Seoyeon adapter, Kitchen Answer Card
npm run build            # Vite production build → dist/

# Terminal 1 — local API server on http://127.0.0.1:8787 (serves /api/health, /api/scan, /api/tts)
npm run server

# Terminal 2 — Vite dev server on http://localhost:5173 (proxies /api/* to :8787)
npm run dev
```

With no key the server answers in **local demo mode**: type dish names into the “또는 메뉴 이름을 직접 입력하세요”
box (or press “데모 메뉴로 체험하기”), and the profile → candidates → Staff Question Card → alternatives → journal flow
runs end-to-end with ₩0 cost. A photo in local mode analyzes the sample menu and says so in the note.

To use a real model locally, either set `OPENAI_API_KEY` (+ optional `OPENAI_MODEL`, `OPENAI_BASE_URL`) in `.env`
for the Node server, or run inside `aws amplifygen3 local run` where the Bedrock integration injects
`BEDROCK_MODEL_ID` / `BEDROCK_REGION`.

| Env var | Purpose | Default |
|---|---|---|
| `AI_PROVIDER` | `auto` \| `bedrock` \| `openai` \| `local` | `auto` |
| `BEDROCK_MODEL_ID` / `BEDROCK_REGION` | Amplify Bedrock integration (Nova 2 Lite etc.) | — |
| `OPENAI_API_KEY` / `OPENAI_MODEL` / `OPENAI_BASE_URL` | Optional OpenAI-compatible provider | `gpt-4o-mini` / `https://api.openai.com/v1` |
| `BEDROCK_GUARDRAIL_ID` / `BEDROCK_GUARDRAIL_VERSION` | Amazon Bedrock Guardrails `ApplyGuardrail` (model output). Unset → fail-closed `unconfirmed` | — / `DRAFT` |
| `POLLY_VOICE_ID` / `POLLY_ENGINE` | Amazon Polly voice for `/api/tts` (Korean) | `Seoyeon` / `standard` |
| `POLLY_DISABLED` | `1` forces the client Web Speech fallback (no Polly call) | — |
| `DAILY_TTS_CAP` | In-memory per-IP daily `/api/tts` cap (`0` = off) | `120` |
| `DAILY_SCAN_CAP` | In-memory per-IP daily scan cap (`0` = off) | `40` |
| `PORT` | Local server port (`server/serve.mjs`) | `8787` |
| `AMPLIFY_BACKEND_URL` / `AMPLIFY_BACKEND_PUBLISHABLE_KEY` | Amplify Gen 3 client build vars (set by Amplify) | — |

---

## 5. Estimated running cost (real numbers)

Rates checked 2026-12-18 (USD, us-east-1 list):

| Item | Rate | Notes |
|---|---|---|
| Amazon Bedrock · **Nova 2 Lite** input | **$0.33 / 1M tokens** | text + image; an image is billed as **230 tokens** |
| Amazon Bedrock · Nova 2 Lite output | **$2.75 / 1M tokens** | structured JSON, ~450–650 tokens per scan |
| (cheaper option) Nova Lite | $0.06 in / $0.24 out per 1M | valid image model; fewer reasoning errors tolerated — test both |
| AWS Amplify Gen 3 · **Basic plan** | **$0 / month** | 5 vCPU-hours compute incl. builds, 400 GB-hours memory, 1M CDN requests, 100 GB transfer, 100 BCU-hours backend compute per backend, 2 GB-months DB storage, up to 2 environments & 2 backends |
| S3 (optional photo history) | ~$0.023 / GB-month + requests | a 300 KB JPEG × 1,000 scans ≈ 0.3 GB ≈ $0.01/month |
| Amazon Polly · **Standard** (Seoyeon) | **$4.00 / 1M characters** | free tier 5M chars/month listed; a 25-char question ≈ $0.0001 (₩0.14); 1,000 questions ≈ **$0.10** |
| Amazon Bedrock Guardrails · content filters | **$0.15 / 1,000 text units** | 1 text unit ≤ 1,000 chars; one scan's output ≈ 1 unit ≈ $0.00015; word filters are free; 1,000 scans ≈ **$0.15** |

**One scan** (1 menu photo + compact prompt ≈ 1,150 input tokens incl. the 230-token image; ≈ 500 output tokens):

- Nova 2 Lite: `1150 × 0.33/1e6 + 500 × 2.75/1e6 = $0.00038 + $0.00138 = $0.0018` → **≈ $0.0018 (₩2.5)** per scan.
- Nova Lite: `≈ $0.00019` per scan.

**A month**

| Scenario | Bedrock | Amplify | Total |
|---|---|---|---|
| Home use, 30 scans | $0.05 | $0 | **≈ $0.05** |
| Small trial, 300 scans | $0.53 | $0 | **≈ $0.53** |
| **1,000 scans (the comparison basis in the UI)** | **$1.76** (≈ ₩2,457) | $0 | **≈ $1.76** |
| 3,000 scans (a busy prototype) | $5.30 | $0 (within Basic allowances) | **≈ $5.30** |

The app shows this per scan from `response.usage` — the footnote ("this scan: ≈ ₩2.5 ($0.0018) · Nova 2 Lite · 1,150 in /
500 out tokens") and one line below it, **"at 1,000 scans/month: ≈ ₩2,457 ($1.76)"**, are computed on the server from
real token counts and `USD_TO_KRW`, not typed by hand (`src/lib/cost.js`). In local demo mode the footnote shows
≈ ₩0 / $0.00 · Local demo engine, and the 1,000-scan line reads ₩0. The three scenario presets show their own
**expected** Nova 2 Lite cost (₩2.4–2.6 per scan) marked as a list-price estimate. With the optional OpenAI provider,
pricing uses the same per-1M-token table in `server/prompt.mjs` (GPT-4o mini ≈ $0.00047 for the same token counts;
GPT-4o / GPT-4.1 rows are included for reference).

---

## 6. Judging strategy — the four criteria, 25 % each, 100 points

The rules score four criteria equally, plus a **Ship Gate** (pass/fail: live URL + all required materials present —
failing it means no judging at all). Write each deliverable for one criterion and check it against that criterion's
sentence in the rules.

### 6.1 Technical innovation and originality — 25

- **Original angle:** not "AI says it's safe" (unprovable, and the honest product cannot be that) but **"the question
  is the product"** — a menu-photo → risk-candidate → *staff question card* → alternatives pipeline. The question
  card has a state machine (Contains / Does not / Not sure → follow-up), which is where the novelty lives.
- **Genuine Amplify Gen 3 usage:** Better Auth + Postgres RLS + Data API + a Node server route + Bedrock integration
  pinned to one model. Each piece is load-bearing, not decorative.
- **Evidence in the repo:** `migrations/0001_init.sql` (RLS), `server/prompt.mjs` (schema-constrained prompt),
  `server/index.mjs` (Converse + token accounting), `server/guardrails.mjs` (Bedrock Guardrails `ApplyGuardrail`,
  fail-closed), `server/voice.mjs` (Amazon Polly `Seoyeon` `SynthesizeSpeech` + Web Speech fallback), `amplify.jsonc`.
- **To sharpen before submission:** keep the "What I tried first and dropped" note in the README/article (the
  single-verdict classifier) — a recorded design rejection reads as stronger originality than an add-on feature.

### 6.2 Craft and execution — 25

> *clean responsive UI, error handling, a well-organised repo and README*

- **Responsive, mobile-first UI:** one column at 390 px, max 480 px; tap targets ≥ 44 px; system Korean font stack
  (no external font requests); the staff card is a full-screen, high-contrast sheet designed to be **held up and read
  from 1 m away** (32–40 px question text).
- **Design tokens** in `src/styles.css`: ink `#12203a`, paper `#faf7f2`, safe green `#1f7a5c`, amber `#c7681f`,
  risk red `#b3261e`; risk is encoded by *label + colour + position*, never colour alone.
- **Error handling:** explicit states for too-large image, unreadable menu, model error, offline, empty profile —
  each with a next action. (See §3 "Failure handling".)
- **Repo hygiene:** MIT `LICENSE` at the root, this README, `article-draft-en.md`, no secrets, `.gitignore` covers
  `.amplify/`, `.secrets/`, `amplify.local.json`, `.env*.local`.
- **The three screens to screenshot for the submission gallery:** candidate list with reasons · Staff Question Card ·
  safe-places journal.

### 6.3 Usefulness and impact — 25

> *name a specific user, show the problem clearly*

- **Named user:** a 20-something in Korea eating out often with a soy/wheat/shrimp allergy, and an exchange student
  who cannot read the menu — the ko/en toggle serves the second user directly.
- **Impact is concrete:** fewer "is this okay?" guesses, a card the guest can show instead of an awkward
  explanation, a journal that makes the next restaurant choice faster.
- **Honest scope is a feature:** the app never says "safe"; it says "candidate" and "ask this". That protects the
  Impact claim from a "medical device" objection.
- **Community share (optional bonus):** the Staff Question Card component and the prompt schema are MIT — a reusable
  `StaffQuestionCard` can be lifted into any menu-allergy app.
- **To strengthen before submission:** one real testimonial/screenshot from a test with a friend, and before/after
  wording comparing "a wall of menu text" with "three candidates + one question".

### 6.4 Creativity and storytelling — 25

> *the article and the video are the score here*

- **Article (`article-draft-en.md`):** opens with the three-second moment at the table, has one clear "aha" turn
  (the question card, not the verdict), concrete tips, honest lessons, and a **running-costs** section with real
  numbers. About 1,500 words (minimum 500), pinned in Builder Center under the hackathon.
- **Video (3 min, < 3:00):** say the competition name **"AWS Amplify Your Ideas"** out loud in the first 20 seconds;
  put **`#AWSAmplifyCompetition`** at the very start of the YouTube description (a miss costs points).
  Storyboard in §7.
- **One story, not a feature list:** "I built a lens that does not pretend to know what is in the kitchen — it helps
  you ask."
- **To strengthen before submission:** end the video on the staff card being held up at a table, not on a dashboard.

### 6.5 The Ship Gate — all 8 required submission items

| # | Requirement | Where it stands in this repo | Status |
|---|---|---|---|
| ① | `aws agent-toolkit add-skill --skill-name aws-amplify` installed & used (**evidence required**) | command in §4.1; screenshot slots in [`docs/submission-evidence/README.md`](./docs/submission-evidence/README.md) | ⬜ user to run · 📸 capture |
| ② | Deployed with AWS Amplify **Gen 3** (`aws amplifygen3`), free tier | `amplify.jsonc`, §4.5 | ⬜ user to deploy |
| ③ | Public URL alive for the whole judging period | — | ⬜ after deploy |
| ④ | Public GitHub repo with README + **OSI license** | `LICENSE` (MIT), this README | ✅ scaffolded |
| ⑤ | Video < 3 min · competition name spoken · YouTube description starts with `#AWSAmplifyCompetition` | §7 storyboard | ⬜ record |
| ⑥ | Builder Center article ≥ 500 words | `article-draft-en.md` (~1,500 words) | ✅ draft |
| ⑦ | One category tag | Daily life enhancement · Social good · Commercial potential (§8) | ⬜ choose |
| ⑧ | New, unpublished app | brand-new build | ✅ |

### 6.6 Evidence capture slots (Amplify skill + Ship Gate)

The rules require evidence that the **AWS Agent Toolkit `aws-amplify` skill** was installed and actually used. Keep
every screenshot in [`docs/submission-evidence/`](./docs/submission-evidence/README.md) under the file names listed
there so the Builder Center form and the article can quote them:

| Slot | File | What must be visible |
|---|---|---|
| ①-a Install | `01_amplify_skill_install.png` | Terminal: `aws agent-toolkit add-skill --skill-name aws-amplify` and its success output |
| ①-b Installed | `02_amplify_skill_list.png` | `aws agent-toolkit skills list` (or equivalent) showing `aws-amplify` installed with version |
| ①-c Used | `03_amplify_skill_used.png` | The skill in use: a command/output or editor/doc snippet produced while building/deploying AllergyLens (e.g. `amplifygen3` step or the Gen 3 guide it generated) |
| ② Deploy | `04_amplifygen3_deploy.png` | `aws amplifygen3 deploy --env production` success output |
| ③ Live | `05_live_url.png` | The public URL answering 200 with the app loaded |
| ④ Repo | `06_github_repo_license.png` | Public repo header showing README and the MIT `LICENSE` |
| ⑤ Video | `07_youtube_description.png` | YouTube description whose first line is `#AWSAmplifyCompetition` |
| ⑥ Article | `08_article_published.png` | Builder Center article page (≥ 500 words) linked to the hackathon |
| ⑦ Category | `09_category_selected.png` | Submission form showing the chosen single category tag |
| ✨ Product | `10_tts_question_card.png` | Staff Question Card with the read-aloud button (and speaking state) |
| ✨ Product | `11_scenario_presets.png` | The three menu scenario presets on the Scan screen |
| ✨ Product | `12_cost_footnote.png` | Result footnote with per-scan USD/KRW and the 1,000-scan monthly estimate |
| ✨ Product | `13_kitchen_answer_card.png` | Kitchen Answer Card after a staff answer — contradiction state is red + locked (`downloads/asksauce-v3-shots/05-kitchen-answer-card.png`, copy in `docs/captures/v3/05-kitchen-answer-card.png`) |

---

## 7. Demo video storyboard — 3:00 max (aim 2:40)

| Time | Picture | Voice / text |
|---|---|---|
| 0:00–0:10 | Phone held over a printed menu board at a table; the app's scan button | "Hi — this is AllergyLens, built for the **AWS Amplify Your Ideas** hackathon." (say the name aloud) |
| 0:10–0:35 | The problem: a menu wall; 3 seconds before the server arrives; the old habit (guessing) | "If you have a soy or wheat allergy, the menu does not tell you what you need to know…" |
| 0:35–1:05 | Profile chips → one-tap scenario preset (한정식 → 분식 → 해산물) → candidates with reason chains | "I scan the menu — or tap one of three real Korean menu scenarios. It doesn't say 'safe' — it shows me the candidates and why." |
| 1:05–1:35 | Tap a candidate → **Staff Question Card** fills the screen → hold it up, tap **read aloud** | "This is the part I'm proud of: a question card I can show — or have my phone read to the server in a noisy restaurant." |
| 1:35–1:55 | Tap "Not sure" → follow-up question; tap "Does not" → save to journal | "When the answer is 'not sure', it gives me a better question." |
| 1:55–2:15 | Alternatives; journal screen | "Two safer choices from the same menu, and a record of the places that worked." |
| 2:15–2:35 | Cut to laptop: `amplify.jsonc`, RLS SQL, server route, Bedrock integration; cost footnote close-up | "Under the hood: Amplify Gen 3 — Better Auth, Postgres with row-level security, the Data API, a Node route and Bedrock's Nova 2 Lite. About two tenths of a cent per scan." |
| 2:35–2:40 | Logo + repo URL | "AllergyLens — scan, then ask. Link below." |

Rules to respect while recording: **no AI-generated narration** — your own voice; the competition name is spoken in
the video; description line 1 is `#AWSAmplifyCompetition`; keep the final file under 3:00.

---

## 8. Choosing a category

Five categories, each with one champion ($15,000) and one runner-up ($5,000). Only **one** tag can be submitted, so
pick the one whose story the app, the article and the video actually tell:

| Category | What the judges look for | Does AllergyLens fit? | When to pick it |
|---|---|---|---|
| **Daily life enhancement** (default) | A daily-life tool for an individual that makes an everyday task easier | ✅ Strongest fit — a diner with an allergy at the table, consumer-facing screens, ko/en toggle for visitors | Pick this unless the gallery signals it is heavily crowded |
| **Social good** | A clear public benefit, access or safety impact for a group beyond the paying user | ✅ Real fit — food-allergy safety for diners who cannot read Korean, free at ₩0 per scan on the free tier, MIT-licensed question card others can reuse | Pick this only if you strengthen the impact section with a real user story, a free-access note, and the community-share angle (the card component is MIT) |
| **Commercial potential** | A believable business and a market | ⚠ Weaker today — a per-table "guest mode" for restaurants is a future idea, not a shipped feature | Pick this only if Daily life and Social good are crowded close to the deadline |

How to decide in the last days before submission (the category tag can still be changed until submission):

1. Open the Builder Center project gallery in early January and **count entries per category**.
2. Compare that count with how well the written material already supports each category. Do not invent a business
   story at the last minute; choose the category your existing README, article and video defend best.
3. If Daily life is crowded and the impact story is already written (a named user, free access, reusable open-source
   card), `Social good` is the least-effort alternative. If neither fits, keep `Daily life enhancement`.
4. Record the chosen tag in `docs/submission-evidence/09_category_selected.png` once the form is submitted.

---

## 9. Roadmap / what I would build next

1. **Menus in the wild:** menu boards in low light, handwritten specials, English-only tourist menus.
2. **Photo history in S3** with a 7-day expiry (opt-in).
3. **A shareable question card link** (a plain static HTML card that needs no account) — the fastest way to hand the
   tool to someone else at the table.
4. **Restaurant-confirmed profile:** after staff mark "Contains it / Does not", the guest can store that answer for
   the next visit ("this sauce has no soy — confirmed 12 Jan").
5. **Cost guard:** per-account daily scan cap so a public URL cannot be farmed for free Bedrock calls.

---

## 10. Rights and license

MIT — see [`LICENSE`](./LICENSE). You may reuse, modify and redistribute the code and the Staff Question Card
component with attribution. Third-party names (AWS, Amazon Bedrock, Nova) belong to their owners.
