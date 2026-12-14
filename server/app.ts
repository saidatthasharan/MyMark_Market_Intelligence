import crypto from 'crypto';
import express from 'express';
import type { RequestHandler } from 'express';
import { MmiDatabase } from './db/database.ts';
import { AgentOrchestrator } from './agents/orchestrator.ts';
import { FetchLike, isSourceStale } from './connectors/connectorRunner.ts';
import {
  AuthenticatedRequest,
  createSessionMiddleware,
  generateSessionToken,
  hashToken,
  requireAdminAuth,
  sanitizeExternalText,
  validateOutboundUrl,
  verifyWebhookSignature,
} from './security/guards.ts';
import { validateNewsSignal, validateSentimentObservation } from './agents/validator.ts';

export interface CreateMmiAppOptions {
  dbPath?: string;
  fetchImpl?: FetchLike;
  enableScheduler?: boolean;
}

function createRateLimiter(maxRequests: number, windowMs: number): RequestHandler {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const current = buckets.get(key);
    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
    } else if (current.count >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil((current.resetAt - now) / 1000)));
      res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
      return;
    } else {
      current.count += 1;
    }
    if (buckets.size > 5000) {
      for (const [bucketKey, value] of buckets) {
        if (value.resetAt <= now) buckets.delete(bucketKey);
      }
    }
    next();
  };
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function createMmiApp(options?: CreateMmiAppOptions) {
  const mmiDb = new MmiDatabase(options?.dbPath);
  const orchestrator = new AgentOrchestrator(mmiDb, options?.fetchImpl);

  const app = express();
  app.disable('x-powered-by');
  const authRateLimit = createRateLimiter(8, 15 * 60 * 1000);
  const aiRateLimit = createRateLimiter(12, 60 * 1000);
  const refreshRateLimit = createRateLimiter(4, 60 * 1000);
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf-8');
      },
    })
  );

  app.use(createSessionMiddleware((tokenHash) => mmiDb.lookupSession(tokenHash)));

  // Optional periodic freshness scheduler (runs every 30 min in server mode)
  let schedulerTimer: NodeJS.Timeout | null = null;
  if (options?.enableScheduler) {
    schedulerTimer = setInterval(() => {
      if (orchestrator.hasStaleSources()) {
        orchestrator.triggerRefresh('scheduled').catch(() => {
          // Errors are logged inside ingestion_errors / agent_runs
        });
      }
    }, 30 * 60 * 1000);
    schedulerTimer.unref();
  }

  function buildBootstrapPayload(req: AuthenticatedRequest) {
    const sources = orchestrator.connectorRunner.listSources().map((s) => ({
      ...s,
      is_stale: isSourceStale(s),
    }));

    const connectedCount = sources.filter((s) => s.connection_status === 'connected').length;
    const errorCount = sources.filter((s) => s.connection_status === 'error').length;
    const notConnectedCount = sources.filter((s) => s.connection_status === 'not_connected').length;

    const marketRecords = (
      mmiDb.db.prepare('SELECT * FROM market_records ORDER BY period ASC').all() as Record<string, unknown>[]
    ).map((r) => ({
      ...r,
      metadata: safeJsonParse(r.metadata_json, {}),
    }));

    const publicMarketReferences = mmiDb.db
      .prepare('SELECT * FROM public_market_references ORDER BY CASE metric_key WHEN 'market_size' THEN 0 ELSE 1 END')
      .all();

    const forecasts = (
      mmiDb.db.prepare('SELECT * FROM market_forecasts ORDER BY updated_at DESC').all() as Record<string, unknown>[]
    ).map((f) => ({
      ...f,
      assumptions: safeJsonParse<string[]>(f.assumptions_json, []),
      source_references: safeJsonParse<string[]>(f.source_references_json, []),
    }));

    const competitors = (
      mmiDb.db.prepare('SELECT * FROM competitor_profiles ORDER BY market_share_pct DESC').all() as Record<string, unknown>[]
    ).map((c) => ({
      ...c,
      core_categories: safeJsonParse<string[]>(c.core_categories_json, []),
      strengths: safeJsonParse<string[]>(c.strengths_json, []),
      watchouts: safeJsonParse<string[]>(c.watchouts_json, []),
    }));

    const competitorProducts = mmiDb.db
      .prepare('SELECT * FROM competitor_products ORDER BY category ASC, street_price_inr DESC')
      .all();

    const newsSignals = (
      mmiDb.db.prepare('SELECT * FROM news_signals ORDER BY published_at DESC LIMIT 60').all() as Record<string, unknown>[]
    ).map((n) => ({
      ...n,
      competitor_tags: safeJsonParse<string[]>(n.competitor_tags_json, []),
      is_alert: Boolean(n.is_alert),
    }));

    const sentiments = mmiDb.db
      .prepare('SELECT * FROM sentiment_observations ORDER BY published_at DESC LIMIT 60')
      .all();

    const findings = (
      mmiDb.db.prepare('SELECT * FROM intelligence_findings ORDER BY created_at DESC LIMIT 20').all() as Record<string, unknown>[]
    ).map((f) => ({
      ...f,
      correlated_modules: safeJsonParse<string[]>(f.correlated_modules_json, []),
      evidence_refs: safeJsonParse<unknown[]>(f.evidence_refs_json, []),
    }));

    const reports = (
      mmiDb.db.prepare('SELECT * FROM generated_reports ORDER BY generated_at DESC LIMIT 25').all() as Record<string, unknown>[]
    ).map((r) => ({
      ...r,
      source_references: safeJsonParse<unknown[]>(r.source_references_json, []),
      sections: safeJsonParse<unknown[]>(r.sections_json, []),
    }));

    const opportunities = (
      mmiDb.db.prepare('SELECT * FROM adjacent_opportunities ORDER BY addressable_market_cr DESC').all() as Record<string, unknown>[]
    ).map((o) => ({
      id: o.id,
      name: o.name,
      category: o.category,
      stage: o.stage,
      addressableMarketCr: o.addressable_market_cr,
      cagrPct: o.cagr_pct,
      expectedEbitdaPct: o.expected_ebitda_pct,
      horizon: o.horizon,
      owner: o.owner,
      scores: safeJsonParse(o.scores_json, {}),
      businessCase: safeJsonParse(o.business_case_json, {}),
      provenanceType: o.provenance_type,
      updatedAt: o.updated_at,
    }));

    const weightsRow = mmiDb.db.prepare('SELECT weights_json FROM scoring_config WHERE id = 1').get() as
      | { weights_json: string }
      | undefined;

    const agentRuns = mmiDb.db
      .prepare('SELECT * FROM agent_runs ORDER BY started_at DESC LIMIT 12')
      .all() as Record<string, unknown>[];

    const stepStmt = mmiDb.db.prepare('SELECT * FROM agent_step_logs WHERE run_id = ? ORDER BY started_at ASC');
    const runsWithSteps = agentRuns.map((run) => ({
      ...run,
      steps: stepStmt.all(String(run.id)),
    }));

    const ingestionErrors = mmiDb.db
      .prepare('SELECT * FROM ingestion_errors ORDER BY occurred_at DESC LIMIT 25')
      .all();

    const rawRecordCount = (
      mmiDb.db.prepare('SELECT COUNT(*) as c FROM raw_source_records').get() as { c: number }
    ).c;

    const users = mmiDb.db.prepare('SELECT * FROM workspace_users ORDER BY name ASC').all();

    const lastRefresh = sources
      .map((s) => s.last_successful_refresh_at)
      .filter((d): d is string => Boolean(d))
      .sort()
      .reverse()[0] || null;

    const warnings: string[] = [];
    if (notConnectedCount > 0) {
      warnings.push(
        `${notConnectedCount} enterprise source(s) are Not Connected (brand market sizing & SKU street prices remain illustrative).`
      );
    }
    if (errorCount > 0) {
      warnings.push(`${errorCount} data connector(s) reported an error on their last refresh attempt.`);
    }

    const authStatus = mmiDb.getAuthStatus();

    return {
      statusSummary: {
        lastUpdatedAt: lastRefresh,
        activeRunId: orchestrator.getActiveRunId(),
        connectedSources: connectedCount,
        totalSources: sources.length,
        notConnectedSources: notConnectedCount,
        errorSources: errorCount,
        coveragePct: Math.round((connectedCount / Math.max(1, sources.length)) * 100),
        rawRecordsStored: rawRecordCount,
        warnings,
      },
      auth: {
        ...authStatus,
        authenticated: Boolean(req.mmiSession),
        session: req.mmiSession ?? null,
      },
      sources,
      marketRecords,
      publicMarketReferences,
      forecasts,
      competitors,
      competitorProducts,
      newsSignals,
      sentiments,
      findings,
      reports,
      opportunities,
      scoringWeights: safeJsonParse(weightsRow?.weights_json, {
        marketSize: 20,
        growthRate: 20,
        marginPotential: 20,
        channelSynergy: 15,
        competitiveWhitespace: 15,
        supplyReadiness: 10,
      }),
      agentRuns: runsWithSteps,
      ingestionErrors,
      users: req.mmiSession ? users : [],
    };
  }

  // --- Health ---
  app.get('/api/health', (_req, res) => {
    const migrations = mmiDb.db.prepare('SELECT version, applied_at FROM schema_migrations').all();
    res.json({
      status: 'ok',
      service: 'mymark-market-intelligence',
      database: 'sqlite',
      migrationsApplied: migrations.length,
      activeRunId: orchestrator.getActiveRunId(),
    });
  });

  // --- Workspace Bootstrap (returns latest immediately; triggers background refresh if stale) ---
  app.get('/api/workspace/bootstrap', (req: AuthenticatedRequest, res) => {
    const shouldAutoRefresh = req.query.autoRefresh !== '0';
    let backgroundRefreshTriggered = false;

    if (shouldAutoRefresh && orchestrator.hasStaleSources() && !orchestrator.getActiveRunId()) {
      backgroundRefreshTriggered = true;
      // Non-blocking background refresh
      orchestrator.triggerRefresh('app_load_stale').catch(() => {
        // Recorded in ingestion_errors
      });
    }

    const payload = buildBootstrapPayload(req);
    res.json({
      ...payload,
      backgroundRefreshTriggered,
    });
  });

  // --- Orchestrator Status & Manual Refresh ---
  app.get('/api/orchestrator/status', (req: AuthenticatedRequest, res) => {
    const payload = buildBootstrapPayload(req);
    res.json({
      statusSummary: payload.statusSummary,
      agentRuns: payload.agentRuns,
      sources: payload.sources,
      ingestionErrors: payload.ingestionErrors,
    });
  });

  app.post('/api/orchestrator/refresh', requireAdminAuth, refreshRateLimit, async (req, res) => {
    const force = req.body?.force !== false;
    const sync = req.query.sync === '1' || req.body?.sync === true;

    if (orchestrator.getActiveRunId()) {
      res.status(202).json({
        runId: orchestrator.getActiveRunId(),
        status: 'running',
        deduplicated: true,
        message: 'A refresh job is already running. Duplicate job prevented.',
      });
      return;
    }

    if (sync) {
      const result = await orchestrator.triggerRefresh('manual_refresh', { force });
      res.json(result);
      return;
    }

    // Non-blocking launch so UI never freezes
    orchestrator.triggerRefresh('manual_refresh', { force }).catch(() => {
      // Handled internally
    });

    res.status(202).json({
      runId: orchestrator.getActiveRunId(),
      status: 'running',
      deduplicated: false,
      message: 'Background intelligence refresh started.',
    });
  });

  // --- Authentication Routes (First-Run Claim + Server-Verified Bearer Sessions) ---
  app.get('/api/auth/status', (req: AuthenticatedRequest, res) => {
    res.json({
      ...mmiDb.getAuthStatus(),
      authenticated: Boolean(req.mmiSession),
      session: req.mmiSession ?? null,
    });
  });

  app.post('/api/auth/claim', authRateLimit, (req, res) => {
    const password = String(req.body?.password || '');
    const actorName = sanitizeExternalText(String(req.body?.actorName || 'Workspace Administrator'), 80);
    const claimRes = mmiDb.claimFirstRunAdmin(password);
    if (!claimRes.ok) {
      res.status(400).json({ error: claimRes.error });
      return;
    }
    const token = generateSessionToken();
    mmiDb.createSession(token, actorName, 'Administrator');
    res.status(201).json({
      token,
      session: { actorName, role: 'Administrator' },
      message: 'Administrator access configured and signed in.',
    });
  });

  app.post('/api/auth/login', authRateLimit, (req, res) => {
    const password = String(req.body?.password || '');
    const actorName = sanitizeExternalText(String(req.body?.actorName || 'Workspace Administrator'), 80);
    if (!mmiDb.verifyAdminPasscode(password)) {
      res.status(401).json({ error: 'Invalid administrator password.' });
      return;
    }
    const token = generateSessionToken();
    mmiDb.createSession(token, actorName, 'Administrator');
    res.json({
      token,
      session: { actorName, role: 'Administrator' },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      mmiDb.deleteSession(hashToken(authHeader.slice('Bearer '.length).trim()));
    }
    res.json({ ok: true });
  });

  // --- Data Sources & Connectors ---
  app.get('/api/sources', (_req, res) => {
    res.json({
      sources: orchestrator.connectorRunner.listSources().map((s) => ({
        ...s,
        is_stale: isSourceStale(s),
      })),
      ingestionErrors: mmiDb.db
        .prepare('SELECT * FROM ingestion_errors ORDER BY occurred_at DESC LIMIT 25')
        .all(),
    });
  });

  app.post('/api/sources/:id/sync', requireAdminAuth, refreshRateLimit, async (req, res) => {
    const result = await orchestrator.connectorRunner.runConnector(req.params.id);
    if (result.status === 'error') {
      res.status(502).json(result);
      return;
    }
    res.json(result);
  });

  app.patch('/api/sources/:id', requireAdminAuth, (req: AuthenticatedRequest, res) => {
    const source = orchestrator.connectorRunner.getSourceById(String(req.params.id));
    if (!source) {
      res.status(404).json({ error: 'Source not found.' });
      return;
    }
    const enabled = req.body?.enabled !== undefined ? (req.body.enabled ? 1 : 0) : source.enabled;
    const refreshInterval =
      req.body?.refresh_interval_minutes !== undefined
        ? Math.max(5, Math.min(10080, Number(req.body.refresh_interval_minutes) || 180))
        : source.refresh_interval_minutes;

    const nextStatus =
      source.connector_kind === 'enterprise_api'
        ? 'not_connected'
        : enabled
        ? 'connected'
        : 'disabled';

    mmiDb.db
      .prepare('UPDATE data_sources SET enabled = ?, refresh_interval_minutes = ?, connection_status = ? WHERE id = ?')
      .run(enabled, refreshInterval, nextStatus, source.id);

    res.json(orchestrator.connectorRunner.getSourceById(source.id));
  });

  app.post('/api/sources', requireAdminAuth, (req: AuthenticatedRequest, res) => {
    const name = sanitizeExternalText(String(req.body?.name || ''), 140);
    const sourceType = String(req.body?.source_type || 'enterprise_syndicated');
    const connectorKind = String(req.body?.connector_kind || 'enterprise_api');
    const endpointUrl = req.body?.endpoint_url ? String(req.body.endpoint_url).trim() : null;
    const requiredEnvVar = req.body?.required_env_var
      ? sanitizeExternalText(String(req.body.required_env_var), 60)
      : null;
    const licensingNotes = sanitizeExternalText(
      String(req.body?.licensing_notes || 'Pending license and compliance review.'),
      240
    );

    if (!name) {
      res.status(400).json({ error: 'Source name is required.' });
      return;
    }

    if (endpointUrl) {
      const check = validateOutboundUrl(endpointUrl, { enforceAllowlist: connectorKind !== 'enterprise_api' });
      if (!check.valid) {
        res.status(400).json({ error: check.reason });
        return;
      }
    }

    const id = `src-${crypto.randomUUID().slice(0, 8)}`;
    const isEnterpriseUnconfigured =
      connectorKind === 'enterprise_api' && !(requiredEnvVar && process.env[requiredEnvVar]?.trim() && endpointUrl);
    const status = isEnterpriseUnconfigured || !endpointUrl ? 'not_connected' : 'connected';

    mmiDb.db
      .prepare(
        `INSERT INTO data_sources (
          id, name, source_type, connector_kind, endpoint_url, auth_method,
          required_env_var, refresh_interval_minutes, connection_status,
          data_availability_note, reliability_tier, licensing_notes, enabled, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        name,
        sourceType,
        connectorKind,
        endpointUrl,
        requiredEnvVar ? `Env Secret (${requiredEnvVar})` : 'None / Public',
        requiredEnvVar,
        Math.max(15, Number(req.body?.refresh_interval_minutes) || 240),
        status,
        status === 'not_connected'
          ? 'Not Connected — requires endpoint and environment variable credentials.'
          : 'Configured connector ready for scheduled or manual ingestion.',
        status === 'not_connected' ? 'Unconfigured' : 'Partner Feed',
        licensingNotes,
        status === 'connected' ? 1 : 0,
        new Date().toISOString()
      );

    res.status(201).json(orchestrator.connectorRunner.getSourceById(id));
  });

  // --- Inbound Verified Webhook Connector ---
  app.post('/api/webhooks/ingest/:sourceId', (req: AuthenticatedRequest, res) => {
    const sourceId = String(req.params.sourceId);
    const source = orchestrator.connectorRunner.getSourceById(sourceId);
    if (!source || source.connector_kind !== 'webhook') {
      res.status(404).json({ error: 'Webhook source not found.' });
      return;
    }

    const secret = process.env.MMI_WEBHOOK_SECRET?.trim();
    const rawBody = (req as express.Request & { rawBody?: string }).rawBody || JSON.stringify(req.body || {});
    const sigHeader = req.header('x-mmi-webhook-signature');

    if (secret) {
      if (!verifyWebhookSignature(rawBody, sigHeader, secret)) {
        res.status(401).json({ error: 'Invalid webhook HMAC signature.' });
        return;
      }
    } else if (!req.mmiSession || req.mmiSession.role !== 'Administrator') {
      res.status(401).json({
        error:
          'Webhook authentication required: set MMI_WEBHOOK_SECRET for HMAC verification or sign in as Administrator for test delivery.',
      });
      return;
    }

    const headline = String(req.body?.headline || '');
    const summary = String(req.body?.summary || '');
    const externalId = String(req.body?.eventId || `wh-${crypto.randomUUID().slice(0, 10)}`);

    const validated = validateNewsSignal({
      externalDedupeKey: `${sourceId}:${externalId}`,
      sourceId,
      headline,
      summary: summary || headline,
      signalCategory: String(req.body?.signalCategory || 'Industry News'),
      priorityLevel: (req.body?.priorityLevel as 'High' | 'Medium' | 'Low') || 'Medium',
      region: String(req.body?.region || 'India'),
      competitorTags: Array.isArray(req.body?.competitorTags) ? req.body.competitorTags : [],
      sourceName: String(req.body?.sourceName || source.name),
      sourceUrl: req.body?.sourceUrl ? String(req.body.sourceUrl) : null,
      publishedAt: req.body?.publishedAt ? String(req.body.publishedAt) : new Date().toISOString(),
      provenanceType: 'webhook_ingested',
      isAlert: Boolean(req.body?.priorityLevel === 'High' || req.body?.isAlert),
    });

    if (!validated.valid) {
      orchestrator.connectorRunner.recordIngestionError(sourceId, null, 'webhook_validation', validated.reason);
      res.status(400).json({ error: validated.reason });
      return;
    }

    const rawItems = orchestrator.connectorRunner.persistRawItems(sourceId, [
      {
        externalId,
        sourceUrl: validated.data.sourceUrl,
        publishedAt: validated.data.publishedAt,
        rawPayload: req.body as Record<string, unknown>,
        sanitizedSummary: validated.data.headline,
      },
    ]);

    const rawRecordId = rawItems[0]?.id ?? null;
    const d = validated.data;
    const now = new Date().toISOString();

    const change = mmiDb.db
      .prepare(
        `INSERT OR IGNORE INTO news_signals (
          id, external_dedupe_key, source_id, raw_record_id, headline, summary,
          signal_category, priority_level, region, competitor_tags_json,
          source_name, source_url, published_at, retrieved_at, provenance_type, is_alert
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `sig-${crypto.randomUUID().slice(0, 10)}`,
        d.externalDedupeKey,
        sourceId,
        rawRecordId,
        d.headline,
        d.summary,
        d.signalCategory,
        d.priorityLevel,
        d.region,
        JSON.stringify(d.competitorTags),
        d.sourceName,
        d.sourceUrl,
        d.publishedAt,
        now,
        d.provenanceType,
        d.isAlert ? 1 : 0
      );

    mmiDb.db
      .prepare('UPDATE data_sources SET last_successful_refresh_at = ?, last_attempt_at = ?, last_error = NULL WHERE id = ?')
      .run(now, now, sourceId);

    res.status(201).json({
      ingested: Number(change.changes) > 0,
      duplicate: Number(change.changes) === 0,
      rawRecordId,
      signal: d,
    });
  });

  // --- AI Intelligence Engine Q&A ---
  app.post('/api/ai/ask', requireAdminAuth, aiRateLimit, async (req, res) => {
    try {
      const question = String(req.body?.question || req.body?.query || '');
      const result = await orchestrator.askIntelligenceEngine(question);
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'AI Intelligence Engine error.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : message.includes('required') ? 400 : 500;
      res.status(status).json({ error: message });
    }
  });

  // --- Reporting Agent ---
  app.post('/api/reports/generate', requireAdminAuth, aiRateLimit, async (req: AuthenticatedRequest, res) => {
    try {
      const reportType = req.body?.reportType || 'executive_summary';
      const allowed = new Set([
        'market_briefing',
        'competitor_comparison',
        'emerging_opportunities',
        'news_signal_summary',
        'customer_sentiment',
        'executive_summary',
      ]);
      if (!allowed.has(reportType)) {
        res.status(400).json({ error: 'Unsupported reportType.' });
        return;
      }
      const report = await orchestrator.generateReport({
        reportType,
        reportingPeriod: sanitizeExternalText(String(req.body?.reportingPeriod || 'Rolling 90 Days'), 60),
        audience: sanitizeExternalText(String(req.body?.audience || 'Power Tools Strategy Team'), 80),
        customTitle: req.body?.customTitle ? String(req.body.customTitle) : undefined,
        actorName: req.mmiSession?.actorName,
      });
      res.status(201).json(report);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Report generation failed.' });
    }
  });

  // --- Sentiment Manual Observation Entry (Validated + PII Blocked) ---
  app.post('/api/sentiment/observations', requireAdminAuth, (req, res) => {
    const validated = validateSentimentObservation({
      externalDedupeKey: `manual-${crypto.randomUUID().slice(0, 12)}`,
      observationType: 'observed_feedback',
      category: String(req.body?.category || 'Power Tools'),
      region: String(req.body?.region || 'India'),
      segment: String(req.body?.segment || 'Trade Contractors'),
      theme: String(req.body?.theme || 'Field Observation'),
      sentimentPolarity: req.body?.sentimentPolarity || 'Neutral',
      excerpt: String(req.body?.excerpt || ''),
      sourceName: sanitizeExternalText(String(req.body?.sourceName || 'Manual Field Entry (Illustrative)'), 100),
      sourceUrl: null,
      publishedAt: new Date().toISOString(),
      provenanceType: 'illustrative_demo',
    });

    if (!validated.valid) {
      res.status(400).json({ error: validated.reason });
      return;
    }

    const d = validated.data;
    const id = `sent-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    mmiDb.db
      .prepare(
        `INSERT INTO sentiment_observations (
          id, external_dedupe_key, source_id, raw_record_id, observation_type, category,
          region, segment, theme, sentiment_polarity, excerpt, source_name, source_url,
          published_at, retrieved_at, provenance_type
        ) VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
      )
      .run(
        id,
        d.externalDedupeKey,
        d.observationType,
        d.category,
        d.region,
        d.segment,
        d.theme,
        d.sentimentPolarity,
        d.excerpt,
        d.sourceName,
        d.publishedAt,
        now,
        d.provenanceType
      );

    res.status(201).json({ id, ...d, retrieved_at: now });
  });

  // --- Opportunities & Scoring Weights (Persisted in SQLite) ---
  app.put('/api/scoring-weights', requireAdminAuth, (req, res) => {
    const w = req.body?.weights;
    if (!w || typeof w !== 'object') {
      res.status(400).json({ error: 'Invalid weights payload.' });
      return;
    }
    const clean = {
      marketSize: Math.max(0, Math.min(100, Number(w.marketSize) || 0)),
      growthRate: Math.max(0, Math.min(100, Number(w.growthRate) || 0)),
      marginPotential: Math.max(0, Math.min(100, Number(w.marginPotential) || 0)),
      channelSynergy: Math.max(0, Math.min(100, Number(w.channelSynergy) || 0)),
      competitiveWhitespace: Math.max(0, Math.min(100, Number(w.competitiveWhitespace) || 0)),
      supplyReadiness: Math.max(0, Math.min(100, Number(w.supplyReadiness) || 0)),
    };
    mmiDb.db
      .prepare('UPDATE scoring_config SET weights_json = ?, updated_at = ? WHERE id = 1')
      .run(JSON.stringify(clean), new Date().toISOString());
    res.json({ weights: clean });
  });

  app.post('/api/opportunities', requireAdminAuth, (req, res) => {
    const opp = req.body;
    const name = sanitizeExternalText(String(opp?.name || ''), 140);
    const category = sanitizeExternalText(String(opp?.category || 'Custom Adjacency'), 60);
    if (!name) {
      res.status(400).json({ error: 'Opportunity name is required.' });
      return;
    }
    const id = `opp-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    mmiDb.db
      .prepare(
        `INSERT INTO adjacent_opportunities (
          id, name, category, stage, addressable_market_cr, cagr_pct,
          expected_ebitda_pct, horizon, owner, scores_json, business_case_json,
          provenance_type, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'illustrative_demo', ?)`
      )
      .run(
        id,
        name,
        category,
        sanitizeExternalText(String(opp.stage || 'Discovery'), 40),
        Number(opp.addressableMarketCr) || 1000,
        Number(opp.cagrPct) || 12,
        Number(opp.expectedEbitdaPct) || 22,
        sanitizeExternalText(String(opp.horizon || '12-24 Months'), 40),
        sanitizeExternalText(String(opp.owner || 'Strategy Team'), 60),
        JSON.stringify(opp.scores || { marketSize: 7, growthRate: 7, marginPotential: 7, channelSynergy: 7, competitiveWhitespace: 7, supplyReadiness: 7 }),
        JSON.stringify(opp.businessCase || { executiveThesis: '', targetSegments: '', capexOpexCr: 15, year1RevCr: 20, year2RevCr: 50, year3RevCr: 95, targetEbitdaPct: 22, paybackMonths: 20, keyRisks: [], gtmMilestones: [] }),
        now
      );
    res.status(201).json({ id, name, category });
  });

  app.put('/api/opportunities/:id', requireAdminAuth, (req, res) => {
    const id = String(req.params.id);
    const opp = req.body;
    const change = mmiDb.db
      .prepare(
        `UPDATE adjacent_opportunities
         SET stage = ?, scores_json = ?, business_case_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        sanitizeExternalText(String(opp.stage || 'Discovery'), 40),
        JSON.stringify(opp.scores || {}),
        JSON.stringify(opp.businessCase || {}),
        new Date().toISOString(),
        id
      );
    if (Number(change.changes) === 0) {
      res.status(404).json({ error: 'Opportunity not found.' });
      return;
    }
    res.json({ ok: true, id });
  });

  app.delete('/api/opportunities/:id', requireAdminAuth, (req, res) => {
    mmiDb.db.prepare('DELETE FROM adjacent_opportunities WHERE id = ?').run(String(req.params.id));
    res.json({ ok: true });
  });

  // --- Admin User Directory ---
  app.post('/api/admin/users', requireAdminAuth, (req, res) => {
    const name = sanitizeExternalText(String(req.body?.name || ''), 80);
    const email = sanitizeExternalText(String(req.body?.email || ''), 120).toLowerCase();
    const role = String(req.body?.role || 'Strategy Analyst');
    const bu = sanitizeExternalText(String(req.body?.business_unit || 'Market Intelligence'), 80);
    if (!name || !email.includes('@')) {
      res.status(400).json({ error: 'Valid name and email are required.' });
      return;
    }
    const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
    try {
      mmiDb.db
        .prepare(
          `INSERT INTO workspace_users (id, name, email, role, business_unit, status, last_active)
           VALUES (?, ?, ?, ?, ?, 'Invited', 'Pending sign-in')`
        )
        .run(id, name, email, role, bu);
      res.status(201).json({ id, name, email, role, business_unit: bu, status: 'Invited' });
    } catch {
      res.status(409).json({ error: 'A user with this email already exists.' });
    }
  });

  app.patch('/api/admin/users/:id', requireAdminAuth, (req, res) => {
    const role = String(req.body?.role || '');
    const allowed = new Set(['Executive', 'Strategy Analyst', 'Category Manager', 'Commercial Lead', 'Administrator']);
    if (!allowed.has(role)) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }
    mmiDb.db.prepare('UPDATE workspace_users SET role = ? WHERE id = ?').run(role, String(req.params.id));
    res.json({ ok: true });
  });

  return {
    app,
    mmiDb,
    orchestrator,
    close: () => {
      if (schedulerTimer) clearInterval(schedulerTimer);
      mmiDb.close();
    },
  };
}
