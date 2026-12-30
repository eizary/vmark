import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { api } from "../api";
import { useAuth } from "../auth";
import { Button, Field, LanguageSelect, Notice } from "../components/ui";
import { useI18n } from "../i18n";

export default function ResetPasswordPage() {
  const { t } = useI18n();
  const { adoptSession } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    if (password !== confirm) {
      setError(t("The new passwords do not match"));
      return;
    }
    setBusy(true);
    try {
      const session = await api.resetPassword({ token, password });
      adoptSession(session);
      navigate("/", { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not reset the password"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">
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

        <div className="auth-title">{t("Choose a new password")}</div>
        <p className="auth-subtitle">{t("This link can be used once.")}</p>

        {!token && (
          <Notice tone="danger" title={t("Something went wrong")}>
            {t("This password reset link is not valid")}
          </Notice>
        )}
        {error && <Notice tone="danger">{error}</Notice>}

        {token && (
          <div className="stack">
            <Field label={t("New password")} hint={t("At least 8 characters.")}>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
            <Field label={t("Confirm new password")}>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </Field>
            <Button
              variant="primary"
              onClick={submit}
              disabled={busy || password.length === 0}
            >
              {busy ? t("Updating...") : t("Update password")}
            </Button>
          </div>
        )}

        <div className="auth-switch">
          <Link className="link" to="/login">
            {t("Back to sign in")}
          </Link>
        </div>
      </div>
    </div>
  );
}
