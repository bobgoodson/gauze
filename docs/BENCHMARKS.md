# Gauze benchmarks

How Gauze's speed, memory and size are measured, how to repeat it, and how it compares with
AdGuard Home (measured here, side by side) and Pi-hole (method given; published figures quoted
and clearly labelled, because Pi-hole needs Linux and this Mac has no Docker or VMs).

> **Status (23 Dec 2026):** measured on a release build of main 48ea35c (everything integrated),
> side by side with AdGuard Home in one `bench/run.sh all` run. One run on a shared machine: see the
> noise notes before quoting a number publicly.

## What is measured

| | Measure | How |
|---|---|---|
| (a) | Cached answers: throughput and latency | 20 popular names (`bench/names-cached.txt`), warmed first. dnsperf, closed loop, 20 clients, 4 threads, 500 outstanding, 20 s. Then `bench/dnsload.py rate`: an open-loop 2,000 queries/s for 10 s, giving p50/p99 latency. |
| (b) | Blocked answers | The same over 10,000 names from the 1M-domain list (every 100th entry). |
| (c) | Realistic uncached mix | The Tranco top 10,000 sites, each asked once, at 200 queries/s (50 s). **This reaches the real upstream resolvers** (Cloudflare and Quad9 over DNS-over-TLS), so it is deliberately gentle, varies with the internet connection, and `--no-upstream` skips it. |
| (d) | Memory with ~1M blocked domains | RSS of the server process once blocking is live, after the run, and the peak during the run (`/usr/bin/time -l`). |
| (e) | Startup | Seconds from launch to the first DNS reply, and to the first NXDOMAIN for a listed name that exists publicly (`doubleclick.net`), i.e. the 1M list loaded and live. |
| (f) | Size | The binary, and the folder it is installed from. |

Both servers get the same setup: 127.0.0.1 high ports only (AdGuard Home DNS `:53541` web
`:53580`; Gauze DNS `:53542` web `:53581`), the same 1,000,000-domain list already on disk as a
previous download would have left it (no download during the run), NXDOMAIN blocking, the same
upstreams (DoT to `1.1.1.1`/`cloudflare-dns.com` and `9.9.9.9`/`dns.quad9.net`), query log off,
on-disk statistics off, no rate limiting. The load generators run on the same machine as the
server, so the latency numbers include the client's own overhead (Python adds roughly 0.1 ms).

### The 1M-domain list

`bench/fetch.sh` builds it from public lists as published on the day (not stored in the repo):
Hagezi Ultimate (294,066 lines) and Hagezi Threat Intelligence Feeds (878,959), OISD big (217,758)
and StevenBlack hosts (98,808). Their union is 1,252,660 unique domains; dropping every fifth
line leaves exactly 1,000,000.

## Running it

```sh
bench/fetch.sh                 # once: lists, Tranco top 10k, AdGuard Home (~/Projects/gauze-bench)
packaging/build-all.sh         # or pass --bin to bench/run.sh
bench/run.sh all               # ~6 minutes; or: gauze | adguard, --quick, --no-upstream
```

Results: `bench/results/<stamp>.md` (summary) and `bench/results/raw/<stamp>/` (dnsperf output and
JSON lines; git-ignored). Nothing binds port 53 or 80; each server runs in a throwaway folder under
`~/Projects/gauze-bench/runs/`.

## Results

Run `20261223-140237` (`bench/results/20261223-140237.md`), release build of main 48ea35c
(`packaging/build-all.sh`, `dist/gauze-macos-arm64`). Machine: Mac mini, Apple M1 (8 cores), 16 GB,
macOS 26.7.4; dnsperf 2.16.0. The run was started once the 1-minute load average had dropped below
4 (it was 2.99 at the start), but other build jobs started again during it: the load was 12.96 when
it ended. Throughput between runs on this machine has varied a lot (AdGuard Home's cached figure:
26,595 / 35,487 / 44,099 / 62,282 q/s in four runs today), so read throughput as "far beyond a
household", not as a precise ranking. A household typically sends 2 to 20 queries per second.

