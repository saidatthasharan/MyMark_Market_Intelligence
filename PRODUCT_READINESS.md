# Product Readiness Review — MyMark Market Intelligence

Review basis: repository `main` as inspected on 15 December 2026, with a readiness upgrade prepared on branch `feat/power-tools-product-readiness`.

## Executive assessment

The repository has moved beyond a static UI prototype. It contains a React application, Express API, SQLite persistence, public-source connectors, a coordinated in-process agent pipeline, report generation, webhook ingestion and automated tests.

It is not yet an enterprise-ready market-intelligence service. The strongest current capability is the end-to-end product workflow and evidence/provenance foundation. The largest gaps are breadth and representativeness of data, durable background processing, enterprise connector authentication, multi-tenant security and operational reliability.

## Capability truth table

| Capability | Current state | What can safely be claimed |
|---|---|---|
| Six core product modules | Implemented in UI and API bootstrap | Six connected product workspaces exist |
| World Bank macro connector | Implemented | Public India macro indicators can be retrieved |
| Google News RSS connector | Implemented | Public headlines and source links can be collected; claims still need verification |
| Algolia Hacker News connector | Implemented | Directional technical-community discussions can be collected; not representative customer sentiment |
| Inbound webhook | Implemented | HMAC-SHA256 validation is available when configured |
| Market sizing / categories / regions | Seeded illustrative baseline | Visual and analytical workflow only; not verified market sizing |
| Competitor shares / revenue / dealer footprint / pricing | Seeded illustrative baseline | Comparison UX only; not verified competitive metrics |
| Customs, dealer pricing, B2B catalogues, syndicated research | Not connected | Integration placeholders only |
| Agent orchestration | Implemented in one server process | Concurrent specialist stages, deduplication and synthesis; not a distributed agent platform |
| Gemini synthesis / Q&A | Implemented when API key and model access are available | Evidence-grounded AI features with fallback / error handling; availability depends on key, quota and model access |
| Intelligence reports | Implemented from stored records | Structured reports with source references; report quality is bounded by the underlying data |
| Workspace RBAC | Partial | Administrator session gates exist; roles are not yet enforced across every action |
| Multi-tenancy / SSO | Not implemented | Do not claim enterprise tenant isolation or SSO |
| Durable jobs / distributed scheduler | Not implemented | Current in-memory orchestration is single-instance |
| Production observability / disaster recovery | Not implemented | Requires deployment-level engineering |

## Public information added as a distinct evidence layer

The Market Overview now displays a separate public reference from Bosch Limited's Chairman's Speech at the 74th AGM (11 August 2026): an approximate ₹120 billion Indian power-tools market estimate and an expected growth rate of approximately 7% over the stated three-year horizon.

This record is deliberately kept separate from MMI's illustrative market/category model. The source statement does not provide a detailed third-party sizing methodology, so the reference must not be represented as independently audited syndicated sell-out data.

The overview also surfaces selected Power Tools themes from Bosch Limited's Q2 FY2026–27 investor presentation dated 6 November 2026. These are public disclosures, not internal information or live integrations.

## Architecture observations

### Strengths already present

- Clear separation of raw source records, normalised records, findings and reports.
- Deduplication using source identifiers and payload hashes.
- Explicit provenance types for public and illustrative records.
- Evidence references required for published AI findings.
- PII checks for manual/public sentiment excerpts.
- Webhook HMAC support.
- Basic outbound URL validation and external-content sanitisation.
- Concurrent specialist stages with failure isolation through `Promise.allSettled`.
- Manual and scheduled refresh paths.
- SQL migrations and automated tests.

### Gaps requiring attention

1. **Database deployment:** SQLite is suitable for a local prototype or single-instance pilot, not a multi-user distributed enterprise deployment. Move to managed PostgreSQL before multi-instance hosting.
2. **Durable orchestration:** The current job lock and scheduler are process-local. Adopt a durable queue and worker model before production.
3. **Enterprise connectors:** Credentials are represented in the source registry, but connector-specific authentication, token refresh, pagination, rate-limit handling and partner contract tests need implementation.
4. **Source representativeness:** Google News is a discovery feed, not an authoritative source. Hacker News is a technical community, not a representative power-tool customer sample.
5. **Market data quality:** Category, regional, competitor and opportunity figures remain illustrative. Add licensed / authorised source data, methodology metadata and reconciliation before decision use.
6. **Forecast validation:** Store model version, training / baseline window, assumptions, scenario ranges and backtesting error.
7. **Security:** Current hardening adds administrator gates to expensive and mutating endpoints, hides user-directory records from public bootstrap, adds basic in-process rate limits and rejects outbound redirects. Before enterprise use, add distributed rate limiting, DNS/IP egress controls, CSRF strategy where relevant, stronger secret lifecycle controls, audit coverage and security testing.
8. **Authorisation:** Administrator-only gating is not equivalent to the role definitions shown in the UI. Implement and test role-to-action permissions and tenant boundaries.
9. **Runtime data:** A development SQLite snapshot is currently tracked in the repository. The new ignore rule prevents future untracked SQLite files from being added, but the existing tracked snapshot must be deliberately exported / retired and removed from version control before production. Do not assume `.gitignore` untracks an existing file.
10. **Operational monitoring:** Add structured logs, metrics, alerting, connector SLOs, dead-letter handling and recovery procedures.

## Recommended next build sequence

### Gate 1 — Establish a trustworthy pilot
- Review and merge the readiness branch after tests.
- Remove the committed runtime database snapshot after confirming no unique records need preserving.
- Run migrations against a clean database.
- Verify first-run admin setup and all protected endpoints.
- Publish a source and data-provenance inventory in the UI.

### Gate 2 — Improve the evidence pipeline
- Add canonical source metadata and publisher identity.
- Add connector-specific auth and pagination.
- Add rate-limit / retry / backoff policies.
- Improve entity resolution for company, product, model, category and geography.
- Track source freshness separately from source connectivity and evidence-domain coverage.

### Gate 3 — Build a reliable agent runtime
- Move jobs to a durable queue.
- Persist job state and retry counts.
- Add idempotency keys and dead-letter handling.
- Separate deterministic data workers from LLM reasoning agents.
- Require schema validation and evidence checks before publishing.

### Gate 4 — Enterprise readiness
- PostgreSQL, managed secrets, SSO and tested RBAC.
- Tenant isolation and audit trails.
- Licensed market data and approved enterprise connectors.
- Backtested forecasting and reproducible reports.
- Security review, load tests, backup / restore drills and operational runbooks.

## Presentation guidance

A defensible description today is:

> MyMark Market Intelligence is a working industrial market-intelligence prototype with six connected product modules, live public-source ingestion, an evidence-linked synthesis workflow and a clear path to enterprise data integrations.

Avoid describing it as a production enterprise platform, a comprehensive market-data service, a representative customer sentiment engine or an autonomous multi-agent system operating at scale until those capabilities are implemented and verified.
