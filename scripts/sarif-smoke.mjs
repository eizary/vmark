#!/usr/bin/env node
/**
 * Smoke test for the CLI scan report: issues a carrier with a fresh key,
 * scans it back and checks the SARIF and JSON output, then proves that
 * --require fails when another key finds nothing.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const core = require(path.join(root, "packages", "core", "dist", "index.js"));
const cli = path.join(root, "packages", "cli", "dist", "index.js");

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "vmark-sarif-"));

function fail(message) {
  console.error(`not ok - ${message}`);
  process.exit(1);
}

function scan(args) {
  return spawnSync(process.execPath, [cli, "scan", ...args], {
    cwd: workDir,
    encoding: "utf8",
  });
}

try {
  const key = core.generateKey();
  const snippet = core.generateSnippet({
    language: "typescript",
    key: key.text,
    projectId: 7,
    snippetId: 42,
    snippetSeq: 3,
  });
  fs.writeFileSync(path.join(workDir, snippet.fileName), `${snippet.code}\n`);
  fs.writeFileSync(path.join(workDir, "plain.ts"), "export const value = 1;\n");

  const sarifPath = path.join(workDir, "results.sarif");
  const reportPath = path.join(workDir, "report.json");
  const hit = scan([".", "--key", key.text, "--sarif", sarifPath, "--json", "--require"]);
  if (hit.status !== 0) {
    fail(`scan exited with ${hit.status}: ${hit.stderr.trim()}`);
  }
  fs.writeFileSync(reportPath, hit.stdout);

  const log = JSON.parse(fs.readFileSync(sarifPath, "utf8"));
  if (log.version !== "2.1.0" || !Array.isArray(log.runs) || log.runs.length !== 1) {
    fail("SARIF envelope is malformed");
  }
  const results = log.runs[0].results ?? [];
  if (results.length !== 1) {
    fail(`expected 1 SARIF result, got ${results.length}`);
  }
  const [result] = results;
  const location = result.locations?.[0]?.physicalLocation;
  if (result.ruleId !== "vmark/carrier" || result.level !== "note") {
    fail("SARIF result does not use the carrier rule");
  }
  if (!location?.artifactLocation?.uri.endsWith(snippet.fileName)) {
    fail(`SARIF result points at ${location?.artifactLocation?.uri}`);
  }
  const firstValue = snippet.code.indexOf(String(snippet.values[0]));
  const opener = Math.max(
    snippet.code.lastIndexOf("[", firstValue),
    snippet.code.lastIndexOf("(", firstValue),
    snippet.code.lastIndexOf("{", firstValue)
  );
  const valueLine = snippet.code.slice(0, opener).split("\n").length;
  if (location?.region?.startLine !== valueLine) {
    fail(`expected line ${valueLine}, got ${location?.region?.startLine}`);
  }

  const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
  if (report.findings?.length !== 1 || report.findings[0].project !== 7) {
    fail("JSON report does not match the issued carrier");
  }

  const miss = scan([".", "--key", core.generateKey().text, "--require"]);
  if (miss.status !== 1) {
    fail(`--require should exit 1 without a carrier, got ${miss.status}`);
  }

  console.log("ok - SARIF report, JSON report and --require behave as expected");
} finally {
  fs.rmSync(workDir, { recursive: true, force: true });
}
