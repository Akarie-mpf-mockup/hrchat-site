#!/usr/bin/env python3
"""Validate placement and optional evidence shape, never aesthetic correctness."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

CRITERIA = [f"W{i:02d}" for i in range(1, 13)]
FILES = {"RULES.md", "VERSION", "check.py", "gate.py", "review-template.json"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def nonempty(value):
    return isinstance(value, str) and bool(value.strip())


def validate(root, review=None):
    package = root / ".web-standards"
    manifest = json.loads((package / "manifest.json").read_bytes().decode("utf-8"))
    require(manifest.get("schema_version") == 1, "unsupported manifest schema")
    hashes = manifest.get("files")
    require(isinstance(hashes, dict) and set(hashes) == FILES, "package file set mismatch")
    for name, expected in hashes.items():
        path = package / name
        require(path.is_file() and not path.is_symlink(), "missing/linked package file: " + name)
        require(digest(path) == expected, "package content changed: " + name)
    version = (package / "VERSION").read_bytes().decode("utf-8").strip()
    require(version == manifest.get("version"), "version mismatch")
    rules = (package / "RULES.md").read_bytes().decode("utf-8")
    for item in CRITERIA:
        require("### " + item + " " in rules, "missing criterion: " + item)
    for adapter in ["AGENTS.md", "CLAUDE.md"]:
        text = (root / adapter).read_bytes().decode("utf-8")
        require(text.count("<!-- web-standards:start -->") == 1, "missing/duplicate entry: " + adapter)
        require(text.count("<!-- web-standards:end -->") == 1, "missing/duplicate end: " + adapter)
        block = text.split("<!-- web-standards:start -->", 1)[1].split("<!-- web-standards:end -->", 1)[0]
        for ref in [".web-standards/RULES.md", "site-profile.md"]:
            require(ref in block, "missing reference: " + adapter + " " + ref)
    require(not (root / "AGENTS.override.md").exists(), "root override masks AGENTS.md; review before adoption")
    profile = (root / "site-profile.md").read_bytes().decode("utf-8")
    require("repository: " + manifest["repository"] in profile, "profile belongs to another repository")
    for section in ["対象と目的", "既存ブランド", "維持する条件", "公開経路", "未確認事項"]:
        require("## " + section in profile, "missing profile section: " + section)
    if review is not None:
        validate_review(review, version)
    return {"status": "PASS", "version": version, "repository": manifest["repository"],
            "scope": "placement and record shape only; no semantic or publication approval"}


def validate_review(path, version):
    record = json.loads(path.read_bytes().decode("utf-8"))
    require(record.get("schema_version") == 1, "unsupported review schema")
    require(record.get("standards_version") == version, "review version mismatch")
    for key in ["source_revision", "target", "purpose", "change_summary", "fact_comparison", "operations"]:
        require(nonempty(record.get(key)), "missing review field: " + key)
    require(record.get("remaining") == [], "unfinished review items")
    checks = record.get("criteria")
    require(isinstance(checks, dict) and set(checks) == set(CRITERIA), "review criteria mismatch")
    for key, row in checks.items():
        require(isinstance(row, dict), "invalid criterion row: " + key)
        require(row.get("status") in ["pass", "not_applicable"], "criterion unresolved: " + key)
        require(nonempty(row.get("finding")), "missing finding: " + key)
    screens = record.get("screenshots")
    require(isinstance(screens, list), "missing screenshots")
    for kind in ["desktop", "mobile"]:
        require(any(isinstance(s, dict) and s.get("kind") == kind for s in screens), "missing " + kind + " screenshot")
    for screen in screens:
        require(isinstance(screen, dict), "invalid screenshot record")
        require(type(screen.get("width")) is int and screen["width"] > 0, "invalid viewport width")
        require(nonempty(screen.get("path")), "missing screenshot path")
        relative = Path(screen["path"])
        require(not relative.is_absolute() and ".." not in relative.parts, "screenshot must stay in review directory")
        original = path.parent / relative
        image = original.resolve()
        require(image.is_relative_to(path.parent.resolve()) and not original.is_symlink(), "linked/outside screenshot refused")
        require(image.is_file() and image.stat().st_size > 0, "missing screenshot file")
        require(digest(image) == screen.get("sha256"), "screenshot hash mismatch")
        require(image.read_bytes().startswith(b"\x89PNG\r\n\x1a\n"), "screenshot must be PNG")
        for field in ["overview", "actual_size", "magnified"]:
            require(nonempty(screen.get(field)), "missing visual finding: " + field)
    human = record.get("human_review")
    require(isinstance(human, dict) and human.get("status") == "approved", "human review remains pending")
    require(nonempty(human.get("evidence")), "missing human approval evidence reference")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--review", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(validate(args.root.resolve(), args.review), ensure_ascii=False))
    except (OSError, ValueError, KeyError, TypeError) as error:
        print("FAIL: " + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
