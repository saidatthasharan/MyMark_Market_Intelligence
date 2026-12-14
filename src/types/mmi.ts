export type NavModuleId =
  | 'market-overview'
  | 'competitor-intelligence'
  | 'news-signals'
  | 'customer-sentiments'
  | 'ai-intelligence'
  | 'intelligence-reports'
  | 'data-sources'
  | 'administration';

export interface NavItem {
  id: NavModuleId;
  label: string;
  section: 'Core Modules' | 'Platform';
  description: string;
}

export interface StatusSummary {
  lastUpdatedAt: string | null;
  activeRunId: string | null;
  connectedSources: number;
  totalSources: number;
  notConnectedSources: number;
  errorSources: number;
  coveragePct: number;
  rawRecordsStored: number;
  warnings: string[];
}

export interface AuthState {
  mode: 'env_configured' | 'claimed' | 'unclaimed';
  requiresClaim: boolean;
  authenticated: boolean;
  session: { actorName: string; role: string } | null;
}

export interface DataSourceItem {
  id: string;
  name: string;
  source_type: string;
  connector_kind: string;
  endpoint_url: string | null;
  auth_method: string;
  required_env_var: string | null;
  refresh_interval_minutes: number;
  connection_status: 'connected' | 'not_connected' | 'error' | 'disabled';
  last_successful_refresh_at: string | null;
  last_attempt_at: string | null;
  last_error: string | null;
  data_availability_note: string;
  reliability_tier: string;
  licensing_notes: string;
  enabled: number;
  is_stale?: boolean;
}

export interface MarketRecordItem {
  id: string;
  record_type: 'macro_indicator' | 'market_sizing' | 'category_metric' | 'regional_metric';
  geography: string;
  product_category: string;
  period: string;
  metric_name: string;
  metric_value: number;
  metric_unit: string;
  yoy_growth_pct: number | null;
  secondary_value: number | null;
  secondary_label: string | null;
  provenance_type: 'verified_public' | 'illustrative_demo';
  source_id: string | null;
  source_label: string;
  source_url: string | null;
  retrieved_at: string;
  metadata: Record<string, unknown>;
}

export interface PublicMarketReferenceItem {
  id: string;
  metric_key: 'market_size' | 'market_cagr' | string;
  label: string;
  geography: string;
  product_category: string;
  metric_value: number;
  metric_unit: string;
  reference_period: string;
  source_name: string;
  source_url: string;
  published_at: string;
  retrieved_at: string;
  scope_note: string;
  provenance_type: 'verified_public';
}

export interface MarketForecastItem {
  id: string;
  title: string;
  geography: string;
  product_category: string;
  horizon: string;
  projected_value_cr: number;
  projected_cagr_pct: number;
  baseline_data_summary: string;
  methodology: string;
  assumptions: string[];
  confidence_level: 'High' | 'Medium' | 'Low';
  data_coverage_pct: number;
  provenance_type: 'verified_model' | 'illustrative_demo';
  source_references: string[];
  updated_at: string;
}

export interface CompetitorProfileItem {
  id: string;
  name: string;
  parent_group: string;
  headquarters: string;
  india_footprint: string;
  positioning: string;
  est_revenue_cr: number | null;
  market_share_pct: number | null;
  yoy_share_bps: number | null;
  price_index: number | null;
  dealer_footprint: number | null;
  service_centers: number | null;
  core_categories: string[];
  strengths: string[];
  watchouts: string[];
  channel_notes: string;
  strategy_summary: string;
  pricing_data_status: 'verified_feed' | 'illustrative_demo' | 'unavailable';
  provenance_type: 'verified_public' | 'illustrative_demo';
  source_label: string;
  retrieved_at: string;
}

export interface CompetitorProductItem {
  id: string;
  competitor_id: string;
  sku_code: string;
  model_name: string;
  category: string;
  power_source: string;
  power_spec: string;
  tier: string;
  mrp_inr: number | null;
  dealer_net_inr: number | null;
  street_price_inr: number | null;
  warranty_months: number | null;
  channel_focus: string;
  launch_year: number | null;
  provenance_type: 'verified_public' | 'illustrative_demo';
  source_label: string;
  retrieved_at: string;
}

export interface NewsSignalItem {
  id: string;
  external_dedupe_key: string;
  source_id: string | null;
  headline: string;
  summary: string;
  signal_category: string;
  priority_level: 'High' | 'Medium' | 'Low';
  region: string;
  competitor_tags: string[];
  source_name: string;
  source_url: string | null;
  published_at: string;
  retrieved_at: string;
  provenance_type: 'verified_public' | 'webhook_ingested' | 'illustrative_demo';
  is_alert: boolean;
}

export interface SentimentObservationItem {
  id: string;
  observation_type: 'observed_feedback' | 'inferred_conclusion';
  category: string;
  region: string;
  segment: string;
  theme: string;
  sentiment_polarity: 'Positive' | 'Neutral' | 'Negative' | 'Mixed';
  excerpt: string;
  source_name: string;
  source_url: string | null;
  published_at: string;
  retrieved_at: string;
  provenance_type: 'verified_public' | 'illustrative_demo';
}

