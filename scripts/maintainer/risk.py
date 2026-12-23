#!/usr/bin/env python3
"""Classify a change to Gauze as low risk, review or sensitive, by path and by content.

This is the only thing that decides whether the maintainer bot may merge a pull request on its
own. It is deliberately not the model's judgement: a fixed path allowlist plus a few content
rules that a stranger's text can't argue with.

  python3 scripts/maintainer/risk.py --git BASE HEAD        # diff two commits in this repo
  python3 scripts/maintainer/risk.py --diff FILE            # a unified diff (`-` = stdin)
  ... --require-low                                         # exit 1 unless the result is low

Prints JSON: {"risk": "low"|"review"|"sensitive", "labels": [...], "reasons": [...],
"files": [{"path", "class", "reason"}], "checks": [...]}. "checks" lists extra checks the
caller must run before merging ("embed": web/assets.blood must match web/ui, verified with the
base branch's embed.py).

  low        auto-merge allowed once CI is green: documentation, wording in the dashboard,
             added domains in the built-in service and workaround lists.
  review     a person merges it (Bob). Everything not on the allowlist.
  sensitive  Bob reviews it with care (private notification, code-owner review): the DNS core and
             dashboard server (the privacy contract), the DNS parser, the privacy probe,
             security and sign-in code, dependencies and manifests, workflows, the bot's rails.

Standard library only; Python 3.9+. Tests: python3 scripts/maintainer/risk_tests.py
"""
import fnmatch
import json
import re
import subprocess
import sys

ORDER = {"low": 0, "review": 1, "sensitive": 2}

# (glob, label, reason). First match wins. Globs use fnmatch: `*` crosses `/`.
SENSITIVE = [
    ("core/*", "privacy-boundary", "DNS core: gauze.core.serve / handle see every query"),
    ("web/auth*", "security", "dashboard sign-in and sessions"),
    ("web/http*", "security", "dashboard HTTP parsing"),
    ("web/assets.blood", None, None),  # handled by the UI rule below; listed so it isn't caught by web/*.blood
    ("web/*.blood", "privacy-boundary", "dashboard server: gauze.web.serve sees every request"),
    ("dns/*", "privacy-boundary", "DNS wire-format parser (hostile input)"),
    ("peer/*", "privacy-boundary", "the one C call on the query path"),
    ("vendor/*", "privacy-boundary", "vendored TLS"),
    ("store/*", "privacy-boundary", "the only package that writes to disk"),
    ("dhcp/*", "security", "DHCP takeover (touches the home network)"),
    ("app/*", "privacy-boundary", "wiring, host access, service install"),
    ("tests/privacy_probe.sh", "privacy-boundary", "the privacy probe itself"),
    ("*package.blood", "dependencies", "package manifest (deps, caps, ffi)"),
    ("workspace.blood", "dependencies", "workspace manifest"),
    (".blood/*", "dependencies", "Blood tool state"),
    (".github/*", "workflows", "GitHub workflows, templates, code owners"),
    (".opencode/*", "workflows", "the maintainer agent's prompt and permissions"),
    ("scripts/*", "workflows", "repository scripts (the maintainer's rails)"),
    ("install.sh", "security", "the one-line installer"),
    ("Dockerfile", "security", "the container image"),
    (".dockerignore", "security", "the container image"),
    ("packaging/*", "security", "release packaging"),
    ("SECURITY.md", "security", "security policy"),
    ("CODEOWNERS", "workflows", "code owners"),
    ("AGENTS.md", "workflows", "instructions every agent reads"),
    ("SPEC.md", "privacy-boundary", "the specification and privacy promise"),
    ("README.md", "privacy-boundary", "the public privacy promise"),
    ("LICENSE", "security", "licence"),
    ("THIRD-PARTY-NOTICES.md", "security", "licences of vendored code"),
    (".gitattributes", "workflows", "git attributes"),
    ("docs/MAINTAINER.md", "workflows", "the maintainer's own rules"),
]

