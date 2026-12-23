# Gauze dashboard API (contract between `gauze.web` and `web/ui/`)

Status: v0.1, build day 23 Dec 2026. Owner: the `gauze_web` track. The UI builds against this
file; anything not written here is not promised. Changes are appended to the changelog at the
end.

## General rules

- Everything under `/api/` speaks JSON (`Content-Type: application/json; charset=utf-8`).
  Field names are `snake_case`. Responses are always a JSON **object** at the top level.
- Times: `*_at` / `paused_until` / `first_seen` ... are **Unix seconds** (UTC). Query times are
  `t_ms`, **Unix milliseconds**. The server's clock is given in `/api/status` (`now`) so the UI
  can count down pauses without trusting the browser's clock. `utc_offset_min` (also in
  `/api/status`) is the house's local offset; local time = `now + utc_offset_min * 60`.
- Times of day are minutes after local midnight (`0..1439`), days of the week a 7-bit mask:
  Monday = 1, Tuesday = 2, Wednesday = 4, Thursday = 8, Friday = 16, Saturday = 32, Sunday = 64
  (127 = every day).
- Ids: profile ids are short slugs (`kids`, `teen`, `adults`, `devices`, or a slug of a new
  profile's name: `a-z 0-9 -`, 1..32 chars). Device ids are a MAC (`aa:bb:cc:dd:ee:ff`) or
  `ip:<address>`; **percent-encode them in paths** (`encodeURIComponent`).
- Categories are named by id (never by bit number):

  | id | name (for display) |
  |---|---|
  | `ads` | Adverts |
  | `trackers` | Trackers |
  | `malware` | Malware |
  | `scam` | Scams and phishing |
  | `adult` | Adult content |
  | `gambling` | Gambling |
  | `social` | Social media |
  | `gaming` | Games |
  | `dating` | Dating |
  | `violence` | Violence |
  | `drugs` | Drugs |
  | `piracy` | Piracy |
  | `video` | Video streaming |
  | `bypass` | Filter workarounds |

  `GET /api/profiles` returns this table (`categories`) so the UI need not hard-code names.
- Services (TikTok, YouTube, Roblox...) are named by their id from `GET /api/services`.
- **No raw tag masks, ever.** Internally a profile's blocks are a 64-bit mask whose service and
  user bits exceed 2^53, which JavaScript numbers can't hold exactly. The API therefore only
  ever sends and accepts named lists (`"categories": ["adult"]`, `"services": ["tiktok"]`).
  Every other integer in the API is below 2^53.
- Request bodies: JSON object, at most 1 MiB, `Content-Type` should be `application/json` (not
  enforced). Unknown fields are ignored. In `PUT` bodies a **missing field keeps its current
  value** (partial update); a present field replaces it.
- Errors: any non-2xx status has the body `{"error": "plain English message"}`, written so it can
  be shown to a parent as-is ("That doesn't look like a website name."). Some validation errors
  add `"field": "<name>"` to say which input is wrong.

  | Status | When |
  |---|---|
  | 400 | malformed JSON, missing/invalid field |
  | 401 | not signed in (or session expired) |
  | 401 | also: a body over 4 KiB without a valid session (refused before it is read) |
  | 403 | missing `X-Gauze: 1` header on a state-changing call; setup already finished |
  | 404 | unknown path, unknown profile/device id |
  | 405 | wrong method (an `Allow` header lists the right ones) |
  | 409 | conflict (e.g. deleting the last profile), or the settings kept changing at the same moment (retry) |
  | 413 | body over 1 MiB |
  | 421 | the `Host` header isn't this box (DNS rebinding guard, see Security) |
  | 429 | too many sign-in or setup-code attempts (`Retry-After` header, seconds) |
  | 500 | a bug; message says so |

## Auth and CSRF

- `POST /api/login {"password": "..."}` -> `200 {"ok": true}` and
  `Set-Cookie: gauze_session=<64 hex>; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`.
  Wrong password: `401 {"error": "That password isn't right."}`. Limits are **per client
  address**: at most 5 attempts a minute, and after 5 wrong passwords in a row that address
  waits 1 minute, then 2, 4, ... up to an hour (`429` with `Retry-After`, seconds). A right
  password resets it. Other addresses are unaffected, so a child guessing on a tablet can't
  lock a parent out.
- `POST /api/logout` -> `200 {"ok": true}`, clears the cookie (`Max-Age=0`).
- Sessions live in memory: restarting Gauze signs everyone out (the UI shows the sign-in page
  on any `401`).
- **No auth:** `GET /` and static assets, `GET /api/health`, `POST /api/login`,
  `GET /api/status` *only the fields `setup_done` and `version`* when signed out (see below),
  and `/api/setup/*` **only while setup is not finished, or after `gauze reset-password`**
  (otherwise they answer `403`).
- **Everything else** needs the cookie, else `401 {"error": "Please sign in."}`.
- **CSRF:** every `POST`, `PUT`, `DELETE` (including login, logout and setup) must send the
  header `X-Gauze: 1`, else `403 {"error": "Missing X-Gauze header."}`. The UI's fetch wrapper
  should always add it. Browsers can't add custom headers cross-site without CORS, and Gauze
  sends no CORS headers.
- The UI's boot sequence: `GET /api/status`. If `setup_done` is false -> wizard (after a
  password reset `password_reset` is true and only the wizard's password is used). Else if the
  response has `"signed_in": false` -> sign-in page. Else -> Home.

## Endpoints

### `GET /api/health` (no auth)
```json
{"ok": true, "version": "0.1.0"}
```

### `GET /api/status`
Signed out (or before setup): `{"setup_done": false, "password_reset": false, "signed_in": false, "version": "0.1.0"}`.
After `gauze reset-password`: `setup_done` false, `password_reset` true (old sessions stop
working at once).
Signed in:
```json
{
  "setup_done": true,
  "signed_in": true,
  "version": "0.1.0",
  "now": 1798012800,
  "utc_offset_min": 0,
  "protection": "on",
  "paused_until": 0,
  "uptime_secs": 86400,
  "today": {"queries": 18234, "blocked": 2311, "cached": 9120, "blocked_share": 0.127},
  "qps": 1.4,
  "cache_hit_rate": 0.5,
  "avg_latency_ms": 12.5,
  "upstreams": [
    {"name": "Cloudflare", "kind": "tls", "addr": "1.1.1.1:853", "healthy": true, "error": ""},
    {"name": "Quad9", "kind": "tls", "addr": "9.9.9.9:853", "healthy": false, "error": "timed out"}
  ],
  "lists": {"enabled": 4, "total": 5, "entries": 412339, "updating": false},
  "memory_bytes": 9123456,
  "devices": 14,
  "unassigned_devices": 3,
  "log_mode": "memory",
  "local_name": "gauze.home",
  "profiles": [
    {"id": "kids", "name": "Kids", "state": "open", "paused_until": 0, "schedule": ""}
  ],
  "warnings": []
}
```
- `protection`: `"on"`, `"paused"` (house-wide pause, see `paused_until`) or `"off"`.
- `today` counts since local midnight (or since start, if Gauze started today).
- `qps`: average over the last minute. `cache_hit_rate`: 0..1 since start.
- `profiles[].state`: `"open"` (normal filtering), `"paused"` (internet paused by a parent,
  until `paused_until`), `"schedule"` (an internet-off schedule is on now; `schedule` is its
  name, e.g. "Bedtime"), `"unfiltered"` (filtering turned off for this profile).
- `memory_bytes` is approximate (the block index plus recent-query buffer).
- `warnings`: plain-English problems for the Home page, e.g. "Takeover mode: another DHCP
  server is answering (192.168.1.254) ...". Empty when all is well. Takeover-mode messages all
  start with `Takeover mode: `.

### `GET /api/stats?hours=24`
`hours` 1..24 (default 24). Buckets are 1 minute when `hours <= 2`, else 10 minutes. Oldest
first; `t` is the bucket start (Unix seconds).
```json
{
  "hours": 24,
  "bucket_secs": 600,
  "buckets": [{"t": 1797926400, "total": 120, "blocked": 14}],
  "top_blocked": [{"name": "doubleclick.net", "count": 412, "category": "ads"}],
  "top_devices": [{"id": "aa:bb:cc:dd:ee:ff", "name": "Kid's iPad", "queries": 3001, "blocked": 410}],
  "categories": [{"id": "ads", "name": "Adverts", "blocked": 1630}]
}
```
`top_blocked` is empty in log mode `off`. `category` is `""` when the block was not a category
(user block, schedule...).

### `GET /api/queries?limit=200&after=<t_ms>&device=<id>&blocked=1`
Recent queries, newest **first**. `limit` 1..1000 (default 200). `after`: only queries with
`t_ms > after` (use the previous response's `newest_ms` to poll every 2 s). `device`: one
device id. `blocked=1`: only blocked/rewritten.
```json
{
  "log_mode": "memory",
  "newest_ms": 1798012800123,
  "queries": [
    {
      "t_ms": 1798012800123,
      "device_id": "aa:bb:cc:dd:ee:ff",
      "device_name": "Kid's iPad",
      "client": "192.168.1.23",
      "name": "ads.example.com",
      "type": "A",
      "outcome": "blocked",
      "blocked": true,
      "reason": "Blocked: adverts",
      "reason_code": "tag:ads",
      "profile": "kids",
      "latency_us": 85
    }
  ]
}
```
- `outcome`: `forwarded`, `cached`, `blocked`, `rewritten`, `local`, `failed`.
- `reason_code`: `""`, `tag:<category id>`, `service:<service id>`, `user_block`,
  `schedule`, `paused`, `bypass`, `safe_search`, `allowed`, `protection_off`,
  `list_exception`. `reason` is the plain-English sentence ("Blocked: adult content",
  "Bedtime (8:30pm–7am)", "Paused by a parent until 7:15pm"); `""` for ordinary queries.
- In log mode `off` the list is always empty; in `anonymous` `client`, `device_id` and
  `device_name` are `""`.

Live updates: poll `GET /api/queries?after=<newest_ms>` every 2 s. (`GET /api/stream`,
Server-Sent Events, is reserved for later and answers 404 today.)

### `GET /api/devices`
Every device in settings plus every client seen since start that isn't in settings (those have
`"known": false`, id `ip:<address>`, `profile` = the default profile).
```json
{
  "default_profile": "adults",
  "devices": [
    {
      "id": "aa:bb:cc:dd:ee:ff",
      "name": "Kid's iPad",
      "mac": "aa:bb:cc:dd:ee:ff",
      "ips": ["192.168.1.23"],
      "profile": "kids",
      "icon": "tablet",
      "known": true,
      "assigned": true,
      "first_seen": 1797000000,
      "last_seen": 1798012790,
      "queries": 3001,
      "blocked": 410,
      "activity": [0, 3, 12]
    }
  ]
}
```
- `assigned`: a parent chose its profile (false = on the default profile by default; the UI
  highlights these).
- `activity`: 144 numbers, queries per 10 minutes over the last 24 h, oldest first.
- `icon`: free text from a small set the UI owns (`phone`, `tablet`, `laptop`, `tv`, `console`,
  `speaker`, `camera`, `watch`, `router`, `other`); server only checks `a-z-`, <= 16 chars.

### `PUT /api/devices/:id`
Body (all optional): `{"name": "Kid's iPad", "profile": "kids", "icon": "tablet"}`.
Unknown-but-seen devices (`ip:...`) are added to settings. Returns the device object as above.
Errors: `404` unknown device (never seen and not in settings), `400` unknown profile, name empty
or over 64 chars.

### `DELETE /api/devices/:id`
Forgets a device (it reappears as unknown if it asks again). `200 {"ok": true}`.

### `GET /api/profiles`
```json
{
  "default_profile": "adults",
  "categories": [{"id": "ads", "name": "Adverts"}],
  "profiles": [
    {
      "id": "kids",
      "name": "Kids",
      "kind": "kids",
      "categories": ["ads", "trackers", "malware", "scam", "adult", "gambling", "dating", "violence", "drugs", "bypass"],
      "services": ["tiktok"],
      "safe_search": true,
      "youtube": "strict",
      "block_bypass": true,
      "schedules": [
        {"id": "bedtime", "name": "Bedtime", "enabled": false, "days": 127, "start_min": 1230, "end_min": 420, "action": "internet_off", "categories": []}
      ],
      "allow": ["school.example.org"],
      "block": [],
      "paused_until": 0,
      "disabled_until": 0,
      "state": "open",
      "devices": ["aa:bb:cc:dd:ee:ff"]
    }
  ]
}
```
- `kind`: `kids`, `teen`, `adults`, `devices`, `custom`.
- `youtube`: `off`, `moderate`, `strict`.
- schedule `action`: `internet_off` or `block_categories` (adds `categories` while on). A
  schedule whose `end_min < start_min` runs over midnight (starts on the days in `days`).
- `state` as in `/api/status`. `devices`: ids on this profile (including unassigned ones when
  this is the default profile).

### `PUT /api/profiles/:id`
Partial update with any of: `name`, `kind`, `categories`, `services`, `safe_search`, `youtube`,
`block_bypass`, `schedules` (whole array replaced; each needs `name`, `days`, `start_min`,
`end_min`; missing `id` gets one), `allow`, `block` (whole arrays; names validated),
`disabled_until`. Returns the profile object. `400` on bad values with `field`.

### `POST /api/profiles`
`{"name": "Grandparents", "copy_from": "adults"}` (`copy_from` optional; default an empty custom
profile blocking ads, trackers, malware, scam). Returns `201` + profile object (id = slug of
name, made unique with `-2`, `-3`...).

### `DELETE /api/profiles/:id`
Devices on it move to the default profile. `409` for the default profile or the last profile.
`200 {"ok": true}`.

### `POST /api/profiles/:id/pause`
`{"minutes": 30}` (1..1440) -> profile object with `state: "paused"`. ("Dinner's ready".)

### `POST /api/profiles/:id/resume`
`{}` -> profile object; clears `paused_until` (and `disabled_until`).

### `POST /api/protection`
`{"on": false}` turns filtering off for the whole house until turned on again;
`{"on": false, "pause_minutes": 15}` turns it off for 15 minutes (1..1440), then it comes back
by itself (`protection: "paused"`); `{"on": true}` turns it on and clears any pause.
Returns `{"protection": "on"|"paused"|"off", "paused_until": 0}`.

### `POST /api/allow` and `POST /api/block`
`{"name": "example.com", "profile": "kids"}`. `profile` omitted or `""` = everyone (global
list). The name may be a URL or have a trailing dot; the server reduces it to a host name and
validates it (`400 {"error": "That doesn't look like a website name.", "field": "name"}`).
Allowing removes the name from the same scope's block list and vice versa. Matches the name
and everything under it.
```json
{"ok": true, "name": "example.com", "profile": "kids", "list": "allow"}
```

### `POST /api/unallow` and `POST /api/unblock`
Same body; removes the name from that scope's list. Same reply (`404` if it wasn't there).