| Measure | Gauze 0.1.0 (main 48ea35c) | AdGuard Home v1.0.3 |
|---|---|---|
| Startup: first answer | 0.35 s | 0.75 s |
| Startup: blocking live with 1M domains | 0.58 s | 0.75 s |
| Memory once ready, 1M domains (RSS) | 60 MB | 252 MB |
| Memory after the run (RSS) / peak during it | 26 MB / 63 MB | 348 MB / 364 MB |
| Cached: throughput, dnsperf | 74,173 q/s (avg 0.48 ms) | 62,282 q/s (avg 8.0 ms) |
| Cached: latency at 2,000 q/s | p50 0.09 ms, p99 1.5 ms | p50 0.15 ms, p99 1.2 ms |
| Blocked: throughput, dnsperf | 74,550 q/s (avg 0.62 ms) | 64,230 q/s (avg 7.7 ms) |
| Blocked: latency at 2,000 q/s | p50 0.11 ms, p99 4.3 ms | p50 0.13 ms, p99 1.1 ms |
| Uncached Tranco top 10k at 200 q/s | p50 13.3 ms, p99 510 ms; 10,000 of 10,000 answered | p50 13.6 ms, p99 551 ms; 10,000 of 10,000 answered |
| Binary (= installed size) | 2.9 MB | 32.7 MB |

Notes on reading it:

- **Rate limit not in play.** Gauze limits each client to 1,000 queries/s (burst 2,000) but exempts
  loopback, itself and the router. The benchmark queries from 127.0.0.1, and the dnsperf runs show
  100% NOERROR (cached) and 100% NXDOMAIN (blocked), no REFUSED and nothing lost, at 74k q/s, so the
  figures are not capped. A LAN client would be limited to 1,000 q/s by design.
- Startup includes about 0.1 s for the Python probe to start. Gauze logged "filter ready: 1000304
  names in 272 ms"; this build also prints the first-run setup code and tightens file permissions
  before it starts.
- dnsperf's average latency is measured with up to 500 queries in flight, so it is mostly queueing;
  AdGuard Home keeps far more queued (7.7 to 8.0 ms) than Gauze (0.5 to 0.6 ms). The fixed-rate rows
  are what a family's devices feel.
- p99 at 2,000 q/s is dominated by scheduling noise on a busy shared machine: across today's runs
  both servers moved between about 1 and 12 ms, and the order here (Gauze better on cached, AdGuard
  Home better on blocked) flipped from the earlier run. p50 is stable: Gauze 0.09 to 0.15 ms,
  AdGuard Home 0.13 to 0.24 ms.
- The uncached row mostly measures the upstreams (Cloudflare/Quad9 over TLS) and the internet
  connection; the two servers are equal within noise, as expected. AdGuard Home ran first, so
  Gauze may have benefited slightly from names the upstreams had just cached.
- Earlier pre-release run (track/app 6808657, `bench/results/20261223-131703.md`): Gauze 59 MB
  ready / 65,707 cached q/s / 0.29 s to blocking live; consistent with the above.

### Binary sizes per platform

From `packaging/build-all.sh` on main 48ea35c (release builds, everything integrated: DNS core,
dashboard and embedded web interface, DHCP takeover). The Linux binaries are static musl and
stripped; `llvm-objdump` finds no AVX (`%ymm`) in the x86_64 build and no Armv8.1+ atomics or dot
product in the arm64 build, so they run on any x86-64 and on a Raspberry Pi 4 or 5. The macOS build
is not stripped (stripping breaks its signature; BLOOD-NOTES 5). Download size is `gzip -9`.

| Asset | Bytes | gzip -9 | Earlier: skeleton / track/app 6808657 |
|---|---|---|---|
| `gauze-macos-arm64` | 3,066,958 (2.9 MB) | 1,717,291 | 351,406 / 2,207,358 |
| `gauze-linux-x86_64` | 3,609,752 (3.4 MB) | 1,826,027 | 415,080 / 2,592,152 |
| `gauze-linux-arm64` | 3,058,856 (2.9 MB) | 1,617,624 | 407,968 / 2,228,336 |

The Linux binaries were checked with `file` and `llvm-readelf` only: this Mac has no Linux
emulator, so they have not been run here (the manual GitHub workflow runs each on a real runner).

