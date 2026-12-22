#!/usr/bin/env node
/**
 * R70 官网 AI 爬虫抓取策略回归（零依赖 · Node.js 标准库）
 *
 * 覆盖三类场景：
 *   A. 正常路径：site/robots.txt 允许通配爬虫与全部显式 AI 爬虫；
 *      site/sitemap.xml 合法、字段完整并覆盖 site/*.html 公开入口。
 *   B. 重建一致性：build_site.py 的 robots / sitemap 生成模板包含同等策略与入口。
 *   C. 边界与失败：合成输入中的 Disallow: /、缺失 AI UA、缺失 Sitemap、非法 lastmod /
 *      priority、含 # 的 URL 与遗漏页面均被校验函数拒绝。
 *
 * 用法：
 *   node --test tests/robots_sitemap_check.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const SITE = join(ROOT, "site");
const ORIGIN = "https://meow.qianqianlulu.cn";
const SITEMAP_URL = `${ORIGIN}/sitemap.xml`;

const AI_AGENTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-User",
  "Claude-SearchBot",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Amazonbot",
  "Bytespider",
  "meta-externalagent",
  "cohere-ai",
  "YouBot",
];

const CHANGEFREQS = new Set([
  "always",
  "hourly",
  "daily",
  "weekly",
  "monthly",
  "yearly",
  "never",
]);

function read(rel) {
  return readFileSync(join(ROOT, rel), "utf8");
}

/* ── robots.txt 解析与校验 ── */
function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    if (!line) {
      cur = null;
      continue;
    }
    let m;
    if ((m = line.match(/^user-agent\s*:\s*(.+)$/i))) {
      const agent = m[1].trim();
      if (!cur || cur.rules.length > 0) {
        cur = { agents: [], rules: [] };
        groups.push(cur);
      }
      cur.agents.push(agent);
    } else if ((m = line.match(/^(allow|disallow)\s*:\s*(.*)$/i))) {
      if (!cur) {
        cur = { agents: [], rules: [] };
        groups.push(cur);
      }
      cur.rules.push({ type: m[1].toLowerCase(), path: m[2].trim() });
    } else if ((m = line.match(/^sitemap\s*:\s*(.+)$/i))) {
      sitemaps.push(m[1].trim());
    }
  }
  return { groups, sitemaps };
}

function rulesByAgent(parsed) {
  const map = new Map();
  for (const group of parsed.groups) {
    for (const agent of group.agents) {
      const key = agent.toLowerCase();
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(...group.rules);
    }
  }
  return map;
}

function isBlockingDisallow(rule) {
  return rule.type === "disallow" && (rule.path === "/" || rule.path === "*");
}

