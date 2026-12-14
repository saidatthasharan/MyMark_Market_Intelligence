-- MyMark Market Intelligence — Product-readiness context
-- Migration: 002_public_market_references_and_neutral_workspace

PRAGMA foreign_keys = ON;

-- Replace invented demo personas with role-based workspace fixtures.
UPDATE workspace_users
SET name = 'Workspace Administrator',
    email = 'admin@workspace.example',
    business_unit = 'Power Tools Research Workspace',
    last_active = 'Pending sign-in'
WHERE id = 'usr-1';

UPDATE workspace_users
SET name = 'Market Analyst',
    email = 'analyst@workspace.example',
    business_unit = 'Market Intelligence',
    last_active = 'Pending sign-in'
WHERE id = 'usr-2';

UPDATE workspace_users
SET name = 'Category Manager',
    email = 'category@workspace.example',
    business_unit = 'Power Tools & Accessories',
    last_active = 'Pending sign-in'
WHERE id = 'usr-3';

UPDATE workspace_users
SET name = 'Commercial Lead',
    email = 'commercial@workspace.example',
    business_unit = 'Channel & Pricing Research',
    last_active = 'Pending sign-in'
WHERE id = 'usr-4';

-- Hacker News is a technical community, not a representative sample of power-tool buyers.
UPDATE data_sources
SET data_availability_note = 'Directional public technical-discussion signals from the Algolia Hacker News API. This community is not representative of power-tool purchasers or the wider customer base; do not generalise sentiment without broader, appropriately sampled research.'
WHERE id = 'public_tooling_discussions';

UPDATE data_sources
SET data_availability_note = 'Public news-aggregator RSS headlines and links covering power-tool manufacturers and Indian industrial markets. Retrieval does not independently verify publisher claims; follow the original source link for review.'
WHERE id = 'gnews_power_tools_rss';

-- A separate table keeps company-published market references distinct from illustrative MMI baselines.
CREATE TABLE IF NOT EXISTS public_market_references (
  id TEXT PRIMARY KEY,
  metric_key TEXT NOT NULL,
  label TEXT NOT NULL,
  geography TEXT NOT NULL,
  product_category TEXT NOT NULL,
  metric_value REAL NOT NULL,
  metric_unit TEXT NOT NULL,
  reference_period TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  published_at TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  scope_note TEXT NOT NULL,
  provenance_type TEXT NOT NULL CHECK (provenance_type = 'verified_public')
);

CREATE INDEX IF NOT EXISTS idx_public_market_references_period
  ON public_market_references(reference_period DESC);

INSERT OR IGNORE INTO public_market_references (
  id, metric_key, label, geography, product_category, metric_value, metric_unit,
  reference_period, source_name, source_url, published_at, retrieved_at, scope_note, provenance_type
) VALUES
(
  'bosch-public-india-power-tools-market-size-fy26',
  'market_size',
  'India power tools market estimate',
  'India',
  'All Power Tools',
  12000,
  'INR Cr',
  'Public disclosure, August 2026',
  'Bosch Limited — Chairman''s Speech, 74th AGM',
  'https://nsearchives.nseindia.in/corporate/BOSCHLTD2026_11082026182329_Letter2SEChairspeech.pdf',
  '2026-08-11T00:00:00.000Z',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  'Company-published estimate of approximately ₹120 billion for the Indian power tools market. The disclosure does not provide a detailed third-party sizing methodology; treat as a public reference point, not syndicated sell-out data.',
  'verified_public'
),
(
  'bosch-public-india-power-tools-cagr-fy26',
  'market_cagr',
  'Expected market CAGR',
  'India',
  'All Power Tools',
  7,
  '%',
  'Next three years from August 2026 disclosure',
  'Bosch Limited — Chairman''s Speech, 74th AGM',
  'https://nsearchives.nseindia.in/corporate/BOSCHLTD2026_11082026182329_Letter2SEChairspeech.pdf',
  '2026-08-11T00:00:00.000Z',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  'Company-published outlook estimate. This is a stated market expectation, not an independently modelled MMI forecast.',
  'verified_public'
);
