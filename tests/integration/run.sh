#!/bin/sh
# tests/integration/run.sh: drive a built gauze binary end to end with dig, curl and python.
#
#   tests/integration/run.sh [--bin PATH] [--offline] [--keep]
#
#   --bin PATH   the gauze binary (default: build one with `blood build gauze.main`)
#   --offline    skip checks that need the real upstream resolvers (allowed names resolving)
#   --keep       leave the temp data folder and log in place
#
# Gauze runs with a temporary --data folder on 127.0.0.1:53545 (DNS, UDP+TCP) and
# 127.0.0.1:53585 (dashboard). Never port 53 or 80, never the LAN.
#
# How settings are prepared: Gauze is started once on the empty folder with --no-filter (so it
# downloads no lists), stopped, and whatever gauze.json it left is patched with python (listen
# addresses, a tiny local blocklist, the Kids profile as the default so safe search and bypass
# blocking apply, DoT upstreams if none). If it wrote none, a minimal document is used instead.
set -u

here=$(cd "$(dirname "$0")/../.." && pwd)
export PATH="$HOME/.local/blood-0.0.19:$PATH"
bin=
offline=0
keep=0
while [ $# -gt 0 ]; do
    case $1 in
        --bin) bin=$2; shift ;;
        --offline) offline=1 ;;
        --keep) keep=1 ;;
        *) echo "usage: tests/integration/run.sh [--bin PATH] [--offline] [--keep]" >&2; exit 2 ;;
    esac
    shift
done

DNS=53545
WEB=53585
base=${TMPDIR:-/tmp}
work=$(mktemp -d "${base%/}/gauze-it.XXXXXX")
data=$work/data
mkdir -p "$data" "$work/home"
pid=
stop() { [ -n "$pid" ] && kill "$pid" 2>/dev/null && wait "$pid" 2>/dev/null; pid=; }
finish() { stop; if [ $keep = 1 ]; then echo "kept $work"; else rm -rf "$work"; fi; }
trap finish EXIT INT TERM

if [ -z "$bin" ]; then
    bin=$work/gauze
    (cd "$here" && blood build gauze.main -o "$bin" >/dev/null) || { echo "build failed" >&2; exit 1; }
fi
[ -x "$bin" ] || { echo "no gauze binary at $bin" >&2; exit 1; }

start() { # extra gauze run flags
    # HOME points into the temp folder too, so nothing can land in the real home folder even if
    # a build ignored --data.
    HOME=$work/home XDG_DATA_HOME=$work/home/.local/share "$bin" run --data "$data" --dns "127.0.0.1:$DNS" --web "127.0.0.1:$WEB" "$@" >> "$work/gauze.log" 2>&1 &
    pid=$!
}
dns_up() { # wait until a UDP answer comes back
    python3 "$here/bench/dnsload.py" ready --server "127.0.0.1:$DNS" --name gauze-it.test --timeout "${1:-30}" >/dev/null 2>&1
}

# --- 1. defaults, then patch -----------------------------------------------------------------
start --no-filter
i=0
while [ $i -lt 30 ] && [ ! -s "$data/gauze.json" ]; do sleep 0.1; i=$((i + 1)); done
sleep 0.3
stop

mkdir -p "$data/lists"
# Real, publicly resolvable names, so NXDOMAIN can only come from Gauze's own blocking (a made-up
# name would get NXDOMAIN from the upstream too). example.com stays allowed as the control.
printf '%s\n' "# integration test list" example.net "||example.org^" "0.0.0.0 www.iana.org" > "$data/lists/it.txt"
python3 - "$data/gauze.json" "$DNS" "$WEB" <<'EOF'
import json, os, sys, time
path, dns, web = sys.argv[1], sys.argv[2], sys.argv[3]
try:
    s = json.load(open(path))
except Exception:
    s = {"version": 1}
s["setup_done"] = True
s["protection"] = True
s["dns_listen"] = ["127.0.0.1:" + dns]
s["web_listen"] = "127.0.0.1:" + web
s["block_style"] = "nxdomain"
s["log_mode"] = "Memory"
s["lists"] = [{"id": "it", "name": "integration", "url": "https://example.invalid/it.txt",
               "enabled": True, "tags": 1, "updated": int(time.time()), "entries": 3}]
s["block"] = ["neverssl.com"]
if not s.get("upstreams"):
    s["upstreams"] = [
        {"name": "Cloudflare", "kind": "Tls", "addr": "1.1.1.1:853", "host": "cloudflare-dns.com"},
        {"name": "Quad9", "kind": "Tls", "addr": "9.9.9.9:853", "host": "dns.quad9.net"},
    ]
