#!/usr/bin/env node
/**
 * R71 AI 定位与《无限暖暖》× 喵星图长尾 FAQ 回归（零依赖 · Node.js 标准库）
 *
 * 覆盖三类场景：
 *   A. 正常路径：content/faq.json 结构合法；site/faq.html 静态正文与 FAQPage 结构化数据一致；
 *      site/llms.txt 含定位摘要与必备链接；首页 canonical / og / JSON-LD / noscript 正确；
 *      单文件源内嵌 faq-data 与 canonical 相等且无死链；sitemap / robots 覆盖新产物。
 *   B. 重建一致性：build_site.py 与 build_content.py 含 FAQ / llms 生成与校验步骤；
 *      新产物中的站内相对链接均指向真实文件。
 *   C. 边界与失败：合成非法 FAQ（缺依据、重复 id、非法 URL、HTML 注入、禁用词、条目不足、
 *      非问句）、FAQPage 缺答案/数量不符、llms.txt 缺链接/缺事实、静态页缺条目均被拒绝。
 *
 * 用法：
 *   node --test tests/ai_faq_check.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const SITE = join(ROOT, "site");
const ORIGIN = "https://meow.qianqianlulu.cn";
const SINGLE = join(ROOT, "Meow Star Map 官网.html");

const ALLOWED_HOSTS = new Set([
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
]);

const FORBIDDEN_WORDS = ["免费", "最强", "永久免费", "破解", "万能"];
const ID_RE = /^[a-z][a-z0-9-]*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const URL_RE = /^https:\/\/[^\s"'<>]+$/;
const UNSAFE_TEXT_RE = /[<>]|<\/script|url\(http|\bT\('/i;

function read(rel) {
  return readFileSync(rel === SINGLE ? SINGLE : join(ROOT, rel), "utf8");
}

function urlAllowed(raw) {
  if (typeof raw !== "string" || !URL_RE.test(raw)) return false;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (!ALLOWED_HOSTS.has(u.hostname)) return false;
  if (u.hostname === "atomgit.com") return raw === "https://atomgit.com/gcw_UrA9sdDn/MeowStarMap/releases";
  if (u.hostname === "github.com") {
    return u.pathname.startsWith("/QianQianLuLu1/MeowStarMap");
  }
  return true;
}

function checkText(value, label, errors, min = 1, max = 600) {
  if (typeof value !== "string") {
    errors.push(`${label} 必须为字符串`);
    return;
  }
  const t = value.trim();
  if (t.length < min || t.length > max) errors.push(`${label} 长度需在 ${min}-${max}，实际 ${t.length}`);
  if (UNSAFE_TEXT_RE.test(t)) errors.push(`${label} 含不安全字符（HTML/脚本/url(http/T('）`);
  for (const w of FORBIDDEN_WORDS) {
    if (t.includes(w)) errors.push(`${label} 含无依据宣称词「${w}」`);
  }
}

function validateFaq(data) {
  const errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) return ["根节点必须为对象"];
  if (typeof data.version !== "string" || !data.version.trim()) errors.push("version 缺失");
  if (data.lang !== "zh-CN") errors.push("lang 必须为 zh-CN");
  if (typeof data.updatedAt !== "string" || !DATE_RE.test(data.updatedAt)) errors.push("updatedAt 需为 YYYY-MM-DD");

  const page = data.page || {};
  checkText(page.kicker, "page.kicker", errors, 1, 200);
  checkText(page.title, "page.title", errors, 1, 200);
  checkText(page.lead, "page.lead", errors, 1, 400);
  checkText(page.note, "page.note", errors, 1, 400);

  const site = data.site || {};
  for (const key of ["name", "tagline", "summary", "url", "faqUrl", "repoUrl", "releasesUrl", "downloadUrl", "marketUrl", "version", "releasedAt", "os"]) {
    if (typeof site[key] !== "string" || !site[key].trim()) errors.push(`site.${key} 缺失`);
  }
  for (const key of ["url", "faqUrl", "repoUrl", "releasesUrl", "downloadUrl", "marketUrl"]) {
    if (typeof site[key] === "string" && !urlAllowed(site[key])) errors.push(`site.${key} 不是白名单内的 https 地址：${site[key]}`);
  }
  if (typeof site.faqUrl === "string" && site.faqUrl !== `${ORIGIN}/faq.html`) errors.push("site.faqUrl 应为 https://meow.qianqianlulu.cn/faq.html");
  if (typeof site.downloadUrl === "string" && site.downloadUrl.includes("3.0.0-beta")) errors.push("site.downloadUrl 不应指向 beta 死链");
  if (typeof site.releasedAt === "string" && !DATE_RE.test(site.releasedAt)) errors.push("site.releasedAt 需为 YYYY-MM-DD");
  if (!Array.isArray(site.facts) || site.facts.length < 6 || site.facts.length > 14) {
    errors.push(`site.facts 需为 6-14 条，实际 ${Array.isArray(site.facts) ? site.facts.length : "非数组"}`);
  } else {
    site.facts.forEach((f, i) => checkText(f, `site.facts[${i}]`, errors, 8, 240));
  }

  const groups = data.groups;
  if (!Array.isArray(groups) || groups.length < 6 || groups.length > 10) {
    errors.push(`groups 需为 6-10 组，实际 ${Array.isArray(groups) ? groups.length : "非数组"}`);
    return errors;
  }
  const groupIds = new Set();
  const itemIds = new Set();
  const questions = new Set();
  let total = 0;
  groups.forEach((g, gi) => {
    const gl = `groups[${gi}]`;
    if (!g || typeof g !== "object") {
      errors.push(`${gl} 必须为对象`);
      return;
    }
    if (typeof g.id !== "string" || !ID_RE.test(g.id)) errors.push(`${gl}.id 非法：${g.id}`);
    if (groupIds.has(g.id)) errors.push(`${gl}.id 重复：${g.id}`);
    groupIds.add(g.id);
    checkText(g.name, `${gl}.name`, errors, 2, 40);
    checkText(g.desc, `${gl}.desc`, errors, 4, 160);
    if (!Array.isArray(g.items) || g.items.length < 3) {
      errors.push(`${gl}.items 至少 3 条`);
      return;
    }
    g.items.forEach((it, ii) => {
      const il = `${g.id || gl}.items[${ii}]`;
      total += 1;
      if (!it || typeof it !== "object") {
        errors.push(`${il} 必须为对象`);
        return;
      }
      if (typeof it.id !== "string" || !ID_RE.test(it.id)) errors.push(`${il}.id 非法：${it.id}`);
      if (itemIds.has(it.id)) errors.push(`${il}.id 重复：${it.id}`);
      itemIds.add(it.id);
      if (typeof it.q !== "string" || !/[？?]$/.test(it.q.trim())) {
        errors.push(`${il}.q 必须以问号结尾`);
      } else {
        checkText(it.q, `${il}.q`, errors, 8, 80);
        if (questions.has(it.q)) errors.push(`${il}.q 重复：${it.q}`);
        questions.add(it.q);
      }
      checkText(it.a, `${il}.a`, errors, 40, 600);
      if (!Array.isArray(it.keywords) || it.keywords.length < 1 || it.keywords.length > 8) {
        errors.push(`${il}.keywords 需为 1-8 个`);
      } else {
        const seen = new Set();
        it.keywords.forEach((k, ki) => {
          checkText(k, `${il}.keywords[${ki}]`, errors, 2, 24);
          if (seen.has(k)) errors.push(`${il}.keywords 重复：${k}`);
          seen.add(k);
        });
      }
      if (!Array.isArray(it.sources) || it.sources.length < 1) {
        errors.push(`${il}.sources 至少 1 条依据`);
      } else {
        it.sources.forEach((s, si) => {
          checkText(s?.label, `${il}.sources[${si}].label`, errors, 2, 80);
          if (!urlAllowed(s?.url)) errors.push(`${il}.sources[${si}].url 不在依据白名单内：${s?.url}`);
        });
      }
    });
  });
  if (total < 36 || total > 44) errors.push(`问答总数需为 36-44，实际 ${total}`);
  return errors;
}

/* ── 结构化数据与静态页解析 ── */
function extractLdJson(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      out.push(JSON.parse(m[1]));
    } catch {
      out.push({ __parseError: m[1].slice(0, 120) });
    }
  }
  return out;
}

