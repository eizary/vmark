# Security policy

## Supported versions

Only the latest `main` branch and the most recent release tag receive security
fixes. If you deploy an older build, upgrade before reporting an issue that may
already be fixed.

## Reporting a vulnerability

Please report suspected vulnerabilities privately through GitHub:

https://github.com/eizary/vmark/security/advisories/new

Do not open a public issue, pull request or discussion for a security problem.

Useful reports include:

- the affected component (API, console, CLI, carrier template or SDK),
- the version or commit you tested,
- reproduction steps or a proof of concept,
- the impact you believe it has.

We will acknowledge the report, triage it and keep you informed through the
advisory thread while a fix is prepared.

## Scope

Reports that are especially valuable:

- licence forgery or signature bypass,
- watermark removal or false attribution,
- authentication, session or role escalation,
- secret leakage from the database, logs or API responses,
- path traversal or injection in upload and scan endpoints.

Out of scope:

- findings that require an already compromised host,
- missing hardening headers without a demonstrated impact,
- rate limit thresholds that only affect load testing,
- reports produced solely by automated scanners without a reproduction.