# Kids rules for every device: ads blocked, safe search, YouTube Strict, bypass blocking.
profiles = s.get("profiles") or []
kids = next((p for p in profiles if p.get("id") == "kids"), None)
if kids is None:
    kids = {"id": "kids", "name": "Kids", "kind": "Kids", "block_tags": 1}
    profiles.append(kids)
kids.update({"safe_search": True, "youtube": "Strict", "block_bypass": True,
             "paused_until": 0, "disabled_until": 0, "schedules": []})
kids["block_tags"] = int(kids.get("block_tags", 0)) | 1
s["profiles"] = profiles
s["default_profile"] = "kids"
tmp = path + ".tmp"
with open(tmp, "w") as f:
    json.dump(s, f, indent=2)
os.replace(tmp, path)
EOF

start
if ! dns_up 30; then
    echo "FAIL: gauze did not answer DNS on 127.0.0.1:$DNS within 30 s"; tail -n 30 "$work/gauze.log"; exit 1
fi

# --- 2. checks -------------------------------------------------------------------------------
pass=0; fail=0; skip=0
ok() { pass=$((pass + 1)); printf '  ok    %s\n' "$1"; }
no() { fail=$((fail + 1)); printf '  FAIL  %s\n        %s\n' "$1" "$2"; }
sk() { skip=$((skip + 1)); printf '  skip  %s (%s)\n' "$1" "$2"; }

d() { dig +tries=1 +time=3 -p "$DNS" @127.0.0.1 "$@" 2>&1; }
status_of() { printf '%s' "$1" | sed -n 's/.*status: \([A-Z]*\).*/\1/p' | head -n 1; }

expect_status() { # label want dig-args...
    label=$1 want=$2; shift 2
    out=$(d "$@")
    got=$(status_of "$out")
    [ "$got" = "$want" ] && ok "$label ($want)" || no "$label" "expected $want, got ${got:-no answer}: dig $*"
}
expect_answer() { # label pattern dig-args...
    label=$1 pat=$2; shift 2
    out=$(d "$@")
    printf '%s' "$out" | grep -A20 'ANSWER SECTION' | grep -qiE "$pat" && ok "$label" ||
        no "$label" "no answer matching /$pat/ ($(status_of "$out")): dig $*"
}
alive() { kill -0 "$pid" 2>/dev/null; }

echo "Gauze integration test: $bin"
echo "  data $data, DNS 127.0.0.1:$DNS, web 127.0.0.1:$WEB"
echo

echo "Blocking"
expect_status "listed name is blocked" NXDOMAIN example.net A
expect_status "subdomain of an adblock-syntax entry is blocked" NXDOMAIN www.example.org A
expect_status "hosts-file entry is blocked" NXDOMAIN www.iana.org A
expect_status "user block list entry is blocked" NXDOMAIN neverssl.com A
expect_status "blocked over TCP too" NXDOMAIN +tcp example.net A
expect_status "AAAA for a blocked name" NXDOMAIN example.net AAAA

echo "Workaround blocking (Kids)"
expect_status "Firefox canary use-application-dns.net" NXDOMAIN use-application-dns.net A
expect_status "iCloud Private Relay mask.icloud.com" NXDOMAIN mask.icloud.com A
expect_status "DDR _dns.resolver.arpa gives no data" NOERROR _dns.resolver.arpa SVCB
out=$(d _dns.resolver.arpa SVCB)
printf '%s' "$out" | grep -q 'ANSWER: 0' && ok "DDR answer is empty (NODATA)" || no "DDR answer is empty (NODATA)" "$(printf '%s' "$out" | grep -m1 'ANSWER:')"
expect_status "DoH resolver name dns.google" NXDOMAIN dns.google A

echo "Safe search (Kids)"
expect_answer "Google -> forcesafesearch.google.com" 'forcesafesearch\.google\.com' www.google.com A
expect_answer "Google ccTLD -> forcesafesearch" 'forcesafesearch\.google\.com' www.google.co.uk A
expect_answer "YouTube Strict -> restrict.youtube.com" 'restrict\.youtube\.com' www.youtube.com A
expect_answer "Bing -> strict.bing.com" 'strict\.bing\.com' www.bing.com A
expect_answer "DuckDuckGo -> safe.duckduckgo.com" 'safe\.duckduckgo\.com' duckduckgo.com A

