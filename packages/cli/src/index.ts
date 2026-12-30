#!/usr/bin/env node
import * as fs from "fs";
import * as path from "path";

import {
  LANGUAGE_FILE_EXTENSIONS,
  detectArtifactFormat,
  isLicenseRevoked,
  maskKey,
  minutesToDate,
  scanBinary,
  scanText,
  tryParseKey,
  verifyLicense,
  verifyStatusList,
} from "@vmark/core";
import type { WatermarkPayload } from "@vmark/core";

const EXTENSIONS = new Set(
  Object.values(LANGUAGE_FILE_EXTENSIONS)
    .flat()
    .map((extension) => extension.toLowerCase())
);

const ARTIFACT_EXTENSIONS = new Set([
  ".dll",
  ".exe",
  ".class",
  ".pyc",
  ".so",
  ".dylib",
  ".node",
  ".jar",
  ".wasm",
]);

const ARTIFACT_SKIPPED_DIRECTORIES = new Set(["node_modules", ".git", "obj"]);

/**
 * Output folders are skipped for source files because they only hold
 * generated copies, but compiled artifacts are collected from them: that is
 * exactly where a build leaves its .dll, .class or .pyc files.
 */
const GENERATED_DIRECTORIES = new Set([
  "bin",
  "obj",
  "dist",
  "build",
  "out",
  "target",
  ".next",
  ".nuxt",
  "coverage",
  "vendor",
]);

const MAX_FILE_BYTES = 4 * 1024 * 1024;

interface CliOptions {
  command: string;
  subcommand: string | null;
  target: string;
  key: string | null;
  publicKeyPath: string | null;
  fingerprint: string | null;
  statusListPath: string | null;
  server: string | null;
  token: string | null;
  appVersion: string | null;
  sarifPath: string | null;
  json: boolean;
  requireHit: boolean;
}

function usage(): void {
  process.stdout.write(`VMark watermark scanner and license verifier

Usage:
  vmark scan <file-or-directory> --key <VK-...> [--sarif <file>] [--json] [--require]
  vmark license verify <license-file> --public-key <pem-file> [--fingerprint <value>] [--status-list <file>] [--json]
  vmark license status <status-list-file> --public-key <pem-file> [--json]
  vmark license activate <license-file> --fingerprint <value> --server <url> [--app-version <version>] [--json]
  vmark license heartbeat --token <activation-token> --server <url> [--app-version <version>] [--json]
  vmark license release --token <activation-token> --server <url> [--json]

Options:
  --key <key>           Verification key issued by the console (required for decoding)
  --public-key <file>   PEM public key of the license signer
  --fingerprint <value> Machine fingerprint to compare with a node-locked license
  --server <url>        VMark server base URL, for example http://localhost:4000
  --token <token>       Activation token returned by "license activate"
  --app-version <ver>   Application version reported to activation and heartbeat
  --sarif <file>        Write the scan findings as a SARIF 2.1.0 report
  --json                Print machine readable output
  --require             Exit with code 1 when no carrier is found

Source files and compiled artifacts are both supported. Assemblies (.dll,
.exe), class files (.class), bytecode modules (.pyc) and shared libraries are
read as binary containers. The scanner never uploads anything. Decoding
happens locally, and license verification is fully offline. Activation and
heartbeat calls bind one seat to this machine.

`);
}

