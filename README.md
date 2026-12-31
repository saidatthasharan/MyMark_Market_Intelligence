# MyMark Market Intelligence (MMI)

Enterprise industrial market and competitive intelligence platform designed around **Bosch Power Tools (India & Global Industrial Benchmarks)**, backed by an Express API, relational SQLite database with SQL migrations, reusable source connectors, and a six-agent intelligence pipeline.

## Core Modules

1. **Market Overview** — Live India manufacturing & industrial GDP indicators (World Bank Open Data API), power tools sizing & category segmentation, regional breakdown, and forecasts with explicit assumptions, confidence, and data coverage %.
2. **Competitor Intelligence** — Competitor profiles, product portfolios, correlated live news/launches, pricing benchmarks (explicitly marked illustrative where live dealer feeds are Not Connected), and SKU comparison.
3. **News & Signal Monitoring** — Live public RSS feed ingestion, regulatory/policy/supply-chain tagging, prioritised alerts, and HMAC-verified inbound webhook delivery.
4. **Customer & Market Sentiments** — Permitted public discussions and field entries with strict separation of **Observed Feedback** vs. **Inferred Conclusions** and automated PII blocking.
5. **AI Intelligence Engine** — Cross-module correlated findings distinguishing `Verified Fact`, `Estimate`, `Forecast`, and `AI Interpretation`, evidence reference links, missing information flags, and natural-language Q&A via Gemini (`gemini-4-hydrogen`).
6. **Intelligence Reports** — Reporting Agent generating six report types persisted to SQLite with source citations, coverage summaries, Markdown/Print export, plus the SQLite-persisted Emerging Opportunity Portfolio.

## Commands

```bash
# Install dependencies
npm install

# Run automated backend integration & security test suite
npm test

# TypeScript static verification
npm run lint

# Build production frontend bundle
npm run build

# Start development server (Express + Vite on port 3000)
npm run dev

# Start production server (serves dist/ + /api/* on port 3000)
npm start
```

## Environment Variables (`.env.example`)

- `GEMINI_API_KEY` — Required for Gemini-powered AI Intelligence Engine Q&A and synthesis enhancement.
- `MMI_ADMIN_PASSCODE` — Administrator password. **Required on any hosted server.** On your own computer you can leave it unset and choose a password on the first screen.

Nothing can be read or changed without signing in. Only the health check, the sign-in routes and the signed webhook are open.
- `MMI_WEBHOOK_SECRET` — HMAC-SHA256 shared secret for authenticating inbound webhook pushes to `POST /api/webhooks/ingest/erp_webhook_ingest`.
- `CUSTOMS_API_KEY`, `DEALER_PANEL_API_KEY`, `B2B_CATALOG_API_TOKEN`, `SYNDICATED_FEED_KEY` — Optional enterprise connector credentials; without them, those four enterprise feeds remain honestly marked **Not Connected**.