### `GET /api/services`
```json
{
  "services": [
    {"id": "tiktok", "name": "TikTok", "domains": 12, "blocked_by": ["kids", "teen"]}
  ]
}
```
To block or unblock a service for a profile, `PUT /api/profiles/:id` with the new `services`
array.

### `GET /api/lists`
```json
{
  "entries": 412339,
  "updating": false,
  "lists": [
    {
      "id": "hagezi-pro",
      "name": "Ads and trackers",
      "url": "https://...",
      "enabled": true,
      "categories": ["ads", "trackers"],
      "custom": false,
      "updated": 1797990000,
      "entries": 160233,
      "last_error": "",
      "description": "Blocks adverts and tracking for everyone."
    }
  ],
  "catalog": [
    {"id": "hagezi-pro", "name": "Ads and trackers", "categories": ["ads", "trackers"], "default_on": true, "subscribed": true, "description": "..."}
  ]
}
```

### `PUT /api/lists`
`{"lists": [{"id": "hagezi-pro", "enabled": false}, {"name": "My school list", "url": "https://example.org/list.txt", "categories": ["social"]}]}`
Replaces the subscription set with exactly these entries, in order. Entries with an `id` from
the catalog take name/url/categories from the catalog (only `enabled` is read). Others are
custom: need `name` (1..64) and an `http://` or `https://` `url`; `categories` default to
`["ads"]`; `id` is kept if given (must match an existing custom list) else made from the name.
Marks lists for rebuilding. Returns the same shape as `GET /api/lists`.

