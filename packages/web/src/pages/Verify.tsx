import { ChangeEvent, useState } from "react";

import { MatchInfo, ScanResponse, api } from "../api";
import { Badge, Button, Card, Field, Notice } from "../components/ui";
import { formatDate, languageLabel } from "../constants";
import { useI18n } from "../i18n";

interface LocalFile {
  name: string;
  content: string;
}

interface LocalArtifact {
  name: string;
  size: number;
  data: string;
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...Array.from(bytes.subarray(index, index + chunk)));
  }
  return btoa(binary);
}

function formatSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function MatchRow({ match }: { match: MatchInfo }) {
  const { t } = useI18n();
  return (
    <div className="match">
      <div className="row spread" style={{ marginBottom: 8 }}>
        <div className="row gap-8">
          <Badge tone={match.known ? "ok" : "warn"}>{match.known ? t("recorded carrier") : t("unknown carrier")}</Badge>
          <span className="mono">{t("carrier #{serial}", { serial: match.snippetSerial })}</span>
        </div>
        <span className="hint-line">{t("integrity {value}", { value: match.integrity })}</span>
      </div>
      <dl className="kv">
        <dt>{t("Workspace")}</dt>
        <dd>{match.owner ?? t("not issued by this deployment")}</dd>
        <dt>{t("Project")}</dt>
        <dd>{match.projectName ? t("{name} (serial #{serial})", { name: match.projectName, serial: match.projectSerial }) : t("serial #{serial}", { serial: match.projectSerial })}</dd>
        {match.container && (
          <>
            <dt>{t("Container")}</dt>
            <dd className="mono">{match.container}</dd>
          </>
        )}
        <dt>{t("Language")}</dt>
        <dd>{match.language ? languageLabel(match.language) : "-"}</dd>
        <dt>{t("Issued at")}</dt>
        <dd>{formatDate(match.issuedAt)}</dd>
        <dt>{t("Issue sequence")}</dt>
        <dd>{match.snippetSeq}</dd>
        <dt>{t("Verification key")}</dt>
        <dd>
          {match.keyLabel} <span className="muted">({match.keyId.slice(0, 8)})</span>
        </dd>
        <dt>{t("Record status")}</dt>
        <dd>{match.status ? t(match.status) : "-"}</dd>
        <dt>{t("Note")}</dt>
        <dd>{match.note ?? "-"}</dd>
      </dl>
    </div>
  );
}

