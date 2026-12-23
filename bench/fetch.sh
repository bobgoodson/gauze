#!/bin/sh
# bench/fetch.sh: download what the benchmarks need, outside the repository.
#
#   bench/fetch.sh [DIR]     (default: $GAUZE_BENCH_DIR or ~/Projects/gauze-bench)
#
# DIR/lists/*.txt          public blocklists (Hagezi Ultimate + Threat Intelligence Feeds, OISD
#                          big, StevenBlack hosts), as published today
# DIR/blocklist-1m.txt     their union, de-duplicated and cut to exactly 1,000,000 domains
# DIR/blocked-names.txt    10k names from that list (for the blocked-answer test)
# DIR/tranco-10k.txt       the Tranco top 10,000 sites (the realistic, uncached test)
# DIR/adguardhome/         AdGuard Home's native macOS arm64 build (the comparison)
#
# Re-running skips files that are already there; delete DIR to refresh.
set -eu

dir=${1:-${GAUZE_BENCH_DIR:-$HOME/Projects/gauze-bench}}
here=$(cd "$(dirname "$0")/.." && pwd)
case $dir in "$here"|"$here"/*) echo "bench/fetch.sh: keep downloads outside the repository" >&2; exit 2 ;; esac
mkdir -p "$dir/lists"
dir=$(cd "$dir" && pwd)

get() { # url file
    if [ ! -s "$2" ]; then
        echo "fetch  $1"
        curl -fsSL --max-time 300 "$1" -o "$2.part" && mv "$2.part" "$2"
    fi
}

get https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/ultimate-onlydomains.txt "$dir/lists/hagezi-ultimate.txt"
get https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/tif-onlydomains.txt "$dir/lists/hagezi-tif.txt"
get https://big.oisd.nl/domainswild2 "$dir/lists/oisd-big.txt"
get https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts "$dir/lists/stevenblack-hosts.txt"

if [ ! -s "$dir/blocklist-1m.txt" ]; then
    # Domains only: drop comments and blank lines, take the last field of hosts lines
    # ("0.0.0.0 example.com"), strip "*." wildcards, lower-case, de-duplicate.
    cat "$dir"/lists/*.txt |
        sed -e 's/#.*//' -e 's/\r$//' |
        awk 'NF { d = $NF; sub(/^\*\./, "", d); d = tolower(d);
                  if (d ~ /^[a-z0-9_.-]+\.[a-z0-9-]+$/ && d != "localhost" && d !~ /^0\.0\.0\.0$/) print d }' |
        sort -u > "$dir/blocklist-all.txt"
    # The union is ~1.25M today; keep exactly 1,000,000 by dropping every 5th line (deterministic,
    # spread across the alphabet, so suffix patterns stay realistic).
    awk 'NR % 5 != 0' "$dir/blocklist-all.txt" | head -n 1000000 > "$dir/blocklist-1m.txt.part"
    mv "$dir/blocklist-1m.txt.part" "$dir/blocklist-1m.txt"
fi
echo "lists  $(wc -l < "$dir/blocklist-1m.txt" | tr -d ' ') unique domains in blocklist-1m.txt"

if [ ! -s "$dir/blocked-names.txt" ]; then
    # Every 100th entry: spread over the whole list, deterministic.
    awk 'NR % 100 == 0' "$dir/blocklist-1m.txt" | head -n 10000 > "$dir/blocked-names.txt"
fi

if [ ! -s "$dir/tranco-10k.txt" ]; then
    get https://tranco-list.eu/top-1m.csv.zip "$dir/tranco.zip"
    unzip -p "$dir/tranco.zip" | head -n 10000 | cut -d, -f2 | tr -d '\r' > "$dir/tranco-10k.txt"
fi

if [ ! -x "$dir/adguardhome/AdGuardHome" ]; then
    tag=$(curl -fsSL https://api.github.com/repos/AdguardTeam/AdGuardHome/releases/latest | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p' | head -n 1)
    get "https://github.com/AdguardTeam/AdGuardHome/releases/download/$tag/AdGuardHome_darwin_arm64.zip" "$dir/adguardhome.zip"
    rm -rf "$dir/adguardhome.tmp" && mkdir -p "$dir/adguardhome.tmp"
    unzip -q "$dir/adguardhome.zip" -d "$dir/adguardhome.tmp"
    rm -rf "$dir/adguardhome" && mv "$dir/adguardhome.tmp/AdGuardHome" "$dir/adguardhome" && rm -rf "$dir/adguardhome.tmp"
    echo "$tag" > "$dir/adguardhome/VERSION"
fi
echo "agh    AdGuard Home $(cat "$dir/adguardhome/VERSION") at $dir/adguardhome/AdGuardHome"
