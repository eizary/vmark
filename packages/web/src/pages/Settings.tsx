import { useEffect, useState } from "react";

import { QuotaLimits, QuotaSnapshot, api } from "../api";
import { useAuth } from "../auth";
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  Field,
  Notice,
} from "../components/ui";
import { formatDate } from "../constants";
import { useI18n } from "../i18n";

interface ApiKeyItem {
  id: string;
  label: string;
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

interface MemberItem {
  id: string;
  email: string;
  role: string;
  created_at: string;
}

interface InvitationItem {
  id: string;
  email: string;
  role: string;
  status: string;
  createdAt: string;
  expiresAt: string;
}

const QUOTA_ROWS: Array<{ key: keyof QuotaLimits; usageKey: keyof QuotaSnapshot["usage"]; label: string }> = [
  { key: "maxMembers", usageKey: "members", label: "Members" },
  { key: "maxProjects", usageKey: "projects", label: "Projects" },
  { key: "maxSnippets", usageKey: "snippets", label: "Active carriers" },
  { key: "maxVerificationsMonth", usageKey: "verifications", label: "Verifications this month" },
];

function meterState(used: number, limit: number): "ok" | "warn" | "full" {
  if (used >= limit) {
    return "full";
  }
  return used / limit >= 0.8 ? "warn" : "ok";
}

export default function SettingsPage() {
  const { t } = useI18n();
  const { session, adoptSession } = useAuth();
  const role = session?.user.role ?? "member";
  const isAdmin = role === "owner" || role === "admin";
  const isOwner = role === "owner";

  const [overview, setOverview] = useState<{ tenant: { id: string; name: string; createdAt: string } | null } | null>(null);
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [quotas, setQuotas] = useState<QuotaSnapshot | null>(null);
  const [draft, setDraft] = useState<QuotaLimits | null>(null);
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [label, setLabel] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("member");
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [resetLink, setResetLink] = useState<string | null>(null);
  const [resetEmail, setResetEmail] = useState<string | null>(null);
  const [resetExpiresAt, setResetExpiresAt] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    { kind: "member" | "invitation" | "api-key"; id: string; label: string } | null
  >(null);

  const load = () => {
    api.overview().then(setOverview).catch((caught: Error) => setError(caught.message));
    api.members().then((result) => setMembers(result.members)).catch((caught: Error) => setError(caught.message));
    api.apiKeys().then((result) => setApiKeys(result.apiKeys)).catch((caught: Error) => setError(caught.message));
    api
      .quotas()
      .then((result) => {
        setQuotas(result);
        setDraft(result.limits);
      })
      .catch((caught: Error) => setError(caught.message));
    if (isAdmin) {
      api
        .invitations()
        .then((result) => setInvitations(result.items))
        .catch((caught: Error) => setError(caught.message));
    }
  };

  useEffect(load, []);

  const createKey = async () => {
    setError(null);
    try {
      const result = await api.createApiKey(label || "Automation key");
      setCreated(result.apiKey);
      setLabel("");
      load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not create the API key"));
    }
  };

  const invite = async () => {
    setError(null);
    setNotice(null);
    setInviteLink(null);
    try {
      const result = await api.inviteMember({ email: inviteEmail, role: inviteRole });
      const link = `${window.location.origin}/invite?token=${encodeURIComponent(result.token)}`;
      setInviteLink(link);
      setInviteEmail("");
      load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not create the invitation"));
    }
  };

  const changePassword = async () => {
    setError(null);
    setNotice(null);
    if (newPassword !== confirmPassword) {
      setError(t("The new passwords do not match"));
      return;
    }
    setSavingPassword(true);
    try {
      const result = await api.changePassword({ currentPassword, newPassword });
      adoptSession(result);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice(t("Password changed. Other sessions were signed out."));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not change the password"));
    } finally {
      setSavingPassword(false);
    }
  };

  const createReset = async (member: MemberItem) => {
    setError(null);
    setNotice(null);
    setResetLink(null);
    try {
      const result = await api.createPasswordReset({ userId: member.id });
      const link = `${window.location.origin}/reset-password?token=${encodeURIComponent(result.token)}`;
      setResetLink(link);
      setResetEmail(result.email);
      setResetExpiresAt(result.expiresAt);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not create a reset link"));
    }
  };

  const saveQuotas = async () => {    if (!draft) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const result = await api.updateQuotas(draft);
      setQuotas(result);
      setDraft(result.limits);
      setNotice(t("Workspace limits saved."));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not save the limits"));
    }
  };