function findNode(node, type) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const v of node) {
      const hit = findNode(v, type);
      if (hit) return hit;
    }
    return null;
  }
  if (node["@type"] === type) return node;
  if (Array.isArray(node["@type"]) && node["@type"].includes(type)) return node;
  for (const key of ["@graph", "mainEntity", "mainEntityOfPage", "publisher", "author", "itemListElement"]) {
    const hit = findNode(node[key], type);
    if (hit) return hit;
  }
  return null;
}

function visibleText(html) {
  const noScript = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(noScript).replace(/\s+/g, " ").trim();
}

function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function validateFaqPage(html, faq) {
  const errors = [];
  if (!/^\s*<!DOCTYPE html>/i.test(html)) errors.push("缺少 <!DOCTYPE html>");
  if (!/<html\b[^>]*lang="zh-CN"/i.test(html)) errors.push('缺少 <html lang="zh-CN">');
  if (!new RegExp(`<link\\b[^>]*rel="canonical"[^>]*href="${ORIGIN}/faq\\.html"`, "i").test(html)) {
    errors.push("缺少 canonical=/faq.html");
  }
  if (!/<meta\b[^>]*name="description"[^>]*content="[^"]+"/i.test(html)) errors.push("缺少 meta description");
  if (!/<meta\b[^>]*property="og:url"[^>]*content="[^"]+"/i.test(html)) errors.push("缺少 og:url");
  const lds = extractLdJson(html);
  if (lds.some((x) => x.__parseError)) errors.push("JSON-LD 存在无法解析的块");
  const faqNode = lds.map((x) => findNode(x, "FAQPage")).find(Boolean);
  if (!faqNode) {
    errors.push("缺少 FAQPage JSON-LD");
    return errors;
  }
  if (faqNode.inLanguage !== "zh-CN") errors.push("FAQPage.inLanguage 应为 zh-CN");
  const expected = [];
  for (const g of faq.groups || []) for (const it of g.items || []) expected.push(it);
  const entities = Array.isArray(faqNode.mainEntity) ? faqNode.mainEntity : [];
  if (entities.length !== expected.length) {
    errors.push(`FAQPage.mainEntity 数量 ${entities.length} ≠ canonical ${expected.length}`);
    return errors;
  }
  const byQ = new Map();
  for (const e of entities) {
    const q = e?.name;
    const a = e?.acceptedAnswer?.text;
    if (typeof q !== "string" || typeof a !== "string" || !a.trim()) {
      errors.push("FAQPage 条目缺少 name 或 acceptedAnswer.text");
      continue;
    }
    byQ.set(q, a);
  }
  for (const it of expected) {
    if (byQ.get(it.q) !== it.a) errors.push(`FAQPage 问答与 canonical 不一致：${it.id}`);
  }
  const text = visibleText(html);
  for (const it of expected) {
    if (!text.includes(it.q)) errors.push(`静态正文缺少问题：${it.id}`);
    if (!text.includes(it.a)) errors.push(`静态正文缺少答案：${it.id}`);
  }
  return errors;
}

