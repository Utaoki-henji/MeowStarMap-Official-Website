#!/usr/bin/env python3
"""Canonical tutorial/dev-docs JSON pipeline for the single-file site."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
HTML_NAME = "Meow Star Map 官网.html"
CONTENT_DIR = Path("content")
TUTORIAL_FILE = CONTENT_DIR / "tutorial.json"
DEV_DOCS_FILE = CONTENT_DIR / "dev-docs.json"
BLOCK_RE = re.compile(
    r'(<script id="(?P<id>tut-data|dev-data)" type="application/json">)(?P<body>.*?)(</script>)',
    re.S,
)


def read_text(path: Path) -> str:
    with open(path, "r", encoding="utf-8", newline="") as f:
        return f.read()


def write_text(path: Path, text: str) -> None:
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def extract_content(html: str) -> tuple[dict, dict]:
    matches = list(BLOCK_RE.finditer(html))
    if len(matches) != 2 or sorted(m.group("id") for m in matches) != ["dev-data", "tut-data"]:
        raise ValueError("expected exactly one tut-data and one dev-data block")
    blocks = {m.group("id"): m.group("body") for m in matches}
    tutorial = json.loads(blocks["tut-data"])
    dev_docs = json.loads(blocks["dev-data"])
    validate_content(tutorial, dev_docs)
    return tutorial, dev_docs


def validate_content(tutorial: dict, dev_docs: dict) -> None:
    modules = tutorial.get("modules")
    pages = tutorial.get("pages")
    cats = dev_docs.get("cats")
    docs = dev_docs.get("docs")
    if not isinstance(modules, list) or len(modules) != 9:
        raise ValueError("tutorial modules must contain exactly 9 entries")
    if not isinstance(pages, list) or len(pages) != 36:
        raise ValueError("tutorial pages must contain exactly 36 entries")
    if not isinstance(cats, list) or not cats:
        raise ValueError("dev-docs cats must be a non-empty list")
    if not isinstance(docs, dict) or not docs:
        raise ValueError("dev-docs docs must be a non-empty object")

    module_ids = [m.get("id") for m in modules]
    page_ids = [p.get("id") for p in pages]
    if module_ids != [f"m{i}" for i in range(1, 10)]:
        raise ValueError("tutorial module IDs must be m1 through m9 in order")
    if len(set(page_ids)) != len(page_ids) or not all(page_ids):
        raise ValueError("tutorial page IDs must be non-empty and unique")
    for module in modules:
        module_pages = module.get("pages")
        if not isinstance(module_pages, list) or any(
            not isinstance(pid, str) or not pid.startswith(module["id"] + "p")
            for pid in module_pages
        ):
            raise ValueError("tutorial pages must belong to their matching module")
        rel = module.get("rel", [])
        if not isinstance(rel, list) or any(rid not in module_ids for rid in rel):
            raise ValueError("tutorial module relations must reference existing modules")
    for page in pages:
        rel = page.get("rel", [])
        if not isinstance(rel, list) or any(rid not in page_ids for rid in rel):
            raise ValueError("tutorial page relations must reference existing pages")
    referenced_pages = [pid for m in modules for pid in m.get("pages", [])]
    if len(referenced_pages) != len(set(referenced_pages)) or set(referenced_pages) != set(page_ids):
        raise ValueError("tutorial module page references must cover every page exactly once")
    image_count = len(re.findall(r"<img\b", json.dumps(tutorial, ensure_ascii=False)))
    if image_count != 48:
        raise ValueError(f"tutorial images must remain 48, got {image_count}")

    cat_ids = [c.get("id") for c in cats]
    if len(set(cat_ids)) != len(cat_ids) or not all(cat_ids):
        raise ValueError("dev-docs category IDs must be non-empty and unique")
    group_ids: list[str] = []
    referenced_docs: list[str] = []
    for cat in cats:
        groups = cat.get("groups", [])
        group_ids.extend(g.get("id") for g in groups)
        referenced_docs.extend(cat.get("pages", []))
        for group in groups:
            referenced_docs.extend(group.get("pages", []))
    if len(set(group_ids)) != len(group_ids) or not all(group_ids):
        raise ValueError("dev-docs group IDs must be non-empty and unique")
    if len(referenced_docs) != len(set(referenced_docs)) or set(referenced_docs) != set(docs):
        raise ValueError("dev-docs category/group references must cover every document exactly once")


def serialize_block(data: dict, *, compact: bool = True) -> str:
    separators = (",", ":") if compact else None
    payload = json.dumps(data, ensure_ascii=False, separators=separators)
    return payload.replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def data_envelope_hash(html: str) -> str:
    envelope = BLOCK_RE.sub(lambda m: m.group(1) + m.group(4), html)
    return hashlib.sha256(envelope.encode("utf-8")).hexdigest()


def inject_content(html: str, tutorial: dict, dev_docs: dict) -> str:
    validate_content(tutorial, dev_docs)
    before = data_envelope_hash(html)
    payloads = {
        "tut-data": serialize_block(tutorial, compact=True),
        "dev-data": serialize_block(dev_docs, compact=False),
    }
    injected = BLOCK_RE.sub(lambda m: m.group(1) + payloads[m.group("id")] + m.group(4), html)
    if data_envelope_hash(injected) != before:
        raise ValueError("content injection changed text outside the two data blocks")
    round_trip, dev_round_trip = extract_content(injected)
    if round_trip != tutorial or dev_round_trip != dev_docs:
        raise ValueError("content injection failed round-trip validation")
    return injected


def load_json(path: Path) -> dict:
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def cmd_extract(root: Path) -> int:
    html_path = root / HTML_NAME
    targets = [root / TUTORIAL_FILE, root / DEV_DOCS_FILE]
    if any(path.exists() for path in targets):
        print("FAIL canonical content already exists; refusing to overwrite")
        return 1
    tutorial, dev_docs = extract_content(read_text(html_path))
    for path, data in zip(targets, (tutorial, dev_docs)):
        path.parent.mkdir(parents=True, exist_ok=True)
        write_text(path, json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print(f"extracted {len(tutorial['modules'])} modules / {len(tutorial['pages'])} pages / {len(dev_docs['docs'])} docs")
    return 0


def cmd_check(root: Path) -> int:
    html_path = root / HTML_NAME
    tutorial_path = root / TUTORIAL_FILE
    dev_docs_path = root / DEV_DOCS_FILE
    if not tutorial_path.exists() or not dev_docs_path.exists():
        print("FAIL canonical content is missing; run --extract first")
        return 1
    embedded_tutorial, embedded_dev = extract_content(read_text(html_path))
    tutorial = load_json(tutorial_path)
    dev_docs = load_json(dev_docs_path)
    validate_content(tutorial, dev_docs)
    if tutorial != embedded_tutorial or dev_docs != embedded_dev:
        print("FAIL canonical content differs from embedded data blocks")
        return 1
    print("OK canonical content matches embedded data blocks")
    return 0


def cmd_write(root: Path) -> int:
    html_path = root / HTML_NAME
    tutorial = load_json(root / TUTORIAL_FILE)
    dev_docs = load_json(root / DEV_DOCS_FILE)
    html = read_text(html_path)
    injected = inject_content(html, tutorial, dev_docs)
    write_text(html_path, injected)
    print(f"wrote {HTML_NAME} (bytes={len(injected.encode('utf-8'))})")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Sync canonical tutorial/dev-docs JSON into the single-file site")
    parser.add_argument("--root", type=Path, default=ROOT)
    commands = parser.add_mutually_exclusive_group(required=True)
    commands.add_argument("--extract", dest="command", action="store_const", const="extract")
    commands.add_argument("--check", dest="command", action="store_const", const="check")
    commands.add_argument("--write", dest="command", action="store_const", const="write")
    args = parser.parse_args(argv)
    try:
        if args.command == "extract":
            return cmd_extract(args.root)
        if args.command == "check":
            return cmd_check(args.root)
        return cmd_write(args.root)
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"FAIL {exc}")
        return 1


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
