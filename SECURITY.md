# Security policy

## Supported versions

| Version | Status |
| --- | --- |
| 4.x | Supported: fixes go into the latest 4.x release |
| 3.x | Not supported; upgrade with the [4.0 migration guide](docs/v4-migration.md) |
| 2.x | Not supported; upgrade with the [3.0 migration guide](docs/v3-migration.md) first |
| 1.x and 2.0.0 prereleases | Not supported; upgrade with the [2.0 migration guide](docs/v2-migration.md) first |

Upgrade to the latest 4.x release before reporting an issue.

## Reporting a vulnerability

Do not report vulnerabilities in public issues, pull requests or discussions.

Report privately through
[GitHub private vulnerability reporting](https://github.com/TenGosc007/t3core/security/advisories/new).
Include, where you can:

- the affected version or commit;
- the affected area (facade, sessions, AI providers, package output or tooling);
- steps or a minimal script that reproduces the issue;
- the impact you expect on applications that use t3core;
- a suggested fix, if you have one.

Do not include secrets, credentials or personal data in a report.

## Scope

t3core runs game rules and AI move selection in the consumer's process. It has
no network access, storage or authentication. Relevant reports include:

- configuration or provider metadata that bypasses validation and corrupts
  game state, for example through prototype pollution;
- input that makes a built-in engine consume unbounded CPU or memory;
- vulnerable runtime dependencies or package contents that affect consumers;
- release tooling issues that could publish a tampered package.

Out of scope: issues that require a compromised development machine, custom
AI providers' own code, and versions that are no longer supported.

## What to expect

The maintainer acknowledges a report, asks for details when needed, and
coordinates a fix and its disclosure. Fixed issues are described in the
release notes or a GitHub security advisory.
