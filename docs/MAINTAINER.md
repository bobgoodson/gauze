# Bob Bot: the agent maintainer (design)

Status, 23 Dec 2026: **built, switched off.** Nothing runs until Bob does the launch-day
checklist at the end of this page. The repository is private; nothing here makes it public,
posts anywhere or contacts anyone.

## In one paragraph

When Gauze goes public, an OpenCode agent (model pinned to `opencode/claude-opus-5-5`) answers
every new issue and pull request within minutes: it labels it, asks for missing details, spots
duplicates, reproduces bugs with the project's own tests in a throwaway GitHub Actions runner,
replies, and opens a fix pull request with tests when the fix is small. **Whether anything merges
without Bob is decided by a script, not the model**: `scripts/maintainer/risk.py` allows only
documentation, dashboard wording and newly added domains in the built-in lists, checked line by
line, and only once CI is green. Everything else, and anything touching the privacy contract,
security, sign-in, the DNS parser, dependencies, manifests or workflows, waits for Bob's
code-owner review in GitHub, and he gets a private notification about it.

## How it flows

```
issue / PR opened ──► maintainer-agent.yml
                        think  (AI, model key, read-only GitHub token, no contributor code run)
                          │  writes plan.json (+ fix.patch for issues) as an artifact
                          ▼
                        apply  (no AI, bot token) ── apply_plan.py: labels, 1 comment, fix PR
                                                     on maintainer/issue-N; never merges
PR opened/updated ───► maintainer-label.yml (no AI) ── risk.py ─► low-risk | needs-bob (+ why)
CI "ci" finishes ────► maintainer-merge.yml (no AI) ── same commit? risk.py low? all checks
                                                     green? embed check? ─► squash-merge
every 10 min (maintainer's own machine, no AI) ── a private notifier (not in this repo) ──
                                                     needs-bob PRs/issues and security reports ─► a note to Bob
```

## What counts as low risk (the only things that auto-merge)

Decided by `scripts/maintainer/risk.py` (tests: `scripts/maintainer/risk_tests.py`, 33 cases).
The model can't set the `low-risk` label; only the script does, and the merge job re-runs the
script on the exact commit that passed CI.

| Path | Low risk only if |
|---|---|
| `docs/**/*.md` (not `docs/MAINTAINER.md`) | no commands (`curl`, `sudo`, `| sh`, `<script>`...), links only to an allowlist (this repo, Blood, gauze.dev, opencode.ai, GitHub docs, IETF), not deleting a document |
| `web/ui/app.js`, `web/ui/index.html` | every changed line is identical except inside string literals / text nodes; the old string was prose (has a space); the new one has no markup, link, escape or `${` |
| `web/assets.blood` | only together with such a `web/ui` change, and the base branch's `embed.py --check` agrees with the pull request's `web/ui` files |
| `filter/tables.blood` | only inside `services()` / `bypass_names()`, only lines that are lists of quoted lowercase domains (or `//` comments), only additions, at most 25, none of a "never block" list (google.com, apple.com, icloud.com, amazonaws.com, gov.uk, ...) |