## Pi-hole

Pi-hole runs only on Linux (natively or in Docker). On 23 Dec 2026 Bob approved colima + Docker
on this Mac to measure it in a Linux VM; the attempt is **incomplete** (see below), so the
published figures further down are still the only full set.

### In a Linux VM on this Mac (partial, 23 Dec 2026)

`bench/vm.sh` runs Pi-hole (`pihole/pihole:latest`), Gauze's static `linux-arm64` binary and
AdGuard Home's `linux-arm64` build in one colima VM (4 vCPU, 4 GB, Ubuntu 24.04, Apple
Virtualization), each in its own container, with the same list, query files and dnsperf settings
as `bench/run.sh`, queried from the Mac through ports published on 127.0.0.1 (53601-53603). Every
VM figure pays for the VM and its UDP port forwarding, so compare them with each other, not with
the native table above. Pi-hole gets plain-UDP upstreams (it has no DNS-over-TLS of its own).

One full Pi-hole pass was measured (`bench/results/20261223-153019-vm.md`, load 2.0 at the start):

| Measure | Pi-hole 2026.12.0 (FTL v6.9.1), in the VM | Gauze d71c3e8 linux-arm64, in the VM |
|---|---|---|
| `docker start` to blocking live, 1M domains | 0.90 s (gravity.db already built) | 0.35 s |
| Rebuilding the 1M list (`pihole -g` from a local file) | 1.1 s; gravity.db 52 MB | (loads the list file at start) |
| Memory once ready (process RSS) | 10 MB (the list stays in SQLite on disk) | 19 MB |
| Memory after the run / peak | 538 MB / 564 MB (recent queries kept in shared memory) | not reached |
| Cached: dnsperf | 49,309 q/s | 36,347 q/s (one run) |
| Cached: latency at 2,000 q/s | p50 0.31 ms, p99 0.41 ms | not reached |
| Blocked: dnsperf | 49,595 q/s | not reached |
| Blocked: latency at 2,000 q/s | p50 0.31 ms, p99 0.52 ms | not reached |
| Uncached Tranco top 10k at 200 q/s | p50 14.6 ms, p99 480 ms; 9,986 of 10,000 answered | not reached |
| Size | image 168 MB on disk, 44 MB download | binary 2.9 MB |

Why it stopped, and what to fix before running it again:

