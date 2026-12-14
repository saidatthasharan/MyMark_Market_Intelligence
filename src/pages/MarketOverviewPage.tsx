import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, ExternalLink, Info } from 'lucide-react';
import {
  MarketForecastItem,
  MarketRecordItem,
  PublicMarketReferenceItem,
  NavModuleId,
  StatusSummary,
} from '../types/mmi';
import {
  KpiMetricCard,
  PageHeader,
  SectionPanel,
  StatusText,
} from '../components/ui/EnterprisePrimitives';
import { exportRowsToCsv, formatInrCr, formatPct } from '../utils/mmiUtils';

interface MarketOverviewPageProps {
  marketRecords: MarketRecordItem[];
  publicMarketReferences: PublicMarketReferenceItem[];
  forecasts: MarketForecastItem[];
  statusSummary: StatusSummary;
  onNavigate: (module: NavModuleId) => void;
}

export function MarketOverviewPage({
  marketRecords,
  publicMarketReferences,
  forecasts,
  statusSummary,
  onNavigate,
}: MarketOverviewPageProps) {
  const [selectedGeo, setSelectedGeo] = useState('All India');
  const [selectedCategory, setSelectedCategory] = useState('All Categories');
  const [selectedPeriod, setSelectedPeriod] = useState('FY26E');

  const macroRecords = useMemo(
    () =>
      marketRecords
        .filter((r) => r.record_type === 'macro_indicator')
        .sort((a, b) => a.period.localeCompare(b.period)),
    [marketRecords]
  );

  const mfgGrowthSeries = useMemo(
    () =>
      macroRecords.filter((r) =>
        String((r.metadata as { indicatorId?: string })?.indicatorId || r.metric_name).includes('NV.IND.MANF') ||
        r.metric_name.toLowerCase().includes('manufacturing')
      ),
    [macroRecords]
  );

  const industryShareSeries = useMemo(
    () =>
      macroRecords.filter(
        (r) =>
          String((r.metadata as { indicatorId?: string })?.indicatorId || '').includes('NV.IND.TOTL') ||
          r.metric_name.toLowerCase().includes('industry')
      ),
    [macroRecords]
  );

  const sizingSeries = useMemo(
    () =>
      marketRecords
        .filter((r) => r.record_type === 'market_sizing')
        .map((r) => ({
          period: r.period,
          valueCr: r.metric_value,
          yoyGrowthPct: r.yoy_growth_pct ?? 0,
          cordlessSharePct: r.secondary_value ?? 0,
          volumeK: Number((r.metadata as { volumeK?: number })?.volumeK || 0),
        })),
    [marketRecords]
  );

  const regionalRows = useMemo(
    () => marketRecords.filter((r) => r.record_type === 'regional_metric'),
    [marketRecords]
  );

  const categoryRows = useMemo(() => {
    const geoRow = regionalRows.find((r) => r.geography === selectedGeo);
    const geoScale = selectedGeo === 'All India' ? 1 : (geoRow?.secondary_value ?? 100) / 100;
    const periodScale = selectedPeriod === 'FY25' ? 0.895 : selectedPeriod === 'FY24' ? 0.801 : 1;

    return marketRecords
      .filter((r) => r.record_type === 'category_metric')
      .filter((r) => selectedCategory === 'All Categories' || r.product_category === selectedCategory)
      .map((r) => ({
        ...r,
        scaledValueCr: Math.round(r.metric_value * geoScale * periodScale),
        scaledVolumeK: Math.round(Number((r.metadata as { volumeK?: number })?.volumeK || 0) * geoScale * periodScale),
        leader: String((r.metadata as { leader?: string })?.leader || '—'),
        marginBand: String((r.metadata as { marginBand?: string })?.marginBand || '—'),
      }));
  }, [marketRecords, regionalRows, selectedGeo, selectedCategory, selectedPeriod]);

  const latestMfg = mfgGrowthSeries[mfgGrowthSeries.length - 1];
  const latestIndShare = industryShareSeries[industryShareSeries.length - 1];
  const latestSizing = sizingSeries[sizingSeries.length - 1];

  const handleExportCategories = () => {
    exportRowsToCsv(
      'mymark-market-overview-categories.csv',
      ['Category', 'Geography', 'Period', 'Value (INR Cr)', 'YoY Growth %', 'Cordless %', 'Provenance'],
      categoryRows.map((c) => [
        c.product_category,
        selectedGeo,
        selectedPeriod,
        c.scaledValueCr,
        c.yoy_growth_pct ?? '',
        c.secondary_value ?? '',
        c.provenance_type,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Market Overview"
        subtitle="India power tools demand indicators combining verified public World Bank industrial macro data with clearly labelled illustrative category sizing and transparent forecasts."
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('data-sources')}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Source Status ({statusSummary.connectedSources}/{statusSummary.totalSources})
            </button>
            <button
              type="button"
              onClick={handleExportCategories}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {publicMarketReferences.length > 0 && (
          <SectionPanel
            title="Public market reference"
            description="Company-published estimate disclosed in the 74th AGM Chairman's Speech; kept separate from MMI's illustrative category model."
            headerRight={<StatusText label="Public disclosure" tone="info" />}
          >
            <div className="grid grid-cols-2 gap-3">
              {publicMarketReferences.map((reference) => (
                <div key={reference.id} className="rounded-md border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] font-medium text-slate-500">{reference.label}</div>
                  <div className="mt-1 text-xl font-semibold tracking-tight text-slate-900 tabular-nums-mono">
                    {reference.metric_key === 'market_size'
                      ? `₹${reference.metric_value.toLocaleString('en-IN')} Cr`
                      : `${reference.metric_value}%`}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500">{reference.reference_period}</div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-600">
              {publicMarketReferences[0].scope_note}
            </p>
            <a
              href={publicMarketReferences[0].source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
            >
              Open public source document <ExternalLink className="w-3 h-3" />
            </a>
          </SectionPanel>
        )}

        <SectionPanel
          title="Recent public strategic signals"
          description="Power Tools themes disclosed in Bosch Limited's Q2 FY2026–27 investor presentation, published 6 November 2026."
          headerRight={<StatusText label="Public source context" tone="info" />}
        >
          <div className="space-y-3 text-xs">
            <div className="border-l-2 border-blue-600 pl-3">
              <div className="font-semibold text-slate-800">Portfolio breadth</div>
              <p className="mt-0.5 text-slate-600">Year-to-date growth across Global Tools, Measuring Tools, Accessories & Hand Tools, and Outdoor Garden.</p>
            </div>
            <div className="border-l-2 border-emerald-600 pl-3">
              <div className="font-semibold text-slate-800">Manufacturing scale</div>
              <p className="mt-0.5 text-slate-600">The Chennai plant marked production of its 20 millionth power tool.</p>
            </div>
            <div className="border-l-2 border-amber-500 pl-3">
              <div className="font-semibold text-slate-800">Market-facing activity</div>
              <p className="mt-0.5 text-slate-600">Publicly listed launches include measuring and moisture tools, a magnetic drill and PPE; campaigns include Cordless 3.0 and Xcclerate.</p>
            </div>
          </div>
          <a
            href="https://www.bosch.in/media/our_company/shareholder_information/2026/l2seq2fy202627presentation.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
          >
            Open Q2 FY2026–27 investor presentation <ExternalLink className="w-3 h-3" />
          </a>
          <p className="mt-2 text-[10px] text-slate-500">Public disclosure context only; this workspace has no access to Bosch internal systems or confidential information.</p>
        </SectionPanel>
      </div>

      {/* Filter Bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="mo-geo" className="block text-xs font-medium text-slate-500 mb-1">
              Geography / Region
            </label>
            <select
              id="mo-geo"
              value={selectedGeo}
              onChange={(e) => setSelectedGeo(e.target.value)}
              className="w-full text-xs border border-slate-200 rounded-md px-2.5 py-2 bg-white"
            >
              <option value="All India">All India</option>
              {regionalRows.map((r) => (
                <option key={r.id} value={r.geography}>{r.geography}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="mo-cat" className="block text-xs font-medium text-slate-500 mb-1">
              Product Category
            </label>
            <select
              id="mo-cat"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full text-xs border border-slate-200 rounded-md px-2.5 py-2 bg-white"
            >
              <option value="All Categories">All Categories</option>
              {marketRecords
                .filter((r) => r.record_type === 'category_metric')
                .map((c) => (
                  <option key={c.id} value={c.product_category}>{c.product_category}</option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="mo-period" className="block text-xs font-medium text-slate-500 mb-1">
              Reporting Period
            </label>
            <select
              id="mo-period"
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="w-full text-xs border border-slate-200 rounded-md px-2.5 py-2 bg-white"
            >
              <option value="FY26E">FY26E (Baseline)</option>
              <option value="FY25">FY25</option>
              <option value="FY24">FY24</option>
            </select>
          </div>
        </div>
      </section>

      {/* KPI Strip: Explicitly Separating Verified Public Macro vs Illustrative Demo Sizing */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetricCard
          label="India Mfg. Value-Added Growth"
          value={latestMfg ? `${latestMfg.metric_value.toFixed(1)}%` : 'Sync Pending'}
          delta={latestMfg ? `Verified Public · ${latestMfg.period}` : 'World Bank API'}
          deltaTone={latestMfg ? 'positive' : 'neutral'}
          footnote="World Bank Open Data"
        />
        <KpiMetricCard
          label="India Industry Share of GDP"
          value={latestIndShare ? `${latestIndShare.metric_value.toFixed(1)}%` : 'Sync Pending'}
          delta={latestIndShare ? `Verified Public · ${latestIndShare.period}` : 'World Bank API'}
          deltaTone="info"
          footnote="Macro Demand Indicator"
        />
        <KpiMetricCard
          label="Power Tools Sizing (Illustrative)"
          value={latestSizing ? formatInrCr(latestSizing.valueCr) : '—'}
          delta={latestSizing ? `+${latestSizing.yoyGrowthPct}% YoY` : undefined}
          deltaTone="warning"
          footnote="Demo Baseline · Not Syndicated"
        />
        <KpiMetricCard
          label="Cordless Value Mix (Illustrative)"
          value={latestSizing ? `${latestSizing.cordlessSharePct}%` : '—'}
          delta="Demo Baseline"
          deltaTone="warning"
          footnote="Connect Syndicated Feed"
          onClick={() => onNavigate('data-sources')}
        />
      </div>

      {/* Live Verified Public Macro Chart + Illustrative Power Tools Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <SectionPanel
          className="lg:col-span-6"
          title="Verified Macro Demand Indicator — India Manufacturing Growth"
          description="Live data from World Bank Open Data API (NV.IND.MANF.KD.ZG · CC BY 4.0)"
          headerRight={<StatusText label="Verified Public Source" tone="positive" />}
        >
          {mfgGrowthSeries.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Awaiting initial World Bank Open Data sync. Click “Refresh Intelligence” in the top bar to fetch live macro indicators.
            </div>
          ) : (
            <>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={mfgGrowthSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px' }}
                      formatter={(v: unknown) => [`${v}%`, 'Annual Real Growth']}
                    />
                    <Bar dataKey="metric_value" name="Manufacturing Growth (%)" radius={[4, 4, 0, 0]} barSize={26}>
                      {mfgGrowthSeries.map((entry) => (
                        <Cell
                          key={entry.id}
                          fill={entry.metric_value >= 0 ? '#15803d' : '#b91c1c'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Retrieved: <span className="tabular-nums-mono">{latestMfg?.retrieved_at.slice(0, 16).replace('T', ' ')}</span>
                </span>
                {latestMfg?.source_url && (
                  <a
                    href={latestMfg.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                  >
                    World Bank Source <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </>
          )}
        </SectionPanel>

        <SectionPanel
          className="lg:col-span-6"
          title="India Power Tools Value & Cordless Trajectory (Illustrative)"
          description="Illustrative FY21–FY26E baseline model · Syndicated market feed currently Not Connected"
          headerRight={<StatusText label="Illustrative Demo" tone="warning" />}
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={sizingSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `₹${v}`} axisLine={false} tickLine={false} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 45]} tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px' }} />
                <Area yAxisId="left" type="monotone" dataKey="valueCr" name="Market Value (₹ Cr)" fill="#dbeafe" stroke="#1d4ed8" strokeWidth={2} />
                <Line yAxisId="right" type="monotone" dataKey="cordlessSharePct" name="Cordless Share (%)" stroke="#0f172a" strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
            Provenance: Illustrative demo baseline for workflow validation — never cite as verified syndicated research.
          </div>
        </SectionPanel>
      </div>

      {/* Product Category Breakdown & Regional Demand */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <SectionPanel
          className="lg:col-span-7"
          title={`Product Category Breakdown (${selectedGeo} · ${selectedPeriod})`}
          description="Illustrative category sizing scaled to selected geography and period"
          headerRight={<StatusText label="Illustrative Demo" tone="warning" />}
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Value (₹ Cr)</th>
                  <th className="py-3 px-4 text-right">YoY Growth</th>
                  <th className="py-3 px-4 text-right">Cordless %</th>
                  <th className="py-3 px-4">Ref. Leader</th>
                  <th className="py-3 px-4 text-right">Margin Band</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {categoryRows.map((cat) => (
                  <tr key={cat.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-medium text-slate-900">{cat.product_category}</td>
                    <td className="py-3 px-4 text-right tabular-nums-mono text-slate-800">
                      {cat.scaledValueCr.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums-mono font-medium text-emerald-700">
                      {cat.yoy_growth_pct !== null ? formatPct(cat.yoy_growth_pct, true) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums-mono text-slate-700">
                      {cat.secondary_value ?? '—'}%
                    </td>
                    <td className="py-3 px-4 text-slate-600">{cat.leader}</td>
                    <td className="py-3 px-4 text-right tabular-nums-mono text-slate-700">{cat.marginBand}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionPanel>

        <SectionPanel
          className="lg:col-span-5"
          title="Regional Market Analysis (India)"
          description="Click a region to filter the category table · Illustrative baseline distribution"
        >
          <div className="space-y-3">
            {regionalRows.map((reg) => {
              const active = selectedGeo === reg.geography;
              const clusters = String((reg.metadata as { clusters?: string })?.clusters || '');
              const driver = String((reg.metadata as { driver?: string })?.driver || '');
              return (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => setSelectedGeo(active ? 'All India' : reg.geography)}
                  className={`w-full text-left p-3 rounded-md border transition-colors cursor-pointer ${
                    active ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">{reg.geography}</span>
                    <span className="tabular-nums-mono text-slate-800">
                      {formatInrCr(reg.metric_value)} · {reg.secondary_value}% Share ·{' '}
                      <strong className="text-emerald-700">{formatPct(reg.yoy_growth_pct ?? 0, true)}</strong>
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">{clusters}</div>
                  <div className="mt-0.5 text-[11px] text-slate-600">{driver}</div>
                </button>
              );
            })}
          </div>
        </SectionPanel>
      </div>

      {/* Market Forecasts with Explicit Assumptions, Methodology, Confidence & Coverage */}
      <SectionPanel
        title="Market Forecasts — Methodology, Assumptions & Confidence"
        description="Every projection explicitly separates Model Confidence from Underlying Data Coverage"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {forecasts.map((fc) => (
            <div key={fc.id} className="border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500">
                    {fc.geography} · {fc.product_category} · {fc.horizon}
                  </div>
                  <h3 className="mt-0.5 text-sm font-semibold text-slate-900">{fc.title}</h3>
                </div>
                <StatusText
                  label={fc.provenance_type === 'illustrative_demo' ? 'Illustrative Forecast' : 'Verified Model'}
                  tone={fc.provenance_type === 'illustrative_demo' ? 'warning' : 'positive'}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-slate-100 text-xs">
                <div>
                  <div className="text-slate-500">Projected Value</div>
                  <div className="mt-0.5 font-semibold tabular-nums-mono text-slate-900">
                    {formatInrCr(fc.projected_value_cr)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Projected CAGR</div>
                  <div className="mt-0.5 font-semibold tabular-nums-mono text-emerald-700">
                    {fc.projected_cagr_pct}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Confidence Level</div>
                  <div className="mt-0.5 font-semibold text-slate-900">{fc.confidence_level}</div>
                </div>
                <div>
                  <div className="text-slate-500">Data Coverage</div>
                  <div className="mt-0.5 font-semibold tabular-nums-mono text-amber-700">
                    {fc.data_coverage_pct}%
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
                <div>
                  <strong className="text-slate-800">Underlying Data Basis:</strong> {fc.baseline_data_summary}
                </div>
                <div>
                  <strong className="text-slate-800">Methodology:</strong> {fc.methodology}
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="font-semibold text-slate-800">Explicit Forecast Assumptions</div>
                <ul className="list-disc pl-4 space-y-1 text-slate-600">
                  {fc.assumptions.map((a, idx) => (
                    <li key={idx}>{a}</li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-[11px] text-slate-500">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>Sources: {fc.source_references.join(' · ')}</span>
              </div>
            </div>
          ))}
        </div>
      </SectionPanel>
    </div>
  );
}
