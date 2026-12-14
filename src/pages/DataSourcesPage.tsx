import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Database,
  Lock,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  AuthState,
  DataSourceItem,
  IngestionErrorItem,
  StatusSummary,
} from '../types/mmi';
import { mmiApi } from '../services/mmiApi';
import {
  KpiMetricCard,
  PageHeader,
  SectionPanel,
  StatusText,
} from '../components/ui/EnterprisePrimitives';

interface DataSourcesPageProps {
  sources: DataSourceItem[];
  ingestionErrors: IngestionErrorItem[];
  statusSummary: StatusSummary;
  auth: AuthState;
  onRefreshWorkspace: () => Promise<void>;
  onNavigateAdmin: () => void;
}

export function DataSourcesPage({
  sources,
  ingestionErrors,
  statusSummary,
  auth,
  onRefreshWorkspace,
  onNavigateAdmin,
}: DataSourcesPageProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'connected' | 'not_connected' | 'error'>('all');
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'positive' | 'warning' | 'negative'; text: string } | null>(null);
  const [showRegister, setShowRegister] = useState(false);

  // Register connector form state
  const [name, setName] = useState('');
  const [sourceType, setSourceType] = useState('news_signals');
  const [connectorKind, setConnectorKind] = useState('rss');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [requiredEnvVar, setRequiredEnvVar] = useState('');
  const [licensingNotes, setLicensingNotes] = useState('');
  const [refreshMinutes, setRefreshMinutes] = useState('360');
  const [registering, setRegistering] = useState(false);

  const filteredSources = useMemo(() => {
    return sources.filter((s) => {
      if (statusFilter === 'all') return true;
      return s.connection_status === statusFilter;
    });
  }, [sources, statusFilter]);

  const handleSyncSource = async (source: DataSourceItem) => {
    if (!auth.authenticated) {
      onNavigateAdmin();
      return;
    }
    setSyncingId(source.id);
    setFeedback(null);
    try {
      const res = await mmiApi.syncSource(source.id);
      await onRefreshWorkspace();
      if (res.status === 'not_connected') {
        setFeedback({
          tone: 'warning',
          text: `${source.name}: Not connected (${res.errorMessage || 'credentials required'}).`,
        });
      } else if (res.status === 'error') {
        setFeedback({
          tone: 'negative',
          text: `${source.name}: Sync error — ${res.errorMessage || 'upstream unreachable'}.`,
        });
      } else {
        setFeedback({
          tone: 'positive',
          text: `${source.name}: Synced successfully (${res.fetchedCount} fetched, ${res.insertedCount} new raw records stored).`,
        });
      }
    } catch (err) {
      setFeedback({
        tone: 'negative',
        text: err instanceof Error ? err.message : 'Failed to sync connector.',
      });
    } finally {
      setSyncingId(null);
    }
  };

  const handleToggleEnabled = async (source: DataSourceItem) => {
    if (!auth.authenticated) {
      onNavigateAdmin();
      return;
    }
    setFeedback(null);
    try {
      await mmiApi.updateSource(source.id, { enabled: source.enabled === 0 });
      await onRefreshWorkspace();
      setFeedback({
        tone: 'positive',
        text: `${source.name} ${source.enabled === 0 ? 'enabled' : 'disabled'}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'negative',
        text: err instanceof Error ? err.message : 'Unable to update source configuration.',
      });
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onNavigateAdmin();
      return;
    }
    setRegistering(true);
    setFeedback(null);
    try {
      await mmiApi.registerSource({
        name: name.trim(),
        source_type: sourceType,
        connector_kind: connectorKind,
        endpoint_url: endpointUrl.trim() || undefined,
        required_env_var: requiredEnvVar.trim() || undefined,
        licensing_notes: licensingNotes.trim() || undefined,
        refresh_interval_minutes: Math.max(15, Number(refreshMinutes) || 360),
      });
      await onRefreshWorkspace();
      setName('');
      setEndpointUrl('');
      setRequiredEnvVar('');
      setLicensingNotes('');
      setShowRegister(false);
      setFeedback({
        tone: 'positive',
        text: 'Registered new connector in SQLite source registry.',
      });
    } catch (err) {
      setFeedback({
        tone: 'negative',
        text: err instanceof Error ? err.message : 'Failed to register connector.',
      });
    } finally {
      setRegistering(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Sources & Connectors"
        subtitle="Live registry of public API/RSS connectors, inbound webhooks, and enterprise feeds. Unconfigured enterprise data sources are explicitly labelled Not Connected and never fabricated."
        actions={
          auth.authenticated ? (
            <button
              type="button"
              onClick={() => setShowRegister((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Register Connector
            </button>
          ) : (
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              Admin Sign-In to Configure
            </button>
          )
        }
      />

      {/* Connector KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetricCard
          label="Connected Live Sources"
          value={`${statusSummary.connectedSources} / ${statusSummary.totalSources}`}
          delta={`${statusSummary.coveragePct}% Source ratio`}
          deltaTone="positive"
        />
        <KpiMetricCard
          label="Enterprise Feeds Not Connected"
          value={String(statusSummary.notConnectedSources)}
          delta="Credentials required"
          deltaTone="warning"
          footnote="Honest gap reporting"
        />
        <KpiMetricCard
          label="Immutable Raw Records"
          value={statusSummary.rawRecordsStored.toLocaleString('en-IN')}
          delta="Deduplicated in SQLite"
          deltaTone="info"
        />
        <KpiMetricCard
          label="Logged Ingestion Errors"
          value={String(ingestionErrors.length)}
          delta={ingestionErrors.length === 0 ? 'All active connectors healthy' : 'Inspect error log'}
          deltaTone={ingestionErrors.length === 0 ? 'positive' : 'warning'}
        />
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 text-xs rounded-md border ${
            feedback.tone === 'positive'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : feedback.tone === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
          role="status"
        >
          {feedback.text}
        </div>
      )}

      {/* Register New Connector Form (Admin-only) */}
      {showRegister && auth.authenticated && (
        <SectionPanel
          title="Register Data Source Connector"
          description="Public endpoints are validated against approved public hosts; enterprise connectors remain Not Connected until environment credentials are supplied."
          headerRight={
            <button
              type="button"
              onClick={() => setShowRegister(false)}
              className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              aria-label="Close register form"
            >
              <X className="w-4 h-4" />
            </button>
          }
        >
          <form onSubmit={handleRegister} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Connector Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., BIS Standards RSS Bulletin"
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Target Module Domain</label>
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                <option value="macro_market">Market Overview (Macro / Sizing)</option>
                <option value="news_signals">News & Signal Monitoring</option>
                <option value="sentiment_public">Customer & Market Sentiments</option>
                <option value="competitor_pricing">Competitor Pricing / Catalog</option>
                <option value="trade_customs">Customs & Import Volumes</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Connector Type</label>
              <select
                value={connectorKind}
                onChange={(e) => setConnectorKind(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                <option value="rss">Public RSS Feed</option>
                <option value="json_rest">Public JSON REST API</option>
                <option value="enterprise_api">Enterprise API (Requires Env Secret)</option>
                <option value="webhook">Inbound Webhook Receiver</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Endpoint URL (Optional for enterprise/webhook)
              </label>
              <input
                type="url"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder="https://news.google.com/rss/search?q=..."
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Refresh Interval (Minutes)
              </label>
              <input
                type="number"
                min={15}
                value={refreshMinutes}
                onChange={(e) => setRefreshMinutes(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 tabular-nums-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Required Env Var (Optional)
              </label>
              <input
                type="text"
                value={requiredEnvVar}
                onChange={(e) => setRequiredEnvVar(e.target.value)}
                placeholder="e.g., CUSTOMS_API_KEY"
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2 font-mono"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Licensing & Compliance Notes
              </label>
              <input
                type="text"
                value={licensingNotes}
                onChange={(e) => setLicensingNotes(e.target.value)}
                placeholder="Permitted public RSS/API usage or licensed vendor contract reference"
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
              />
            </div>
            <div className="md:col-span-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRegister(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={registering}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
              >
                {registering ? 'Saving...' : 'Save Connector'}
              </button>
            </div>
          </form>
        </SectionPanel>
      )}

      {/* Source Registry Table */}
      <SectionPanel
        title="Source Connector Registry"
        description="Every configured public API, RSS feed, webhook receiver, and pending enterprise integration"
        headerRight={
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['all', 'connected', 'not_connected', 'error'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {st === 'all'
                  ? 'All'
                  : st === 'connected'
                  ? 'Connected'
                  : st === 'not_connected'
                  ? 'Not Connected'
                  : 'Error'}
              </button>
            ))}
          </div>
        }
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                <th className="py-3 px-4">Connector & Domain</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Auth / Credentials</th>
                <th className="py-3 px-4">Cadence & Last Refresh</th>
                <th className="py-3 px-4">Availability & Licensing</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSources.map((src) => {
                const isSyncing = syncingId === src.id;
                return (
                  <tr key={src.id} className="align-top hover:bg-slate-50/60">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <Database className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {src.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {src.source_type} · {src.connector_kind} · {src.reliability_tier}
                      </div>
                      {src.endpoint_url && (
                        <a
                          href={src.endpoint_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-0.5 text-[11px] text-blue-700 hover:underline font-mono max-w-xs truncate"
                        >
                          {src.endpoint_url}
                          <ArrowUpRight className="w-3 h-3 shrink-0" />
                        </a>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusText
                        label={
                          src.connection_status === 'connected'
                            ? 'Connected'
                            : src.connection_status === 'not_connected'
                            ? 'Not Connected'
                            : src.connection_status === 'error'
                            ? 'Sync Error'
                            : 'Disabled'
                        }
                        tone={
                          src.connection_status === 'connected'
                            ? 'positive'
                            : src.connection_status === 'not_connected'
                            ? 'warning'
                            : src.connection_status === 'error'
                            ? 'negative'
                            : 'neutral'
                        }
                      />
                      {src.last_error && (
                        <div className="mt-1 text-[11px] text-red-700 max-w-[200px] whitespace-normal">
                          {src.last_error}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-slate-700">{src.auth_method}</div>
                      {src.required_env_var && (
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                          Env: {src.required_env_var}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap tabular-nums-mono">
                      <div className="text-slate-700">Every {src.refresh_interval_minutes} min</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {src.last_successful_refresh_at
                          ? new Date(src.last_successful_refresh_at).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Never synced'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="text-slate-700 leading-snug">{src.data_availability_note}</div>
                      <div className="mt-1 text-[11px] text-slate-500 leading-snug">
                        {src.licensing_notes}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isSyncing || src.connector_kind === 'webhook'}
                          onClick={() => handleSyncSource(src)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                          {src.connector_kind === 'webhook' ? 'Push Only' : 'Sync'}
                        </button>
                        {auth.authenticated && (
                          <button
                            type="button"
                            onClick={() => handleToggleEnabled(src)}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded cursor-pointer"
                          >
                            {src.enabled ? 'Disable' : 'Enable'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionPanel>

      {/* Ingestion Errors Log */}
      <SectionPanel
        title="Recent Ingestion & Connector Errors"
        description="Structured error trace persisted by the connector runner and agent pipeline without halting healthy connectors"
        noPadding
      >
        {ingestionErrors.length === 0 ? (
          <div className="p-5 text-xs text-slate-500">
            No connector or ingestion errors recorded in SQLite.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Source ID</th>
                  <th className="py-2.5 px-4">Stage</th>
                  <th className="py-2.5 px-4">Error Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ingestionErrors.map((err) => (
                  <tr key={err.id}>
                    <td className="py-2.5 px-4 tabular-nums-mono text-slate-500 whitespace-nowrap">
                      {new Date(err.occurred_at).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700">
                      {err.source_id || 'orchestrator'}
                    </td>
                    <td className="py-2.5 px-4 text-amber-800 font-medium flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {err.stage}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{err.error_message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionPanel>
    </div>
  );
}
