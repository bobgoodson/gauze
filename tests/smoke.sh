#!/bin/sh
# End-to-end smoke test: builds gauze, runs it on loopback high ports in a temporary data
# folder, and checks DNS answers, blocking, the dashboard health check and `gauze status`.
# Reports time to first answer, time to full protection, and memory (RSS).
#
# Never touches port 53, the router or this machine's DNS settings.
#
#   tests/smoke.sh                 offline-friendly: a seeded block list, no list downloads
#   SMOKE_FULL=1 tests/smoke.sh    default settings: downloads the default lists (~1M names)
#   GAUZE_BIN=/path/gauze          skip the build
#   DNS_PORT=53541 WEB_PORT=18053  ports (defaults)
set -u
export PATH="$HOME/.local/blood-0.0.19:$PATH"
cd "$(dirname "$0")/.." || exit 1
DNS_PORT=${DNS_PORT:-53541}
WEB_PORT=${WEB_PORT:-18053}
TMP=$(mktemp -d "${TMPDIR:-/tmp}/gauze-smoke.XXXXXX") || exit 1
DATA="$TMP/data"
LOG="$TMP/gauze.log"
PID=""
fails=0
cleanup() {
    [ -n "$PID" ] && kill "$PID" 2>/dev/null
    [ -n "$PID" ] && wait "$PID" 2>/dev/null
    rm -rf "$TMP"
}
trap cleanup EXIT INT TERM
ok() { echo "ok    $*"; }
bad() { echo "FAIL  $*"; fails=$((fails + 1)); }
now_ms() { perl -MTime::HiRes=time -e 'printf "%d\n", time*1000'; }

for p in "$DNS_PORT" "$WEB_PORT"; do
    if lsof -nP -iTCP:"$p" -iUDP:"$p" >/dev/null 2>&1; then
        echo "port $p is busy; set DNS_PORT / WEB_PORT"; exit 2
    fi
done

BIN=${GAUZE_BIN:-}
if [ -z "$BIN" ]; then
    BIN="$TMP/gauze"
    blood build gauze.main -o "$BIN" >/dev/null 2>&1 || { echo "build failed"; exit 1; }
fi
echo "binary: $(wc -c < "$BIN" | tr -d ' ') bytes"

if [ -z "${SMOKE_FULL:-}" ]; then
    # Default settings without block lists (no downloads) plus one name on the family's own
    # block list: deterministic. A first run writes the defaults; we edit them and restart.
    "$BIN" run --data "$DATA" --dns "127.0.0.1:$DNS_PORT" --web "127.0.0.1:$WEB_PORT" >"$LOG" 2>&1 &
    PID=$!
    i=0
    while [ ! -s "$DATA/gauze.json" ] && [ $i -lt 100 ]; do sleep 0.05; i=$((i + 1)); done
    kill "$PID"; wait "$PID" 2>/dev/null; PID=""
    [ -s "$DATA/gauze.json" ] || { echo "first run wrote no settings"; cat "$LOG"; exit 1; }
    python3 - "$DATA/gauze.json" <<'PY'
import json, sys
p = sys.argv[1]
s = json.load(open(p))
s["lists"] = []
s["block"] = ["blocked.gauze-smoke.example"]
json.dump(s, open(p, "w"), indent=2)
PY
    rm -rf "$DATA/lists"
    BLOCKED=www.blocked.gauze-smoke.example
else
    BLOCKED=googleads.g.doubleclick.net
fi

dq() { dig @127.0.0.1 -p "$DNS_PORT" +time=2 +tries=1 "$@"; }

: > "$LOG"
start=$(now_ms)
"$BIN" run --data "$DATA" --dns "127.0.0.1:$DNS_PORT" --web "127.0.0.1:$WEB_PORT" >"$LOG" 2>&1 &
PID=$!
first=""
i=0
while [ $i -lt 200 ]; do
    # TCP: refused at once until the listener is up (UDP would wait out dig's 1 s timeout).
    if dig @127.0.0.1 -p "$DNS_PORT" +tcp +time=1 +tries=1 gauze.home 2>/dev/null | grep -q "status: NOERROR"; then first=$(now_ms); break; fi
    kill -0 "$PID" 2>/dev/null || break
    i=$((i + 1))
    sleep 0.02
