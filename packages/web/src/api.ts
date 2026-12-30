import { translateServerMessage } from "./i18n";

export interface User {
  id: string;
  email: string;
  role: string;
  createdAt: string;
}

export interface Tenant {
  id: string;
  name: string;
  createdAt: string;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  user: User;
  tenant: Tenant | null;
}

export interface Project {
  id: string;
  serial: number;
  name: string;
  language: string;
  note: string | null;
  createdAt: string;
  snippetCount?: number;
  lastIssuedAt?: string | null;
}

export interface Snippet {
  serial: number;
  projectId: string;
  language: string;
  variant: number;
  fileName: string;
  className: string;
  note: string | null;
  status: string;
  issuedAt: string;
  revokedAt: string | null;
  code?: string;
}

export interface KeyRecord {
  id: string;
  label: string;
  hint: string;
  status: string;
  createdAt: string;
  retiredAt: string | null;
  snippetCount: number;
}

export interface LicenseRecord {
  id: string;
  lid: string;
  status: string;
  projectId: string | null;
  projectName: string | null;
  features: string[];
  seats: number;
  seatsUsed: number;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  fingerprint: string | null;
  appVersion: string | null;
  kid: string;
  license: string;
  createdBy: string | null;
}

export interface ReleaseRecord {
  id: string;
  projectId: string;
  version: string;
  minVersion: string;
  notes: string | null;
  downloadUrl: string | null;
  revokeOlder: boolean;
  revokedCount: number;
  createdBy: string | null;
  createdAt: string;
}

export interface ActivationRecord {
  id: string;
  fingerprint: string;
  status: string;
  firstSeenAt: string;
  lastHeartbeatAt: string;
  leaseExpiresAt: string;
  appVersion: string | null;
  ip: string | null;
  releasedAt: string | null;
  releaseReason: string | null;
}

export interface ActivationList {
  items: ActivationRecord[];
  seatsUsed: number;
  seatsLimit: number;
}

export interface SigningPublicKey {
  kid: string;
  publicKey: string;
  createdAt: string;
  retiredAt: string | null;
  active: boolean;
}

export interface LicenseList {
  items: LicenseRecord[];
  total: number;
  limit: number;
  offset: number;
}

export interface AuditList {
  items: AuditEntry[];
  total: number;
  limit: number;
  offset: number;
  retentionDays: number;
}

export interface StatusListSnapshot {
  kid: string;
  text: string;
  seq: number;
  issuedAt: string;
  expiresAt: string;
  revoked: Array<{ lid: string; at: string; reason: string | null }>;
}

export interface MatchInfo {
  snippetSerial: number;
  projectSerial: number;
  snippetSeq: number;
  issuedAt: string;
  container?: string | null;
  keyId: string;
  keyLabel: string;
  integrity: string;
  known: boolean;
  owner: string | null;
  projectId: string | null;
  projectName: string | null;
  language: string | null;
  className: string | null;
  note: string | null;
  status: string | null;
}

export interface ScanResponse {
  scannedAt: string;
  keyCount: number;
  totals: { files: number; candidates: number; matches: number };
  files: Array<{ name: string; candidates: number; matches: MatchInfo[] }>;
}

export interface AuditEntry {
  id: number;
  actor: string | null;
  action: string;
  target: string | null;
  ip: string | null;
  created_at: string;
}

export interface QuotaLimits {
  maxMembers: number;
  maxProjects: number;
  maxSnippets: number;
  maxVerificationsMonth: number;
}

export interface QuotaSnapshot {
  limits: QuotaLimits;
  usage: { members: number; projects: number; snippets: number; verifications: number };
}

export interface Invitation {
  id: string;
  email: string;
  role: string;
  status: string;
  invitedBy: string | null;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
}

const ACCESS_KEY = "vmark.access";
const REFRESH_KEY = "vmark.refresh";
const SESSION_KEY = "vmark.session";

export function getSession(): Session | null {
  const raw = localStorage.getItem(SESSION_KEY);
  const accessToken = localStorage.getItem(ACCESS_KEY);
  if (!raw || !accessToken) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Session;
    return { ...parsed, accessToken };
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ user: session.user, tenant: session.tenant }));
  localStorage.setItem(ACCESS_KEY, session.accessToken);
  localStorage.setItem(REFRESH_KEY, session.refreshToken);
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

