---
name: deps-upgrade
description: Upgrade t3core's dependencies safely, one coupled group per change — the shipped eventemitter3, TypeScript with typescript-eslint, Vitest with its coverage provider, tsup with esbuild, Fallow with its CI action, Git and release tooling, GitHub Actions and the gitleaks pin. Use when asked to bump, upgrade or update a dependency, fix a vulnerability or Dependabot alert, review or finish a Dependabot pull request, or act on a deps-audit report.
argument-hint: "<group: runtime|typescript|vitest|build|fallow|git|release|dev-tools|ci> [target version]"
---

Read `${CLAUDE_PROJECT_DIR}/.agents/skills/deps-upgrade/SKILL.md` and follow
its workflow. Use the request and these invocation arguments: `$ARGUMENTS`.