- **Port 53 on the Mac.** colima's built-in lima rules forward every port the VM listens on to the
  Mac: guest 127.0.0.1 ports to the Mac's 127.0.0.1 (including the VM's own resolver on
  127.0.0.1:53, so limactl took the Mac's port 53) and guest ports on 0.0.0.0 to *all* the Mac's
  interfaces (dozens of the VM's high UDP ports were opened on the LAN). Nothing here asked for
  that; the containers published only 127.0.0.1:5360x. It was caught and colima stopped mid-run.
  `bench/lima-override.yaml` (install as `~/.colima/_lima/_config/override.yaml` before colima
  starts) forwards only 127.0.0.1:53601-53603 and ignores everything else; `bench/vm.sh` refuses to
  run without it and stops colima if limactl listens on anything else. The override has not been
  run yet: check `lsof -nP -c limactl -i` straight after the next `colima start`.
- **Pi-hole exits when /dev/shm fills.** With Docker's default 64 MB `/dev/shm`, FTL exited after
  about 1.3 million queries in a minute (`realloc_shm(): ... No space left on device`), in the
  middle of the blocked test (`bench/results/20261223-152149-vm.md`). A home never sends that
  many, but a container left at the default can be knocked over by a flood. `bench/vm.sh` now
  gives it `--shm-size 1g`.
- Still to do: the Gauze and AdGuard Home VM passes, a second round in the reverse order, and a
  quiet machine for both.

Also seen on the native run at the same time (`bench/results/20261223-152407.md`, load 6, build
d71c3e8): Gauze answered 5,241 of the Tranco top 10k with SERVFAIL (p50 0.19 ms), where the earlier
run answered all 10,000. The likely cause is the review fix that caps cache misses waiting on
upstreams at 4 per device (`misses_per_client`, `core/guard.blood` `miss_begin`): one client asking
200 new names a second has more than 4 in flight, and the rest get SERVFAIL. A browser opening a
busy page can do the same. Needs a look by the DNS-core owner; not changed here.

### Method, for a Linux machine (without bench/vm.sh)

The harness works against any server on a loopback port. On a Linux box with Docker:

```sh
docker run -d --name pihole-bench --network host \
  -e FTLCONF_dns_port=53543 -e FTLCONF_webserver_port=53582 \
  -e FTLCONF_dns_upstreams='1.1.1.1;9.9.9.9' -e FTLCONF_dns_blocking_mode=NXDOMAIN \
  -e FTLCONF_dns_queryLogging=false -e FTLCONF_dns_rateLimit_count=0 \
  pihole/pihole:latest
# add ~/Projects/gauze-bench/blocklist-1m.txt as an adlist (file:// path mounted into the
# container), run `pihole -g`, then use the same commands bench/run.sh runs:
python3 bench/dnsload.py ready --server 127.0.0.1:53543 --name doubleclick.net --expect-rcode 3
dnsperf -s 127.0.0.1 -p 53543 -d <cached datafile> -l 20 -c 20 -T 4 -q 500
python3 bench/dnsload.py rate --server 127.0.0.1:53543 --names bench/names-cached.txt --qps 2000 --seconds 10
```

Pi-hole has no built-in DNS-over-TLS upstream (it needs a separate forwarder such as unbound or
cloudflared), so a strictly like-for-like run adds one; plain UDP upstreams favour Pi-hole on the
uncached test.

### Published figures (not measured by us)

These come from third-party write-ups, on different hardware and lists. They are quoted for
orientation only and are not comparable line by line with the table above.

- **ComputingForGeeks, "Best Hardware for Pi-hole"** (updated 21 Dec 2026;
  <https://computingforgeeks.com/best-hardware-for-pihole/>), Pi-hole Core v6.5 / FTL v6.8, a
  512 MB x86 VM, Oct 2026: FTL resident memory 11.3 MB with 76,737 domains and 11.4 MB with
  2,116,574 domains (Pi-hole keeps blocklists in SQLite on disk, `gravity.db`, 146 MB for the big
  lists, plus a second copy kept after each update); FTL restart to first answer with the big
  lists 2.8 s; 27.3 s to rebuild gravity; one-core ceiling for cached answers 9,308 queries/s;
  0.28 ms average latency at a steady 200 queries/s; memory grows with queries held for the
  dashboard (about 260 bytes per query: 86 MB after 293k queries, 156 MB after 570k).
- **Self Host Bench, "Pi-hole Docker Compose (v6)"** (measured 6 Nov 2026;
  <https://selfhostbench.com/pihole-docker-compose/>), Pi-hole 2026.10.1 in Docker on a GitHub
  Actions runner (2 vCPU AMD EPYC), StevenBlack list only (77,759 domains): idle RAM 9.27 MiB,
  peak 17.9 MiB under up to 1,000 queries/s, healthy 2.3 s after `docker compose up`, image
  42.9 MB compressed / 149 MB unpacked.

## Caveats

- One machine, server and load generator together, other jobs running: repeat runs and compare
  medians before quoting a number publicly.
- AdGuard Home ships as one Go binary with its dashboard; its RSS includes the Go runtime and
  garbage collector headroom. Pi-hole's lists live on disk, AdGuard Home's in memory; say which
  when comparing memory.
- The uncached test depends on the internet connection and the upstreams' own caches at that
  moment; run the servers one after the other within minutes, and alternate the order when
  repeating (the second server benefits from names the upstream has just cached).

## After the core review fixes (23 Dec 2026, 14:20)

The main table was measured before the DNS-core review fixes (upstream deadlines, miss caps,
TCP limits, rate-limit changes). Quick re-checks afterwards on the same Mac, load 3.5–5:
52,000–68,000 cached queries/s with 0 lost (dnsperf, 8 clients, loopback), RSS ~65 MB while
block lists were still loading. Within the noise of the earlier runs; no regression seen.