export default function VerifyPage() {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [filename, setFilename] = useState("");
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [artifacts, setArtifacts] = useState<LocalArtifact[]>([]);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [attestKey, setAttestKey] = useState("");
  const [fingerprint, setFingerprint] = useState("");
  const [attestResult, setAttestResult] = useState<{
    valid: boolean;
    reason?: string;
    token?: string;
    expiresAt?: string;
    keyLabel?: string;
    keyHint?: string;
  } | null>(null);

  const [tokenToCheck, setTokenToCheck] = useState("");
  const [tokenResult, setTokenResult] = useState<{ valid: boolean; reason?: string; tenantId?: string; expiresAt?: string } | null>(null);

  const addFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    const loaded = await Promise.all(
      picked.map(async (file) => ({ name: file.name, content: await file.text() }))
    );
    setFiles((current) => [...current, ...loaded].slice(0, 20));
    event.target.value = "";
  };

  const addArtifacts = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    const loaded = await Promise.all(
      picked.map(async (file) => ({
        name: file.name,
        size: file.size,
        data: toBase64(await file.arrayBuffer()),
      }))
    );
    setArtifacts((current) => [...current, ...loaded].slice(0, 10));
    event.target.value = "";
  };

  const runArtifacts = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.verifyArtifacts(artifacts.map(({ name, data }) => ({ name, data }))));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Verification failed"));
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      if (files.length > 0) {
        setResult(await api.verifyFiles(files));
      } else if (text.trim().length > 0) {
        setResult(await api.verifyText({ text, filename: filename || undefined }));
      } else {
        setError(t("Paste a source file or attach one to scan."));
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Verification failed"));
    } finally {
      setBusy(false);
    }
  };

  const runAttest = async () => {
    setError(null);
    try {
      setAttestResult(await api.attest({ key: attestKey, fingerprint: fingerprint || undefined }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Attestation failed"));
    }
  };

  const checkToken = async () => {
    setError(null);
    try {
      setTokenResult(await api.attestVerify(tokenToCheck));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Token check failed"));
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{t("Verify")}</h1>
          <p className="page-subtitle">
            {t("Decode carriers with the workspace keys. Source never leaves the request, and results are logged.")}
          </p>
        </div>
      </div>

      {error && <Notice tone="danger" title={t("Verification error")}>{error}</Notice>}

      <Card
        title={t("Scan source or build output")}
        subtitle={t(
          "Attach several files, or paste a single one. Text files only - bundles and minified output work too."
        )}
      >
        <div className="stack" style={{ gap: 12 }}>
          <div className="form-grid">
            <Field label={t("File name (for pasted text)")}>
              <input className="input" value={filename} onChange={(event) => setFilename(event.target.value)} placeholder="src/Telemetry/AdaptiveScheduler.cs" />
            </Field>
            <Field label={t("Attach files")}>
              <input className="input file-input" type="file" multiple onChange={addFiles} />
            </Field>
          </div>

          <Field label={t("Pasted source")}>
            <textarea
              className="textarea"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={t("Paste one file here, or attach files above.")}
            />
          </Field>

          {files.length > 0 && (
            <div className="rows" style={{ border: "1px solid var(--border)", borderRadius: 9 }}>
              <div className="rows-head" style={{ gridTemplateColumns: "1fr 90px 80px" }}>
                <div>{t("Attached")}</div>
                <div>{t("Size")}</div>
                <div style={{ textAlign: "right" }}>{t("Remove")}</div>
              </div>
              {files.map((file, index) => (
                <div key={`${file.name}-${index}`} className="rows-row" style={{ gridTemplateColumns: "1fr 90px 80px" }}>
                  <div className="mono">{file.name}</div>
                  <div className="cell-muted">{t("{count} chars", { count: file.content.length })}</div>
                  <div className="cell-right">
                    <Button
                      variant="ghost"
                      onClick={() => setFiles(files.filter((_, position) => position !== index))}
                    >
                      {t("Remove")}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="row" style={{ justifyContent: "flex-end" }}>
            <Button variant="primary" onClick={run} disabled={busy}>
              {busy ? t("Scanning...") : t("Run verification")}
            </Button>
          </div>
        </div>
      </Card>

      <div className="section-gap">
        <Card
          title={t("Scan a build artifact")}
          subtitle={t(
            "Compiled assemblies, class files and bytecode modules keep the carrier in their constants. The artifact is inspected, never executed."
          )}
        >
          <div className="stack" style={{ gap: 12 }}>
            <div className="form-grid">
              <Field label={t("Attach artifacts")}>
                <input
                  className="input file-input"
                  type="file"
                  multiple
                  accept=".dll,.exe,.class,.pyc,.so,.dylib,.node,.wasm,.jar,.bin"
                  onChange={addArtifacts}
                />
              </Field>
              <Field label={t("Size limit")}>
                <div className="hint-line">{t("Up to 10 files, 12 MB in total.")}</div>
              </Field>
            </div>

            {artifacts.length > 0 && (
              <div className="rows" style={{ border: "1px solid var(--border)", borderRadius: 9 }}>
                <div className="rows-head" style={{ gridTemplateColumns: "1fr 90px 80px" }}>
                  <div>{t("Artifact")}</div>
                  <div>{t("Size")}</div>
                  <div style={{ textAlign: "right" }}>{t("Remove")}</div>
                </div>
                {artifacts.map((artifact, index) => (
                  <div
                    key={`${artifact.name}-${index}`}
                    className="rows-row"
                    style={{ gridTemplateColumns: "1fr 90px 80px" }}
                  >
                    <div className="mono">{artifact.name}</div>
                    <div className="cell-muted">{formatSize(artifact.size)}</div>
                    <div className="cell-right">
                      <Button
                        variant="ghost"
                        onClick={() => setArtifacts(artifacts.filter((_, position) => position !== index))}
                      >
                        {t("Remove")}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="row" style={{ justifyContent: "flex-end" }}>
              <Button variant="primary" onClick={runArtifacts} disabled={busy || artifacts.length === 0}>
                {busy ? t("Scanning...") : t("Verify artifacts")}
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {result && (
        <div className="section-gap">
          <Card
            title={t("Verification report")}
            subtitle={t("{files} file(s) - {tables} numeric tables inspected - {matches} carrier(s) decoded", {
              files: result.totals.files,
              tables: result.totals.candidates,
              matches: result.totals.matches,
            })}
            actions={<Badge tone={result.totals.matches > 0 ? "ok" : "neutral"}>{t("{count} keys tried", { count: result.keyCount })}</Badge>}
          >
            {result.files.map((file) => (
              <div key={file.name} className="section-gap" style={{ marginTop: 0 }}>
                <div className="row spread" style={{ marginBottom: 8 }}>
                  <span className="mono">{file.name}</span>
                  <span className="hint-line">{t("{count} carrier(s)", { count: file.matches.length })}</span>
                </div>
                {file.matches.length === 0 && (
                  <Notice tone="info">{t("No carrier for this workspace was found in this file.")}</Notice>
                )}
                {file.matches.map((match, index) => (
                  <MatchRow key={`${file.name}-${index}`} match={match} />
                ))}
              </div>
            ))}
          </Card>
        </div>
      )}

      <div className="grid-2 section-gap">
        <Card
          title={t("Runtime attestation")}
          subtitle={t("Your application calls this endpoint at start-up to prove it holds the key.")}
        >
          <div className="stack" style={{ gap: 10 }}>
            <Field label={t("Verification key")}>
              <input className="input mono" value={attestKey} onChange={(event) => setAttestKey(event.target.value)} placeholder="VK-XXXX-XXXX-..." />
            </Field>
            <Field label={t("Device fingerprint (optional)")}>
              <input className="input" value={fingerprint} onChange={(event) => setFingerprint(event.target.value)} placeholder={t("machine-id or install id")} />
            </Field>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <Button variant="primary" onClick={runAttest} disabled={attestKey.trim().length === 0}>
                {t("Request token")}
              </Button>
            </div>
            {attestResult && (
              <Notice tone={attestResult.valid ? "ok" : "danger"} title={attestResult.valid ? t("Key accepted") : t("Key rejected")}>
                {attestResult.valid ? (
                  <div className="stack" style={{ gap: 6 }}>
                    <div className="hint-line">
                      {t("{key} - expires {date}", {
                        key: attestResult.keyHint ?? "-",
                        date: formatDate(attestResult.expiresAt),
                      })}
                    </div>
                    <div className="mono" style={{ overflowWrap: "anywhere", fontSize: 11.5 }}>
                      {attestResult.token}
                    </div>
                  </div>
                ) : (
                  <span>{attestResult.reason}</span>
                )}
              </Notice>
            )}
          </div>
        </Card>

        <Card title={t("Inspect an attestation token")} subtitle={t("Paste a token to confirm it was issued by this deployment.")}>
          <div className="stack" style={{ gap: 10 }}>
            <Field label={t("Token")}>
              <textarea
                className="textarea"
                style={{ minHeight: 96 }}
                value={tokenToCheck}
                onChange={(event) => setTokenToCheck(event.target.value)}
                placeholder="eyJhbGciOi..."
              />
            </Field>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <Button onClick={checkToken} disabled={tokenToCheck.trim().length === 0}>
                {t("Inspect token")}
              </Button>
            </div>
            {tokenResult && (
              <Notice tone={tokenResult.valid ? "ok" : "danger"} title={tokenResult.valid ? t("Token is valid") : t("Token rejected")}>
                {tokenResult.valid ? (
                  <div className="hint-line">
                    {t("workspace {id} - expires {date}", {
                      id: tokenResult.tenantId?.slice(0, 8) ?? "-",
                      date: formatDate(tokenResult.expiresAt),
                    })}
                  </div>
                ) : (
                  <span>{tokenResult.reason}</span>
                )}
              </Notice>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