DOCS_LOW = ["docs/*.md"]
UI_TEXT = {"web/ui/app.js": "js", "web/ui/index.html": "html"}
DATA_FILES = {"filter/tables.blood": ("services", "bypass_names")}

MAX_FILES = 10
MAX_LINES = 300
MAX_DOMAINS = 25

# Hosts a documentation change may link to without a person looking.
DOC_HOSTS = (
    "github.com/bobgoodson/gauze", "github.com/anomalyco/blood", "gauze.dev", "opencode.ai",
    "blood-lang.org", "docs.github.com", "www.contributor-covenant.org", "datatracker.ietf.org",
    "www.rfc-editor.org",
)
DOC_FORBIDDEN = re.compile(
    r"(\bcurl\b|\bwget\b|\bsudo\b|\|\s*(ba|z)?sh\b|\bbash\s+-c\b|<\s*script|<\s*iframe|javascript:|data:[a-z]+/|\beval\b|chmod\s)",
    re.I)
URL = re.compile(r"[a-z][a-z0-9+.-]*://[^\s)>\]\"']*", re.I)

# Names so widely used that adding one to a block list breaks the house. A pull request that
# adds one always goes to a person.
NEVER_BLOCK = (
    "google.com", "googleapis.com", "gstatic.com", "googleusercontent.com", "apple.com",
    "icloud.com", "mzstatic.com", "microsoft.com", "windows.com", "windowsupdate.com", "live.com",
    "office.com", "amazon.com", "amazonaws.com", "cloudfront.net", "akamai.net", "akamaiedge.net",
    "akamaized.net", "cloudflare.com", "cloudflare.net", "fastly.net", "github.com", "gauze.home",
    "home.arpa", "local", "arpa", "in-addr.arpa", "ip6.arpa", "doh.dns.apple.com", "bbc.co.uk",
    "gov.uk", "nhs.uk",
)
DOMAIN = r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]"
DOMAIN_LINE = re.compile(r'^\s*(?:"' + DOMAIN + r'",\s*)+$')
DOMAIN_ITEM = re.compile(r'"(' + DOMAIN + r')"')
COMMENT_LINE = re.compile(r"^\s*//[^\n]*$")

JS_STRING = re.compile(r'"(?:[^"\\\n]|\\.)*"|\'(?:[^\'\\\n]|\\.)*\'|`(?:[^`\\$\n]|\\.|\$(?!\{))*`')
HTML_TEXT = re.compile(r">([^<>]*)<")
BAD_TEXT = re.compile(r"(<|>|://|javascript:|\$\{|\\u|\\x|^\s*/)", re.I)


class FileDiff:
    def __init__(self, path):
        self.path = path
        self.old_path = None
        self.new_file = False
        self.deleted = False
        self.binary = False
        self.mode_change = False
        self.symlink = False
        self.hunks = []  # [(header_context, [(sign, text)])]

    def lines(self, sign):
        return [t for _, ls in self.hunks for s, t in ls if s == sign]


def parse_diff(text):
    """Parse `git diff` output (no renames) into FileDiffs."""
    files = []
    cur = None
    hunk = None
    for raw in text.splitlines():
        if raw.startswith("diff --git "):
            m = re.match(r"diff --git a/(.+?) b/(.+)$", raw)
            cur = FileDiff(m.group(2) if m else raw[11:])
            if m:
                cur.old_path = m.group(1)
            files.append(cur)
            hunk = None
            continue
        if cur is None:
            continue
        if hunk is None or not (raw[:1] in (" ", "+", "-", "\\") or raw == ""):
            if raw.startswith("new file mode"):
                cur.new_file = True
                cur.symlink = cur.symlink or raw.endswith("120000")
                cur.mode_change = cur.mode_change or raw.endswith("755")
                continue
            if raw.startswith("deleted file mode"):
                cur.deleted = True
                continue
            if raw.startswith(("old mode", "new mode")):
                cur.mode_change = True
                cur.symlink = cur.symlink or raw.endswith("120000")
                continue
            if raw.startswith(("rename from", "rename to", "copy from", "copy to", "similarity index")):
                cur.mode_change = True  # renames are never low risk
                continue
            if raw.startswith(("Binary files", "GIT binary patch")):
                cur.binary = True
                continue
            if raw.startswith("+++ "):
                if raw[4:] != "/dev/null" and raw[4:].startswith("b/"):
                    cur.path = raw[6:]
                continue
            if raw.startswith("--- ") or raw.startswith("index "):
                continue
            if raw.startswith("@@"):
                m = re.match(r"@@ [^@]* @@ ?(.*)$", raw)
                hunk = (m.group(1) if m else "", [])
                cur.hunks.append(hunk)
                continue
            continue
        if raw.startswith("@@"):
            m = re.match(r"@@ [^@]* @@ ?(.*)$", raw)
            hunk = (m.group(1) if m else "", [])
            cur.hunks.append(hunk)
        elif raw[:1] in ("+", "-"):
            hunk[1].append((raw[0], raw[1:]))
        elif raw.startswith("\\"):
            pass
        else:
            hunk[1].append((" ", raw[1:]))
    return files


