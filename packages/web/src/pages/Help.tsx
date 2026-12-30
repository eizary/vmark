import { ReactNode, useState } from "react";

import { Card, CodeBlock } from "../components/ui";
import { useI18n } from "../i18n";

const VERIFY_CURL = `curl -sS -X POST https://YOUR_HOST/api/v1/verify/files \\
  -H "X-API-Key: <api-key>" \\
  -H "Content-Type: application/json" \\
  -d '{"files":[{"name":"Telemetry.cs","content":"..."}]}'`;

const ACTIVATION_COMMANDS = `vmark license activate app.lic --fingerprint "$MACHINE_ID" --server https://YOUR_HOST --app-version 2.1.0
vmark license heartbeat --token <activation-token> --server https://YOUR_HOST --app-version 2.1.0
vmark license release --token <activation-token> --server https://YOUR_HOST`;

const OFFLINE_VERIFY = `vmark license verify app.lic --public-key vmark-license-public.pem --fingerprint "$MACHINE_ID"`;

const MANIFEST_CURL = `curl -sS https://YOUR_HOST/api/v1/projects/<projectId>/releases/manifest`;

const SCAN_CLI = `export VMARK_VERIFY_KEY="VK-....-....-....-...."
vmark scan ./dist --key "$VMARK_VERIFY_KEY" --require --json > vmark-report.json`;

const CI_ACTION = `permissions:
  contents: read
  security-events: write

steps:
  - uses: eizary/vmark/.github/actions/vmark-scan@main
    with:
      key: \${{ secrets.VMARK_VERIFY_KEY }}
      path: dist
      require: "true"
  - uses: github/codeql-action/upload-sarif@v3
    if: always()
    with:
      sarif_file: vmark-results.sarif`;

const SCAN_NODE = `import { scanText } from "@vmark/core";

const result = scanText(source, [process.env.VMARK_VERIFY_KEY!]);
if (result.hits.length === 0) throw new Error("Watermark missing");

for (const hit of result.hits) {
  console.log(hit.payload.projectId, hit.payload.snippetId, hit.keyIndex);
}`;

const LICENSE_FORMAT = `VM-LIC-1.<base64url(payload JSON)>.<base64url(Ed25519 signature)>`;

const VERIFY_LICENSE_NODE = `const { verify } = require("node:crypto");

const normalize = (value) => value.trim().toLowerCase().replace(/[^0-9a-z]/g, "");

function verifyLicense(text, publicKeyPem, fingerprint = null) {
  const parts = text.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "VM-LIC-1") throw new Error("malformed");

  const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  if (payload.v !== 1) throw new Error("unsupported_version");

  const signed = Buffer.from(\`\${parts[0]}.\${parts[1]}\`, "ascii");
  if (!verify(null, signed, publicKeyPem, Buffer.from(parts[2], "base64url"))) {
    throw new Error("bad_signature");
  }
  if (payload.exp <= Math.floor(Date.now() / 1000)) throw new Error("expired");
  if (payload.fp && fingerprint && normalize(payload.fp) !== normalize(fingerprint)) {
    throw new Error("fingerprint_mismatch");
  }
  return payload;
}`;

const STATUS_CHECK = `const parts = listText.trim().split(".");
if (parts.length !== 3 || parts[0] !== "VM-LSL-1") throw new Error("status_list_malformed");

const list = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
const signed = Buffer.from(\`\${parts[0]}.\${parts[1]}\`, "ascii");

if (!verify(null, signed, publicKeyPem, Buffer.from(parts[2], "base64url"))) {
  throw new Error("status_list_bad_signature");
}
if (list.exp <= Math.floor(Date.now() / 1000)) throw new Error("status_list_expired");
if (list.tid !== payload.tid) throw new Error("workspace_mismatch");
if (list.rev.some((entry) => entry.lid === payload.lid)) throw new Error("revoked");`;

const SECTIONS = [
  { id: "help-workspace", label: "Create a workspace" },
  { id: "help-projects", label: "Projects" },
  { id: "help-carriers", label: "Issue and inspect carriers" },
  { id: "help-verify", label: "Verify code" },
  { id: "help-keys", label: "Verification keys" },
  { id: "help-licenses", label: "Licenses" },
  { id: "help-releases", label: "Releases and forced updates" },
  { id: "help-members", label: "Members, invitations and quotas" },
  { id: "help-security", label: "Account security" },
  { id: "help-audit", label: "Audit log" },
  { id: "help-language", label: "Language and website" },
  { id: "help-troubleshooting", label: "Troubleshooting" },
];