async function readError(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.message === "string") {
      return translateServerMessage(body.message);
    }
    if (Array.isArray(body?.message)) {
      return translateServerMessage(body.message.join(", "));
    }
  } catch {
    // fall through
  }
  return `Request failed with status ${response.status}`;
}

function toQuery(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text.length > 0 ? `?${text}` : "";
}

let refreshInFlight: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) {
    return false;
  }
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const response = await fetch("/api/v1/auth/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
        if (!response.ok) {
          return false;
        }
        const data = (await response.json()) as Session;
        const current = getSession();
        saveSession({ ...data, tenant: data.tenant ?? current?.tenant ?? null });
        return true;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

async function request<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const send = async (): Promise<Response> => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = localStorage.getItem(ACCESS_KEY);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return fetch(`/api/v1${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  };

  let response = await send();
  if (response.status === 401 && (await refreshSession())) {
    response = await send();
  }

  if (!response.ok) {
    if (response.status === 401) {
      clearSession();
    }
    throw new Error(await readError(response));
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export const api = {
  register: (body: { email: string; password: string; tenantName: string }) =>
    request<Session & { verificationKey: string | null; verificationKeyHint: string }>("/auth/register", {
      method: "POST",
      body,
    }),
  login: (body: { email: string; password: string }) =>
    request<Session>("/auth/login", { method: "POST", body }),
  acceptInvitation: (body: { token: string; password: string }) =>
    request<Session>("/auth/accept-invitation", { method: "POST", body }),
  me: () => request<{ user: User; tenant: Tenant | null }>("/auth/me"),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<Session>("/auth/change-password", { method: "POST", body }),
  createPasswordReset: (body: { userId: string }) =>
    request<{ token: string; expiresAt: string; email: string }>("/auth/password-resets", {
      method: "POST",
      body,
    }),
  resetPassword: (body: { token: string; password: string }) =>
    request<Session>("/auth/reset-password", { method: "POST", body }),

  overview: () =>
    request<{
      tenant: Tenant | null;
      stats: { projects: number; snippets: number; verifications: number; matches: number };
      recentVerifications: Array<{
        id: number;
        source: string;
        filename: string | null;
        candidates: number;
        matched: number;
        created_at: string;
      }>;
    }>("/tenant"),
  members: () => request<{ members: Array<{ id: string; email: string; role: string; created_at: string }> }>("/tenant/members"),
  removeMember: (id: string) => request<{ removed: boolean }>(`/tenant/members/${id}`, { method: "DELETE" }),
  quotas: () => request<QuotaSnapshot>("/tenant/quotas"),
  updateQuotas: (body: Partial<QuotaLimits>) =>
    request<QuotaSnapshot>("/tenant/quotas", { method: "PUT", body }),
  invitations: () => request<{ items: Invitation[] }>("/tenant/invitations"),
  inviteMember: (body: { email: string; role: string }) =>
    request<{ invitation: Invitation; token: string }>("/tenant/invitations", { method: "POST", body }),
  revokeInvitation: (id: string) =>
    request<{ revoked: boolean }>(`/tenant/invitations/${id}`, { method: "DELETE" }),
  apiKeys: () =>
    request<{
      apiKeys: Array<{ id: string; label: string; hint: string; createdAt: string; lastUsedAt: string | null; revokedAt: string | null }>;
    }>("/tenant/api-keys"),
  createApiKey: (label: string) =>
    request<{ apiKey: string; id: string }>("/tenant/api-keys", { method: "POST", body: { label } }),
  revokeApiKey: (id: string) => request<{ revoked: boolean }>(`/tenant/api-keys/${id}`, { method: "DELETE" }),

  projects: () => request<{ projects: Project[] }>("/projects"),
  project: (id: string) => request<Project>(`/projects/${id}`),
  createProject: (body: { name: string; language: string; note?: string }) =>
    request<Project>("/projects", { method: "POST", body }),
  deleteProject: (id: string) => request<{ deleted: boolean }>(`/projects/${id}`, { method: "DELETE" }),
  releases: (projectId: string) => request<{ items: ReleaseRecord[] }>(`/projects/${projectId}/releases`),
  publishRelease: (
    projectId: string,
    body: {
      version: string;
      minVersion?: string;
      notes?: string | null;
      downloadUrl?: string | null;
      revokeOlder?: boolean;
    }
  ) => request<ReleaseRecord>(`/projects/${projectId}/releases`, { method: "POST", body }),

  snippets: (projectId: string) => request<{ snippets: Snippet[] }>(`/projects/${projectId}/snippets`),
  snippet: (serial: number) => request<Snippet>(`/snippets/${serial}`),
  issueSnippet: (projectId: string, body: { language?: string; note?: string }) =>
    request<{ snippet: Snippet; issuedKey: string | null; keyHint: string; payloadTag: string }>(
      `/projects/${projectId}/snippets`,
      { method: "POST", body }
    ),
  revokeSnippet: (serial: number) => request<Snippet>(`/snippets/${serial}/revoke`, { method: "POST", body: {} }),

  keys: () => request<{ keys: KeyRecord[] }>("/keys"),
  createKey: (label: string) =>
    request<{ key: string; record: { id: string; label: string; hint: string; status: string; createdAt: string } }>(
      "/keys",
      { method: "POST", body: { label } }
    ),
  retireKey: (id: string) => request<{ retired: boolean }>(`/keys/${id}/retire`, { method: "POST", body: {} }),

  verifyText: (body: { text: string; filename?: string }) =>
    request<ScanResponse>("/verify/text", { method: "POST", body }),
  verifyFiles: (files: Array<{ name: string; content: string }>) =>
    request<ScanResponse>("/verify/files", { method: "POST", body: { files } }),
  verifyArtifacts: (files: Array<{ name: string; data: string }>) =>
    request<ScanResponse>("/verify/binaries", { method: "POST", body: { files } }),
  verifyHistory: () =>
    request<{
      items: Array<{
        id: number;
        source: string;
        filename: string | null;
        candidates: number;
        matched: number;
        ip: string | null;
        createdAt: string;
      }>;
    }>("/verify/history"),

  attest: (body: { key: string; fingerprint?: string }) =>
    request<{
      valid: boolean;
      reason?: string;
      token?: string;
      expiresAt?: string;
      tenantId?: string;
      keyLabel?: string;
      keyHint?: string;
    }>("/attest", { method: "POST", body }),
  attestVerify: (token: string) =>
    request<{
      valid: boolean;
      reason?: string;
      tenantId?: string;
      keyVersionId?: string;
      keyStatus?: string;
      fingerprint?: string | null;
      expiresAt?: string;
    }>("/attest/verify", { method: "POST", body: { token } }),

  licenses: (params: { limit?: number; offset?: number; status?: string; projectId?: string } = {}) =>
    request<LicenseList>(`/licenses${toQuery(params)}`),
  license: (id: string) => request<LicenseRecord>(`/licenses/${id}`),
  signingPublicKey: () => request<SigningPublicKey>("/licenses/public-key"),
  signingPublicKeys: () => request<{ keys: SigningPublicKey[] }>("/licenses/public-keys"),
  rotateSigningKey: () =>
    request<{ previousKid: string | null; key: SigningPublicKey; keys: SigningPublicKey[] }>(
      "/licenses/signing-key/rotate",
      { method: "POST", body: {} }
    ),
  statusList: () => request<StatusListSnapshot>("/licenses/status-list"),
  issueLicense: (body: {
    projectId?: string | null;
    features?: string[];
    seats?: number;
    days?: number;
    fingerprint?: string | null;
    appVersion?: string | null;
  }) => request<{ record: LicenseRecord; license: string }>("/licenses", { method: "POST", body }),
  revokeLicense: (id: string) =>
    request<{ revoked: boolean }>(`/licenses/${id}/revoke`, { method: "POST", body: {} }),
  licenseActivations: (id: string) => request<ActivationList>(`/licenses/${id}/activations`),
  releaseActivation: (id: string) =>
    request<{ released: boolean }>(`/activations/${id}`, { method: "DELETE" }),

  audit: (params: { limit?: number; offset?: number; action?: string } = {}) =>
    request<AuditList>(`/audit${toQuery(params)}`),
  purgeAudit: (body: { days?: number } = {}) =>
    request<{ deleted: number; days: number; retentionDays: number }>("/audit/purge", {
      method: "POST",
      body,
    }),
};
