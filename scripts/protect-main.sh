#!/bin/sh
# Branch protection for main. NOT run yet: run it on launch day, after the repository is public.
#
#   scripts/protect-main.sh                       # dry run: print the request
#   scripts/protect-main.sh --apply               # send it (needs Bob's gh login: repo admin)
#   REQUIRED_CHECKS="check,test (ubuntu-latest)" scripts/protect-main.sh --apply
#
# What it sets on main:
#   - required status checks: the CI jobs (REQUIRED_CHECKS, comma-separated job names exactly
#     as GitHub shows them under a pull request's checks; by default the names of the checks
#     that ran on main's latest commit, minus the maintainer's own), and the branch must be up
#     to date before merging
#   - pull requests required, 0 approvals in general, but "Require review from Code Owners":
#     anything .github/CODEOWNERS gives to @bobgoodson (the DNS core, dashboard server, parser,
#     privacy probe, vendor/, manifests, workflows, the bot's rails) needs Bob's approval
#   - stale approvals dismissed on new commits; no force pushes; no deleting main
#   - enforce_admins off: Bob (an admin) can still push directly or merge in an emergency, and
#     the build helpers' direct commits keep working while he's the only admin
#
# GitHub Free does not offer branch protection on PRIVATE repositories (the API answers 403
# "Upgrade to GitHub Pro or make this repository public"). It works once the repo is public.
set -eu
repo=${GAUZE_REPO:-bobgoodson/gauze}
apply=${1:-}

checks=${REQUIRED_CHECKS:-}
if [ -z "$checks" ]; then
    sha=$(gh api "repos/$repo/commits/main" --jq .sha)
    checks=$(gh api "repos/$repo/commits/$sha/check-runs?per_page=100" \
        --jq '[.check_runs[].name | select(test("^(classify|think|apply|merge)$") | not)] | unique | join("\n")')
fi
if [ -z "$checks" ]; then
    echo "protect-main: no CI checks found on main; set REQUIRED_CHECKS (e.g. REQUIRED_CHECKS=check,test)" >&2
    exit 2
fi

body=$(CHECKS="$checks" python3 - <<'EOF'
import json, os
# One check per line; a comma list is accepted too when no name contains a comma.
sep = "\n" if "\n" in os.environ["CHECKS"] else ","
contexts = [c.strip() for c in os.environ["CHECKS"].split(sep) if c.strip()]
print(json.dumps({
    "required_status_checks": {"strict": True, "contexts": contexts},
    "enforce_admins": False,
    "required_pull_request_reviews": {
        "dismiss_stale_reviews": True,
        "require_code_owner_reviews": True,
        "required_approving_review_count": 0,
        "require_last_push_approval": False,
    },
    "restrictions": None,
    "required_linear_history": True,
    "allow_force_pushes": False,
    "allow_deletions": False,
    "required_conversation_resolution": False,
    "block_creations": False,
}, indent=2))
EOF
)

echo "Branch protection for $repo main (required checks: $(printf '%s' "$checks" | tr '\n' ';')):"
echo "$body"
if [ "$apply" = --apply ]; then
    printf '%s' "$body" | gh api -X PUT "repos/$repo/branches/main/protection" --input - >/dev/null
    echo "Done. Check: https://github.com/$repo/settings/branches"
else
    echo "(dry run: add --apply to send it)"
fi
