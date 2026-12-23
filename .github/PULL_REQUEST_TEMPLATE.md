## What this changes

<!-- One or two sentences, plain English. "Fixes #123" if it closes an issue. -->

## How it was tested

<!-- Commands you ran and what they printed. -->

## Checklist

- [ ] `blood check` passes (Blood 0.0.19)
- [ ] `blood test <package>/` passes for every package I touched, with new tests for new behaviour
- [ ] `sh tests/privacy_probe.sh` passes (all checks) if I touched any `.blood` file
- [ ] `sh tests/integration/run.sh --offline` passes if I changed the DNS server, dashboard or app
- [ ] I did **not** widen the `needs` rows of `gauze.core.serve`, `gauze.core.handle`,
      `gauze.web.serve` or `gauze.web.serve_with`, and added no disk, process, environment,
      TLS-roots, Libc or Unsafe needs to the core packages (see CONTRIBUTING.md)
- [ ] No new dependencies, and no changes to `package.blood` / `workspace.blood` (or I explain why below)
- [ ] Changed `web/ui/`? I ran `python3 web/ui/embed.py` and committed `web/assets.blood`
- [ ] Untrusted input (DNS packets, HTTP requests, list files, settings) can't make it crash
- [ ] Tests never touch the real network: loopback high ports, `std.sim`, fixed clocks
- [ ] No personal details, secrets or real device names in code, tests or screenshots

<!--
A bot (Bob Bot, an AI agent) labels every pull request by risk using a fixed list of paths
(scripts/maintainer/risk.py). Documentation, dashboard wording and added domains in the
built-in lists can be merged automatically once CI passes; anything else is reviewed by Bob.
-->
