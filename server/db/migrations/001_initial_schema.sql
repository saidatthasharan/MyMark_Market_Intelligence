-- MyMark Market Intelligence (MMI) — Initial Relational Schema
-- Migration: 001_initial_schema.sql

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

-- 1. Authentication & Workspace Users
CREATE TABLE IF NOT EXISTS auth_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  admin_password_hash TEXT,
  admin_password_salt TEXT,
  claimed_at TEXT
);

CREATE TABLE IF NOT EXISTS workspace_users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('Executive', 'Strategy Analyst', 'Category Manager', 'Commercial Lead', 'Administrator')),
  business_unit TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Active', 'Invited', 'Disabled')),
  last_active TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  actor_name TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- 2. Data Sources & Connector Registry
CREATE TABLE IF NOT EXISTS data_sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('macro_market', 'industry_news', 'customer_sentiment', 'competitor_pricing', 'trade_customs', 'webhook_feed', 'enterprise_syndicated')),
  connector_kind TEXT NOT NULL CHECK (connector_kind IN ('json_rest', 'rss', 'webhook', 'public_web', 'enterprise_api')),
  endpoint_url TEXT,
  auth_method TEXT NOT NULL,
  required_env_var TEXT,
  refresh_interval_minutes INTEGER NOT NULL DEFAULT 180,
  connection_status TEXT NOT NULL CHECK (connection_status IN ('connected', 'not_connected', 'error', 'disabled')),
  last_successful_refresh_at TEXT,
  last_attempt_at TEXT,
  last_error TEXT,
  data_availability_note TEXT NOT NULL,
  reliability_tier TEXT NOT NULL CHECK (reliability_tier IN ('Primary Official', 'Public Media', 'Public Community', 'Partner Feed', 'Unconfigured')),
  licensing_notes TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- 3. Immutable Raw Source Records (strict separation from normalised records & AI interpretations)
CREATE TABLE IF NOT EXISTS raw_source_records (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
  external_id TEXT NOT NULL,
  source_url TEXT,
  published_at TEXT,
  retrieved_at TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  raw_payload_json TEXT NOT NULL,
  sanitized_summary TEXT NOT NULL,
  UNIQUE(source_id, external_id)
);

CREATE INDEX IF NOT EXISTS idx_raw_source_retrieved ON raw_source_records(source_id, retrieved_at DESC);

-- 4. Normalised Market Intelligence Records (Macro Verified + Illustrative Demo clearly tagged)
CREATE TABLE IF NOT EXISTS market_records (
  id TEXT PRIMARY KEY,
  record_type TEXT NOT NULL CHECK (record_type IN ('macro_indicator', 'market_sizing', 'category_metric', 'regional_metric')),
  geography TEXT NOT NULL,
  product_category TEXT NOT NULL,
  period TEXT NOT NULL,
  metric_name TEXT NOT NULL,
  metric_value REAL NOT NULL,
  metric_unit TEXT NOT NULL,
  yoy_growth_pct REAL,
  secondary_value REAL,
  secondary_label TEXT,
  provenance_type TEXT NOT NULL CHECK (provenance_type IN ('verified_public', 'illustrative_demo')),
  source_id TEXT REFERENCES data_sources(id) ON DELETE SET NULL,
  raw_record_id TEXT REFERENCES raw_source_records(id) ON DELETE SET NULL,
  source_label TEXT NOT NULL,
  source_url TEXT,
  retrieved_at TEXT NOT NULL,
  metadata_json TEXT,
  UNIQUE(record_type, geography, product_category, period, metric_name, provenance_type)
);

