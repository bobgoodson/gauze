#!/bin/sh
# Gauze installer: downloads the right Gauze binary for this machine from GitHub releases,
# checks its SHA-256 against the release's SHA256SUMS, and puts it in /usr/local/bin.
#
#   curl -fsSL https://raw.githubusercontent.com/bobgoodson/gauze/main/packaging/install.sh | sh
#
# (https://gauze.dev/install.sh will serve this same file once the domain is set up.)
#
# Downloads come from https://github.com/bobgoodson/gauze/releases/latest/download/<asset>.
# It changes nothing else: no service, no DNS settings. The one exception is macOS with the
# application firewall switched on: there it adds Gauze to the firewall's allowed list (asking
# for your password with sudo), because otherwise other devices in the house can't reach it.
# Start Gauze afterwards with
#   sudo gauze install
#
# Options (environment variables):
#   GAUZE_VERSION=0.1.0      a specific release (default: the latest; the newest pre-release
#                            while there are only pre-releases)
#   GAUZE_INSTALL_DIR=DIR    where to put the binary (default: /usr/local/bin)
#   GAUZE_REPO=owner/name    GitHub repository (default: bobgoodson/gauze)
#   GAUZE_BASE_URL=URL       download from here instead of GitHub (testing, mirrors); must hold
#                            the asset and SHA256SUMS
#   GAUZE_SKIP_FIREWALL=1    macOS: leave the application firewall alone (tests; or do it yourself)
set -eu

repo=${GAUZE_REPO:-bobgoodson/gauze}
version=${GAUZE_VERSION:-latest}
dest=${GAUZE_INSTALL_DIR:-/usr/local/bin}

say() { printf '%s\n' "$*"; }
die() { printf 'gauze install: %s\n' "$*" >&2; exit 1; }

case $(uname -s) in
    Linux) os=linux ;;
    Darwin) os=macos ;;
    *) die "Gauze runs on Linux and macOS; this is $(uname -s)." ;;
esac
case $(uname -m) in
    x86_64|amd64) arch=x86_64 ;;
    aarch64|arm64) arch=arm64 ;;
    armv7l|armv6l)
        die "this is a 32-bit ARM system. Gauze needs a 64-bit OS (on a Raspberry Pi, install the 64-bit Raspberry Pi OS)." ;;
    *) die "no Gauze build for $(uname -m) yet." ;;
esac
if [ "$os" = macos ] && [ "$arch" != arm64 ]; then
    die "the macOS build is for Apple silicon (M1 or newer) only."
fi
asset=gauze-$os-$arch

if [ -n "${GAUZE_BASE_URL:-}" ]; then
    base=$GAUZE_BASE_URL
elif [ "$version" = latest ]; then
    base=https://github.com/$repo/releases/latest/download
else
    case $version in v*) ;; *) version=v$version ;; esac
    base=https://github.com/$repo/releases/download/$version
fi

if command -v curl >/dev/null 2>&1; then
    fetch() { curl -fsSL --proto '=https,file' --tlsv1.2 -o "$2" "$1"; }
elif command -v wget >/dev/null 2>&1; then
    fetch() { wget -q -O "$2" "$1"; }
else
    die "needs curl or wget."
fi
if command -v sha256sum >/dev/null 2>&1; then
    sha256() { sha256sum "$1" | cut -d' ' -f1; }
elif command -v shasum >/dev/null 2>&1; then
    sha256() { shasum -a 256 "$1" | cut -d' ' -f1; }
else
    die "needs sha256sum or shasum to check the download."
fi

tmp=$(mktemp -d 2>/dev/null || mktemp -d -t gauze)
trap 'rm -rf "$tmp"' EXIT INT TERM

if [ -z "${GAUZE_BASE_URL:-}" ] && [ "$version" = latest ] && ! fetch "$base/SHA256SUMS" "$tmp/SHA256SUMS" 2>/dev/null; then
    # GitHub's "latest" skips pre-releases; while there are only pre-releases, take the newest one.
    fetch "https://api.github.com/repos/$repo/releases?per_page=1" "$tmp/releases.json" ||
        die "couldn't find a Gauze release on GitHub ($repo)."
    version=$(sed -n 's/^ *"tag_name": *"\([^"]*\)".*/\1/p' "$tmp/releases.json" | head -n 1)
    [ -n "$version" ] || die "couldn't find a Gauze release on GitHub ($repo)."
    base=https://github.com/$repo/releases/download/$version
fi

say "Downloading Gauze ($asset, $version)..."
fetch "$base/$asset" "$tmp/$asset" || die "download failed: $base/$asset"
fetch "$base/SHA256SUMS" "$tmp/SHA256SUMS" || die "download failed: $base/SHA256SUMS"

want=$(awk -v a="$asset" '$2 == a || $2 == "*" a { print $1; exit }' "$tmp/SHA256SUMS")
[ -n "$want" ] || die "SHA256SUMS has no entry for $asset."
got=$(sha256 "$tmp/$asset")
[ "$got" = "$want" ] || die "checksum mismatch for $asset (expected $want, got $got). Nothing was installed."
say "Checksum OK."

chmod 0755 "$tmp/$asset"
sudo=
mkdir -p "$dest" 2>/dev/null || true
if [ ! -d "$dest" ] || [ ! -w "$dest" ]; then
    [ "$(id -u)" -eq 0 ] || { command -v sudo >/dev/null 2>&1 && sudo="sudo"; } ||
        die "can't write to $dest; run as root or set GAUZE_INSTALL_DIR."
fi
$sudo mkdir -p "$dest"
# Write next to the target then rename, so a running Gauze is never half-overwritten.
$sudo cp "$tmp/$asset" "$dest/.gauze.new"
$sudo mv -f "$dest/.gauze.new" "$dest/gauze"

say "Installed $dest/gauze."

# macOS application firewall: when it is on, it silently drops incoming DNS and dashboard
# connections to a program it hasn't been told about. Allow Gauze explicitly. (A binary
# downloaded with curl isn't quarantined, so there is no Gatekeeper prompt.)
if [ "$os" = macos ] && [ -z "${GAUZE_SKIP_FIREWALL:-}" ]; then
    fw=/usr/libexec/ApplicationFirewall/socketfilterfw
    if [ -x "$fw" ] && "$fw" --getglobalstate 2>/dev/null | grep -qi "enabled"; then
        say ""
        say "The macOS firewall is on: allowing Gauze through it (you may be asked for your password)."
        fsudo=
        [ "$(id -u)" -eq 0 ] || fsudo=sudo
        if $fsudo "$fw" --add "$dest/gauze" >/dev/null && $fsudo "$fw" --unblockapp "$dest/gauze" >/dev/null; then
            say "Firewall: Gauze is allowed."
        else
            say "Couldn't change the firewall. Run these yourself, or other devices won't reach Gauze:"
            say "  sudo $fw --add $dest/gauze"
            say "  sudo $fw --unblockapp $dest/gauze"
        fi
    fi
fi
say ""
say "Next, start it as a service (it keeps running after restarts):"
say "  sudo gauze install"
say "Then open the dashboard it prints (http://<this machine's address>/) to finish setup."
