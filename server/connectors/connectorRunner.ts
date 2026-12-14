import crypto from 'crypto';
import { MmiDatabase } from '../db/database.ts';
import {
  sanitizeDisplayUrl,
  sanitizeExternalText,
  sha256,
  validateOutboundUrl,
} from '../security/guards.ts';

export interface DataSourceRow {
  id: string;
  name: string;
  source_type: string;
  connector_kind: string;
  endpoint_url: string | null;
  auth_method: string;
  required_env_var: string | null;
  refresh_interval_minutes: number;
  connection_status: string;
  last_successful_refresh_at: string | null;
  last_attempt_at: string | null;
  last_error: string | null;
  data_availability_note: string;
  reliability_tier: string;
  licensing_notes: string;
  enabled: number;
}

export interface RawIngestedItem {
  id: string;
  sourceId: string;
  externalId: string;
  sourceUrl: string | null;
  publishedAt: string | null;
  retrievedAt: string;
  rawPayload: Record<string, unknown>;
  sanitizedSummary: string;
  isNew: boolean;
}

export interface ConnectorRunResult {
  sourceId: string;
  sourceName: string;
  status: 'success' | 'not_connected' | 'skipped' | 'error';
  fetchedCount: number;
  insertedCount: number;
  items: RawIngestedItem[];
  errorMessage?: string;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function parseRssItems(xmlText: string): {
  title: string;
  link: string;
  pubDate: string;
  description: string;
  sourceName: string;
  guid: string;
}[] {
  const items: {
    title: string;
    link: string;
    pubDate: string;
    description: string;
    sourceName: string;
    guid: string;
  }[] = [];

  const itemMatches = xmlText.match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const block of itemMatches.slice(0, 20)) {
    const extract = (tag: string) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      return m ? decodeXmlEntities(m[1]) : '';
    };
    const title = sanitizeExternalText(extract('title'), 260);
    const link = sanitizeDisplayUrl(extract('link')) || '';
    const pubDateRaw = extract('pubDate');
    const description = sanitizeExternalText(extract('description'), 420);
    const sourceName = sanitizeExternalText(extract('source'), 100) || 'Public News RSS';
    const guid = extract('guid') || link || title;

    if (!title) continue;
    let isoDate = new Date().toISOString();
    if (pubDateRaw) {
      const parsed = Date.parse(pubDateRaw);
      if (!Number.isNaN(parsed)) {
        isoDate = new Date(parsed).toISOString();
      }
    }

    items.push({ title, link, pubDate: isoDate, description, sourceName, guid });
  }
  return items;
}

export function isSourceStale(source: DataSourceRow, nowMs = Date.now()): boolean {
  if (!source.enabled) return false;
  if (source.connector_kind === 'webhook' || source.connector_kind === 'enterprise_api') {
    return false;
  }
  if (source.connection_status === 'not_connected' || source.connection_status === 'disabled') {
    return false;
  }
  if (!source.last_successful_refresh_at) return true;
  const lastMs = Date.parse(source.last_successful_refresh_at);
  if (Number.isNaN(lastMs)) return true;
  const intervalMs = Math.max(5, source.refresh_interval_minutes) * 60 * 1000;
  return nowMs - lastMs >= intervalMs;
}

export class ConnectorRunner {
  private db: MmiDatabase;
  private fetchImpl: FetchLike;

  constructor(db: MmiDatabase, fetchImpl?: FetchLike) {
    this.db = db;
    this.fetchImpl = fetchImpl || ((url, init) => fetch(url, init));
  }

  public getSourceById(sourceId: string): DataSourceRow | null {
    const row = this.db.db
      .prepare('SELECT * FROM data_sources WHERE id = ?')
      .get(sourceId) as DataSourceRow | undefined;
    return row ?? null;
  }

  public listSources(): DataSourceRow[] {
    return this.db.db
      .prepare('SELECT * FROM data_sources ORDER BY enabled DESC, name ASC')
      .all() as unknown as DataSourceRow[];
  }

