import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { api } from "../api";
import { Button, Card, EmptyState, Notice, Stat } from "../components/ui";
import { formatDate } from "../constants";
import { useI18n } from "../i18n";

interface Overview {
  tenant: { id: string; name: string; createdAt: string } | null;
  stats: { projects: number; snippets: number; verifications: number; matches: number };
  recentVerifications: Array<{
    id: number;
    source: string;
    filename: string | null;
    candidates: number;
    matched: number;
    created_at: string;
  }>;
}

export default function DashboardPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .overview()
      .then(setData)
      .catch((caught: Error) => setError(caught.message));
  }, []);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{t("Overview")}</h1>
          <p className="page-subtitle">
            {data?.tenant
              ? t("{name} - workspace since {date}", {
                  name: data.tenant.name,
                  date: formatDate(data.tenant.createdAt),
                })
              : t("Loading workspace")}
          </p>
        </div>
        <div className="row gap-8">
          <Button onClick={() => navigate("/verify")}>{t("Verify source")}</Button>
          <Button variant="primary" onClick={() => navigate("/projects")}>
            {t("New project")}
          </Button>
        </div>
      </div>

      {error && <Notice tone="danger" title={t("Could not load overview")}>{error}</Notice>}

      <div className="grid-4">
        <Stat label={t("Projects")} value={data?.stats.projects ?? 0} hint={t("Repositories with issued carriers")} />
        <Stat label={t("Carriers issued")} value={data?.stats.snippets ?? 0} hint={t("Each carrier encodes one record")} />
        <Stat label={t("Verification runs")} value={data?.stats.verifications ?? 0} hint={t("Source scans and uploads")} />
        <Stat
          label={t("Runs with a hit")}
          value={data?.stats.matches ?? 0}
          hint={t("Runs that decoded at least one carrier")}
        />
      </div>

      <div className="grid-2 section-gap">
        <Card
          title={t("Recent verification runs")}
          subtitle={t("Every scan is recorded with the requesting address.")}
          actions={<Button variant="ghost" onClick={() => navigate("/audit")}>{t("Audit log")}</Button>}
        >
          {data && data.recentVerifications.length === 0 && (
            <EmptyState
              title={t("No verification runs yet")}
              description={t("Paste a source file or upload a build output to check for a carrier.")}
              action={<Button onClick={() => navigate("/verify")}>{t("Run first verification")}</Button>}
            />
          )}
          {data && data.recentVerifications.length > 0 && (
            <div className="rows">
              {data.recentVerifications.map((item) => (
                <div key={item.id} className="rows-row" style={{ gridTemplateColumns: "1fr 90px 90px 130px" }}>
                  <div className="cell-strong">{item.filename ?? item.source}</div>
                  <div className="cell-muted">{t("{count} candidates", { count: item.candidates })}</div>
                  <div className="cell-muted">{t("{count} hits", { count: item.matched })}</div>
                  <div className="cell-muted">{formatDate(item.created_at)}</div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title={t("How a carrier works")} subtitle={t("Nothing secret is shipped, nothing obvious is added.")}>
          <div className="stack" style={{ gap: 10 }}>
            <p className="muted" style={{ fontSize: 12.5 }}>
              {t(
                "A carrier is a small, unused helper that fits the language it is issued for. The payload is folded into a table of tuning constants, so the file reads like ordinary code."
              )}
            </p>
            <p className="muted" style={{ fontSize: 12.5 }}>
              {t(
                "Only the key that issued the carrier can reverse the constants into a record. Without the key the same bytes are indistinguishable from any other numeric table."
              )}
            </p>
            <p className="muted" style={{ fontSize: 12.5 }}>
              {t(
                "The six byte authentication tag covers the record, so a modified constant makes the carrier unreadable instead of silently valid."
              )}
            </p>
          </div>
        </Card>
      </div>
    </>
  );
}
