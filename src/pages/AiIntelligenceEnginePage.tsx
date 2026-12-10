import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  AgentRunItem,
  AiAskResponse,
  IntelligenceFindingItem,
  StatusSummary,
} from '../types/mmi';
import { mmiApi } from '../services/mmiApi';
import {
  EmptyStateBox,
  KpiMetricCard,
  PageHeader,
  SectionPanel,
  StatusText,
} from '../components/ui/EnterprisePrimitives';
import { downloadTextFile } from '../utils/mmiUtils';

interface AiIntelligenceEnginePageProps {
  findings: IntelligenceFindingItem[];
  agentRuns: AgentRunItem[];
  statusSummary: StatusSummary;
  isRefreshing: boolean;
  onManualRefresh: () => void;
}

const CLASSIFICATION_META: Record<
  IntelligenceFindingItem['classification'],
  { label: string; tone: 'positive' | 'info' | 'warning' | 'neutral' }
> = {
  verified_fact: { label: 'Verified Fact', tone: 'positive' },
  estimate: { label: 'Estimate', tone: 'neutral' },
  forecast: { label: 'Forecast', tone: 'info' },
  ai_interpretation: { label: 'AI Interpretation', tone: 'warning' },
};

const SAMPLE_QUESTIONS = [
  'What verified India macro indicators and live news signals currently affect Bosch Power Tools demand and channel strategy?',
  'Which competitor moves in our validated intelligence base represent the highest near-term risk to Bosch cordless and grinder share?',
  'What recurring customer complaints appear in observed feedback, and what information is still missing to size the financial impact?',
  'Compare Power Tool Accessories vs. Industrial PPE based on our current data coverage and highlight where enterprise feeds are not yet connected.',
];

interface QaEntry {
  id: string;
  question: string;
  askedAt: string;
  response: AiAskResponse;
}

