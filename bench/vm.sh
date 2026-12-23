#!/bin/sh
# bench/vm.sh: benchmark Pi-hole, Gauze and AdGuard Home side by side inside one Linux VM
# (colima + Docker on this Mac), with the same method as bench/run.sh.
#
#   bench/vm.sh [pihole|gauze|adguard|all] [--quick] [--no-upstream] [--order "a b c"]
#
# Pi-hole needs Linux, so on a Mac it runs in a VM. To compare like with like, Gauze's static
# linux-arm64 binary and AdGuard Home's linux-arm64 build run in the same VM, each in its own
# container, behind the same port forwarding. dnsperf and bench/dnsload.py run on the Mac and
# query each container through a port published on the Mac's loopback only:
#   Pi-hole       127.0.0.1:53601  (pihole/pihole:latest, FTL on :53 inside its container)
#   Gauze         127.0.0.1:53602  (alpine:3 + dist/gauze-linux-arm64, :53602 inside)
#   AdGuard Home  127.0.0.1:53603  (alpine:3 + AdGuardHome_linux_arm64, :53603 inside)
# Nothing binds port 53 or 80 on the Mac or on any LAN interface; web interfaces are not published.
#
# Same setup for all three: the same 1,000,000-domain list already on disk (for Pi-hole: already
# built into gravity.db, as after a previous `pihole -g`), NXDOMAIN blocking, query log and
# long-term statistics off, no rate limit. Upstreams: DNS-over-TLS to Cloudflare and Quad9 for
# Gauze and AdGuard Home; Pi-hole has no DNS-over-TLS of its own, so it gets plain UDP to 1.1.1.1
# and 9.9.9.9 (an advantage on the uncached test).
#
# Pi-hole gets --shm-size 1g (see pihole_shm below for why).
#
# Needs: bench/lima-override.yaml installed as ~/.colima/_lima/_config/override.yaml BEFORE colima
# starts (colima otherwise forwards the VM's own 127.0.0.1:53 to the Mac's port 53, and guest
# ports on 0.0.0.0 to every interface of the Mac; the script refuses to run without it and stops
# colima if limactl listens on anything else), colima running (`colima start --cpu 4 --memory 4
# --vm-type vz --port-forwarder grpc`; the default ssh forwarder does not carry UDP), docker, dnsperf, dig, python3, bench/fetch.sh
# run once, dist/gauze-linux-arm64 (packaging/build-all.sh), and AdGuard Home's linux-arm64
# build in $GAUZE_BENCH_DIR/linux/AdGuardHome/ (fetched by this script if missing).
#
# Writes bench/results/<stamp>-vm.md (summary) and bench/results/raw/<stamp>-vm/ (git-ignored).
# Removes its containers on exit; keeps the images and the pihole-bench-etc volume is removed too.
set -eu

here=$(cd "$(dirname "$0")/.." && pwd)
data=${GAUZE_BENCH_DIR:-$HOME/Projects/gauze-bench}
which=${1:-all}
[ $# -gt 0 ] && shift
quick=0
upstream=1
order="pihole gauze adguard"
while [ $# -gt 0 ]; do
    case $1 in
        --quick) quick=1 ;;
        --no-upstream) upstream=0 ;;
        --order) order=$2; shift ;;
        *) echo "bench/vm.sh: unknown option $1" >&2; exit 2 ;;
    esac
    shift
done
case $which in pihole|gauze|adguard|all) ;; *) echo "usage: bench/vm.sh [pihole|gauze|adguard|all] [--quick] [--no-upstream] [--order \"a b c\"]" >&2; exit 2 ;; esac

for t in docker dnsperf dig python3; do command -v $t >/dev/null || { echo "bench/vm.sh: needs $t" >&2; exit 1; }; done
# Lima must never forward port 53 (or anything but the three benchmark ports) to the Mac.
override=${LIMA_HOME:-$HOME/.colima/_lima}/_config/override.yaml
cmp -s "$here/bench/lima-override.yaml" "$override" || {
    echo "bench/vm.sh: install bench/lima-override.yaml as $override and restart colima first" >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "bench/vm.sh: docker is not running (colima start ...)" >&2; exit 1; }