function parseArguments(argv: string[]): CliOptions {
  const command = argv[0] ?? "help";
  const subcommand = command === "license" ? argv[1] ?? null : null;
  const options: CliOptions = {
    command,
    subcommand,
    target: "",
    key: null,
    publicKeyPath: null,
    fingerprint: null,
    statusListPath: null,
    server: null,
    token: null,
    appVersion: null,
    sarifPath: null,
    json: false,
    requireHit: false,
  };

  const start = subcommand ? 2 : 1;
  for (let index = start; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === "--key") {
      options.key = argv[++index] ?? null;
    } else if (argument.startsWith("--key=")) {
      options.key = argument.slice("--key=".length);
    } else if (argument === "--public-key") {
      options.publicKeyPath = argv[++index] ?? null;
    } else if (argument.startsWith("--public-key=")) {
      options.publicKeyPath = argument.slice("--public-key=".length);
    } else if (argument === "--fingerprint") {
      options.fingerprint = argv[++index] ?? null;
    } else if (argument.startsWith("--fingerprint=")) {
      options.fingerprint = argument.slice("--fingerprint=".length);
    } else if (argument === "--status-list") {
      options.statusListPath = argv[++index] ?? null;
    } else if (argument.startsWith("--status-list=")) {
      options.statusListPath = argument.slice("--status-list=".length);
    } else if (argument === "--server") {
      options.server = argv[++index] ?? null;
    } else if (argument.startsWith("--server=")) {
      options.server = argument.slice("--server=".length);
    } else if (argument === "--token") {
      options.token = argv[++index] ?? null;
    } else if (argument.startsWith("--token=")) {
      options.token = argument.slice("--token=".length);
    } else if (argument === "--app-version") {
      options.appVersion = argv[++index] ?? null;
    } else if (argument.startsWith("--app-version=")) {
      options.appVersion = argument.slice("--app-version=".length);
    } else if (argument === "--sarif") {
      options.sarifPath = argv[++index] ?? null;
    } else if (argument.startsWith("--sarif=")) {
      options.sarifPath = argument.slice("--sarif=".length);
    } else if (argument === "--json") {
      options.json = true;
    } else if (argument === "--require") {
      options.requireHit = true;
    } else if (!argument.startsWith("--") && options.target === "") {
      options.target = argument;
    }
  }

  return options;
}

function collectFiles(target: string): string[] {
  const stat = fs.statSync(target);
  if (stat.isFile()) {
    return [target];
  }
  const files: string[] = [];
  const walk = (directory: string, allowSources: boolean): void => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!ARTIFACT_SKIPPED_DIRECTORIES.has(entry.name)) {
          walk(
            path.join(directory, entry.name),
            allowSources && !GENERATED_DIRECTORIES.has(entry.name)
          );
        }
      } else if (entry.isFile()) {
        const extension = path.extname(entry.name).toLowerCase();
        if (ARTIFACT_EXTENSIONS.has(extension)) {
          files.push(path.join(directory, entry.name));
        } else if (allowSources && EXTENSIONS.has(extension)) {
          files.push(path.join(directory, entry.name));
        }
      }
    }
  };
  walk(target, true);
  return files;
}

function formatStamp(minutes: number): string {
  const date = minutesToDate(minutes);
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

interface ScanFinding {
  file: string;
  kind: string;
  line: number | null;
  snippet: number;
  project: number;
  sequence: number;
  issuedAt: string;
}

const SARIF_SCHEMA = "https://json.schemastore.org/sarif-2.1.0.json";
const SARIF_RULE_ID = "vmark/carrier";

/** Converts a character offset into a one-based line number. */
function lineOf(text: string, position: number): number {
  let line = 1;
  for (let index = 0; index < position && index < text.length; index++) {
    if (text[index] === "\n") {
      line++;
    }
  }
  return line;
}

/**
 * A carrier is informational for code scanning: it proves which workspace
 * issued the code, it is not a defect.
 */
function buildSarif(findings: ScanFinding[]): unknown {
  return {
    $schema: SARIF_SCHEMA,
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "VMark",
            informationUri: "https://github.com/eizary/vmark",
            rules: [
              {
                id: SARIF_RULE_ID,
                name: "WatermarkCarrier",
                shortDescription: { text: "VMark watermark carrier" },
                fullDescription: {
                  text: "Integers in the file decode with the workspace verification key, which proves the carrier was issued by that workspace.",
                },
                defaultConfiguration: { level: "note" },
              },
            ],
          },
        },
        results: findings.map((finding) => {
          const uri = finding.file.split(path.sep).join("/");
          return {
            ruleId: SARIF_RULE_ID,
            level: "note",
            message: {
              text: `Watermark carrier #${finding.snippet} for project ${finding.project} (issue ${finding.sequence}, ${finding.kind}, issued ${finding.issuedAt})`,
            },
            partialFingerprints: {
              "vmarkCarrier/v1": `${uri}#${finding.project}-${finding.snippet}-${finding.sequence}`,
            },
            properties: {
              projectId: finding.project,
              snippetId: finding.snippet,
              snippetSeq: finding.sequence,
              issuedAt: finding.issuedAt,
            },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri, uriBaseId: "%SRCROOT%" },
                  region: { startLine: finding.line ?? 1, startColumn: 1 },
                },
              },
            ],
          };
        }),
      },
    ],
  };
}

