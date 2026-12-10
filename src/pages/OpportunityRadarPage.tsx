import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Download, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { DEFAULT_SCORING_WEIGHTS } from '../data/demoData';
import { AdjacentOpportunity, ScoringWeights } from '../types/mmi';
import {
  KpiMetricCard,
  PageHeader,
  SectionPanel,
  StatusText,
} from '../components/ui/EnterprisePrimitives';
import {
  calculateAttractivenessAndFit,
  calculateWeightedScore,
  downloadTextFile,
  formatInrCr,
  formatPct,
} from '../utils/mmiUtils';

interface OpportunityRadarPageProps {
  opportunities: AdjacentOpportunity[];
  weights: ScoringWeights;
  onUpdateWeights: (weights: ScoringWeights) => void;
  onAddOpportunity: (opp: AdjacentOpportunity) => void;
  onUpdateOpportunity: (opp: AdjacentOpportunity) => void;
  onDeleteOpportunity: (id: string) => void;
  onLogAudit: (module: string, action: string, detail: string) => void;
  embedded?: boolean;
}

const WEIGHT_LABELS: { key: keyof ScoringWeights; label: string; group: 'Attractiveness' | 'Right to Win' }[] = [
  { key: 'marketSize', label: 'Market Size (TAM)', group: 'Attractiveness' },
  { key: 'growthRate', label: 'Category Growth (CAGR)', group: 'Attractiveness' },
  { key: 'marginPotential', label: 'Margin Potential (EBITDA)', group: 'Attractiveness' },
  { key: 'channelSynergy', label: 'Dealer & Channel Synergy', group: 'Right to Win' },
  { key: 'competitiveWhitespace', label: 'Competitive White Space', group: 'Right to Win' },
  { key: 'supplyReadiness', label: 'Supply Chain Readiness', group: 'Right to Win' },
];