echo "Local and odd queries"
expect_answer "gauze.home always resolves" 'gauze\.home\..*IN[[:space:]]+A' gauze.home A
expect_status "ANY is refused politely (RFC 8482)" NOERROR example.com ANY
out=$(d example.com ANY)
printf '%s' "$out" | grep -A3 'ANSWER SECTION' | grep -q HINFO && ok "ANY answered with HINFO" || no "ANY answered with HINFO" "$(printf '%s' "$out" | grep -m1 status)"
expect_status "class CH other than version.bind is refused" REFUSED -c CH hostname.bind TXT
expect_status "single-label name never leaves the house" NXDOMAIN printer A
expect_status "home.arpa stays local" NXDOMAIN nas.home.arpa A

if [ $offline = 1 ]; then
    sk "allowed name resolves through the upstream" "--offline"
    sk "allowed name over TCP" "--offline"
else
    expect_answer "allowed name resolves through the upstream" 'IN[[:space:]]+A[[:space:]]+[0-9]' example.com A
    expect_answer "allowed name over TCP" 'IN[[:space:]]+A[[:space:]]+[0-9]' +tcp example.com A
    expect_answer "second ask comes from the cache" 'IN[[:space:]]+A[[:space:]]+[0-9]' example.com A
fi

echo "Hostile input"
g=$(python3 "$here/bench/dnsload.py" garbage --server "127.0.0.1:$DNS" --count 3000 2>&1)
alive && ok "3,000 malformed UDP packets: still running ($g)" || no "malformed UDP packets" "process exited: $(tail -n 5 "$work/gauze.log")"
python3 - "$DNS" <<'EOF' >/dev/null 2>&1
import socket, sys, random, struct, time
port = int(sys.argv[1])
rng = random.Random(7)
def conn():
    s = socket.create_connection(("127.0.0.1", port), timeout=2)
    s.settimeout(0.5)
    return s
# Length prefix larger than what follows, then close.
s = conn(); s.sendall(struct.pack("!H", 4000) + b"x" * 100); s.close()
# Zero length.
s = conn(); s.sendall(b"\x00\x00"); time.sleep(0.05); s.close()
# Random junk on several connections.
for _ in range(50):
    s = conn()
    s.sendall(bytes(rng.getrandbits(8) for _ in range(rng.randint(1, 600))))
    s.close()
# Many idle connections at once (over the 64 limit), then let them go.
held = []
for _ in range(80):
    try:
        held.append(conn())
    except OSError:
        break
time.sleep(0.5)
for s in held:
    s.close()
EOF
alive && ok "malformed and idle TCP connections: still running" || no "malformed TCP" "process exited: $(tail -n 5 "$work/gauze.log")"
expect_status "still blocks after the abuse (UDP)" NXDOMAIN example.net A
expect_status "still blocks after the abuse (TCP)" NXDOMAIN +tcp example.net A

echo "Dashboard"
h=$(curl -fsS --max-time 3 "http://127.0.0.1:$WEB/api/health" 2>&1)
printf '%s' "$h" | grep -q '"ok"[[:space:]]*:[[:space:]]*true' && ok "GET /api/health -> $h" || no "GET /api/health" "${h:-no reply}"
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$WEB/api/status")
[ "$code" = 401 ] || [ "$code" = 200 ] && ok "GET /api/status answers ($code; 401 = sign-in required)" || no "GET /api/status" "HTTP $code"
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 -X PUT -H 'Content-Type: application/json' --data '{}' "http://127.0.0.1:$WEB/api/settings")
[ "$code" = 401 ] || [ "$code" = 403 ] && ok "PUT /api/settings without sign-in is refused ($code)" || no "PUT /api/settings without sign-in" "HTTP $code"
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$WEB/")
[ "$code" = 200 ] && ok "GET / serves the dashboard" || no "GET /" "HTTP $code"
python3 - "$WEB" <<'EOF' >/dev/null 2>&1
import socket, sys
port = int(sys.argv[1])
for junk in [b"\r\n\r\n", b"GET " + b"A" * 100000 + b" HTTP/1.1\r\n\r\n", b"POST /api/login HTTP/1.1\r\nContent-Length: 99999999\r\n\r\n{", b"\x16\x03\x01\x00\x05hello"]:
    try:
        s = socket.create_connection(("127.0.0.1", port), timeout=2)
        s.sendall(junk)
        s.settimeout(1)
        try: s.recv(4096)
        except OSError: pass
        s.close()
    except OSError:
        pass
EOF
alive && ok "malformed HTTP requests: still running" || no "malformed HTTP" "process exited"

echo
echo "$pass passed, $fail failed, $skip skipped."
[ $fail -eq 0 ]
