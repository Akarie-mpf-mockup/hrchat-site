#!/usr/bin/env python3
"""Require source-bound review evidence for product changes in a pull request.

Evidence consistency is not proof of human approval, visual quality, or review
of articles generated outside Git. Those require separate production evidence.
"""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys

sys.dont_write_bytecode = True
from check import require, validate, validate_review


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], stderr=subprocess.PIPE)


def revision(root, value):
    require(isinstance(value, str) and bool(re.fullmatch(r"[0-9a-f]{40}", value)), "expected full source commit")
    require(git(root, "rev-parse", "--verify", value + "^{commit}").decode().strip() == value,
            "source commit missing")
    return value


def policy_file(name):
    return (name in {"AGENTS.md", "CLAUDE.md", "site-profile.md", "README.md"}
            or name.startswith(".web-standards/") or name.startswith(".github/workflows/"))


def product_tree(root, commit):
    entries = {}
    for raw in git(root, "ls-tree", "-r", "-z", "--full-tree", commit).split(b"\0"):
        if raw:
            metadata, name = raw.split(b"\t", 1)
            if not policy_file(name.decode("utf-8")):
                entries[name] = metadata
    return entries


def committed_evidence(root, head, path):
    name = path.relative_to(root).as_posix()
    entry = git(root, "ls-tree", "-z", head, "--", name).rstrip(b"\0")
    metadata, _, stored_name = entry.partition(b"\t")
    require(stored_name == name.encode("utf-8") and metadata.split()[:2] in
            ([b"100644", b"blob"], [b"100755", b"blob"]), "evidence is not committed as a regular file: " + name)
    require(git(root, "show", head + ":" + name) == path.read_bytes(), "evidence differs from committed source: " + name)


def review_gate(root, base, head):
    result = validate(root)
    revision(root, base)
    revision(root, head)
    require(git(root, "rev-parse", "HEAD").decode().strip() == head, "checkout is not PR head")
    require(not git(root, "status", "--porcelain").strip(), "commit the source and review evidence before checking")
    changed = [p.decode("utf-8") for p in git(root, "diff", "--name-only", "-z", base + "..." + head).split(b"\0") if p]
    product_changes = [p for p in changed if not policy_file(p)]
    if not product_changes:
        return {**result, "review": "not_required_policy_only", "source_revision": head}
    review = root / ".web-standards/reviews/current.json"
    require(review.is_file() and not review.is_symlink() and review.resolve().is_relative_to(root.resolve()),
            "product changes require .web-standards/reviews/current.json")
    committed_evidence(root, head, review)
    validate_review(review, result["version"])
    record = json.loads(review.read_text(encoding="utf-8"))
    for screen in record["screenshots"]:
        committed_evidence(root, head, review.parent / screen["path"])
    require(record.get("repository") == result["repository"], "review repository mismatch")
    reviewed = revision(root, record.get("source_revision", ""))
    require(subprocess.run(["git", "-C", str(root), "merge-base", "--is-ancestor", reviewed, head],
                           capture_output=True).returncode == 0, "review source is not an ancestor of PR head")
    require(product_tree(root, reviewed) == product_tree(root, head), "product changed after reviewed source")
    return {**result, "review": "source_and_evidence_verified", "source_revision": head,
            "reviewed_revision": reviewed, "changed_product_files": product_changes,
            "limits": "human approval identity and semantic/visual quality require actual reviewer confirmation"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--base", required=True)
    parser.add_argument("--head", required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(review_gate(args.root.resolve(), args.base, args.head), ensure_ascii=False))
    except (OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError) as error:
        print("FAIL: " + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
