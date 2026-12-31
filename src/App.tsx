/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { MarketOverviewPage } from './pages/MarketOverviewPage';
import { CompetitorIntelligencePage } from './pages/CompetitorIntelligencePage';
import { NewsSignalsPage } from './pages/NewsSignalsPage';
import { CustomerSentimentsPage } from './pages/CustomerSentimentsPage';
import { AiIntelligenceEnginePage } from './pages/AiIntelligenceEnginePage';
import { IntelligenceReportsPage } from './pages/IntelligenceReportsPage';
import { DataSourcesPage } from './pages/DataSourcesPage';
import { AdministrationPage } from './pages/AdministrationPage';
import { SignInPage } from './pages/SignInPage';
import { mmiApi, SignInRequiredError } from './services/mmiApi';
import {
  AdjacentOpportunity,
  GeneratedReportItem,
  NavModuleId,
  ScoringWeights,
  WorkspaceBootstrapPayload,
} from './types/mmi';

export default function App() {
  const [activeModule, setActiveModule] = useState<NavModuleId>('market-overview');
  const [workspace, setWorkspace] = useState<WorkspaceBootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  const loadBootstrap = useCallback(async (autoRefresh = false) => {
    try {
      const data = await mmiApi.bootstrap(autoRefresh);
      setWorkspace(data);
      setLoadError(null);
      setNeedsSignIn(false);
      setIsRefreshing(Boolean(data.statusSummary.activeRunId || data.backgroundRefreshTriggered));
    } catch (err) {
      if (err instanceof SignInRequiredError) {
        // Signed out or session expired: remove the data from the screen too.
        setWorkspace(null);
        setIsRefreshing(false);
        setNeedsSignIn(true);
        return;
      }
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load MyMark Market Intelligence backend.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial non-blocking load on app start (serves persisted SQLite data immediately while refreshing stale feeds in background)
  useEffect(() => {
    loadBootstrap(true);
  }, [loadBootstrap]);

  // Poll orchestrator status while a background run is active, then reload full workspace once completed
  useEffect(() => {
    if (!isRefreshing) return;
    const timer = window.setInterval(async () => {
      try {
        const status = await mmiApi.getOrchestratorStatus();
        setWorkspace((prev) =>
          prev
            ? {
                ...prev,
                statusSummary: status.statusSummary,
                agentRuns: status.agentRuns,
                sources: status.sources,
                ingestionErrors: status.ingestionErrors,
              }
            : prev
        );
        if (!status.statusSummary.activeRunId) {
          setIsRefreshing(false);
          await loadBootstrap(false);
        }
      } catch (err) {
        if (err instanceof SignInRequiredError) await loadBootstrap(false);
        // Keep current workspace visible if transient polling hiccup occurs
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [isRefreshing, loadBootstrap]);

  const handleManualRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await mmiApi.triggerRefresh(true);
      const status = await mmiApi.getOrchestratorStatus();
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              statusSummary: status.statusSummary,
              agentRuns: status.agentRuns,
              sources: status.sources,
              ingestionErrors: status.ingestionErrors,
            }
          : prev
      );
      if (!status.statusSummary.activeRunId) {
        setIsRefreshing(false);
        await loadBootstrap(false);
      }
    } catch {
      setIsRefreshing(false);
    }
  };

  const handleUpdateWeights = async (weights: ScoringWeights) => {
    setWorkspace((prev) => (prev ? { ...prev, scoringWeights: weights } : prev));
    try {
      await mmiApi.updateScoringWeights(weights);
    } catch {
      await loadBootstrap(false);
    }
  };

  const handleAddOpportunity = async (opp: AdjacentOpportunity) => {
    setWorkspace((prev) =>
      prev ? { ...prev, opportunities: [...prev.opportunities, opp] } : prev
    );
    try {
      await mmiApi.createOpportunity(opp);
      await loadBootstrap(false);
    } catch {
      await loadBootstrap(false);
    }
  };

  const handleUpdateOpportunity = async (opp: AdjacentOpportunity) => {
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            opportunities: prev.opportunities.map((o) => (o.id === opp.id ? opp : o)),
          }
        : prev
    );
    try {
      await mmiApi.updateOpportunity(opp.id, opp);
    } catch {
      await loadBootstrap(false);
    }
  };

  const handleDeleteOpportunity = async (id: string) => {
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            opportunities: prev.opportunities.filter((o) => o.id !== id),
          }
        : prev
    );
    try {
      await mmiApi.deleteOpportunity(id);
    } catch {
      await loadBootstrap(false);
    }
  };

  const handleReportGenerated = (report: GeneratedReportItem) => {
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            reports: [report, ...prev.reports.filter((r) => r.id !== report.id)],
          }
        : prev
    );
  };

  if (loading && !workspace) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-md w-full space-y-2 text-center">
          <div className="text-sm font-semibold text-slate-900">
            Loading MyMark Market Intelligence
          </div>
          <p className="text-xs text-slate-500">
            Connecting to SQLite intelligence store and verifying connector status...
          </p>
        </div>
      </div>
    );
  }

  if (needsSignIn) {
    return <SignInPage onSignedIn={() => loadBootstrap(true)} />;
  }

  if (loadError && !workspace) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-red-200 rounded-lg p-6 max-w-md w-full space-y-3">
          <div className="text-sm font-semibold text-red-900">Backend Connection Error</div>
          <p className="text-xs text-red-700 leading-relaxed">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              loadBootstrap(false);
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!workspace) return null;

  return (
    <AppShell
      activeModule={activeModule}
      onSelectModule={setActiveModule}
      statusSummary={workspace.statusSummary}
      refreshing={isRefreshing}
      onManualRefresh={handleManualRefresh}
      authAuthenticated={workspace.auth.authenticated}
      actorName={workspace.auth.session?.actorName}
    >
      {activeModule === 'market-overview' && (
        <MarketOverviewPage
          marketRecords={workspace.marketRecords}
          forecasts={workspace.forecasts}
          statusSummary={workspace.statusSummary}
          onNavigate={setActiveModule}
        />
      )}

      {activeModule === 'competitor-intelligence' && (
        <CompetitorIntelligencePage
          competitors={workspace.competitors}
          products={workspace.competitorProducts}
          newsSignals={workspace.newsSignals}
          sources={workspace.sources}
          onNavigate={setActiveModule}
        />
      )}

      {activeModule === 'news-signals' && (
        <NewsSignalsPage
          signals={workspace.newsSignals}
          auth={workspace.auth}
          onRefreshNeeded={() => loadBootstrap(false)}
          onManualOrchestratorRefresh={handleManualRefresh}
        />
      )}

      {activeModule === 'customer-sentiments' && (
        <CustomerSentimentsPage
          sentiments={workspace.sentiments}
          onRefreshNeeded={() => loadBootstrap(false)}
        />
      )}

      {activeModule === 'ai-intelligence' && (
        <AiIntelligenceEnginePage
          findings={workspace.findings}
          agentRuns={workspace.agentRuns}
          statusSummary={workspace.statusSummary}
          isRefreshing={isRefreshing}
          onManualRefresh={handleManualRefresh}
        />
      )}

      {activeModule === 'intelligence-reports' && (
        <IntelligenceReportsPage
          reports={workspace.reports}
          opportunities={workspace.opportunities}
          scoringWeights={workspace.scoringWeights}
          statusSummary={workspace.statusSummary}
          onReportGenerated={handleReportGenerated}
          onUpdateWeights={handleUpdateWeights}
          onAddOpportunity={handleAddOpportunity}
          onUpdateOpportunity={handleUpdateOpportunity}
          onDeleteOpportunity={handleDeleteOpportunity}
          onLogAudit={() => {}}
        />
      )}

      {activeModule === 'data-sources' && (
        <DataSourcesPage
          sources={workspace.sources}
          ingestionErrors={workspace.ingestionErrors}
          statusSummary={workspace.statusSummary}
          auth={workspace.auth}
          onRefreshWorkspace={() => loadBootstrap(false)}
          onNavigateAdmin={() => setActiveModule('administration')}
        />
      )}

      {activeModule === 'administration' && (
        <AdministrationPage
          auth={workspace.auth}
          agentRuns={workspace.agentRuns}
          users={workspace.users}
          statusSummary={workspace.statusSummary}
          isRefreshing={isRefreshing}
          onManualRefresh={handleManualRefresh}
          onRefreshWorkspace={() => loadBootstrap(false)}
        />
      )}
    </AppShell>
  );
}
