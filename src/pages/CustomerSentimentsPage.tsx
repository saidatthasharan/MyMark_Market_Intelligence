import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ExternalLink, Plus, ShieldCheck } from 'lucide-react';
import { SentimentObservationItem } from '../types/mmi';
import {
  KpiMetricCard,
  PageHeader,
  SectionPanel,
  SegmentedTabs,
  StatusText,
} from '../components/ui/EnterprisePrimitives';
import { mmiApi } from '../services/mmiApi';

interface CustomerSentimentsPageProps {
  sentiments: SentimentObservationItem[];
  onRefreshNeeded: () => Promise<void>;
}

export function CustomerSentimentsPage({
  sentiments,
  onRefreshNeeded,
}: CustomerSentimentsPageProps) {
  const [viewMode, setViewMode] = useState<'all' | 'observed_feedback' | 'inferred_conclusion'>('all');
  const [polarityFilter, setPolarityFilter] = useState('All');
  const [provenanceFilter, setProvenanceFilter] = useState('All');
  const [showAddForm, setShowAddForm] = useState(false);

  const [category, setCategory] = useState('Cordless Drills & Drivers');
  const [region, setRegion] = useState('West India');
  const [segment, setSegment] = useState('Industrial MRO');
  const [theme, setTheme] = useState('Service & Spare Parts');
  const [polarity, setPolarity] = useState<'Positive' | 'Neutral' | 'Negative' | 'Mixed'>('Negative');
  const [excerpt, setExcerpt] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const observedCount = sentiments.filter((s) => s.observation_type === 'observed_feedback').length;
  const inferredCount = sentiments.filter((s) => s.observation_type === 'inferred_conclusion').length;
  const verifiedPublicCount = sentiments.filter((s) => s.provenance_type === 'verified_public').length;

  const filtered = useMemo(() => {
    return sentiments.filter((s) => {
      if (viewMode !== 'all' && s.observation_type !== viewMode) return false;
      if (polarityFilter !== 'All' && s.sentiment_polarity !== polarityFilter) return false;
      if (provenanceFilter !== 'All' && s.provenance_type !== provenanceFilter) return false;
      return true;
    });
  }, [sentiments, viewMode, polarityFilter, provenanceFilter]);

  const themeSummary = useMemo(() => {
    const counts = new Map<string, { theme: string; count: number; negative: number; positive: number }>();
    for (const s of sentiments.filter((x) => x.observation_type === 'observed_feedback')) {
      const curr = counts.get(s.theme) || { theme: s.theme, count: 0, negative: 0, positive: 0 };
      curr.count += 1;
      if (s.sentiment_polarity === 'Negative') curr.negative += 1;
      if (s.sentiment_polarity === 'Positive') curr.positive += 1;
      counts.set(s.theme, curr);
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count).slice(0, 6);
  }, [sentiments]);

  const handleSubmitObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await mmiApi.addSentimentNote({
        category,
        region,
        segment,
        theme,
        sentimentPolarity: polarity,
        excerpt,
        sourceName: 'Manual Field Note (Illustrative Demo)',
      });
      setExcerpt('');
      setShowAddForm(false);
      await onRefreshNeeded();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to save observation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer & Market Sentiments"
        subtitle="Directional public technical-discussion signals and authorised field observations. Community posts are not a representative customer sample; observed feedback is kept separate from inferred conclusions."
        actions={
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Field Observation
          </button>
        }
      />

      {/* Privacy & Compliance Disclosure */}
      <div className="flex items-start gap-2.5 px-4 py-2.5 bg-slate-100 border border-slate-200 rounded-md text-xs text-slate-700">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
        <span>
          <strong>Source Licensing &amp; Privacy Guardrail:</strong> Public discussion records are directional signals, not a representative measure of customer sentiment. Author handles are omitted; manual field observations should be collected with appropriate consent. The backend rejects entries containing email addresses or phone numbers.
        </span>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetricCard
          label="Observed Feedback Records"
          value={String(observedCount)}
          footnote="Direct Quotes & Excerpts"
        />
        <KpiMetricCard
          label="Inferred Conclusions"
          value={String(inferredCount)}
          footnote="Explicitly Separated"
        />
        <KpiMetricCard
          label="Public Discussion Signals"
          value={String(verifiedPublicCount)}
          delta="Technical community · directional"
          deltaTone="positive"
        />
        <KpiMetricCard
          label="Active Feedback Themes"
          value={String(themeSummary.length)}
          footnote="Battery · Durability · Spares"
        />
      </div>

      {showAddForm && (
        <SectionPanel
          title="Log Observed Field Feedback (Illustrative Demo)"
          description="Validates against PII rules before persisting in SQLite as observed_feedback"
        >
          {formError && (
            <div className="mb-3 p-3 rounded border border-red-200 bg-red-50 text-xs text-red-800">
              {formError}
            </div>
          )}
          <form onSubmit={handleSubmitObservation} className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                <option value="Cordless Drills & Drivers">Cordless Drills &amp; Drivers</option>
                <option value="Angle Grinders">Angle Grinders</option>
                <option value="Rotary Hammers">Rotary Hammers</option>
                <option value="Demolition Breakers">Demolition Breakers</option>
                <option value="All Power Tools">All Power Tools</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Region</label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                <option value="West India">West India</option>
                <option value="South India">South India</option>
                <option value="North India">North India</option>
                <option value="East India">East India</option>
                <option value="Central India">Central India</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Theme</label>
              <input
                type="text"
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Polarity</label>
              <select
                value={polarity}
                onChange={(e) => setPolarity(e.target.value as 'Positive' | 'Neutral' | 'Negative' | 'Mixed')}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                <option value="Positive">Positive</option>
                <option value="Neutral">Neutral</option>
                <option value="Negative">Negative</option>
                <option value="Mixed">Mixed</option>
              </select>
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Observed Feedback Excerpt (Do not include personal names, emails, or phone numbers)
              </label>
              <textarea
                required
                rows={2}
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                placeholder="Summarize observed customer feedback on tool durability, battery ecosystem, or spares..."
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
              />
            </div>
            <div className="md:col-span-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
              >
                {submitting ? 'Validating...' : 'Save Observation'}
              </button>
            </div>
          </form>
        </SectionPanel>
      )}

      {/* Theme Frequency Chart */}
      <SectionPanel
        title="Recurring Feedback Themes (Observed Public & Field Records)"
        description="Count of observed feedback items grouped by primary topic"
      >
        {themeSummary.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No observed feedback themes yet. Trigger a refresh to collect public tooling discussions.
          </div>
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={themeSummary} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="theme" width={200} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px' }} />
                <Bar dataKey="count" name="Observed Mentions" fill="#1d4ed8" radius={[0, 4, 4, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionPanel>

      {/* Sentiment Ledger strictly distinguishing Observed vs Inferred */}
      <SectionPanel
        title="Sentiment Observations & Inferred Conclusions"
        description="Filter to inspect direct observed feedback separately from inferred analytical conclusions"
        headerRight={
          <div className="flex items-center gap-2 flex-wrap">
            <SegmentedTabs
              ariaLabel="Observation type filter"
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'all', label: 'All' },
                { value: 'observed_feedback', label: `Observed (${observedCount})` },
                { value: 'inferred_conclusion', label: `Inferred (${inferredCount})` },
              ]}
            />
            <select
              aria-label="Filter polarity"
              value={polarityFilter}
              onChange={(e) => setPolarityFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-md px-2.5 py-1.5 bg-white"
            >
              <option value="All">All Polarities</option>
              <option value="Positive">Positive</option>
              <option value="Mixed">Mixed</option>
              <option value="Neutral">Neutral</option>
              <option value="Negative">Negative</option>
            </select>
            <select
              aria-label="Filter provenance"
              value={provenanceFilter}
              onChange={(e) => setProvenanceFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-md px-2.5 py-1.5 bg-white"
            >
              <option value="All">All Provenance</option>
              <option value="verified_public">Verified Public API</option>
              <option value="illustrative_demo">Illustrative Demo</option>
            </select>
          </div>
        }
        noPadding
      >
        <div className="divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No sentiment records match the current filters.
            </div>
          ) : (
            filtered.map((item) => (
              <div key={item.id} className="px-5 py-4 space-y-1.5">
                <div className="flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="flex items-center gap-2 text-slate-500 flex-wrap">
                    <StatusText
                      label={item.observation_type === 'observed_feedback' ? 'Observed Feedback' : 'Inferred Conclusion'}
                      tone={item.observation_type === 'observed_feedback' ? 'info' : 'warning'}
                    />
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-900">{item.theme}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.region}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusText
                      label={item.sentiment_polarity}
                      tone={
                        item.sentiment_polarity === 'Positive'
                          ? 'positive'
                          : item.sentiment_polarity === 'Negative'
                          ? 'negative'
                          : 'neutral'
                      }
                    />
                    <StatusText
                      label={item.provenance_type === 'verified_public' ? 'Verified Public' : 'Illustrative Demo'}
                      tone={item.provenance_type === 'verified_public' ? 'positive' : 'warning'}
                    />
                  </div>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{item.excerpt}</p>
                <div className="flex items-center justify-between gap-3 text-[11px] text-slate-500 flex-wrap">
                  <span>
                    Source: {item.source_name} · Published {item.published_at.slice(0, 10)} · Retrieved{' '}
                    <span className="tabular-nums-mono">{item.retrieved_at.slice(0, 16).replace('T', ' ')}</span>
                  </span>
                  {item.source_url && (
                    <a
                      href={item.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                    >
                      Source Thread <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </SectionPanel>
    </div>
  );
}
