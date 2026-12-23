#!/bin/sh
# Copies the social preview and icons from docs/brand/ into site/, and screenshots the landing
# page into docs/launch/, with a throwaway headless Chrome profile.
set -eu
cd "$(dirname "$0")/../.."
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
prof=$(mktemp -d)
trap 'rm -rf "$prof"' EXIT
shot() { # out width height scale url
    "$CHROME" --headless=new --user-data-dir="$prof" --no-first-run --hide-scrollbars --mute-audio \
        --force-device-scale-factor="$4" --window-size="$2,$3" --screenshot="$1" "$5" >/dev/null 2>&1
}
here=$(pwd)
cp docs/brand/png/og-1200x630.png site/og.png
cp docs/brand/png/apple-touch-icon.png site/apple-touch-icon.png
cp docs/brand/png/favicon.ico site/favicon.ico
cp docs/brand/svg/favicon.svg site/favicon.svg
cp docs/brand/svg/gauze-lockup-small.svg site/gauze.svg
mkdir -p docs/launch
python3 -m http.server 8731 --bind 127.0.0.1 --directory site >/dev/null 2>&1 &
srv=$!
sleep 1
node scripts/site/shoot.mjs "http://127.0.0.1:8731/" docs/launch/site
shot docs/launch/site-404.png 1440 900 1 "http://127.0.0.1:8731/404.html"
kill $srv 2>/dev/null; wait $srv 2>/dev/null || true
