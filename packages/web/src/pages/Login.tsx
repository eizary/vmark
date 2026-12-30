import { FormEvent, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";

import { useAuth } from "../auth";
import { Button, CodeBlock, CopyButton, Field, LanguageSelect, Notice } from "../components/ui";
import { useI18n } from "../i18n";

export default function LoginPage() {
  const { t } = useI18n();
  const { session, signIn, signUp } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tenantName, setTenantName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [issuedKey, setIssuedKey] = useState<string | null>(null);

  if (session && !issuedKey) {
    return <Navigate to="/" replace />;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") {
        await signIn(email, password);
        navigate("/", { replace: true });
      } else {
        const result = await signUp(email, password, tenantName || "Workspace");
        setIssuedKey(result.verificationKey);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Something went wrong"));
    } finally {
      setBusy(false);
    }
  };

  if (issuedKey) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <div className="auth-title">{t("Workspace created")}</div>
          <p className="auth-subtitle">
            {t(
              "This is your verification key. It is stored sealed on the server and shown in full only once. Keep it with your build pipeline - it is the only way to decode carriers issued under this workspace."
            )}
          </p>
          <Notice tone="warn" title={t("Store this key now")}>
            {t("Without it, carriers stay unreadable - which is exactly how they are meant to look.")}
          </Notice>
          <div className="section-gap">
            <CodeBlock code={issuedKey} fileName="verification-key.txt" actions={<CopyButton value={issuedKey} label={t("Copy key")} />} />
          </div>
          <div className="section-gap row spread">
            <span className="hint-line">{t("You can issue additional keys from the Keys page later.")}</span>
            <Button variant="primary" onClick={() => navigate("/", { replace: true })}>
              {t("Continue to console")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-screen">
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

        <div className="auth-title">{mode === "login" ? t("Sign in") : t("Create a workspace")}</div>
        <p className="auth-subtitle">
          {mode === "login"
            ? t("Issue carriers for your builds and verify them with your key.")
            : t("One workspace, one verification key, one place to check provenance.")}
        </p>

        <div className="stack" style={{ gap: 12 }}>
          {mode === "register" && (
            <Field label={t("Workspace name")}>
              <input
                className="input"
                value={tenantName}
                onChange={(event) => setTenantName(event.target.value)}
                placeholder={t("Acme Software")}
                autoComplete="organization"
              />
            </Field>
          )}

          <Field label={t("Email")}>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
              required
            />
          </Field>

          <Field label={t("Password")} hint={mode === "register" ? t("At least 8 characters.") : undefined}>
            <input
              className="input"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="********"
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              required
            />
          </Field>

          {error && <div className="error-text">{error}</div>}

          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? t("Working...") : mode === "login" ? t("Sign in") : t("Create workspace")}
          </Button>
        </div>

        <div className="auth-switch">
          {mode === "login" ? t("No workspace yet?") : t("Already registered?")}{" "}
          <button
            type="button"
            className="link"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setError(null);
            }}
          >
            {mode === "login" ? t("Create one") : t("Sign in")}
          </button>
        </div>

        {mode === "login" && (
          <p className="hint-line" style={{ marginTop: 10 }}>
            {t("Forgot your password? Ask a workspace owner or admin for a reset link.")}
          </p>
        )}
      </form>
    </div>
  );
}