Plus, for the whole change: at most 10 files and 300 changed lines, no binary files, renames,
symlinks or file-mode changes. Anything else is **review** (Bob merges); the paths in the table
below are **sensitive** (labelled with why, a private notification, and CODEOWNERS makes GitHub itself demand
Bob's approval).

| Sensitive | Label |
|---|---|
| `core/`, `web/*.blood` (server), `dns/`, `peer/`, `vendor/`, `store/`, `app/`, `tests/privacy_probe.sh`, `SPEC.md`, `README.md` | privacy-boundary |
| `web/auth*`, `web/http*`, `dhcp/`, `packaging/install.sh`, `Dockerfile`, `packaging/`, `SECURITY.md`, `LICENSE` | security |
| `**/package.blood`, `workspace.blood`, `.blood/` | dependencies |
| `.github/`, `.opencode/`, `scripts/`, `AGENTS.md`, `docs/MAINTAINER.md` | workflows |

The bot may also never *propose* changes to its own rails (`.github/`, `.opencode/`,
`scripts/`, `AGENTS.md`, `SECURITY.md`, `docs/MAINTAINER.md`, the privacy probe):
`apply_plan.py` refuses such a fix, and the agent's permissions deny editing them.

## Deployment options

| | **A1. OpenCode's GitHub action as documented** | **A2. Split pipeline in GitHub Actions (built here)** | **B. Poller on the maintainer's home computer** |
|---|---|---|---|
| How | `anomalyco/opencode/github@latest` in a workflow (`/oc` comments; `issues`/`pull_request` events with a `prompt`). `opencode github install` sets it up. | `opencode run --model opencode/claude-opus-5-5 --agent maintainer` in a job with **no write token**; a separate no-AI job applies a validated plan with the App token. | launchd job: `gh` lists new items, `opencode run --model opencode/claude-opus-5-5` handles each, notifies the maintainer directly. |
| Where the AI reads strangers' text | A runner that also holds the write token (OIDC App token or `GITHUB_TOKEN`) | A runner with only the model key and a read-only token | **Bob's family machine**, next to his `gh` admin login, email and personal accounts |
| Prompt injection worst case | Agent comments, labels, pushes branches or opens PRs as it's told (tokens can't touch workflows, and branch protection still holds) | A bad plan, rejected or limited by `apply_plan.py`; the model key could leak (spend cap, rotate) | Shell on Bob's Mac: his whole digital life |
| Fork PRs | Read-only token, no secrets on `pull_request`; `pull_request_target` would be needed and is the classic pitfall | Diff read as text under `pull_request_target`; contributor code never checked out or run | Fine (local), but it's still running strangers' tests on a home computer |
| Notifications to the maintainer | Through GitHub only | Through GitHub, plus a tiny no-AI notifier on the maintainer's machine | Yes, directly |
| Uptime | GitHub's | GitHub's | The home computer must be on; sleeps, updates, home broadband |
| Status of the tool | Docs at opencode.ai/docs/github are the **V1** page; the V2 CLI (2.6.x) has no `opencode github` command; the action's source exists at the `latest` tag but not on `dev`. `share` defaults to **true** for public repos (would publish session transcripts unless set false). | Uses only the V2 CLI (`opencode run`, `--agent`, `--model`, `--auto`, `--archived`) and documented V2 agent files and permissions. | V2 CLI |
| Effort | Lowest | Built (this repo) | Medium, plus sandboxing that macOS doesn't make easy |

**Recommendation: A2**, with a no-AI notifier from B. It keeps strangers' text away from
Bob's machine and away from any write token, runs whether or not that computer is awake, uses
only documented V2 OpenCode features, and still sends Bob a "needs you" note. A1 is a fine
way to let *Bob* say `/oc fix this` on an issue later, as an extra, once the V2 action settles
(set `share: false`, and use the App token, not OpenCode's own app, so actions show as
`bob-bot-gauze[bot]`).

## Security model

- **Untrusted input.** Issue and PR text, titles, branch names and diffs are data. The agent's
  prompt says so and lists the usual tricks; more importantly, the design doesn't depend on it
  listening: the agent can't post, label, push or merge. `apply_plan.py` allows only labels from
  `.github/labels.json` marked `"model": true`, one comment (3,000 characters, @mentions of
  anyone but the author defused, `/oc` triggers defused, a signature the script adds, never the model:
  "— Bob Bot, an AI agent built with OpenCode. Bob hasn't reviewed this reply."), and a fix PR on
  `maintainer/issue-N` signed the same way ("…this pull request."). The script removes any
  signature or "Bob reviewed/approved" claim the model wrote itself. Only `--human-approved`, passed
  by a person's own approval step and never by a workflow, drops the "hasn't reviewed" sentence. It never closes, merges, deletes or edits anything.
- **Never execute what a stranger wrote.** Contributors' pull requests are never checked out or
  run by these workflows (only by the normal `ci` workflow under `pull_request`, with no
  secrets, after Bob approves running workflows for first-time contributors). For issues, the
  agent runs only `blood`, `git` (read), `embed.py`, `risk.py`, the privacy probe and the
  integration test. Every other tool is denied: no web fetch or search, no subagents, no skills,
  no access outside the checkout, no editing its rails or its input.
- **Residual risk, stated honestly.** Reproducing a bug means running code, and the agent edits
  that code. A clever injection in an issue could get the agent to write a test that runs
  arbitrary code in the throwaway runner. What's there to steal: the OpenCode key (so: a
  dedicated key with a monthly spend limit, rotated if in doubt) and a read-only GitHub token on
  a public repo. Nothing it does leaves the runner except through `apply_plan.py`'s rules.
