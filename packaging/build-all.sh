#!/bin/sh
# packaging/build-all.sh: build every Gauze release binary on one Mac, then write SHA256SUMS.
#
#   packaging/build-all.sh [OUT]            (default: dist/)
#
# Targets (release asset names are what install.sh downloads):
#   gauze-macos-arm64     native build (Apple silicon, macOS 15+)
#   gauze-linux-x86_64    static musl, BLOOD_CPU=generic (any x86-64; no AVX2 needed)
#   gauze-linux-arm64     static musl, BLOOD_CPU=generic (Armv8.0: Raspberry Pi 4 and 5, 64-bit OS)
#
# Linux targets need the musl sysroots from packaging/fetch-toolchains.sh (run once; it is run
# for you if they are missing). Set GAUZE_TARGETS="macos-arm64 linux-x86_64" to build a subset.
set -eu

here=$(cd "$(dirname "$0")/.." && pwd)
out=${1:-$here/dist}
tc=${GAUZE_TOOLCHAINS:-$HOME/Projects/gauze-toolchains}
llvm=${GAUZE_LLVM:-/opt/homebrew/opt/llvm/bin}
targets=${GAUZE_TARGETS:-macos-arm64 linux-x86_64 linux-arm64}
export PATH="$HOME/.local/blood-0.0.19:$PATH"

blood --version | grep -q '^blood 0\.0\.19 ' || { echo "build-all: need blood 0.0.19 on PATH" >&2; exit 1; }
mkdir -p "$out"
out=$(cd "$out" && pwd)

need_tc() {
    [ -x "$tc/gauze-$1-clang" ] && [ -f "$tc/sysroot-$1/usr/lib/libc.a" ] || sh "$here/packaging/fetch-toolchains.sh" "$tc"
}

size_of() { wc -c < "$1" | tr -d ' '; }

cd "$here"
for t in $targets; do
    bin=$out/gauze-$t
    start=$(date +%s)
    case $t in
        macos-arm64)
            blood build --release gauze.main -o "$bin"
            # Not stripped: Blood's output carries no debug info, and `strip -x` breaks the ad-hoc
            # signature (re-signing makes it larger than it was). Check the signature is intact.
            codesign -v "$bin"
            ;;
        linux-x86_64|linux-arm64)
            arch=x86_64; [ "$t" = linux-arm64 ] && arch=aarch64
            need_tc "$arch"
            BLOOD_CPU=generic BLOOD_CC="$tc/gauze-$arch-clang" BLOOD_MUSL_SYSROOT="$tc/sysroot-$arch" \
                blood build --release gauze.main --target "$arch-unknown-linux-musl" -o "$bin"
            "$llvm/llvm-strip" --strip-all "$bin"
            ;;
        *) echo "build-all: unknown target $t" >&2; exit 2 ;;
    esac
    secs=$(( $(date +%s) - start ))
    printf '%-20s %8s bytes  %3ss  %s\n' "gauze-$t" "$(size_of "$bin")" "$secs" "$(file -b "$bin" | cut -c1-90)"
done

(cd "$out" && shasum -a 256 gauze-* | grep -v '\.tar' > SHA256SUMS)
echo "wrote $out/SHA256SUMS"