  public persistRawItems(
    sourceId: string,
    candidates: {
      externalId: string;
      sourceUrl: string | null;
      publishedAt: string | null;
      rawPayload: Record<string, unknown>;
      sanitizedSummary: string;
    }[]
  ): RawIngestedItem[] {
    const now = new Date().toISOString();
    const insertStmt = this.db.db.prepare(`
      INSERT OR IGNORE INTO raw_source_records (
        id, source_id, external_id, source_url, published_at,
        retrieved_at, content_hash, raw_payload_json, sanitized_summary
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const lookupStmt = this.db.db.prepare(
      'SELECT id FROM raw_source_records WHERE source_id = ? AND external_id = ?'
    );

    const results: RawIngestedItem[] = [];
    for (const item of candidates) {
      const payloadStr = JSON.stringify(item.rawPayload);
      const contentHash = sha256(payloadStr);
      const safeUrl = sanitizeDisplayUrl(item.sourceUrl);
      const cleanSummary = sanitizeExternalText(item.sanitizedSummary, 800);
      const generatedId = `raw-${crypto.randomUUID().slice(0, 12)}`;

      const change = insertStmt.run(
        generatedId,
        sourceId,
        item.externalId,
        safeUrl,
        item.publishedAt,
        now,
        contentHash,
        payloadStr,
        cleanSummary
      );

      const isNew = Number(change.changes) > 0;
      const existing = isNew
        ? { id: generatedId }
        : (lookupStmt.get(sourceId, item.externalId) as { id: string } | undefined);

      if (existing) {
        results.push({
          id: existing.id,
          sourceId,
          externalId: item.externalId,
          sourceUrl: safeUrl,
          publishedAt: item.publishedAt,
          retrievedAt: now,
          rawPayload: item.rawPayload,
          sanitizedSummary: cleanSummary,
          isNew,
        });
      }
    }
    return results;
  }

  public recordIngestionError(sourceId: string | null, runId: string | null, stage: string, message: string) {
    this.db.db
      .prepare(
        'INSERT INTO ingestion_errors (id, source_id, run_id, stage, error_message, occurred_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(`err-${crypto.randomUUID().slice(0, 10)}`, sourceId, runId, stage, message.slice(0, 500), new Date().toISOString());
  }

  public async runConnector(
    sourceId: string,
    runId: string | null = null
  ): Promise<ConnectorRunResult> {
    const source = this.getSourceById(sourceId);
    if (!source) {
      return {
        sourceId,
        sourceName: sourceId,
        status: 'error',
        fetchedCount: 0,
        insertedCount: 0,
        items: [],
        errorMessage: `Source "${sourceId}" not found in registry.`,
      };
    }

    const now = new Date().toISOString();
    this.db.db
      .prepare('UPDATE data_sources SET last_attempt_at = ? WHERE id = ?')
      .run(now, source.id);

    // Explicitly unconfigured enterprise integrations never fabricate data
    if (source.connector_kind === 'enterprise_api') {
      const envKey = source.required_env_var;
      const configured = Boolean(envKey && process.env[envKey]?.trim() && source.endpoint_url);
      if (!configured) {
        this.db.db
          .prepare('UPDATE data_sources SET connection_status = ? WHERE id = ?')
          .run('not_connected', source.id);
        return {
          sourceId: source.id,
          sourceName: source.name,
          status: 'not_connected',
          fetchedCount: 0,
          insertedCount: 0,
          items: [],
        };
      }
    }

    if (!source.enabled) {
      return {
        sourceId: source.id,
        sourceName: source.name,
        status: 'skipped',
        fetchedCount: 0,
        insertedCount: 0,
        items: [],
      };
    }

    if (source.connector_kind === 'webhook') {
      return {
        sourceId: source.id,
        sourceName: source.name,
        status: 'skipped',
        fetchedCount: 0,
        insertedCount: 0,
        items: [],
      };
    }

    if (!source.endpoint_url) {
      return {
        sourceId: source.id,
        sourceName: source.name,
        status: 'not_connected',
        fetchedCount: 0,
        insertedCount: 0,
        items: [],
      };
    }

    const urlCheck = validateOutboundUrl(source.endpoint_url, { enforceAllowlist: true });
    if (!urlCheck.valid) {
      const errMsg = urlCheck.reason || 'Outbound URL blocked by security policy.';
      this.db.db
        .prepare('UPDATE data_sources SET connection_status = ?, last_error = ? WHERE id = ?')
        .run('error', errMsg, source.id);
      this.recordIngestionError(source.id, runId, 'url_validation', errMsg);
      return {
        sourceId: source.id,
        sourceName: source.name,
        status: 'error',
        fetchedCount: 0,
        insertedCount: 0,
        items: [],
        errorMessage: errMsg,
      };
    }

    try {
      let candidates: {
        externalId: string;
        sourceUrl: string | null;
        publishedAt: string | null;
        rawPayload: Record<string, unknown>;
        sanitizedSummary: string;
      }[] = [];

      if (source.id === 'worldbank_india_macro') {
        candidates = await this.fetchWorldBankIndicators(source.endpoint_url);
      } else if (source.connector_kind === 'rss') {
        candidates = await this.fetchRssFeed(source.endpoint_url);
      } else if (source.id === 'public_tooling_discussions') {
        candidates = await this.fetchPublicToolingDiscussions(source.endpoint_url);
      } else {
        candidates = await this.fetchGenericJsonRest(source.endpoint_url);
      }

      const persisted = this.persistRawItems(source.id, candidates);
      const insertedCount = persisted.filter((p) => p.isNew).length;

      this.db.db
        .prepare(
          'UPDATE data_sources SET connection_status = ?, last_successful_refresh_at = ?, last_error = NULL WHERE id = ?'
        )
        .run('connected', new Date().toISOString(), source.id);

      return {
        sourceId: source.id,
        sourceName: source.name,
        status: 'success',
        fetchedCount: candidates.length,
        insertedCount,
        items: persisted,
      };
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Connector fetch failed.';
      this.db.db
        .prepare('UPDATE data_sources SET connection_status = ?, last_error = ? WHERE id = ?')
        .run('error', errMsg.slice(0, 350), source.id);
      this.recordIngestionError(source.id, runId, 'connector_fetch', errMsg);
      return {
        sourceId: source.id,
        sourceName: source.name,
        status: 'error',
        fetchedCount: 0,
        insertedCount: 0,
        items: [],
        errorMessage: errMsg,
      };
    }
  }

  private async fetchWorldBankIndicators(primaryUrl: string) {
    const urls = [
      primaryUrl,
      'https://api.worldbank.org/v2/country/IND/indicator/NV.IND.TOTL.ZS?format=json&per_page=10',
    ];
    const items: {
      externalId: string;
      sourceUrl: string | null;
      publishedAt: string | null;
      rawPayload: Record<string, unknown>;
      sanitizedSummary: string;
    }[] = [];

    for (const url of urls) {
      const check = validateOutboundUrl(url, { enforceAllowlist: true });
      if (!check.valid) continue;
      const res = await this.fetchImpl(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'MyMark-MMI-Connector/1.0' },
        redirect: 'error',
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) {
        throw new Error(`World Bank API HTTP ${res.status}`);
      }
      const json = (await res.json()) as unknown;
      if (!Array.isArray(json) || !Array.isArray(json[1])) continue;
      for (const row of json[1] as Record<string, unknown>[]) {
        if (row.value === null || row.value === undefined) continue;
        const indicator = row.indicator as { id?: string; value?: string } | undefined;
        const indId = String(indicator?.id || 'IND_MACRO');
        const indName = sanitizeExternalText(String(indicator?.value || indId), 140);
        const year = String(row.date || '');
        const numericVal = Number(row.value);
        if (!year || Number.isNaN(numericVal)) continue;

        items.push({
          externalId: `${indId}-${year}`,
          sourceUrl: `https://data.worldbank.org/indicator/${encodeURIComponent(indId)}?locations=IN`,
          publishedAt: `${year}-12-31T00:00:00.000Z`,
          rawPayload: {
            indicatorId: indId,
            indicatorName: indName,
            country: 'India',
            year,
            value: Number(numericVal.toFixed(2)),
          },
          sanitizedSummary: `India ${indName} (${year}): ${numericVal.toFixed(2)}%`,
        });
      }
    }
    return items;
  }

  private async fetchRssFeed(url: string) {
    const res = await this.fetchImpl(url, {
      headers: {
        Accept: 'application/rss+xml, application/xml, text/xml',
        'User-Agent': 'MyMark-MMI-Connector/1.0',
      },
      redirect: 'error',
        signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) {
      throw new Error(`RSS Feed HTTP ${res.status}`);
    }
    const xml = await res.text();
    const parsed = parseRssItems(xml);
    return parsed.map((item) => ({
      externalId: sha256(`${item.guid}|${item.title}`).slice(0, 24),
      sourceUrl: item.link || null,
      publishedAt: item.pubDate,
      rawPayload: {
        title: item.title,
        description: item.description,
        sourceName: item.sourceName,
        link: item.link,
        pubDate: item.pubDate,
      },
      sanitizedSummary: `${item.title} (${item.sourceName})`,
    }));
  }

  private async fetchPublicToolingDiscussions(url: string) {
    const res = await this.fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'MyMark-MMI-Connector/1.0' },
      redirect: 'error',
        signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) {
      throw new Error(`Public Discussions API HTTP ${res.status}`);
    }
    const json = (await res.json()) as { hits?: Record<string, unknown>[] };
    const hits = Array.isArray(json.hits) ? json.hits : [];

    return hits
      .map((hit) => {
        const objectId = String(hit.objectID || '');
        const rawText = String(hit.comment_text || hit.story_text || hit.title || '');
        const cleanText = sanitizeExternalText(rawText, 420);
        const title = sanitizeExternalText(String(hit.story_title || hit.title || 'Tooling discussion'), 180);
        const createdAt = String(hit.created_at || new Date().toISOString());
        const storyId = String(hit.story_id || objectId);
        // Strictly omit author username to avoid collecting personal identifiers
        return {
          externalId: `hn-${objectId}`,
          sourceUrl: `https://news.ycombinator.com/item?id=${encodeURIComponent(storyId)}`,
          publishedAt: createdAt,
          rawPayload: {
            topicTitle: title,
            excerpt: cleanText,
            createdAt,
            points: Number(hit.points || 0),
          },
          sanitizedSummary: `${title}: ${cleanText.slice(0, 220)}`,
        };
      })
      .filter((x) => x.sanitizedSummary.length > 25);
  }

  private async fetchGenericJsonRest(url: string) {
    const res = await this.fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'MyMark-MMI-Connector/1.0' },
      redirect: 'error',
        signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) {
      throw new Error(`REST API HTTP ${res.status}`);
    }
    const json = (await res.json()) as unknown;
    const records = Array.isArray(json)
      ? json.slice(0, 20)
      : typeof json === 'object' && json !== null
      ? [json]
      : [];

    return records.map((rec, idx) => {
      const obj = (typeof rec === 'object' && rec !== null ? rec : { value: rec }) as Record<string, unknown>;
      const rawStr = JSON.stringify(obj);
      return {
        externalId: String(obj.id || sha256(rawStr).slice(0, 20) || `rec-${idx}`),
        sourceUrl: typeof obj.url === 'string' ? sanitizeDisplayUrl(obj.url) : url,
        publishedAt: typeof obj.published_at === 'string' ? obj.published_at : new Date().toISOString(),
        rawPayload: obj,
        sanitizedSummary: sanitizeExternalText(String(obj.title || obj.headline || rawStr.slice(0, 200)), 400),
      };
    });
  }
}
