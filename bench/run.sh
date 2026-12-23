#!/bin/sh
# bench/run.sh: benchmark Gauze (and AdGuard Home, for comparison) on this machine.
#
#   bench/run.sh [gauze|adguard|all] [--quick] [--no-upstream] [--bin PATH]
#
# Every server binds 127.0.0.1 high ports only (never 53 or 80), in a throwaway work folder:
#   AdGuard Home  DNS 127.0.0.1:53541  web 127.0.0.1:53580
#   Gauze         DNS 127.0.0.1:53542  web 127.0.0.1:53581
#
# Both get the same setup: the same 1,000,000-domain blocklist already on disk (as after a
# previous download; no list fetch during the run), NXDOMAIN blocking, the same encrypted
# upstreams (DNS-over-TLS to 1.1.1.1 / cloudflare-dns.com and 9.9.9.9 / dns.quad9.net), query log
# and on-disk statistics off, no rate limit.
#
# Measures, per server:
#   (e) startup: seconds from launch to the first DNS answer, and to the first *blocked* answer
#       (the 1M list loaded and live)
#   (d) memory: resident set size once ready with 1M domains loaded, and the peak at exit
#   (a) cached answers: dnsperf (closed loop, 20 clients, 4 threads, 20 s) over 20 popular names
#       after a warm-up, plus p50/p99 latency at a fixed 2,000 queries/s (bench/dnsload.py)
#   (b) blocked answers: the same over 10,000 names from the blocklist
#   (c) realistic uncached mix: the Tranco top 10,000 sites, one pass at 200 queries/s (this
#       reaches the real upstreams, so it is rate-limited and skipped with --no-upstream)
#   (f) binary size, and the installed size on disk
#
# Writes bench/results/raw/<stamp>/ (dnsperf output, JSON lines; git-ignored) and prints a
# Markdown summary, also saved as bench/results/<stamp>.md.
#
# Needs: bench/fetch.sh run once (lists, Tranco, AdGuard Home), dnsperf, dig, python3.
set -eu

here=$(cd "$(dirname "$0")/.." && pwd)
data=${GAUZE_BENCH_DIR:-$HOME/Projects/gauze-bench}
which=${1:-all}
[ $# -gt 0 ] && shift
quick=0
upstream=1
gauze_bin=${GAUZE_BIN:-}
while [ $# -gt 0 ]; do
    case $1 in
        --quick) quick=1 ;;
        --no-upstream) upstream=0 ;;
        --bin) gauze_bin=$2; shift ;;
        *) echo "bench/run.sh: unknown option $1" >&2; exit 2 ;;
    esac
    shift
done
case $which in gauze|adguard|all) ;; *) echo "usage: bench/run.sh [gauze|adguard|all] [--quick] [--no-upstream] [--bin PATH]" >&2; exit 2 ;; esac

for t in dnsperf dig python3; do command -v $t >/dev/null || { echo "bench/run.sh: needs $t" >&2; exit 1; }; done
[ -s "$data/blocklist-1m.txt" ] || { echo "bench/run.sh: run bench/fetch.sh first" >&2; exit 1; }

secs=20; rate_secs=10; tranco_n=10000
if [ $quick = 1 ]; then secs=5; rate_secs=4; tranco_n=500; fi

stamp=$(date +%Y%m%d-%H%M%S)
raw=$here/bench/results/raw/$stamp
mkdir -p "$raw"
summary=$here/bench/results/$stamp.md
load="python3 $here/bench/dnsload.py"
pids=""
cleanup() { for p in $pids; do kill "$p" 2>/dev/null || true; done; }  # server children and time
trap cleanup EXIT INT TERM

# Names: a fixed small set for the cache test (in the repo), and the fetched lists.
cached_names=$here/bench/names-cached.txt
blocked_names=$data/blocked-names.txt
head -n "$tranco_n" "$data/tranco-10k.txt" > "$raw/tranco.txt"

