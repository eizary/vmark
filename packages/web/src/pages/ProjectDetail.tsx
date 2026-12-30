import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { Project, ReleaseRecord, Snippet, api } from "../api";
import { Badge, Button, Card, CodeBlock, ConfirmDialog, CopyButton, EmptyState, Field, Notice } from "../components/ui";
import { LANGUAGES, formatDate, languageLabel } from "../constants";
import { useI18n } from "../i18n";

interface IssueResult {
  snippet: Snippet;
  issuedKey: string | null;
  keyHint: string;
}

export default function ProjectDetailPage() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [project, setProject] = useState<Project | null>(null);
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [language, setLanguage] = useState("typescript");
  const [note, setNote] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [issued, setIssued] = useState<IssueResult | null>(null);
  const [selected, setSelected] = useState<Snippet | null>(null);

  const [releases, setReleases] = useState<ReleaseRecord[]>([]);
  const [version, setVersion] = useState("");
  const [minVersion, setMinVersion] = useState("");
  const [notes, setNotes] = useState("");
  const [downloadUrl, setDownloadUrl] = useState("");
  const [revokeOlder, setRevokeOlder] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [releaseNotice, setReleaseNotice] = useState<string | null>(null);
  const [pendingRevoke, setPendingRevoke] = useState<Snippet | null>(null);

  const loadSnippets = (projectId: string) => {
    api
      .snippets(projectId)
      .then((result) => setSnippets(result.snippets))
      .catch((caught: Error) => setError(caught.message));
  };

  const loadReleases = (projectId: string) => {
    api
      .releases(projectId)
      .then((result) => setReleases(result.items))
      .catch((caught: Error) => setError(caught.message));
  };

  useEffect(() => {
    if (!id) {
      return;
    }
    api
      .project(id)
      .then((result) => {
        setProject(result);
        setLanguage(result.language);
        loadSnippets(result.id);
        loadReleases(result.id);
      })
      .catch((caught: Error) => setError(caught.message));
  }, [id]);

  const publishRelease = async () => {
    if (!project) {
      return;
    }
    setReleasing(true);
    setError(null);
    setReleaseNotice(null);
    try {
      const release = await api.publishRelease(project.id, {
        version: version.trim(),
        minVersion: minVersion.trim() || undefined,
        notes: notes.trim() || null,
        downloadUrl: downloadUrl.trim() || null,
        revokeOlder,
      });
      setReleaseNotice(
        release.revokedCount > 0
          ? t("{version} published. {count} older licenses were revoked and their seats released.", {
              version: release.version,
              count: release.revokedCount,
            })
          : t("{version} published.", { version: release.version })
      );
      setVersion("");
      setMinVersion("");
      setNotes("");
      setDownloadUrl("");
      setRevokeOlder(false);
      loadReleases(project.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not publish the release"));
    } finally {
      setReleasing(false);
    }
  };

  const issue = async () => {
    if (!project) {
      return;
    }
    setIssuing(true);
    setError(null);
    try {
      const result = await api.issueSnippet(project.id, { language, note: note || undefined });
      setIssued(result);
      setNote("");
      loadSnippets(project.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not issue a carrier"));
    } finally {
      setIssuing(false);
    }
  };

  const openSnippet = async (serial: number) => {
    try {
      const snippet = await api.snippet(serial);
      setSelected(snippet);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not load the carrier"));
    }
  };

  const confirmRevoke = async () => {
    const snippet = pendingRevoke;
    setPendingRevoke(null);
    if (!snippet || !project) {
      return;
    }
    try {
      await api.revokeSnippet(snippet.serial);
      loadSnippets(project.id);
      if (selected?.serial === snippet.serial) {
        setSelected({ ...selected, status: "revoked" });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not revoke the carrier"));
    }
  };

  if (!project) {
    return (
      <>
        <div className="page-head">
          <div>
            <h1 className="page-title">{t("Project")}</h1>
            <p className="page-subtitle">{error ?? t("Loading")}</p>
          </div>
          <Button onClick={() => navigate("/projects")}>{t("Back")}</Button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{project.name}</h1>
          <p className="page-subtitle">
            {t("{language} - project serial #{serial} - {count} carriers", {
              language: languageLabel(project.language),
              serial: project.serial,
              count: snippets.length,
            })}
          </p>
        </div>
        <Button onClick={() => navigate("/projects")}>{t("Back to projects")}</Button>
      </div>

      {error && <Notice tone="danger" title={t("Something went wrong")}>{error}</Notice>}

      <Card
        title={t("Issue a carrier")}
        subtitle={t("The carrier is inert code. Drop it into the project once and keep it in version control.")}
      >
        <div className="form-grid">
          <Field label={t("Language")}>
            <select className="select" value={language} onChange={(event) => setLanguage(event.target.value)}>
              {LANGUAGES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Note (optional)")} hint={t("Shown in verification reports.")}>
            <input className="input" value={note} onChange={(event) => setNote(event.target.value)} placeholder={t("Desktop build 4.2")} />
          </Field>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <Button variant="primary" disabled={issuing} onClick={issue}>
              {issuing ? t("Issuing...") : t("Issue carrier")}
            </Button>
          </div>
        </div>

        {issued && (
          <div className="section-gap stack">
            {issued.issuedKey && (
              <Notice tone="warn" title={t("A new verification key was created for this workspace")}>
                <div className="row spread" style={{ gap: 10 }}>
                  <span className="mono">{issued.issuedKey}</span>
                  <CopyButton value={issued.issuedKey} label={t("Copy key")} />
                </div>
              </Notice>
            )}
            <Notice tone="info" title={t("Carrier #{serial} issued", { serial: issued.snippet.serial })}>
              {t(
                "Place this file next to your other helpers. Nothing calls it, so behaviour does not change. Keep it out of dead-code removal lists so it survives your build."
              )}
            </Notice>
            <CodeBlock
              code={issued.snippet.code ?? ""}
              fileName={issued.snippet.fileName}
              actions={<Badge tone="ok">{languageLabel(issued.snippet.language)}</Badge>}
            />
          </div>
        )}
      </Card>

      <div className="section-gap">
        <Card
          title={t("Releases")}
          subtitle={t(
            "Activation and heartbeats only accept the latest published version. Revoking older licenses frees their seats and forces stale clients to update."
          )}
        >
          <div className="form-grid" style={{ gridTemplateColumns: "130px 130px 1fr 1fr" }}>
            <Field label={t("Version")} hint={t("Numeric, for example 1.2.3")}>
              <input
                className="input"
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                placeholder="1.2.3"
              />
            </Field>
            <Field label={t("Min version")} hint={t("Clients below this must update")}>
              <input
                className="input"
                value={minVersion}
                onChange={(event) => setMinVersion(event.target.value)}
                placeholder="1.2.0"
              />
            </Field>
            <Field label={t("Release notes")} hint={t("Optional, shown by the update manifest")}>
              <input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} />
            </Field>
            <Field label={t("Download URL")} hint={t("Optional, must start with http")}>
              <input
                className="input"
                value={downloadUrl}
                onChange={(event) => setDownloadUrl(event.target.value)}
                placeholder="https://example.com/app.exe"
              />
            </Field>
          </div>
          <div className="row section-gap" style={{ justifyContent: "space-between" }}>
            <label className="row gap-8" style={{ fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={revokeOlder}
                onChange={(event) => setRevokeOlder(event.target.checked)}
              />
              {t("Revoke licenses issued for older versions")}
            </label>
            <Button variant="primary" onClick={publishRelease} disabled={releasing}>
              {releasing ? t("Publishing...") : t("Publish release")}
            </Button>
          </div>

          {releaseNotice && (
            <Notice tone="ok">{releaseNotice}</Notice>
          )}

          <div className="rows section-gap">
            <div className="rows-head" style={{ gridTemplateColumns: "1fr 110px 100px 160px 160px" }}>
              <div>{t("Version")}</div>
              <div>{t("Min version")}</div>
              <div>{t("Revoked")}</div>
              <div>{t("Published")}</div>
              <div>{t("By")}</div>
            </div>
            {releases.length === 0 && <EmptyState title={t("No releases yet")} description={t("Publish a version to start gating clients.")} />}
            {releases.map((release) => (
              <div
                key={release.id}
                className="rows-row"
                style={{ gridTemplateColumns: "1fr 110px 100px 160px 160px" }}
              >
                <div className="mono cell-strong" title={release.notes ?? undefined}>
                  {release.version}
                </div>
                <div className="cell-muted">{release.minVersion}</div>
                <div className="cell-muted">{release.revokedCount}</div>
                <div className="cell-muted">{formatDate(release.createdAt)}</div>
                <div className="cell-muted">{release.createdBy ?? "-"}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {selected && (
        <div className="section-gap">
          <Card
            title={t("Carrier #{serial}", { serial: selected.serial })}
            subtitle={t("{file} - issued {date}", {
              file: selected.fileName,
              date: formatDate(selected.issuedAt),
            })}
            actions={
              <div className="row gap-8">
                <Badge tone={selected.status === "active" ? "ok" : "warn"}>{t(selected.status)}</Badge>
                <Button variant="ghost" onClick={() => setSelected(null)}>
                  {t("Close")}
                </Button>
              </div>
            }
          >
            <CodeBlock code={selected.code ?? ""} fileName={selected.fileName} />
          </Card>
        </div>
      )}

      <div className="section-gap card" style={{ padding: 0 }}>
        <div className="rows">
          <div className="rows-head" style={{ gridTemplateColumns: "70px 1fr 130px 130px 90px 150px" }}>
            <div>#</div>
            <div>{t("File")}</div>
            <div>{t("Language")}</div>
            <div>{t("Issued")}</div>
            <div>{t("Status")}</div>
            <div style={{ textAlign: "right" }}>{t("Actions")}</div>
          </div>
          {snippets.length === 0 && (
            <EmptyState title={t("No carriers yet")} description={t("Issue one above to get started.")} />
          )}
          {snippets.map((snippet) => (
            <div
              key={snippet.serial}
              className="rows-row"
              style={{ gridTemplateColumns: "70px 1fr 130px 130px 90px 150px" }}
            >
              <div className="mono cell-muted">{snippet.serial}</div>
              <div className="mono cell-strong">{snippet.fileName}</div>
              <div className="cell-muted">{languageLabel(snippet.language)}</div>
              <div className="cell-muted">{formatDate(snippet.issuedAt)}</div>
              <div>
                <Badge tone={snippet.status === "active" ? "ok" : "warn"}>{t(snippet.status)}</Badge>
              </div>
              <div className="cell-right">
                <Button variant="ghost" onClick={() => openSnippet(snippet.serial)}>
                  {t("View")}
                </Button>
                {snippet.status === "active" && (
                  <Button variant="danger" onClick={() => setPendingRevoke(snippet)}>
                    {t("Revoke")}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <ConfirmDialog
        open={pendingRevoke !== null}
        title={t("Revoke carrier")}
        message={
          pendingRevoke
            ? t("Revoke carrier #{serial}? The code stays decodable, but this console will report it as revoked.", {
                serial: pendingRevoke.serial,
              })
            : ""
        }
        confirmLabel={t("Revoke")}
        tone="danger"
        onConfirm={confirmRevoke}
        onCancel={() => setPendingRevoke(null)}
      />
    </>
  );
}
