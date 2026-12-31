import {
  AdjacentOpportunity,
  AiAskResponse,
  GeneratedReportItem,
  ScoringWeights,
  WorkspaceBootstrapPayload,
} from '../types/mmi';

// Auth token is kept strictly in memory (never localStorage/sessionStorage)
let inMemoryAdminToken: string | null = null;

export function setAdminBearerToken(token: string | null) {
  inMemoryAdminToken = token;
}

export function getAdminBearerToken(): string | null {
  return inMemoryAdminToken;
}

export class SignInRequiredError extends Error {}

export interface AuthStatus {
  mode: 'env_configured' | 'claimed' | 'unclaimed';
  requiresClaim: boolean;
  authenticated: boolean;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) || {}),
  };
  if (inMemoryAdminToken) {
    headers.Authorization = `Bearer ${inMemoryAdminToken}`;
  }

  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.code === 'SIGN_IN_REQUIRED') {
    inMemoryAdminToken = null;
    throw new SignInRequiredError(data.error);
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const mmiApi = {
  authStatus: () => apiFetch<AuthStatus>('/api/auth/status'),

  bootstrap: (autoRefresh = true) =>
    apiFetch<WorkspaceBootstrapPayload>(
      `/api/workspace/bootstrap?autoRefresh=${autoRefresh ? '1' : '0'}`
    ),

  triggerRefresh: (force = true) =>
    apiFetch<{ runId: string | null; status: string; deduplicated: boolean; message: string }>(
      '/api/orchestrator/refresh',
      {
        method: 'POST',
        body: JSON.stringify({ force }),
      }
    ),

  getOrchestratorStatus: () =>
    apiFetch<Pick<WorkspaceBootstrapPayload, 'statusSummary' | 'agentRuns' | 'sources' | 'ingestionErrors'>>(
      '/api/orchestrator/status'
    ),

  syncSource: (sourceId: string) =>
    apiFetch<{ sourceId: string; status: string; fetchedCount: number; insertedCount: number; errorMessage?: string }>(
      `/api/sources/${encodeURIComponent(sourceId)}/sync`,
      { method: 'POST' }
    ),

  updateSource: (sourceId: string, body: { enabled?: boolean; refresh_interval_minutes?: number }) =>
    apiFetch(`/api/sources/${encodeURIComponent(sourceId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  registerSource: (body: {
    name: string;
    source_type: string;
    connector_kind: string;
    endpoint_url?: string;
    required_env_var?: string;
    licensing_notes?: string;
    refresh_interval_minutes?: number;
  }) =>
    apiFetch('/api/sources', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  sendTestWebhook: (body: {
    eventId: string;
    headline: string;
    summary: string;
    signalCategory: string;
    priorityLevel: 'High' | 'Medium' | 'Low';
    region: string;
    competitorTags: string[];
  }) =>
    apiFetch<{ ingested: boolean; duplicate: boolean }>(
      '/api/webhooks/ingest/erp_webhook_ingest',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  askAiEngine: (question: string) =>
    apiFetch<AiAskResponse>('/api/ai/ask', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  generateReport: (body: {
    reportType: GeneratedReportItem['report_type'];
    reportingPeriod: string;
    audience: string;
    customTitle?: string;
  }) =>
    apiFetch<GeneratedReportItem>('/api/reports/generate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  addSentimentNote: (body: {
    category: string;
    region: string;
    segment: string;
    theme: string;
    sentimentPolarity: 'Positive' | 'Neutral' | 'Negative' | 'Mixed';
    excerpt: string;
    sourceName: string;
  }) =>
    apiFetch('/api/sentiment/observations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateScoringWeights: (weights: ScoringWeights) =>
    apiFetch('/api/scoring-weights', {
      method: 'PUT',
      body: JSON.stringify({ weights }),
    }),

  createOpportunity: (opp: Partial<AdjacentOpportunity>) =>
    apiFetch('/api/opportunities', {
      method: 'POST',
      body: JSON.stringify(opp),
    }),

  updateOpportunity: (id: string, opp: Partial<AdjacentOpportunity>) =>
    apiFetch(`/api/opportunities/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(opp),
    }),

  deleteOpportunity: (id: string) =>
    apiFetch(`/api/opportunities/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  claimAdmin: (password: string, actorName: string) =>
    apiFetch<{ token: string; session: { actorName: string; role: string } }>('/api/auth/claim', {
      method: 'POST',
      body: JSON.stringify({ password, actorName }),
    }),

  loginAdmin: (password: string, actorName: string) =>
    apiFetch<{ token: string; session: { actorName: string; role: string } }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password, actorName }),
    }),

  logoutAdmin: () =>
    apiFetch('/api/auth/logout', { method: 'POST' }),

  addUser: (body: { name: string; email: string; role: string; business_unit: string }) =>
    apiFetch('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateUserRole: (id: string, role: string) =>
    apiFetch(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
};