for f in cached blocked; do
    src=$cached_names; [ $f = blocked ] && src=$blocked_names
    awk 'NF && $1 !~ /^#/ { print $1 " A" }' "$src" > "$raw/dnsperf-$f.txt"
done

rss_kb() { ps -o rss= -p "$1" 2>/dev/null | tr -d ' ' || echo 0; }

# dnsperf summary -> "qps avg_ms lost completed"
dnsperf_run() { # label port datafile
    out=$raw/$CUR-$1.dnsperf.txt
    dnsperf -s 127.0.0.1 -p "$2" -d "$3" -l "$secs" -c 20 -T 4 -q 500 -t 2 -O suppress=timeout > "$out" 2>&1 || true
    qps=$(awk '/Queries per second:/ { print $4 }' "$out")
    avg=$(awk '/Average Latency \(s\):/ { printf "%.3f", $4 * 1000 }' "$out")
    lost=$(awk '/Queries lost:/ { print $3 }' "$out")
    done_=$(awk '/Queries completed:/ { print $3 }' "$out")
    echo "${qps:-?} ${avg:-?} ${lost:-?} ${done_:-?}"
}

jget() { python3 -c 'import json,sys; v=json.loads(sys.argv[1]).get(sys.argv[2], "?"); print(v if isinstance(v, (str, int, float)) else json.dumps(v).replace("\"", ""))' "$1" "$2"; }

# The server runs under /usr/bin/time (for its peak RSS); measure and stop the child, not time.
server_pid() { # time's pid
    i=0
    while [ $i -lt 100 ]; do
        c=$(pgrep -P "$1" 2>/dev/null | head -n 1)
        [ -n "$c" ] && { echo "$c"; return; }
        sleep 0.02; i=$((i + 1))
    done
    echo "$1"
}

# ---- AdGuard Home ------------------------------------------------------------------------
start_adguard() { # work dir -> sets PID, DNS_PORT, BIN
    DNS_PORT=53541
    BIN=$data/adguardhome/AdGuardHome
    INSTALL=$data/adguardhome
    w=$1
    mkdir -p "$w/data/filters"
    # The list as AdGuard Home keeps a downloaded filter (data/filters/<id>.txt); updates off.
    cp "$data/blocklist-1m.txt" "$w/data/filters/1.txt"
    cat > "$w/AdGuardHome.yaml" <<EOF
http:
  address: 127.0.0.1:53580
users: []
dns:
  bind_hosts: [127.0.0.1]
  port: $DNS_PORT
  upstream_dns: ["tls://1.1.1.1", "tls://9.9.9.9"]
  bootstrap_dns: ["1.1.1.1"]
  ratelimit: 0
  cache_enabled: true
  cache_size: 4194304
querylog:
  enabled: false
statistics:
  enabled: false
filters:
  - enabled: true
    url: https://example.invalid/bench-1m.txt
    name: bench-1m
    id: 1
filtering:
  protection_enabled: true
  filtering_enabled: true
  blocking_mode: nxdomain
  filters_update_interval: 0
schema_version: 29
EOF
    T0=$(python3 -c 'import time; print(time.time())')
    /usr/bin/time -l -o "$w/time.txt" "$BIN" -c "$w/AdGuardHome.yaml" -w "$w" --no-check-update > "$w/log.txt" 2>&1 &
    PID=$!
    pids="$pids $PID"
}