# Any limactl listener on the Mac other than 127.0.0.1:53601-53603 means the override is not in
# effect: stop the VM at once.
guard_ports() {
    bad=$( { lsof -nP -a -c limactl -iTCP -sTCP:LISTEN; lsof -nP -a -c limactl -iUDP; } 2>/dev/null | awk '$1 != "COMMAND" { print $9 }' | grep -vE '^127\.0\.0\.1:5360[123]$' | grep -v -- '->' || true)
    [ -z "$bad" ] && return 0
    echo "bench/vm.sh: limactl is listening on $bad; stopping colima" >&2
    colima stop >/dev/null 2>&1 || true
    exit 1
}
guard_ports
[ -s "$data/blocklist-1m.txt" ] || { echo "bench/vm.sh: run bench/fetch.sh first" >&2; exit 1; }

gauze_bin=$here/dist/gauze-linux-arm64
[ -x "$gauze_bin" ] || GAUZE_TARGETS=linux-arm64 sh "$here/packaging/build-all.sh" >/dev/null
agh_dir=$data/linux/AdGuardHome
if [ ! -x "$agh_dir/AdGuardHome" ]; then
    mkdir -p "$data/linux"
    curl -sSL -o "$data/linux/agh-arm64.tar.gz" https://github.com/AdguardTeam/AdGuardHome/releases/download/v1.0.3/AdGuardHome_linux_arm64.tar.gz
    tar -xzf "$data/linux/agh-arm64.tar.gz" -C "$data/linux"
fi
pihole_image=${PIHOLE_IMAGE:-pihole/pihole:latest}
# FTL keeps recent queries in /dev/shm. Docker's default 64 MB fills after roughly a million
# queries, and then FTL exits ("realloc_shm(): ... No space left on device"); dnsperf sends that
# many in under a minute. PIHOLE_SHM=64m reproduces it.
pihole_shm=${PIHOLE_SHM:-1g}
docker image inspect "$pihole_image" >/dev/null 2>&1 || docker pull -q "$pihole_image" >/dev/null
docker image inspect alpine:3 >/dev/null 2>&1 || docker pull -q alpine:3 >/dev/null

secs=20; rate_secs=10; tranco_n=10000
if [ $quick = 1 ]; then secs=5; rate_secs=4; tranco_n=500; fi

stamp=$(date +%Y%m%d-%H%M%S)
raw=$here/bench/results/raw/$stamp-vm
mkdir -p "$raw"
summary=$here/bench/results/$stamp-vm.md
load="python3 $here/bench/dnsload.py"