function runLicenseVerify(options: CliOptions): void {
  if (!options.target || !options.publicKeyPath) {
    process.stderr.write("Usage: vmark license verify <license-file> --public-key <pem-file>\n");
    process.exit(1);
  }

  let text: string;
  let publicKey: string;
  try {
    text = fs.readFileSync(options.target, "utf8");
    publicKey = fs.readFileSync(options.publicKeyPath, "utf8");
  } catch (caught) {
    process.stderr.write(`${caught instanceof Error ? caught.message : "Could not read the input files"}\n`);
    process.exit(1);
  }

  const result = verifyLicense(text, publicKey, { fingerprint: options.fingerprint });
  const payload = result.payload;

  let valid = result.valid;
  let reason: string | null = result.reason;
  let status: {
    valid: boolean;
    reason: string | null;
    revoked: boolean;
    expiresAt: string | null;
    revokedAt: string | null;
  } | null = null;

  if (options.statusListPath) {
    let listText: string;
    try {
      listText = fs.readFileSync(options.statusListPath, "utf8");
    } catch (caught) {
      process.stderr.write(
        `${caught instanceof Error ? caught.message : "Could not read the status list"}\n`
      );
      process.exit(1);
    }

    const listResult = verifyStatusList(listText, publicKey);
    if (!listResult.valid || !listResult.payload) {
      status = {
        valid: false,
        reason: listResult.reason,
        revoked: false,
        expiresAt: null,
        revokedAt: null,
      };
      if (valid) {
        valid = false;
        reason = `status_list_${listResult.reason}`;
      }
    } else {
      const list = listResult.payload;
      const entry = payload ? isLicenseRevoked(list, payload.lid) : null;
      const sameWorkspace = payload ? list.tid === payload.tid : true;
      status = {
        valid: sameWorkspace,
        reason: sameWorkspace ? null : "workspace_mismatch",
        revoked: entry !== null,
        expiresAt: new Date(list.exp * 1000).toISOString(),
        revokedAt: entry ? new Date(entry.at * 1000).toISOString() : null,
      };
      if (!sameWorkspace && valid) {
        valid = false;
        reason = "status_list_workspace_mismatch";
      } else if (entry !== null && valid) {
        valid = false;
        reason = "revoked";
      }
    }
  }

  if (options.json) {
    process.stdout.write(JSON.stringify({ valid, reason, payload, status }, null, 2) + "\n");
  } else {
    process.stdout.write("VMark license\n");
    process.stdout.write(`  file     : ${options.target}\n`);
    process.stdout.write(`  result   : ${valid ? "valid" : `rejected (${reason})`}\n`);
    if (status) {
      const state = status.valid
        ? `valid until ${status.expiresAt?.slice(0, 16).replace("T", " ")} UTC`
        : `rejected (${status.reason})`;
      process.stdout.write(`  status   : ${state}${status.revoked ? ", listed as revoked" : ""}\n`);
    }
    if (payload) {
      const expires = new Date(payload.exp * 1000).toISOString().slice(0, 10);
      process.stdout.write(`  license  : ${payload.lid}\n`);
      process.stdout.write(`  workspace: ${payload.tid}\n`);
      process.stdout.write(`  features : ${payload.features.length > 0 ? payload.features.join(", ") : "-"}\n`);
      process.stdout.write(`  version  : ${payload.av ?? "-"}\n`);
      process.stdout.write(`  seats    : ${payload.seats}\n`);
      process.stdout.write(`  expires  : ${expires}\n`);
      if (payload.fp) {
        process.stdout.write(`  bound to : ${payload.fp}\n`);
      }
    }
  }

  process.exit(valid ? 0 : 1);
}

function runLicenseStatus(options: CliOptions): void {
  if (!options.target || !options.publicKeyPath) {
    process.stderr.write("Usage: vmark license status <status-list-file> --public-key <pem-file>\n");
    process.exit(1);
  }

  let text: string;
  let publicKey: string;
  try {
    text = fs.readFileSync(options.target, "utf8");
    publicKey = fs.readFileSync(options.publicKeyPath, "utf8");
  } catch (caught) {
    process.stderr.write(`${caught instanceof Error ? caught.message : "Could not read the input files"}\n`);
    process.exit(1);
  }

  const result = verifyStatusList(text, publicKey);
  const payload = result.payload;

  if (options.json) {
    writeJson({ valid: result.valid, reason: result.reason, payload });
  } else {
    process.stdout.write("VMark status list\n");
    process.stdout.write(`  file     : ${options.target}\n`);
    process.stdout.write(`  result   : ${result.valid ? "valid" : `rejected (${result.reason})`}\n`);
    if (payload) {
      process.stdout.write(`  workspace: ${payload.tid}\n`);
      process.stdout.write(`  sequence : ${payload.seq}\n`);
      process.stdout.write(`  issued   : ${new Date(payload.iat * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC\n`);
      process.stdout.write(`  stale at : ${new Date(payload.exp * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC\n`);
      process.stdout.write(`  revoked  : ${payload.rev.length}\n`);
      for (const entry of payload.rev) {
        const at = new Date(entry.at * 1000).toISOString().slice(0, 10);
        process.stdout.write(`    ${entry.lid}  ${at}  ${entry.reason ?? "-"}\n`);
      }
    }
  }

  process.exit(result.valid ? 0 : 1);
}

