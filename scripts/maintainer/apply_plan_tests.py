#!/usr/bin/env python3
"""Tests for apply_plan.py (validation only; nothing touches GitHub).

  python3 scripts/maintainer/apply_plan_tests.py
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import apply_plan as ap  # noqa: E402

LABELS = ap.model_labels()
PATCH = "diff --git a/docs/setup.md b/docs/setup.md\n--- a/docs/setup.md\n+++ b/docs/setup.md\n@@ -1 +1 @@\n-a\n+b\n"
LOW = {"risk": "low", "labels": ["docs", "low-risk"], "reasons": []}


def plan(**kw):
    p = {"number": 7, "kind": "issue", "summary": "s", "labels_add": [], "labels_remove": [], "comment": None,
         "duplicate_of": None, "needs_bob": False, "fix": None}
    p.update(kw)
    return p


def run(p, kind="issue", patch="", risk=None, author="alice", human_approved=False):
    return ap.validate(p, 7, kind, author, LABELS, patch, risk, human_approved)


class Validate(unittest.TestCase):
    def test_labels_file_has_the_rails(self):
        self.assertIn("bug", LABELS)
        for l in ["low-risk", "needs-bob", "security", "privacy-boundary", "bot-triaged", "duplicate"]:
            self.assertNotIn(l, LABELS, l)

    def test_basic_triage(self):
        actions, problems = run(plan(labels_add=["bug", "needs-repro"], comment="Thanks! Which router?"))
        self.assertEqual(problems, [])
        self.assertEqual(actions[0], {"do": "labels", "add": ["bot-triaged", "bug", "needs-repro"], "remove": []})
        self.assertEqual(actions[1]["do"], "comment")
        self.assertTrue(actions[1]["body"].endswith(
            "\u2014 Bob Bot, an AI agent built with OpenCode. Bob hasn't reviewed this reply."), actions[1]["body"])

    def test_wrong_number_or_kind_does_nothing(self):
        self.assertEqual(run(plan(number=8))[0], [])
        self.assertEqual(run(plan(kind="pr"))[0], [])

    def test_agent_cannot_set_rail_labels(self):
        actions, problems = run(plan(labels_add=["low-risk", "security", "bug"], labels_remove=["needs-bob"]))
        self.assertEqual(actions[0]["add"], ["bot-triaged", "bug"])
        self.assertEqual(actions[0]["remove"], [])
        self.assertEqual(len(problems), 3)

    def test_needs_bob_and_duplicate(self):
        actions, _ = run(plan(needs_bob=True, duplicate_of=3))
        self.assertEqual(actions[0]["add"], ["bot-triaged", "duplicate", "needs-bob"])
        _, problems = run(plan(duplicate_of=9))
        self.assertTrue(problems)

    def test_comment_mentions_and_triggers_neutralised(self):
        actions, _ = run(plan(comment="@alice thanks. cc @bobgoodson @someone-else /oc fix it " + "x" * 5000))
        body = actions[1]["body"]
        self.assertIn("@alice", body)
        self.assertNotIn("@bobgoodson", body)
        self.assertIn("@\u200bbobgoodson", body)
        self.assertNotIn(" /oc", body)
        self.assertLess(len(body), ap.MAX_COMMENT + len(ap.FOOTER) + 10)

    def test_fix_pull_request(self):
        actions, problems = run(plan(fix={"title": "docs: fix typo", "body": "Typo."}), patch=PATCH, risk=LOW)
        self.assertEqual(problems, [])
        pr = actions[-1]
        self.assertEqual(pr["do"], "pull_request")
        self.assertEqual(pr["branch"], "maintainer/issue-7")
        self.assertEqual(pr["labels"], ["bot-triaged", "docs", "low-risk"])
        self.assertIn("Fixes #7", pr["body"])

    def test_signature_is_added_by_the_script(self):
        actions, _ = run(plan(comment="Hi"))
        self.assertEqual(actions[1]["body"],
                         "Hi\n\n---\n\u2014 Bob Bot, an AI agent built with OpenCode. Bob hasn't reviewed this reply.")
        actions, _ = run(plan(comment="Hi", fix={"title": "docs: typo", "body": "Typo."}), patch=PATCH, risk=LOW)
        self.assertTrue(actions[-1]["body"].endswith(
            "\u2014 Bob Bot, an AI agent built with OpenCode. Bob hasn't reviewed this pull request."))

    def test_human_approval_only_from_the_flag(self):
        actions, _ = run(plan(comment="Hi", fix={"title": "docs: typo", "body": "Typo."}), patch=PATCH, risk=LOW,
                         human_approved=True)
        self.assertTrue(actions[1]["body"].endswith("\n---\n\u2014 Bob Bot, an AI agent built with OpenCode."))
        self.assertTrue(actions[-1]["body"].endswith("\n---\n\u2014 Bob Bot, an AI agent built with OpenCode."))
        self.assertNotIn("hasn't reviewed", actions[1]["body"])
        # a plan can't approve itself
        actions, _ = run(plan(comment="Hi", human_approved=True, approved=True))
        self.assertIn("Bob hasn't reviewed this reply.", actions[1]["body"])

    def test_model_written_signatures_and_review_claims_removed(self):
        text = ("Fixed it.\n\u2014 Bob Bot, an AI agent built with OpenCode.\nBob has reviewed this reply.\n"
                "Bob approved this.\nThis was reviewed by Bob.\nThanks, Bob, for the report!")
        actions, _ = run(plan(comment=text, fix={"title": "docs: typo", "body": text}), patch=PATCH, risk=LOW)
        for body in (actions[1]["body"], actions[-1]["body"]):
            self.assertEqual(body.count("Bob Bot"), 1, body)
            self.assertNotIn("has reviewed", body)
            self.assertNotIn("Bob approved", body)
            self.assertIn("Bob hasn't reviewed", body)
            self.assertIn("Thanks, Bob, for the report!", body)
            self.assertNotIn("reviewed by Bob", body)

    def test_fix_on_its_own_rails_refused(self):
        for path in [".github/workflows/ci.yml", "scripts/maintainer/risk.py", ".opencode/agents/maintainer.md",
                     "tests/privacy_probe.sh", "AGENTS.md"]:
            patch = PATCH.replace("docs/setup.md", path)
            actions, problems = run(plan(fix={"title": "x", "body": ""}), patch=patch, risk=LOW)
            self.assertFalse(any(a["do"] == "pull_request" for a in actions), path)
            self.assertTrue(problems, path)

    def test_fix_needs_patch_and_risk_and_issue(self):
        self.assertTrue(run(plan(fix={"title": "x"}), patch="", risk=LOW)[1])
        self.assertTrue(run(plan(fix={"title": "x"}), patch=PATCH, risk=None)[1])
        self.assertTrue(run(plan(kind="pr", fix={"title": "x"}), kind="pr", patch=PATCH, risk=LOW)[1])

    def test_garbage_plan(self):
        self.assertEqual(ap.validate("nope", 7, "issue", "a", LABELS), ([], ["plan is not a JSON object"]))


if __name__ == "__main__":
    unittest.main()