### `POST /api/lists/refresh`
`{}` -> `202 {"ok": true}`; the app downloads and rebuilds in the background (`updating` true in
`/api/lists` / `/api/status` while it runs).

### `GET /api/settings`
```json
{
  "upstreams": [{"name": "Cloudflare", "kind": "tls", "addr": "1.1.1.1:853", "host": "cloudflare-dns.com", "path": "/dns-query"}],
  "log_mode": "memory",
  "log_days": 7,
  "block_style": "nxdomain",
  "blocked_ttl": 60,
  "cache_entries": 20000,
  "default_profile": "adults",
  "local_name": "gauze.home",
  "dns_listen": ["0.0.0.0:53"],
  "web_listen": "0.0.0.0:80",
  "timezone": "Europe/London",
  "weekly_report": true,
  "allow": [],
  "block": [],
  "dhcp": {"enabled": false, "interface": "", "range_start": "", "range_end": "", "netmask": "255.255.255.0", "router": "", "lease_secs": 3600, "domain": "home", "statics": []}
}
```
- upstream `kind`: `plain`, `tls`, `https`. `log_mode`: `off`, `memory`, `anonymous`, `full`.
- `block_style`: `nxdomain` ("site doesn't exist") or `zero` (answers 0.0.0.0 / ::).
- The password hash is never returned.

