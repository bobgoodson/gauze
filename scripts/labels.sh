#!/bin/sh
# Create or update the repository's labels from .github/labels.json.
#
#   scripts/labels.sh            # dry run: print the gh commands
#   scripts/labels.sh --apply    # run them (needs `gh` signed in with admin or write access)
#
# Safe to run again: `gh label create --force` updates a label that already exists. Labels not
# in the file are left alone. "model": true in the file marks labels the maintainer agent may
# set; the rest are set only by scripts (risk.py, apply_plan.py) or by people.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
repo=${GAUZE_REPO:-bobgoodson/gauze}
apply=${1:-}

python3 - "$here/.github/labels.json" <<'EOF' | while IFS="$(printf '\t')" read -r name color desc; do
import json, sys
for l in json.load(open(sys.argv[1])):
    print("\t".join([l["name"], l["color"], l["description"]]))
EOF
    if [ "$apply" = --apply ]; then
        gh label create "$name" --repo "$repo" --color "$color" --description "$desc" --force
    else
        printf 'gh label create %s --repo %s --color %s --description "%s" --force\n' "$name" "$repo" "$color" "$desc"
    fi
done
[ "$apply" = --apply ] || echo "(dry run: add --apply to create them)"
