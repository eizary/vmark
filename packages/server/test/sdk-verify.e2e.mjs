#!/usr/bin/env node
/**
 * Issues a licence through the API and verifies it with every official SDK.
 * Shared vectors prove the protocol implementations agree; this check proves
 * the server, the shipped public keys and the SDKs work together.
 *
 * Runs against VMARK_E2E_BASE when set, otherwise starts a throwaway server.
 * Missing toolchains are skipped unless --strict is passed, which CI does.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, "..");
const repoRoot = path.resolve(serverRoot, "..", "..");
const require = createRequire(import.meta.url);
const core = require(path.join(repoRoot, "packages", "core", "dist", "index.js"));

const strict = process.argv.includes("--strict");
const port = 4131;
const workDir = path.join(os.tmpdir(), `vmark-sdk-e2e-${process.pid}`);

let base = process.env.VMARK_E2E_BASE ?? null;
let child = null;
let dbPath = null;
let passed = 0;
let skipped = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base}/api/v1/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // not up yet
    }
    await sleep(300);
  }
  throw new Error("Server did not become healthy");
}

async function startServer() {
  if (base) {
    return;
  }
  base = `http://127.0.0.1:${port}`;
  dbPath = path.join(os.tmpdir(), `vmark-sdk-e2e-${process.pid}-${Date.now()}.db`);
  child = spawn(process.execPath, [path.join(serverRoot, "dist", "main.js")], {
    cwd: serverRoot,
    env: {
      ...process.env,
      VW_PORT: String(port),
      VW_DB_PATH: dbPath,
      VW_JWT_SECRET: "sdk-e2e-jwt",
      VW_KEY_ENCRYPTION_SECRET: "sdk-e2e-key",
    },
    stdio: ["ignore", "ignore", "ignore"],
  });
  await waitForHealth();
}

async function stopServer() {
  if (child) {
    child.kill();
    await new Promise((resolve) => child.once("exit", resolve));
  }
  if (dbPath) {
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    }
  }
}

function ok(name, condition, detail) {
  if (!condition) {
    throw new Error(`${name}${detail ? ` :: ${detail}` : ""}`);
  }
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

async function call(method, pathname, options = {}) {
  const headers = { "Content-Type": "application/json" };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const response = await fetch(`${base}/api/v1${pathname}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    throw new Error(`${method} ${pathname} returned ${response.status}: ${JSON.stringify(data)}`);
  }
  return data;
}

const AVAILABILITY_ARGS = {
  python3: ["--version"],
  python: ["--version"],
  go: ["version"],
  dotnet: ["--version"],
  javac: ["-version"],
  java: ["-version"],
};

function available(command) {
  const args = AVAILABILITY_ARGS[command] ?? ["--version"];
  return spawnSync(command, args, { stdio: "ignore", timeout: 15000 }).status === 0;
}

function firstAvailable(commands) {
  return commands.find((command) => available(command)) ?? null;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    encoding: "utf8",
    timeout: 240000,
    env: options.env ?? process.env,
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  return { status: result.status, output };
}

/** Records a verifier that could not run, honouring --strict. */
function unavailable(language, reason) {
  if (strict) {
    throw new Error(`${language}: ${reason}`);
  }
  skipped += 1;
  console.log(`skip ${language} - ${reason}`);
}

function verifyWithNode(licenseText, publicKeyPem) {
  const result = core.verifyLicense(licenseText, publicKeyPem);
  if (!result.valid) {
    throw new Error(`node: ${result.reason}`);
  }
  passed += 1;
  console.log(`ok ${passed} - node verified the issued licence`);
}