done
if [ -n "$first" ]; then ok "first answer after $((first - start)) ms"; else bad "no DNS answer"; cat "$LOG"; exit 1; fi

full=""
i=0
while [ $i -lt 600 ]; do
    if [ "$(grep -c "filter ready" "$LOG")" -ge 1 ] && grep "filter ready" "$LOG" | tail -1 | grep -qv "not downloaded"; then full=$(now_ms); break; fi
    i=$((i + 1))
    sleep 0.1
done
if [ -n "$full" ]; then
    ok "full protection after $((full - start)) ms ($(grep 'filter ready' "$LOG" | tail -1 | sed 's/^gauze: //'))"
else
    bad "filter never reported ready"
fi

st=$(dq "$BLOCKED" | awk '/status:/ {print $6}' | tr -d ,)
[ "$st" = "NXDOMAIN" ] && ok "blocked name $BLOCKED -> NXDOMAIN" || bad "blocked name $BLOCKED -> '$st'"
ans=$(dq +short example.com A | head -1)
[ -n "$ans" ] && ok "example.com resolves via upstream ($ans)" || bad "example.com did not resolve"
ans2=$(dq +short example.com A | head -1)
[ -n "$ans2" ] && ok "example.com again (cache) ($ans2)" || bad "example.com second query failed"
tcp=$(dq +tcp +short example.com A | head -1)
[ -n "$tcp" ] && ok "DNS over TCP answers" || bad "DNS over TCP did not answer"
loc=$(dq +short gauze.home A | head -1)
[ -n "$loc" ] && ok "gauze.home -> $loc" || bad "gauze.home did not answer"

h=$(curl -s -m 3 "http://127.0.0.1:$WEB_PORT/api/health")
echo "$h" | grep -q '"ok"' && ok "/api/health $h" || bad "/api/health said '$h'"

# The dashboard carries the brand mark (the 3x3 weave), not the old plaster tile.
page=$(curl -s -m 3 --compressed "http://127.0.0.1:$WEB_PORT/")
js=$(curl -s -m 3 --compressed "http://127.0.0.1:$WEB_PORT/app.js")
fav=$(curl -s -m 3 --compressed "http://127.0.0.1:$WEB_PORT/favicon.svg")
if echo "$page" | grep -q 'href="favicon.svg"' && echo "$js" | grep -q 'const WEAVE = \[\[0, 0, 10, 8\]' \
    && echo "$js" | grep -q 'class: "login" }, h("div", { class: "card" }, brand(' \
    && ! echo "$js" | grep -qiE 'bandage|plaster' \
    && echo "$fav" | grep -q '<rect x="10" y="12" width="12" height="8"'; then
    ok "sign-in page and favicon use the weave mark"
else
    bad "sign-in page or favicon is missing the weave mark (or still has the old one)"
fi

"$BIN" status --data "$DATA" --dns "127.0.0.1:$DNS_PORT" --web "127.0.0.1:$WEB_PORT" >"$TMP/status.txt" 2>&1 \
    && ok "gauze status" || { bad "gauze status"; cat "$TMP/status.txt"; }

# GNU stat reads -f as "file system", so try the GNU form first.
mode=$(stat -c %a "$DATA/gauze.json" 2>/dev/null || stat -f %Lp "$DATA/gauze.json" 2>/dev/null)
[ "$mode" = "600" ] && ok "gauze.json is mode 600" || bad "gauze.json mode is '$mode'"

rss=$(ps -o rss= -p "$PID" | tr -d ' ')
ok "RSS $((rss / 1024)) MB"
kill -0 "$PID" 2>/dev/null && ok "still running" || bad "gauze exited"

if [ "$fails" -ne 0 ]; then
    echo "---- log ----"; cat "$LOG"
    echo "$fails check(s) failed"; exit 1
fi
echo "all smoke checks passed"