-- 5. Market Forecasts with Explicit Assumptions, Methodology & Separate Confidence/Coverage
CREATE TABLE IF NOT EXISTS market_forecasts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  geography TEXT NOT NULL,
  product_category TEXT NOT NULL,
  horizon TEXT NOT NULL,
  projected_value_cr REAL NOT NULL,
  projected_cagr_pct REAL NOT NULL,
  baseline_data_summary TEXT NOT NULL,
  methodology TEXT NOT NULL,
  assumptions_json TEXT NOT NULL,
  confidence_level TEXT NOT NULL CHECK (confidence_level IN ('High', 'Medium', 'Low')),
  data_coverage_pct INTEGER NOT NULL,
  provenance_type TEXT NOT NULL CHECK (provenance_type IN ('verified_model', 'illustrative_demo')),
  source_references_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 6. Competitor Profiles & Product Portfolios
CREATE TABLE IF NOT EXISTS competitor_profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  parent_group TEXT NOT NULL,
  headquarters TEXT NOT NULL,
  india_footprint TEXT NOT NULL,
  positioning TEXT NOT NULL,
  est_revenue_cr REAL,
  market_share_pct REAL,
  yoy_share_bps INTEGER,
  price_index INTEGER,
  dealer_footprint INTEGER,
  service_centers INTEGER,
  core_categories_json TEXT NOT NULL,
  strengths_json TEXT NOT NULL,
  watchouts_json TEXT NOT NULL,
  channel_notes TEXT NOT NULL,
  strategy_summary TEXT NOT NULL,
  pricing_data_status TEXT NOT NULL CHECK (pricing_data_status IN ('verified_feed', 'illustrative_demo', 'unavailable')),
  provenance_type TEXT NOT NULL CHECK (provenance_type IN ('verified_public', 'illustrative_demo')),
  source_label TEXT NOT NULL,
  retrieved_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS competitor_products (
  id TEXT PRIMARY KEY,
  competitor_id TEXT NOT NULL REFERENCES competitor_profiles(id) ON DELETE CASCADE,
  sku_code TEXT NOT NULL UNIQUE,
  model_name TEXT NOT NULL,
  category TEXT NOT NULL,
  power_source TEXT NOT NULL,
  power_spec TEXT NOT NULL,
  tier TEXT NOT NULL,
  mrp_inr REAL,
  dealer_net_inr REAL,
  street_price_inr REAL,
  warranty_months INTEGER,
  channel_focus TEXT NOT NULL,
  launch_year INTEGER,
  provenance_type TEXT NOT NULL CHECK (provenance_type IN ('verified_public', 'illustrative_demo')),
  source_label TEXT NOT NULL,
  retrieved_at TEXT NOT NULL
);

-- 7. News & Signal Monitoring Records
CREATE TABLE IF NOT EXISTS news_signals (
  id TEXT PRIMARY KEY,
  external_dedupe_key TEXT NOT NULL UNIQUE,
  source_id TEXT REFERENCES data_sources(id) ON DELETE SET NULL,
  raw_record_id TEXT REFERENCES raw_source_records(id) ON DELETE SET NULL,
  headline TEXT NOT NULL,
  summary TEXT NOT NULL,
  signal_category TEXT NOT NULL CHECK (signal_category IN ('Industry News', 'Product Launch', 'Regulatory & Policy', 'Technology & Supply Chain', 'M&A & Partnerships', 'Pricing & Channel')),
  priority_level TEXT NOT NULL CHECK (priority_level IN ('High', 'Medium', 'Low')),
  region TEXT NOT NULL,
  competitor_tags_json TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT,
  published_at TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  provenance_type TEXT NOT NULL CHECK (provenance_type IN ('verified_public', 'webhook_ingested', 'illustrative_demo')),
  is_alert INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_news_published ON news_signals(published_at DESC);

-- 8. Customer & Market Sentiment Observations (Observed Feedback vs Inferred Conclusions)
CREATE TABLE IF NOT EXISTS sentiment_observations (
  id TEXT PRIMARY KEY,
  external_dedupe_key TEXT NOT NULL UNIQUE,
  source_id TEXT REFERENCES data_sources(id) ON DELETE SET NULL,
  raw_record_id TEXT REFERENCES raw_source_records(id) ON DELETE SET NULL,
  observation_type TEXT NOT NULL CHECK (observation_type IN ('observed_feedback', 'inferred_conclusion')),
  category TEXT NOT NULL,
  region TEXT NOT NULL,
  segment TEXT NOT NULL,
  theme TEXT NOT NULL,
  sentiment_polarity TEXT NOT NULL CHECK (sentiment_polarity IN ('Positive', 'Neutral', 'Negative', 'Mixed')),
  excerpt TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT,
  published_at TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  provenance_type TEXT NOT NULL CHECK (provenance_type IN ('verified_public', 'illustrative_demo'))
);

CREATE INDEX IF NOT EXISTS idx_sentiment_published ON sentiment_observations(published_at DESC);

-- 9. Agent Orchestrator Execution History
CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('app_load_stale', 'manual_refresh', 'scheduled', 'webhook', 'report_request')),
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'completed_with_warnings', 'failed')),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  summary_note TEXT,
  new_records_count INTEGER NOT NULL DEFAULT 0,
  findings_published INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS agent_step_logs (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  agent_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'skipped', 'warning', 'failed')),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  records_processed INTEGER NOT NULL DEFAULT 0,
  records_published INTEGER NOT NULL DEFAULT 0,
  records_rejected INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agent_steps_run ON agent_step_logs(run_id);