function validateRobots(text) {
  const errors = [];
  const parsed = parseRobots(text);
  const map = rulesByAgent(parsed);

  const wildcard = map.get("*");
  if (!wildcard) {
    errors.push("缺少 User-agent: * 通配组");
  } else {
    if (!wildcard.some((r) => r.type === "allow" && r.path === "/")) {
      errors.push("通配组缺少 Allow: /");
    }
    if (wildcard.some(isBlockingDisallow)) {
      errors.push("通配组存在 Disallow: / 阻断");
    }
  }

  for (const agent of AI_AGENTS) {
    const rules = map.get(agent.toLowerCase());
    if (!rules) {
      errors.push(`缺少 AI 爬虫显式放行：${agent}`);
      continue;
    }
    if (!rules.some((r) => r.type === "allow" && r.path === "/")) {
      errors.push(`${agent} 缺少 Allow: /`);
    }
    if (rules.some(isBlockingDisallow)) {
      errors.push(`${agent} 存在 Disallow: / 阻断`);
    }
  }

  if (parsed.sitemaps.length === 0) {
    errors.push("缺少 Sitemap 指令");
  } else {
    for (const url of parsed.sitemaps) {
      if (!/^https:\/\//.test(url)) errors.push(`Sitemap 不是 HTTPS 绝对地址：${url}`);
    }
    if (!parsed.sitemaps.includes(SITEMAP_URL)) {
      errors.push(`Sitemap 未指向 ${SITEMAP_URL}`);
    }
  }
  return errors;
}

/* ── sitemap.xml 解析与校验 ── */
function parseSitemap(xml) {
  const pick = (block, tag) => {
    const m = block.match(new RegExp(`<${tag}\\s*>([\\s\\S]*?)</${tag}>`));
    return m ? m[1].trim() : "";
  };
  return [...xml.matchAll(/<url\s*>([\s\S]*?)<\/url>/g)].map((m) => {
    const b = m[1];
    return {
      loc: pick(b, "loc"),
      lastmod: pick(b, "lastmod"),
      changefreq: pick(b, "changefreq"),
      priority: pick(b, "priority"),
    };
  });
}

function expectedLocPaths() {
  return readdirSync(SITE)
    .filter((f) => f.endsWith(".html"))
    .map((f) => (f === "index.html" ? "/" : `/${f}`))
    .sort();
}

function validateSitemap(xml, expectedPaths = expectedLocPaths()) {
  const errors = [];
  if (!/^\s*<\?xml\s+version="1\.0"\s+encoding="UTF-8"\s*\?>/.test(xml)) {
    errors.push("缺少 XML 声明或编码不是 UTF-8");
  }
  if (!/<urlset\s+xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"\s*>/.test(xml)) {
    errors.push("urlset 缺少标准 sitemap 命名空间");
  }

  const entries = parseSitemap(xml);
  if (entries.length === 0) errors.push("sitemap 不含任何 <url> 条目");

  const seen = new Set();
  for (const [i, e] of entries.entries()) {
    const label = e.loc || `#${i + 1}`;
    if (!e.loc) {
      errors.push(`${label} 缺少 <loc>`);
      continue;
    }
    if (!/^https:\/\//.test(e.loc)) errors.push(`${label} 不是 HTTPS 绝对地址`);
    if (!e.loc.startsWith(ORIGIN)) errors.push(`${label} 域名不是 ${ORIGIN}`);
    if (e.loc.includes("#")) errors.push(`${label} 含 # 片段，搜索引擎不会单独收录`);
    if (seen.has(e.loc)) errors.push(`${label} 重复出现`);
    seen.add(e.loc);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.lastmod) || Number.isNaN(Date.parse(e.lastmod))) {
      errors.push(`${label} 的 lastmod 不是 YYYY-MM-DD：${e.lastmod || "空"}`);
    }
    if (!CHANGEFREQS.has(e.changefreq)) {
      errors.push(`${label} 的 changefreq 非法：${e.changefreq || "空"}`);
    }
    if (!/^(0(\.\d)?|1(\.0)?)$/.test(e.priority)) {
      errors.push(`${label} 的 priority 不是 0.0–1.0：${e.priority || "空"}`);
    }
  }

  const locs = new Set(entries.map((e) => e.loc));
  for (const p of expectedPaths) {
    const loc = p === "/" ? `${ORIGIN}/` : `${ORIGIN}${p}`;
    if (!locs.has(loc)) errors.push(`sitemap 缺少公开页面：${loc}`);
  }
  for (const loc of locs) {
    if (!loc.startsWith(ORIGIN)) continue;
    const path = loc.slice(ORIGIN.length) || "/";
    if (path === "/") continue;
    if (!expectedPaths.includes(path)) errors.push(`sitemap 包含不存在的公开页面：${loc}`);
  }
  return errors;
}

/* ── A. 正常路径 ── */
test("A1 site/robots.txt 允许搜索引擎与全部显式 AI 爬虫", () => {
  const robotsPath = join(SITE, "robots.txt");
  assert.ok(existsSync(robotsPath), "site/robots.txt 缺失");
  const errors = validateRobots(readFileSync(robotsPath, "utf8"));
  assert.deepEqual(errors, [], errors.join("；"));
});

test("A2 site/sitemap.xml 合法、字段完整并覆盖全部公开页面", () => {
  const smPath = join(SITE, "sitemap.xml");
  assert.ok(existsSync(smPath), "site/sitemap.xml 缺失");
  const errors = validateSitemap(readFileSync(smPath, "utf8"));
  assert.deepEqual(errors, [], errors.join("；"));
  const paths = expectedLocPaths();
  assert.ok(paths.includes("/"), "应包含首页");
  assert.ok(paths.includes("/anniversary.html"), "应包含两周年页");
});