def match(path, globs):
    return any(fnmatch.fnmatchcase(path, g) for g in globs)


def change_blocks(fd):
    """Contiguous runs of removed/added lines, per hunk: [([removed], [added])]."""
    out = []
    for _, ls in fd.hunks:
        rem, add = [], []
        for s, t in ls + [(" ", "")]:
            if s == "-":
                rem.append(t)
            elif s == "+":
                add.append(t)
            elif rem or add:
                out.append((rem, add))
                rem, add = [], []
    return out


def check_docs(fd):
    for line in fd.lines("+"):
        if DOC_FORBIDDEN.search(line):
            return "adds a command or script (curl, sudo, | sh, <script>...) to the docs"
        for url in URL.findall(line):
            u = url.split("://", 1)[1].lower()
            if not any(u == h or u.startswith(h + "/") for h in DOC_HOSTS) or not url.lower().startswith("https://"):
                return "adds a link outside the allowlist: " + url[:80]
    return None


def mask(line, kind):
    if kind == "js":
        found = JS_STRING.findall(line)
        return JS_STRING.sub('"S"', line), [s[1:-1] for s in found]
    found = HTML_TEXT.findall(line)
    return HTML_TEXT.sub(">T<", line), found


def check_ui_text(fd, kind):
    if fd.new_file or fd.deleted:
        return "adds or deletes a dashboard file"
    blocks = change_blocks(fd)
    if not blocks:
        return None
    for rem, add in blocks:
        if len(rem) != len(add):
            return "changes the dashboard's code, not just its wording (line counts differ)"
        for old, new in zip(rem, add):
            mo, so = mask(old, kind)
            mn, sn = mask(new, kind)
            if mo != mn or len(so) != len(sn):
                return "changes the dashboard's code, not just its wording"
            for a, b in zip(so, sn):
                if a == b:
                    continue
                if kind == "js" and " " not in a.strip():
                    return "changes a string that looks like an identifier, path or key: " + a[:40]
                if BAD_TEXT.search(b):
                    return "new wording contains markup, a link or an escape"
                if kind == "html" and not a.strip():
                    return "adds text where there was none"
    return None


def check_data(fd, functions):
    if fd.new_file or fd.deleted:
        return "adds or deletes a data file", 0
    removed, added = set(), []
    for ctx, _ in fd.hunks:
        fn = re.search(r"\bfn\s+([a-z_0-9]+)", ctx or "")
        if fn and fn.group(1) not in functions:
            return "changes something other than the service or workaround lists (in %s)" % fn.group(1), 0
    for line in fd.lines("-"):
        if COMMENT_LINE.match(line) or not line.strip():
            continue
        if not DOMAIN_LINE.match(line):
            return "changes code in the data file, not just domain lists", 0
        removed.update(DOMAIN_ITEM.findall(line))
    for line in fd.lines("+"):
        if COMMENT_LINE.match(line) or not line.strip():
            continue
        if not DOMAIN_LINE.match(line):
            return "changes code in the data file, not just domain lists", 0
        added.extend(DOMAIN_ITEM.findall(line))
    gone = removed - set(added)
    if gone:
        return "removes domains from a list: " + ", ".join(sorted(gone)[:5]), 0
    new = [d for d in added if d not in removed]
    for d in new:
        if any(d == n or d.endswith("." + n) for n in NEVER_BLOCK):
            return "adds a widely used name that would break the house: " + d, 0
    if len(new) > MAX_DOMAINS:
        return "adds more than %d domains at once" % MAX_DOMAINS, 0
    return None, len(new)


