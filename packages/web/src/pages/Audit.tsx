import { useEffect, useState } from "react";

import { AuditEntry, api } from "../api";
import { useAuth } from "../auth";
import { Button, ConfirmDialog, EmptyState, Notice, Pagination } from "../components/ui";
import { formatDate } from "../constants";
import { useI18n } from "../i18n";

const PAGE_SIZE = 50;

export default function AuditPage() {
  const { t } = useI18n();
  const { session } = useAuth();
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [total, setTotal] = useState(0);
  const [retentionDays, setRetentionDays] = useState(0);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingPurge, setPendingPurge] = useState(false);
  const [purgeBusy, setPurgeBusy] = useState(false);

  const load = () => {
    setError(null);
    setEntries(null);
    api
      .audit({ limit: PAGE_SIZE, offset })
      .then((result) => {
        setEntries(result.items);
        setTotal(result.total);
        setRetentionDays(result.retentionDays);
      })
      .catch((caught: Error) => setError(caught.message));
  };

  useEffect(load, [offset]);

  const confirmPurge = async () => {
    setPendingPurge(false);
    setPurgeBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.purgeAudit();
      setNotice(t("{count} entries removed.", { count: result.deleted }));
      setOffset(0);
      load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not purge the log"));
    } finally {
      setPurgeBusy(false);
    }
  };

  const canPurge = session?.user.role === "owner" || session?.user.role === "admin";

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{t("Audit log")}</h1>
          <p className="page-subtitle">
            {t("Issuing, revoking, verification and key activity for this workspace.")}
          </p>
          {retentionDays > 0 ? (
            <p className="page-subtitle">
              {t("Entries older than {days} days are removed automatically.", { days: retentionDays })}
            </p>
          ) : (
            <p className="page-subtitle">{t("Audit entries are kept indefinitely.")}</p>
          )}
        </div>
        {canPurge && (
          <Button variant="danger" onClick={() => setPendingPurge(true)} disabled={purgeBusy}>
            {purgeBusy ? t("Purging...") : t("Purge expired entries")}
          </Button>
        )}
      </div>

      {error && <Notice tone="danger" title={t("Could not load the log")}>{error}</Notice>}
      {notice && <Notice tone="ok">{notice}</Notice>}

      <div className="card" style={{ padding: 0 }}>
        {entries && entries.length === 0 && <EmptyState title={t("Nothing recorded yet")} />}
        {entries && entries.length > 0 && (
          <div className="rows">
            <div className="rows-head" style={{ gridTemplateColumns: "150px 190px 1fr 150px" }}>
              <div>{t("When")}</div>
              <div>{t("Action")}</div>
              <div>{t("Target")}</div>
              <div>{t("Actor")}</div>
            </div>
            {entries.map((entry) => (
              <div key={entry.id} className="rows-row" style={{ gridTemplateColumns: "150px 190px 1fr 150px" }}>
                <div className="cell-muted">{formatDate(entry.created_at)}</div>
                <div className="mono cell-strong">{entry.action}</div>
                <div className="cell-muted">
                  {entry.target ?? "-"}
                  {entry.ip && <span className="hint-line"> {t("from {ip}", { ip: entry.ip })}</span>}
                </div>
                <div className="cell-muted">{entry.actor ?? t("system")}</div>
              </div>
            ))}
          </div>
        )}
        {!entries && !error && <div className="empty"><div className="empty-title">{t("Loading log")}</div></div>}
        <Pagination total={total} limit={PAGE_SIZE} offset={offset} onChange={setOffset} />
      </div>

      <ConfirmDialog
        open={pendingPurge}
        title={t("Purge audit entries")}
        message={t(
          "Entries beyond the retention window are deleted permanently. The removal itself is recorded in the log."
        )}
        confirmLabel={t("Purge")}
        tone="danger"
        onConfirm={confirmPurge}
        onCancel={() => setPendingPurge(false)}
      />
    </>
  );
}