### `PUT /api/settings`
Partial update with any field of `GET /api/settings`. Validated as a whole (the same checks as
loading `gauze.json`); on failure `400 {"error": "<first problem>", "problems": ["...", "..."]}`
and nothing changes. Returns the new settings object. Changing `dns_listen` / `web_listen` takes
effect after a restart (the reply adds `"restart_needed": true`).

- `dhcp` (takeover mode): changes apply without a restart. Gauze stops serving within a few
  seconds when `enabled` goes false and restarts its DHCP server when any other `dhcp` field
  changes. `statics` (reservations, `[{"mac", "ip", "name"}]`) are applied live; use the
  `/api/dhcp/static` endpoints to edit them one at a time.

### `GET /api/dhcp/static`
`{"statics": [{"mac": "aa:bb:cc:dd:ee:ff", "ip": "192.168.1.60", "name": "Printer"}]}`:
takeover-mode reservations (this device always gets this address).

### `POST /api/dhcp/static`
`{"mac": "AA-BB-CC-DD-EE-FF", "ip": "192.168.1.60", "name": "Printer"}` (name optional, up to
64 characters). Adds a reservation, or replaces the one for that MAC. The MAC may use `:` or
`-` and any case; it's stored lower case with colons. Returns the list as `GET`. `400` with
`field` `mac`, `ip` or `name` for bad input, and `400` with `problems` when the settings checks
refuse it (address reserved twice, the router's address, or not on the network being handed
out while takeover is on). Works while takeover is off too (saved for later).