- **`pull_request_target` / `workflow_run`.** Both run with the base branch's code and can see
  secrets. Every job that uses them checks out the base branch only, reads the PR as text, and
  for the embed check runs the *base* branch's `embed.py` over the PR's `web/ui` files.
  `maintainer-merge.yml` fetches the commit that passed CI, re-classifies that exact commit,
  checks every check run on it, and merges with `--match-head-commit`, so a push after CI can't
  slip through.
- **Tokens.** Workflows default to `permissions: {}`. The bot is a GitHub App installed on this
  repo only, with Contents, Issues and Pull requests write and nothing else: no Workflows
  permission (so it can't change `.github/workflows`), no Administration, Secrets or Actions.
  Its private key lives in a `maintainer` environment limited to `main`. Installation tokens last
  an hour. The model key is the only secret in the AI job.
- **Branch protection** (`scripts/protect-main.sh`): CI required, CODEOWNERS review required for
  everything but the low-risk paths, no force pushes. So even if every script here were wrong,
  GitHub itself won't merge a change to the core without Bob.
- **Spend cap (about $100 a month).** The model key has no spending limit of its own (the
  console's only limit is a personal one that would cap all of Bob's work, so it stays unset).
  The workflow enforces the budget instead: at most `MAINTAINER_DAILY_RUNS` (default 10) and
  `MAINTAINER_MONTHLY_RUNS` (default 60) agent runs, each cut off after 12 minutes, and every
  run writes its measured cost to the job summary. The monthly figure is set from the measured
  cost per run so that the worst case stays under $100; check the summaries after the first
  week and lower it if runs cost more than expected.
- **Key expiry.** Reminder: the OpenCode key expires around **23 Mar 2027**. Before then, make a
  new key and replace the `OPENCODE_API_KEY` secret (`gh secret set OPENCODE_API_KEY`), or the
  bot stops answering.
- **Rate limits.** At most `MAINTAINER_DAILY_RUNS` agent runs a day; one run per
  issue at a time; the agent re-runs on comments only when the author answers a `needs-repro`
  question; at most 3 bot comments per issue per day; accounts under 7 days old are left for a
  person; bots (including itself) never trigger it; 30-minute job timeout, 60 model steps.
  Merges are one at a time.
- **Kill switches.** Repository variable `MAINTAINER_ENABLED` (anything but `true` skips every
  job: `gh variable delete MAINTAINER_ENABLED -R bobgoodson/gauze`); `MAINTAINER_AUTOMERGE`
  separately for merging; in an emergency, suspend the App (Settings › Applications) or delete the
  `OPENCODE_API_KEY` secret.
- **Audit log.** Every agent run uploads its input, plan, patch, risk result and full OpenCode
  session log as an artifact (kept 90 days); every applied action is one JSON line in
  `audit.jsonl` and the run summary; every merge writes the files and risk to the run summary. Bot
  comments say they come from an AI agent.

## Bot identity: a GitHub App

**Recommended: a GitHub App called "Bob Bot (Gauze)"**, slug `bob-bot-gauze`, so it shows as
`bob-bot-gauze[bot]`. Bob named it.
Compared with a separate GitHub user account it needs no email, password, 2FA or seat; its
permissions are fine-grained and limited to one repository; its tokens expire within an hour;
its pull requests trigger CI (pull requests opened with `GITHUB_TOKEN` don't); and it can be
suspended in one click. A machine account would need a long-lived personal access token, which
is exactly the kind of secret that leaks.

### What Bob clicks to create it (about 5 minutes)

1. Open <https://github.com/settings/apps/new>.
2. **GitHub App name**: `Bob Bot (Gauze)` (GitHub derives the slug `bob-bot-gauze`; check the
   app page shows that slug, since the workflows read it to recognise the bot's own pull requests).
   **Homepage URL**: `https://github.com/bobgoodson/gauze`.
3. **Webhook**: untick **Active**.
4. **Repository permissions**: **Contents** → Read and write; **Issues** → Read and write;
   **Pull requests** → Read and write. Leave everything else at "No access" (Metadata becomes
   Read-only by itself). Don't give it Workflows, Administration, Secrets or Actions.
5. **Where can this GitHub App be installed?** → **Only on this account** → **Create GitHub App**.
6. On the app's page, copy the **App ID** (a number). Under **Private keys**, click
   **Generate a private key**: a `.pem` file downloads.
7. Left menu **Install App** → **Install** next to bobgoodson → **Only select repositories** →
   `gauze` → **Install**.
8. In the gauze repository: **Settings → Environments → New environment** → name `maintainer`
   → **Deployment branches and tags**: Selected branches → add `main` → **Add environment
   secret** `MAINTAINER_APP_PRIVATE_KEY` = the whole `.pem` file's contents. Then delete the
   `.pem` from Downloads.
9. **Settings → Secrets and variables → Actions**: **Variables** → `MAINTAINER_APP_ID` = the App
   ID. **Secrets** → `OPENCODE_API_KEY` = a new OpenCode key made just for this, with a monthly
   spending limit (suggest $100).
10. **Settings → Actions → General**: "Approval for running fork pull request workflows from
    contributors" → **Require approval for all external contributors**; "Workflow permissions"
    → **Read repository contents and packages permissions**; untick **Allow GitHub Actions to
    create and approve pull requests**.
11. **Settings → General → Pull Requests**: tick **Allow squash merging** and **Automatically
    delete head branches**.
12. **Settings → Advanced Security** (or "Code security") → **Private vulnerability
    reporting** → **Enable**.

## Files

| File | What |
|---|---|
| `.opencode/agents/maintainer.md` | Issue agent: prompt, model pin, locked permissions |
| `.opencode/agents/maintainer-review.md` | Pull request agent: reads the diff as text, can only write its plan |
| `.github/workflows/maintainer-agent.yml` | think (AI) and apply (rules) jobs |
| `.github/workflows/maintainer-label.yml` | Labels every PR's risk (no AI) |
| `.github/workflows/maintainer-merge.yml` | Merges low-risk PRs after CI (no AI) |
| `scripts/maintainer/risk.py` + `risk_tests.py` | The risk classifier and its tests |
| `scripts/maintainer/apply_plan.py` + `apply_plan_tests.py` | Plan validation and the only write path |
| `.github/labels.json`, `scripts/labels.sh` | Labels (`"model": true` = the agent may set it) |
| `.github/CODEOWNERS`, `scripts/protect-main.sh` | Bob's review on everything but the low-risk paths |
| `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md` | Forms the agent checks against |

Check the pieces locally at any time (no network writes):

```sh
python3 scripts/maintainer/risk_tests.py
python3 scripts/maintainer/apply_plan_tests.py
python3 scripts/maintainer/risk.py --git HEAD~1 HEAD
sh scripts/labels.sh                     # prints the gh commands
sh scripts/protect-main.sh               # prints the request
```

## Launch-day switch-on checklist

In order. Steps 1–3 can happen any time after the repo is public; the bot stays off until step 6.

1. Repo is public (Bob's decision, separately). The `ci` workflow runs on `pull_request`.
2. Bob creates the App and settings above (clicks 1–12).
3. Labels and protection (Bob's terminal, or an agent with his go):
   `sh scripts/labels.sh --apply` then `sh scripts/protect-main.sh` (check the required check
   names it found match the `ci` jobs) and `sh scripts/protect-main.sh --apply`.
4. Code of Conduct: put a contact address in `CODE_OF_CONDUCT.md`.
5. Dry run on a test issue: Actions → maintainer-agent → Run workflow with an issue number,
   *with* `MAINTAINER_ENABLED=true` set just for this test; read the artifact's `plan.json`
   and `audit.jsonl`; check the comment it posted.
6. **Switch on triage**: `gh variable set MAINTAINER_ENABLED -b true -R bobgoodson/gauze`.
   Watch the first day's issues.
7. Optional: the maintainer's private notifier for `needs-bob` items (not part of this repo).
8. After about a week of good triage, **auto-merge the bot's own low-risk fixes**:
   `gh variable set MAINTAINER_AUTOMERGE -b true -R bobgoodson/gauze`.
9. Later, if that goes well, **contributors' low-risk PRs too**:
   `gh variable set MAINTAINER_AUTOMERGE_AUTHORS -b all -R bobgoodson/gauze`.

Turning it off: `gh variable delete MAINTAINER_ENABLED -R bobgoodson/gauze` (everything stops
at the next event).
