#!/usr/bin/env python3
"""Canonical tutorial / dev-docs / FAQ JSON pipeline for the single-file site."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent.parent
HTML_NAME = "Meow Star Map 官网.html"
CONTENT_DIR = Path("content")
TUTORIAL_FILE = CONTENT_DIR / "tutorial.json"
DEV_DOCS_FILE = CONTENT_DIR / "dev-docs.json"
FAQ_FILE = CONTENT_DIR / "faq.json"
BLOCK_RE = re.compile(
    r'(<script id="(?P<id>tut-data|dev-data|faq-data)" type="application/json">)(?P<body>.*?)(</script>)',
    re.S,
)

FAQ_ALLOWED_HOSTS = {
    "atomgit.com",
    "github.com",
    "plugin.qianqianlulu.cn",
    "meow.qianqianlulu.cn",
    "infinitynikki.nuanpaper.com",
    "infinitynikki.infoldgames.com",
    "steamcommunity.com",
    "forum.gamer.com.tw",
    "nga.178.com",
    "shouyou.3dmgame.com",
    "app.ali213.net",
    "a.9game.cn",
    "www.gamege.com",
    "news.17173.com",
    "m.dvg.cn",
}
FAQ_FORBIDDEN_WORDS = ("免费", "最强", "永久免费", "破解", "万能")
FAQ_ID_RE = re.compile(r"^[a-z][a-z0-9-]*$")
FAQ_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
FAQ_URL_RE = re.compile(r'^https://[^\s"\'<>]+$')
FAQ_UNSAFE_RE = re.compile(r"[<>]|</script|url\(http|\bT\('", re.I)


def read_text(path: Path) -> str:
    with open(path, "r", encoding="utf-8", newline="") as f:
        return f.read()


def write_text(path: Path, text: str) -> None:
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def extract_content(html: str) -> tuple[dict, dict, dict]:
    matches = list(BLOCK_RE.finditer(html))
    if len(matches) != 3 or sorted(m.group("id") for m in matches) != ["dev-data", "faq-data", "tut-data"]:
        raise ValueError("expected exactly one tut-data, dev-data and faq-data block")
    blocks = {m.group("id"): m.group("body") for m in matches}
    tutorial = json.loads(blocks["tut-data"])
    dev_docs = json.loads(blocks["dev-data"])
    faq = json.loads(blocks["faq-data"])
    validate_content(tutorial, dev_docs)
    validate_faq(faq)
    return tutorial, dev_docs, faq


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


def _faq_url_allowed(raw: object) -> bool:
    if not isinstance(raw, str) or not FAQ_URL_RE.match(raw):
        return False
    try:
        parsed = urlparse(raw)
    except ValueError:
        return False
    if parsed.scheme != "https" or not parsed.hostname:
        return False
    if parsed.hostname not in FAQ_ALLOWED_HOSTS:
        return False
    if parsed.hostname == "atomgit.com":
        return raw == "https://atomgit.com/gcw_UrA9sdDn/MeowStarMap/releases"
    if parsed.hostname == "github.com":
        return parsed.path.startswith("/QianQianLuLu1/MeowStarMap")
    return True


def _faq_check_text(value: object, label: str, min_len: int = 1, max_len: int = 600) -> None:
    if not isinstance(value, str):
        raise ValueError(f"{label} must be a string")
    text = value.strip()
    if not (min_len <= len(text) <= max_len):
        raise ValueError(f"{label} length {len(text)} outside {min_len}-{max_len}")
    if FAQ_UNSAFE_RE.search(text):
        raise ValueError(f"{label} contains unsafe characters")
    for word in FAQ_FORBIDDEN_WORDS:
        if word in text:
            raise ValueError(f"{label} contains unsupported claim word: {word}")


def _validate_plugin_catalog(site: dict) -> None:
    limits = site.get("pluginLimits")
    if not isinstance(limits, dict):
        raise ValueError("missing pluginLimits")
    for track in ("stable", "dev"):
        values = limits.get(track)
        if not isinstance(values, list) or len(values) != 3 or any(
            type(value) is not int or value <= 0 for value in values
        ):
            raise ValueError(f"pluginLimits.{track} must list ZIP, file and total MB limits")
        if values[1] > values[2]:
            raise ValueError(f"pluginLimits.{track} file limit exceeds total")

    market = {}
    for key in ("marketPlugins", "extraPlugins"):
        plugins = site.get(key)
        if not isinstance(plugins, list) or not plugins:
            raise ValueError(f"missing {key}")
        seen = set()
        for plugin in plugins:
            if not isinstance(plugin, dict):
                raise ValueError(f"invalid {key} entry")
            pid = plugin.get("id")
            if not isinstance(pid, str) or not re.fullmatch(r"[a-z0-9.-]+", pid) or pid in seen:
                raise ValueError(f"invalid or duplicate plugin id in {key}: {pid}")
            seen.add(pid)
            _faq_check_text(plugin.get("name"), f"{pid}.name", 2, 64)
            if plugin.get("group") not in ("organize", "create", "record", "share", "tools"):
                raise ValueError(f"invalid group for {pid}")
            for version in (plugin.get("version"), plugin.get("bundled", "0.0.0")):
                if not isinstance(version, str) or not re.fullmatch(r"\d+\.\d+\.\d+", version):
                    raise ValueError(f"invalid version for {pid}")
            if key == "marketPlugins":
                if "channel" in plugin or "requires200" in plugin:
                    raise ValueError(f"unexpected extra plugin metadata for {pid}")
                market[pid] = plugin
                continue
            channel = plugin.get("channel")
            if channel not in ("standalone", "reference") or "bundled" in plugin:
                raise ValueError(f"invalid channel for {pid}")
            if not isinstance(plugin.get("requires200", False), bool):
                raise ValueError(f"invalid requires200 for {pid}")
            # 同一插件可以另发独立包，展示时按渠道区分，市场总数保持独立。
            if pid in market and (
                channel != "standalone" or plugin["group"] != market[pid]["group"]
                or plugin["name"] != market[pid]["name"] or "bundled" in market[pid]
            ):
                raise ValueError(f"conflicting market and extra plugin entries for {pid}")


def validate_faq(faq: dict) -> None:
    if not isinstance(faq, dict):
        raise ValueError("faq root must be an object")
    if not isinstance(faq.get("version"), str) or not faq["version"].strip():
        raise ValueError("faq version must be a non-empty string")
    if faq.get("lang") != "zh-CN":
        raise ValueError("faq lang must be zh-CN")
    if not isinstance(faq.get("updatedAt"), str) or not FAQ_DATE_RE.match(faq["updatedAt"]):
        raise ValueError("faq updatedAt must be YYYY-MM-DD")

    page = faq.get("page")
    if not isinstance(page, dict):
        raise ValueError("faq page must be an object")
    _faq_check_text(page.get("kicker"), "page.kicker", 1, 200)
    _faq_check_text(page.get("title"), "page.title", 1, 200)
    _faq_check_text(page.get("lead"), "page.lead", 1, 400)
    _faq_check_text(page.get("note"), "page.note", 1, 400)

    site = faq.get("site")
    if not isinstance(site, dict):
        raise ValueError("faq site must be an object")
    for key in (
        "name", "tagline", "summary", "url", "faqUrl", "repoUrl", "releasesUrl",
        "downloadUrl", "marketUrl", "version", "releasedAt", "os",
    ):
        if not isinstance(site.get(key), str) or not site[key].strip():
            raise ValueError(f"site.{key} is missing")
    for key in ("url", "faqUrl", "repoUrl", "releasesUrl", "downloadUrl", "marketUrl"):
        if not _faq_url_allowed(site[key]):
            raise ValueError(f"site.{key} is not an allowed https URL: {site[key]}")
    if site["faqUrl"] != "https://meow.qianqianlulu.cn/faq.html":
        raise ValueError("site.faqUrl must be https://meow.qianqianlulu.cn/faq.html")
    if "3.0.0-beta" in site["downloadUrl"]:
        raise ValueError("site.downloadUrl must not point to the removed beta installer")
    if urlparse(site["downloadUrl"]).hostname != "atomgit.com":
        raise ValueError("site.downloadUrl must be the project's AtomGit releases page")
    if not re.fullmatch(r"\d+\.\d+\.\d+", site.get("developmentVersion", "")):
        raise ValueError("invalid developmentVersion")
    if not FAQ_DATE_RE.match(site.get("marketAsOf", "")):
        raise ValueError("invalid marketAsOf")
    features = site.get("featureList")
    if not isinstance(features, list) or not features:
        raise ValueError("missing software featureList")
    for feature in features:
        _faq_check_text(feature, "featureList", 4, 160)
    _validate_plugin_catalog(site)
    if not FAQ_DATE_RE.match(site["releasedAt"]):
        raise ValueError("site.releasedAt must be YYYY-MM-DD")
    facts = site.get("facts")
    if not isinstance(facts, list) or not (6 <= len(facts) <= 14):
        raise ValueError("site.facts must contain 6-14 entries")
    for i, fact in enumerate(facts):
        _faq_check_text(fact, f"site.facts[{i}]", 8, 240)

    groups = faq.get("groups")
    if not isinstance(groups, list) or not (6 <= len(groups) <= 10):
        raise ValueError("faq groups must contain 6-10 entries")
    group_ids: set[str] = set()
    item_ids: set[str] = set()
    questions: set[str] = set()
    total = 0
    for gi, group in enumerate(groups):
        if not isinstance(group, dict):
            raise ValueError(f"groups[{gi}] must be an object")
        gid = group.get("id")
        if not isinstance(gid, str) or not FAQ_ID_RE.match(gid):
            raise ValueError(f"groups[{gi}].id is invalid: {gid}")
        if gid in group_ids:
            raise ValueError(f"duplicate group id: {gid}")
        group_ids.add(gid)
        _faq_check_text(group.get("name"), f"{gid}.name", 2, 40)
        _faq_check_text(group.get("desc"), f"{gid}.desc", 4, 160)
        items = group.get("items")
        if not isinstance(items, list) or len(items) < 3:
            raise ValueError(f"{gid}.items must contain at least 3 entries")
        for ii, item in enumerate(items):
            label = f"{gid}.items[{ii}]"
            if not isinstance(item, dict):
                raise ValueError(f"{label} must be an object")
            total += 1
            iid = item.get("id")
            if not isinstance(iid, str) or not FAQ_ID_RE.match(iid):
                raise ValueError(f"{label}.id is invalid: {iid}")
            if iid in item_ids:
                raise ValueError(f"duplicate item id: {iid}")
            item_ids.add(iid)
            q = item.get("q")
            if not isinstance(q, str) or not re.search(r"[？?]$", q.strip()):
                raise ValueError(f"{iid}.q must end with a question mark")
            _faq_check_text(q, f"{iid}.q", 8, 80)
            if q in questions:
                raise ValueError(f"duplicate question: {iid}")
            questions.add(q)
            _faq_check_text(item.get("a"), f"{iid}.a", 40, 600)
            keywords = item.get("keywords")
            if not isinstance(keywords, list) or not (1 <= len(keywords) <= 8):
                raise ValueError(f"{iid}.keywords must contain 1-8 entries")
            if len(set(keywords)) != len(keywords):
                raise ValueError(f"{iid}.keywords contains duplicates")
            for ki, kw in enumerate(keywords):
                _faq_check_text(kw, f"{iid}.keywords[{ki}]", 2, 24)
            sources = item.get("sources")
            if not isinstance(sources, list) or len(sources) < 1:
                raise ValueError(f"{iid}.sources must contain at least 1 entry")
            for si, src in enumerate(sources):
                if not isinstance(src, dict):
                    raise ValueError(f"{iid}.sources[{si}] must be an object")
                _faq_check_text(src.get("label"), f"{iid}.sources[{si}].label", 2, 80)
                if not _faq_url_allowed(src.get("url")):
                    raise ValueError(f"{iid}.sources[{si}].url is not allowed: {src.get('url')}")
    if not (36 <= total <= 44):
        raise ValueError(f"faq must contain 36-44 items, got {total}")


def serialize_block(data: dict, *, compact: bool = True) -> str:
    separators = (",", ":") if compact else None
    payload = json.dumps(data, ensure_ascii=False, separators=separators)
    return payload.replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def data_envelope_hash(html: str) -> str:
    envelope = BLOCK_RE.sub(lambda m: m.group(1) + m.group(4), html)
    return hashlib.sha256(envelope.encode("utf-8")).hexdigest()


def inject_content(html: str, tutorial: dict, dev_docs: dict, faq: dict) -> str:
    validate_content(tutorial, dev_docs)
    validate_faq(faq)
    before = data_envelope_hash(html)
    payloads = {
        "tut-data": serialize_block(tutorial, compact=True),
        "dev-data": serialize_block(dev_docs, compact=False),
        "faq-data": serialize_block(faq, compact=True),
    }
    injected = BLOCK_RE.sub(lambda m: m.group(1) + payloads[m.group("id")] + m.group(4), html)
    if data_envelope_hash(injected) != before:
        raise ValueError("content injection changed text outside the data blocks")
    round_trip, dev_round_trip, faq_round_trip = extract_content(injected)
    if round_trip != tutorial or dev_round_trip != dev_docs or faq_round_trip != faq:
        raise ValueError("content injection failed round-trip validation")
    return injected


def load_json(path: Path) -> dict:
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def cmd_extract(root: Path) -> int:
    html_path = root / HTML_NAME
    targets = [root / TUTORIAL_FILE, root / DEV_DOCS_FILE, root / FAQ_FILE]
    if any(path.exists() for path in targets):
        print("FAIL canonical content already exists; refusing to overwrite")
        return 1
    tutorial, dev_docs, faq = extract_content(read_text(html_path))
    for path, data in zip(targets, (tutorial, dev_docs, faq)):
        path.parent.mkdir(parents=True, exist_ok=True)
        write_text(path, json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print(
        f"extracted {len(tutorial['modules'])} modules / {len(tutorial['pages'])} pages / "
        f"{len(dev_docs['docs'])} docs / {sum(len(g['items']) for g in faq['groups'])} faq items"
    )
    return 0


def cmd_check(root: Path) -> int:
    html_path = root / HTML_NAME
    tutorial_path = root / TUTORIAL_FILE
    dev_docs_path = root / DEV_DOCS_FILE
    faq_path = root / FAQ_FILE
    if not tutorial_path.exists() or not dev_docs_path.exists() or not faq_path.exists():
        print("FAIL canonical content is missing; run --extract first")
        return 1
    embedded_tutorial, embedded_dev, embedded_faq = extract_content(read_text(html_path))
    tutorial = load_json(tutorial_path)
    dev_docs = load_json(dev_docs_path)
    faq = load_json(faq_path)
    validate_content(tutorial, dev_docs)
    validate_faq(faq)
    if tutorial != embedded_tutorial or dev_docs != embedded_dev or faq != embedded_faq:
        print("FAIL canonical content differs from embedded data blocks")
        return 1
    total = sum(len(g["items"]) for g in faq["groups"])
    print(f"OK canonical content matches embedded data blocks (faq groups={len(faq['groups'])}, items={total})")
    return 0


def cmd_write(root: Path) -> int:
    html_path = root / HTML_NAME
    tutorial = load_json(root / TUTORIAL_FILE)
    dev_docs = load_json(root / DEV_DOCS_FILE)
    faq = load_json(root / FAQ_FILE)
    html = read_text(html_path)
    injected = inject_content(html, tutorial, dev_docs, faq)
    write_text(html_path, injected)
    print(f"wrote {HTML_NAME} (bytes={len(injected.encode('utf-8'))})")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Sync canonical tutorial/dev-docs/FAQ JSON into the single-file site")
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