### `DELETE /api/dhcp/static/:mac`
Removes that device's reservation (MAC in either form). Returns the list; `404` if there's none.
The device keeps its address until its lease runs out, as an ordinary lease.

### `POST /api/password`
`{"current": "old", "new": "new password"}` -> `200 {"ok": true}`; all other sessions are signed
out, this one stays. New password: 8..256 characters. Wrong current: `403`.

### `GET /api/house?hours=24`
"What is my house sending?" `hours` 1..24 (default 24). Based on the queries Gauze still holds
in memory (the last few thousand), plus per-device counters; `coverage_from` says how far back
the detail goes.
```json
{
  "hours": 24,
  "coverage_from": 1797990000,
  "night": {"start_min": 60, "end_min": 360},
  "devices": [
    {
      "id": "aa:bb:cc:dd:ee:ff",
      "name": "Living room TV",
      "profile": "devices",
      "queries": 4200,
      "per_hour": 175.0,
      "blocked_share": 0.31,
      "destinations": [
        {"domain": "samsungcloud.com", "queries": 1210, "share": 0.29, "blocked": 0, "cadence_secs": 300, "names": ["log.samsungcloud.com", "api.samsungcloud.com"]}
      ],
      "night_queries": 620,
      "night_top": [{"domain": "samsungcloud.com", "queries": 400}]
    }
  ]
}
```
- `domain` is the registrable domain (`api.bbc.co.uk` -> `bbc.co.uk`).
- `cadence_secs`: median gap between queries to that destination ("checks in every 5
  minutes"); `0` when there are fewer than 3 queries.
- `night_*`: queries between 01:00 and 06:00 local time ("while nobody's using it").
- Devices sorted by `queries`, destinations by `queries` (top 10 each). Empty `devices` in log
  mode `off`.

### `GET /api/report/week`
Weekly parent report from the daily summaries the app keeps on disk (counts only, no names
unless logging keeps them) plus today.
```json
{
  "from": "2026-12-17",
  "to": "2026-12-23",
  "days": [
    {"date": "2026-12-17", "queries": 30120, "blocked": 4011, "bypass_attempts": 2}
  ],
  "totals": {"queries": 210000, "blocked": 28000, "bypass_attempts": 9, "blocked_share": 0.133},
  "categories": [{"id": "ads", "name": "Adverts", "blocked": 20000}],
  "devices": [
    {"id": "aa:bb:cc:dd:ee:ff", "name": "Kid's iPad", "profile": "kids", "queries": 21000, "blocked": 3000, "bypass_attempts": 2, "active_hours": 31.5, "late_nights": 1}
  ],
  "top_blocked": ["doubleclick.net"],
  "highlights": ["Gauze blocked 28,000 requests this week, 13% of the total.", "Kid's iPad tried to get round the filter 2 times."]
}
```
- `days` oldest first, up to 7 (fewer in Gauze's first week).
- `devices[].hours_of_week`: 168 numbers, Monday 00:00 local first: how many of that hour's
  six 10-minute slots had any query, summed over the report's days (0..6 per hour per week).
- `active_hours`: 10-minute slots with any query, in hours. `late_nights`: days with activity
  between 23:00 and 05:00.
- `highlights`: ready-to-show plain-English sentences.

### `GET /api/check?name=example.com`
What each profile would do with a name right now, and why.
```json
{
  "name": "example.com",
  "categories": ["ads"],
  "services": [],
  "results": [
    {"profile": "kids", "profile_name": "Kids", "action": "block", "reason": "Blocked: adverts", "reason_code": "tag:ads", "target": ""},
    {"profile": "adults", "profile_name": "Adults", "action": "allow", "reason": "Allowed", "reason_code": "", "target": ""}
  ]
}
```
`action`: `allow`, `block` (includes "answered with no records"), `rewrite` (safe search;
`target` is the safe host), `local`. `reason` is always a sentence ("Allowed", "Blocked: ads").
`400` for a bad name.

### `GET /api/setup/detect` (no auth while setup is open)
```json
{
  "setup_code_required": true,
  "devices": [{"id": "ip:192.168.1.23", "name": "", "ips": ["192.168.1.23"]}],
  "addresses": ["192.168.1.40"],
  "primary": "192.168.1.40",
  "gateway_guess": "192.168.1.1",
  "dashboard_url": "http://gauze.home/",
  "dns_reached": true,
  "dns_detail": "Gauze answered a test question on 192.168.1.40 in 2 ms."
}
```
- `setup_code_required`: whether `setup/finish` needs `setup_code` from this browser (false
  on the Gauze machine itself, or when the app set no code).
- `devices`: clients seen so far (first-time setup only; `[]` after a password reset), for the
  who's-who step. Not including Gauze's own loopback checks.
- The DNS self-test waits at most 200 ms.
- `dns_reached`: Gauze sent a DNS query to its own DNS listener on the LAN address and got an
  answer. `false` with a plain `dns_detail` if not ("Gauze didn't answer on 192.168.1.40:53.
  Is another DNS program running?").

### `POST /api/setup/finish` (no auth while setup is open)
```json
{
  "password": "at least 8 chars",
  "setup_code": "482913",
  "mode": "router",
  "profiles": {"kids": {"enabled": true}, "teen": {"enabled": false}},
  "devices": [{"id": "ip:192.168.1.23", "name": "Kid's iPad", "profile": "kids"}],
  "bedtime": {"enabled": true, "start_min": 1230, "end_min": 420}
}
```
- `setup_code`: the 6 digits the app printed where Gauze started (also `gauze status`);
  spaces are ignored. Missing or wrong: `400 {"error": ..., "field": "setup_code"}`; repeated
  wrong codes are rate limited like sign-in (`429`). Not needed from the Gauze machine itself
  (loopback).
- After `gauze reset-password` only `password` (and `setup_code`) are used; every existing
  session ends and the reply signs this browser in.
- Only these fields are read: listen addresses, upstreams and other settings can't be set
  through setup (`dhcp` is read only with `mode: takeover`, and only the DHCP part).
- `devices[].id` must be a device id from `detect` (`ip:<a valid IP address>`).
- `mode`: `router` (parent points the router's DNS at Gauze), `takeover` (Gauze's DHCP; needs
  `dhcp` object as in settings), `devices` (set DNS on each device). Recorded; only `takeover`
  changes settings (enables DHCP).
- `profiles` (optional): which starter profiles to keep (`enabled: false` removes it unless a
  device uses it).
- `devices` (optional): initial assignments, as `PUT /api/devices/:id`.
- `bedtime` (optional): turns the Kids bedtime schedule on with these times.
Reply: `200 {"ok": true}` and a session cookie (the parent is signed in). Afterwards every
`/api/setup/*` call answers `403 {"error": "Setup is already finished."}`.

### `POST /api/forget`
"Forget history": clears the recent-query list, waiting log lines and every most-asked /
most-blocked name list in memory, and the app then deletes the query log on disk. Counts,
devices and settings stay. `200 {"ok": true}`.

## Security

- **Host check (DNS rebinding):** requests must carry a `Host` that names this box: an IP
  literal (optionally with a port), `localhost`, `gauze.home`, Gauze's `local_name`, or
  `local_name.<dhcp.domain>`. Anything else gets `421`; an HTTP/1.1 request without exactly one
  `Host` gets `400`.
- **Client addresses:** the server learns each connection's peer address with `getpeername`
  from the tiny `gauze_peer` package (`peer/`), whose manifest grants FFI for exactly that one
  symbol (`ffi: Ffi { symbols: ["getpeername"] }`). `gauze_web` itself has no `ffi` field and
  no filesystem; it reaches `getpeername` only through `gauze_peer`, which the app wires in
  `main` (`provide { gauze.peer.PeerSys }`).
- **Connections:** at most 128 (a new one beyond that pushes out the longest-idle one) and 16
  per address. 5 seconds to send a whole request (from connecting, or from a request's first
  byte); 30 seconds idle keep-alive or without write progress. Heads 8 KiB, bodies 1 MiB, and
  bodies over 4 KiB only with a valid session.
- **Pipelining:** at most 16 requests are answered per read and none while 64 KiB of replies
  wait to be sent.
- **Setup:** needs the one-time setup code from the network (see above). Pauses and
  `disabled_until` can be at most 7 days ahead. Settings edits are parsed and checked outside
  the server's lock and swapped in only if nothing changed meanwhile.
- **Untrusted text:** device names, website names and list names come from the network. The UI
  must render them with `textContent` only, never `innerHTML`.

## Static files

- `GET /` and `GET /index.html`: the app (`Cache-Control: no-cache`).
- Other assets by path, from `gauze.web.asset(path)`. File names containing a content hash
  (`app.3f9a1c.js`) get `Cache-Control: public, max-age=31536000, immutable`; others
  `no-cache`. Unknown paths that don't start with `/api/` get `index.html` (client-side
  routing with `#/` hashes is preferred, so this is a fallback).
- Every response carries: `Content-Security-Policy: default-src 'self'; img-src 'self' data:;
  style-src 'self'; frame-ancestors 'none'`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`. So: **no inline `<script>`
  or `style=""` attributes or `<style>` blocks**; put JS and CSS in files. (Setting
  `element.style.x` from JS is fine.)

## Changelog
- v0.1 (23 Dec 2026): first contract.
- v0.2 (23 Dec 2026): pause is `{"on": false, "pause_minutes": n}`; reason codes
  `protection_off`, `list_exception`; note on never sending raw tag masks. `/api/status`
  `today` counts from local midnight or from when Gauze started, whichever is later.
- v0.3 (23 Dec 2026): security pass. `Host` allowlist (`421`); per-address sign-in limits
  with growing back-off; `setup_code` in `setup/finish` (`field: "setup_code"` on error),
  `setup_code_required` and `devices` in `setup/detect`; setup reopens after
  `gauze reset-password` (`password_reset` in `/api/status`); `POST /api/forget`;
  `hours_of_week` in the weekly report; 401 for bodies over 4 KiB without a session; 409 when
  settings change at the same moment; Security section.
- v0.4 (23 Dec 2026): `warnings` in `/api/status`; `dhcp.statics` in settings;
  `GET`/`POST /api/dhcp/static`, `DELETE /api/dhcp/static/:mac`; DHCP changes apply live.