  const confirmPending = async () => {
    if (!pendingAction) {
      return;
    }
    setError(null);
    try {
      if (pendingAction.kind === "member") {
        await api.removeMember(pendingAction.id);
      } else if (pendingAction.kind === "invitation") {
        await api.revokeInvitation(pendingAction.id);
      } else {
        await api.revokeApiKey(pendingAction.id);
      }
      setPendingAction(null);
      load();
    } catch (caught) {
      setPendingAction(null);
      setError(caught instanceof Error ? caught.message : t("Could not complete the action"));
    }
  };

  const revoke = (id: string) => {
    setPendingAction({ kind: "api-key", id, label: t("this API key") });
  };

  const confirmCopy = {
    member: {
      title: "Remove member",
      verb: "Remove",
    },
    invitation: {
      title: "Revoke invitation",
      verb: "Withdraw",
    },
    "api-key": {
      title: "Revoke API key",
      verb: "Revoke",
    },
  } as const;

  const pendingCopy = pendingAction ? confirmCopy[pendingAction.kind] : null;
  const pendingMessage =
    pendingAction === null
      ? ""
      : pendingAction.kind === "member"
        ? t("{member} will lose access to this workspace immediately. Carriers issued by the workspace stay valid.", {
            member: pendingAction.label,
          })
        : pendingAction.kind === "invitation"
          ? t("The invitation for {email} will stop working. You can invite the address again later.", {
              email: pendingAction.label,
            })
          : t("Scripts using this API key will start receiving 401 responses.");

  const pendingInvitations = invitations.filter((item) => item.status === "pending");

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{t("Settings")}</h1>
          <p className="page-subtitle">{t("Workspace identity, members, limits and automation credentials.")}</p>
        </div>
      </div>

      {error && <Notice tone="danger" title={t("Something went wrong")}>{error}</Notice>}
      {notice && <Notice tone="ok">{notice}</Notice>}

      <div className="grid-2">
        <Card title={t("Workspace")} subtitle={t("Shared by every member of this account.")}>
          <dl className="kv">
            <dt>{t("Name")}</dt>
            <dd>{overview?.tenant?.name ?? "-"}</dd>
            <dt>{t("Workspace id")}</dt>
            <dd className="mono">{overview?.tenant?.id ?? "-"}</dd>
            <dt>{t("Created")}</dt>
            <dd>{formatDate(overview?.tenant?.createdAt)}</dd>
            <dt>{t("Your role")}</dt>
            <dd>
              <Badge tone={isOwner ? "ok" : "neutral"}>{t(role)}</Badge>
            </dd>
          </dl>
        </Card>

