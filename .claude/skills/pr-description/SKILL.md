---
name: pr-description
description: Generate an English pull request title and description for the current branch from the repository's PR template (.github/PULL_REQUEST_TEMPLATE.md). Use when asked to write, draft, or update a PR description or PR title.
argument-hint: "[base-branch] [--run-checks]"
allowed-tools: Bash(git *), Bash(yarn lint), Bash(yarn ts:check), Bash(yarn test *), Bash(yarn build), Bash(yarn package:check), Bash(yarn commitlint:pr), Bash(printf *), Read
---

Read `${CLAUDE_PROJECT_DIR}/.agents/skills/pr-description/SKILL.md` and follow
its workflow. Use any options from the request and these invocation arguments:
`$ARGUMENTS`.