export function AiIntelligenceEnginePage({
  findings,
  agentRuns,
  statusSummary,
  isRefreshing,
  onManualRefresh,
}: AiIntelligenceEnginePageProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [classificationFilter, setClassificationFilter] = useState<string>('All');
  const [expandedFindingIds, setExpandedFindingIds] = useState<Record<string, boolean>>({});

  // Natural-language Q&A state
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [qaHistory, setQaHistory] = useState<QaEntry[]>([]);

  const categories = useMemo(
    () => ['All', 'Opportunity', 'Risk', 'Competitor Move', 'Market Shift', 'Customer Need'],
    []
  );

  const filteredFindings = useMemo(() => {
    return findings.filter((f) => {
      if (categoryFilter !== 'All' && f.category !== categoryFilter) return false;
      if (classificationFilter !== 'All' && f.classification !== classificationFilter) return false;
      return true;
    });
  }, [findings, categoryFilter, classificationFilter]);

  const latestRun = agentRuns[0] ?? null;

  const avgCoverage = useMemo(() => {
    if (findings.length === 0) return statusSummary.coveragePct;
    return Math.round(
      findings.reduce((sum, f) => sum + f.data_coverage_pct, 0) / findings.length
    );
  }, [findings, statusSummary.coveragePct]);

  const verifiedFactCount = findings.filter((f) => f.classification === 'verified_fact').length;
  const highConfidenceCount = findings.filter((f) => f.confidence_level === 'High').length;

  const toggleExpanded = (id: string) => {
    setExpandedFindingIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAsk = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q || asking) return;
    setAsking(true);
    setAskError(null);
    try {
      const response = await mmiApi.askAiEngine(q);
      setQaHistory((prev) => [
        {
          id: `qa-${Date.now()}`,
          question: q,
          askedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          response,
        },
        ...prev,
      ]);
      if (!promptText) setQuestion('');
    } catch (err) {
      setAskError(
        err instanceof Error
          ? err.message
          : 'Unable to query AI Intelligence Engine right now.'
      );
    } finally {
      setAsking(false);
    }
  };

  const handleExportFindings = () => {
    const lines = [
      `# MyMark Market Intelligence — Correlated Intelligence Findings`,
      `Exported: ${new Date().toISOString()}`,
      `Connected Sources: ${statusSummary.connectedSources}/${statusSummary.totalSources} (${statusSummary.coveragePct}% Data Coverage)`,
      ``,
      ...filteredFindings.flatMap((f) => [
        `## ${f.title}`,
        `- Category: ${f.category} | Classification: ${CLASSIFICATION_META[f.classification].label}`,
        `- Confidence: ${f.confidence_level} | Data Coverage: ${f.data_coverage_pct}%`,
        `- Correlated Modules: ${f.correlated_modules.join(', ')}`,
        ``,
        `**Summary:** ${f.summary}`,
        ``,
        `**Why It Matters:** ${f.why_it_matters}`,
        ``,
        `**Missing Information:** ${f.missing_information}`,
        ``,
        `**Supporting Evidence (${f.evidence_refs.length}):**`,
        ...f.evidence_refs.map(
          (ev) =>
            `- [${ev.recordType}] ${ev.label} — ${ev.sourceName} (${ev.provenanceType}, retrieved ${ev.retrievedAt})${ev.sourceUrl ? ` <${ev.sourceUrl}>` : ''}`
        ),
        ``,
        `---`,
        ``,
      ]),
    ];
    downloadTextFile(
      'mmi-intelligence-findings.md',
      lines.join('\n'),
      'text/markdown;charset=utf-8'
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Intelligence Engine"
        subtitle="Central synthesis layer correlating validated market data, competitor movements, live news signals, and customer sentiment — separating verified facts, estimates, forecasts, and AI interpretations with explicit evidence links."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportFindings}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Findings (.md)
            </button>
            <button
              type="button"
              onClick={onManualRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-md cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              {isRefreshing ? 'Running Agents...' : 'Re-Run Synthesis Pipeline'}
            </button>
          </div>
        }
      />

      {/* Engine Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetricCard
          label="Published Correlated Findings"
          value={String(findings.length)}
          delta={`${verifiedFactCount} Verified Facts`}
          deltaTone="positive"
          footnote="Evidence-gated"
        />
        <KpiMetricCard
          label="Mean Finding Data Coverage"
          value={`${avgCoverage}%`}
          delta={`${statusSummary.connectedSources}/${statusSummary.totalSources} Sources Live`}
          deltaTone={avgCoverage >= 60 ? 'info' : 'warning'}
          footnote="Separate from confidence"
        />
        <KpiMetricCard
          label="High-Confidence Insights"
          value={String(highConfidenceCount)}
          delta={`${findings.length - highConfidenceCount} Medium/Low`}
          deltaTone="neutral"
          footnote="Calibrated to evidence"
        />
        <KpiMetricCard
          label="Latest Orchestrator Run"
          value={latestRun ? latestRun.status.replace(/_/g, ' ') : 'Pending'}
          delta={
            latestRun
              ? `${latestRun.new_records_count} new raw records`
              : 'Click Refresh to run'
          }
          deltaTone={
            latestRun?.status === 'completed'
              ? 'positive'
              : latestRun?.status === 'completed_with_warnings'
              ? 'warning'
              : 'info'
          }
        />
      </div>

      {/* Natural-Language Intelligence Query Workspace */}
      <SectionPanel
        title="Ask the Intelligence Engine"
        description="Grounded strictly in validated SQLite records across all six modules — responses separate verified facts, estimates, forecasts, and AI interpretations and surface missing information"
      >
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk();
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about India power tools macro trends, competitor announcements, sentiment gaps, or adjacent expansion..."
              className="flex-1 text-xs border border-slate-300 rounded-md px-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              {asking ? 'Analyzing Evidence...' : 'Query Intelligence'}
            </button>
          </form>

          {/* Suggested Prompts */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500">Suggested Executive Questions</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {SAMPLE_QUESTIONS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  disabled={asking}
                  onClick={() => handleAsk(sample)}
                  className="text-left px-3 py-2 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors cursor-pointer leading-snug"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          {askError && (
            <div
              className="flex items-start gap-2.5 p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md"
              role="alert"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">AI Query Unavailable</div>
                <p className="mt-0.5 text-red-700">{askError}</p>
              </div>
            </div>
          )}

          {/* Q&A Results */}
          {qaHistory.length > 0 && (
            <div className="space-y-4 pt-2 border-t border-slate-100">
              {qaHistory.map((entry) => (
                <div
                  key={entry.id}
                  className="border border-slate-200 rounded-lg bg-slate-50/40 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2">
                      <Sparkles className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          {entry.question}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Asked at {entry.askedAt} · Confidence:{' '}
                          <span className="font-medium text-slate-700">
                            {entry.response.confidenceLevel}
                          </span>{' '}
                          · Coverage:{' '}
                          <span className="font-medium text-slate-700">
                            {entry.response.dataCoverageNote}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-md p-3 leading-relaxed">
                    {entry.response.answerSummary}
                  </div>

                  {entry.response.detailedAnalysis && (
                    <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                      {entry.response.detailedAnalysis}
                    </div>
                  )}

                  {entry.response.classificationBreakdown?.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Statement Classification & Provenance
                      </div>
                      <div className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-white">
                        {entry.response.classificationBreakdown.map((item, idx) => (
                          <div
                            key={idx}
                            className="p-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs"
                          >
                            <span className="text-slate-800 leading-snug">{item.statement}</span>
                            <span className="text-[11px] text-slate-500 shrink-0 sm:text-right">
                              <strong className="text-slate-700">{item.classification}</strong> ·{' '}
                              {item.sourceLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {entry.response.missingInformation && (
                    <div className="text-xs text-amber-900 bg-amber-50/70 border border-amber-200 rounded-md px-3 py-2">
                      <strong className="font-semibold">Missing Information & Gaps:</strong>{' '}
                      {entry.response.missingInformation}
                    </div>
                  )}

                  {entry.response.citations?.length > 0 && (
                    <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                      <span className="font-semibold text-slate-700">Evidence Citations:</span>
                      {entry.response.citations.map((cit, i) => (
                        <span key={i} className="inline-flex items-center gap-1">
                          {cit.url ? (
                            <a
                              href={cit.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-700 hover:underline inline-flex items-center gap-0.5"
                            >
                              {cit.title}
                              <ArrowUpRight className="w-3 h-3" />
                            </a>
                          ) : (
                            <span>{cit.title}</span>
                          )}
                          <span className="text-slate-400">({cit.provenance})</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </SectionPanel>

      {/* Correlated Intelligence Findings Feed */}
      <SectionPanel
        title="Cross-Module Correlated Findings"
        description="Every finding passes the publication validation gate and links to underlying normalized SQLite records"
        headerRight={
          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Filter findings by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-md px-2.5 py-1.5 bg-white text-slate-700"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c === 'All' ? 'All Categories' : c}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter findings by classification"
              value={classificationFilter}
              onChange={(e) => setClassificationFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-md px-2.5 py-1.5 bg-white text-slate-700"
            >
              <option value="All">All Classifications</option>
              <option value="verified_fact">Verified Fact</option>
              <option value="estimate">Estimate</option>
              <option value="forecast">Forecast</option>
              <option value="ai_interpretation">AI Interpretation</option>
            </select>
          </div>
        }
      >
        {filteredFindings.length === 0 ? (
          <EmptyStateBox
            title="No intelligence findings match the current filters"
            description="Reset category/classification filters or run the agent synthesis pipeline to generate correlated findings."
            actionLabel="Reset Filters"
            onAction={() => {
              setCategoryFilter('All');
              setClassificationFilter('All');
            }}
          />
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredFindings.map((finding) => {
              const meta = CLASSIFICATION_META[finding.classification];
              const isExpanded = Boolean(expandedFindingIds[finding.id]);
              return (
                <article key={finding.id} className="py-5 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <StatusText label={meta.label} tone={meta.tone} />
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700">{finding.category}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-500">
                          Modules: {finding.correlated_modules.join(', ')}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                        {finding.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-4 shrink-0 text-xs tabular-nums-mono">
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500">Confidence</div>
                        <div
                          className={`font-semibold ${
                            finding.confidence_level === 'High'
                              ? 'text-emerald-700'
                              : finding.confidence_level === 'Medium'
                              ? 'text-blue-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {finding.confidence_level}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500">Data Coverage</div>
                        <div className="font-semibold text-slate-900">
                          {finding.data_coverage_pct}%
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">{finding.summary}</p>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                    <div className="bg-slate-50 border border-slate-200/80 rounded-md p-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Why It Matters for Bosch Power Tools
                      </div>
                      <p className="text-slate-700 leading-relaxed">{finding.why_it_matters}</p>
                    </div>
                    <div className="bg-amber-50/40 border border-amber-200/70 rounded-md p-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 mb-1">
                        Missing Information & Verification Gaps
                      </div>
                      <p className="text-amber-950/90 leading-relaxed">
                        {finding.missing_information}
                      </p>
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => toggleExpanded(finding.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      {isExpanded ? 'Hide' : 'Inspect'} Supporting Evidence (
                      {finding.evidence_refs.length} linked records)
                    </button>

                    {isExpanded && (
                      <div className="mt-2.5 overflow-x-auto border border-slate-200 rounded-md">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                              <th className="py-2 px-3">Record Type</th>
                              <th className="py-2 px-3">Evidence Reference</th>
                              <th className="py-2 px-3">Source</th>
                              <th className="py-2 px-3">Provenance</th>
                              <th className="py-2 px-3">Retrieved</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {finding.evidence_refs.map((ev, idx) => (
                              <tr key={`${finding.id}-ev-${idx}`}>
                                <td className="py-2 px-3 font-mono text-[11px] text-slate-600">
                                  {ev.recordType}
                                </td>
                                <td className="py-2 px-3 text-slate-900 font-medium">
                                  {ev.sourceUrl ? (
                                    <a
                                      href={ev.sourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-blue-700 hover:underline inline-flex items-center gap-1"
                                    >
                                      {ev.label}
                                      <ArrowUpRight className="w-3 h-3 shrink-0" />
                                    </a>
                                  ) : (
                                    ev.label
                                  )}
                                </td>
                                <td className="py-2 px-3 text-slate-700">{ev.sourceName}</td>
                                <td className="py-2 px-3 text-slate-600">{ev.provenanceType}</td>
                                <td className="py-2 px-3 tabular-nums-mono text-[11px] text-slate-500">
                                  {ev.retrievedAt
                                    ? new Date(ev.retrievedAt).toLocaleDateString('en-IN', {
                                        day: '2-digit',
                                        month: 'short',
                                        year: 'numeric',
                                      })
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </SectionPanel>

      {/* Specialist Agent Pipeline Status */}
      {latestRun && (
        <SectionPanel
          title="Coordinated Multi-Agent Pipeline Execution"
          description={`Latest Run ${latestRun.id} · Trigger: ${latestRun.trigger_type} · Started ${new Date(latestRun.started_at).toLocaleString('en-IN')}`}
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Specialist Agent</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Processed</th>
                  <th className="py-2.5 px-4 text-right">Published</th>
                  <th className="py-2.5 px-4 text-right">Rejected (Gate)</th>
                  <th className="py-2.5 px-4">Execution Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {latestRun.steps.map((step) => (
                  <tr key={step.id}>
                    <td className="py-2.5 px-4 font-medium text-slate-900 flex items-center gap-2">
                      <Cpu className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {step.agent_name}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusText
                        label={step.status}
                        tone={
                          step.status === 'completed'
                            ? 'positive'
                            : step.status === 'warning'
                            ? 'warning'
                            : step.status === 'failed'
                            ? 'negative'
                            : 'info'
                        }
                      />
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums-mono text-slate-700">
                      {step.records_processed}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums-mono font-medium text-slate-900">
                      {step.records_published}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums-mono text-slate-600">
                      {step.records_rejected}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{step.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionPanel>
      )}
    </div>
  );
}
