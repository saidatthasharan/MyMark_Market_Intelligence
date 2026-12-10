import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ExternalLink, Search, X } from 'lucide-react';
import {
  CompetitorProductItem,
  CompetitorProfileItem,
  DataSourceItem,
  NavModuleId,
  NewsSignalItem,
} from '../types/mmi';
import {
  PageHeader,
  SectionPanel,
  StatusText,
} from '../components/ui/EnterprisePrimitives';
import { formatInr, formatInrCr } from '../utils/mmiUtils';

interface CompetitorIntelligencePageProps {
  competitors: CompetitorProfileItem[];
  products: CompetitorProductItem[];
  newsSignals: NewsSignalItem[];
  sources: DataSourceItem[];
  onNavigate: (module: NavModuleId) => void;
}

export function CompetitorIntelligencePage({
  competitors,
  products,
  newsSignals,
  sources,
  onNavigate,
}: CompetitorIntelligencePageProps) {
  const [selectedId, setSelectedId] = useState<string>(competitors[0]?.id ?? '');
  const [skuSearch, setSkuSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [compareIds, setCompareIds] = useState<string[]>(['sku-01', 'sku-02', 'sku-03']);

  const selectedComp = competitors.find((c) => c.id === selectedId) ?? competitors[0];

  const pricingFeedsConnected = sources.some(
    (s) => s.source_type === 'competitor_pricing' && s.connection_status === 'connected'
  );

  const compProducts = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (q && !p.model_name.toLowerCase().includes(q) && !p.sku_code.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [products, categoryFilter, skuSearch]);

  const selectedPeerProducts = useMemo(
    () => compProducts.filter((p) => p.competitor_id === selectedComp?.id),
    [compProducts, selectedComp?.id]
  );

  const correlatedSignals = useMemo(() => {
    if (!selectedComp) return [];
    const peerKey = selectedComp.name.toLowerCase().split(' ')[0];
    return newsSignals.filter(
      (n) =>
        n.competitor_tags.some((t) => t.toLowerCase().includes(peerKey)) ||
        n.headline.toLowerCase().includes(peerKey)
    );
  }, [newsSignals, selectedComp]);

  const comparedSkus = products.filter((p) => compareIds.includes(p.id));
  const categories = ['All', ...Array.from(new Set(products.map((p) => p.category)))];

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  if (!selectedComp) {
    return (
      <div className="space-y-6">
        <PageHeader title="Competitor Intelligence" subtitle="No competitor profiles loaded." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Competitor Intelligence"
        subtitle="Peer portfolios, live correlated launches and technology developments, channel footprint, and SKU comparisons anchored around Bosch Power Tools."
        actions={
          <button
            type="button"
            onClick={() => onNavigate('news-signals')}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            View All Live Signals
          </button>
        }
      />

      {/* Explicit Pricing Feed Status Notice */}
      {!pricingFeedsConnected && (
        <div className="flex items-start gap-2.5 px-4 py-3 bg-amber-50/80 border border-amber-200 rounded-md text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <div className="flex-1">
            <strong>Live Street Pricing Feeds Not Connected:</strong> Authorized Dealer Panel and B2B Marketplace APIs require partner credentials. Market shares and SKU street prices below are explicitly labelled <em>Illustrative Demo</em> fixtures, while competitor news &amp; launch signals are ingested live from verified public RSS.
          </div>
          <button
            type="button"
            onClick={() => onNavigate('data-sources')}
            className="font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Configure Feeds
          </button>
        </div>
      )}

      {/* Competitor Selector Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {competitors.map((comp) => {
          const active = comp.id === selectedComp.id;
          return (
            <button
              key={comp.id}
              type="button"
              onClick={() => setSelectedId(comp.id)}
              className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-900 hover:border-blue-300'
              }`}
            >
              <div className="text-xs font-semibold truncate">{comp.name}</div>
              <div className={`mt-1.5 text-lg font-semibold tabular-nums-mono ${active ? 'text-white' : 'text-slate-900'}`}>
                {comp.market_share_pct !== null ? `${comp.market_share_pct.toFixed(1)}%` : 'N/A'}
              </div>
              <div className={`mt-0.5 text-[11px] ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                {comp.positioning} · Demo Share
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Competitor Profile + Positioning Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <SectionPanel
          className="lg:col-span-7"
          title={selectedComp.name}
          description={`${selectedComp.parent_group} · ${selectedComp.headquarters} · ${selectedComp.source_label}`}
          headerRight={<StatusText label="Illustrative Baseline" tone="warning" />}
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-slate-100">
            <div>
              <div className="text-[11px] text-slate-500">Est. India Rev (Demo)</div>
              <div className="mt-1 text-base font-semibold tabular-nums-mono text-slate-900">
                {selectedComp.est_revenue_cr ? formatInrCr(selectedComp.est_revenue_cr) : 'Unavailable'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Price Index (Demo)</div>
              <div className="mt-1 text-base font-semibold tabular-nums-mono text-slate-900">
                {selectedComp.price_index ? `${selectedComp.price_index} / 100` : 'Unavailable'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Dealers (Demo)</div>
              <div className="mt-1 text-base font-semibold tabular-nums-mono text-slate-900">
                {selectedComp.dealer_footprint?.toLocaleString('en-IN') ?? 'Unavailable'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Service Centers</div>
              <div className="mt-1 text-base font-semibold tabular-nums-mono text-slate-900">
                {selectedComp.service_centers ?? 'Unavailable'}
              </div>
            </div>
          </div>

          <div className="py-4 border-b border-slate-100 space-y-1.5 text-xs">
            <div>
              <span className="font-semibold text-slate-800">India Operations &amp; Footprint:</span>{' '}
              <span className="text-slate-600">{selectedComp.india_footprint}</span>
            </div>
            <div>
              <span className="font-semibold text-slate-800">Channel &amp; Distribution Developments:</span>{' '}
              <span className="text-slate-600">{selectedComp.channel_notes}</span>
            </div>
            <div>
              <span className="font-semibold text-slate-800">Strategic Movement:</span>{' '}
              <span className="text-slate-600">{selectedComp.strategy_summary}</span>
            </div>
          </div>

          <div className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div>
              <h3 className="font-semibold text-slate-900 mb-2">Observed Strengths</h3>
              <ul className="space-y-1.5 text-slate-600 list-disc pl-4">
                {selectedComp.strengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 mb-2">Competitive Vulnerabilities</h3>
              <ul className="space-y-1.5 text-slate-600 list-disc pl-4">
                {selectedComp.watchouts.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          </div>
        </SectionPanel>

        <SectionPanel
          className="lg:col-span-5"
          title="Relative Price Positioning Index (Illustrative)"
          description="100 = Market baseline · Connect Dealer Pricing Panel for verified street indices"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={competitors} margin={{ top: 10, right: 14, left: -12, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#475569' }}
                  interval={0}
                  angle={-15}
                  textAnchor="end"
                  tickFormatter={(v: string) => v.split('(')[0].trim()}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis domain={[50, 130]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <ReferenceLine y={100} stroke="#0f172a" strokeDasharray="4 4" />
                <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px' }} />
                <Bar dataKey="price_index" name="Price Index (Demo)" radius={[4, 4, 0, 0]} barSize={28}>
                  {competitors.map((entry) => (
                    <Cell key={entry.id} fill={entry.id === selectedComp.id ? '#1d4ed8' : '#94a3b8'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
            Live Competitor Signals Matched for {selectedComp.name}:{' '}
            <strong className="text-slate-900 tabular-nums-mono">{correlatedSignals.length}</strong>
          </div>
        </SectionPanel>
      </div>

      {/* Live Correlated Competitor Launches & News Signals */}
      <SectionPanel
        title={`Live Correlated Developments — ${selectedComp.name}`}
        description="Verified public RSS & webhook signals automatically linked by the Competitor Intelligence Agent"
        headerRight={<StatusText label="Live Verified Feed" tone="positive" />}
        noPadding
      >
        {correlatedSignals.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No live RSS articles matched {selectedComp.name} in the latest feed window. Click “Refresh Intelligence” to fetch current public announcements.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {correlatedSignals.slice(0, 5).map((sig) => (
              <div key={sig.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                    <span className="font-medium text-slate-800">{sig.signal_category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{sig.source_name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums-mono">{sig.published_at.slice(0, 10)}</span>
                  </div>
                  <div className="text-sm font-medium text-slate-900">{sig.headline}</div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <StatusText
                    label={`${sig.priority_level} Priority`}
                    tone={sig.priority_level === 'High' ? 'negative' : sig.priority_level === 'Medium' ? 'warning' : 'neutral'}
                  />
                  {sig.source_url && (
                    <a
                      href={sig.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline whitespace-nowrap"
                    >
                      Source <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionPanel>

      {/* Side-by-Side SKU Comparison + Full Portfolio Table */}
      <SectionPanel
        title={`Side-by-Side Product Comparison (${comparedSkus.length}/3 Selected)`}
        description="Illustrative SKU benchmark fixtures · Check rows below to compare specs and dealer spread"
        headerRight={
          comparedSkus.length > 0 ? (
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Clear Selection
            </button>
          ) : undefined
        }
      >
        {comparedSkus.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            Select up to 3 SKUs in the product portfolio table below to compare specifications.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {comparedSkus.map((sku) => {
              const peer = competitors.find((c) => c.id === sku.competitor_id);
              const spread =
                sku.street_price_inr && sku.dealer_net_inr
                  ? (((sku.street_price_inr - sku.dealer_net_inr) / sku.street_price_inr) * 100).toFixed(1)
                  : null;
              return (
                <div key={sku.id} className="border border-slate-200 rounded-md p-3.5 bg-slate-50/50 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-500">{peer?.name || sku.competitor_id}</div>
                      <div className="font-semibold text-slate-900">{sku.model_name}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCompare(sku.id)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={`Remove ${sku.model_name}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-600">{sku.power_spec}</div>
                  <div className="pt-2 border-t border-slate-200/80 space-y-1 tabular-nums-mono">
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Street Price (Demo)</span>
                      <span className="font-semibold text-slate-900">
                        {sku.street_price_inr ? formatInr(sku.street_price_inr) : 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Dealer Net (Demo)</span>
                      <span className="text-slate-700">
                        {sku.dealer_net_inr ? formatInr(sku.dealer_net_inr) : 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Est. Spread</span>
                      <span className="text-emerald-700 font-medium">{spread ? `${spread}%` : '—'}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionPanel>

      <SectionPanel
        title="Tracked Competitor Product Portfolio (Illustrative Pricing Fixtures)"
        description={`Showing ${compProducts.length} benchmark SKUs across peers (${selectedPeerProducts.length} for ${selectedComp.name})`}
        headerRight={
          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Filter SKU category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-md px-2.5 py-1.5 bg-white"
            >
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="Search model or SKU..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md w-44"
              />
            </div>
          </div>
        }
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-4 w-10">Cmp</th>
                <th className="py-3 px-4">SKU / Model</th>
                <th className="py-3 px-4">Competitor</th>
                <th className="py-3 px-4">Category &amp; Power</th>
                <th className="py-3 px-4 text-right">MRP (Demo)</th>
                <th className="py-3 px-4 text-right">Street (Demo)</th>
                <th className="py-3 px-4">Provenance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {compProducts.map((sku) => {
                const peer = competitors.find((c) => c.id === sku.competitor_id);
                const checked = compareIds.includes(sku.id);
                return (
                  <tr key={sku.id} className={`hover:bg-slate-50/70 ${checked ? 'bg-blue-50/40' : ''}`}>
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCompare(sku.id)}
                        aria-label={`Compare ${sku.model_name}`}
                        className="rounded border-slate-300 text-blue-700 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{sku.model_name}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums-mono">
                        {sku.sku_code} · {sku.power_spec}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{peer?.name || sku.competitor_id}</td>
                    <td className="py-3 px-4">
                      <div className="text-slate-800">{sku.category}</div>
                      <div className="text-[11px] text-slate-500">{sku.power_source} · {sku.tier}</div>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums-mono text-slate-500">
                      {sku.mrp_inr ? formatInr(sku.mrp_inr) : 'Unavailable'}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums-mono font-semibold text-slate-900">
                      {sku.street_price_inr ? formatInr(sku.street_price_inr) : 'Unavailable'}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText
                        label={sku.provenance_type === 'verified_public' ? 'Verified' : 'Illustrative Demo'}
                        tone={sku.provenance_type === 'verified_public' ? 'positive' : 'warning'}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionPanel>
    </div>
  );
}
