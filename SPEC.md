# Gauze: specification (v0.1, build day 23 Dec 2026)

*Keep it in the house. Stops the bleeding.*

Gauze is a home DNS filter (Pi-hole / AdGuard Home class) written in Blood, designed for parents
first. One small binary, a calm web dashboard, and a privacy promise the compiler checks.

This file is the contract between the build tracks. The stubs in each package are the
interfaces; change a cross-package signature only through the lead (note it in your report).

## 1. Toolchain and conventions

- Blood **0.0.19**: `export PATH=$HOME/.local/blood-0.0.19:$PATH` (the `blood` already on PATH is
  0.0.17: do not use it). Reference source (read-only): `~/Code/blood` checked out at `v0.0.19`
  (`skills/blood/SKILL.md`, `skills/blood/references/*.md`, `docs/guide/*.md`, `std/`, `pkg/`).
  `blood guide <topic>` works offline.
- Inner loop: `blood test <pkgdir>/` (or a file / `-k text`). Gate before handing back:
  `blood check` (whole workspace) and `blood test <your pkg>/`, plus `blood lint <your pkg>` clean
  of errors. Keep `main` compiling: never commit a workspace that fails `blood check`.
- Tests live in sibling `*_tests.blood` files. Use `std.sim`/`SimNet` and `std.sys.Clock.Fixed`
  / `std.sys.Clock.Test` for anything with sockets or time. Tests must never touch the real LAN,
  port 53, port 67/68, or anything outside a temp dir.
- Style: `pub`/`priv` explicitly, doc comments on public items (`///`), plain English. No `dbg`
  left behind. Untrusted input never traps: use `get_view`, bounds checks, `checked_*`.
- Blood bugs or papercuts: append to `BLOOD-NOTES.md` (what, minimal repro, version). Work
  around; don't stall. Never file GitHub issues.
- Commits: small, message `area: what` (e.g. `dns: parse EDNS options`). Author is already set in
  the repo config.

## 2. Architecture

```
                 +-------------------------- gauze (app) : all host access ------------------+
                 |  CLI, wiring, housekeeping loop, list downloads, ARP/device discovery,      |
                 |  service install, saves settings/logs via gauze_store                       |
                 +------+------------------------+-------------------------+-----------------+
                        | Shared<Mutex<Live>>    |                         |
        +---------------v------+   +-------------v----------+   +----------v---------+
        | gauze_core           |   | gauze_web              |   | gauze_dhcp (opt-in)|
        | caps: Net Clock      |   | caps: Net Clock        |   | caps: Net Clock    |
        |   Random Scheduler   |   |   Random Scheduler     |   +--------------------+
        | DNS UDP/TCP, cache,  |   | HTTP/1.1, JSON API,    |
        | upstream UDP/DoT/DoH |   | embedded UI            |   gauze_store: caps Fs Clock Env
        +--+--------+-------+--+   +------------------------+   (settings, list cache, days, log)
           |        |       |
   gauze_dns  gauze_policy  gauze_filter   gauze_config   gauze_tls (+ _io)
   caps []    caps []       caps []        caps []        caps [] / [Net]
```

### The privacy promise (what is actually compiler-checked)

Verified by hand on 23 Dec 2026 and guarded by `tests/privacy_probe.sh`.

1. **The contract is the function signatures.** `gauze.core.serve` (receives, decides and
   answers every DNS query) declares `needs { std.sys.Net, std.sys.Clock, std.sys.Random,
   std.tasks.Tasks, gauze.peer.PeerSys }`; its per-query pipeline `gauze.core.handle` declares
   only `needs { std.sys.Net, std.sys.Clock, std.sys.Random }`. `gauze.web.serve` /
   `serve_with` (the dashboard) declare the same as `serve`. `gauze.peer.PeerSys` is one C
   call, `getpeername` (`peer/package.blood` grants exactly that symbol), used to tell which
   device a TCP connection comes from. Blood checks every function they reach,
   in every package, against those rows: a call anywhere down the chain that needs
   `std.sys.Fs` (or Process, Env, TlsRoots, Libc...) is refused (`this call needs std.sys.Fs,
   which the enclosing definition does not hold`), and so is the build of the shipped binary.
