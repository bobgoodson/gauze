#!/usr/bin/env python3
"""Check the maintainer agent's plan and carry out only what the rules allow.

The agent never holds a GitHub token. It writes a plan (JSON) and, for a fix, leaves its edits
in the checkout; the workflow turns those edits into a patch and runs risk.py on it. This
script, running in a separate job with the bot's token, validates the plan against fixed rules
and does the allowed parts: labels, one comment, and opening a fix pull request on a
`maintainer/` branch. It never merges, closes, deletes or edits anything else.

  python3 scripts/maintainer/apply_plan.py --plan plan.json --number N --kind issue|pr \
      --author LOGIN [--patch fix.patch --risk risk.json] [--apply] [--human-approved]

Without --apply it prints what it would do (the default). With --apply it needs GH_TOKEN and
GITHUB_REPOSITORY in the environment. Every run appends one JSON line to the audit log
(MAINTAINER_AUDIT, default .maintainer/out/audit.jsonl) and prints it.

Every comment and pull request body is signed here, not by the model:
  "— Bob Bot, an AI agent built with OpenCode. Bob hasn't reviewed this reply."
--human-approved (a person approved this plan) drops the second sentence; workflows never pass it.

Plan format (written by the agent to .maintainer/out/plan.json):
  {"number": 12, "kind": "issue", "summary": "one line for the audit log",
   "labels_add": ["bug", "needs-repro"], "labels_remove": [],
   "comment": "text to post, or null", "duplicate_of": null,
   "needs_bob": false, "needs_bob_reason": "",
   "fix": null | {"title": "dns: ...", "body": "what changed and how it was tested"}}

Tests: python3 scripts/maintainer/apply_plan_tests.py
"""
import datetime
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
LABELS_FILE = os.path.join(ROOT, ".github", "labels.json")

MAX_COMMENT = 3000
MAX_BOT_COMMENTS_PER_DAY = 3
# The signature is added here, never by the model. "Bob hasn't reviewed" goes only when no person
# approved the text; that's the --human-approved flag, which only a person's approval step passes
# (the GitHub workflows never do). Nothing in the plan can turn it off.
SIGNATURE = "\u2014 Bob Bot, an AI agent built with OpenCode."
UNREVIEWED = {"comment": " Bob hasn't reviewed this reply.",
              "pull_request": " Bob hasn't reviewed this pull request."}
# Lines the model might write to sign itself or to claim a review; removed before signing.
FAKE_SIGNATURE = re.compile(r"^.*(\bBob Bot\b.*\bbuilt with OpenCode\b|\bBob (has |hasn.t |has not |did |didn.t )?(reviewed|approved)\b|\b(reviewed|approved) by Bob\b).*$\n?",
                            re.I | re.M)


def signature(what, human_approved=False):
    return "\n\n---\n" + SIGNATURE + ("" if human_approved else UNREVIEWED[what])


FOOTER = signature("comment")  # the longest comment signature, for length checks
# The bot may never change its own rails, even in a pull request for Bob to review.
BOT_FORBIDDEN = (".github/", ".opencode/", "scripts/", "CODEOWNERS", "SECURITY.md", "AGENTS.md",
                 "docs/MAINTAINER.md", "tests/privacy_probe.sh")


def model_labels(path=LABELS_FILE):
    with open(path, encoding="utf-8") as f:
        return {l["name"] for l in json.load(f) if l.get("model")}


def strip_signatures(text):
    return FAKE_SIGNATURE.sub("", text)


def clean_comment(text, author, human_approved=False):
    """Cap length, stop @mentions pinging anyone but the author, stop other bots' triggers, sign."""
    text = strip_signatures(text.replace("\r", ""))[:MAX_COMMENT]

    def at(m):
        return m.group(0) if m.group(1).lower() == (author or "").lower() else "@\u200b" + m.group(1)
    text = re.sub(r"@([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))", at, text)
    text = re.sub(r"(^|\s)/(oc|opencode)\b", lambda m: m.group(1) + "/\u200b" + m.group(2), text, flags=re.I)
    return text.strip() + signature("comment", human_approved)