export function OpportunityRadarPage({
  opportunities,
  weights,
  onUpdateWeights,
  onAddOpportunity,
  onUpdateOpportunity,
  onDeleteOpportunity,
  onLogAudit,
  embedded = false,
}: OpportunityRadarPageProps) {
  const [selectedId, setSelectedId] = useState<string>(opportunities[0]?.id ?? '');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [showAddModal, setShowAddModal] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  // Add custom opportunity form state
  const [newName, setNewName] = useState('');
  const [newCategoryPreset, setNewCategoryPreset] = useState('Custom Category');
  const [newCustomCategory, setNewCustomCategory] = useState('');
  const [newTam, setNewTam] = useState('1850');
  const [newCagr, setNewCagr] = useState('14.5');
  const [newEbitda, setNewEbitda] = useState('23.0');
  const [newHorizon, setNewHorizon] = useState<AdjacentOpportunity['horizon']>('12-24 Months');
  const [newOwner, setNewOwner] = useState('Strategy Team');
  const [newThesis, setNewThesis] = useState('');

  // Business case draft editing state
  const [newRiskText, setNewRiskText] = useState('');
  const [newMilestoneText, setNewMilestoneText] = useState('');

  const totalWeight =
    weights.marketSize +
    weights.growthRate +
    weights.marginPotential +
    weights.channelSynergy +
    weights.competitiveWhitespace +
    weights.supplyReadiness;

  const uniqueCategories = useMemo(() => {
    const base = new Set(['Hand Tools', 'PPE', 'Storage', 'Accessories']);
    opportunities.forEach((o) => base.add(o.category));
    return ['All', ...Array.from(base)];
  }, [opportunities]);

  const rankedOpportunities = useMemo(() => {
    return opportunities
      .filter((o) => categoryFilter === 'All' || o.category === categoryFilter)
      .map((opp) => {
        const weightedScore = calculateWeightedScore(opp, weights);
        const { marketAttractiveness, rightToWin } = calculateAttractivenessAndFit(opp);
        return {
          ...opp,
          weightedScore,
          marketAttractiveness,
          rightToWin,
        };
      })
      .sort((a, b) => b.weightedScore - a.weightedScore);
  }, [opportunities, weights, categoryFilter]);

  const activeOpp =
    rankedOpportunities.find((o) => o.id === selectedId) ?? rankedOpportunities[0] ?? null;

  const totalTam = rankedOpportunities.reduce((s, o) => s + o.addressableMarketCr, 0);
  const topRanked = rankedOpportunities[0];
  const combinedYr3 = rankedOpportunities.reduce((s, o) => s + o.businessCase.year3RevCr, 0);

  const handleNormalizeWeights = () => {
    if (totalWeight <= 0) {
      onUpdateWeights(DEFAULT_SCORING_WEIGHTS);
      return;
    }
    const keys: (keyof ScoringWeights)[] = [
      'marketSize',
      'growthRate',
      'marginPotential',
      'channelSynergy',
      'competitiveWhitespace',
      'supplyReadiness',
    ];
    const scaled = {} as ScoringWeights;
    let running = 0;
    keys.forEach((k, idx) => {
      if (idx === keys.length - 1) {
        scaled[k] = Math.max(0, 100 - running);
      } else {
        const val = Math.round((weights[k] / totalWeight) * 100);
        scaled[k] = val;
        running += val;
      }
    });
    onUpdateWeights(scaled);
    onLogAudit('Opportunity Radar', 'Normalized Scoring Weights', 'Adjusted 6 factors to 100% total');
  };

  const handleCreateOpportunity = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedCategory =
      newCategoryPreset === 'Custom Category'
        ? newCustomCategory.trim() || 'Custom Adjacency'
        : newCategoryPreset;

    if (!newName.trim()) return;

    const tam = Math.max(50, Number(newTam) || 1000);
    const cagr = Math.max(1, Number(newCagr) || 12);
    const ebitda = Math.max(5, Number(newEbitda) || 20);

    const created: AdjacentOpportunity = {
      id: `opp-${Date.now()}`,
      name: newName.trim(),
      category: resolvedCategory,
      stage: 'Discovery',
      addressableMarketCr: tam,
      cagrPct: cagr,
      expectedEbitdaPct: ebitda,
      horizon: newHorizon,
      owner: newOwner.trim() || 'Strategy Team',
      scores: {
        marketSize: Math.min(10, Math.max(4, Number((tam / 550).toFixed(1)))),
        growthRate: Math.min(10, Math.max(4, Number((cagr / 2).toFixed(1)))),
        marginPotential: Math.min(10, Math.max(4, Number((ebitda / 3).toFixed(1)))),
        channelSynergy: 7.5,
        competitiveWhitespace: 7.8,
        supplyReadiness: 7.0,
      },
      businessCase: {
        executiveThesis:
          newThesis.trim() ||
          `Adjacent expansion into ${resolvedCategory} leveraging MyMark industrial distribution and trade relationships.`,
        targetSegments: 'Industrial MRO buyers, regional trade contractors, and B2B online procurement accounts.',
        capexOpexCr: Math.round(tam * 0.012),
        year1RevCr: Math.round(tam * 0.015),
        year2RevCr: Math.round(tam * 0.035),
        year3RevCr: Math.round(tam * 0.06),
        targetEbitdaPct: ebitda,
        paybackMonths: 20,
        keyRisks: ['Requires OEM supplier qualification and regional working capital allocation.'],
        gtmMilestones: ['Q1: Complete category demand validation and anchor dealer pilot.'],
      },
    };

    onAddOpportunity(created);
    setSelectedId(created.id);
    setCategoryFilter('All');
    setNewName('');
    setNewCustomCategory('');
    setNewThesis('');
    setShowAddModal(false);
  };

  const updateActiveField = (updater: (opp: AdjacentOpportunity) => AdjacentOpportunity) => {
    if (!activeOpp) return;
    const raw = opportunities.find((o) => o.id === activeOpp.id);
    if (!raw) return;
    onUpdateOpportunity(updater(raw));
  };

  const handleSaveNotice = () => {
    if (!activeOpp) return;
    setSavedFeedback(`Saved business case changes for ${activeOpp.name}`);
    onLogAudit('Opportunity Radar', 'Saved Business Case', activeOpp.name);
    setTimeout(() => setSavedFeedback(null), 3000);
  };

  const handleExportBusinessCase = () => {
    if (!activeOpp) return;
    const bc = activeOpp.businessCase;
    const md = [
      `# MyMark Market Intelligence — Adjacent Opportunity Business Case`,
      `Category: ${activeOpp.category} | Stage: ${activeOpp.stage} | Owner: ${activeOpp.owner}`,
      `Data Provenance: Demonstration & Working Strategy Record (Not verified market research)`,
      ``,
      `## ${activeOpp.name}`,
      `- Weighted Opportunity Score: ${activeOpp.weightedScore} / 10`,
      `- Addressable Market (TAM): ${formatInrCr(activeOpp.addressableMarketCr)} (${activeOpp.cagrPct}% CAGR)`,
      `- Upfront Investment (CapEx/OpEx): ${formatInrCr(bc.capexOpexCr)}`,
      `- Projected Revenue Ramp: Y1 ${formatInrCr(bc.year1RevCr)} -> Y2 ${formatInrCr(bc.year2RevCr)} -> Y3 ${formatInrCr(bc.year3RevCr)}`,
      `- Target EBITDA: ${bc.targetEbitdaPct}% | Estimated Payback: ${bc.paybackMonths} months`,
      ``,
      `### Executive Thesis`,
      bc.executiveThesis,
      ``,
      `### Target Segments`,
      bc.targetSegments,
      ``,
      `### Key Risks`,
      ...bc.keyRisks.map((r) => `- ${r}`),
      ``,
      `### Go-To-Market Milestones`,
      ...bc.gtmMilestones.map((m) => `- ${m}`),
    ].join('\n');
    downloadTextFile(
      `mymark-business-case-${activeOpp.category.toLowerCase().replace(/\s+/g, '-')}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
    onLogAudit('Opportunity Radar', 'Exported Business Case', activeOpp.name);
  };

  const revenueRampData = activeOpp
    ? [
        { year: 'Year 1', revCr: activeOpp.businessCase.year1RevCr },
        { year: 'Year 2', revCr: activeOpp.businessCase.year2RevCr },
        { year: 'Year 3', revCr: activeOpp.businessCase.year3RevCr },
      ]
    : [];

  return (
    <div className="space-y-6">
      {!embedded ? (
        <PageHeader
          title="Opportunity Radar"
          subtitle="Adjacent category expansion portfolio across Hand Tools, PPE, Modular Storage, Accessories, and custom business lines with live weighted scoring and business case modeling."
          actions={
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Custom Category
            </button>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Adjacent expansion portfolio across Hand Tools, PPE, Modular Storage, Accessories, and custom categories · Persisted to SQLite backend.
          </div>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Custom Category
          </button>
        </div>
      )}

      {/* Add Custom Opportunity Panel */}
      {showAddModal && (
        <SectionPanel
          title="Add Adjacent Opportunity or Custom Category"
          description="Persisted in the SQLite workspace database and immediately evaluated by the weighted scoring matrix"
          headerRight={
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              aria-label="Close add category form"
            >
              <X className="w-4 h-4" />
            </button>
          }
        >
          <form onSubmit={handleCreateOpportunity} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Opportunity Initiative Name</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Laser Measuring & Site Levelling Instruments"
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
              <select
                value={newCategoryPreset}
                onChange={(e) => setNewCategoryPreset(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                <option value="Custom Category">Custom Category...</option>
                <option value="Hand Tools">Hand Tools</option>
                <option value="PPE">PPE</option>
                <option value="Storage">Storage</option>
                <option value="Accessories">Accessories</option>
              </select>
            </div>

            {newCategoryPreset === 'Custom Category' && (
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">Custom Category Name</label>
                <input
                  type="text"
                  required
                  value={newCustomCategory}
                  onChange={(e) => setNewCustomCategory(e.target.value)}
                  placeholder="e.g., Measuring Instruments, Welding Equipment, Fasteners"
                  className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Addressable Market (₹ Cr)</label>
              <input
                type="number"
                min={50}
                value={newTam}
                onChange={(e) => setNewTam(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 tabular-nums-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Est. 5-Yr CAGR (%)</label>
              <input
                type="number"
                step="0.1"
                value={newCagr}
                onChange={(e) => setNewCagr(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 tabular-nums-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Target EBITDA (%)</label>
              <input
                type="number"
                step="0.5"
                value={newEbitda}
                onChange={(e) => setNewEbitda(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 tabular-nums-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Execution Horizon</label>
              <select
                value={newHorizon}
                onChange={(e) => setNewHorizon(e.target.value as AdjacentOpportunity['horizon'])}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                <option value="0-12 Months">0-12 Months</option>
                <option value="12-24 Months">12-24 Months</option>
                <option value="24-36 Months">24-36 Months</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Initiative Sponsor / Owner</label>
              <input
                type="text"
                value={newOwner}
                onChange={(e) => setNewOwner(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">Initial Strategic Thesis</label>
              <textarea
                rows={2}
                value={newThesis}
                onChange={(e) => setNewThesis(e.target.value)}
                placeholder="Why should MyMark enter this category and what existing capability creates a right to win?"
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
              />
            </div>

            <div className="md:col-span-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
              >
                Create Opportunity
              </button>
            </div>
          </form>
        </SectionPanel>
      )}

      {/* Portfolio KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetricCard
          label="Combined Adjacent TAM"
          value={formatInrCr(totalTam)}
          footnote={`${rankedOpportunities.length} Evaluated Categories`}
        />
        <KpiMetricCard
          label="Top-Ranked Opportunity"
          value={topRanked ? `${topRanked.weightedScore.toFixed(2)} / 10` : '—'}
          delta={topRanked?.category}
          deltaTone="positive"
        />
        <KpiMetricCard
          label="Portfolio Year 3 Revenue Potential"
          value={formatInrCr(combinedYr3)}
          footnote="Sum of Draft Cases"
        />
        <KpiMetricCard
          label="Active Weight Total"
          value={`${totalWeight}%`}
          delta={totalWeight === 100 ? 'Balanced' : 'Auto-normalized'}
          deltaTone={totalWeight === 100 ? 'positive' : 'warning'}
        />
      </div>

      {/* Category Filter Buttons */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {uniqueCategories.map((cat) => {
          const active = cat === categoryFilter;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Configurable Weighted Scoring Matrix + Market Attractiveness Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <SectionPanel
          className="lg:col-span-5"
          title="Configurable Weighted Scoring Matrix"
          description="Adjust factor priorities to dynamically re-rank the adjacent opportunity portfolio"
          headerRight={
            <div className="flex items-center gap-2">
              {totalWeight !== 100 && (
                <button
                  type="button"
                  onClick={handleNormalizeWeights}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
                >
                  Normalize to 100%
                </button>
              )}
              <button
                type="button"
                onClick={() => onUpdateWeights(DEFAULT_SCORING_WEIGHTS)}
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {WEIGHT_LABELS.map((item) => (
              <div key={item.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-slate-800">{item.label}</span>
                    <span className="text-slate-400 ml-1.5">· {item.group}</span>
                  </div>
                  <span className="tabular-nums-mono font-semibold text-slate-900">
                    {weights[item.key]}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={45}
                  step={5}
                  value={weights[item.key]}
                  aria-label={item.label}
                  onChange={(e) =>
                    onUpdateWeights({
                      ...weights,
                      [item.key]: Number(e.target.value),
                    })
                  }
                  className="w-full accent-blue-700 cursor-pointer"
                />
              </div>
            ))}
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Weight sum: {totalWeight}% (normalized automatically in scoring formula)</span>
          </div>
        </SectionPanel>

        <SectionPanel
          className="lg:col-span-7"
          title="Market Attractiveness Matrix"
          description="X-axis: Right to Win (1–10) · Y-axis: Market Attractiveness (1–10) · Bubble size: TAM (₹ Cr) · Click a bubble to open business case"
        >
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 16, right: 24, bottom: 20, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  dataKey="rightToWin"
                  name="Right to Win"
                  domain={[5, 10]}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  label={{ value: 'Right to Win / Capability Fit', position: 'bottom', offset: 2, fontSize: 11, fill: '#475569' }}
                />
                <YAxis
                  type="number"
                  dataKey="marketAttractiveness"
                  name="Market Attractiveness"
                  domain={[5, 10]}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  label={{ value: 'Market Attractiveness', angle: -90, position: 'insideLeft', fontSize: 11, fill: '#475569' }}
                />
                <ZAxis type="number" dataKey="addressableMarketCr" range={[180, 950]} name="TAM (₹ Cr)" />
                <ReferenceLine x={7.5} stroke="#94a3b8" strokeDasharray="4 4" />
                <ReferenceLine y={7.5} stroke="#94a3b8" strokeDasharray="4 4" />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0].payload as typeof rankedOpportunities[number];
                    return (
                      <div className="bg-white border border-slate-300 rounded-md p-3 text-xs shadow-sm space-y-1">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        <div className="text-slate-500">{item.category} · {item.stage}</div>
                        <div className="tabular-nums-mono text-slate-700 pt-1">
                          Weighted Score: <strong>{item.weightedScore}/10</strong>
                        </div>
                        <div className="tabular-nums-mono text-slate-600">
                          Attractiveness: {item.marketAttractiveness} · Right to Win: {item.rightToWin}
                        </div>
                        <div className="tabular-nums-mono text-slate-600">
                          TAM: {formatInrCr(item.addressableMarketCr)} · CAGR: {item.cagrPct}%
                        </div>
                      </div>
                    );
                  }}
                />
                <Scatter
                  data={rankedOpportunities}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    const oppId = (entry as { payload?: { id?: string } })?.payload?.id;
                    if (oppId) setSelectedId(oppId);
                  }}
                >
                  {rankedOpportunities.map((entry) => (
                    <Cell
                      key={entry.id}
                      fill={entry.id === activeOpp?.id ? '#1d4ed8' : '#334155'}
                      fillOpacity={entry.id === activeOpp?.id ? 0.92 : 0.65}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-500 pt-3 border-t border-slate-100">
            <span>Top-Right: Prioritize Entry</span>
            <span>Top-Left: Build Capability</span>
            <span>Bottom-Right: Selective / Bundle</span>
            <span>Bottom-Left: Monitor</span>
          </div>
        </SectionPanel>
      </div>

      {/* Opportunity Portfolio Table */}
      <SectionPanel
        title="Opportunity Portfolio Ranking"
        description="Ranked dynamically by active factor weights · Select any row to inspect or edit its Business Case Workspace"
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Rank</th>
                <th className="py-3 px-4">Opportunity Initiative</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Stage</th>
                <th className="py-3 px-4 text-right">TAM (₹ Cr)</th>
                <th className="py-3 px-4 text-right">CAGR</th>
                <th className="py-3 px-4 text-right">Target EBITDA</th>
                <th className="py-3 px-4">Horizon</th>
                <th className="py-3 px-4 text-right">Weighted Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {rankedOpportunities.map((opp, idx) => {
                const isSelected = opp.id === activeOpp?.id;
                return (
                  <tr
                    key={opp.id}
                    onClick={() => setSelectedId(opp.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3 px-4 tabular-nums-mono font-semibold text-slate-500">
                      #{idx + 1}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {opp.name}
                      <div className="text-[11px] font-normal text-slate-500">Owner: {opp.owner}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{opp.category}</td>
                    <td className="py-3 px-4">
                      <StatusText
                        label={opp.stage}
                        tone={
                          opp.stage === 'Board Review'
                            ? 'positive'
                            : opp.stage === 'Business Case'
                            ? 'info'
                            : 'neutral'
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums-mono text-slate-800">
                      {opp.addressableMarketCr.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums-mono text-emerald-700 font-medium">
                      {formatPct(opp.cagrPct)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums-mono text-slate-700">
                      {formatPct(opp.expectedEbitdaPct)}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{opp.horizon}</td>
                    <td className="py-3 px-4 text-right tabular-nums-mono font-semibold text-blue-700">
                      {opp.weightedScore.toFixed(2)} / 10
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionPanel>

      {/* Business Case Workspace */}
      {activeOpp && (
        <SectionPanel
          title={`Business Case Workspace — ${activeOpp.name}`}
          description={`${activeOpp.category} · Weighted Score ${activeOpp.weightedScore.toFixed(2)}/10 · Persisted to SQLite backend`}
          headerRight={
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleSaveNotice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Save Case
              </button>
              <button
                type="button"
                onClick={handleExportBusinessCase}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export (.md)
              </button>
              {opportunities.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteOpportunity(activeOpp.id);
                    const next = opportunities.find((o) => o.id !== activeOpp.id);
                    setSelectedId(next?.id ?? '');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded-md cursor-pointer whitespace-nowrap"
                  aria-label={`Delete ${activeOpp.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              )}
            </div>
          }
        >
          {savedFeedback && (
            <div className="mb-4 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
              {savedFeedback}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Thesis, Financials, Factor Scores */}
            <div className="lg:col-span-7 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Governance Stage</label>
                  <select
                    value={activeOpp.stage}
                    onChange={(e) =>
                      updateActiveField((o) => ({
                        ...o,
                        stage: e.target.value as AdjacentOpportunity['stage'],
                      }))
                    }
                    className="w-full text-xs border border-slate-200 rounded-md px-2.5 py-2 bg-white"
                  >
                    <option value="Discovery">Discovery</option>
                    <option value="Feasibility">Feasibility</option>
                    <option value="Business Case">Business Case</option>
                    <option value="Board Review">Board Review</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Upfront CapEx/OpEx (₹ Cr)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={activeOpp.businessCase.capexOpexCr}
                    onChange={(e) =>
                      updateActiveField((o) => ({
                        ...o,
                        businessCase: { ...o.businessCase, capexOpexCr: Number(e.target.value) || 0 },
                      }))
                    }
                    className="w-full text-xs border border-slate-200 rounded-md px-2.5 py-2 tabular-nums-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Est. Payback (Months)</label>
                  <input
                    type="number"
                    value={activeOpp.businessCase.paybackMonths}
                    onChange={(e) =>
                      updateActiveField((o) => ({
                        ...o,
                        businessCase: { ...o.businessCase, paybackMonths: Number(e.target.value) || 0 },
                      }))
                    }
                    className="w-full text-xs border border-slate-200 rounded-md px-2.5 py-2 tabular-nums-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Executive Strategic Thesis</label>
                <textarea
                  rows={3}
                  value={activeOpp.businessCase.executiveThesis}
                  onChange={(e) =>
                    updateActiveField((o) => ({
                      ...o,
                      businessCase: { ...o.businessCase, executiveThesis: e.target.value },
                    }))
                  }
                  className="w-full text-xs text-slate-800 leading-relaxed border border-slate-200 rounded-md px-3 py-2"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Target Customer & Channel Segments</label>
                <input
                  type="text"
                  value={activeOpp.businessCase.targetSegments}
                  onChange={(e) =>
                    updateActiveField((o) => ({
                      ...o,
                      businessCase: { ...o.businessCase, targetSegments: e.target.value },
                    }))
                  }
                  className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
                />
              </div>

              {/* Editable Factor Scores for this Opportunity */}
              <div className="pt-3 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-900 mb-3">
                  Opportunity Factor Ratings (1.0 – 10.0)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {WEIGHT_LABELS.map((f) => (
                    <div key={f.key}>
                      <label className="block text-[11px] text-slate-500 mb-1">{f.label}</label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        step={0.1}
                        value={activeOpp.scores[f.key]}
                        onChange={(e) => {
                          const val = Math.min(10, Math.max(1, Number(e.target.value) || 1));
                          updateActiveField((o) => ({
                            ...o,
                            scores: { ...o.scores, [f.key]: val },
                          }));
                        }}
                        className="w-full text-xs border border-slate-200 rounded-md px-2.5 py-1.5 tabular-nums-mono"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: 3-Year Revenue Chart + Risks & Milestones */}
            <div className="lg:col-span-5 space-y-5">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-900">3-Year Revenue Projection (₹ Cr)</span>
                  <span className="text-[11px] tabular-nums-mono text-emerald-700 font-medium">
                    Target EBITDA {activeOpp.businessCase.targetEbitdaPct}%
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 mb-3">
                  {(['year1RevCr', 'year2RevCr', 'year3RevCr'] as const).map((field, idx) => (
                    <div key={field}>
                      <label className="block text-[11px] text-slate-500 mb-1">Year {idx + 1} (₹ Cr)</label>
                      <input
                        type="number"
                        value={activeOpp.businessCase[field]}
                        onChange={(e) =>
                          updateActiveField((o) => ({
                            ...o,
                            businessCase: { ...o.businessCase, [field]: Number(e.target.value) || 0 },
                          }))
                        }
                        className="w-full text-xs border border-slate-200 rounded-md px-2 py-1.5 tabular-nums-mono"
                      />
                    </div>
                  ))}
                </div>
                <div className="h-36 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={revenueRampData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px' }}
                        formatter={(v: unknown) => [formatInrCr(Number(v)), 'Projected Revenue']}
                      />
                      <Bar dataKey="revCr" fill="#1d4ed8" radius={[4, 4, 0, 0]} barSize={32} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Key Risks */}
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="text-xs font-semibold text-slate-900">Key Execution Risks</div>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {activeOpp.businessCase.keyRisks.map((risk, i) => (
                    <li key={i} className="flex items-start justify-between gap-2">
                      <span>• {risk}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveField((o) => ({
                            ...o,
                            businessCase: {
                              ...o.businessCase,
                              keyRisks: o.businessCase.keyRisks.filter((_, idx) => idx !== i),
                            },
                          }))
                        }
                        className="text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                        aria-label="Remove risk"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newRiskText}
                    onChange={(e) => setNewRiskText(e.target.value)}
                    placeholder="Add execution risk..."
                    className="flex-1 text-xs border border-slate-200 rounded-md px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newRiskText.trim()) return;
                      updateActiveField((o) => ({
                        ...o,
                        businessCase: {
                          ...o.businessCase,
                          keyRisks: [...o.businessCase.keyRisks, newRiskText.trim()],
                        },
                      }));
                      setNewRiskText('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* GTM Milestones */}
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="text-xs font-semibold text-slate-900">Go-To-Market Milestones</div>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {activeOpp.businessCase.gtmMilestones.map((ms, i) => (
                    <li key={i} className="flex items-start justify-between gap-2">
                      <span>• {ms}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveField((o) => ({
                            ...o,
                            businessCase: {
                              ...o.businessCase,
                              gtmMilestones: o.businessCase.gtmMilestones.filter((_, idx) => idx !== i),
                            },
                          }))
                        }
                        className="text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                        aria-label="Remove milestone"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newMilestoneText}
                    onChange={(e) => setNewMilestoneText(e.target.value)}
                    placeholder="Add GTM milestone..."
                    className="flex-1 text-xs border border-slate-200 rounded-md px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newMilestoneText.trim()) return;
                      updateActiveField((o) => ({
                        ...o,
                        businessCase: {
                          ...o.businessCase,
                          gtmMilestones: [...o.businessCase.gtmMilestones, newMilestoneText.trim()],
                        },
                      }));
                      setNewMilestoneText('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          </div>
        </SectionPanel>
      )}
    </div>
  );
}