function verifyWithPython(licenseFile, keyFile) {
  const python = firstAvailable(["python3", "python"]);
  if (!python) {
    return unavailable("python", "python is not installed");
  }
  const script = path.join(workDir, "check.py");
  fs.writeFileSync(
    script,
    [
      "import sys",
      "from vmark_license import verify_license",
      "text = open(sys.argv[1], encoding='utf-8').read()",
      "pem = open(sys.argv[2], encoding='utf-8').read()",
      "result = verify_license(text, pem)",
      "print('ok' if result.valid else 'invalid ' + str(result.reason))",
      "sys.exit(0 if result.valid else 1)",
      "",
    ].join("\n")
  );
  const env = { ...process.env };
  const sdkPath = path.join(repoRoot, "sdk", "python", "src");
  env.PYTHONPATH = env.PYTHONPATH ? `${sdkPath}${path.delimiter}${env.PYTHONPATH}` : sdkPath;
  const result = run(python, [script, licenseFile, keyFile], { env });
  if (result.status !== 0) {
    throw new Error(`python: ${result.output}`);
  }
  passed += 1;
  console.log(`ok ${passed} - python verified the issued licence`);
}

function verifyWithGo(licenseFile, keyFile) {
  const go = firstAvailable(["go"]);
  if (!go) {
    return unavailable("go", "go is not installed");
  }
  const dir = path.join(workDir, "go-check");
  fs.mkdirSync(dir, { recursive: true });
  const modulePath = "github.com/eizary/vmark/sdk/go";
  const sdkDir = path.join(repoRoot, "sdk", "go").replace(/\\/g, "/");
  fs.writeFileSync(
    path.join(dir, "go.mod"),
    [`module vmarkcheck`, ``, `go 1.21`, ``, `require ${modulePath} v0.1.0`, ``, `replace ${modulePath} => ${sdkDir}`, ``].join("\n")
  );
  fs.writeFileSync(
    path.join(dir, "main.go"),
    [
      "package main",
      "",
      "import (",
      '\t"fmt"',
      '\t"os"',
      "",
      '\tlicense "github.com/eizary/vmark/sdk/go"',
      ")",
      "",
      "func main() {",
      "\ttext, err := os.ReadFile(os.Args[1])",
      "\tif err != nil {",
      "\t\tpanic(err)",
      "\t}",
      "\tpem, err := os.ReadFile(os.Args[2])",
      "\tif err != nil {",
      "\t\tpanic(err)",
      "\t}",
      "\tresult := license.VerifyWithKey(string(text), string(pem), nil)",
      "\tif !result.Valid {",
      '\t\tfmt.Println("invalid", result.Reason)',
      "\t\tos.Exit(1)",
      "\t}",
      '\tfmt.Println("ok")',
      "}",
      "",
    ].join("\n")
  );
  const result = run(go, ["run", ".", licenseFile, keyFile], { cwd: dir });
  if (result.status !== 0) {
    throw new Error(`go: ${result.output}`);
  }
  passed += 1;
  console.log(`ok ${passed} - go verified the issued licence`);
}

function verifyWithDotnet(licenseFile, keyFile) {
  const dotnet = firstAvailable(["dotnet"]);
  if (!dotnet) {
    return unavailable("dotnet", "dotnet is not installed");
  }
  const dir = path.join(workDir, "dotnet-check");
  fs.mkdirSync(dir, { recursive: true });
  const project = path.join(repoRoot, "sdk", "dotnet", "VMark.License", "VMark.License.csproj").replace(/\\/g, "/");
  fs.writeFileSync(
    path.join(dir, "check.csproj"),
    [
      '<Project Sdk="Microsoft.NET.Sdk">',
      "  <PropertyGroup>",
      "    <OutputType>Exe</OutputType>",
      "    <TargetFramework>net8.0</TargetFramework>",
      "    <Nullable>enable</Nullable>",
      "    <ImplicitUsings>enable</ImplicitUsings>",
      "  </PropertyGroup>",
      "  <ItemGroup>",
      `    <ProjectReference Include="${project}" />`,
      "  </ItemGroup>",
      "</Project>",
      "",
    ].join("\n")
  );
  fs.writeFileSync(
    path.join(dir, "Program.cs"),
    [
      "using VMark.License;",
      "",
      "var text = File.ReadAllText(args[0]);",
      "var pem = File.ReadAllText(args[1]);",
      "var result = VmarkLicense.Verify(text, pem);",
      "if (!result.IsValid)",
      "{",
      '    Console.WriteLine($"invalid {result.Reason}");',
      "    return 1;",
      "}",
      'Console.WriteLine("ok");',
      "return 0;",
      "",
    ].join("\n")
  );
  const result = run(dotnet, ["run", "--project", path.join(dir, "check.csproj"), "-c", "Release", "--", licenseFile, keyFile], { cwd: dir });
  if (result.status !== 0) {
    throw new Error(`dotnet: ${result.output}`);
  }
  passed += 1;
  console.log(`ok ${passed} - dotnet verified the issued licence`);
}

