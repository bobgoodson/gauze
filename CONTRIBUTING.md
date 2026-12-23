# Contributing to Gauze

Thank you for helping. Gauze is a parent-first home DNS filter, so two things matter more than
anything else: it must keep a family's browsing private, and it must keep the house online.

## Ways to help without code

- **A site broke?** Use the "A site broke" issue form. It's the most useful report there is.
- **Your router**: tell us how you pointed it at Gauze (or why you couldn't), so the setup guide
  covers it. Docs pull requests under `docs/` are very welcome.
- **Wording**: the dashboard is for parents, not network engineers. If something reads oddly,
  suggest better words (they live in `web/ui/app.js` and `web/ui/index.html`).

## Setting up

Gauze is written in [Blood](https://github.com/anomalyco/blood), a new pre-alpha language.
Use exactly **Blood 0.0.19**:

```sh
curl -fsSLO https://raw.githubusercontent.com/anomalyco/blood/v0.0.19/tools/install/install.sh
sh install.sh --version 0.0.19
export PATH="$HOME/.blood/bin:$PATH"      # or wherever the installer put it
blood --version                           # blood 0.0.19 ...
```

`blood guide <topic>` explains the language offline. Python 3 is needed for the dashboard embed
script; `dig` and `curl` for the integration test.

## Before you open a pull request

```sh
blood check                              # the whole workspace must compile
blood test <package>/                    # e.g. blood test dns/ (tests live in *_tests.blood)
blood lint <package>                     # no errors
sh tests/privacy_probe.sh                # if you touched any .blood file: every check must pass
sh tests/integration/run.sh --offline    # if you touched the DNS server, dashboard or app
python3 web/ui/embed.py                  # if you touched web/ui/: then commit web/assets.blood
```

Tests must never touch the real network: bind `127.0.0.1` high ports only, use `std.sim` /
`SimNet` and `std.sys.Clock.Fixed` for sockets and time. Never port 53, 67 or 68, never the LAN,
never anything outside a temporary folder.

## The privacy contract (please read)

Gauze's promise is that the code which sees every DNS question and the dashboard server can't
write to disk, start programs or read the environment, and that **the compiler checks it**.
SPEC.md ("The privacy promise") and README.md explain it precisely; `tests/privacy_probe.sh`
demonstrates it. The contract is four function signatures:

| Function | Its `needs` row (must not grow) |
|---|---|
| `gauze.core.serve` | `std.sys.Net, std.sys.Clock, std.sys.Random, std.tasks.Tasks, gauze.peer.PeerSys` |
| `gauze.core.handle` | `std.sys.Net, std.sys.Clock, std.sys.Random` |
| `gauze.web.serve` | `std.sys.Net, std.sys.Clock, std.sys.Random, std.tasks.Tasks, gauze.peer.PeerSys` |
| `gauze.web.serve_with` | `std.sys.Net, std.sys.Clock, std.sys.Random, gauze.peer.PeerSys` |

So:

- **Never widen those `needs` rows.** If your change seems to need the disk, a program or the
  environment on the query path, it belongs in the app (`app/`), which receives events through
  memory. Open an issue first and we'll find the right shape.
- **Never add `std.sys.Fs`, `Process`, `Env`, `TlsRoots`, `std.os.Libc` or `std.Unsafe` needs**
  to the core, dashboard, parser, filter, policy, config, TLS or peer packages. The probe's
  script check (j) fails if you do.
- **No new dependencies or manifest changes** (`package.blood`, `workspace.blood`) without an
  issue first. A package's `caps` and `ffi` lists are part of the promise.
- Untrusted input (DNS packets, HTTP requests, list files, settings JSON) must never crash
  Gauze: use `get_view`, bounds checks and `checked_*` arithmetic, and add a test with hostile
  input.

## Style

- `pub` / `priv` explicitly; `///` doc comments on public items, in plain English.
- Small commits, message `area: what` (e.g. `dns: parse EDNS options`).
- No `dbg` left behind. No personal details, real device names or secrets anywhere.
- Dashboard: vanilla HTML/CSS/JS, no framework, no external requests, `textContent` only (never
  `innerHTML`), works under `default-src 'self'`. Calm, warm wording.
- Found a Blood compiler bug? Add a short note to `BLOOD-NOTES.md` (what, smallest repro,
  version) and work around it.

## What happens to your pull request

A bot, **Bob Bot** (`bob-bot-gauze[bot]`, an AI agent built with [OpenCode](https://opencode.ai)), reads new
issues and pull requests, labels them, asks for missing details and may suggest fixes. It can
be wrong; tell it so, kindly. Every reply it writes is signed, and says so when Bob hasn't
reviewed it. Its rules are in `docs/MAINTAINER.md`.

Whether a pull request may be merged without a person is decided by a script, not the bot:
`scripts/maintainer/risk.py` checks the changed paths and lines. Documentation, dashboard wording
and newly added domains in the built-in service and workaround lists can merge automatically
once CI passes. Everything else, and anything touching the privacy contract, security,
dependencies or workflows, is reviewed by Bob (`.github/CODEOWNERS`).

By contributing you agree that your work is released under the MIT licence (LICENSE) and that
you'll follow the [Code of Conduct](CODE_OF_CONDUCT.md).
