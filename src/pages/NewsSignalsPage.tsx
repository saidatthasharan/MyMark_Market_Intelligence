import React, { useMemo, useState } from 'react';
import { ExternalLink, Radio, Search, Send } from 'lucide-react';
import { AuthState, NewsSignalItem } from '../types/mmi';
import {
  EmptyStateBox,
  KpiMetricCard,
  PageHeader,
  SectionPanel,
  StatusText,
} from '../components/ui/EnterprisePrimitives';
import { mmiApi } from '../services/mmiApi';

interface NewsSignalsPageProps {
  signals: NewsSignalItem[];
  auth: AuthState;
  onRefreshNeeded: () => Promise<void>;
  onManualOrchestratorRefresh: () => void;
}

export function NewsSignalsPage({
  signals,
  auth,
  onRefreshNeeded,
  onManualOrchestratorRefresh,
}: NewsSignalsPageProps) {
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [showWebhookTest, setShowWebhookTest] = useState(false);

  const [whHeadline, setWhHeadline] = useState('');
  const [whSummary, setWhSummary] = useState('');
  const [whCategory, setWhCategory] = useState('Regulatory & Policy');
  const [whPriority, setWhPriority] = useState<'High' | 'Medium' | 'Low'>('High');
  const [whCompetitor, setWhCompetitor] = useState('Bosch Power Tools');
  const [whStatus, setWhStatus] = useState<string | null>(null);
  const [whError, setWhError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const highAlerts = useMemo(
    () => signals.filter((s) => s.priority_level === 'High' || s.is_alert),
    [signals]
  );

  const filteredSignals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return signals.filter((s) => {
      if (categoryFilter !== 'All' && s.signal_category !== categoryFilter) return false;
      if (priorityFilter !== 'All' && s.priority_level !== priorityFilter) return false;
      if (
        q &&
        !s.headline.toLowerCase().includes(q) &&
        !s.summary.toLowerCase().includes(q) &&
        !s.source_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [signals, categoryFilter, priorityFilter, searchQuery]);

  const categories = [
    'All',
    'Product Launch',
    'Regulatory & Policy',
    'Technology & Supply Chain',
    'M&A & Partnerships',
    'Pricing & Channel',
    'Industry News',
  ];

  const handleWebhookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whHeadline.trim()) return;
    setSubmitting(true);
    setWhError(null);
    setWhStatus(null);
    try {
      const res = await mmiApi.sendTestWebhook({
        eventId: `manual-wh-${Date.now()}`,
        headline: whHeadline.trim(),
        summary: whSummary.trim() || whHeadline.trim(),
        signalCategory: whCategory,
        priorityLevel: whPriority,
        region: 'India',
        competitorTags: whCompetitor ? [whCompetitor] : [],
      });
      setWhStatus(
        res.ingested
          ? 'Webhook event validated, stored in raw_source_records, and published to news_signals.'
          : 'Duplicate event ID detected and skipped cleanly.'
      );
      setWhHeadline('');
      setWhSummary('');
      await onRefreshNeeded();
    } catch (err: unknown) {
      setWhError(err instanceof Error ? err.message : 'Webhook ingestion failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="News & Signal Monitoring"
        subtitle="Live industrial and power-tool RSS feeds, regulatory & supply-chain developments, competitor launches, and verified inbound webhook signals."
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowWebhookTest((v) => !v)}
              disabled={!auth.authenticated}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {auth.authenticated ? 'Test Webhook Ingest' : 'Admin Sign-In Required'}
            </button>
            <button
              type="button"
              onClick={onManualOrchestratorRefresh}
              disabled={!auth.authenticated}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Radio className="w-3.5 h-3.5" />
              {auth.authenticated ? 'Pull Live RSS Signals' : 'Admin Sign-In Required'}
            </button>
          </>
        }
      />

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetricCard
          label="Monitored Signals Stored"
          value={String(signals.length)}
          footnote="Deduplicated in SQLite"
        />
        <KpiMetricCard
          label="Prioritised High Alerts"
          value={String(highAlerts.length)}
          delta={highAlerts.length > 0 ? 'Actionable Review' : 'None Active'}
          deltaTone={highAlerts.length > 0 ? 'warning' : 'neutral'}
        />
        <KpiMetricCard
          label="Public RSS Records"
          value={String(signals.filter((s) => s.provenance_type === 'verified_public').length)}
          delta="Public news aggregator"
          deltaTone="positive"
        />
        <KpiMetricCard
          label="Webhook-Ingested Events"
          value={String(signals.filter((s) => s.provenance_type === 'webhook_ingested').length)}
          footnote="/api/webhooks/ingest"
        />
      </div>

      {/* Inbound Webhook Test Panel */}
      {showWebhookTest && (
        <SectionPanel
          title="Inbound Webhook Ingestion Test (POST /api/webhooks/ingest/erp_webhook_ingest)"
          description={
            auth.authenticated
              ? 'Signed in as Administrator — payload will pass validation gate and persist to raw_source_records + news_signals'
              : 'Requires Administrator sign-in under Governance & Admin (or HMAC signature header when MMI_WEBHOOK_SECRET is configured)'
          }
        >
          {whError && (
            <div className="mb-3 p-3 rounded border border-red-200 bg-red-50 text-xs text-red-800">
              {whError}
            </div>
          )}
          {whStatus && (
            <div className="mb-3 p-3 rounded border border-emerald-200 bg-emerald-50 text-xs text-emerald-800">
              {whStatus}
            </div>
          )}
          <form onSubmit={handleWebhookSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Signal Category</label>
              <select
                value={whCategory}
                onChange={(e) => setWhCategory(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                {categories.filter((c) => c !== 'All').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Priority</label>
              <select
                value={whPriority}
                onChange={(e) => setWhPriority(e.target.value as 'High' | 'Medium' | 'Low')}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Competitor Tag</label>
              <select
                value={whCompetitor}
                onChange={(e) => setWhCompetitor(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                <option value="Bosch Power Tools">Bosch Power Tools</option>
                <option value="DeWalt / Stanley B&D">DeWalt / Stanley B&D</option>
                <option value="Makita India">Makita India</option>
                <option value="Dongcheng India">Dongcheng India</option>
                <option value="HiKOKI India">HiKOKI India</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">Event Headline</label>
              <input
                type="text"
                required
                value={whHeadline}
                onChange={(e) => setWhHeadline(e.target.value)}
                placeholder="e.g., BIS updates mandatory safety compliance timeline for corded angle grinders"
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">Event Detail</label>
              <textarea
                rows={2}
                value={whSummary}
                onChange={(e) => setWhSummary(e.target.value)}
                placeholder="Structured event detail from ERP / policy feed..."
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
              />
            </div>
            <div className="md:col-span-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowWebhookTest(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md cursor-pointer"
              >
                {submitting ? 'Ingesting...' : 'Send Webhook Event'}
              </button>
            </div>
          </form>
        </SectionPanel>
      )}

      {/* Prioritised Alerts Strip */}
      {highAlerts.length > 0 && (
        <SectionPanel
          title="Prioritised Intelligence Alerts"
          description="High-impact product launches, policy shifts, and Bosch/peer strategic moves surfaced by the News & Signals Agent"
          noPadding
        >
          <div className="divide-y divide-slate-100">
            {highAlerts.slice(0, 4).map((alert) => (
              <div key={alert.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50/25">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                    <StatusText label="High Priority Alert" tone="negative" />
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-slate-800">{alert.signal_category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{alert.source_name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums-mono">{alert.published_at.slice(0, 10)}</span>
                  </div>
                  <div className="text-sm font-medium text-slate-900">{alert.headline}</div>
                </div>
                {alert.source_url && (
                  <a
                    href={alert.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline shrink-0"
                  >
                    Open Source <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </SectionPanel>
      )}

      {/* Full Signal Feed with Filters */}
      <SectionPanel
        title="Monitored Industry News & Signals Ledger"
        description="External feed content is sanitized on ingestion and never treated as agent instructions"
        headerRight={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search headlines..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md w-44"
              />
            </div>
            <select
              aria-label="Filter signal category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-md px-2.5 py-1.5 bg-white"
            >
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Filter signal priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-md px-2.5 py-1.5 bg-white"
            >
              <option value="All">All Priorities</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
        }
        noPadding
      >
        {filteredSignals.length === 0 ? (
          <EmptyStateBox
            title="No news signals match these filters"
            description="Trigger a live RSS refresh or broaden your category and priority filters."
            actionLabel="Pull Live RSS Signals"
            onAction={auth.authenticated ? onManualOrchestratorRefresh : undefined}
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredSignals.map((sig) => (
              <article key={sig.id} className="px-5 py-4 space-y-1.5 hover:bg-slate-50/70 transition-colors">
                <div className="flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="flex items-center gap-2 text-slate-500 flex-wrap">
                    <span className="font-semibold text-slate-800">{sig.signal_category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{sig.source_name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{sig.region}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums-mono">Published {sig.published_at.slice(0, 10)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums-mono text-slate-400">
                      Retrieved {sig.retrieved_at.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusText
                      label={`${sig.priority_level} Priority`}
                      tone={sig.priority_level === 'High' ? 'negative' : sig.priority_level === 'Medium' ? 'warning' : 'neutral'}
                    />
                    <StatusText
                      label={
                        sig.provenance_type === 'verified_public'
                          ? 'Verified RSS'
                          : sig.provenance_type === 'webhook_ingested'
                          ? 'Webhook'
                          : 'Demo'
                      }
                      tone={sig.provenance_type === 'illustrative_demo' ? 'warning' : 'positive'}
                    />
                  </div>
                </div>
                <h3 className="text-sm font-medium text-slate-900">{sig.headline}</h3>
                {sig.summary && sig.summary !== sig.headline && (
                  <p className="text-xs text-slate-600 leading-relaxed max-w-4xl">{sig.summary}</p>
                )}
                <div className="flex items-center justify-between gap-3 pt-1 text-[11px] text-slate-500 flex-wrap">
                  <span>
                    {sig.competitor_tags.length > 0
                      ? `Tagged Peers: ${sig.competitor_tags.join(', ')}`
                      : 'Industry-wide signal'}
                  </span>
                  {sig.source_url && (
                    <a
                      href={sig.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                    >
                      View Original Article <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </SectionPanel>
    </div>
  );
}