function javaSources(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith(".java")) {
        files.push(full);
      }
    }
  };
  walk(root);
  return files;
}

function verifyWithJava(licenseFile, keyFile) {
  const javac = firstAvailable(["javac"]);
  const java = firstAvailable(["java"]);
  if (!javac || !java) {
    return unavailable("java", "javac is not installed");
  }
  const dir = path.join(workDir, "java-check");
  const classes = path.join(dir, "classes");
  fs.mkdirSync(classes, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "Main.java"),
    [
      "import dev.vmark.license.VerificationResult;",
      "import dev.vmark.license.VmarkLicense;",
      "import java.nio.file.Files;",
      "import java.nio.file.Path;",
      "",
      "public final class Main {",
      "    public static void main(String[] args) throws Exception {",
      "        String text = Files.readString(Path.of(args[0]));",
      "        String pem = Files.readString(Path.of(args[1]));",
      "        VerificationResult result = VmarkLicense.verify(text, pem);",
      "        if (!result.isValid()) {",
      '            System.out.println("invalid " + result.getReason());',
      "            System.exit(1);",
      "        }",
      '        System.out.println("ok");',
      "    }",
      "}",
      "",
    ].join("\n")
  );
  const sources = javaSources(path.join(repoRoot, "sdk", "java", "src", "main", "java"));
  const compile = run(javac, ["-d", classes, ...sources, path.join(dir, "Main.java")], { cwd: dir });
  if (compile.status !== 0) {
    throw new Error(`java compile: ${compile.output}`);
  }
  const result = run(java, ["-cp", classes, "Main", licenseFile, keyFile], { cwd: dir });
  if (result.status !== 0) {
    throw new Error(`java: ${result.output}`);
  }
  passed += 1;
  console.log(`ok ${passed} - java verified the issued licence`);
}

async function main() {
  fs.mkdirSync(workDir, { recursive: true });
  await startServer();

  const stamp = Date.now();
  const owner = await call("POST", "/auth/register", {
    body: { email: `sdk-owner-${stamp}@example.com`, password: "sdk-e2e-password", tenantName: "SDK e2e" },
  });
  ok("owner registered", typeof owner.accessToken === "string");

  const project = await call("POST", "/projects", {
    token: owner.accessToken,
    body: { name: `SDK e2e ${stamp}`, language: "csharp" },
  });
  ok("project created", typeof project.id === "string");

  const issued = await call("POST", "/licenses", {
    token: owner.accessToken,
    body: { projectId: project.id, seats: 2, days: 30, appVersion: "1.0.0" },
  });
  ok("licence issued", typeof issued.license === "string" && typeof issued.record.kid === "string");

  const keys = await call("GET", "/licenses/public-keys", { token: owner.accessToken });
  const match = (keys.keys ?? []).find((entry) => entry.kid === issued.record.kid) ?? (keys.keys ?? [])[0];
  ok("public key published", typeof match?.publicKey === "string" && match.publicKey.includes("BEGIN PUBLIC KEY"));

  const licenseFile = path.join(workDir, "license.txt");
  const keyFile = path.join(workDir, "public.pem");
  fs.writeFileSync(licenseFile, issued.license.trim() + "\n");
  fs.writeFileSync(keyFile, match.publicKey);

  verifyWithNode(issued.license, match.publicKey);
  verifyWithPython(licenseFile, keyFile);
  verifyWithGo(licenseFile, keyFile);
  verifyWithDotnet(licenseFile, keyFile);
  verifyWithJava(licenseFile, keyFile);

  if (strict && skipped > 0) {
    throw new Error(`${skipped} verifier(s) were skipped in strict mode`);
  }
  console.log(`\nsdk e2e: ${passed} passed, ${skipped} skipped`);
}

try {
  await main();
} finally {
  await stopServer();
  fs.rmSync(workDir, { recursive: true, force: true });
}
