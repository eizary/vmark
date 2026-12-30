#!/usr/bin/env node
/**
 * Generates one carrier per supported language and smoke checks it with the
 * toolchain that happens to be installed. Every carrier is always verified
 * with the scanner; compilation is skipped when its compiler is unavailable.
 *
 * Usage: node scripts/carrier-smoke.mjs [--strict]
 *   --strict  treat a missing compiler as a failure (used by CI when the
 *             toolchains are installed up front)
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);
const core = require(path.join(root, "packages", "core", "dist", "index.js"));
const { LANGUAGES, generateKey, generateSnippet, scanText } = core;

const strict = process.argv.includes("--strict");
const workRoot = path.join(os.tmpdir(), `vmark-carrier-smoke-${process.pid}`);

function which(command) {
  const locator = process.platform === "win32" ? "where" : "which";
  const result = spawnSync(locator, [command], { stdio: "ignore" });
  return result.status === 0;
}

function firstAvailable(commands) {
  return commands.find((command) => which(command)) ?? null;
}

/** Raised when a command exists on PATH but cannot actually execute. */
class ToolUnavailableError extends Error {}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    stdio: "pipe",
    encoding: "utf8",
    timeout: 240000,
  });
  if (result.error) {
    throw new Error(`${command} failed: ${result.error.message}`);
  }
  if (result.status === 9009 || result.status === 127) {
    throw new ToolUnavailableError(`${command} is not runnable in this environment`);
  }
  if (result.status !== 0) {
    const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim();
    throw new Error(`${command} ${args.join(" ")} exited ${result.status}\n${output.slice(0, 1600)}`);
  }
}

function buildDotnetProject(file, dir, language, defaultFile) {
  const projectDir = path.join(dir, "project");
  run("dotnet", ["new", "classlib", "-lang", language, "-o", projectDir, "--force"], { cwd: dir });
  fs.copyFileSync(file, path.join(projectDir, defaultFile));
  run("dotnet", ["build", projectDir, "--nologo", "-v", "q"], { cwd: dir });
}

function dartAnalyze(_file, dir) {
  fs.writeFileSync(
    path.join(dir, "pubspec.yaml"),
    ['name: carrier_smoke', 'environment:', '  sdk: ">=3.0.0 <4.0.0"', ""].join("\n")
  );
  run("dart", ["analyze", "--no-fatal-warnings", "--no-fatal-infos", dir], { cwd: dir });
}

const CHECKS = {
  csharp: {
    tools: ["dotnet"],
    run: (file, dir) => buildDotnetProject(file, dir, "C#", "Class1.cs"),
  },
  java: {
    tools: ["javac"],
    run: (file, dir) => run("javac", ["-d", path.join(dir, "out"), file], { cwd: dir }),
  },
  python: {
    tools: ["python3", "python"],
    run: (file, dir) => run(firstAvailable(["python3", "python"]), ["-m", "py_compile", file], { cwd: dir }),
  },
  typescript: {
    tools: [],
    run: (file, dir) =>
      run(process.execPath, [
        path.join(root, "node_modules", "typescript", "bin", "tsc"),
        "--noEmit",
        "--skipLibCheck",
        "--target",
        "ES2020",
        "--module",
        "commonjs",
        file,
      ], { cwd: dir }),
  },
  go: {
    tools: ["gofmt", "go"],
    run: (file, dir) => {
      run("gofmt", ["-e", "-l", file], { cwd: dir });
      run("go", ["build", "-o", path.join(dir, "carrier.a"), file], { cwd: dir });
    },
  },
  rust: {
    tools: ["rustc"],
    run: (file, dir) =>
      run("rustc", ["--edition", "2021", "--crate-type", "lib", file, "-o", path.join(dir, "libcarrier.rlib")], {
        cwd: dir,
      }),
  },
  php: {
    tools: ["php"],
    run: (file, dir) => run("php", ["-l", file], { cwd: dir }),
  },
  ruby: {
    tools: ["ruby"],
    run: (file, dir) => run("ruby", ["-c", file], { cwd: dir }),
  },
  kotlin: {
    tools: ["kotlinc"],
    run: (file, dir) => run("kotlinc", [file, "-d", path.join(dir, "out")], { cwd: dir }),
  },
  swift: {
    tools: ["swiftc"],
    run: (file, dir) => run("swiftc", ["-typecheck", file], { cwd: dir }),
  },
  c: {
    tools: ["cc", "gcc", "clang"],
    run: (file, dir) => run(firstAvailable(["cc", "gcc", "clang"]), ["-fsyntax-only", file], { cwd: dir }),
  },
  dart: {
    tools: ["dart"],
    run: dartAnalyze,
  },
  scala: {
    tools: ["scalac"],
    run: (file, dir) => run("scalac", ["-d", path.join(dir, "out"), file], { cwd: dir }),
  },
  groovy: {
    tools: ["groovyc"],
    run: (file, dir) => run("groovyc", ["-d", path.join(dir, "out"), file], { cwd: dir }),
  },
  fsharp: {
    tools: ["dotnet"],
    run: (file, dir) => buildDotnetProject(file, dir, "F#", "Library.fs"),
  },
  vbnet: {
    tools: ["dotnet"],
    run: (file, dir) => buildDotnetProject(file, dir, "VB", "Class1.vb"),
  },
  lua: {
    tools: ["luac", "luac5.4", "luac5.3"],
    run: (file, dir) => run(firstAvailable(["luac", "luac5.4", "luac5.3"]), ["-p", file], { cwd: dir }),
  },
  perl: {
    tools: ["perl"],
    run: (file, dir) => run("perl", ["-c", file], { cwd: dir }),
  },
  elixir: {
    tools: ["elixirc"],
    run: (file, dir) => run("elixirc", [file, "-o", path.join(dir, "out")], { cwd: dir }),
  },
  r: {
    tools: ["Rscript"],
    run: (file, dir) => run("Rscript", [file], { cwd: dir }),
  },
  objectivec: {
    tools: ["clang"],
    run: (file, dir) => run("clang", ["-fsyntax-only", "-x", "objective-c", file], { cwd: dir }),
  },
};

