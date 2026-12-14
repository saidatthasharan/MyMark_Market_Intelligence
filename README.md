# MyMark Market Intelligence

**An independent industrial market-intelligence workspace, with Power Tools as its first industry configuration.**

MyMark Market Intelligence (MMI) is a product concept and working full-stack prototype designed to demonstrate how public market information, competitor signals, customer discussions and structured business observations can be collected, organised and turned into evidence-linked intelligence.

It is not a Bosch product, does not represent Bosch, and has no connection to Bosch internal systems or confidential data. Bosch Power Tools is used as an initial public-information industry context.

## Product modules

1. **Market Overview** — Public macro indicators, market references, category and regional baselines, and assumption-labelled forecasts.
2. **Competitor Intelligence** — Competitor profiles, product portfolios, public announcements and explicitly illustrative pricing / share baselines where licensed feeds are unavailable.
3. **News & Signal Monitoring** — Public RSS ingestion, signal classification, deduplication and authenticated inbound webhooks.
4. **Customer & Market Sentiments** — Directional public technical discussions and manually recorded field observations. Public forum posts are not a representative sample of power-tool customers.
5. **AI Intelligence Engine** — Evidence-linked synthesis and natural-language Q&A, with explicit separation of verified public records, estimates, forecasts and AI interpretation.
6. **Intelligence Reports** — Structured reports with source references, data-coverage notes and export.

Platform views include Data Sources & Connectors and Governance & Administration.

## Public market reference context

The Market Overview keeps company-published market references separate from MMI's illustrative category model. The current reference set includes the approximate Indian power-tools market size and growth outlook stated in Bosch Limited's Chairman's Speech at its 74th AGM (11 August 2026). This is a published company estimate, not independent syndicated sell-out data; the underlying methodology and category boundaries should be checked before combining it with other estimates.

The workspace also surfaces selected Power Tools themes from Bosch Limited's Q2 FY2026–27 investor presentation (6 November 2026). These are public disclosures only.

## What is genuinely connected

- **World Bank Open Data API** — Public India manufacturing / industry macro indicators.
- **Google News RSS** — Public news headlines and links; retrieval does not independently verify each article's claims.
- **Algolia Hacker News Search API** — Directional technical-community discussion signals only; not representative customer sentiment.
- **Inbound webhook receiver** — HMAC-SHA256 verification when `MMI_WEBHOOK_SECRET` is configured, or administrator-authenticated test delivery.

The following enterprise sources remain **Not Connected** until approved endpoints, credentials and usage rights are supplied:

- Customs / trade data.
- Dealer and street-pricing feeds.
- B2B marketplace catalogues.
- Licensed syndicated market research.

The UI must not present these as live data.

## Technical stack

- React 19, TypeScript, Tailwind CSS v4, Vite and Recharts.
- Express API.
- SQLite using Node.js built-in `node:sqlite`.
- Versioned SQL migrations.
- Reusable JSON / RSS connector runner.
- In-process agent orchestrator using concurrent specialist workers.
- Gemini API integration for synthesis and Q&A when configured.

## Run locally

Use Node.js 22.14+.

```bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY only if Gemini-powered features are required.
npm run dev
```

Other commands:

```bash
npm test       # Includes mocked integration/security tests and live public-source checks
npm run lint   # TypeScript static check
npm run build  # Production frontend build
npm start      # Production Express server
```

The server listens on port 3000 by default. The local SQLite database is stored at `data/mmi.sqlite` unless `MMI_DB_PATH` is configured.

## Security and operating boundaries

- Mutating operations, manual connector sync, manual refresh, report generation and AI Q&A require an administrator session.
- Authentication uses server-verified bearer sessions; the browser keeps the token in memory.
- Authentication and AI / refresh routes have basic in-process rate limits.
- Outbound connector URLs are checked against an approved host list; connector fetches reject redirects.
- Webhook payloads can be authenticated with HMAC-SHA256.
- External content is treated as untrusted data and sanitised before AI processing.
- Workspace user records are not returned in unauthenticated bootstrap responses.
- Do not put secrets in frontend code, repository files or public issue comments.

## Current maturity and limitations

This is a **working product prototype**, not a production-hardened enterprise deployment.

- SQLite and the scheduler are single-process / single-instance foundations; the orchestrator's in-memory job lock is not a distributed queue.
- Fine-grained role-based authorisation, multi-tenant isolation, SSO, durable background jobs, high availability, central observability and disaster recovery are not yet implemented.
- The connected public feeds are narrow starting points, not a comprehensive industrial market-data service.
- Competitor market shares, category sizing, street prices, margins and opportunity business cases remain illustrative unless backed by connected, licensed evidence.
- Forecasts require transparent assumptions, source coverage and backtesting before operational use.
- Public technical discussions must not be represented as statistically representative customer sentiment.
- The runtime SQLite database is generated locally at `data/mmi.sqlite` and ignored by Git. Production deployments should use a managed persistent database / volume and must not rely on a local SQLite file.

## Product direction

The next build gates are:

1. Validate the current source-to-evidence pipeline and clean up development data handling.
2. Introduce durable job execution, connector health, source freshness and stronger outbound network controls.
3. Expand source coverage only through approved APIs, feeds or licensed datasets.
4. Improve entity resolution and evidence-based competitor / market comparisons.
5. Add role-aware workspaces, tenant isolation and operational monitoring before enterprise rollout.

**Product principle:** automate repetitive collection and first-pass analysis; preserve traceability and human judgement at the decision point.