-- 10. AI Intelligence Engine Findings & Evidence References
CREATE TABLE IF NOT EXISTS intelligence_findings (
  id TEXT PRIMARY KEY,
  run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Opportunity', 'Risk', 'Competitor Move', 'Market Shift', 'Customer Need')),
  classification TEXT NOT NULL CHECK (classification IN ('verified_fact', 'estimate', 'forecast', 'ai_interpretation')),
  summary TEXT NOT NULL,
  why_it_matters TEXT NOT NULL,
  confidence_level TEXT NOT NULL CHECK (confidence_level IN ('High', 'Medium', 'Low')),
  data_coverage_pct INTEGER NOT NULL,
  missing_information TEXT NOT NULL,
  correlated_modules_json TEXT NOT NULL,
  evidence_refs_json TEXT NOT NULL,
  validated INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_findings_created ON intelligence_findings(created_at DESC);

-- 11. Generated Intelligence Reports
CREATE TABLE IF NOT EXISTS generated_reports (
  id TEXT PRIMARY KEY,
  report_type TEXT NOT NULL CHECK (report_type IN ('market_briefing', 'competitor_comparison', 'emerging_opportunities', 'news_signal_summary', 'customer_sentiment', 'executive_summary')),
  title TEXT NOT NULL,
  reporting_period TEXT NOT NULL,
  audience TEXT NOT NULL,
  data_coverage_summary TEXT NOT NULL,
  confidence_summary TEXT NOT NULL,
  source_references_json TEXT NOT NULL,
  sections_json TEXT NOT NULL,
  executive_summary TEXT NOT NULL,
  generated_by TEXT NOT NULL,
  generated_at TEXT NOT NULL
);

-- 12. Ingestion Errors Log
CREATE TABLE IF NOT EXISTS ingestion_errors (
  id TEXT PRIMARY KEY,
  source_id TEXT REFERENCES data_sources(id) ON DELETE SET NULL,
  run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  stage TEXT NOT NULL,
  error_message TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);

-- 13. Adjacent Opportunities & Scoring Weights (Strategic Portfolio)
CREATE TABLE IF NOT EXISTS adjacent_opportunities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  stage TEXT NOT NULL,
  addressable_market_cr REAL NOT NULL,
  cagr_pct REAL NOT NULL,
  expected_ebitda_pct REAL NOT NULL,
  horizon TEXT NOT NULL,
  owner TEXT NOT NULL,
  scores_json TEXT NOT NULL,
  business_case_json TEXT NOT NULL,
  provenance_type TEXT NOT NULL DEFAULT 'illustrative_demo',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scoring_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  weights_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
