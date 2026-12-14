# MyMark Market Intelligence (MMI) — Technical Architecture

## 1. Platform Overview

MyMark Market Intelligence (MMI) is a full-stack enterprise market and competitive intelligence platform built around the operational requirements of **Bosch Power Tools (India & Global Industrial Benchmarks)**.

The application is structured around **six core intelligence modules** plus two governance/platform views:

1. **Market Overview** — Live India macro/industrial indicators (World Bank Open Data API), illustrative market sizing & category breakdown, regional opportunity breakdown, and forecasts with explicit methodology, assumptions, confidence level, and data coverage %.
2. **Competitor Intelligence** — Competitor profiles, product portfolios, live correlated competitor announcements/news, channel coverage, and SKU side-by-side comparison (with illustrative street pricing clearly labelled where live dealer panels are Not Connected).
3. **News & Signal Monitoring** — Live power-tools industry RSS feed (Google News), regulatory/policy & supply-chain tagging, prioritised alerts, and verified inbound webhook ingestion (`POST /api/webhooks/ingest/erp_webhook_ingest`).
4. **Customer & Market Sentiments** — Directional public technical-community discussions (not a representative customer sample) (Algolia HN Search API) and manual field observations, strictly separating **Observed Feedback** from **Inferred Conclusions** with automated PII blocking.
5. **AI Intelligence Engine** — Cross-module synthesis correlating validated SQLite findings, distinguishing `verified_fact`, `estimate`, `forecast`, and `ai_interpretation`, explaining *why it matters*, linking evidence references, exposing missing information, and powering grounded natural-language Q&A via Gemini (`gemini-4-hydrogen`).
6. **Intelligence Reports** — Reporting Agent generating and persisting six structured report types (`executive_summary`, `market_briefing`, `competitor_comparison`, `emerging_opportunities`, `news_signal_summary`, `customer_sentiment`) with source references, data coverage, reporting periods, and export/print, plus the SQLite-backed Emerging Opportunity Portfolio.

Platform Administration views:
- **Data Sources & Connectors** — Live source registry showing Connected vs **Not Connected** enterprise connectors, individual sync controls, and ingestion error traces.
- **Governance & Admin** — Server-verified first-run admin setup/login, multi-agent execution history, and workspace RBAC directory.

---

## 2. Full-Stack Runtime & Persistence

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide icons, served via Vite middleware in development and static `dist/` in production on port `3000`.
- **Backend**: Express (`server.ts` + testable `server/app.ts`).
- **Database**: Relational SQLite via Node 22 built-in `node:sqlite` (`DatabaseSync`), persisted to `./data/mmi.sqlite` (configurable via `MMI_DB_PATH` or `:memory:` for tests).
- **Migrations**: Versioned SQL migrations in `server/db/migrations/001_initial_schema.sql`, applied automatically and idempotently via `schema_migrations`.

### Relational Schema Separation
- **Immutable Raw Ingestion Layer**: `raw_source_records` with `UNIQUE(source_id, external_id)` deduplication and SHA-256 `payload_hash`.
- **Normalised Domain Tables**: `market_records`, `market_forecasts`, `competitor_profiles`, `competitor_products`, `news_signals`, `sentiment_observations`, `adjacent_opportunities`, `scoring_config`.
- **AI Synthesis & Reporting Layer**: `intelligence_findings` (linked via `evidence_refs_json`), `generated_reports`.
- **Operations & Security Layer**: `data_sources`, `agent_runs`, `agent_step_logs`, `ingestion_errors`, `auth_config`, `auth_sessions`, `workspace_users`.

---

## 3. Coordinated Multi-Agent Architecture (`server/agents/orchestrator.ts`)

1. **Duplicate-Job Lock**: In-process mutex (`activeRunId` / `activeRunPromise`) guarantees concurrent refresh requests are safely deduplicated.
2. **Stage 1 (Concurrent Execution via `Promise.allSettled`)**:
   - `MarketResearchAgent` — Pulls live World Bank India industrial indicators, normalizes into `market_records`, updates forecast coverage.
   - `NewsSignalsAgent` — Pulls live Google News RSS articles, strips HTML/injection text, tags competitors & categories, validates, and deduplicates into `news_signals`.
   - `SentimentAnalysisAgent` — Pulls permitted public tooling discussions, enforces PII filtering, records `observed_feedback`, and generates clearly separated `inferred_conclusion` entries.
3. **Stage 1b (Correlated Enrichment)**:
   - `CompetitorIntelligenceAgent` — Correlates newly ingested signals against competitor profiles and refreshes channel/product intelligence status.
4. **Stage 2 (Synthesis & Validation Gate)**:
   - `IntelligenceSynthesisAgent` — Correlates validated cross-module SQLite records (using Gemini `gemini-4-hydrogen` when `GEMINI_API_KEY` is present, with deterministic DB-grounded fallback), verifies every cited record ID against SQLite, and enforces `validateIntelligenceFinding`.
5. **Stage 3 (On-Demand & Scheduled Reporting)**:
   - `ReportingAgent` — Compiles structured reports across all 6 report types directly from validated SQLite records and persists them to `generated_reports`.

---

## 4. Security & Data Integrity Controls (`server/security/guards.ts`, `server/agents/validator.ts`)

- **Outbound Request Protection**: Blocks private IPv4/IPv6 ranges, loopback, and cloud metadata hosts, and enforces `APPROVED_PUBLIC_HOSTS` allowlist for public connectors.
- **Untrusted External Content Handling**: Strips HTML/scripts and neutralizes prompt-injection directives before storage or LLM prompting.
- **Privacy & Compliance**: Rejects personal emails and phone numbers in sentiment ingestion; no scraping of restricted/paywalled sources.
- **Server-Verified Authentication**: Supports `MMI_ADMIN_PASSCODE` env secret or first-run admin password claim (`scrypt` salted hash) with SHA-256 hashed Bearer session tokens stored in `auth_sessions` and kept strictly in browser memory (never `localStorage`).
- **Webhook Integrity**: Verifies `x-mmi-webhook-signature` (HMAC-SHA256) against `MMI_WEBHOOK_SECRET`.


---

## 8. Product maturity and evidence boundaries

MMI is a working product prototype, not a production-hardened enterprise service.

- Publicly connected starting sources are World Bank Open Data, Google News RSS and the Algolia Hacker News Search API. Their scope is narrow and does not constitute comprehensive market coverage.
- Hacker News discussions are directional technical-community signals and must not be generalised as representative power-tool customer sentiment.
- Market sizing, category splits, regional demand, competitor shares, street prices, dealer footprint, margin bands and opportunity business cases remain illustrative unless replaced with approved, licensed evidence.
- A separate `public_market_references` table stores company-published market estimates with source URL, publication date and scope note. These references are not merged into the illustrative model.
- Enterprise customs, dealer pricing, B2B catalogues and syndicated research connectors remain Not Connected until approved credentials, endpoints and licensing are configured.
- The agent orchestrator, scheduler and duplicate-run lock are process-local. A durable queue and distributed worker runtime are required before multi-instance deployment.
- Administrator gates protect costly and mutating operations. Fine-grained role enforcement, multi-tenant isolation, SSO and enterprise audit policy are future work.
- SQLite is a local / single-instance persistence choice. Move to managed PostgreSQL before multi-user production deployment.
- Connector credentials, retry policies, pagination, rate limits, source-specific schemas and contract tests must be implemented for each enterprise integration.

The current architecture should be presented as a credible, evidence-conscious prototype with an enterprise evolution path—not as a complete enterprise market-data platform.