def patch_paths(patch):
    pairs = re.findall(r"^diff --git a/(\S+) b/(\S+)$", patch, re.M)
    return sorted({p for pair in pairs for p in pair})


def validate(plan, number, kind, author, allowed_labels, patch="", risk=None, human_approved=False):
    """Return (actions, problems). Actions are plain dicts; nothing is done here."""
    problems, actions = [], []
    if not isinstance(plan, dict):
        return [], ["plan is not a JSON object"]
    if plan.get("number") != number:
        problems.append("plan is for #%r, not #%d" % (plan.get("number"), number))
        return [], problems
    if plan.get("kind") != kind:
        problems.append("plan kind %r does not match %s" % (plan.get("kind"), kind))
        return [], problems
    add = [l for l in plan.get("labels_add") or [] if isinstance(l, str)]
    rem = [l for l in plan.get("labels_remove") or [] if isinstance(l, str)]
    for l in add + rem:
        if l not in allowed_labels:
            problems.append("label not allowed for the agent: %s" % l)
    add = [l for l in add if l in allowed_labels]
    rem = [l for l in rem if l in allowed_labels and l not in add]
    dup = plan.get("duplicate_of")
    if dup is not None:
        if isinstance(dup, int) and 0 < dup < number:
            add.append("duplicate")
        else:
            problems.append("duplicate_of must be an earlier issue number")
            dup = None
    if plan.get("needs_bob"):
        add.append("needs-bob")
    add.append("bot-triaged")
    actions.append({"do": "labels", "add": sorted(set(add)), "remove": sorted(set(rem))})
    comment = plan.get("comment")
    if isinstance(comment, str) and comment.strip():
        actions.append({"do": "comment", "body": clean_comment(comment, author, human_approved)})
    fix = plan.get("fix")
    if fix:
        if kind != "issue":
            problems.append("fixes are only opened from issues")
        elif not isinstance(fix, dict) or not isinstance(fix.get("title"), str) or not fix["title"].strip():
            problems.append("fix needs a title")
        elif not patch.strip():
            problems.append("fix planned but the checkout has no changes")
        else:
            paths = patch_paths(patch)
            bad = [p for p in paths if p.startswith(BOT_FORBIDDEN) or p in BOT_FORBIDDEN]
            if bad:
                problems.append("fix touches files the bot may not change: " + ", ".join(bad))
            elif not risk or risk.get("risk") not in ("low", "review", "sensitive"):
                problems.append("fix has no risk classification")
            else:
                labels = sorted(set(risk.get("labels", []) + ["bot-triaged"]))
                body = (strip_signatures(str(fix.get("body") or "").replace("\r", ""))[:MAX_COMMENT].rstrip() +
                        "\n\nFixes #%d\n\n**Risk (scripts/maintainer/risk.py): %s**\n" % (number, risk["risk"]) +
                        "".join("- %s\n" % r for r in risk.get("reasons", [])) +
                        signature("pull_request", human_approved))
                actions.append({"do": "pull_request", "branch": "maintainer/issue-%d" % number,
                                "title": fix["title"].strip()[:120], "body": body, "labels": labels})
    return actions, problems


def gh(args, input_text=None):
    return subprocess.run(["gh"] + args, check=True, capture_output=True, text=True, input=input_text).stdout