def classify_file(fd):
    """(class, label, reason) for one file."""
    p = fd.path
    for glob, label, reason in SENSITIVE:
        if fnmatch.fnmatchcase(p, glob) or (fd.old_path and fnmatch.fnmatchcase(fd.old_path, glob)):
            if label is None:
                break
            return "sensitive", label, reason
    if fd.old_path and fd.old_path != p:
        return "review", None, "renames a file"
    if fd.binary or fd.symlink or fd.mode_change:
        return "review", None, "binary, symlink or file-mode change"
    if p == "web/assets.blood":
        return "low", "ui-text", "regenerated dashboard bundle (must match web/ui: embed check)"
    if match(p, DOCS_LOW):
        if fd.deleted:
            return "review", "docs", "deletes a document"
        why = check_docs(fd)
        return ("review", "docs", why) if why else ("low", "docs", "documentation")
    if p in UI_TEXT:
        why = check_ui_text(fd, UI_TEXT[p])
        return ("review", "ui-text", why) if why else ("low", "ui-text", "dashboard wording only")
    if p in DATA_FILES:
        why, n = check_data(fd, DATA_FILES[p])
        return ("review", "blocklist-data", why) if why else ("low", "blocklist-data", "adds %d domain(s) to built-in lists" % n)
    return "review", None, "not on the low-risk allowlist"


def classify(diff_text):
    files = parse_diff(diff_text)
    result = {"risk": "low", "labels": [], "reasons": [], "files": [], "checks": []}
    if not files:
        result["risk"] = "review"
        result["reasons"].append("empty or unreadable diff")
        return result
    changed = 0
    labels = set()
    for fd in files:
        cls, label, reason = classify_file(fd)
        changed += len(fd.lines("+")) + len(fd.lines("-"))
        result["files"].append({"path": fd.path, "class": cls, "reason": reason})
        if label:
            labels.add(label)
        if ORDER[cls] > ORDER[result["risk"]]:
            result["risk"] = cls
        if cls != "low":
            result["reasons"].append("%s: %s" % (fd.path, reason))
    paths = {f["path"] for f in result["files"]}
    if "web/assets.blood" in paths:
        result["checks"].append("embed")
        if not paths & set(UI_TEXT):
            result["risk"] = max(result["risk"], "review", key=ORDER.get)
            result["reasons"].append("web/assets.blood changed without a web/ui change")
    if result["risk"] == "low":
        if len(files) > MAX_FILES:
            result["risk"] = "review"
            result["reasons"].append("more than %d files" % MAX_FILES)
        if changed > MAX_LINES:
            result["risk"] = "review"
            result["reasons"].append("more than %d changed lines" % MAX_LINES)
    labels.add({"low": "low-risk", "review": "needs-bob", "sensitive": "needs-bob"}[result["risk"]])
    result["labels"] = sorted(labels)
    return result


def main(argv):
    require_low = "--require-low" in argv
    args = [a for a in argv if a != "--require-low"]
    if len(args) == 3 and args[0] == "--git":
        text = subprocess.run(
            ["git", "diff", "--no-ext-diff", "--no-color", "--no-renames", "--binary", args[1], args[2]],
            check=True, capture_output=True, text=True).stdout
    elif len(args) == 2 and args[0] == "--diff":
        if args[1] == "-":
            text = sys.stdin.read()
        else:
            with open(args[1], encoding="utf-8", errors="replace") as f:
                text = f.read()
    else:
        sys.exit(__doc__)
    result = classify(text)
    print(json.dumps(result, indent=2))
    return 1 if require_low and result["risk"] != "low" else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
