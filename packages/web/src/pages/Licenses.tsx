import { useEffect, useState } from "react";

import {
  LicenseRecord,
  Project,
  SigningPublicKey,
  StatusListSnapshot,
  ActivationList,
  ActivationRecord,
  api,
} from "../api";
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
  Pagination,
} from "../components/ui";
import { formatDate } from "../constants";
import { useI18n } from "../i18n";

const PAGE_SIZE = 20;

function licenseState(record: LicenseRecord): { tone: "ok" | "warn" | "danger"; label: string } {
  if (record.status === "revoked") {
    return { tone: "danger", label: "revoked" };
  }
  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    return { tone: "warn", label: "expired" };
  }
  return { tone: "ok", label: "active" };
}

function activationState(record: ActivationRecord): { tone: "ok" | "warn" | "danger"; label: string } {
  if (record.status === "released") {
    return { tone: "danger", label: "released" };
  }
  if (record.status === "expired" || new Date(record.leaseExpiresAt).getTime() <= Date.now()) {
    return { tone: "warn", label: "expired" };
  }
  return { tone: "ok", label: "live" };
}

export default function LicensesPage() {
  const { t } = useI18n();
  const [items, setItems] = useState<LicenseRecord[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [keys, setKeys] = useState<SigningPublicKey[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [projectId, setProjectId] = useState("");
  const [features, setFeatures] = useState("");
  const [seats, setSeats] = useState("1");
  const [days, setDays] = useState("365");
  const [fingerprint, setFingerprint] = useState("");
  const [appVersion, setAppVersion] = useState("");
  const [busy, setBusy] = useState(false);

  const [issued, setIssued] = useState<LicenseRecord | null>(null);
  const [selected, setSelected] = useState<LicenseRecord | null>(null);
  const [activationList, setActivationList] = useState<ActivationList | null>(null);
  const [statusList, setStatusList] = useState<StatusListSnapshot | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [pendingRevoke, setPendingRevoke] = useState<LicenseRecord | null>(null);
  const [pendingRelease, setPendingRelease] = useState<ActivationRecord | null>(null);
  const [pendingRotate, setPendingRotate] = useState(false);
  const [rotateBusy, setRotateBusy] = useState(false);

  const load = () => {
    setLoading(true);
    setItems([]);
    api
      .licenses({ limit: PAGE_SIZE, offset })
      .then((result) => {
        setItems(result.items);
        setTotal(result.total);
      })
      .catch((caught: Error) => setError(caught.message))
      .finally(() => setLoading(false));
    api
      .projects()
      .then((result) => setProjects(result.projects))
      .catch((caught: Error) => setError(caught.message));
    api
      .signingPublicKeys()
      .then((result) => setKeys(result.keys))
      .catch((caught: Error) => setError(caught.message));
  };

  useEffect(load, [offset]);

  const activeKey = keys?.find((key) => key.active) ?? null;

  const loadActivations = (licenseId: string) => {
    setActivationList(null);
    api
      .licenseActivations(licenseId)
      .then(setActivationList)
      .catch((caught: Error) => setError(caught.message));
  };

  const openLicense = (record: LicenseRecord) => {
    setSelected(record);
    loadActivations(record.id);
  };

  const closeLicense = () => {
    setSelected(null);
    setActivationList(null);
  };

  const issue = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.issueLicense({
        projectId: projectId || null,
        features: features
          .split(",")
          .map((entry) => entry.trim())
          .filter((entry) => entry.length > 0),
        seats: Number(seats) || 1,
        days: Number(days) || 365,
        fingerprint: fingerprint.trim() || null,
        appVersion: appVersion.trim() || null,
      });
      setIssued(result.record);
      openLicense(result.record);
      setFingerprint("");
      setAppVersion("");
      load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not issue the license"));
    } finally {
      setBusy(false);
    }
  };

  const confirmRevoke = async () => {
    if (!pendingRevoke) {
      return;
    }
    const target = pendingRevoke;
    setPendingRevoke(null);
    try {
      await api.revokeLicense(target.id);
      setNotice(
        t("{lid} revoked. Offline verifiers will reject it once they check the licence status.", {
          lid: target.lid,
        })
      );
      load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not revoke the license"));
    }
  };

  const generateStatusList = async () => {
    setStatusBusy(true);
    setError(null);
    try {
      setStatusList(await api.statusList());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not sign the status list"));
    } finally {
      setStatusBusy(false);
    }
  };

  const confirmRotate = async () => {
    setPendingRotate(false);
    setRotateBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.rotateSigningKey();
      setKeys(result.keys);
      setNotice(
        t("Signing key rotated to {kid}. Licenses signed with earlier keys keep verifying.", {
          kid: result.key.kid,
        })
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not rotate the signing key"));
    } finally {
      setRotateBusy(false);
    }
  };

  const confirmRelease = async () => {    if (!pendingRelease || !selected) {
      return;
    }
    const target = pendingRelease;
    setPendingRelease(null);
    try {
      await api.releaseActivation(target.id);
      setNotice(t("Seat held by {fingerprint} released.", { fingerprint: target.fingerprint }));
      loadActivations(selected.id);
      load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Could not release the seat"));
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{t("Licenses")}</h1>
          <p className="page-subtitle">
            {t("Ed25519 signed licences your customer applications can verify offline, without calling this server.")}
          </p>
        </div>
      </div>

      {error && <Notice tone="danger" title={t("Something went wrong")}>{error}</Notice>}
      {notice && <Notice tone="ok">{notice}</Notice>}

      <Card title={t("Issue a license")} subtitle={t("The license text is signed with the workspace signing key.")}>
        <div className="form-grid" style={{ gridTemplateColumns: "1.1fr 1.1fr 80px 80px 1fr 1fr" }}>
          <Field label={t("Project")}>
            <select className="select" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">{t("No project")}</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Features")} hint={t("Comma separated, optional")}>
            <input
              className="input"
              value={features}
              onChange={(event) => setFeatures(event.target.value)}
              placeholder={t("desktop, offline")}
            />
          </Field>
          <Field label={t("Seats")}>
            <input className="input" value={seats} onChange={(event) => setSeats(event.target.value)} />
          </Field>
          <Field label={t("Valid days")}>
            <input className="input" value={days} onChange={(event) => setDays(event.target.value)} />
          </Field>
          <Field label={t("App version")} hint={t("Optional, defaults to the latest project release")}>
            <input
              className="input"
              value={appVersion}
              onChange={(event) => setAppVersion(event.target.value)}
              placeholder="1.2.3"
            />
          </Field>
          <Field label={t("Fingerprint")} hint={t("Optional, locks the license to a machine")}>
            <input
              className="input"
              value={fingerprint}
              onChange={(event) => setFingerprint(event.target.value)}
              placeholder="a1b2c3d4"
            />
          </Field>
        </div>
        <div className="row section-gap" style={{ justifyContent: "flex-end" }}>
          <Button variant="primary" onClick={issue} disabled={busy}>
            {busy ? t("Signing...") : t("Issue license")}
          </Button>
        </div>

        {issued && (
          <div className="section-gap stack">
            <Notice tone="warn" title={t("{lid} is ready", { lid: issued.lid })}>
              {t(
                "Deliver this text with the product. It carries no secret, only a signature your application can check with the public key."
              )}
            </Notice>
            <CodeBlock
              code={issued.license}
              fileName={`${issued.lid}.lic`}
              actions={<CopyButton value={issued.license} label={t("Copy license")} />}
            />
          </div>
        )}
      </Card>

      <div className="section-gap">
        <Card
          title={t("Signing public key")}
          subtitle={t("Ship this key with your verifier. It can check signatures but cannot create them.")}
          actions={
            <div className="row gap-8">
              {activeKey && <Badge tone="neutral">{activeKey.kid}</Badge>}
              <Button variant="danger" onClick={() => setPendingRotate(true)} disabled={rotateBusy || !activeKey}>
                {rotateBusy ? t("Rotating...") : t("Rotate key")}
              </Button>
            </div>
          }
        >
          {activeKey ? (
            <>
              <CodeBlock
                code={activeKey.publicKey}
                fileName="vmark-license-public.pem"
                actions={<CopyButton value={activeKey.publicKey} label={t("Copy key")} />}
              />

              <div className="section-gap">
                <div className="cell-muted" style={{ fontSize: 12 }}>
                  {t("Publish every key below so offline verifiers accept licenses issued before a rotation.")}
                </div>
                <div className="rows">
                  <div className="rows-head" style={{ gridTemplateColumns: "220px 120px 160px" }}>
                    <div>{t("Key ID")}</div>
                    <div>{t("Status")}</div>
                    <div>{t("Created")}</div>
                  </div>
                  {keys?.map((key) => (
                    <div key={key.kid} className="rows-row" style={{ gridTemplateColumns: "220px 120px 160px" }}>
                      <div className="mono cell-strong">{key.kid}</div>
                      <div>
                        <Badge tone={key.active ? "ok" : "neutral"}>{key.active ? t("Active") : t("Retired")}</Badge>
                      </div>
                      <div className="cell-muted">{formatDate(key.createdAt)}</div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <EmptyState title={t("Loading public key")} />
          )}
        </Card>
      </div>

      <div className="section-gap">
        <Card
          title={t("Revocation status list")}
          subtitle={t(
            "Signed snapshot of revoked licenses. Ship it next to your verifier so revoked licenses are rejected offline."
          )}
          actions={
            <>
              {statusList && <Badge tone="neutral">{t("{count} revoked", { count: statusList.revoked.length })}</Badge>}
              <Button variant="primary" onClick={generateStatusList} disabled={statusBusy}>
                {statusBusy ? t("Signing...") : statusList ? t("Refresh list") : t("Generate list")}
              </Button>
            </>
          }
        >
          {!statusList ? (
            <EmptyState
              title={t("No status list generated")}
              description={t("Generate a snapshot whenever revocations change, then redistribute it with your product.")}
            />
          ) : (
            <div className="stack">
              <div className="row gap-8">
                <span className="cell-muted">{t("Valid until {date}", { date: formatDate(statusList.expiresAt) })}</span>
                <span className="cell-muted">{t("Sequence {seq}", { seq: statusList.seq })}</span>
              </div>
              <CodeBlock
                code={statusList.text}
                fileName="vmark-status-list.txt"
                actions={<CopyButton value={statusList.text} label={t("Copy list")} />}
              />
            </div>
          )}
        </Card>
      </div>

      <div className="section-gap card" style={{ padding: 0 }}>
        {loading && <div className="empty"><div className="empty-title">{t("Loading licenses")}</div></div>}
        {!loading && items.length === 0 && (
          <EmptyState title={t("No licenses yet")} description={t("Issue one to give a customer a signed, verifiable license.")} />
        )}
        {items.length > 0 && (
          <div className="rows">
            <div
              className="rows-head"
              style={{ gridTemplateColumns: "1.1fr 1fr 80px 1.1fr 80px 80px 110px 140px" }}
            >
              <div>{t("License")}</div>
              <div>{t("Project")}</div>
              <div>{t("Version")}</div>
              <div>{t("Features")}</div>
              <div>{t("Seats")}</div>
              <div>{t("Status")}</div>
              <div>{t("Expires")}</div>
              <div style={{ textAlign: "right" }}>{t("Actions")}</div>
            </div>
            {items.map((item) => {
              const state = licenseState(item);
              return (
                <div
                  key={item.id}
                  className="rows-row"
                  style={{ gridTemplateColumns: "1.1fr 1fr 80px 1.1fr 80px 80px 110px 140px" }}
                >
                  <div className="mono cell-strong">{item.lid}</div>
                  <div className="cell-muted">{item.projectName ?? "-"}</div>
                  <div className="cell-muted">{item.appVersion ?? "-"}</div>
                  <div className="cell-muted">{item.features.length > 0 ? item.features.join(", ") : "-"}</div>
                  <div className="cell-muted">
                    {item.seatsUsed} / {item.seats}
                  </div>
                  <div>
                    <Badge tone={state.tone}>{t(state.label)}</Badge>
                  </div>
                  <div className="cell-muted">{formatDate(item.expiresAt)}</div>
                  <div className="cell-right row gap-8" style={{ justifyContent: "flex-end" }}>
                    <Button variant="ghost" onClick={() => openLicense(item)}>
                      {t("View")}
                    </Button>
                    {item.status === "active" && (
                      <Button variant="danger" onClick={() => setPendingRevoke(item)}>
                        {t("Revoke")}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <Pagination total={total} limit={PAGE_SIZE} offset={offset} onChange={setOffset} />
      </div>

      {selected && (
        <div className="section-gap">
          <Card
            title={t("License {lid}", { lid: selected.lid })}
            subtitle={
              selected.fingerprint
                ? t("Locked to fingerprint {fingerprint}", { fingerprint: selected.fingerprint })
                : t("Not bound to a machine fingerprint")
            }
            actions={
              <>
                <Badge tone="neutral">
                  {activationList
                    ? t("{used} of {limit} seats", { used: activationList.seatsUsed, limit: activationList.seatsLimit })
                    : t("{used} of {limit} seats", { used: selected.seatsUsed, limit: selected.seats })}
                </Badge>
                <Button variant="ghost" onClick={closeLicense}>
                  {t("Close")}
                </Button>
              </>
            }
          >
            <CodeBlock
              code={selected.license}
              fileName={`${selected.lid}.lic`}
              actions={<CopyButton value={selected.license} label={t("Copy license")} />}
            />

            <div className="section-gap">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <span className="cell-muted">{t("Activations and seat leases")}</span>
                <Button variant="ghost" onClick={() => loadActivations(selected.id)}>
                  {t("Refresh")}
                </Button>
              </div>

              {!activationList && <EmptyState title={t("Loading seats")} />}
              {activationList && activationList.items.length === 0 && (
                <EmptyState
                  title={t("No activations")}
                  description={t("Applications appear here after their first activation call and keep their seat alive with heartbeats.")}
                />
              )}
              {activationList && activationList.items.length > 0 && (
                <div className="rows">
                  <div
                    className="rows-head"
                    style={{ gridTemplateColumns: "1.3fr 90px 150px 150px 100px" }}
                  >
                    <div>{t("Fingerprint")}</div>
                    <div>{t("Status")}</div>
                    <div>{t("Last heartbeat")}</div>
                    <div>{t("Lease expires")}</div>
                    <div style={{ textAlign: "right" }}>{t("Actions")}</div>
                  </div>
                  {activationList.items.map((activation) => {
                    const state = activationState(activation);
                    return (
                      <div
                        key={activation.id}
                        className="rows-row"
                        style={{ gridTemplateColumns: "1.3fr 90px 150px 150px 100px" }}
                      >
                        <div className="mono cell-strong">{activation.fingerprint}</div>
                        <div>
                          <Badge tone={state.tone}>{t(state.label)}</Badge>
                        </div>
                        <div className="cell-muted">{formatDate(activation.lastHeartbeatAt)}</div>
                        <div className="cell-muted">{formatDate(activation.leaseExpiresAt)}</div>
                        <div className="cell-right">
                          {activation.status !== "released" && (
                            <Button variant="ghost" onClick={() => setPendingRelease(activation)}>
                              {t("Release")}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={pendingRevoke !== null}
        title={t("Revoke license")}
        message={
          pendingRevoke
            ? t(
                "{lid} will be marked revoked. Licences already delivered keep a valid signature, so revoke it wherever you publish the status list.",
                { lid: pendingRevoke.lid }
              )
            : ""
        }
        confirmLabel={t("Revoke")}
        tone="danger"
        onConfirm={confirmRevoke}
        onCancel={() => setPendingRevoke(null)}
      />

      <ConfirmDialog
        open={pendingRelease !== null}
        title={t("Release seat")}
        message={
          pendingRelease
            ? t(
                "{fingerprint} loses its seat at the next heartbeat. The application can activate again while seats are free.",
                { fingerprint: pendingRelease.fingerprint }
              )
            : ""
        }
        confirmLabel={t("Release")}
        tone="danger"
        onConfirm={confirmRelease}
        onCancel={() => setPendingRelease(null)}
      />

      <ConfirmDialog
        open={pendingRotate}
        title={t("Rotate signing key")}
        message={t(
          "New licenses will be signed with a fresh key. Earlier keys are retired but stay published, so licenses already delivered keep verifying."
        )}
        confirmLabel={t("Rotate key")}
        tone="danger"
        onConfirm={confirmRotate}
        onCancel={() => setPendingRotate(false)}
      />
    </>
  );
}
