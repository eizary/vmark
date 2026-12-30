import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { Project, api } from "../api";
import { Button, Card, ConfirmDialog, EmptyState, Field, Notice } from "../components/ui";
import { LANGUAGES, formatDate, languageLabel } from "../constants";
import { useI18n } from "../i18n";

export default function ProjectsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("typescript");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);

  const load = () => {
    setLoading(true);
    api
      .projects()
      .then((result) => setProjects(result.projects))
      .catch((caught: Error) => setError(caught.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const project = await api.createProject({ name, language, note: note || undefined });
      setShowForm(false);
      setName("");
      setNote("");
      navigate(`/projects/${project.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not create the project"));
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    const project = pendingDelete;
    setPendingDelete(null);
    if (!project) {
      return;
    }
    try {
      await api.deleteProject(project.id);
      load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not delete the project"));
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{t("Projects")}</h1>
          <p className="page-subtitle">{t("Every project holds the carriers issued for one codebase.")}</p>
        </div>
        <Button variant="primary" onClick={() => setShowForm((value) => !value)}>
          {showForm ? t("Close") : t("New project")}
        </Button>
      </div>

      {error && <Notice tone="danger" title={t("Something went wrong")}>{error}</Notice>}

      {showForm && (
        <Card title={t("New project")} subtitle={t("Pick the language your carriers will be shaped for.")}>
          <div className="form-grid">
            <Field label={t("Project name")}>
              <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder={t("Billing service")} />
            </Field>
            <Field label={t("Language")}>
              <select className="select" value={language} onChange={(event) => setLanguage(event.target.value)}>
                {LANGUAGES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Note (optional)")}>
              <input className="input" value={note} onChange={(event) => setNote(event.target.value)} placeholder={t("Issued for the 4.x desktop build")} />
            </Field>
            <div className="row" style={{ alignSelf: "end", justifyContent: "flex-end" }}>
              <Button variant="primary" disabled={busy || name.trim().length === 0} onClick={create}>
                {busy ? t("Creating...") : t("Create project")}
              </Button>
            </div>
          </div>
        </Card>
      )}

      <div className={showForm ? "card section-gap" : "card"} style={{ padding: 0 }}>
        {loading && <div className="empty"><div className="empty-title">{t("Loading projects")}</div></div>}
        {!loading && projects.length === 0 && (
          <EmptyState
            title={t("No projects yet")}
            description={t("Create a project to issue your first carrier.")}
            action={<Button variant="primary" onClick={() => setShowForm(true)}>{t("New project")}</Button>}
          />
        )}
        {projects.length > 0 && (
          <div className="rows">
            <div className="rows-head" style={{ gridTemplateColumns: "1fr 150px 110px 140px 130px" }}>
              <div>{t("Project")}</div>
              <div>{t("Language")}</div>
              <div>{t("Carriers")}</div>
              <div>{t("Last issue")}</div>
              <div style={{ textAlign: "right" }}>{t("Actions")}</div>
            </div>
            {projects.map((project) => (
              <div
                key={project.id}
                className="rows-row clickable"
                style={{ gridTemplateColumns: "1fr 150px 110px 140px 130px" }}
                onClick={() => navigate(`/projects/${project.id}`)}
              >
                <div>
                  <div className="cell-strong">{project.name}</div>
                  <div className="hint-line">{project.note ?? t("serial #{serial}", { serial: project.serial })}</div>
                </div>
                <div className="cell-muted">{languageLabel(project.language)}</div>
                <div className="cell-muted">{project.snippetCount ?? 0}</div>
                <div className="cell-muted">{formatDate(project.lastIssuedAt)}</div>
                <div className="cell-right" onClick={(event) => event.stopPropagation()}>
                  <Button variant="ghost" onClick={() => navigate(`/projects/${project.id}`)}>
                    {t("Open")}
                  </Button>
                  <Button variant="danger" onClick={() => setPendingDelete(project)}>
                    {t("Delete")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t("Delete project")}
        message={
          pendingDelete
            ? t('Delete "{name}"? Carriers already shipped keep working, but the record disappears from this console.', {
                name: pendingDelete.name,
              })
            : ""
        }
        confirmLabel={t("Delete")}
        tone="danger"
        onConfirm={confirmRemove}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
