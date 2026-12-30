import { FormEvent, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";

import { useAuth } from "../auth";
import { Button, Field, LanguageSelect, Notice } from "../components/ui";
import { useI18n } from "../i18n";

export default function InvitePage() {
  const { t } = useI18n();
  const { session, acceptInvite } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session) {
    return <Navigate to="/" replace />;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password !== confirmation) {
      setError(t("The passwords do not match"));
      return;
    }
    setBusy(true);
    try {
      await acceptInvite(token, password);
      navigate("/", { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not accept the invitation"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      {token.length === 0 ? (
        <div className="auth-card">
          <div className="auth-title">{t("Invitation link is incomplete")}</div>
          <p className="auth-subtitle">{t("Ask the workspace owner to send the invitation again.")}</p>
          <div className="section-gap">
            <Notice tone="danger">{t("The link is missing its token.")}</Notice>
          </div>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <Button onClick={() => navigate("/login", { replace: true })}>{t("Go to sign in")}</Button>
          </div>
        </div>
      ) : (
        <form className="auth-card" onSubmit={submit}>
          <div className="brand" style={{ borderBottom: "none", padding: "0 0 14px" }}>
            <div className="brand-mark mono">VM</div>
            <div>
              <div className="brand-name">VMark</div>
              <div className="brand-sub">{t("Provenance console")}</div>
            </div>
          </div>

          <div className="row" style={{ justifyContent: "flex-end", marginBottom: 8 }}>
            <LanguageSelect />
          </div>

          <div className="auth-title">{t("Join the workspace")}</div>
          <p className="auth-subtitle">
            {t("Choose a password for your account. The invitation is single use and expires after seven days.")}
          </p>

          <div className="stack" style={{ gap: 12 }}>
            <Field label={t("Password")} hint={t("At least 8 characters.")}>
              <input
                className="input"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="********"
                autoComplete="new-password"
                required
              />
            </Field>
            <Field label={t("Confirm password")}>
              <input
                className="input"
                type="password"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                placeholder="********"
                autoComplete="new-password"
                required
              />
            </Field>

            {error && <div className="error-text">{error}</div>}

            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? t("Joining...") : t("Accept invitation")}
            </Button>
          </div>

          <div className="auth-switch">
            {t("Already have an account?")}{" "}
            <button type="button" className="link" onClick={() => navigate("/login", { replace: true })}>
              {t("Sign in")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