const TROUBLES: Array<[string, string]> = [
  ["401 after a password change", "Sessions were rotated on purpose; sign in again."],
  [
    "403 below the minimum supported version",
    "Update the client or lower Min version on a new release.",
  ],
  ["403 licence expired or revoked", "Renew the licence or issue a new one."],
  ["403 licence locked to another machine", "The licence fingerprint does not match this machine."],
  [
    "409 all seats in use",
    "Release a seat in the console or increase the seats on the licence.",
  ],
  [
    "404 licence not registered on this server",
    "Activation ran against another workspace or database.",
  ],
  [
    "Offline verification rejects the licence",
    "Check the shipped public key and that the status list is still valid.",
  ],
  [
    "Public key card keeps loading",
    "The server build is older than the console; rebuild and restart the server.",
  ],
];

function Paragraph(props: { children: string }) {
  return <p className="help-p">{props.children}</p>;
}

function Bullets(props: { items: string[] }) {
  return (
    <ul className="help-list">
      {props.items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function Section(props: { id: string; title: string; children: ReactNode }) {
  return (
    <div id={props.id} className="section-gap help-section">
      <Card title={props.title}>{props.children}</Card>
    </div>
  );
}

export default function HelpPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<"guide" | "developers">("guide");

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{t("Help")}</h1>
          <p className="page-subtitle">
            {t("Console walkthrough and developer integration for the VMark keys.")}
          </p>
        </div>
      </div>

      <div className="tabs">
        <button
          type="button"
          className={tab === "guide" ? "tab active" : "tab"}
          onClick={() => setTab("guide")}
        >
          {t("User guide")}
        </button>
        <button
          type="button"
          className={tab === "developers" ? "tab active" : "tab"}
          onClick={() => setTab("developers")}
        >
          {t("Developer integration")}
        </button>
      </div>

      <div hidden={tab !== "guide"}>
      <div className="help-toc">
        {SECTIONS.map((section) => (
          <a key={section.id} href={`#${section.id}`}>
            {t(section.label)}
          </a>
        ))}
      </div>

      <Section id="help-workspace" title={t("Create a workspace")}>
        <Paragraph>{t("Open the console and choose Create one below the sign in form.")}</Paragraph>
        <Paragraph>
          {t(
            "Enter a workspace name, an email address and a password of at least eight characters. The first account owns the workspace."
          )}
        </Paragraph>
        <Paragraph>
          {t(
            "The next screen shows the workspace verification key. Copy it into your build pipeline now; it is shown in full only once and decodes every carrier issued here."
          )}
        </Paragraph>
      </Section>

      <Section id="help-projects" title={t("Projects")}>
        <Paragraph>{t("Projects group carriers and releases for one product.")}</Paragraph>
        <Paragraph>
          {t(
            "Open Projects, choose New project, enter a name, pick the carrier language and create it. Open the row to manage carriers and releases."
          )}
        </Paragraph>
      </Section>

      <Section id="help-carriers" title={t("Issue and inspect carriers")}>
        <Paragraph>
          {t("A carrier is inert, build-safe code that embeds a per-workspace watermark.")}
        </Paragraph>
        <Bullets
          items={[
            t("Choose the language and an optional note under Issue a carrier, then choose Issue carrier."),
            t("Download the file and commit it to your project."),
            t("Keep the verification key. If the workspace has none, VMark creates one and shows it once here."),
            t("Use View to copy or download a carrier, and Revoke when it should no longer count as valid."),
          ]}
        />
      </Section>

      <Section id="help-verify" title={t("Verify code")}>
        <Paragraph>
          {t(
            "Verify scans pasted text, uploaded source files or compiled artifacts such as .dll, .exe, .class and .pyc. Artifacts are inspected, never executed."
          )}
        </Paragraph>
        <Paragraph>
          {t("Every scan is stored under Verification history with the source, file name and match counts.")}
        </Paragraph>
        <Paragraph>
          {t("From a pipeline, create an API key in Settings and call the verification endpoint:")}
        </Paragraph>
        <CodeBlock code={VERIFY_CURL} fileName="verify.sh" />
        <Paragraph>{t("Or scan locally without uploading anything:")}</Paragraph>
        <CodeBlock code={'vmark scan ./src --key <VK-...> --require'} fileName="scan.sh" />
      </Section>

      <Section id="help-keys" title={t("Verification keys")}>
        <Paragraph>{t("Keys decode carriers. A key is created automatically with the first carrier.")}</Paragraph>
        <Bullets
          items={[
            t("Issue a new key for another build line or rotation."),
            t(
              "Retire stops new carriers from using a key. Shipped carriers stay readable, so keep retired keys in the pipeline while those builds are supported."
            ),
          ]}
        />
      </Section>

      <Section id="help-licenses" title={t("Licenses")}>
        <Paragraph>{t("Licences are signed with Ed25519 and verified offline by the customer application.")}</Paragraph>
        <Bullets
          items={[
            t(
              "Optionally pick a project, then set features, seats, valid days and an application version. With a project selected, an empty version uses its latest release."
            ),
            t("Set a fingerprint to lock the licence to one machine."),
            t("Choose Issue license and deliver the .lic text. It carries no secret, only a signature."),
            t(
              "View shows the seat holders. Release frees a seat; Revoke revokes the licence and releases all of its seats."
            ),
          ]}
        />

        <div className="help-subtitle">{t("Activation and heartbeat")}</div>
        <Paragraph>
          {t(
            "Applications activate once and then send a heartbeat before the 900 second lease expires. The CLI wraps all three calls:"
          )}
        </Paragraph>
        <CodeBlock code={ACTIVATION_COMMANDS} fileName="activation.sh" />
        <Paragraph>
          {t(
            "Activation returns 409 when every seat is in use and 403 for revoked, expired or below-minimum licences."
          )}
        </Paragraph>

        <div className="help-subtitle">{t("Offline verification and revocation")}</div>
        <Paragraph>{t("Ship the signing public key with the application and verify locally:")}</Paragraph>
        <CodeBlock code={OFFLINE_VERIFY} fileName="verify.sh" />
        <Paragraph>
          {t(
            "Generate a signed status list from the Licenses screen and ship it too, so revoked licences are rejected offline. Refresh it when revocations change; it expires after seven days by default."
          )}
        </Paragraph>

        <div className="help-subtitle">{t("Signing key rotation")}</div>
        <Paragraph>
          {t(
            "Rotate key retires the current signing key and starts a new one. Publish the full key set from GET /api/v1/licenses/public-keys before rotating so verifiers accept licences issued under either key."
          )}
        </Paragraph>
      </Section>

      <Section id="help-releases" title={t("Releases and forced updates")}>
        <Bullets
          items={[
            t("Version must increase and looks like 1.2.3. Min version is the oldest client still supported."),
            t("Release notes and Download URL are exposed by the public update manifest."),
            t(
              "Revoke licenses issued for older versions revokes active licences below the minimum and frees their seats."
            ),
            t(
              "Clients below the minimum receive 403 on activation or heartbeat, lose their seat and are audited as activation.rejected."
            ),
          ]}
        />
        <Paragraph>{t("The update check needs no session:")}</Paragraph>
        <CodeBlock code={MANIFEST_CURL} fileName="manifest.sh" />
      </Section>

      <Section id="help-members" title={t("Members, invitations and quotas")}>
        <Bullets
          items={[
            t("Owners and admins invite members by email. The invitation link is valid for seven days and shown once."),
            t("Invitations can be withdrawn before they are accepted."),
            t("Owners can remove members, but never themselves or the last owner."),
            t(
              "Save quotas sets limits for members, projects, active carriers and monthly verifications. Exceeding a limit returns 403 with current usage."
            ),
          ]}
        />
      </Section>

      <Section id="help-security" title={t("Account security")}>
        <Bullets
          items={[
            t("Change password requires the current password and signs out every other session."),
            t(
              "Owners generate reset links for any member; admins only for regular members. The link is valid for one hour, works once and signs out existing sessions."
            ),
          ]}
        />
      </Section>

      <Section id="help-audit" title={t("Audit log")}>
        <Bullets
          items={[
            t(
              "The log records issuance, revocation, verification, licence, release, member and account activity, newest first."
            ),
            t("Owners and admins can purge expired entries; the removal is recorded as audit.purged."),
            t(
              "Entries older than the retention window (180 days by default) are removed automatically. VW_AUDIT_RETENTION_DAYS controls it; 0 keeps everything."
            ),
          ]}
        />
      </Section>

      <Section id="help-language" title={t("Language and website")}>
        <Paragraph>
          {t(
            "Use the language switch at the bottom of the sidebar; the choice is remembered in the browser. The Website link opens the product site under /site."
          )}
        </Paragraph>
      </Section>

      <Section id="help-troubleshooting" title={t("Troubleshooting")}>
        <div className="rows help-rows">
          <div className="rows-head" style={{ gridTemplateColumns: "1fr 1.6fr" }}>
            <div>{t("Symptom")}</div>
            <div>{t("Meaning and fix")}</div>
          </div>
          {TROUBLES.map(([symptom, fix]) => (
            <div key={symptom} className="rows-row" style={{ gridTemplateColumns: "1fr 1.6fr" }}>
              <div className="cell-strong">{t(symptom)}</div>
              <div className="cell-muted">{t(fix)}</div>
            </div>
          ))}
        </div>
      </Section>
      </div>

      {tab === "developers" && (
        <>
          <Section id="dev-keys" title={t("Two keys, two jobs")}>
            <Bullets
              items={[
                t(
                  "Verification key (VK-...): decodes carriers. Keep it in CI or on the server; never ship it in a client."
                ),
                t(
                  "Licence public key (PEM, Ed25519): verifies licences offline. Ship it with the application; it is public."
                ),
              ]}
            />
          </Section>

          <Section id="dev-verify-key" title={t("Use the verification key in CI")}>
            <Paragraph>
              {t(
                "Store the key as a pipeline secret such as VMARK_VERIFY_KEY and fail the build when no carrier is found:"
              )}
            </Paragraph>
            <CodeBlock code={SCAN_CLI} fileName="ci.sh" />
            <Paragraph>
              {t(
                "The repository also ships a GitHub Action that builds the scanner in the pipeline and writes a SARIF report for code scanning:"
              )}
            </Paragraph>
            <CodeBlock code={CI_ACTION} fileName="workflow.yml" />
            <Paragraph>
              {t("In Node or TypeScript, scanText from @vmark/core returns every decoded carrier:")}
            </Paragraph>
            <CodeBlock code={SCAN_NODE} fileName="scan.ts" />
            <Paragraph>{t("Without exposing the key to the pipeline, call the API with an API key:")}</Paragraph>
            <CodeBlock code={VERIFY_CURL} fileName="verify.sh" />
          </Section>

          <Section id="dev-license-key" title={t("Use the licence public key in your app")}>
            <Paragraph>
              {t(
                "Licences are self-contained. Ship the PEM from the Licenses screen and verify with Ed25519; no server call is needed."
              )}
            </Paragraph>
            <Paragraph>{t("Format:")}</Paragraph>
            <CodeBlock code={LICENSE_FORMAT} fileName="license.txt" />
            <Paragraph>
              {t(
                "The signature covers the ASCII text VM-LIC-1.<payload segment>. Payload fields: v, lid, tid, pid, features, seats, iat, exp, fp, kid, av."
              )}
            </Paragraph>
            <Paragraph>
              {t(
                "Check in this order: structure, v === 1, signature, exp, fingerprint (normalised to lowercase alphanumerics), optional minimum version, optional revocation list."
              )}
            </Paragraph>
            <CodeBlock code={VERIFY_LICENSE_NODE} fileName="verify-license.js" />
            <Paragraph>
              {t(
                "Java, C#, Python and Go ship as SDKs under sdk/, all validated against the same protocol vectors."
              )}
            </Paragraph>
          </Section>

          <Section id="dev-status" title={t("Reject revoked licences offline")}>
            <Paragraph>
              {t(
                "Generate a signed status list from the Licenses screen and ship it with the app. Verify the VM-LSL-1 signature, require tid to match, reject an expired list, then look up the licence id:"
              )}
            </Paragraph>
            <CodeBlock code={STATUS_CHECK} fileName="status-list.js" />
          </Section>

          <Section id="dev-rotation" title={t("Rotate signing keys safely")}>
            <Bullets
              items={[
                t("Publish every key from GET /api/v1/licenses/public-keys and select by the payload kid."),
                t("Keep retired keys in the verifier; licences signed by them stay valid until exp."),
                t("Rotate only after clients that bundle the new key set are deployed."),
              ]}
            />
          </Section>
        </>
      )}
    </>
  );
}