def bot_comments_today(repo, number, bot_login):
    since = (datetime.datetime.utcnow() - datetime.timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    out = gh(["api", "repos/%s/issues/%d/comments?since=%s&per_page=100" % (repo, number, since),
              "--jq", '[.[] | select(.user.login == "%s")] | length' % bot_login])
    return int(out.strip() or "0")


def carry_out(actions, repo, number, patch, bot_login):
    done = []
    for a in actions:
        if a["do"] == "labels":
            if a["add"]:
                gh(["api", "-X", "POST", "repos/%s/issues/%d/labels" % (repo, number), "--input", "-"],
                   input_text=json.dumps({"labels": a["add"]}))
            for l in a["remove"]:
                subprocess.run(["gh", "api", "-X", "DELETE", "repos/%s/issues/%d/labels/%s" % (repo, number, l)],
                               capture_output=True)
            done.append("labels")
        elif a["do"] == "comment":
            if bot_comments_today(repo, number, bot_login) >= MAX_BOT_COMMENTS_PER_DAY:
                done.append("comment skipped: daily limit")
                continue
            gh(["api", "-X", "POST", "repos/%s/issues/%d/comments" % (repo, number), "--input", "-"],
               input_text=json.dumps({"body": a["body"]}))
            done.append("comment")
        elif a["do"] == "pull_request":
            git = lambda *c: subprocess.run(["git"] + list(c), check=True, capture_output=True, text=True,
                                            input=patch if c[0] == "apply" else None)
            git("fetch", "--no-tags", "origin", "main")
            git("switch", "-C", a["branch"], "origin/main")
            git("apply", "--index", "-")
            git("commit", "-m", a["title"] + "\n\nFixes #%d" % number)
            git("push", "--force-with-lease", "origin", "HEAD:refs/heads/" + a["branch"])
            existing = gh(["pr", "list", "-R", repo, "--head", a["branch"], "--json", "number", "--jq", ".[0].number"]).strip()
            if not existing:
                gh(["pr", "create", "-R", repo, "--base", "main", "--head", a["branch"], "--title", a["title"],
                    "--body-file", "-"] + sum([["--label", l] for l in a["labels"]], []), input_text=a["body"])
            done.append("pull_request " + a["branch"])
    return done


def main(argv):
    import argparse
    p = argparse.ArgumentParser()
    p.add_argument("--plan", required=True)
    p.add_argument("--number", type=int, required=True)
    p.add_argument("--kind", choices=["issue", "pr"], required=True)
    p.add_argument("--author", default="")
    p.add_argument("--patch")
    p.add_argument("--risk")
    p.add_argument("--apply", action="store_true")
    p.add_argument("--human-approved", action="store_true",
                   help="a person approved this exact plan; drops \"Bob hasn't reviewed\" (never set by workflows)")
    a = p.parse_args(argv)
    try:
        with open(a.plan, encoding="utf-8") as f:
            plan = json.load(f)
    except (OSError, ValueError) as e:
        plan, err = None, str(e)
    patch, risk = "", None
    if a.patch and os.path.exists(a.patch):
        with open(a.patch, encoding="utf-8") as f:
            patch = f.read()
    if a.risk and os.path.exists(a.risk):
        with open(a.risk, encoding="utf-8") as f:
            risk = json.load(f)
    if plan is None:
        actions, problems = [], ["no readable plan: " + err]
    else:
        actions, problems = validate(plan, a.number, a.kind, a.author, model_labels(), patch, risk,
                                    a.human_approved)
    record = {"time": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"), "number": a.number,
              "kind": a.kind, "summary": (plan or {}).get("summary", "")[:200] if isinstance(plan, dict) else "",
              "actions": [x["do"] for x in actions], "problems": problems, "applied": False,
              "human_approved": a.human_approved}
    if a.apply and actions:
        repo = os.environ["GITHUB_REPOSITORY"]
        record["done"] = carry_out(actions, repo, a.number, patch, os.environ.get("MAINTAINER_BOT_LOGIN", ""))
        record["applied"] = True
    else:
        record["would_do"] = actions
    line = json.dumps(record)
    audit = os.environ.get("MAINTAINER_AUDIT", os.path.join(".maintainer", "out", "audit.jsonl"))
    os.makedirs(os.path.dirname(audit) or ".", exist_ok=True)
    with open(audit, "a", encoding="utf-8") as f:
        f.write(line + "\n")
    print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