2. **Nothing on that path can supply itself a filesystem.** Blood only lets the program's entry
   point (or a test) `provide` host layers such as `std.sys.SystemFs` or `std.os.Libc`; a helper
   in any package that tries is refused (`cannot provide layer std.sys.SystemFs in a non-entry
   function`), and Blood code can't call into an `@export` C-ABI root (`an @export function is a
   native library root`).
3. **Package `caps` are a second, narrower fence, not the main one.** In Blood 0.0.19 a
   package's `caps` limit what that package may *provide*, not what its functions may *need*
   (BLOOD-NOTES #5 and #33): a function in `gauze_core` could declare `needs { std.sys.Fs }` and the app
   could satisfy it. So the probe script pins the exact needs rows of `serve` and `handle`, and
   (as a script check, not a compiler check) scans that no function in the core, dashboard,
   parser, filter, policy, config, TLS or peer packages declares disk, process, environment,
   TLS-roots, Libc or Unsafe needs.
4. TLS: Blood's `pkg/tls` manifest declares `.Fs` only for `TrustStore.system()`. We vendor it as
   `gauze_tls` (MIT, see `vendor/tls/package.blood`) with that one function removed. The app
   reads the OS root store and passes a `TrustStore` in.
5. What it does **not** cover, stated honestly in the README: the app process as a whole can
   write files; query events leave the core through `Live` (memory), and the app writes them to
   disk only in `LogMode.Full`. `tests/privacy_probe.sh` demonstrates 1 and 2 by injecting a
   file write into the core and showing the build refuses it.

### Threads

- DNS: one UDP socket per listen address shared by `ServerConfig.workers` (16) threads, each
  looping `recv_from -> handle -> send_to` (measured: 104k qps on 2 workers on the Mac mini with
  a trivial handler). A cache miss blocks only its worker. TCP: one acceptor thread per listen
  address, a connection per task, 10 s idle timeout, max 64 connections.
- `Live` is one `Shared<Mutex<Live>>`. Hold it for microseconds (policy decision + stats), never
  across a network wait. The cache has its own lock (`Shared<Mutex<Cache>>`, owned by core).
- Dashboard: its own listener and a few worker threads.
- App: a housekeeping loop (1 s tick) that saves settings when `settings_rev` changes, drains
  `pending_log` in `LogMode.Full`, rolls the daily summary, refreshes lists every 24 h or when
  `lists_dirty`, and refreshes device names (ARP table / DHCP leases / reverse lookups).

## 3. Packages and interfaces

Stubs compile today; each track fills its package. Key cross-package contracts:

| Package | Namespace | Owns | Main entry points |
|---|---|---|---|
| `dns/` | `gauze.dns` | wire format | `parse_query`, `parse_answer`, `write_blocked`, `write_rcode`, `write_formerr_raw`, `write_addrs`, `write_cname`, `reuse`, `write_query`, `push_name`, `set_id`, `Query.udp_limit` |
| `filter/` | `gauze.filter` | list parsing, compact index, service table, list catalog | `parse`, `Builder`, `Index.lookup -> Hit {block, allow}`, `services()`, `catalog()`, tag constants |
| `config/` | `gauze.config` | settings document | `Settings`, `defaults()`, `validate()`, `decode`, `encode` |
| `policy/` | `gauze.policy` | parental engine, events | `compile`, `Compiled.profile_for`, `decide -> Decision`, `now_at`, `describe`, `QueryEvent`, `Outcome`, `Reason` |
| `core/` | `gauze.core` | DNS server, cache, upstreams, stats, `Live` | `serve`, `Live`, `Live.apply_settings`, plus (track B adds) `handle(...)` testable pipeline, `https_get(url, trust)` reused by the app for list downloads |
| `web/` | `gauze.web` | dashboard server, API, UI | `serve` |
| `store/` | `gauze.store` | disk | `default_dir`, `load_settings`, `save_settings`, `save_list`, `load_list`, `save_day`, `load_days`, `append_log`, `clear_log` |
| `dhcp/` | `gauze.dhcp` | takeover mode | `handle` (pure), `find_servers`, `serve` |
| `app/` | `gauze` | CLI, wiring | `main`, `run` |

### Tags (filter -> policy)

`Index.lookup(name)` returns `Hit { block: u64, allow: u64 }`: OR of the tag masks of every
matching entry. Bits 0..15 categories (`TAG_ADS`, `TAG_TRACKERS`, `TAG_MALWARE`, `TAG_SCAM`,
`TAG_ADULT`, `TAG_GAMBLING`, `TAG_SOCIAL`, `TAG_GAMING`, `TAG_DATING`, `TAG_VIOLENCE`,
`TAG_DRUGS`, `TAG_PIRACY`, `TAG_VIDEO`, `TAG_BYPASS`), bits 16..55 services (`service_bit(i)` for
`services()[i]`), bit 56 `TAG_USER_BLOCK`. A profile blocks `block_tags`. Service domains and the
bypass list are compiled into the binary and added to the index by the app at build time of the
index, so a service block works even with no lists downloaded.

### Decision order (policy)

See `gauze.policy.decide` doc comment. Allow rules beat list/category/service/user blocks but
never beat Pause or an InternetOff schedule (a parent's explicit "off" wins). Gauze's own name
(`settings.local_name`, default `gauze.home`) always resolves to the machine, even when paused,
so parents can always reach the dashboard.

### Safe search (rewrite targets, CNAME at the DNS level)

- Google (`www.google.<tld>`, `google.<tld>` for every Google ccTLD) -> `forcesafesearch.google.com`
- YouTube (`www.youtube.com`, `m.youtube.com`, `youtubei.googleapis.com`,
  `youtube.googleapis.com`, `www.youtube-nocookie.com`) -> `restrict.youtube.com` (Strict) or
  `restrictmoderate.youtube.com` (Moderate)
- Bing (`www.bing.com`, `bing.com`) -> `strict.bing.com`
- DuckDuckGo (`duckduckgo.com`, `www.duckduckgo.com`, `start.duckduckgo.com`) -> `safe.duckduckgo.com`
- Pixabay, Ecosia etc. are later.

### Workaround blocking (`block_bypass`)

- `use-application-dns.net` -> NXDOMAIN (Firefox turns its own encrypted DNS off).
- `mask.icloud.com`, `mask-h2.icloud.com`, `mask-canary.icloud.com` -> NXDOMAIN (iOS/macOS
  turn iCloud Private Relay off for the network and show the user a notice).
- `_dns.resolver.arpa` (DDR, RFC 9462) -> NODATA, so devices don't upgrade to the upstream's DoH.
- Known DoH/DoT resolver hostnames (dns.google, cloudflare-dns.com, mozilla.cloudflare-dns.com,
  dns.quad9.net, doh.opendns.com, dns.nextdns.io, doh.cleanbrowsing.org, dns.adguard-dns.com,
  doh.mullvad.net, chrome.cloudflare-dns.com, ...) -> blocked (`TAG_BYPASS`).
- Public resolvers reached by raw IP (8.8.8.8 over UDP/53 or DoH by IP) cannot be stopped by DNS
  alone: the setup guide says so and suggests the router's firewall where available.

## 4. DNS behaviour (core)

- Listen: every `settings.dns_listen` address, UDP and TCP. Test on high ports only
  (`127.0.0.1:5353x`).
- Pipeline per query: parse (FORMERR on garbage with a readable header; drop if not even that)
  -> opcode != QUERY: NOTIMP -> class != IN: REFUSED, except CHAOS `version.bind` -> lock
  `Live` (profile_for, index lookup, decide, stats) -> unlock -> Block/Local/Rewrite answered
  locally; Pass -> cache -> upstream.
- `ANY` queries: answered with NOTIMP-style minimal response (RFC 8482 HINFO) to stop
  amplification.
- Cache: key = (name, qtype, qclass, DO bit, CD bit). Stores upstream answer bytes + insert time
  + TTL (min record TTL, clamped to `[min_ttl, max_ttl]`; negative answers use the SOA minimum,
  cap 3600; SERVFAIL not cached, or 5 s). LRU bounded by `settings.cache_entries`. Serve-stale:
  expired entry may be served (TTL 30) when every upstream fails (fail-open for the house).
  Prefetch popular entries near expiry (later).
- Upstreams: try in order with health tracking (a failed upstream is skipped for 30 s); timeout
  `upstream_timeout_ms`. Plain UDP (with TCP retry on TC), DoT (TLS 1.3 to port 853, persistent
  connection per worker, pipelined by ID, reconnect on error), DoH (HTTP/1.1 POST
  `application/dns-message`, keep-alive). Defaults: Cloudflare `1.1.1.1:853` host
  `cloudflare-dns.com` and Quad9 `9.9.9.9:853` host `dns.quad9.net`; plain fallback off.
- Query IDs to upstream are random (`std.sys.Random`), answers checked against ID + question.
- Upstream answers are validated with `parse_answer` before they're cached or relayed.
- Every answer respects `Query.udp_limit()`; oversize -> truncate with TC so the client retries
  over TCP.
- Rate limit per client (later; note it).
- Gauze never forwards queries for `local`, `home.arpa`, RFC 1918 reverse zones
  (`*.in-addr.arpa` for 10/8, 172.16/12, 192.168/16) or single-label names to public upstreams:
  they go to the router (`settings.dhcp.router` or the detected gateway) over plain UDP if known,
  else NXDOMAIN. This keeps local names private and working.

## 5. Settings document

`gauze.config.Settings`, saved as `gauze.json` (pretty JSON). Defaults (`gauze.config.defaults()`):

- Profiles: `kids` (Kids: blocks ads, trackers, malware, scam, adult, gambling, dating,
  violence, drugs, bypass; safe search on; YouTube Strict; bedtime schedule 20:30-07:00 every
  day, InternetOff, disabled until a parent turns it on), `teen` (Teen: ads, trackers, malware,
  scam, adult, gambling, dating, bypass; safe search; YouTube Moderate; school-night schedule
  22:30-06:30 Sun-Thu, disabled), `adults` (Adults: ads, trackers, malware, scam), `devices`
  (Smart devices: ads, trackers, malware, scam).
- `default_profile`: `adults` (new devices are unrestricted-but-protected until a parent assigns
  them; the dashboard highlights unassigned devices).
- Lists (catalog ids, see `gauze.filter.catalog()`): ads+trackers default list (on), malware +
  scam (on), adult / gambling / social category lists (on; they only block for profiles that
  block those tags).
- `log_mode`: `Memory`.

## 6. Dashboard API (gauze.web)

All JSON. Auth: `POST /api/login {password}` sets an `HttpOnly; SameSite=Strict` session cookie;
everything except `/`, static assets, `/api/login`, `/api/setup/*` (only while
`setup_done == false`) and `/api/health` needs it. State-changing calls need the cookie and an
`X-Gauze: 1` header (CSRF guard). Password hash: a slow salted hash (PBKDF2-HMAC-SHA256 from
gauze_tls's sha2/hkdf, 100k iterations, or better if std.crypto has Argon2).

| Method + path | What |
|---|---|
| `GET /api/health` | `{ok, version}` (no auth) |
| `GET /api/status` | protection on/paused, uptime, totals today, qps, cache hit rate, upstream health, list counts, memory, setup_done |
| `GET /api/stats?hours=24` | per-minute or per-10-min buckets (total, blocked), top blocked names, top devices, by-category counts |
| `GET /api/queries?limit=200&device=&blocked=1` | recent queries (respecting log mode) |
| `GET /api/devices` / `PUT /api/devices/:id` | devices with live counts; rename, assign profile, icon |
| `GET /api/profiles` / `PUT /api/profiles/:id` / `POST /api/profiles` / `DELETE` | profiles |
| `POST /api/profiles/:id/pause {minutes}` / `.../resume` | pause a profile ("Dinner's ready") |
| `POST /api/protection {on, pause_minutes}` | house-wide switch |
| `POST /api/allow {name, profile?}` | "This broke, allow it" (adds to profile or global allow) |
| `POST /api/block {name, profile?}` | add a block |
| `GET /api/services` | service table with which profiles block each |
| `GET /api/lists` / `PUT /api/lists` / `POST /api/lists/refresh` | subscriptions |
| `GET /api/settings` / `PUT /api/settings` | upstreams, log mode, block style, password change |
| `GET /api/house?hours=24` | "What is my house sending?": per device: top destinations (registrable domain), queries/hour, cadence (median gap), share blocked, "chattiest while idle" |
| `GET /api/report/week` | weekly parent report data (from daily summaries + today) |
| `GET /api/check?name=` | what each profile would do with a name, and why |
| `GET /api/setup/detect` | this machine's addresses, gateway, whether a test query from the LAN reached us |
| `POST /api/setup/finish {password, profiles..., mode}` | first-run wizard |

## 7. Web interface

Single page app, vanilla HTML/CSS/JS, no framework, no external requests (no CDN fonts),
embedded in the binary (generated `web/assets.blood` from `web/ui/` by `web/ui/embed.py`), gzip
precompressed if cheap. Tone: a household first-aid kit, calm and warm. Not a hacker tool.

- Palette: warm off-white background, soft charcoal text, one gauze-white card style, a calm
  teal/green for "protected", warm amber for "paused", soft red only for genuinely blocked
  danger. Rounded, generous spacing, large touch targets, works on a phone.
- Pages: **Home** (big status: "Your house is protected", today's numbers, pause buttons per
  profile, a 24 h chart), **Family** (profiles as cards with their devices, drag a device onto a
  profile, schedules, categories as friendly toggles with icons, one-click services grid),
  **Devices** (list with live activity sparkline), **Activity** (live query stream with "This
  broke, allow it" per row, filter by device), **House** ("What is my house sending?": a
  per-device bubble/bar view of destinations and how often they check in), **Report** (weekly),
  **Settings** (lists, upstream/privacy, log mode explained in plain English, password), and the
  **Setup wizard** (welcome -> set password -> how to connect: router DNS / takeover / per
  device -> pick who's who -> check it works -> done).
- Charts: inline SVG drawn by small JS functions (no library).

## 8. Platforms, packaging

- Binaries: macOS arm64 (native build), Linux x86_64 and arm64 (musl static via
  `BLOOD_MUSL_SYSROOT`, or GitHub Actions Linux runners). Measure and report sizes.
- `gauze install`: launchd plist (`/Library/LaunchDaemons/dev.gauze.plist`, KeepAlive) on macOS,
  systemd unit (`Restart=always`, `AmbientCapabilities=CAP_NET_BIND_SERVICE`, runs as `gauze`
  user) on Linux. `install.sh` one-liner downloads the right binary from GitHub releases,
  verifies SHA-256, installs, and prints the dashboard URL. Dockerfile (scratch + static binary).
- Fail-safe: service manager restarts within a second; Gauze serves stale cache when upstreams
  fail; the setup guide explains keeping the router as a secondary DNS is a trade-off (devices
  may use it and skip filtering) and recommends not doing it for kids' protection.

## 9. Testing and benchmarks

- Unit tests per package; fuzz the DNS readers (`blood test --fuzz`) and the list parser.
- Integration: `tests/` drive a built binary on `127.0.0.1:5353x` with `dig`, plus SimNet tests
  inside core.
- Benchmarks (`bench/`): dnsperf (installed via Homebrew) cached / uncached / blocked mixes,
  RSS with ~1M domains, startup time to first answer, binary size. Compare with AdGuard Home
  (native macOS binary, run on high ports in a temp dir) and document Pi-hole (Docker is not on
  this Mac; give the method and published figures, clearly labelled).

## 10. Safety (hard rules for every track)

Never change the router, the Mac mini's network/DNS settings or the system resolver. Never run
the DHCP server on the real LAN (loopback / SimNet / isolated only). DNS servers in tests and
benchmarks bind 127.0.0.1 high ports only. Never play audio. Never search the whole home
folder. No secrets or personal details in the repo. Never push to anything but the private repo
`bobgoodson/gauze`; never post anywhere.