/* ── B. 重建一致性 ── */
test("B1 build_site.py 的 robots 模板与站点策略一致", () => {
  const src = read("perf/tools/build_site.py");
  const robotsStart = src.indexOf("ai_agents = (");
  const robotsBlock = src.slice(robotsStart, src.indexOf("write_text_crlf(SITE / \"robots.txt\"", robotsStart));
  assert.ok(robotsStart > -1 && robotsBlock.length > 0, "未找到 robots 生成块");
  assert.ok(robotsBlock.includes("User-agent: *"), "生成块缺少 User-agent: *");
  assert.ok(robotsBlock.includes('"Allow: /'), "生成块缺少 Allow: /");
  for (const agent of AI_AGENTS) {
    assert.ok(robotsBlock.includes(agent), `生成块缺少 AI 爬虫：${agent}`);
  }
  assert.ok(robotsBlock.includes(SITEMAP_URL), "生成块缺少 Sitemap 地址");
  assert.ok(!/Disallow:\s*\//.test(robotsBlock), "生成块不应包含 Disallow: /");
});

test("B2 build_site.py 的 sitemap 模板包含公开入口与结构化字段", () => {
  const src = read("perf/tools/build_site.py");
  const start = src.indexOf("sitemap_pages = (");
  const end = src.indexOf("write_text_crlf(SITE / \"sitemap.xml\"", start);
  assert.ok(start > -1 && end > start, "未找到 sitemap 生成块");
  const block = src.slice(start, end);
  for (const p of expectedLocPaths()) {
    const url = p === "/" ? `${ORIGIN}/` : `${ORIGIN}${p}`;
    assert.ok(block.includes(url), `生成块缺少 ${url}`);
  }
  for (const field of ["lastmod", "changefreq", "priority"]) {
    assert.ok(block.includes(field), `生成块缺少 ${field}`);
  }
  // 同源重复解析结果稳定
  const xml = readFileSync(join(SITE, "sitemap.xml"), "utf8");
  assert.deepEqual(parseSitemap(xml), parseSitemap(xml));
});

/* ── C. 边界与失败 ── */
test("C1 通配组 Disallow: / 与缺失 AI UA 会被拒绝", () => {
  const errors = validateRobots("User-agent: *\nDisallow: /\n");
  assert.ok(errors.some((e) => e.includes("通配组存在 Disallow: / 阻断")));
  assert.ok(errors.some((e) => e.includes("缺少 AI 爬虫显式放行：GPTBot")));
});

test("C2 显式 AI 爬虫组内 Disallow: / 会被拒绝", () => {
  const robots = [
    "User-agent: *",
    "Allow: /",
    ...AI_AGENTS.flatMap((a) => [`User-agent: ${a}`]),
    "Allow: /",
    "Disallow: /",
    `Sitemap: ${SITEMAP_URL}`,
    "",
  ].join("\n");
  const errors = validateRobots(robots);
  assert.ok(errors.some((e) => e.includes("存在 Disallow: / 阻断")));
});

test("C3 缺失 Sitemap 指令或非 HTTPS 地址会被拒绝", () => {
  const robots = ["User-agent: *", "Allow: /", ...AI_AGENTS.flatMap((a) => [`User-agent: ${a}`]), "Allow: /", ""].join("\n");
  const errors = validateRobots(robots);
  assert.ok(errors.some((e) => e.includes("缺少 Sitemap 指令")));

  const httpRobots = `${robots}Sitemap: http://meow.qianqianlulu.cn/sitemap.xml\n`;
  const errors2 = validateRobots(httpRobots);
  assert.ok(errors2.some((e) => e.includes("Sitemap 不是 HTTPS 绝对地址")));
  assert.ok(errors2.some((e) => e.includes(`Sitemap 未指向 ${SITEMAP_URL}`)));
});

test("C4 sitemap 缺失字段、非法 lastmod/priority 与 # 片段会被拒绝", () => {
  const bad = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${ORIGIN}/#/dev</loc><lastmod>2026-13-40</lastmod><changefreq>often</changefreq><priority>1.5</priority></url>
  <url><loc>${ORIGIN}/anniversary.html</loc><changefreq>monthly</changefreq><priority>0.6</priority></url>
</urlset>`;
  const errors = validateSitemap(bad, ["/", "/anniversary.html"]);
  assert.ok(errors.some((e) => e.includes("含 # 片段")));
  assert.ok(errors.some((e) => e.includes("lastmod")));
  assert.ok(errors.some((e) => e.includes("changefreq 非法")));
  assert.ok(errors.some((e) => e.includes("priority")));
  assert.ok(errors.some((e) => e.includes("缺少公开页面：https://meow.qianqianlulu.cn/")));
});

test("C5 合成合法 sitemap 通过校验，缺 XML 声明会报错", () => {
  const good = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${ORIGIN}/</loc><lastmod>2026-12-21</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>
  <url><loc>${ORIGIN}/anniversary.html</loc><lastmod>2026-12-21</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
</urlset>`;
  assert.deepEqual(validateSitemap(good, ["/", "/anniversary.html"]), []);
  const noDecl = good.replace(/^<\?xml[^\n]*\n/, "");
  assert.ok(validateSitemap(noDecl, ["/", "/anniversary.html"]).some((e) => e.includes("XML 声明")));
});