export interface EvidenceRefItem {
  recordType: string;
  recordId: string;
  label: string;
  sourceName: string;
  sourceUrl?: string | null;
  retrievedAt: string;
  provenanceType: string;
}

export interface IntelligenceFindingItem {
  id: string;
  run_id: string | null;
  title: string;
  category: 'Opportunity' | 'Risk' | 'Competitor Move' | 'Market Shift' | 'Customer Need';
  classification: 'verified_fact' | 'estimate' | 'forecast' | 'ai_interpretation';
  summary: string;
  why_it_matters: string;
  confidence_level: 'High' | 'Medium' | 'Low';
  data_coverage_pct: number;
  missing_information: string;
  correlated_modules: string[];
  evidence_refs: EvidenceRefItem[];
  created_at: string;
}

export interface GeneratedReportItem {
  id: string;
  report_type:
    | 'market_briefing'
    | 'competitor_comparison'
    | 'emerging_opportunities'
    | 'news_signal_summary'
    | 'customer_sentiment'
    | 'executive_summary';
  title: string;
  reporting_period: string;
  audience: string;
  data_coverage_summary: string;
  confidence_summary: string;
  source_references: { name: string; url: string | null; retrievedAt: string; provenance: string }[];
  sections: { title: string; provenance: string; body: string; bullets: string[] }[];
  executive_summary: string;
  generated_by: string;
  generated_at: string;
}

export interface AgentStepItem {
  id: string;
  run_id: string;
  agent_name: string;
  status: 'running' | 'completed' | 'skipped' | 'warning' | 'failed';
  started_at: string;
  completed_at: string | null;
  records_processed: number;
  records_published: number;
  records_rejected: number;
  message: string;
}

export interface AgentRunItem {
  id: string;
  trigger_type: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  summary_note: string | null;
  new_records_count: number;
  findings_published: number;
  steps: AgentStepItem[];
}

export interface IngestionErrorItem {
  id: string;
  source_id: string | null;
  run_id: string | null;
  stage: string;
  error_message: string;
  occurred_at: string;
}

export interface ScoringWeights {
  marketSize: number;
  growthRate: number;
  marginPotential: number;
  channelSynergy: number;
  competitiveWhitespace: number;
  supplyReadiness: number;
}

export interface OpportunityScoreFactors {
  marketSize: number;
  growthRate: number;
  marginPotential: number;
  channelSynergy: number;
  competitiveWhitespace: number;
  supplyReadiness: number;
}

export interface BusinessCase {
  executiveThesis: string;
  targetSegments: string;
  capexOpexCr: number;
  year1RevCr: number;
  year2RevCr: number;
  year3RevCr: number;
  targetEbitdaPct: number;
  paybackMonths: number;
  keyRisks: string[];
  gtmMilestones: string[];
}

export interface AdjacentOpportunity {
  id: string;
  name: string;
  category: string;
  stage: 'Discovery' | 'Feasibility' | 'Business Case' | 'Board Review';
  addressableMarketCr: number;
  cagrPct: number;
  expectedEbitdaPct: number;
  horizon: '0-12 Months' | '12-24 Months' | '24-36 Months';
  owner: string;
  scores: OpportunityScoreFactors;
  businessCase: BusinessCase;
  provenanceType?: string;
}

export interface WorkspaceUserItem {
  id: string;
  name: string;
  email: string;
  role: 'Executive' | 'Strategy Analyst' | 'Category Manager' | 'Commercial Lead' | 'Administrator';
  business_unit: string;
  status: 'Active' | 'Invited' | 'Disabled';
  last_active: string;
}

export interface WorkspaceBootstrapPayload {
  statusSummary: StatusSummary;
  auth: AuthState;
  sources: DataSourceItem[];
  marketRecords: MarketRecordItem[];
  publicMarketReferences: PublicMarketReferenceItem[];
  forecasts: MarketForecastItem[];
  competitors: CompetitorProfileItem[];
  competitorProducts: CompetitorProductItem[];
  newsSignals: NewsSignalItem[];
  sentiments: SentimentObservationItem[];
  findings: IntelligenceFindingItem[];
  reports: GeneratedReportItem[];
  opportunities: AdjacentOpportunity[];
  scoringWeights: ScoringWeights;
  agentRuns: AgentRunItem[];
  ingestionErrors: IngestionErrorItem[];
  users: WorkspaceUserItem[];
  backgroundRefreshTriggered?: boolean;
}

export interface AiAskResponse {
  answerSummary: string;
  detailedAnalysis: string;
  classificationBreakdown: {
    statement: string;
    classification: string;
    sourceLabel: string;
  }[];
  confidenceLevel: string;
  dataCoverageNote: string;
  missingInformation: string;
  citations: {
    title: string;
    provenance: string;
    url?: string;
  }[];
}