fs.rmSync(workRoot, { recursive: true, force: true });
fs.mkdirSync(workRoot, { recursive: true });

const key = generateKey();
let generated = 0;
let scanned = 0;
let compiled = 0;
let skipped = 0;
const failures = [];

for (const language of LANGUAGES) {
  const dir = path.join(workRoot, language);
  fs.mkdirSync(dir, { recursive: true });
  const snippet = generateSnippet({
    language,
    key: key.text,
    projectId: 7,
    snippetId: 101,
    snippetSeq: 1,
    variant: 0,
  });
  const file = path.join(dir, snippet.fileName);
  fs.writeFileSync(file, snippet.code);
  generated += 1;

  const scan = scanText(snippet.code, [key.text]);
  if (scan.hits.length === 0) {
    failures.push(`${language}: scanner could not find the generated carrier`);
    continue;
  }
  scanned += 1;

  const check = CHECKS[language];
  const availableTools = check.tools.filter((tool) => which(tool));
  const toolMissing =
    check.tools.length === 0
      ? !fs.existsSync(path.join(root, "node_modules", "typescript"))
      : availableTools.length === 0;
  if (toolMissing) {
    skipped += 1;
    const label = check.tools.length > 0 ? check.tools.join(" / ") : "typescript";
    console.log(`SKIP  ${language.padEnd(12)} missing ${label}`);
    continue;
  }

  fs.mkdirSync(path.join(dir, "out"), { recursive: true });
  try {
    check.run(file, dir);
    compiled += 1;
    console.log(`PASS  ${language.padEnd(12)} ${snippet.fileName}`);
  } catch (error) {
    if (error instanceof ToolUnavailableError) {
      skipped += 1;
      console.log(`SKIP  ${language.padEnd(12)} ${error.message}`);
      continue;
    }
    failures.push(`${language}: ${error instanceof Error ? error.message : String(error)}`);
    console.log(`FAIL  ${language.padEnd(12)} ${snippet.fileName}`);
  }
}

fs.rmSync(workRoot, { recursive: true, force: true });

console.log(
  `\ncarrier smoke: ${generated} generated, ${scanned} scanned, ${compiled} compiled, ${skipped} skipped, ${failures.length} failed`
);

if (failures.length > 0) {
  for (const failure of failures) {
    if (process.env.GITHUB_ACTIONS === "true") {
      const message = failure.replace(/\s*\r?\n\s*/g, " | ").replace(/%/g, "%25").slice(0, 900);
      console.log(`::error title=carrier smoke::${message}`);
    }
    console.error(`\n${failure}`);
  }
  process.exit(1);
}

if (strict && skipped > 0) {
  console.error(`\n${skipped} carriers were skipped because their toolchain is missing`);
  process.exit(1);
}