# ---- Gauze -------------------------------------------------------------------------------
start_gauze() { # work dir -> sets PID, DNS_PORT, BIN
    DNS_PORT=53542
    BIN=$gauze_bin
    if [ -z "$BIN" ]; then
        BIN=$here/dist/gauze-macos-arm64
        [ -x "$BIN" ] || GAUZE_TARGETS=macos-arm64 sh "$here/packaging/build-all.sh" >/dev/null
    fi
    INSTALL=$BIN
    w=$1
    mkdir -p "$w/lists"
    # The list as Gauze keeps its last good download (lists/<id>.txt), marked fresh so no
    # download happens during the run. Tag bit 0 = ads (blocked by the default profile).
    cp "$data/blocklist-1m.txt" "$w/lists/bench.txt"
    now=$(date +%s)
    cat > "$w/gauze.json" <<EOF
{
  "version": 1,
  "setup_done": true,
  "dns_listen": ["127.0.0.1:$DNS_PORT"],
  "web_listen": "127.0.0.1:53581",
  "upstreams": [
    {"name": "Cloudflare", "kind": "Tls", "addr": "1.1.1.1:853", "host": "cloudflare-dns.com"},
    {"name": "Quad9", "kind": "Tls", "addr": "9.9.9.9:853", "host": "dns.quad9.net"}
  ],
  "block_style": "nxdomain",
  "log_mode": "Off",
  "default_profile": "adults",
  "profiles": [{"id": "adults", "name": "Adults", "kind": "Adults", "block_tags": 1}],
  "lists": [{"id": "bench", "name": "bench-1m", "url": "https://example.invalid/bench-1m.txt", "enabled": true, "tags": 1, "updated": $now, "entries": 1000000}]
}
EOF
    T0=$(python3 -c 'import time; print(time.time())')
    /usr/bin/time -l -o "$w/time.txt" "$BIN" run --data "$w" --dns "127.0.0.1:$DNS_PORT" --web 127.0.0.1:53581 > "$w/log.txt" 2>&1 &
    PID=$!
    pids="$pids $PID"
}

row() { printf '| %s | %s | %s |\n' "$1" "$2" "$3" >> "$raw/$CUR.rows"; }