function validateLlms(text, faq) {
  const errors = [];
  const s = faq.site || {};
  if (!/^#\s+.*喵星图/m.test(text)) errors.push("缺少 H1 站点名");
  if (!/^>\s+\S+/m.test(text)) errors.push("缺少引用块定位摘要");
  for (const [label, needle] of [
    ["首页", s.url],
    ["FAQ", s.faqUrl],
    ["仓库", s.repoUrl],
    ["Releases", s.releasesUrl],
    ["插件市场", s.marketUrl],
    ["sitemap", `${ORIGIN}/sitemap.xml`],
  ]) {
    if (!text.includes(needle)) errors.push(`llms.txt 缺少${label}链接：${needle}`);
  }
  for (const word of ["无限暖暖", "Windows", s.version || "3.0.0", "本地"]) {
    if (!text.includes(word)) errors.push(`llms.txt 缺少关键定位词：${word}`);
  }
  if (/3\.0\.0-beta/.test(text)) errors.push("llms.txt 含 beta 死链版本");
  if (text.split(/\r?\n/).length > 220) errors.push("llms.txt 行数超过 220，需保持精简");
  if (/<script/i.test(text)) errors.push("llms.txt 不应含脚本标签");
  return errors;
}

function validateFaqHtmlFresh(html, faq) {
  const text = visibleText(html);
  const missing = [];
  for (const g of faq.groups || []) for (const it of g.items || []) if (!text.includes(it.q)) missing.push(it.id);
  return missing.length ? [`静态 FAQ 页缺少条目：${missing.join(", ")}`] : [];
}

function relativeRefs(html, base) {
  const refs = [];
  const rx = /(?:href|src)="([^"]+)"/gi;
  for (const m of html.matchAll(rx)) {
    const raw = m[1].trim();
    if (!raw || /^(https?:|mailto:|#|data:)/i.test(raw)) continue;
    refs.push({ raw, file: join(base, raw.split("#")[0].split("?")[0]) });
  }
  return refs;
}

function loadFaq() {
  const p = join(ROOT, "content", "faq.json");
  assert.ok(existsSync(p), "content/faq.json 缺失");
  return JSON.parse(readFileSync(p, "utf8"));
}

/* ── A. 正常路径 ── */
test("A1 content/faq.json 结构、依据与文本安全校验通过", () => {
  const faq = loadFaq();
  const errors = validateFaq(faq);
  assert.deepEqual(errors, [], errors.join("；"));
  const total = faq.groups.reduce((n, g) => n + g.items.length, 0);
  assert.ok(total >= 36, `问答数不足：${total}`);
});

test("A2 site/faq.html 静态正文与 FAQPage 结构化数据一致", () => {
  const p = join(SITE, "faq.html");
  assert.ok(existsSync(p), "site/faq.html 缺失");
  const html = readFileSync(p, "utf8");
  const faq = loadFaq();
  const errors = validateFaqPage(html, faq);
  assert.deepEqual(errors, [], errors.join("；"));
});

test("A3 site/llms.txt 含定位摘要、关键事实与必备链接", () => {
  const p = join(SITE, "llms.txt");
  assert.ok(existsSync(p), "site/llms.txt 缺失");
  const text = readFileSync(p, "utf8");
  const faq = loadFaq();
  const errors = validateLlms(text, faq);
  assert.deepEqual(errors, [], errors.join("；"));
});

test("A4 site/index.html 含 canonical / og / 正确版本与 noscript 定位摘要", () => {
  const p = join(SITE, "index.html");
  assert.ok(existsSync(p), "site/index.html 缺失");
  const html = readFileSync(p, "utf8");
  const faq = loadFaq();
  const errors = [];
  if (!new RegExp(`<link\\b[^>]*rel="canonical"[^>]*href="${ORIGIN}/"`, "i").test(html)) errors.push("缺少 canonical=/");
  if (!/llms\.txt/.test(html)) errors.push("缺少 llms.txt 指引");
  if (!/<meta\b[^>]*property="og:url"[^>]*content="[^"]+"/i.test(html)) errors.push("缺少 og:url");
  if (!/<noscript\b[\s\S]*?faq\.html[\s\S]*?<\/noscript>/i.test(html)) errors.push("noscript 缺少 faq.html 链接");
  if (html.includes("3.0.0-beta.exe")) errors.push("index.html 仍含 3.0.0-beta.exe 死链");
  const lds = extractLdJson(html);
  if (lds.some((x) => x.__parseError)) errors.push("JSON-LD 存在无法解析的块");
  const app = lds.map((x) => findNode(x, "SoftwareApplication")).find(Boolean);
  if (!app) errors.push("缺少 SoftwareApplication JSON-LD");
  else {
    if (app.softwareVersion !== faq.site.version) errors.push(`softwareVersion ${app.softwareVersion} ≠ ${faq.site.version}`);
    if (app.downloadUrl !== faq.site.downloadUrl) errors.push(`downloadUrl ${app.downloadUrl} ≠ ${faq.site.downloadUrl}`);
  }
  assert.deepEqual(errors, [], errors.join("；"));
});

test("A5 单文件源内嵌 faq-data 与 canonical 相等且无死链/非法 link", () => {
  assert.ok(existsSync(SINGLE), "单文件源缺失");
  const html = readFileSync(SINGLE, "utf8");
  const faq = loadFaq();
  const errors = [];
  const m = html.match(/<script id="faq-data" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) errors.push("缺少 #faq-data 数据块");
  else {
    const embedded = JSON.parse(m[1]);
    if (JSON.stringify(embedded) !== JSON.stringify(faq)) errors.push("内嵌 faq-data 与 content/faq.json 不一致");
  }
  if (!/function pgFaqView\s*\(/.test(html)) errors.push("缺少 pgFaqView()");
  if (!/h==='\/faq'/.test(html)) errors.push("render() 未注册 /faq 路由");
  if (html.includes("3.0.0-beta.exe")) errors.push("单文件仍含 3.0.0-beta.exe 死链");
  const nonDataLinks = [...html.matchAll(/<link\b(?![^>]*href="data:)[^>]*>/gi)];
  if (nonDataLinks.length) errors.push("单文件存在非 data: 的 <link>（违反零外链不变量）");
  const lds = extractLdJson(html);
  const app = lds.map((x) => findNode(x, "SoftwareApplication")).find(Boolean);
  if (!app) errors.push("单文件缺少 SoftwareApplication JSON-LD");
  else if (app.softwareVersion !== faq.site.version || app.downloadUrl !== faq.site.downloadUrl) {
    errors.push("单文件 JSON-LD 的版本或下载地址与 canonical 不一致");
  }
  assert.deepEqual(errors, [], errors.join("；"));
});

test("A6 首选 AtomGit 发布页，移除过期站内安装包，保留三种网盘", () => {
  const {site} = loadFaq();
  assert.equal(site.downloadUrl, "https://atomgit.com/gcw_UrA9sdDn/MeowStarMap/releases");
  for (const file of [SINGLE, "site/index.html", "site/faq.html", "site/llms.txt", "content/faq.json"]) {
    const body = read(file);
    assert.ok(body.includes(site.downloadUrl), file);
    assert.doesNotMatch(body, /meow\.qianqianlulu\.cn\/MeowStarMap-Installer-[^"\s]+\.exe/i, file);
    if (file === SINGLE || file === "site/index.html") {
      for (const host of ["pan.xunlei.com", "pan.baidu.com", "yun.139.com"]) assert.ok(body.includes(host), host);
    }
  }
});

test("A7 导览素材可离线使用，线上版只保留本地图片路径", () => {
  const assets = file => JSON.parse(read(file).match(/<script id="tour-assets" type="application\/json">(.+?)<\/script>/)[1]);
  const embedded = assets(SINGLE), built = assets("site/index.html");
  const full = ["bloom","camera","dusk","gallery","mark","prism","setup","spark","selection","options"];
  const previews = ["bloom-144","dusk-144","prism-144","bloom-384","dusk-384","prism-384","spark-384","gallery-720","setup-640"];
  for (const key of ["home","scan","history","video","night","appearance-natural","plugins","uninstall-warning","install-progress"]) {
    full.push(key);
    previews.push(key + (/install-/.test(key) ? "-640" : "-720"));
  }
  assert.deepEqual(Object.keys(built).sort(), [...full,...previews].sort());
  for (const [key, src] of Object.entries(built)) {
    assert.equal(src, "assets/tour/" + key + ".webp");
    assert.match(embedded[key], /^data:image\/webp;base64,/);
    assert.deepEqual(readFileSync(join(SITE, src)), Buffer.from(embedded[key].split(",")[1], "base64"));
  }
});

test("A7.1 线上字体独立缓存并与单文件中的字体子集完全相同", () => {
  const css = read("site/assets/site.css");
  const embedded = [...read(SINGLE).matchAll(/data:font\/woff2;base64,([A-Za-z0-9+/=]+)/g)];
  assert.equal(embedded.length, 4);
  const license = read("site/assets/fonts/OFL.txt");
  assert.ok(license.includes("Inter Project Authors") && license.includes("Adobe") && license.includes("SIL OPEN FONT LICENSE"));
  for (const [i, font] of ["inter", "noto-sans-sc", "noto-sans-sc-docs", "noto-sans-sc-extra"].entries()) {
    const path = "fonts/" + font + ".woff2";
    assert.ok(css.includes(path));
    assert.deepEqual(readFileSync(join(SITE, "assets", path)), Buffer.from(embedded[i][1], "base64"));
  }
});

test("A8 市场目录与正式版能力分开，开发线不混入结构化数据", () => {
  const {site} = loadFaq();
  assert.equal(site.version, "3.0.0");
  assert.equal(site.developmentVersion, "3.0.1");
  assert.deepEqual(site.marketPlugins.map(p => p.id).sort(), [
    "nikki.map","nikki.report","nikki.photostudio","meow.album-dedupe","nikki.decoder","local.damiaocamera",
    "flashgaze","local.c-drive-cleaner","meowstarmap.share","nikkicube.album-reader",
    "meow-star-map.plugin-market","meow-star-map.host-doctor","meow-star-map.custom-update-source"
  ].sort());
  assert.equal(site.marketPlugins.find(p => p.id === "nikki.decoder").bundled, "1.1.0");
  for (const file of [SINGLE, "site/index.html", "site/faq.html"]) {
    const ld = [...read(file).matchAll(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/g)]
      .map(m => findNode(JSON.parse(m[1]), "SoftwareApplication")).find(Boolean);
    assert.deepEqual(ld.featureList,site.featureList,file);
    assert.doesNotMatch(ld.featureList.join(" "), /二维码|ParamBox|200\s*MB|分享历史|3\.0\.1/);
  }
});

test("A8.1 分享卡片使用官网同源的画廊截图", () => {
  const preview = "assets/tour/gallery.webp";
  assert.ok(existsSync(join(SITE, preview)));
  for (const file of [SINGLE, "site/index.html", "site/faq.html"]) {
    const html = read(file);
    for (const tag of ['property="og:image"', 'name="twitter:image"']) {
      assert.ok(html.includes(tag + ' content="' + ORIGIN + '/' + preview + '"'), file);
      assert.ok(html.includes(tag.replace('image"', 'image:alt"')), file);
    }
  }
});

test("A8.2 独立包和参考插件在 llms.txt 中分渠道列出，正式版功能列表排除编辑器", () => {
  const { site } = loadFaq();
  const text = read("site/llms.txt");
  const section = heading => text.split("## " + heading)[1].split("## ")[0];
  const market = section("插件市场");
  const extras = { standalone: section("独立插件包"), reference: section("仓库参考工程") };
  assert.equal(site.extraPlugins.length, 4);
  for (const { id, channel, version, name, requires200 } of site.extraPlugins) {
    const item = name + " " + version + "（" + id;
    assert.ok(extras[channel].includes(item), item);
    assert.ok(!market.includes(item), item);
    if (requires200) assert.match(extras[channel], /200 MB.*3\.0\.0 正式版无法安装/);
  }
  assert.doesNotMatch(site.featureList.join(" "), /影像编辑器|多轨混剪/);
});

test("A9 sitemap 覆盖 /faq.html，robots 提及 llms.txt", () => {
  const sitemap = read("site/sitemap.xml");
  assert.ok(sitemap.includes(`<loc>${ORIGIN}/faq.html</loc>`), "sitemap 缺少 /faq.html");
  const robots = read("site/robots.txt");
  assert.ok(robots.includes("llms.txt"), "robots.txt 未提及 llms.txt");
  assert.ok(!/Disallow:\s*\//.test(robots), "robots.txt 不应阻断抓取");
});

/* ── B. 重建一致性 ── */
test("B1 build_site.py 含 FAQ / llms 生成、head 注入、sitemap 入口与自检", () => {
  const src = read("perf/tools/build_site.py");
  for (const needle of [
    'faq.json',
    'SITE / "faq.html"',
    'SITE / "llms.txt"',
    "FAQPage",
    "rel=\"canonical\"",
    "<noscript",
    "llms.txt",
    "faq.html",
  ]) {
    assert.ok(src.includes(needle), `build_site.py 缺少：${needle}`);
  }
  const sStart = src.indexOf("sitemap_pages = (");
  const sEnd = src.indexOf("write_text_crlf(SITE / \"sitemap.xml\"", sStart);
  assert.ok(sStart > -1 && sEnd > sStart, "未找到 sitemap 生成块");
  assert.ok(src.slice(sStart, sEnd).includes(`${ORIGIN}/faq.html`), "sitemap 生成块缺少 /faq.html");
  assert.ok(src.includes("problems.append"), "缺少自检 problems.append");
});

test("B2 build_content.py 含 faq-data 正则、校验与注入", () => {
  const src = read("perf/tools/build_content.py");
  for (const needle of ["faq-data", "FAQ_FILE", "faq.json", "validate_faq", "faq-data"]) {
    assert.ok(src.includes(needle), `build_content.py 缺少：${needle}`);
  }
});

test("B3 新产物中的站内相对链接均指向真实文件", () => {
  const faqHtml = read("site/faq.html");
  const refs = relativeRefs(faqHtml, SITE);
  const broken = refs.filter((r) => !existsSync(r.file));
  assert.deepEqual(broken.map((r) => r.raw), [], "faq.html 存在失效相对链接");
});

/* ── C. 边界与失败 ── */
function cloneFaq() {
  return JSON.parse(JSON.stringify(loadFaq()));
}

test("C1 非法 FAQ 逐项被拒绝", () => {
  const cases = [
    ["缺依据", (f) => { f.groups[0].items[0].sources = []; }, "sources"],
    ["重复 id", (f) => { f.groups[0].items[1].id = f.groups[0].items[0].id; }, "重复"],
    ["非法 URL", (f) => { f.groups[0].items[0].sources[0].url = "https://example.com/x"; }, "白名单"],
    ["其他 AtomGit 仓库", (f) => { f.groups[0].items[0].sources[0].url = "https://atomgit.com/other/repo/releases"; }, "白名单"],
    ["HTTP URL", (f) => { f.groups[0].items[0].sources[0].url = "http://github.com/QianQianLuLu1/MeowStarMap"; }, "白名单"],
    ["HTML 注入", (f) => { f.groups[0].items[0].a += "<script>alert(1)</script>"; }, "不安全字符"],
    ["禁用词", (f) => { f.groups[0].items[0].a += "免费最强"; }, "无依据宣称词"],
    ["非问句", (f) => { f.groups[0].items[0].q = "这不是一个问题。"; }, "问号"],
    ["条目不足", (f) => { f.groups = f.groups.slice(0, 5); }, "groups"],
  ];
  for (const [name, mutate, expect] of cases) {
    const f = cloneFaq();
    mutate(f);
    const errors = validateFaq(f);
    assert.ok(errors.some((e) => e.includes(expect)), `${name} 未被拒绝：${JSON.stringify(errors)}`);
  }
});

test("C2 FAQPage 缺答案或数量不一致会被拒绝", () => {
  const faq = loadFaq();
  const good = read("site/faq.html");
  assert.deepEqual(validateFaqPage(good, faq), []);
  const fewer = cloneFaq();
  fewer.groups[0].items.pop();
  const errors = validateFaqPage(good, fewer);
  assert.ok(errors.some((e) => e.includes("数量")), `数量不一致未报错：${errors.join("；")}`);
  const mutated = good.replace('"acceptedAnswer"', '"acceptedAnswerBroken"');
  assert.ok(validateFaqPage(mutated, faq).length > 0, "缺少 acceptedAnswer 未被拒绝");
});

test("C3 llms.txt 缺链接或缺关键事实会被拒绝", () => {
  const faq = loadFaq();
  const good = read("site/llms.txt");
  assert.deepEqual(validateLlms(good, faq), []);
  const noFaq = good.split(faq.site.faqUrl).join("https://example.com/faq");
  assert.ok(validateLlms(noFaq, faq).some((e) => e.includes("FAQ")), "缺少 FAQ 链接未被拒绝");
  const noVersion = good.split(faq.site.version).join("x.y.z");
  assert.ok(validateLlms(noVersion, faq).some((e) => e.includes("关键定位词")), "缺少版本词未被拒绝");
});

test("C4 静态页缺条目会被过期检测拒绝", () => {
  const faq = loadFaq();
  const html = read("site/faq.html");
  assert.deepEqual(validateFaqHtmlFresh(html, faq), []);
  const firstQ = faq.groups[0].items[0].q;
  const broken = html.split(firstQ).join("已删除的问题");
  const errors = validateFaqHtmlFresh(broken, faq);
  assert.ok(errors.some((e) => e.includes(faq.groups[0].items[0].id)), "缺条目未被检测");
});
