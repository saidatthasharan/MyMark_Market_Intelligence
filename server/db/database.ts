import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, hashToken, verifyPassword } from '../security/guards.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class MmiDatabase {
  public db: DatabaseSync;
  public dbPath: string;

  constructor(dbPath?: string) {
    const resolved =
      dbPath ||
      path.resolve(process.cwd(), 'data', 'mmi.sqlite');
    this.dbPath = resolved;

    if (resolved !== ':memory:') {
      const dir = path.dirname(resolved);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    this.db = new DatabaseSync(resolved);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.runMigrations();
    this.seedBaselineIfEmpty();
  }

  public runMigrations(): string[] {
    const migrationsDir = path.resolve(__dirname, 'migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    this.db.exec(
      'CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL);'
    );

    const appliedRows = this.db
      .prepare('SELECT version FROM schema_migrations')
      .all() as { version: string }[];
    const appliedSet = new Set(appliedRows.map((r) => r.version));
    const newlyApplied: string[] = [];

    for (const file of files) {
      if (appliedSet.has(file)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
      this.db.exec(sql);
      this.db
        .prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)')
        .run(file, new Date().toISOString());
      newlyApplied.push(file);
    }

    return newlyApplied;
  }

  public close() {
    this.db.close();
  }

  // Auth helpers
  public getAuthStatus(): {
    mode: 'env_configured' | 'claimed' | 'unclaimed';
    requiresClaim: boolean;
  } {
    const envPass = process.env.MMI_ADMIN_PASSCODE?.trim();
    if (envPass) {
      return { mode: 'env_configured', requiresClaim: false };
    }
    const row = this.db
      .prepare('SELECT admin_password_hash FROM auth_config WHERE id = 1')
      .get() as { admin_password_hash: string | null } | undefined;
    if (row?.admin_password_hash) {
      return { mode: 'claimed', requiresClaim: false };
    }
    return { mode: 'unclaimed', requiresClaim: true };
  }

  public claimFirstRunAdmin(password: string): { ok: boolean; error?: string } {
    const status = this.getAuthStatus();
    if (status.mode !== 'unclaimed') {
      return { ok: false, error: 'Administrator credentials are already configured.' };
    }
    if (!password || password.length < 8) {
      return { ok: false, error: 'Choose an administrator password of at least 8 characters.' };
    }
    const { hash, salt } = hashPassword(password);
    this.db
      .prepare(
        `INSERT INTO auth_config (id, admin_password_hash, admin_password_salt, claimed_at)
         VALUES (1, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           admin_password_hash = excluded.admin_password_hash,
           admin_password_salt = excluded.admin_password_salt,
           claimed_at = excluded.claimed_at`
      )
      .run(hash, salt, new Date().toISOString());
    return { ok: true };
  }

  public verifyAdminPasscode(password: string): boolean {
    const envPass = process.env.MMI_ADMIN_PASSCODE?.trim();
    if (envPass) {
      const { hash, salt } = hashPassword(envPass);
      return verifyPassword(password, hash, salt);
    }
    const row = this.db
      .prepare('SELECT admin_password_hash, admin_password_salt FROM auth_config WHERE id = 1')
      .get() as { admin_password_hash: string | null; admin_password_salt: string | null } | undefined;
    if (!row?.admin_password_hash || !row.admin_password_salt) {
      return false;
    }
    return verifyPassword(password, row.admin_password_hash, row.admin_password_salt);
  }

  public createSession(rawToken: string, actorName: string, role: string): void {
    const now = new Date();
    const expires = new Date(now.getTime() + 12 * 60 * 60 * 1000);
    this.db
      .prepare(
        'INSERT INTO auth_sessions (token_hash, actor_name, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(hashToken(rawToken), actorName, role, now.toISOString(), expires.toISOString());
  }

  public lookupSession(tokenHash: string): { actorName: string; role: string } | null {
    const row = this.db
      .prepare('SELECT actor_name, role, expires_at FROM auth_sessions WHERE token_hash = ?')
      .get(tokenHash) as { actor_name: string; role: string; expires_at: string } | undefined;
    if (!row) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) {
      this.db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }
    return { actorName: row.actor_name, role: row.role };
  }

  public deleteSession(tokenHash: string): void {
    this.db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
  }

  private seedBaselineIfEmpty(): void {
    const sourceCount = (
      this.db.prepare('SELECT COUNT(*) as c FROM data_sources').get() as { c: number }
    ).c;

    const now = new Date().toISOString();

    if (sourceCount === 0) {
      this.seedDataSources(now);
    }

    const compCount = (
      this.db.prepare('SELECT COUNT(*) as c FROM competitor_profiles').get() as { c: number }
    ).c;
    if (compCount === 0) {
      this.seedIllustrativeBaseline(now);
    }

    const userCount = (
      this.db.prepare('SELECT COUNT(*) as c FROM workspace_users').get() as { c: number }
    ).c;
    if (userCount === 0) {
      this.seedUsers();
    }

    const weightCount = (
      this.db.prepare('SELECT COUNT(*) as c FROM scoring_config').get() as { c: number }
    ).c;
    if (weightCount === 0) {
      this.db
        .prepare('INSERT INTO scoring_config (id, weights_json, updated_at) VALUES (1, ?, ?)')
        .run(
          JSON.stringify({
            marketSize: 20,
            growthRate: 20,
            marginPotential: 20,
            channelSynergy: 15,
            competitiveWhitespace: 15,
            supplyReadiness: 10,
          }),
          now
        );
    }
  }

  private seedDataSources(now: string): void {
    const insertSource = this.db.prepare(`
      INSERT INTO data_sources (
        id, name, source_type, connector_kind, endpoint_url, auth_method,
        required_env_var, refresh_interval_minutes, connection_status,
        last_successful_refresh_at, last_attempt_at, last_error,
        data_availability_note, reliability_tier, licensing_notes, enabled, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const sources = [
      // 3 GENUINELY CONNECTED PUBLIC SOURCES
      [
        'worldbank_india_macro',
        'World Bank Open Data — India Industrial & Manufacturing Indicators',
        'macro_market',
        'json_rest',
        'https://api.worldbank.org/v2/country/IND/indicator/NV.IND.MANF.KD.ZG?format=json&per_page=10',
        'None (Public Open Data)',
        null,
        360,
        'connected',
        null,
        null,
        null,
        'Live public macro time series (Manufacturing value-added growth, Industry share of GDP, Gross Capital Formation). Does not provide brand-level power-tool sales.',
        'Primary Official',
        'World Bank Open Data — Creative Commons Attribution 4.0 (CC BY 4.0).',
        1,
        now,
      ],
      [
        'gnews_power_tools_rss',
        'Google News Public RSS — Bosch & India Power Tools Industry Monitor',
        'industry_news',
        'rss',
        'https://news.google.com/rss/search?q=(%22Bosch+Power+Tools%22+OR+%22Makita%22+OR+%22DeWalt%22+OR+%22Stanley+Black+%26+Decker%22+OR+%22power+tools%22)+India&hl=en-IN&gl=IN&ceid=IN:en',
        'None (Public RSS)',
        null,
        60,
        'connected',
        null,
        null,
        null,
        'Public news-aggregator RSS headlines and links covering power-tool manufacturers and Indian industrial markets. Retrieval does not independently verify publisher claims; follow the original source link for review.',
        'Public Media',
        'Public RSS feed metadata (title, publication date, canonical link). Articles remain hosted on original publishers.',
        1,
        now,
      ],
      [
        'public_tooling_discussions',
        'Public Engineering & Trade Tooling Discussions (Algolia Public API)',
        'customer_sentiment',
        'json_rest',
        'https://hn.algolia.com/api/v1/search_by_date?query=Bosch+OR+Makita+OR+DeWalt+cordless+drill+tool&tags=(story,comment)&hitsPerPage=15',
        'None (Public Read API)',
        null,
        120,
        'connected',
        null,
        null,
        null,
        'Directional public technical-community discussion signals on cordless platforms, battery compatibility and tool reliability. Hacker News is not a representative sample of power-tool purchasers; do not generalise these records as customer sentiment. Author usernames are not retained.',
        'Public Community',
        'Public read-only Algolia HN Search API. Strictly excludes personal contact information and restricted forums.',
        1,
        now,
      ],
      // 1 WORKING WEBHOOK RECEIVER (connected for inbound pushes)
      [
        'erp_webhook_ingest',
        'MyMark Inbound Webhook Receiver (Signals & ERP Events)',
        'webhook_feed',
        'webhook',
        '/api/webhooks/ingest/erp_webhook_ingest',
        'HMAC-SHA256 (MMI_WEBHOOK_SECRET) or Admin Session',
        'MMI_WEBHOOK_SECRET',
        0,
        'connected',
        null,
        null,
        null,
        'Accepts structured JSON event payloads from internal ERP, CRM, or partner alert pipelines into the raw ingestion store.',
        'Partner Feed',
        'Internal enterprise webhook contract. Requires MMI_WEBHOOK_SECRET in production for HMAC signature verification.',
        1,
        now,
      ],
      // 4 EXPLICITLY "NOT CONNECTED" ENTERPRISE INTEGRATIONS
      [
        'india_customs_hs8467',
        'India Customs HS-8467 Power Tools Import/Export Feed',
        'trade_customs',
        'enterprise_api',
        null,
        'API Key (Environment Variable)',
        'CUSTOMS_API_KEY',
        1440,
        'not_connected',
        null,
        null,
        null,
        'Unavailable until commercial trade-data credentials (CUSTOMS_API_KEY) and endpoint are provisioned.',
        'Unconfigured',
        'Requires commercial trade intelligence subscription (e.g., DGCI&S / licensed customs aggregator).',
        0,
        now,
      ],
      [
        'dealer_street_pricing_panel',
        'Authorized Dealer Net & Street Pricing Audit Panel',
        'competitor_pricing',
        'enterprise_api',
        null,
        'Bearer Token (Environment Variable)',
        'DEALER_PANEL_API_KEY',
        720,
        'not_connected',
        null,
        null,
        null,
        'Live SKU street prices are not connected. Competitor SKU prices shown in UI are explicitly marked as illustrative demonstration fixtures.',
        'Unconfigured',
        'Requires Bosch/MyMark internal channel telemetry or licensed retail audit agreement.',
        0,
        now,
      ],
      [
        'b2b_marketplace_catalog_api',
        'B2B Industrial Marketplace Authorized Catalog API',
        'competitor_pricing',
        'enterprise_api',
        null,
        'OAuth2 / Partner Token',
        'B2B_CATALOG_API_TOKEN',
        360,
        'not_connected',
        null,
        null,
        null,
        'Unavailable — requires authorized partner API credentials. Unauthorized web scraping is prohibited by platform policy.',
        'Unconfigured',
        'Must use permitted partner catalog feeds (e.g., Moglix / Amazon Business PA-API).',
        0,
        now,
      ],
      [
        'syndicated_power_tools_feed',
        'Syndicated Industrial Power Tools Market Research Feed',
        'enterprise_syndicated',
        'enterprise_api',
        null,
        'Enterprise License Key',
        'SYNDICATED_FEED_KEY',
        10080,
        'not_connected',
        null,
        null,
        null,
        'Unavailable — verified brand-level market sizing requires a licensed syndicated feed. Category figures currently shown are illustrative baseline data.',
        'Unconfigured',
        'Requires commercial research license (e.g., Freedonia / Euromonitor / Grand View enterprise API).',
        0,
        now,
      ],
    ];

    for (const s of sources) {
      insertSource.run(...(s as (string | number | null)[]));
    }
  }

  private seedUsers(): void {
    const insertUser = this.db.prepare(`
      INSERT INTO workspace_users (id, name, email, role, business_unit, status, last_active)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const users = [
      ['usr-1', 'Workspace Administrator', 'admin@workspace.example', 'Administrator', 'Power Tools Research Workspace', 'Active', 'Pending sign-in'],
      ['usr-2', 'Market Analyst', 'analyst@workspace.example', 'Strategy Analyst', 'Market Intelligence', 'Active', 'Pending sign-in'],
      ['usr-3', 'Category Manager', 'category@workspace.example', 'Category Manager', 'Power Tools & Accessories', 'Active', 'Pending sign-in'],
      ['usr-4', 'Commercial Lead', 'commercial@workspace.example', 'Commercial Lead', 'Channel & Pricing Research', 'Active', 'Pending sign-in'],
    ];
    for (const u of users) {
      insertUser.run(...u);
    }
  }

  public seedIllustrativeBaseline(now: string): void {
    const insertMarket = this.db.prepare(`
      INSERT OR IGNORE INTO market_records (
        id, record_type, geography, product_category, period, metric_name,
        metric_value, metric_unit, yoy_growth_pct, secondary_value, secondary_label,
        provenance_type, source_id, raw_record_id, source_label, source_url, retrieved_at, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const sizingRows = [
      ['mkt-fy21', 'market_sizing', 'India', 'All Power Tools', 'FY21', 'Market Value', 4320, 'INR Cr', 6.4, 14, 'Cordless Share %', 'illustrative_demo', null, null, 'Illustrative Baseline Model (Not Syndicated)', null, now, JSON.stringify({ volumeK: 8650 })],
      ['mkt-fy22', 'market_sizing', 'India', 'All Power Tools', 'FY22', 'Market Value', 4890, 'INR Cr', 13.2, 16, 'Cordless Share %', 'illustrative_demo', null, null, 'Illustrative Baseline Model (Not Syndicated)', null, now, JSON.stringify({ volumeK: 9540 })],
      ['mkt-fy23', 'market_sizing', 'India', 'All Power Tools', 'FY23', 'Market Value', 5480, 'INR Cr', 12.1, 19, 'Cordless Share %', 'illustrative_demo', null, null, 'Illustrative Baseline Model (Not Syndicated)', null, now, JSON.stringify({ volumeK: 10410 })],
      ['mkt-fy24', 'market_sizing', 'India', 'All Power Tools', 'FY24', 'Market Value', 6120, 'INR Cr', 11.7, 22, 'Cordless Share %', 'illustrative_demo', null, null, 'Illustrative Baseline Model (Not Syndicated)', null, now, JSON.stringify({ volumeK: 11380 })],
      ['mkt-fy25', 'market_sizing', 'India', 'All Power Tools', 'FY25', 'Market Value', 6840, 'INR Cr', 11.8, 26, 'Cordless Share %', 'illustrative_demo', null, null, 'Illustrative Baseline Model (Not Syndicated)', null, now, JSON.stringify({ volumeK: 12490 })],
      ['mkt-fy26', 'market_sizing', 'India', 'All Power Tools', 'FY26E', 'Market Value', 7640, 'INR Cr', 11.7, 30, 'Cordless Share %', 'illustrative_demo', null, null, 'Illustrative Baseline Model (Not Syndicated)', null, now, JSON.stringify({ volumeK: 13680 })],
    ];
    for (const r of sizingRows) insertMarket.run(...(r as (string | number | null)[]));

    const categoryRows = [
      ['cat-grinders', 'category_metric', 'India', 'Angle Grinders', 'FY26E', 'Segment Value', 1890, 'INR Cr', 9.8, 14, 'Cordless %', 'illustrative_demo', null, null, 'Illustrative Baseline Model', null, now, JSON.stringify({ volumeK: 4620, leader: 'Bosch Power Tools', marginBand: '24%-29%', avgRealizationInr: 4090 })],
      ['cat-rotary', 'category_metric', 'India', 'Rotary Hammers', 'FY26E', 'Segment Value', 1540, 'INR Cr', 13.4, 22, 'Cordless %', 'illustrative_demo', null, null, 'Illustrative Baseline Model', null, now, JSON.stringify({ volumeK: 2140, leader: 'Bosch Power Tools', marginBand: '27%-33%', avgRealizationInr: 7196 })],
      ['cat-cordless', 'category_metric', 'India', 'Cordless Drills & Drivers', 'FY26E', 'Segment Value', 1420, 'INR Cr', 21.6, 78, 'Cordless %', 'illustrative_demo', null, null, 'Illustrative Baseline Model', null, now, JSON.stringify({ volumeK: 1780, leader: 'DeWalt (SBD)', marginBand: '31%-38%', avgRealizationInr: 7978 })],
      ['cat-marble', 'category_metric', 'India', 'Marble & Tile Cutters', 'FY26E', 'Segment Value', 1080, 'INR Cr', 8.2, 6, 'Cordless %', 'illustrative_demo', null, null, 'Illustrative Baseline Model', null, now, JSON.stringify({ volumeK: 2890, leader: 'Dongcheng India', marginBand: '20%-25%', avgRealizationInr: 3737 })],
      ['cat-breakers', 'category_metric', 'India', 'Demolition Breakers', 'FY26E', 'Segment Value', 910, 'INR Cr', 10.9, 9, 'Cordless %', 'illustrative_demo', null, null, 'Illustrative Baseline Model', null, now, JSON.stringify({ volumeK: 680, leader: 'HiKOKI India', marginBand: '29%-35%', avgRealizationInr: 13382 })],
      ['cat-wrenches', 'category_metric', 'India', 'Impact Wrenches & Sanders', 'FY26E', 'Segment Value', 800, 'INR Cr', 15.1, 44, 'Cordless %', 'illustrative_demo', null, null, 'Illustrative Baseline Model', null, now, JSON.stringify({ volumeK: 1570, leader: 'Makita India', marginBand: '28%-34%', avgRealizationInr: 5096 })],
    ];
    for (const r of categoryRows) insertMarket.run(...(r as (string | number | null)[]));

    const regionalRows = [
      ['reg-west', 'regional_metric', 'West India', 'All Power Tools', 'FY26E', 'Regional Demand', 2370, 'INR Cr', 12.6, 31.0, 'National Share %', 'illustrative_demo', null, null, 'Illustrative Regional Model', null, now, JSON.stringify({ clusters: 'Pune, Mumbai MMR, Ahmedabad, Surat', dealerCount: 4120, driver: 'Auto ancillary capex & industrial corridors' })],
      ['reg-south', 'regional_metric', 'South India', 'All Power Tools', 'FY26E', 'Regional Demand', 2140, 'INR Cr', 13.8, 28.0, 'National Share %', 'illustrative_demo', null, null, 'Illustrative Regional Model', null, now, JSON.stringify({ clusters: 'Chennai, Bengaluru, Hyderabad, Coimbatore', dealerCount: 3860, driver: 'Commercial construction, electronics assembly, precision MRO' })],
      ['reg-north', 'regional_metric', 'North India', 'All Power Tools', 'FY26E', 'Regional Demand', 1680, 'INR Cr', 10.4, 22.0, 'National Share %', 'illustrative_demo', null, null, 'Illustrative Regional Model', null, now, JSON.stringify({ clusters: 'Delhi NCR, Ludhiana, Jaipur, Chandigarh', dealerCount: 3190, driver: 'Metro rail expansion & NCR fit-outs' })],
      ['reg-east', 'regional_metric', 'East India', 'All Power Tools', 'FY26E', 'Regional Demand', 840, 'INR Cr', 11.2, 11.0, 'National Share %', 'illustrative_demo', null, null, 'Illustrative Regional Model', null, now, JSON.stringify({ clusters: 'Kolkata, Bhubaneswar, Jamshedpur, Guwahati', dealerCount: 1640, driver: 'Steel/mining MRO & port modernization' })],
      ['reg-central', 'regional_metric', 'Central India', 'All Power Tools', 'FY26E', 'Regional Demand', 610, 'INR Cr', 14.1, 8.0, 'National Share %', 'illustrative_demo', null, null, 'Illustrative Regional Model', null, now, JSON.stringify({ clusters: 'Indore, Bhopal, Nagpur, Raipur', dealerCount: 1180, driver: 'Warehousing logistics & solar EPC installation' })],
    ];
    for (const r of regionalRows) insertMarket.run(...(r as (string | number | null)[]));

    // Forecasts with explicit methodology, assumptions, and separate confidence vs coverage
    const insertForecast = this.db.prepare(`
      INSERT OR IGNORE INTO market_forecasts (
        id, title, geography, product_category, horizon, projected_value_cr, projected_cagr_pct,
        baseline_data_summary, methodology, assumptions_json, confidence_level,
        data_coverage_pct, provenance_type, source_references_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertForecast.run(
      'fc-india-core-2029',
      'India Power Tools Total Market Trajectory (FY26E–FY29F)',
      'India',
      'All Power Tools',
      'FY26E–FY29F (3-Year)',
      10750,
      12.1,
      'Anchored on live World Bank India Manufacturing Value-Added growth combined with illustrative FY21–FY26E baseline category sizing.',
      'Macro-elasticity projection (1.45x India manufacturing GDP growth elasticity) layered with cordless ASP mix uplift (+350 bps/year).',
      JSON.stringify([
        'India manufacturing output sustains 6.5%–8.0% real annual expansion per public macro series.',
        'Cordless penetration rises from 30% (FY26E demo baseline) to ~41% by FY29F, lifting blended ASP.',
        'No sudden customs duty spike exceeding 500 bps on lithium-ion cells or brushless motors.',
        'CRITICAL LIMITATION: Brand/category baseline is illustrative until a syndicated market feed is connected.',
      ]),
      'Medium',
      38,
      'illustrative_demo',
      JSON.stringify([
        'World Bank Open Data — India Manufacturing Growth (Verified Public)',
        'MMI Illustrative India Power Tools Category Baseline (Demo)',
      ]),
      now
    );

    insertForecast.run(
      'fc-cordless-2029',
      'India Brushless Cordless Segment Acceleration (FY26E–FY29F)',
      'India (Metro & Tier 2)',
      'Cordless Drills & Drivers',
      'FY26E–FY29F (3-Year)',
      2480,
      20.4,
      'Derived from illustrative category penetration curve and observed public technician sentiment around 18V/20V battery ecosystems.',
      'S-curve adoption model benchmarked against ASEAN commercial fit-out and automotive bay electrification trajectories.',
      JSON.stringify([
        'Entry-level brushless 18V kits cross ₹11,000–₹13,000 street price threshold in Tier 2 towns.',
        'Organized MEP, HVAC, and EV service bays account for >55% of incremental cordless demand.',
        'Battery pack replacement costs decline 12%–15% over 36 months via localized pack assembly.',
      ]),
      'Low',
      32,
      'illustrative_demo',
      JSON.stringify([
        'MMI Illustrative Cordless Penetration Model (Demo)',
        'Public Engineering & Trade Discussions (Verified Public Sentiment)',
      ]),
      now
    );

    // Competitor Profiles (Bosch Power Tools focused peer set)
    const insertComp = this.db.prepare(`
      INSERT OR IGNORE INTO competitor_profiles (
        id, name, parent_group, headquarters, india_footprint, positioning,
        est_revenue_cr, market_share_pct, yoy_share_bps, price_index,
        dealer_footprint, service_centers, core_categories_json, strengths_json,
        watchouts_json, channel_notes, strategy_summary, pricing_data_status,
        provenance_type, source_label, retrieved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const comps = [
      [
        'comp-bosch',
        'Bosch Power Tools (Reference)',
        'Robert Bosch GmbH',
        'Bengaluru, India',
        'Chennai manufacturing & motor assembly hub; nationwide regional warehouses',
        'Premium Professional',
        2140,
        28.0,
        45,
        116,
        4800,
        195,
        JSON.stringify(['Angle Grinders', 'Rotary Hammers', 'Cordless Drills & Drivers', 'Accessories']),
        JSON.stringify([
          'Deepest authorized service network and spare-part fill rates across Tier 1 & Tier 2 India',
          'High contractor trust in Professional 18V AMPShare ecosystem and brushless durability',
          'Localized Chennai assembly reducing lead times on core 4-inch grinders',
        ]),
        JSON.stringify([
          'Value-tier Asian brands undercut entry corded grinders and marble cutters by 20%–28%',
          'Online B2B marketplace discounting creates margin friction with traditional stockists',
        ]),
        'Strongest multi-tier hardware dealer network; expanding Express Service Vans in Central & East India.',
        'Defending corded core via localized cost optimization while scaling 18V brushless cordless kits and high-margin consumables.',
        'illustrative_demo',
        'illustrative_demo',
        'Illustrative Competitor Baseline (Connect Dealer Panel for live pricing)',
        now,
      ],
      [
        'comp-dewalt',
        'DeWalt / Stanley B&D',
        'Stanley Black & Decker Inc.',
        'Bengaluru & Pune',
        'Chakan (Pune) assembly and distribution center',
        'Dual-Tier (Premium + Mid-Trade)',
        1375,
        18.0,
        85,
        114,
        3450,
        130,
        JSON.stringify(['Cordless Drills & Drivers', 'Impact Wrenches & Sanders', 'Rotary Hammers', 'Storage']),
        JSON.stringify([
          'Dual-brand ladder (DeWalt pro cordless + Stanley mid-trade & hand tools)',
          'Strong pull in 20V MAX brushless combos and ToughSystem modular site storage',
          'High commercial velocity on B2B marketplaces and EPC key accounts',
        ]),
        JSON.stringify([
          'Lower authorized service center density in Tier 3 East/Central markets vs Bosch',
          'Longer replacement turnaround on high-capacity FlexVolt battery packs',
        ]),
        'Expanding cross-category bundles combining cordless power tools, Stanley hand tools, and modular organizers.',
        'Capturing metro MEP and interiors fit-out contractors through combo kits and aggressive B2B e-commerce visibility.',
        'illustrative_demo',
        'illustrative_demo',
        'Illustrative Competitor Baseline',
        now,
      ],
      [
        'comp-makita',
        'Makita India',
        'Makita Corporation (Japan)',
        'Bengaluru, India',
        'Import-led with localized kitting & regional technical training hubs',
        'Premium Industrial',
        1110,
        14.5,
        30,
        119,
        2650,
        105,
        JSON.stringify(['Cordless Drills & Drivers', 'Impact Wrenches & Sanders', 'Angle Grinders']),
        JSON.stringify([
          'Benchmark motor longevity perception in automotive, woodworking, and continuous-duty MRO',
          'Broadest 18V LXT and 40V XGT brushless battery platform globally',
          'Disciplined street pricing with lower grey-market erosion than peers',
        ]),
        JSON.stringify([
          'Import tariff and FX exposure limits price flexibility on mass-market corded SKUs',
          'Smaller footprint in Tier 2/3 general hardware counters',
        ]),
        'Focused on authorized industrial MRO distributors and OEM factory assembly accounts in South & West India.',
        'Targeting EV and automotive manufacturing maintenance contracts with 40V XGT demos and dust-extraction compliance.',
        'illustrative_demo',
        'illustrative_demo',
        'Illustrative Competitor Baseline',
        now,
      ],
      [
        'comp-dongcheng',
        'Dongcheng India',
        'Jiangsu Dongcheng Power Tools',
        'Mumbai / NCR Master Distributors',
        'Import-led distribution via master regional stockists',
        'Value Industrial',
        995,
        13.0,
        110,
        79,
        4100,
        88,
        JSON.stringify(['Marble & Tile Cutters', 'Angle Grinders', 'Rotary Hammers']),
        JSON.stringify([
          'Aggressive dealer margins (+400–600 bps) driving strong hardware counter push',
          'Widely available low-cost armatures and carbon brushes lowering repair cost',
          'Fastest volume momentum in Tier 2/3 marble cutters and 26mm rotary hammers',
        ]),
        JSON.stringify([
          'Limited pre-qualification in institutional EPC tenders requiring global safety certifications',
          'Cordless battery cycle life trails Tier-1 incumbents under heavy industrial duty',
        ]),
        'High-velocity general trade and semi-wholesale distribution backed by quarterly slab rebates.',
        'Introducing value-priced 20V brushless cordless drills ~30% below European/US peers to capture upgrading trade buyers.',
        'illustrative_demo',
        'illustrative_demo',
        'Illustrative Competitor Baseline',
        now,
      ],
      [
        'comp-hikoki',
        'HiKOKI India',
        'Koki Holdings Co., Ltd.',
        'Bengaluru, India',
        'Imported core machines with localized accessory sourcing',
        'Upper Mid-Tier Industrial',
        725,
        9.5,
        -20,
        106,
        2150,
        92,
        JSON.stringify(['Demolition Breakers', 'Rotary Hammers', 'Angle Grinders']),
        JSON.stringify([
          'Strong civil engineering reputation in heavy demolition breakers and SDS-Max hammers',
          'MultiVolt 36V/18V platform well suited for heavy steel fabrication',
          'Loyal base among legacy Hitachi industrial rental fleets',
        ]),
        JSON.stringify([
          'Lower retail counter awareness in smaller Tier 2/3 hardware shops post-rebrand',
          'Lower promotional cadence across B2B digital marketplaces',
        ]),
        'Anchored in civil contractor stockists and heavy tool rental fleet accounts.',
        'Defending heavy demolition and civil infrastructure niches with low-vibration upgrades and diamond blade bundles.',
        'illustrative_demo',
        'illustrative_demo',
        'Illustrative Competitor Baseline',
        now,
      ],
    ];
    for (const c of comps) insertComp.run(...(c as (string | number | null)[]));

    // Competitor Product Portfolios (explicitly illustrative_demo)
    const insertSku = this.db.prepare(`
      INSERT OR IGNORE INTO competitor_products (
        id, competitor_id, sku_code, model_name, category, power_source, power_spec,
        tier, mrp_inr, dealer_net_inr, street_price_inr, warranty_months,
        channel_focus, launch_year, provenance_type, source_label, retrieved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const skus = [
      ['sku-01', 'comp-bosch', 'BSH-GWS800', 'GWS 800 Professional 100mm Grinder', 'Angle Grinders', 'Corded', '800W · 11,000 RPM · 100mm', 'Mid-Trade', 4950, 3180, 3690, 12, 'General Trade & B2B E-Comm', 2023, 'illustrative_demo', 'Illustrative SKU Fixture', now],
      ['sku-02', 'comp-dewalt', 'DWC-DWE8100', 'DW810 100mm Small Angle Grinder', 'Angle Grinders', 'Corded', '710W · 12,000 RPM · 100mm', 'Mid-Trade', 4490, 2890, 3350, 24, 'Hardware Dealers & Online', 2022, 'illustrative_demo', 'Illustrative SKU Fixture', now],
      ['sku-03', 'comp-dongcheng', 'DCH-DSM03', 'DSM03-100A Angle Grinder', 'Angle Grinders', 'Corded', '710W · 13,000 RPM · 100mm', 'Economy', 3250, 1920, 2390, 6, 'Mass General Trade', 2024, 'illustrative_demo', 'Illustrative SKU Fixture', now],
      ['sku-04', 'comp-bosch', 'BSH-GBH226', 'GBH 2-26 DRE SDS-Plus Rotary Hammer', 'Rotary Hammers', 'Corded', '800W · 2.7J Impact · 26mm', 'Pro Industrial', 12900, 8650, 9750, 12, 'Industrial MRO & Contractors', 2021, 'illustrative_demo', 'Illustrative SKU Fixture', now],
      ['sku-05', 'comp-dongcheng', 'DCH-DZC05', 'DZC05-26B Rotary Hammer 26mm', 'Rotary Hammers', 'Corded', '720W · 2.4J Impact · 26mm', 'Economy', 7400, 4580, 5450, 6, 'Tier 2/3 Trade Dealers', 2024, 'illustrative_demo', 'Illustrative SKU Fixture', now],
      ['sku-06', 'comp-dewalt', 'DWC-DCD796', 'DCD796D2 20V XR Brushless Hammer Drill', 'Cordless Drills & Drivers', '18V-20V Cordless', '20V · 70Nm · 2x 2.0Ah Li-Ion', 'Pro Industrial', 21500, 14100, 16450, 24, 'Pro Retail & B2B E-Comm', 2025, 'illustrative_demo', 'Illustrative SKU Fixture', now],
      ['sku-07', 'comp-makita', 'MKT-DHP485', 'DHP485SYE 18V LXT Brushless Driver Drill', 'Cordless Drills & Drivers', '18V-20V Cordless', '18V · 50Nm · 2x 1.5Ah Li-Ion', 'Pro Industrial', 22800, 15200, 17600, 12, 'Industrial Distributors', 2024, 'illustrative_demo', 'Illustrative SKU Fixture', now],
      ['sku-08', 'comp-bosch', 'BSH-GSR185', 'GSR 185-LI Brushless Cordless Drill', 'Cordless Drills & Drivers', '18V-20V Cordless', '18V · 50Nm · 2x 2.0Ah Li-Ion', 'Pro Industrial', 19400, 12950, 14900, 12, 'General Trade & Pro Dealers', 2025, 'illustrative_demo', 'Illustrative SKU Fixture', now],
      ['sku-09', 'comp-hikoki', 'HKK-H65SB3', 'H65SB3 18kg Hex Demolition Hammer', 'Demolition Breakers', 'Corded', '1340W · 45J Impact · UVP', 'Pro Industrial', 46500, 31900, 36800, 12, 'Civil EPC & Rental Fleets', 2024, 'illustrative_demo', 'Illustrative SKU Fixture', now],
      ['sku-10', 'comp-makita', 'MKT-DTW300', 'DTW300RTJ 18V Brushless Impact Wrench', 'Impact Wrenches & Sanders', '18V-20V Cordless', '18V · 330Nm · 1/2" Sq Drive', 'Pro Industrial', 27400, 18400, 21200, 12, 'Automotive OEM & MRO', 2025, 'illustrative_demo', 'Illustrative SKU Fixture', now],
    ];
    for (const s of skus) insertSku.run(...(s as (string | number | null)[]));

    // Illustrative Customer Sentiment Baseline (clearly tagged observed vs inferred)
    const insertSent = this.db.prepare(`
      INSERT OR IGNORE INTO sentiment_observations (
        id, external_dedupe_key, source_id, raw_record_id, observation_type, category,
        region, segment, theme, sentiment_polarity, excerpt, source_name, source_url,
        published_at, retrieved_at, provenance_type
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const demoSentiments = [
      [
        'sent-demo-1',
        'demo-sent-1',
        null,
        null,
        'observed_feedback',
        'Cordless Drills & Drivers',
        'South India',
        'Interiors & MEP Contractors',
        'Battery Ecosystem & Replacement Cost',
        'Mixed',
        'Illustrative field note: Commercial fit-out supervisors report high satisfaction with brushless torque and compact ergonomics, but flag 18V replacement battery cost after 18 months of daily site cycling.',
        'Illustrative Field Survey Fixture',
        null,
        '2026-11-18T10:00:00.000Z',
        now,
        'illustrative_demo',
      ],
      [
        'sent-demo-2',
        'demo-sent-2',
        null,
        null,
        'observed_feedback',
        'Rotary Hammers',
        'Central India',
        'Civil & EPC Contractors',
        'Service Turnaround & Spares',
        'Negative',
        'Illustrative field note: Tier 2 civil contractors cite multi-day downtime when rotary hammer armatures or SDS chucks are out of stock at regional service points.',
        'Illustrative Field Survey Fixture',
        null,
        '2026-11-04T10:00:00.000Z',
        now,
        'illustrative_demo',
      ],
      [
        'sent-demo-3',
        'demo-sent-3',
        null,
        null,
        'inferred_conclusion',
        'All Power Tools',
        'West & South India',
        'Industrial MRO',
        'Vendor Consolidation Opportunity',
        'Positive',
        'Inferred synthesis: Industrial MRO accounts purchasing power tools, abrasives, and ISI/EN-certified PPE from fragmented vendors show strong receptivity to bundled annual rate contracts.',
        'MMI Sentiment Synthesis Baseline',
        null,
        '2026-11-25T10:00:00.000Z',
        now,
        'illustrative_demo',
      ],
    ];
    for (const s of demoSentiments) insertSent.run(...(s as (string | number | null)[]));

    // Seed Adjacent Opportunities (for Emerging Opportunity Reports & Strategic Scoring)
    const insertOpp = this.db.prepare(`
      INSERT OR IGNORE INTO adjacent_opportunities (
        id, name, category, stage, addressable_market_cr, cagr_pct,
        expected_ebitda_pct, horizon, owner, scores_json, business_case_json,
        provenance_type, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const opps = [
      [
        'opp-accessories',
        'Power Tool Accessories & Abrasives',
        'Accessories',
        'Board Review',
        3450,
        14.2,
        24.5,
        '0-12 Months',
        'R. Deshmukh',
        JSON.stringify({ marketSize: 9.2, growthRate: 8.4, marginPotential: 8.8, channelSynergy: 9.6, competitiveWhitespace: 7.4, supplyReadiness: 8.9 }),
        JSON.stringify({
          executiveThesis: 'High-velocity consumables (diamond blades, SDS-Plus bits, bonded abrasives) generate recurring lifetime revenue across existing hardware dealer counters.',
          targetSegments: 'Civil contractors, fabrication shops, tile installers, and industrial MRO buyers.',
          capexOpexCr: 18.5,
          year1RevCr: 42,
          year2RevCr: 98,
          year3RevCr: 175,
          targetEbitdaPct: 24.5,
          paybackMonths: 16,
          keyRisks: ['Unorganized discounting in thin cutting wheels', 'Working capital across 250+ fast-moving SKUs'],
          gtmMilestones: ['Q1: Finalize top 60 diamond blade & drill bit OEM assortment', 'Q2: Deploy counter merchandisers in 800 anchor dealers'],
        }),
        'illustrative_demo',
        now,
      ],
      [
        'opp-ppe',
        'Industrial PPE & Site Safety Gear',
        'PPE',
        'Business Case',
        4180,
        16.5,
        22.0,
        '12-24 Months',
        'A. Kulkarni',
        JSON.stringify({ marketSize: 9.5, growthRate: 9.1, marginPotential: 8.1, channelSynergy: 8.0, competitiveWhitespace: 8.6, supplyReadiness: 7.5 }),
        JSON.stringify({
          executiveThesis: 'EPC and factory compliance audits accelerate demand for BIS/EN-certified head, eye, and hand protection bundled with industrial power tool accounts.',
          targetSegments: 'Infrastructure EPCs, automotive plants, and heavy engineering MRO.',
          capexOpexCr: 24.0,
          year1RevCr: 34,
          year2RevCr: 86,
          year3RevCr: 162,
          targetEbitdaPct: 22.0,
          paybackMonths: 21,
          keyRisks: ['4–6 month BIS/EN certification timelines', 'Institutional tender specification cycles'],
          gtmMilestones: ['Q1: Complete BIS certification roadmap', 'Q2: Pilot bundled safety kits with 25 MRO accounts'],
        }),
        'illustrative_demo',
        now,
      ],
      [
        'opp-storage',
        'Modular Tool Storage & Site Organizers',
        'Storage',
        'Discovery',
        1290,
        18.4,
        26.8,
        '0-12 Months',
        'N. Mehta',
        JSON.stringify({ marketSize: 6.8, growthRate: 9.4, marginPotential: 9.1, channelSynergy: 8.7, competitiveWhitespace: 9.0, supplyReadiness: 7.8 }),
        JSON.stringify({
          executiveThesis: 'Cordless tool adoption drives demand for IP65 interlocking rolling toolboxes and serialized jobsite organizers with strong gross margin upside.',
          targetSegments: 'Urban MEP crews, interior contractors, and EV service workshops.',
          capexOpexCr: 14.2,
          year1RevCr: 22,
          year2RevCr: 58,
          year3RevCr: 112,
          targetEbitdaPct: 26.8,
          paybackMonths: 18,
          keyRisks: ['Volumetric freight cost requires regional polymer molding', 'Upfront mold tooling capex'],
          gtmMilestones: ['Q1: Industrial design for 3-tier interlocking stack', 'Q3: Bundle with 18V cordless combo kits'],
        }),
        'illustrative_demo',
        now,
      ],
      [
        'opp-hand-tools',
        'Professional Hand Tools & Torque Systems',
        'Hand Tools',
        'Feasibility',
        5200,
        10.8,
        21.5,
        '12-24 Months',
        'S. Iyer',
        JSON.stringify({ marketSize: 9.6, growthRate: 7.2, marginPotential: 7.8, channelSynergy: 9.2, competitiveWhitespace: 6.5, supplyReadiness: 8.2 }),
        JSON.stringify({
          executiveThesis: 'Mid-premium insulated VDE hand tools and precision torque kits bridge the gap between mass domestic forgings and high-priced European imports.',
          targetSegments: 'Automotive service bays, electrical contractors, and factory maintenance.',
          capexOpexCr: 31.0,
          year1RevCr: 38,
          year2RevCr: 92,
          year3RevCr: 168,
          targetEbitdaPct: 21.5,
          paybackMonths: 24,
          keyRisks: ['Entrenched incumbent loyalty in economy hand tools', 'Broad SKU tail working capital'],
          gtmMilestones: ['Q1: Audit domestic & Taiwan forging suppliers', 'Q2: Validate 90-SKU pro technician kit pricing'],
        }),
        'illustrative_demo',
        now,
      ],
    ];
    for (const o of opps) insertOpp.run(...(o as (string | number | null)[]));
  }
}
