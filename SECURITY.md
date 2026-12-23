# Security policy

Gauze sits on a family's network and sees every website their devices look up, so security
reports are very welcome and are handled first.

## Reporting a problem

Please **don't open a public issue**. Use GitHub's private vulnerability reporting:
**Security › Report a vulnerability** on this repository
(<https://github.com/bobgoodson/gauze/security/advisories/new>). Only the maintainer sees it.

Helpful to include: the Gauze version (`gauze version`), platform, what an attacker needs (on
the home network? on the internet? a signed-in parent?), steps or a proof of concept, and what
they gain. Please remove anything personal from logs.

## What's in scope

- The DNS server: crashes, hangs or memory growth from crafted packets, cache poisoning,
  amplification, queries reaching an upstream that shouldn't (local names, private reverse zones).
- Ways round the filter that Gauze claims to stop (README "What it does"), or a profile,
  schedule or pause applying to the wrong device.
- The dashboard: getting in without the password or setup code, cross-site request forgery,
  script injection, session problems, Host-header tricks, denial of service.
- The **privacy promise**: any way for the code that serves DNS or the dashboard to write query
  details to disk, start a program or read the environment, or any query detail written to disk
  while logging is off or live-only (README "The privacy promise, precisely").
- Files and permissions: the data folder, settings, the setup code or logs readable by other
  accounts.
- The installer, release binaries and checksums, the Docker image.
- Takeover (DHCP) mode answering when it shouldn't.

## Out of scope

- The limits README.md already states ("Honest limits"): mobile data, VPN apps, devices using a
  public DNS server by raw IP address, router IPv6 advertisements.
- Bugs in Blood itself or its standard library: please report those to
  <https://github.com/anomalyco/blood> (tell us too if Gauze is affected).
- Problems that need root or physical access to the machine running Gauze.
- Missing hardening headers or best practices without a demonstrated impact.

## What to expect

Gauze is maintained by one person, so these are targets, not guarantees:

- Acknowledgement within **3 working days**.
- A first assessment (do we agree it's a problem, and how bad) within **10 working days**.
- A fix for serious problems as fast as possible, normally within **30 days**, released with a
  GitHub security advisory that credits you (unless you'd rather not be named).

Please give us a reasonable chance to release a fix before you publish details.

There is **no bug bounty**, but your name in the advisory and our genuine thanks.

## Supported versions

Gauze is pre-release (0.x). Only the latest release gets security fixes; please update before
reporting.