cleanup() {
    for c in pihole gauze adguard; do
        docker inspect gauze-bench-$c >/dev/null 2>&1 && docker logs gauze-bench-$c > "$raw/$c-log.txt" 2>&1
    done
    docker rm -f gauze-bench-pihole gauze-bench-gauze gauze-bench-adguard >/dev/null 2>&1 || true
    docker volume rm -f pihole-bench-etc >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM
docker rm -f gauze-bench-pihole gauze-bench-gauze gauze-bench-adguard >/dev/null 2>&1 || true
docker volume rm -f pihole-bench-etc >/dev/null 2>&1 || true

cached_names=$here/bench/names-cached.txt
blocked_names=$data/blocked-names.txt
head -n "$tranco_n" "$data/tranco-10k.txt" > "$raw/tranco.txt"
for f in cached blocked; do
    src=$cached_names; [ $f = blocked ] && src=$blocked_names
    awk 'NF && $1 !~ /^#/ { print $1 " A" }' "$src" > "$raw/dnsperf-$f.txt"
done

now_s() { python3 -c 'import time; print(time.time())'; }

dnsperf_run() { # label port datafile -> "qps avg_ms lost completed"
    out=$raw/$CUR-$1.dnsperf.txt
    dnsperf -s 127.0.0.1 -p "$2" -d "$3" -l "$secs" -c 20 -T 4 -q 500 -t 2 -O suppress=timeout > "$out" 2>&1 || true
    qps=$(awk '/Queries per second:/ { print $4 }' "$out")
    avg=$(awk '/Average Latency \(s\):/ { printf "%.3f", $4 * 1000 }' "$out")
    lost=$(awk '/Queries lost:/ { print $3 }' "$out")
    done_=$(awk '/Queries completed:/ { print $3 }' "$out")
    echo "${qps:-?} ${avg:-?} ${lost:-?} ${done_:-?}"
}

jget() { python3 -c 'import json,sys; v=json.loads(sys.argv[1]).get(sys.argv[2], "?"); print(v if isinstance(v, (str, int, float)) else json.dumps(v).replace("\"", ""))' "$1" "$2"; }

# RSS and peak RSS (VmHWM) of the server process inside its container, in kB: "rss hwm".
proc_mem() { # container process-name
    docker exec "$1" true 2>/dev/null || { echo "0 0"; echo "   $1 is not running" >&2; return; }
    docker exec "$1" sh -c 'p=$(pidof '"$2"' | cut -d" " -f1); awk "/^VmRSS:/ { r = \$2 } /^VmHWM:/ { h = \$2 } END { print r, h }" /proc/$p/status'
}
cg_mem() { docker stats --no-stream --format '{{.MemUsage}}' "$1" | cut -d/ -f1 | tr -d ' '; }

# ---- Pi-hole -----------------------------------------------------------------------------
pihole_env() {
    echo "-e TZ=UTC -e FTLCONF_dns_upstreams=1.1.1.1;9.9.9.9 -e FTLCONF_dns_blocking_mode=NX
          -e FTLCONF_dns_queryLogging=false -e FTLCONF_dns_rateLimit_count=0
          -e FTLCONF_dns_listeningMode=all -e FTLCONF_database_maxDBdays=0
          -e FTLCONF_webserver_api_password=bench"
}
prepare_pihole() {
    # Build gravity.db from the 1M list once (as a previous `pihole -g` would have left it),
    # then measure a fresh container start against it.
    c=gauze-bench-pihole
    # shellcheck disable=SC2046
    docker run -d --name $c -v pihole-bench-etc:/etc/pihole \
        -v "$data/blocklist-1m.txt:/bench/blocklist-1m.txt:ro" $(pihole_env) "$pihole_image" >/dev/null
    i=0; until docker exec $c sh -c 'test -s /etc/pihole/gravity.db && pidof pihole-FTL' >/dev/null 2>&1; do
        i=$((i + 1)); [ $i -lt 300 ] || { echo "pihole did not come up"; return 1; }; sleep 0.5; done
    sleep 5  # the image's first-boot gravity run (default list) must finish first
    while docker exec $c sh -c 'pgrep -f gravity.sh' >/dev/null 2>&1; do sleep 1; done
    docker exec $c pihole-FTL sqlite3 /etc/pihole/gravity.db \
        "update adlist set address='file:///bench/blocklist-1m.txt', comment='bench-1m', enabled=1; delete from adlist where id > 1;"
    g0=$(now_s)
    docker exec $c pihole -g > "$raw/pihole-gravity.txt" 2>&1
    GRAVITY_S=$(python3 -c "import time; print(round(time.time() - $g0, 2))")
    GRAVITY_N=$(docker exec $c pihole-FTL sqlite3 /etc/pihole/gravity.db 'select number from adlist where id = 1')
    GRAVITY_MB=$(docker exec $c sh -c 'du -k /etc/pihole/gravity.db /etc/pihole/gravity_old.db' | awk '{ s += $1; if (NR == 1) g = $1 } END { printf "%.0f MB (+%.0f MB old copy)", g / 1024, (s - g) / 1024 }')
    docker rm -f $c >/dev/null
}
create_pihole() {
    C=gauze-bench-pihole; DNS_PORT=53601; PROC=pihole-FTL
    # shellcheck disable=SC2046
    docker create --name $C --shm-size "$pihole_shm" -p 127.0.0.1:$DNS_PORT:53/udp -p 127.0.0.1:$DNS_PORT:53/tcp \
        -v pihole-bench-etc:/etc/pihole -v "$data/blocklist-1m.txt:/bench/blocklist-1m.txt:ro" \
        $(pihole_env) "$pihole_image" >/dev/null
    VERSION="Pi-hole $(docker run --rm --entrypoint cat "$pihole_image" /pihole.docker.tag 2>/dev/null) (FTL $(docker run --rm --entrypoint pihole-FTL "$pihole_image" -v 2>/dev/null))"
    SIZE="image $(docker image ls "$pihole_image" --format '{{.Size}}') on disk, $(docker image inspect "$pihole_image" --format '{{.Size}}' | awk '{ printf "%.1f MB", $1 / 1000000 }') download"
}

# ---- Gauze -------------------------------------------------------------------------------
create_gauze() {
    C=gauze-bench-gauze; DNS_PORT=53602; PROC=gauze
    w=$raw/gauze-data; rm -rf "$w"; mkdir -p "$w/lists"
    cp "$data/blocklist-1m.txt" "$w/lists/bench.txt"
    now=$(date +%s)
    cat > "$w/gauze.json" <<EOF
{
  "version": 1,
  "setup_done": true,
  "dns_listen": ["0.0.0.0:$DNS_PORT"],
  "web_listen": "0.0.0.0:53682",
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
    # Queries arrive from the Docker bridge gateway, which Gauze takes as the router (exempt from
    # its per-device rate limit, like loopback in bench/run.sh).
    docker create --name $C -p 127.0.0.1:$DNS_PORT:$DNS_PORT/udp -p 127.0.0.1:$DNS_PORT:$DNS_PORT/tcp \
        alpine:3 /gauze run --data /data --dns 0.0.0.0:$DNS_PORT --web 0.0.0.0:53682 >/dev/null
    docker cp "$gauze_bin" $C:/gauze >/dev/null
    docker cp "$w" $C:/data >/dev/null
    VERSION="Gauze linux-arm64 (${GAUZE_COMMIT:-dist/gauze-linux-arm64})"
    SIZE="binary $(wc -c < "$gauze_bin" | awk '{ printf "%.1f MB", $1 / 1048576 }')"
}

# ---- AdGuard Home ------------------------------------------------------------------------
create_adguard() {
    C=gauze-bench-adguard; DNS_PORT=53603; PROC=AdGuardHome
    w=$raw/adguard-data; rm -rf "$w"; mkdir -p "$w/data/filters"
    cp "$data/blocklist-1m.txt" "$w/data/filters/1.txt"
    cat > "$w/AdGuardHome.yaml" <<EOF
http:
  address: 0.0.0.0:53683
users: []
dns:
  bind_hosts: [0.0.0.0]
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
    docker create --name $C -p 127.0.0.1:$DNS_PORT:$DNS_PORT/udp -p 127.0.0.1:$DNS_PORT:$DNS_PORT/tcp \
        alpine:3 /AdGuardHome -c /work/AdGuardHome.yaml -w /work --no-check-update >/dev/null
    docker cp "$agh_dir/AdGuardHome" $C:/AdGuardHome >/dev/null
    docker cp "$w" $C:/work >/dev/null
    VERSION="AdGuard Home $("$data/adguardhome/AdGuardHome" --version 2>/dev/null | awk '{ print $NF }') linux-arm64"
    SIZE="binary $(wc -c < "$agh_dir/AdGuardHome" | awk '{ printf "%.1f MB", $1 / 1048576 }')"
}

row() { printf '| %s | %s | %s |\n' "$1" "$2" "$3" >> "$raw/$CUR.rows"; }

bench_one() {
    CUR=$1
    : > "$raw/$CUR.rows"
    [ "$1" = pihole ] && prepare_pihole
    "create_$1"
    echo "== $1: $VERSION, DNS 127.0.0.1:$DNS_PORT (container $C)"
    T0=$(now_s)
    docker start $C >/dev/null
    guard_ports
    ready=$($load ready --server 127.0.0.1:$DNS_PORT --name doubleclick.net --expect-rcode 3 --since-epoch "$T0" --timeout 180) || {
        echo "   not ready after 180 s: $ready"; docker logs --tail 30 $C; return 1; }
    echo "$ready" >> "$raw/$CUR.jsonl"
    row "Startup: first answer" "$(jget "$ready" first_answer_s) s" "docker start to first DNS reply"
    row "Startup: blocking live (1M list)" "$(jget "$ready" ready_s) s" "docker start to NXDOMAIN for doubleclick.net"
    [ "$1" = pihole ] && row "Pi-hole: gravity build, 1M list" "$GRAVITY_S s" "\`pihole -g\` from the local file; $GRAVITY_N domains; gravity.db $GRAVITY_MB"
    sleep 3
    set -- $(proc_mem $C $PROC) 0 0
    row "Memory once ready (1M domains)" "$(($1 / 1024)) MB" "$PROC RSS, idle; container $(cg_mem $C)"

    while read -r n; do case $n in ''|\#*) continue ;; esac; dig +short +tries=1 +time=3 @127.0.0.1 -p $DNS_PORT "$n" A >/dev/null || true; done < "$cached_names"
    set -- $(dnsperf_run cached $DNS_PORT "$raw/dnsperf-cached.txt")
    row "Cached: throughput (dnsperf)" "${1%.*} q/s" "avg $2 ms, lost $3 of $4; rcodes $(awk '/NOERROR|NXDOMAIN|REFUSED|SERVFAIL/ { printf "%s ", $0 }' "$raw/$CUR-cached.dnsperf.txt" | tr -s ' ')"
    r=$($load rate --server 127.0.0.1:$DNS_PORT --names "$cached_names" --qps 2000 --seconds $rate_secs)
    echo "$r" >> "$raw/$CUR.jsonl"
    row "Cached: latency at 2,000 q/s" "p50 $(jget "$r" p50_us) µs, p99 $(jget "$r" p99_us) µs" "lost $(jget "$r" lost) of $(jget "$r" sent)"

    set -- $(dnsperf_run blocked $DNS_PORT "$raw/dnsperf-blocked.txt")
    row "Blocked: throughput (dnsperf)" "${1%.*} q/s" "avg $2 ms, lost $3 of $4; rcodes $(awk '/NOERROR|NXDOMAIN|REFUSED|SERVFAIL/ { printf "%s ", $0 }' "$raw/$CUR-blocked.dnsperf.txt" | tr -s ' ')"
    r=$($load rate --server 127.0.0.1:$DNS_PORT --names "$blocked_names" --qps 2000 --seconds $rate_secs)
    echo "$r" >> "$raw/$CUR.jsonl"
    row "Blocked: latency at 2,000 q/s" "p50 $(jget "$r" p50_us) µs, p99 $(jget "$r" p99_us) µs" "rcodes $(jget "$r" rcodes)"

    if [ $upstream = 1 ]; then
        n=$(wc -l < "$raw/tranco.txt" | tr -d ' ')
        r=$($load rate --server 127.0.0.1:$DNS_PORT --names "$raw/tranco.txt" --qps 200 --seconds "$(awk -v n="$n" 'BEGIN { print n / 200 }')" --timeout 6)
        echo "$r" >> "$raw/$CUR.jsonl"
        row "Uncached Tranco top $n at 200 q/s" "p50 $(jget "$r" p50_us) µs, p99 $(jget "$r" p99_us) µs" "answered $(jget "$r" answered) of $(jget "$r" sent), rcodes $(jget "$r" rcodes)"
    fi

    guard_ports
    set -- $(proc_mem $C $PROC) 0 0
    row "Memory after the run" "$(($1 / 1024)) MB" "$PROC RSS; peak $(($2 / 1024)) MB (VmHWM); container $(cg_mem $C)"
    row "Size" "$SIZE" "what an install puts on disk"
    docker ps -a --filter name=$C --format '{{.Status}}' | grep -q '^Up' || row "**Server exited during the run**" "$(docker ps -a --filter name=$C --format '{{.Status}}')" "see raw/$CUR-log.txt"
    docker logs $C > "$raw/$CUR-log.txt" 2>&1 || true
    docker rm -f $C >/dev/null
}

{
    echo "# Gauze benchmark run $stamp (Linux VM: Pi-hole, Gauze, AdGuard Home)"
    echo
    echo "Host: $(sysctl -n machdep.cpu.brand_string 2>/dev/null), $(sysctl -n hw.ncpu) cores, $(( $(sysctl -n hw.memsize) / 1073741824 )) GB, macOS $(sw_vers -productVersion). VM: colima $(colima version 2>/dev/null | awk '/^colima version/ { print $3 }'), $(docker info --format '{{.NCPU}} vCPU, {{.MemTotal}} bytes, {{.OperatingSystem}}, kernel {{.KernelVersion}}' 2>/dev/null). dnsperf $(brew list --versions dnsperf 2>/dev/null | cut -d' ' -f2) on the host, through published 127.0.0.1 ports."
    echo "Mode: $( [ $quick = 1 ] && echo quick || echo full ), dnsperf ${secs} s per test, fixed-rate tests ${rate_secs} s. Load average at start: $(sysctl -n vm.loadavg)."
    echo
} > "$summary"

targets=$order; [ "$which" != all ] && targets=$which
for t in $targets; do
    if bench_one "$t"; then
        { echo "## $t: $VERSION"; echo; echo "| Measure | Result | Detail |"; echo "|---|---|---|"; cat "$raw/$t.rows"; echo; } >> "$summary"
    else
        printf '## %s\n\nFailed to start or become ready; see %s.\n\n' "$t" "$raw" >> "$summary"
    fi
done
echo "Load average at end: $(sysctl -n vm.loadavg)." >> "$summary"

cat "$summary"
echo "(saved $summary; raw output in $raw)"
