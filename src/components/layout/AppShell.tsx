import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Compass,
  Database,
  FileSpreadsheet,
  Menu,
  MessageSquareText,
  Radio,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { NavItem, NavModuleId, StatusSummary } from '../../types/mmi';

export const SIX_MODULE_NAV: NavItem[] = [
  {
    id: 'market-overview',
    label: 'Market Overview',
    section: 'Core Modules',
    description: 'Market size, macro indicators, regional demand, categories, and assumption-backed forecasts',
  },
  {
    id: 'competitor-intelligence',
    label: 'Competitor Intelligence',
    section: 'Core Modules',
    description: 'Peer portfolios, launches, channel footprint, and SKU pricing clarity',
  },
  {
    id: 'news-signals',
    label: 'News & Signal Monitoring',
    section: 'Core Modules',
    description: 'Live industry RSS feeds, policy/supply-chain alerts, and webhook event ingestion',
  },
  {
    id: 'customer-sentiments',
    label: 'Customer & Market Sentiments',
    section: 'Core Modules',
    description: 'Observed public feedback separated from inferred conclusions across segments',
  },
  {
    id: 'ai-intelligence',
    label: 'AI Intelligence Engine',
    section: 'Core Modules',
    description: 'Cross-module correlation, evidence-linked findings, confidence scoring, and Q&A',
  },
  {
    id: 'intelligence-reports',
    label: 'Intelligence Reports',
    section: 'Core Modules',
    description: 'Structured reports with citations, data coverage, and adjacent opportunity portfolio',
  },
  {
    id: 'data-sources',
    label: 'Data Sources & Connectors',
    section: 'Platform',
    description: 'Live connector registry, Not Connected enterprise integrations, and error logs',
  },
  {
    id: 'administration',
    label: 'Governance & Admin',
    section: 'Platform',
    description: 'Administrator sign-in, agent run history, role access, and platform architecture',
  },
];

const MODULE_ICONS: Record<NavModuleId, React.ComponentType<{ className?: string }>> = {
  'market-overview': BarChart3,
  'competitor-intelligence': Compass,
  'news-signals': Radio,
  'customer-sentiments': MessageSquareText,
  'ai-intelligence': Bot,
  'intelligence-reports': FileSpreadsheet,
  'data-sources': Database,
  administration: Settings,
};

interface AppShellProps {
  activeModule: NavModuleId;
  onSelectModule: (id: NavModuleId) => void;
  statusSummary: StatusSummary | null;
  refreshing: boolean;
  onManualRefresh: () => void;
  authAuthenticated: boolean;
  actorName?: string;
  children: React.ReactNode;
}

function formatShortTimestamp(iso: string | null): string {
  if (!iso) return 'Awaiting first sync';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function AppShell({
  activeModule,
  onSelectModule,
  statusSummary,
  refreshing,
  onManualRefresh,
  authAuthenticated,
  actorName,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNav = SIX_MODULE_NAV.find((n) => n.id === activeModule) ?? SIX_MODULE_NAV[0];
  const sections: ('Core Modules' | 'Platform')[] = ['Core Modules', 'Platform'];

  const handleNavClick = (id: NavModuleId) => {
    onSelectModule(id);
    setMobileMenuOpen(false);
  };

  const isRunning = Boolean(refreshing || statusSummary?.activeRunId);

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200 select-none">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('market-overview')}
          className="flex items-center gap-3 text-left cursor-pointer"
        >
          <div className="w-8 h-8 rounded bg-blue-700 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 text-white" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M4 18V6l5 6 5-6v12" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M18 18V9" strokeLinecap="round" />
              <circle cx="18" cy="6" r="1" fill="currentColor" />
            </svg>
          </div>
          <div className="leading-tight">
            <div className="font-semibold text-sm text-white tracking-tight whitespace-nowrap">
              MyMark MMI
            </div>
            <div className="text-[11px] text-slate-400 whitespace-nowrap">
              Industrial Intelligence
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Primary navigation">
        {sections.map((sectionName) => {
          const items = SIX_MODULE_NAV.filter((item) => item.section === sectionName);
          return (
            <div key={sectionName}>
              <div className="px-3 mb-2 text-xs font-medium text-slate-400">
                {sectionName}
              </div>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const Icon = MODULE_ICONS[item.id];
                  const isActive = item.id === activeModule;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleNavClick(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-white' : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('administration')}
          className="w-full flex items-center gap-3 text-left p-1.5 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <div
            aria-hidden="true"
            className="w-9 h-9 rounded-md bg-blue-700 text-white text-xs font-semibold flex items-center justify-center shrink-0 border border-blue-500/40"
          >
            MM
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-white truncate">
              {actorName || 'Workspace Viewer'}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {authAuthenticated ? 'Admin Signed In' : 'Read-Only Viewer'}
            </div>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <aside className="hidden lg:block w-[264px] shrink-0 border-r border-slate-800 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[272px] max-w-[85vw] h-full z-10 shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb trail left, 1-2 primary actions right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">MyMark MMI</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="text-slate-500 hidden md:inline whitespace-nowrap">
                {currentNav.section}
              </span>
              <span className="text-slate-300 hidden md:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{currentNav.label}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => (authAuthenticated ? onManualRefresh() : onSelectModule('administration'))}
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRunning ? 'animate-spin text-blue-700' : ''}`} />
              {isRunning ? 'Agents Running...' : authAuthenticated ? 'Refresh Intelligence' : 'Admin Sign-In'}
            </button>
            {activeModule !== 'ai-intelligence' && (
              <button
                type="button"
                onClick={() => onSelectModule('ai-intelligence')}
                className="hidden sm:inline-flex items-center px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                AI Intelligence Engine
              </button>
            )}
          </div>
        </header>

        {!authAuthenticated && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 sm:px-6 lg:px-8 py-2.5 text-xs text-amber-900" role="status">
            <span>Read-only workspace. Administrator sign-in is required for manual refresh, AI queries, report generation and data changes.</span>
            <button
              type="button"
              onClick={() => onSelectModule('administration')}
              className="font-semibold underline underline-offset-2"
            >
              Open Governance
            </button>
          </div>
        )}

        {/* Non-blocking Intelligence Freshness & Source Connectivity Bar */}
        {statusSummary && (
          <div className="no-print bg-slate-100/90 border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-2">
            <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Last Updated:{' '}
                  <strong className="font-medium text-slate-900 tabular-nums-mono">
                    {formatShortTimestamp(statusSummary.lastUpdatedAt)}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>
                  Sources:{' '}
                  <strong className="font-medium text-slate-900 tabular-nums-mono">
                    {statusSummary.connectedSources}/{statusSummary.totalSources} Connected · {statusSummary.coveragePct}% source ratio
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>
                  Orchestrator:{' '}
                  <strong className={`font-medium ${isRunning ? 'text-blue-700' : 'text-emerald-700'}`}>
                    {isRunning ? 'Background Refresh Active' : 'Idle · Ready'}
                  </strong>
                </span>
                {statusSummary.errorSources > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => onSelectModule('data-sources')}
                      className="font-medium text-red-700 hover:underline cursor-pointer"
                    >
                      {statusSummary.errorSources} Source Error(s)
                    </button>
                  </>
                )}
              </div>

              {statusSummary.notConnectedSources > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectModule('data-sources')}
                  className="inline-flex items-center gap-1.5 text-amber-800 hover:text-amber-900 cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {statusSummary.notConnectedSources} enterprise feeds Not Connected (brand sizing & SKU prices are illustrative)
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
