/**
 * Keeps SDK versions and tag names aligned before a release.
 *
 * Usage:
 *   node scripts/check-sdk-versions.mjs                 # versions agree across packages
 *   node scripts/check-sdk-versions.mjs java 0.1.0      # tag matches package metadata
 */

import { readFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const packages = {
  java: {
    file: "sdk/java/pom.xml",
    pattern: /<version>([^<]+)<\/version>/,
  },
  dotnet: {
    file: "sdk/dotnet/VMark.License/VMark.License.csproj",
    pattern: /<Version>([^<]+)<\/Version>/,
  },
  python: {
    file: "sdk/python/pyproject.toml",
    pattern: /^version\s*=\s*"([^"]+)"/m,
  },
};

const readmePaths = {
  java: "sdk/java/README.md",
  dotnet: "sdk/dotnet/VMark.License/README.md",
  python: "sdk/python/README.md",
  go: "sdk/go/README.md",
};

const versionPattern = /^\d+\.\d+\.\d+$/;

async function exists(relativePath) {
  try {
    await access(path.join(ROOT, relativePath));
    return true;
  } catch {
    return false;
  }
}

async function readPackageVersion(name) {
  const entry = packages[name];
  const content = await readFile(path.join(ROOT, entry.file), "utf8");
  const match = content.match(entry.pattern);
  if (!match) {
    throw new Error(`Cannot read the version from ${entry.file}`);
  }
  return match[1].trim();
}

async function main() {
  const [component, rawVersion] = process.argv.slice(2);
  const versions = {};

  for (const name of Object.keys(packages)) {
    versions[name] = await readPackageVersion(name);
  }

  const distinct = new Set(Object.values(versions));
  if (distinct.size !== 1) {
    throw new Error(`SDK versions differ: ${JSON.stringify(versions)}`);
  }

  const version = [...distinct][0];
  if (!versionPattern.test(version)) {
    throw new Error(`Version ${version} must look like 1.2.3`);
  }

  if (!(await exists("LICENSE"))) {
    throw new Error("LICENSE is missing at the repository root");
  }

  for (const [name, relativePath] of Object.entries(readmePaths)) {
    if (!(await exists(relativePath))) {
      throw new Error(`Package README is missing for ${name}: ${relativePath}`);
    }
  }

  const goMod = await readFile(path.join(ROOT, "sdk/go/go.mod"), "utf8");
  if (!goMod.includes("module github.com/eizary/vmark/sdk/go")) {
    throw new Error("sdk/go/go.mod must use the published module path");
  }

  if (component) {
    if (!Object.hasOwn(readmePaths, component)) {
      throw new Error(`Unknown SDK component: ${component}`);
    }

    const requested = (rawVersion ?? "").replace(/^v/, "");
    if (!versionPattern.test(requested)) {
      throw new Error(`Release version ${requested || "<empty>"} must look like 1.2.3`);
    }

    if (component === "go") {
      if (requested !== version) {
        throw new Error(`Tag ${requested} does not match the SDK version ${version}`);
      }
    } else if (requested !== versions[component]) {
      throw new Error(
        `Tag ${requested} does not match ${packages[component].file} (${versions[component]})`
      );
    }

    console.log(`Release ${component} ${requested} matches the package metadata`);
    return;
  }

  console.log(`SDK versions agree on ${version}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