function apiBase(server: string): string {
  const trimmed = server.replace(/\/+$/, "");
  return trimmed.endsWith("/api/v1") ? trimmed : `${trimmed}/api/v1`;
}

async function postJson(
  options: CliOptions,
  pathname: string,
  body: unknown
): Promise<{ ok: boolean; status: number; data: any }> {
  const response = await fetch(`${apiBase(options.server as string)}${pathname}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data: any = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { ok: response.ok, status: response.status, data };
}

function writeJson(value: unknown): void {
  process.stdout.write(JSON.stringify(value, null, 2) + "\n");
}

function writeFailure(status: number, data: any): void {
  const message = typeof data?.message === "string" ? data.message : `Request failed with status ${status}`;
  process.stderr.write(`${message}\n`);
}

function formatLease(value: unknown): string {
  if (typeof value !== "string") {
    return "-";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

async function runLicenseActivate(options: CliOptions): Promise<void> {
  if (!options.target || !options.server || !options.fingerprint) {
    process.stderr.write(
      "Usage: vmark license activate <license-file> --fingerprint <value> --server <url>\n"
    );
    process.exit(1);
  }

  const license = fs.readFileSync(options.target, "utf8").trim();
  const result = await postJson(options, "/activations", {
    license,
    fingerprint: options.fingerprint,
    appVersion: options.appVersion ?? undefined,
  });

  if (options.json) {
    writeJson({ status: result.status, body: result.data });
  } else if (result.ok) {
    process.stdout.write("VMark activation\n");
    process.stdout.write(`  server  : ${options.server}\n`);
    process.stdout.write(`  license : ${result.data.lid}\n`);
    process.stdout.write(`  machine : ${result.data.fingerprint}\n`);
    process.stdout.write(`  version : ${options.appVersion ?? "-"}\n`);
    process.stdout.write(`  seats   : ${result.data.seatsUsed} of ${result.data.seatsLimit}\n`);
    process.stdout.write(`  lease   : ${formatLease(result.data.expiresAt)}\n`);
    process.stdout.write(`  token   : ${result.data.token}\n`);
  } else {
    writeFailure(result.status, result.data);
  }

  process.exit(result.ok ? 0 : 1);
}

async function runLicenseHeartbeat(options: CliOptions): Promise<void> {
  if (!options.token || !options.server) {
    process.stderr.write("Usage: vmark license heartbeat --token <token> --server <url>\n");
    process.exit(1);
  }

  const result = await postJson(options, "/activations/heartbeat", {
    token: options.token,
    appVersion: options.appVersion ?? undefined,
  });

  if (options.json) {
    writeJson({ status: result.status, body: result.data });
  } else if (result.ok) {
    process.stdout.write("VMark heartbeat\n");
    process.stdout.write(`  license : ${result.data.lid}\n`);
    process.stdout.write(`  machine : ${result.data.fingerprint}\n`);
    process.stdout.write(`  version : ${options.appVersion ?? "-"}\n`);
    process.stdout.write(`  seats   : ${result.data.seatsUsed} of ${result.data.seatsLimit}\n`);
    process.stdout.write(`  lease   : ${formatLease(result.data.expiresAt)}\n`);
  } else {
    writeFailure(result.status, result.data);
  }

  process.exit(result.ok ? 0 : 1);
}

async function runLicenseRelease(options: CliOptions): Promise<void> {
  if (!options.token || !options.server) {
    process.stderr.write("Usage: vmark license release --token <token> --server <url>\n");
    process.exit(1);
  }

  const result = await postJson(options, "/activations/release", { token: options.token });

  if (options.json) {
    writeJson({ status: result.status, body: result.data });
  } else if (result.ok) {
    process.stdout.write("VMark release\n");
    process.stdout.write(`  license : ${result.data.lid}\n`);
    process.stdout.write(`  seats   : ${result.data.seatsUsed} of ${result.data.seatsLimit}\n`);
  } else {
    writeFailure(result.status, result.data);
  }

  process.exit(result.ok ? 0 : 1);
}

async function main(): Promise<void> {
  const options = parseArguments(process.argv.slice(2));

  if (options.command === "license") {
    if (options.subcommand === "verify") {
      runLicenseVerify(options);
      return;
    }
    if (options.subcommand === "status") {
      runLicenseStatus(options);
      return;
    }
    if (options.subcommand === "activate") {
      await runLicenseActivate(options);
      return;
    }
    if (options.subcommand === "heartbeat") {
      await runLicenseHeartbeat(options);
      return;
    }
    if (options.subcommand === "release") {
      await runLicenseRelease(options);
      return;
    }
    usage();
    process.exit(1);
  }

  if (options.command !== "scan" || !options.target) {
    usage();
    process.exit(options.command === "help" ? 0 : 1);
  }

  if (!options.key) {
    process.stderr.write("A verification key is required: --key VK-...\n");
    process.exit(1);
  }

  const keyBytes = tryParseKey(options.key);
  if (!keyBytes) {
    process.stderr.write("The verification key is not valid.\n");
    process.exit(1);
  }

  const files = collectFiles(options.target);
  const findings: ScanFinding[] = [];
  let artifactCount = 0;

  for (const file of files) {
    const stat = fs.statSync(file);
    if (stat.size === 0 || stat.size > MAX_FILE_BYTES) {
      continue;
    }
    const extension = path.extname(file).toLowerCase();
    const buffer = fs.readFileSync(file);
    const detected = detectArtifactFormat(buffer);
    const isArtifact = detected !== null || ARTIFACT_EXTENSIONS.has(extension);
    if (isArtifact) {
      artifactCount++;
    }
    let hits: Array<{ payload: WatermarkPayload; kind: string; line: number | null }>;
    if (isArtifact) {
      hits = scanBinary(buffer, [keyBytes]).hits.map((hit) => ({
        payload: hit.payload,
        kind: hit.format,
        line: null,
      }));
    } else {
      const text = buffer.toString("utf8");
      hits = scanText(text, [keyBytes]).hits.map((hit) => ({
        payload: hit.payload,
        kind: "source",
        line: lineOf(text, hit.position),
      }));
    }

    for (const hit of hits) {
      findings.push({
        file: path.relative(process.cwd(), file),
        kind: hit.kind,
        line: hit.line,
        snippet: hit.payload.snippetId,
        project: hit.payload.projectId,
        sequence: hit.payload.snippetSeq,
        issuedAt: formatStamp(hit.payload.issuedAtMinutes),
      });
    }
  }

  if (options.json) {
    process.stdout.write(
      JSON.stringify(
        {
          key: maskKey(options.key),
          files: files.length,
          artifacts: artifactCount,
          findings,
        },
        null,
        2
      ) + "\n"
    );
  } else {
    process.stdout.write(`VMark scan\n`);
    process.stdout.write(`  target : ${options.target}\n`);
    process.stdout.write(`  key    : ${maskKey(options.key)}\n`);
    process.stdout.write(`  files  : ${files.length}\n`);
    process.stdout.write(`  binary : ${artifactCount}\n`);
    process.stdout.write(`  found  : ${findings.length}\n`);
    if (options.sarifPath) {
      process.stdout.write(`  sarif  : ${options.sarifPath}\n`);
    }
    if (findings.length > 0) {
      process.stdout.write("\n");
      for (const finding of findings) {
        process.stdout.write(
          `  ${finding.file}  ->  snippet #${finding.snippet} (project #${finding.project}, issue ${finding.sequence}, ${finding.kind})\n`
        );
        process.stdout.write(`  ${" ".repeat(finding.file.length)}      issued ${finding.issuedAt}\n`);
      }
    } else {
      process.stdout.write("\nNo carrier was found for this key.\n");
    }
  }

  if (options.sarifPath) {
    try {
      fs.writeFileSync(options.sarifPath, JSON.stringify(buildSarif(findings), null, 2) + "\n");
    } catch (caught) {
      process.stderr.write(
        `${caught instanceof Error ? caught.message : "Could not write the SARIF report"}\n`
      );
      process.exit(1);
    }
  }

  if (options.requireHit && findings.length === 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Unexpected error"}\n`);
  process.exit(1);
});
