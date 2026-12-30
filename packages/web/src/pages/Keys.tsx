import { useEffect, useState } from "react";

import { KeyRecord, api } from "../api";
import { Badge, Button, Card, CodeBlock, ConfirmDialog, CopyButton, EmptyState, Field, Notice } from "../components/ui";
import { formatDate } from "../constants";
import { useI18n } from "../i18n";

export default function KeysPage() {
  const { t } = useI18n();
  const [keys, setKeys] = useState<KeyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingRetire, setPendingRetire] = useState<KeyRecord | null>(null);

  const load = () => {
    setLoading(true);
    api
      .keys()
      .then((result) => setKeys(result.keys))
      .catch((caught: Error) => setError(caught.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.createKey(label || "Verification key");
      setCreated(result.key);
      setLabel("");
      load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not create a key"));
    } finally {
      setBusy(false);
    }
  };

  const confirmRetire = async () => {
    const key = pendingRetire;
    setPendingRetire(null);
    if (!key) {
      return;
    }
    try {
      await api.retireKey(key.id);
      load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not retire the key"));
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{t("Verification keys")}</h1>
          <p className="page-subtitle">
            {t("Keys decode carriers. They are stored sealed, and the full value is shown only at creation time.")}
          </p>
        </div>
      </div>

      {error && <Notice tone="danger" title={t("Something went wrong")}>{error}</Notice>}

      <Card title={t("Issue a new key")} subtitle={t("Rotate keys without losing access to carriers you already shipped.")}>
        <div className="form-grid">
          <Field label={t("Key label")}>
            <input className="input" value={label} onChange={(event) => setLabel(event.target.value)} placeholder={t("Release pipeline 2026")} />
          </Field>
          <div className="row" style={{ alignSelf: "end", justifyContent: "flex-end" }}>
            <Button variant="primary" onClick={create} disabled={busy}>
              {busy ? t("Creating...") : t("Create key")}
            </Button>
          </div>
        </div>

        {created && (
          <div className="section-gap stack">
            <Notice tone="warn" title={t("Copy this key now")}>
              {t("It cannot be displayed again. Store it in your build environment, not in source control.")}
            </Notice>
            <CodeBlock code={created} fileName="verification-key.txt" actions={<CopyButton value={created} label={t("Copy key")} />} />
          </div>
        )}
      </Card>

      <div className="section-gap card" style={{ padding: 0 }}>
        {loading && <div className="empty"><div className="empty-title">{t("Loading keys")}</div></div>}
        {!loading && keys.length === 0 && (
          <EmptyState title={t("No keys yet")} description={t("A key is created automatically with your first carrier.")} />
        )}
        {keys.length > 0 && (
          <div className="rows">
            <div className="rows-head" style={{ gridTemplateColumns: "1.2fr 1fr 110px 100px 140px 110px" }}>
              <div>{t("Key")}</div>
              <div>{t("Label")}</div>
              <div>{t("Status")}</div>
              <div>{t("Carriers")}</div>
              <div>{t("Created")}</div>
              <div style={{ textAlign: "right" }}>{t("Actions")}</div>
            </div>
            {keys.map((key) => (
              <div key={key.id} className="rows-row" style={{ gridTemplateColumns: "1.2fr 1fr 110px 100px 140px 110px" }}>
                <div className="mono cell-strong">{key.hint}</div>
                <div className="cell-muted">{key.label}</div>
                <div>
                  <Badge tone={key.status === "active" ? "ok" : "warn"}>{t(key.status)}</Badge>
                </div>
                <div className="cell-muted">{key.snippetCount}</div>
                <div className="cell-muted">{formatDate(key.createdAt)}</div>
                <div className="cell-right">
                  {key.status === "active" && (
                    <Button variant="danger" onClick={() => setPendingRetire(key)}>
                      {t("Retire")}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pendingRetire !== null}
        title={t("Retire key")}
        message={
          pendingRetire
            ? t("Retire {hint}? Carriers issued with it stay readable, but it should not be used for new code.", {
                hint: pendingRetire.hint,
              })
            : ""
        }
        confirmLabel={t("Retire")}
        tone="danger"
        onConfirm={confirmRetire}
        onCancel={() => setPendingRetire(null)}
      />
    </>
  );
}