bench_one() { # adguard|gauze
    CUR=$1
    w=$data/runs/$stamp-$1
    rm -rf "$w"; mkdir -p "$w"
    : > "$raw/$CUR.rows"
    "start_$1" "$w"
    echo "== $1 ($BIN), DNS 127.0.0.1:$DNS_PORT, work $w"
    # A listed name that also exists publicly, so NXDOMAIN proves the list is live (many listed
    # names are dead and get NXDOMAIN from the upstream too).
    first_blocked=
    for n in doubleclick.net googleadservices.com google-analytics.com ads.youtube.com; do
        grep -qx "$n" "$data/blocklist-1m.txt" && { first_blocked=$n; break; }
    done
    [ -n "$first_blocked" ] || { echo "   no known-live listed name in the blocklist"; return 1; }

    # (e) startup
    SPID=$(server_pid "$PID")
    pids="$pids $SPID"
    ready=$($load ready --server 127.0.0.1:$DNS_PORT --name "$first_blocked" --expect-rcode 3 --since-epoch "$T0" --timeout 180) || {
        echo "   not ready after 180 s: $ready"; tail -n 20 "$w/log.txt"; kill "$SPID" 2>/dev/null; return 1; }
    echo "$ready" >> "$raw/$CUR.jsonl"
    row "Startup: first answer" "$(jget "$ready" first_answer_s) s" "launch to first DNS reply"
    row "Startup: blocking live (1M list)" "$(jget "$ready" ready_s) s" "launch to NXDOMAIN for a listed name"
    sleep 3
    rss_ready=$(rss_kb "$SPID")
    row "Memory once ready (1M domains)" "$((rss_ready / 1024)) MB" "RSS, idle"

    # (a) cached
    while read -r n; do case $n in ''|\#*) continue ;; esac; dig +short +tries=1 +time=3 @127.0.0.1 -p $DNS_PORT "$n" A >/dev/null || true; done < "$cached_names"
    set -- $(dnsperf_run cached $DNS_PORT "$raw/dnsperf-cached.txt")
    row "Cached: throughput (dnsperf)" "${1%.*} q/s" "avg $2 ms, lost $3 of $4"
    r=$($load rate --server 127.0.0.1:$DNS_PORT --names "$cached_names" --qps 2000 --seconds $rate_secs)
    echo "$r" >> "$raw/$CUR.jsonl"
    row "Cached: latency at 2,000 q/s" "p50 $(jget "$r" p50_us) µs, p99 $(jget "$r" p99_us) µs" "lost $(jget "$r" lost) of $(jget "$r" sent)"

    # (b) blocked
    set -- $(dnsperf_run blocked $DNS_PORT "$raw/dnsperf-blocked.txt")
    row "Blocked: throughput (dnsperf)" "${1%.*} q/s" "avg $2 ms, lost $3 of $4"
    r=$($load rate --server 127.0.0.1:$DNS_PORT --names "$blocked_names" --qps 2000 --seconds $rate_secs)
    echo "$r" >> "$raw/$CUR.jsonl"
    row "Blocked: latency at 2,000 q/s" "p50 $(jget "$r" p50_us) µs, p99 $(jget "$r" p99_us) µs" "rcodes $(jget "$r" rcodes)"

    # (c) realistic uncached (real upstream, modest rate)
    if [ $upstream = 1 ]; then
        n=$(wc -l < "$raw/tranco.txt" | tr -d ' ')
        r=$($load rate --server 127.0.0.1:$DNS_PORT --names "$raw/tranco.txt" --qps 200 --seconds "$(awk -v n="$n" 'BEGIN { print n / 200 }')" --timeout 6)
        echo "$r" >> "$raw/$CUR.jsonl"
        row "Uncached Tranco top $n at 200 q/s" "p50 $(jget "$r" p50_us) µs, p99 $(jget "$r" p99_us) µs" "answered $(jget "$r" answered) of $(jget "$r" sent), rcodes $(jget "$r" rcodes)"
    fi

    rss_end=$(rss_kb "$SPID")
    kill "$SPID" 2>/dev/null || true
    wait "$PID" 2>/dev/null || true
    sleep 1
    peak=$(awk '/maximum resident set size/ { print $1 }' "$w/time.txt" 2>/dev/null)
    row "Memory after the run" "$((rss_end / 1024)) MB" "RSS; peak during the run $(( ${peak:-0} / 1048576 )) MB (time -l)"

    # (f) size
    bsize=$(wc -c < "$BIN" | tr -d ' ')
    row "Binary size" "$(awk -v b="$bsize" 'BEGIN { printf "%.2f MB", b / 1048576 }')" "$(basename "$BIN"), $bsize bytes"
    dsize=$(du -sk "$INSTALL" | cut -f1)
    row "Installed size on disk" "$(awk -v k="$dsize" 'BEGIN { printf "%.1f MB", k / 1024 }')" "$(basename "$INSTALL") (what an install puts on disk)"
}

{
    echo "# Gauze benchmark run $stamp"
    echo
    echo "Machine: $(sysctl -n machdep.cpu.brand_string 2>/dev/null || uname -m), $(sysctl -n hw.ncpu 2>/dev/null) cores, $(( $(sysctl -n hw.memsize 2>/dev/null || echo 0) / 1073741824 )) GB, macOS $(sw_vers -productVersion 2>/dev/null). dnsperf $(brew list --versions dnsperf 2>/dev/null | cut -d' ' -f2). Load generator and server share the machine."
    echo "Mode: $( [ $quick = 1 ] && echo quick || echo full ), dnsperf ${secs} s per test, fixed-rate tests ${rate_secs} s."
    echo
} > "$summary"

targets=$which; [ "$which" = all ] && targets="adguard gauze"
for t in $targets; do
    if bench_one "$t"; then
        {
            echo "## $t"
            echo
            echo "| Measure | Result | Detail |"
            echo "|---|---|---|"
            cat "$raw/$t.rows"
            echo
        } >> "$summary"
    else
        printf '## %s\n\nFailed to start or become ready; see %s.\n\n' "$t" "$data/runs/$stamp-$t/log.txt" >> "$summary"
    fi
done

cat "$summary"
echo "(saved $summary; raw output in $raw)"
