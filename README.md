<h1 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/brand/png/readme-header-dark.png"><img alt="Gauze: keep it in the house. Stops the bleeding." src="docs/brand/png/readme-header-light.png" width="720"></picture></h1>

<p align="center"><a href="https://blood-lang.org"><img alt="Written in Blood" src="docs/brand/svg/written-in-blood-light.svg" height="24"></a></p>

Gauze is one small program that protects every device in your home at once: it stops ads,
trackers, scams and the worst of the web, and gives parents simple, strong controls (profiles,
bedtimes, safe search, a pause button) without installing anything on the children's devices.

It works like Pi-hole or AdGuard Home (it becomes your home's "phone book", the DNS server), but
it's built for parents first, it's a single file, and the part that sees every website your
family visits is **checked by the compiler** so it can't write anything to disk.

> Status: pre-release (v0.1, built 23 Dec 2026). Written in [Blood](https://github.com/anomalyco/blood),
> a new pre-alpha language. See [Honest limits](#honest-limits).

![The Gauze dashboard](docs/screenshots/home-desktop.png)

![What is my house sending?](docs/screenshots/house-desktop.png)

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/bobgoodson/gauze/main/packaging/install.sh | sh
sudo gauze install     # runs it as a service and prints the dashboard address
```

Works on macOS (Apple silicon), Linux x86-64 and arm64 (Raspberry Pi 4 and 5, 64-bit OS). The
installer checks the download's SHA-256 and puts `gauze` in `/usr/local/bin`. A shorter
`gauze.dev/install.sh` address comes once that domain is set up.

Or download a binary from the [releases page](https://github.com/bobgoodson/gauze/releases) and
run `sudo ./gauze install`. On a Mac, a binary downloaded with a browser is quarantined and
unsigned, so macOS says it "cannot be opened": run `xattr -d com.apple.quarantine gauze` first
(the curl installer avoids this). Docker: build the image from the `Dockerfile` (see
`packaging/README.md`); a published image comes later.

Then open the dashboard (`http://gauze.home` or the address `gauze install` prints) and follow
the setup wizard.

## Setting up your house

The wizard walks you through one of three ways:

1. **Change your router's DNS server** to the Gauze address (best: covers every device).
2. **My router won't let me** (BT Smart Hub, many ISP boxes): Gauze can take over handing out
   network addresses (DHCP), with a one-switch undo. *Experimental; see the takeover guide.*
3. **Just one device**: point that device's DNS at Gauze.

Then put each device in a profile: **Kids**, **Teen**, **Adults** or **Smart devices**.

## What it does

- **Blocks** ads, trackers, malware and scams using well-known public lists, refreshed daily.
- **Profiles** with their own rules; drag devices between them.
- **Categories**: adult content, gambling, social media, gaming, dating, violence, drugs, piracy.
- **One-click service blocks**: TikTok, YouTube, Roblox, Fortnite, Instagram, Snapchat, Discord...
- **Safe search, enforced**: Google, Bing, DuckDuckGo and YouTube Restricted Mode, in every
  browser and app.
- **Schedules** (bedtime, school nights) and a **pause** button ("Dinner's ready").
- **Stops the common workarounds**: browsers' own encrypted DNS, known encrypted-DNS services,
  iCloud Private Relay (iPhones show a clear notice instead of quietly going round).
- **"This broke? Allow it"** on every blocked item.
- **See what's going on**: live activity per device, and *What is my house sending?* (which
  devices phone home, to whom, how often).
- **Weekly report** for parents.
- **Private by design**: encrypted DNS to the outside world (DNS-over-TLS or HTTPS), so your
  broadband provider can't see your browsing; logs off, live-only, anonymous or kept for N days.

## The privacy promise, precisely

**What the compiler checks.** The code that receives and answers your family's DNS queries
(`gauze.core.serve` and everything it calls) and the dashboard server (`gauze.web.serve`) are
declared to use only the network, the clock, random numbers and threads, plus one C call,
`getpeername`, so both can tell which device is on the other end of a connection (the DNS
server needs it for queries over TCP, to apply that device's profile). Blood checks that declaration through
every function they reach, in every package, and refuses to build Gauze if any of them could
touch the disk, start programs, read the environment or call the C library. None of that code
can quietly give itself a filesystem either: Blood only allows that at the program's entry point.

Run `tests/privacy_probe.sh` to see it: it plants a file write in the DNS core (directly,
three calls deep in another package, by smuggling in a filesystem, and through C) and shows the
build refusing each one.

**What it doesn't cover, honestly.**
- Gauze is one program. Other parts of it can use the disk: saving settings, downloading block
  lists, and the query log *if you turn it on*. Query details reach them through memory, which
  is how the optional log works. With logging off or live-only (the default), query names are
  never written to disk. Live-only keeps the last few thousand in memory for the Activity page.
  Off keeps no history of who asked for what, but the DNS cache itself (names and their answers,
  not who asked) still lives in memory until each entry expires, as in any DNS server.
- The promise rests on those two function signatures. Blood 0.0.19's per-package permission
  lists don't, on their own, stop a library function from asking for more, so our probe script
  also pins the signatures and scans the core packages, as a script check rather than a compiler
  one.
- Blood and its TLS library are pre-alpha and unaudited.

**Who can read Gauze's files.** Only the account Gauze runs as. On macOS that's root: the data
folder (`/Library/Application Support/Gauze`) is 0700 with every file 0600, and the service log
(`/Library/Logs/Gauze.log`, where the first-run setup code is printed) is created root-only.
On Linux, systemd runs Gauze as its own user with a private data folder (`/var/lib/gauze`,
0700) and `UMask=0077`; messages go to the journal, which only administrators can read. Gauze
re-tightens anything that has become readable by others on every start. Use
`sudo gauze status` to see the setup code.

## Numbers

Measured side by side with AdGuard Home v1.0.3 on a Mac mini (M1), both loading the same
~1 million blocked names, queried over loopback with `dnsperf`. Method, raw results and caveats
are in [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

| | Gauze | AdGuard Home |
|---|---|---|
| Download size | 3.1 MB (1.7 MB gzipped) | 32.7 MB |
| Memory with 1M blocked names | 26–63 MB | 252–364 MB |
| Blocking live after start | 0.6 s | 0.75 s |
| Cached answers per second | ~74,000 | ~62,000 (26–62k across runs) |
| Typical cached answer (p50) | 0.09 ms | 0.15 ms |
| Uncached top-10k sites, p50 | 13 ms | 14 ms |

Linux builds are 3.1 MB (arm64, one binary for Raspberry Pi 4 and 5) and 3.6 MB (x86-64), static.
CI runs them end to end on GitHub's x86-64 and arm64 Linux machines on every change; they
haven't yet been run on a real Raspberry Pi. Pi-hole was measured only partly, in a Linux VM
on the same Mac (one pass; BENCHMARKS.md has it, with its published figures clearly labelled). Tail latency (p99) is
dominated by scheduling noise on a shared machine and swung both ways between runs.

## Honest limits

- **Mobile data and VPNs go round any home filter.** A phone on 4G/5G, or with a VPN app, doesn't
  ask Gauze. Per-device protection that follows the phone (an Apple configuration profile) is
  planned, not in this release.
- **IPv6.** Gauze answers over IPv6, but many routers also advertise their own (or the
  broadband provider's) IPv6 DNS server, and devices may ask that instead. If your router lets
  you, turn off its IPv6 DNS advertisement or point it at Gauze. The setup guide shows how for
  common routers. Gauze recognises a device by its hardware address across its IPv6 addresses
  (from the system's neighbour table).
- **Children are clever.** Gauze blocks the well-known workarounds (encrypted DNS in browsers,
  public encrypted-DNS services, iCloud Private Relay, VPN and proxy sites on the lists), but a
  DNS filter can't stop a device that talks to a public DNS server by its raw IP address. Your
  router's firewall can (block outgoing port 53 and 853 except from Gauze), if it has one.
- **Phones with private Wi-Fi addresses** (iOS and Android default) may show up as a new device
  after a while. New devices get the profile you choose in setup (you can make that Kids).
- **TCP queries** are matched to the right device using one C call (`getpeername`); almost all
  home DNS traffic is UDP anyway.
- **Takeover mode (Gauze hands out addresses instead of the router) is experimental** and hasn't
  been tested on a real network yet. It's off unless you turn it on, and it refuses to start if
  another DHCP server answers.
- **If the computer running Gauze is off, the house has no DNS** unless your router has a
  second DNS server set (which devices may then use to skip filtering). Gauze restarts itself
  within a second if it crashes, and serves recent answers from memory if the internet's DNS
  servers stop answering.
- **Blood is pre-alpha**, and so is its TLS library (vendored here). Neither has been audited.
- **Not yet:** Windows, DNSSEC validation, DHCP reservations in the dashboard, a phone app,
  sharing settings between homes.

## Building from source

```sh
export PATH=$HOME/.local/blood-0.0.19:$PATH   # Blood 0.0.19
blood check && blood test
blood build gauze.main -o gauze
```

## Licence

MIT. Includes a vendored copy of Blood's TLS package (MIT, Anomaly): see THIRD-PARTY-NOTICES.md.
