import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  AgentRunItem,
  AuthState,
  StatusSummary,
  WorkspaceUserItem,
} from '../types/mmi';
import { mmiApi, setAdminBearerToken } from '../services/mmiApi';
import {
  PageHeader,
  SectionPanel,
  StatusText,
} from '../components/ui/EnterprisePrimitives';

interface AdministrationPageProps {
  auth: AuthState;
  agentRuns: AgentRunItem[];
  users: WorkspaceUserItem[];
  statusSummary: StatusSummary;
  isRefreshing: boolean;
  onManualRefresh: () => void;
  onRefreshWorkspace: () => Promise<void>;
}

const ROLES: WorkspaceUserItem['role'][] = [
  'Executive',
  'Strategy Analyst',
  'Category Manager',
  'Commercial Lead',
  'Administrator',
];

export function AdministrationPage({
  auth,
  agentRuns,
  users,
  statusSummary,
  isRefreshing,
  onManualRefresh,
  onRefreshWorkspace,
}: AdministrationPageProps) {
  // Auth form state
  const [actorName, setActorName] = useState('Strategy Admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState<{ tone: 'positive' | 'negative'; text: string } | null>(null);

  // User form state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<WorkspaceUserItem['role']>('Strategy Analyst');
  const [newBu, setNewBu] = useState('Power Tools Research Workspace');
  const [userBusy, setUserBusy] = useState(false);
  const [userMsg, setUserMsg] = useState<string | null>(null);

  // Expanded agent runs
  const [expandedRunIds, setExpandedRunIds] = useState<Record<string, boolean>>({});

  const toggleRun = (id: string) => {
    setExpandedRunIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleClaimOrLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg(null);
    if (auth.requiresClaim && password !== confirmPassword) {
      setAuthMsg({ tone: 'negative', text: 'Passphrases do not match.' });
      return;
    }
    setAuthBusy(true);
    try {
      const res = auth.requiresClaim
        ? await mmiApi.claimAdmin(password, actorName.trim() || 'Workspace Admin')
        : await mmiApi.loginAdmin(password, actorName.trim() || 'Workspace Admin');
      setAdminBearerToken(res.token);
      setPassword('');
      setConfirmPassword('');
      await onRefreshWorkspace();
      setAuthMsg({
        tone: 'positive',
        text: auth.requiresClaim
          ? `Admin workspace claimed and signed in as ${res.session.actorName}.`
          : `Signed in as ${res.session.actorName}.`,
      });
    } catch (err) {
      setAuthMsg({
        tone: 'negative',
        text: err instanceof Error ? err.message : 'Authentication failed.',
      });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    setAuthBusy(true);
    try {
      await mmiApi.logoutAdmin();
    } catch {
      // Clear local memory token regardless
    } finally {
      setAdminBearerToken(null);
      await onRefreshWorkspace();
      setAuthBusy(false);
      setAuthMsg({ tone: 'positive', text: 'Signed out of administrator session.' });
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated || !newName.trim() || !newEmail.trim()) return;
    setUserBusy(true);
    setUserMsg(null);
    try {
      await mmiApi.addUser({
        name: newName.trim(),
        email: newEmail.trim(),
        role: newRole,
        business_unit: newBu.trim() || 'Power Tools',
      });
      setNewName('');
      setNewEmail('');
      await onRefreshWorkspace();
      setUserMsg('Added workspace user to SQLite directory.');
    } catch (err) {
      setUserMsg(err instanceof Error ? err.message : 'Unable to add user.');
    } finally {
      setUserBusy(false);
    }
  };

  const handleRoleChange = async (userId: string, role: WorkspaceUserItem['role']) => {
    if (!auth.authenticated) return;
    try {
      await mmiApi.updateUserRole(userId, role);
      await onRefreshWorkspace();
    } catch (err) {
      setUserMsg(err instanceof Error ? err.message : 'Unable to update role.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Governance & Administration"
        subtitle="Server-verified administrator authentication, multi-agent orchestrator execution audit trail, workspace RBAC directory, and SQLite persistence architecture."
        actions={
          <button
            type="button"
            onClick={onManualRefresh}
            disabled={isRefreshing || !auth.authenticated}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-md cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            {isRefreshing ? 'Pipeline Running...' : auth.authenticated ? 'Trigger Full Agent Run' : 'Admin Sign-In Required'}
          </button>
        }
      />

      {/* Server-Verified Admin Authentication */}
      <SectionPanel
        title="Administrator Access Control"
        description={
          auth.mode === 'env_configured'
            ? 'Server authentication is configured via MMI_ADMIN_PASSCODE environment secret.'
            : auth.mode === 'claimed'
            ? 'Workspace admin password has been claimed and salted-hashed on the server.'
            : 'First-run setup: claim the administrator password to lock configuration endpoints.'
        }
        headerRight={
          <StatusText
            label={
              auth.authenticated
                ? `Signed In · ${auth.session?.actorName}`
                : auth.requiresClaim
                ? 'First-Run Setup Required'
                : 'Read-Only Session'
            }
            tone={
              auth.authenticated ? 'positive' : auth.requiresClaim ? 'warning' : 'neutral'
            }
          />
        }
      >
        {authMsg && (
          <div
            className={`mb-4 px-3.5 py-2.5 text-xs rounded-md border ${
              authMsg.tone === 'positive'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {authMsg.text}
          </div>
        )}

        {auth.authenticated ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-slate-50 border border-slate-200 rounded-md">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs space-y-0.5">
                <div className="font-semibold text-slate-900">
                  Active Administrator Session ({auth.session?.actorName})
                </div>
                <p className="text-slate-600">
                  Bearer session token is held strictly in browser memory and validated server-side against SQLite `auth_sessions`. Connector registration, source toggles, and user directory mutations are unlocked.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={authBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={handleClaimOrLogin} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Administrator Name
              </label>
              <input
                type="text"
                required
                value={actorName}
                onChange={(e) => setActorName(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
              />
            </div>
            <div className={auth.requiresClaim ? 'md:col-span-3' : 'md:col-span-6'}>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {auth.requiresClaim ? 'Create Admin Passphrase (min 10 chars)' : 'Admin Passphrase'}
              </label>
              <input
                type="password"
                required
                minLength={auth.requiresClaim ? 10 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  auth.requiresClaim ? 'Enter strong passphrase...' : 'Enter configured passphrase'
                }
                className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
              />
            </div>
            {auth.requiresClaim && (
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Confirm Passphrase
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter passphrase"
                  className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
                />
              </div>
            )}
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-md cursor-pointer whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {authBusy
                  ? 'Verifying...'
                  : auth.requiresClaim
                  ? 'Claim Admin Access'
                  : 'Sign In as Admin'}
              </button>
            </div>
          </form>
        )}
      </SectionPanel>

      {/* Multi-Agent Orchestrator Execution History */}
      <SectionPanel
        title="Multi-Agent Orchestrator Execution History"
        description="Complete run audit trail across MarketResearchAgent, CompetitorIntelligenceAgent, NewsSignalsAgent, SentimentAnalysisAgent, IntelligenceSynthesisAgent, and ReportingAgent"
        noPadding
      >
        {agentRuns.length === 0 ? (
          <div className="p-5 text-xs text-slate-500">
            No orchestrator runs logged yet. Trigger a refresh to populate execution history.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {agentRuns.map((run) => {
              const expanded = Boolean(expandedRunIds[run.id]);
              return (
                <div key={run.id} className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span className="font-mono font-semibold text-slate-900">{run.id}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <StatusText
                          label={run.status.replace(/_/g, ' ')}
                          tone={
                            run.status === 'completed'
                              ? 'positive'
                              : run.status === 'completed_with_warnings'
                              ? 'warning'
                              : run.status === 'failed'
                              ? 'negative'
                              : 'info'
                          }
                        />
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-500">Trigger: {run.trigger_type}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Started {new Date(run.started_at).toLocaleString('en-IN')}
                        {run.completed_at
                          ? ` · Finished ${new Date(run.completed_at).toLocaleTimeString('en-IN')}`
                          : ' · In progress'}
                        {' · '}
                        {run.new_records_count} new raw records · {run.findings_published} findings published
                      </div>
                      {run.summary_note && (
                        <div className="text-xs text-slate-700 pt-0.5">{run.summary_note}</div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleRun(run.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer shrink-0"
                    >
                      {expanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      {expanded ? 'Hide' : 'Inspect'} {run.steps.length} Agent Steps
                    </button>
                  </div>

                  {expanded && run.steps.length > 0 && (
                    <div className="mt-3 overflow-x-auto border border-slate-200 rounded-md">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                            <th className="py-2 px-3">Agent</th>
                            <th className="py-2 px-3">Status</th>
                            <th className="py-2 px-3 text-right">Processed</th>
                            <th className="py-2 px-3 text-right">Published</th>
                            <th className="py-2 px-3 text-right">Rejected</th>
                            <th className="py-2 px-3">Message</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {run.steps.map((st) => (
                            <tr key={st.id}>
                              <td className="py-2 px-3 font-medium text-slate-900 flex items-center gap-1.5">
                                <Cpu className="w-3 h-3 text-slate-400 shrink-0" />
                                {st.agent_name}
                              </td>
                              <td className="py-2 px-3">
                                <StatusText
                                  label={st.status}
                                  tone={
                                    st.status === 'completed'
                                      ? 'positive'
                                      : st.status === 'warning'
                                      ? 'warning'
                                      : st.status === 'failed'
                                      ? 'negative'
                                      : 'info'
                                  }
                                />
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums-mono">
                                {st.records_processed}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums-mono font-medium">
                                {st.records_published}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums-mono">
                                {st.records_rejected}
                              </td>
                              <td className="py-2 px-3 text-slate-600">{st.message}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SectionPanel>

      {/* Workspace User & Role Directory */}
      <SectionPanel
        title="Workspace Users & Role Permissions"
        description="Persisted in SQLite workspace_users table · Mutations require an authenticated administrator session"
      >
        <div className="space-y-4">
          {userMsg && (
            <div className="px-3 py-2 text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded-md">
              {userMsg}
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">User</th>
                  <th className="py-2.5 px-4">Business Unit</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Last Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {u.name}
                      </div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{u.business_unit}</td>
                    <td className="py-2.5 px-4">
                      {auth.authenticated ? (
                        <select
                          aria-label={`Role for ${u.name}`}
                          value={u.role}
                          onChange={(e) =>
                            handleRoleChange(u.id, e.target.value as WorkspaceUserItem['role'])
                          }
                          className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-700 font-medium">{u.role}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusText
                        label={u.status}
                        tone={u.status === 'Active' ? 'positive' : 'neutral'}
                      />
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 tabular-nums-mono">{u.last_active}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {auth.authenticated && (
            <form onSubmit={handleAddUser} className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2">
              <div className="md:col-span-3">
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
                />
              </div>
              <div className="md:col-span-3">
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="name@bosch-pt.example"
                  className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
                />
              </div>
              <div className="md:col-span-2">
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as WorkspaceUserItem['role'])}
                  className="w-full text-xs border border-slate-200 rounded-md px-2.5 py-2 bg-white"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <input
                  type="text"
                  value={newBu}
                  onChange={(e) => setNewBu(e.target.value)}
                  placeholder="Business Unit"
                  className="w-full text-xs border border-slate-200 rounded-md px-3 py-2"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={userBusy}
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add User
                </button>
              </div>
            </form>
          )}
        </div>
      </SectionPanel>

      {/* Architecture & Schema Overview */}
      <SectionPanel
        title="Backend Persistence & Architecture Reference"
        description="Summary of the relational SQLite schema, migration runner, and security controls"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-700">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1">
            <div className="font-semibold text-slate-900">Relational SQLite Store</div>
            <p className="leading-relaxed">
              Versioned SQL migrations (`server/db/migrations/001_initial_schema.sql`) separate immutable `raw_source_records` from normalized domain tables (`market_records`, `news_signals`, `sentiment_observations`) and AI-generated `intelligence_findings` & `generated_reports`.
            </p>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1">
            <div className="font-semibold text-slate-900">Validation & Privacy Gates</div>
            <p className="leading-relaxed">
              Publication validators reject unlinked findings, strip HTML/instruction patterns from untrusted external feeds, block personal email/phone strings from sentiment records, and enforce approved public outbound hosts.
            </p>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1">
            <div className="font-semibold text-slate-900">Active Platform Telemetry</div>
            <p className="leading-relaxed">
              {statusSummary.connectedSources} of {statusSummary.totalSources} connectors live ·{' '}
              {statusSummary.rawRecordsStored.toLocaleString('en-IN')} raw records archived ·{' '}
              {agentRuns.length} orchestrator runs recorded.
            </p>
          </div>
        </div>
      </SectionPanel>
    </div>
  );
}
