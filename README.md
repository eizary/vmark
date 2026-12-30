# VMark

[![CI](https://github.com/eizary/vmark/actions/workflows/ci.yml/badge.svg)](https://github.com/eizary/vmark/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

VMark helps software vendors prove that code in the wild came from them. It
stamps source files with invisible, per-customer watermarks, scans arbitrary
files for those marks, and issues Ed25519 signed licences that customer
applications verify offline. One Node.js process serves the API, the console and
the marketing site.

## What it does

- Source watermarks across 21 languages, each with a native naming style, file
  extension and build-safe template.
- Verification of pasted text, uploaded files or compiled artifacts, with a
  history of every scan and the leaks it matched.
- Workspace control: members, invitations, roles and per-tenant quotas.
- Licences signed offline-verifiable with `VM-LIC-1`, optional machine
  fingerprint binding, seat activation and heartbeats.
- Signed revocation status lists (`VM-LSL-1`) so deployed verifiers reject
  revoked licences without a network call.
- Versioned releases with a minimum supported version, automatic revocation of
  stale licences and a forced update gate on activation and heartbeat.
- Audit log with retention control, password reset links and account session
  revocation.
- Offline verifier SDKs share one protocol vector suite, starting with Java 17
  and .NET 8 libraries.
- A bundled GitHub Action scans builds with the workspace key and uploads SARIF
  findings to code scanning.

## Layout

| Path | Purpose |
| --- | --- |
| `packages/core` | Watermark templates, licence and status list signing, version helpers. |
| `packages/server` | NestJS API, SQLite storage, auth, quotas, audit, licences, activations, releases. |
| `packages/cli` | Operator CLI for watermarking, scanning and offline licence checks. |
| `packages/web` | React console served by the server build. |
| `site/index.html` | Single file marketing site served under `/site`. |
| `docs/deployment.md` | Deployment, reverse proxy, backups and security checklist. |
| `docs/user-guide.md` | Console walkthrough in Chinese: projects, carriers, licences, releases, members and audit. |
| `docs/developer-guide.md` | Developer integration in Chinese: using the verification key in CI and the licence public key in application code. |
| `scripts` | Database backup, protocol vector generation and carrier smoke tests. |
| `sdk/java` | Java 17 verifier published as `io.github.eizary:vmark-license-sdk`. |
| `sdk/dotnet` | .NET 8 licence verifier packaged as `VMark.License`. |
| `sdk/python` | Python 3.9+ `vmark-license` package using `cryptography`. |
| `sdk/go` | Go 1.21+ module `github.com/eizary/vmark/sdk/go` using the standard library. |
| `test-vectors` | Shared protocol vectors consumed by every SDK. |

## Requirements

- Node.js 24 recommended, Node.js 22.5 or newer works (needs `node:sqlite`).
- A writable directory for the SQLite database.

## Quick start

```bash
npm ci
npm run build
npm run build -w @vmark/web
VW_DB_PATH=./data/vmark.db node packages/server/dist/main.js
```

Open `http://localhost:4000` for the console and `http://localhost:4000/site`
for the marketing site. Register the first workspace; the account becomes its
owner. The console walkthrough lives in
[docs/user-guide.md](docs/user-guide.md).

For development, run the API and the Vite dev server separately:

```bash
npm run dev:server
npm run dev:web
```

## Configuration

Environment variables are read from the process, not from a `.env` file. Copy
`.env.example` and pass it with `node --env-file=.env`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | unset | `production` enables secret checks, HSTS and strict start-up. |
| `VW_PORT` | `4000` | HTTP port. |
| `VW_JWT_SECRET` | dev fallback | Access token secret, 32+ characters. |
| `VW_KEY_ENCRYPTION_SECRET` | dev fallback | Seals stored keys at rest, 32+ characters. |
| `VW_DB_PATH` | `./data/vmark.db` | SQLite database file. |
| `VW_ACTIVATION_TTL` | `900` | Seat lease seconds without a heartbeat. |
| `VW_STATUS_LIST_TTL` | `604800` | Lifetime of a signed revocation list. |
| `VW_PASSWORD_RESET_TTL` | `3600` | Lifetime of a generated reset link. |
| `VW_AUDIT_RETENTION_DAYS` | `180` | Days of audit history kept. `0` keeps everything. |
| `VW_TRUST_PROXY` | `false` | Trust `X-Forwarded-For` behind a reverse proxy. |
| `VW_CORS_ORIGINS` | empty | Allowed browser origins. Empty means same origin only. |
| `VW_BACKUP_DIR` | `./data/backups` | Output directory for `npm run backup`. |
| `VW_BACKUP_KEEP_DAYS` | `14` | Backups older than this are removed. |

Production refuses to start when either secret is missing or shorter than 32
characters. See [docs/deployment.md](docs/deployment.md) for Docker, reverse
proxy and backup instructions.

## Tests

```bash
npm run build             # core, server and CLI
npm run build -w @vmark/web
npm test                  # core and server unit tests
npm run test:e2e          # release, activation and account end to end suites
npm run test:carriers     # generate and compile carriers for all 21 languages
npm run test:vectors      # check the shared protocol vectors are up to date
npm run check:sdks        # SDK package versions and release metadata agree
mvn -f sdk/java/pom.xml test   # Java SDK against the same vectors
dotnet test sdk/dotnet/VMark.License.Tests/VMark.License.Tests.csproj   # .NET SDK
python -m unittest discover -s sdk/python/tests   # Python SDK (editable install or PYTHONPATH=sdk/python/src)
cd sdk/go && go test ./...   # Go SDK
```

`npm run test:e2e` starts its own server on a temporary database. Set
`VMARK_E2E_BASE` to run the same checks against an already running instance.

## Releasing SDKs

SDK packages share one version and publish from tags named
`sdk/<component>/v<version>`:

| Component | Tag example | Registry |
| --- | --- | --- |
| `java` | `sdk/java/v0.1.0` | Maven Central (`io.github.eizary:vmark-license-sdk`) |
| `dotnet` | `sdk/dotnet/v0.1.0` | NuGet (`VMark.License`) |
| `python` | `sdk/python/v0.1.0` | PyPI (`vmark-license`) |
| `go` | `sdk/go/v0.1.0` | Go module proxy (`github.com/eizary/vmark/sdk/go`) |

`.github/workflows/release-sdks.yml` verifies that the tag matches the package
metadata, runs the shared vectors and publishes. Required secrets are
`MAVEN_CENTRAL_USERNAME`, `MAVEN_CENTRAL_PASSWORD`, `MAVEN_GPG_PRIVATE_KEY`,
`MAVEN_GPG_PASSPHRASE` and `NUGET_API_KEY`; PyPI uses trusted publishing and Go
needs no secret. Maven artifacts land in the Central Portal staging area for
manual approval. `node scripts/check-sdk-versions.mjs` validates the metadata
outside CI.

## Licences

Licence text has three dot separated parts:

```text
VM-LIC-1.<base64url payload>.<base64url Ed25519 signature>
```

The payload carries the licence id, tenant, optional project, features, seats,
issue and expiry times, an optional machine fingerprint and an optional
application version. Verification needs only the public key, so customer
applications never call this server. Retired signing keys stay published at
`GET /api/v1/licenses/public-keys`, which lets verifiers accept licences issued
before a key rotation.

## Watermark carriers

Carrier templates exist for C#, Java, Python, TypeScript, Go, Rust, PHP, Ruby,
Kotlin, Swift, C, Dart, Scala, Groovy, F#, VB.NET, Lua, Perl, Elixir, R and
Objective-C. `npm run test:carriers` generates a sample for each language,
scans it back and compiles it when the local toolchain is available.