        <Card
          title={t("Members")}
          subtitle={t("Carrier issuance and verification are recorded per member.")}
          actions={
            quotas ? (
              <Badge tone={meterState(quotas.usage.members, quotas.limits.maxMembers) === "ok" ? "neutral" : "warn"}>
                {quotas.usage.members} / {quotas.limits.maxMembers}
              </Badge>
            ) : null
          }
        >
          <div className="rows">
            {members.map((member) => (
              <div key={member.id} className="rows-row" style={{ gridTemplateColumns: "1fr 80px 110px 170px", padding: "8px 0" }}>
                <div className="cell-strong">{member.email}</div>
                <div>
                  <Badge tone={member.role === "owner" ? "ok" : "neutral"}>{t(member.role)}</Badge>
                </div>
                <div className="cell-muted">{formatDate(member.created_at)}</div>
                <div className="cell-right">
                  {isAdmin && member.id !== session?.user.id && (member.role !== "owner" || isOwner) && (
                    <Button variant="ghost" onClick={() => createReset(member)}>
                      {t("Reset password")}
                    </Button>
                  )}
                  {isOwner && member.id !== session?.user.id && (
                    <Button
                      variant="ghost"
                      onClick={() => setPendingAction({ kind: "member", id: member.id, label: member.email })}
                    >
                      {t("Remove")}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {resetLink && (
            <div className="section-gap stack">
              <Notice tone="warn" title={t("Share this password reset link")}>
                {t("It can be used once and cannot be shown again. Valid until {date}.", {
                  date: formatDate(resetExpiresAt),
                })}
              </Notice>
              <CodeBlock
                code={resetLink}
                fileName="password-reset-link.txt"
                actions={<CopyButton value={resetLink} label={t("Copy link")} />}
              />
              <div className="hint-line">{t("Send it to {email}.", { email: resetEmail ?? "" })}</div>
            </div>
          )}

          {isAdmin && (
            <div className="section-gap">
              <div className="form-grid" style={{ gridTemplateColumns: "1fr 130px 120px" }}>
                <Field label={t("Invite by email")}>
                  <input
                    className="input"
                    value={inviteEmail}
                    onChange={(event) => setInviteEmail(event.target.value)}
                    placeholder="teammate@company.com"
                  />
                </Field>
                <Field label={t("Role")}>
                  <select className="select" value={inviteRole} onChange={(event) => setInviteRole(event.target.value)}>
                    <option value="member">{t("member")}</option>
                    <option value="admin">{t("admin")}</option>
                  </select>
                </Field>
                <div className="row" style={{ alignSelf: "end", justifyContent: "flex-end" }}>
                  <Button variant="primary" onClick={invite} disabled={inviteEmail.trim().length === 0}>
                    {t("Send invite")}
                  </Button>
                </div>
              </div>

              {inviteLink && (
                <div className="section-gap stack">
                  <Notice tone="warn" title={t("Share this invitation link")}>
                    {t("It is valid for 7 days and cannot be shown again.")}
                  </Notice>
                  <CodeBlock
                    code={inviteLink}
                    fileName="invitation-link.txt"
                    actions={<CopyButton value={inviteLink} label={t("Copy link")} />}
                  />
                </div>
              )}

              {pendingInvitations.length > 0 && (
                <div className="section-gap">
                  <div className="rows">
                    <div className="rows-head" style={{ gridTemplateColumns: "1fr 90px 130px 90px" }}>
                      <div>{t("Pending invite")}</div>
                      <div>{t("Role")}</div>
                      <div>{t("Expires")}</div>
                      <div style={{ textAlign: "right" }}>{t("Withdraw")}</div>
                    </div>
                    {pendingInvitations.map((invitation) => (
                      <div
                        key={invitation.id}
                        className="rows-row"
                        style={{ gridTemplateColumns: "1fr 90px 130px 90px" }}
                      >
                        <div className="mono">{invitation.email}</div>
                        <div className="cell-muted">{t(invitation.role)}</div>
                        <div className="cell-muted">{formatDate(invitation.expiresAt)}</div>
                        <div className="cell-right">
                          <Button
                            variant="ghost"
                            onClick={() =>
                              setPendingAction({
                                kind: "invitation",
                                id: invitation.id,
                                label: invitation.email,
                              })
                            }
                          >
                            {t("Withdraw")}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      <div className="section-gap">
        <Card
          title={t("Change password")}
          subtitle={t("Other sessions are signed out after the change.")}
        >
          <div className="form-grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            <Field label={t("Current password")}>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </Field>
            <Field label={t("New password")} hint={t("At least 8 characters.")}>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </Field>
            <Field label={t("Confirm new password")}>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </Field>
            <div className="row" style={{ gridColumn: "1 / -1", justifyContent: "flex-end" }}>
              <Button
                variant="primary"
                onClick={changePassword}
                disabled={savingPassword || currentPassword.length === 0 || newPassword.length === 0}
              >
                {savingPassword ? t("Updating...") : t("Update password")}
              </Button>
            </div>
          </div>
        </Card>
      </div>

      <div className="section-gap">
        <Card
          title={t("Quotas")}
          subtitle={t("Limits apply to this workspace. Owners can raise them at any time.")}
          actions={
            isOwner && draft ? (
              <Button variant="primary" onClick={saveQuotas}>
                {t("Save limits")}
              </Button>
            ) : null
          }
        >
          {!quotas || !draft ? (
            <EmptyState title={t("Loading limits")} />
          ) : (
            <div className="rows">
              <div className="rows-head" style={{ gridTemplateColumns: "1.2fr 150px 1fr 110px" }}>
                <div>{t("Metric")}</div>
                <div>{t("Usage")}</div>
                <div>{t("Level")}</div>
                <div style={{ textAlign: "right" }}>{t("Limit")}</div>
              </div>
              {QUOTA_ROWS.map((row) => {
                const used = quotas.usage[row.usageKey];
                const limit = quotas.limits[row.key];
                const state = meterState(used, limit);
                return (
                  <div key={row.key} className="rows-row" style={{ gridTemplateColumns: "1.2fr 150px 1fr 110px" }}>
                    <div>{t(row.label)}</div>
                    <div className="cell-muted">
                      {t("{used} of {limit}", { used, limit })}
                    </div>
                    <div>
                      <div className="quota-meter">
                        <div
                          className="quota-meter-fill"
                          data-state={state}
                          style={{ width: `${Math.min(100, Math.round((used / Math.max(1, limit)) * 100))}%` }}
                        />
                      </div>
                    </div>
                    <div className="cell-right">
                      {isOwner ? (
                        <input
                          className="input"
                          style={{ width: 100, textAlign: "right" }}
                          value={draft[row.key]}
                          onChange={(event) =>
                            setDraft({ ...draft, [row.key]: Number(event.target.value) || 0 })
                          }
                        />
                      ) : (
                        <span className="cell-muted">{limit}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <div className="section-gap">
        <Card
          title={t("API keys")}
          subtitle={t("Use a key in the X-API-Key header to call the verification and attestation endpoints from your pipeline.")}
        >
          <div className="form-grid">
            <Field label={t("Key label")}>
              <input className="input" value={label} onChange={(event) => setLabel(event.target.value)} placeholder={t("CI verification")} />
            </Field>
            <div className="row" style={{ alignSelf: "end", justifyContent: "flex-end" }}>
              <Button variant="primary" onClick={createKey}>
                {t("Create API key")}
              </Button>
            </div>
          </div>

          {created && (
            <div className="section-gap stack">
              <Notice tone="warn" title={t("Copy this API key now")}>
                {t("It is stored hashed and cannot be shown again.")}
              </Notice>
              <CodeBlock code={created} fileName="api-key.txt" actions={<CopyButton value={created} label={t("Copy key")} />} />
            </div>
          )}

          <div className="section-gap">
            {apiKeys.length === 0 && <EmptyState title={t("No API keys")} description={t("Create one to automate verification runs.")} />}
            {apiKeys.length > 0 && (
              <div className="rows">
                <div className="rows-head" style={{ gridTemplateColumns: "1.3fr 1fr 1fr 130px 100px" }}>
                  <div>{t("Key")}</div>
                  <div>{t("Label")}</div>
                  <div>{t("Last used")}</div>
                  <div>{t("Created")}</div>
                  <div style={{ textAlign: "right" }}>{t("Actions")}</div>
                </div>
                {apiKeys.map((key) => (
                  <div key={key.id} className="rows-row" style={{ gridTemplateColumns: "1.3fr 1fr 1fr 130px 100px" }}>
                    <div className="mono cell-strong">{key.hint}</div>
                    <div className="cell-muted">{key.label}</div>
                    <div className="cell-muted">{key.lastUsedAt ? formatDate(key.lastUsedAt) : t("never")}</div>
                    <div className="cell-muted">{formatDate(key.createdAt)}</div>
                    <div className="cell-right">
                      {!key.revokedAt && (
                        <Button variant="danger" onClick={() => revoke(key.id)}>
                          {t("Revoke")}
                        </Button>
                      )}
                      {key.revokedAt && <Badge tone="warn">{t("revoked")}</Badge>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={pendingAction !== null}
        title={pendingCopy ? t(pendingCopy.title) : ""}
        message={pendingMessage}
        confirmLabel={pendingCopy ? t(pendingCopy.verb) : t("Confirm")}
        tone="danger"
        onConfirm={confirmPending}
        onCancel={() => setPendingAction(null)}
      />
    </>
  );
}
