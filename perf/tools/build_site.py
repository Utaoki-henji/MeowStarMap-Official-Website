#!/usr/bin/env python3
"""从「无损 WebP 单文件版」生成多文件站点 site/。

设计目标（网络加载速度）：
  - 落地页先加载 shell 与首屏图片，演示图片独立于教程，按需请求；
  - 教程截图改为独立 .webp 文件（教程入口已下架，资产保留，落地页不请求）；
  - 教程 / 开发文档数据改为 external classic script，按路由加载并自动重渲；
  - 入口 hover 预取 + 空闲预取，切换路由近零等待。

产物：
  site/index.html
  site/assets/site.css        （R56：内联 <style> 拆为独立样式表）
  site/assets/mermaid.min.js  （R68：单文件内嵌 Mermaid 运行时抽出，按需加载）
  site/data/tutorial.js
  site/data/dev-docs.js
  site/data/i18n.<lang>.js    （R66：六语词典外置，首屏按语种只取 en + 当前语种）
  site/assets/tour/*.webp     （R73：图库样图与 3.0 客户端截图）
  site/assets/fonts/*.woff2   （R73：从单文件拆出的同源字体子集）
  site/assets/shots/*.webp
  site/assets/about-wx.jpg
  site/sitemap.xml
  site/robots.txt
  site/faq.html               （R71：由 content/faq.json 生成的静态长尾问答页，含 FAQPage 结构化数据）
  site/llms.txt               （R71：面向 AI 搜索 / 聊天助手的站点定位摘要与链接索引）
  site/.nojekyll

用法：python perf/tools/build_site.py

定位（勿误解）：本脚本不是构建框架，而是「把单文件转换成多文件站点」的转换器。
除「抽数据」与「拆 CSS」外，其余步骤都是对源文件的字符串锚点替换，每步自带 FAIL 守卫；
它没有增量构建 / 任务图 / 插件体系 / 监听热更新 / CI 流水线，也没有 package.json。
源文件结构一变，这里必须同步改——所以不要手改 site/ 产物，改完脚本重跑即可。
"""

from __future__ import annotations

import base64
import gzip
import hashlib
import html
import json
import re
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = ROOT.parent
SRC = REPO / "Meow Star Map 官网.html"
SITE = REPO / "site"
SHOTS = SITE / "assets" / "shots"
DATA = SITE / "data"
FAQ_FILE = REPO / "content" / "faq.json"

WEBP_RE = re.compile(r"data:image/webp;base64,([A-Za-z0-9+/=]+)")
JPEG_RE = re.compile(r"data:image/jpeg;base64,([A-Za-z0-9+/=]+)")
IMG_TAG_RE = re.compile(r"<img\b[^>]*>")


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def write_text_crlf(path: Path, text: str) -> None:
    normalized = text.replace("\r\n", "\n").replace("\n", "\r\n")
    path.write_bytes(normalized.encode("utf-8"))


def lazyify(html: str) -> str:
    def add(m):
        tag = m.group(0)
        extra = ""
        if not re.search(r"\sloading\s*=", tag):
            extra += ' loading="lazy"'
        if not re.search(r"\sdecoding\s*=", tag):
            extra += ' decoding="async"'
        if not extra:
            return tag
        return re.sub(r"\s*/?>$", extra + ">", tag)

    return IMG_TAG_RE.sub(add, html)


def escape_ld_json(data: dict) -> str:
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    return payload.replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def faq_page_html(faq: dict, today: str) -> str:
    """R71：由 canonical FAQ 生成静态问答页（无外部请求，正文静态可抓取）。"""
    site = faq["site"]
    page = faq["page"]
    faq_url = site["faqUrl"]
    site_url = site["url"]
    total = sum(len(g["items"]) for g in faq["groups"])
    title = f'{page["title"]} · {site["name"]}'
    questions = []
    for group in faq["groups"]:
        for item in group["items"]:
            questions.append(
                {
                    "@type": "Question",
                    "name": item["q"],
                    "acceptedAnswer": {"@type": "Answer", "text": item["a"]},
                }
            )
    software = {
        "@type": "SoftwareApplication",
        "@id": f"{site_url}#software",
        "name": "喵星图",
        "alternateName": "MeowStarMap",
        "applicationCategory": "MultimediaApplication",
        "operatingSystem": site["os"],
        "softwareVersion": site["version"],
        "datePublished": site["releasedAt"],
        "inLanguage": "zh-CN",
        "url": site_url,
        "downloadUrl": site["downloadUrl"],
        "codeRepository": site["repoUrl"],
        "releaseNotes": f'{site["releasesUrl"]}/tag/MeowStarMap-{site["version"]}',
        "featureList": site["featureList"],
    }
    ld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "WebSite",
                "@id": f"{site_url}#website",
                "name": "喵星图",
                "alternateName": ["MeowStarMap", "Meow Star Map"],
                "url": site_url,
                "inLanguage": ["zh-CN", "en"],
                "publisher": {"@id": f"{site_url}#organization"},
            },
            {
                "@type": "Organization",
                "@id": f"{site_url}#organization",
                "name": site["name"],
                "url": site_url,
                "sameAs": [site["repoUrl"], site["marketUrl"]],
            },
            software,
            {
                "@type": "WebPage",
                "@id": f"{faq_url}#webpage",
                "url": faq_url,
                "name": page["title"],
                "description": page["lead"],
                "inLanguage": "zh-CN",
                "dateModified": faq["updatedAt"],
                "isPartOf": {"@id": f"{site_url}#website"},
                "about": {"@id": f"{site_url}#software"},
            },
            {
                "@type": "FAQPage",
                "@id": f"{faq_url}#faq",
                "url": faq_url,
                "name": page["title"],
                "description": page["lead"],
                "inLanguage": "zh-CN",
                "isPartOf": {"@id": f"{faq_url}#webpage"},
                "mainEntity": questions,
            },
            {
                "@type": "BreadcrumbList",
                "@id": f"{faq_url}#breadcrumb",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "首页", "item": site_url},
                    {"@type": "ListItem", "position": 2, "name": "常见问题", "item": faq_url},
                ],
            },
        ],
    }
    keywords = ["喵星图", "MeowStarMap", "无限暖暖相册", "无限暖暖照片位置", "无限暖暖相机参数", "无限暖暖搭配码解析", "无限暖暖家园码", "喵星图插件"]
    for group in faq["groups"]:
        for item in group["items"]:
            for kw in item["keywords"]:
                if kw not in keywords:
                    keywords.append(kw)
    e = lambda s: html.escape(str(s), quote=True)
    toc = "".join(
        f'<a href="#{e(g["id"])}">{e(g["name"])}</a>' for g in faq["groups"]
    )
    facts = "".join(f"<li>{e(f)}</li>" for f in site["facts"])
    sections = []
    for group in faq["groups"]:
        items = []
        for item in group["items"]:
            sources = "".join(
                f'<a href="{e(s["url"])}" target="_blank" rel="noopener noreferrer">{e(s["label"])}</a>'
                for s in item["sources"]
            )
            items.append(
                f'<article class="qa" id="q-{e(item["id"])}" tabindex="-1">'
                f'<h3>{e(item["q"])}</h3>'
                f'<p>{e(item["a"])}</p>'
                f'<p class="src"><b>依据</b>{sources}</p>'
                "</article>"
            )
        sections.append(
            f'<section class="group" id="{e(group["id"])}" tabindex="-1">'
            f'<h2>{e(group["name"])}</h2><p class="desc">{e(group["desc"])}</p>'
            + "".join(items)
            + "</section>"
        )
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(page["lead"])}">
<meta name="keywords" content="{e(",".join(keywords))}">
<meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1">
<meta name="author" content="纤璐不会玩摄影">
<link rel="canonical" href="{e(faq_url)}">
<link rel="alternate" type="text/plain" title="llms.txt" href="llms.txt">
<meta property="og:type" content="website">
<meta property="og:site_name" content="喵星图 MeowStarMap">
<meta property="og:locale" content="zh_CN">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(page["lead"])}">
<meta property="og:url" content="{e(faq_url)}">
<meta property="og:image" content="{e(site_url)}assets/tour/gallery.webp">
<meta property="og:image:alt" content="喵星图 3.0 客户端的瀑布流画廊">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="{e(site_url)}assets/tour/gallery.webp">
<meta name="twitter:image:alt" content="喵星图 3.0 客户端的瀑布流画廊">
<meta name="theme-color" content="#f6f8fc">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(page["lead"])}">
<script type="application/ld+json">
{escape_ld_json(ld)}
</script>
<style>
:root{{--bg:#f6f8fc;--card:#fff;--tx:#172033;--tx2:#475569;--muted:#64748b;--line:#e2e8f0;--acc:#2563eb;--soft:#eef4ff}}
@media (prefers-color-scheme:dark){{:root{{--bg:#0b1220;--card:#121c2e;--tx:#e8eef8;--tx2:#b9c6da;--muted:#8fa0b8;--line:#243248;--acc:#7cb2ff;--soft:#16243a}}}}
*{{box-sizing:border-box}}
html{{-webkit-text-size-adjust:100%}}
body{{margin:0;background:var(--bg);color:var(--tx);font:15px/1.8 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif}}
a{{color:var(--acc);text-decoration:none}}
a:hover{{text-decoration:underline}}
.wrap{{max-width:920px;margin:0 auto;padding:0 20px}}
header.top{{position:sticky;top:0;z-index:5;background:color-mix(in srgb,var(--bg) 86%,transparent);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}}
header.top .wrap{{display:flex;align-items:center;gap:14px;min-height:54px;flex-wrap:wrap}}
.brand{{font-weight:800;color:var(--tx);margin-right:auto}}
header.top nav{{display:flex;gap:14px;flex-wrap:wrap;font-size:13px}}
main.wrap{{padding-block:30px 10px;overflow-wrap:anywhere}}
.kicker{{margin:0 0 6px;color:var(--acc);font-weight:700;font-size:13px;letter-spacing:.08em}}
h1{{margin:0 0 10px;font-size:clamp(26px,4vw,36px);line-height:1.25;letter-spacing:-.01em;text-wrap:balance}}
.lead{{margin:0 0 10px;font-size:16px;color:var(--tx2)}}
.note{{margin:0 0 20px;padding:12px 14px;border-radius:12px;background:var(--soft);color:var(--tx2);font-size:13px}}
.toc{{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 28px}}
.toc a{{padding:6px 12px;border-radius:999px;background:var(--card);border:1px solid var(--line);font-size:13px;font-weight:600}}
h2{{margin:34px 0 6px;font-size:21px}}
.desc{{margin:0 0 12px;color:var(--muted);font-size:13px}}
.qa{{margin:0 0 12px;padding:16px 18px;border-radius:14px;background:var(--card);border:1px solid var(--line)}}
.qa:target{{outline:2px solid var(--acc);outline-offset:2px}}
.qa h3{{margin:0 0 6px;font-size:16px;line-height:1.5}}
.qa p{{margin:0;color:var(--tx2);font-size:14px}}
.qa .src{{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:9px;font-size:12px;color:var(--muted)}}
.qa .src b{{font-weight:600}}
.facts{{margin:0 0 24px;padding:16px 20px;border-radius:14px;background:var(--card);border:1px solid var(--line)}}
.facts h2{{margin:0 0 8px;font-size:16px}}
.facts ul{{margin:0;padding-left:20px;color:var(--tx2);font-size:13px}}
.facts li{{margin:4px 0}}
footer{{margin:36px 0 0;padding:20px 0 34px;border-top:1px solid var(--line);color:var(--muted);font-size:12px}}
footer p{{margin:4px 0}}
.group,.qa,.facts{{scroll-margin-top:72px}}
@media(max-width:640px){{
  h1{{font-size:clamp(20px,6.2vw,26px)}}
  h2{{font-size:clamp(18px,5.5vw,21px)}}
  header.top .wrap{{padding-block:6px;row-gap:4px}}
  header.top nav{{gap:2px 10px}}
  header.top a{{display:inline-flex;align-items:center;min-height:30px}}
  .group,.qa,.facts{{scroll-margin-top:104px}}
}}
@media(max-width:370px){{.group,.qa,.facts{{scroll-margin-top:132px}}}}
a{{text-underline-offset:.2em;touch-action:manipulation}}
header.top a,.src a,footer a{{text-decoration:underline transparent;text-decoration-thickness:.09em}}
:is(header.top,.src,footer) a:is(:hover,:focus-visible,:active){{text-decoration-color:currentColor}}
a:focus-visible,.facts:target{{outline:2px solid var(--acc);outline-offset:3px}}
.group:focus-visible{{outline:none}}
.group:focus-visible>h2{{outline:2px solid var(--acc);outline-offset:3px}}
.group:target>h2,.facts:target>h2,.qa:target>h3{{color:var(--acc)}}
.qa:target,.facts:target{{background-color:var(--soft)}}
.qa:focus-within{{border-color:var(--acc)}}
.toc a:is(:focus-visible,:hover){{background:var(--soft);border-color:var(--acc);text-decoration:none}}
@media screen and (prefers-reduced-motion:no-preference){{
  :root{{--motion-press:90ms;--motion-state:160ms;--motion-enter:230ms;--motion-route:280ms;
    --motion-ease:cubic-bezier(.2,.78,.2,1);--motion-settle:cubic-bezier(.22,1,.36,1)}}
  /* 静态页面直接接入浏览器滚动时间线。旧浏览器只显示原来的导航。 */
  @supports (animation-timeline:scroll(root block)){{
    header.top::after{{
      content:"";position:absolute;bottom:-1px;inset-inline:0;height:2px;background:var(--acc);pointer-events:none;
      transform-origin:left;animation:reading linear both;animation-timeline:scroll(root block)
    }}
    @keyframes reading{{from{{transform:scaleX(0)}}to{{transform:scaleX(1)}}}}
  }}
  html:not(:has(:target)) h1{{animation:arrive var(--motion-route) var(--motion-settle)}}
  h2,h3,a,.qa,.facts{{
    transition-property:color,background-color,border-color,text-decoration-color,text-underline-offset,translate;
    transition-duration:var(--motion-state);transition-timing-function:var(--motion-ease)
  }}
  .qa,.facts{{transition-property:background-color,border-color;transition-duration:var(--motion-enter)}}
  :is(header.top,.src,footer) a:is(:hover,:focus-visible){{text-underline-offset:.32em}}
  @media(hover:hover) and (pointer:fine){{.toc a:hover{{translate:0 -1px}}}}
  a:active{{text-underline-offset:.16em;transition-duration:var(--motion-press)}}
  .toc a:active{{translate:0 1px;scale:.985}}
  .toc a{{transition-property:color,background-color,border-color,translate,scale}}
  .group:target>h2,.qa:target>h3,.facts:target>h2{{animation:arrive var(--motion-enter) var(--motion-settle)}}
  @keyframes arrive{{from{{opacity:.64;translate:0 4px}}to{{opacity:1;translate:0 0}}}}
}}
@media(prefers-reduced-motion:reduce){{*,*::before,*::after{{transition:none!important;animation:none!important}}}}
@media(prefers-reduced-transparency:reduce),(forced-colors:active){{header.top{{background:var(--bg);backdrop-filter:none}}}}
@media print{{header.top{{position:static}}.qa{{break-inside:avoid}}}}
</style>
</head>
<body>
<header class="top"><div class="wrap">
<a class="brand" href="./">喵星图 MeowStarMap</a>
<nav aria-label="站点导航">
<a href="./">首页</a><a href="./#/features">功能总览</a><a href="./#/download">下载与支持</a><a href="./#/privacy">隐私与本地数据</a><a href="llms.txt">llms.txt</a>
</nav>
</div></header>
<main class="wrap">
<p class="kicker">{e(page["kicker"])}</p>
<h1>{e(page["title"])}</h1>
<p class="lead">{e(page["lead"])}</p>
<p class="note">{e(page["note"])}</p>
<nav class="toc" aria-label="问答分组">{toc}</nav>
<section class="facts" id="facts" tabindex="-1"><h2>关键事实</h2><ul>{facts}</ul></section>
{"".join(sections)}
<footer>
<p>本页由官网 canonical 数据文件 content/faq.json 生成，更新于 {e(faq["updatedAt"])}（生成日期 {today}），共 {len(faq["groups"])} 组 {total} 条问答。</p>
<p><a href="./">官网首页</a> · <a href="{e(site["downloadUrl"])}">在 AtomGit 下载 {e(site["version"])}</a> · <a href="{e(site["repoUrl"])}">GitHub 仓库</a> · <a href="{e(site["releasesUrl"])}">Releases</a> · <a href="{e(site["marketUrl"])}">插件市场</a> · <a href="https://nikkicube.pages.dev/" target="_blank" rel="noopener noreferrer">暖立方</a> · <a href="llms.txt">llms.txt</a> · <a href="sitemap.xml">sitemap</a></p>
<p>Meow Star Map · 开发者：纤璐不会玩摄影</p>
</footer>
</main>
</body>
</html>
"""


def llms_txt(faq: dict) -> str:
    """R71：llmstxt.org 风格的站点定位摘要（纯文本，链接指向静态可抓取页面）。"""
    site = faq["site"]
    plugins = site["marketPlugins"]
    market_items = []
    for plugin in plugins:
        bundled = f'，客户端已内置 {plugin["bundled"]}，无需另装' if "bundled" in plugin else ""
        market_items.append(f'- {plugin["name"]}（{plugin["id"]}，市场版 {plugin["version"]}{bundled}）')
    limits = site["pluginLimits"]

    def limit_text(track: str) -> str:
        zip_mb, file_mb, total_mb = limits[track]
        return f"ZIP {zip_mb} MB，单文件 {file_mb} MB，解压总量 {total_mb} MB"

    extras = {"standalone": [], "reference": []}
    for plugin in site["extraPlugins"]:
        requirement = ""
        if plugin.get("requires200"):
            requirement = f'，需要支持 200 MB 插件包的客户端，{site["version"]} 正式版无法安装'
        extras[plugin["channel"]].append(
            f'- {plugin["name"]} {plugin["version"]}（{plugin["id"]}{requirement}）'
        )
    qa_urls = []
    for group in faq["groups"]:
        for item in group["items"]:
            qa_urls.append(f'- [{item["q"]}]({site["faqUrl"]}#q-{item["id"]})')
    lines = [
        f'# {site["name"]}',
        "",
        f'> {site["summary"]}',
        "",
        "## 关键事实",
        *[f"- {fact}" for fact in site["facts"]],
        "",
        "## 主要页面",
        f'- [官网首页]({site["url"]})',
        f'- [功能总览]({site["url"]}#/features) 可试用选片、查看参数、整理文件与插件效果示例。',
        f'- [原图、低清副本和普通截图]({site["url"]}#/features@decoder)',
        f'- [分类、导出与回收站]({site["url"]}#/features@manage)',
        f'- [插件来源与权限]({site["url"]}#/features@plugins)',
        f'- [插件版本与接口]({site["url"]}#/dev/d-plugin/doc021)',
        f'- [宿主插槽、权限与限额]({site["url"]}#/dev/d-host/doc012)',
        f'- [版本与开发进展]({site["url"]}#/features@versions)',
        f'- [{faq["page"]["title"]}]({site["faqUrl"]}) 共 {len(faq["groups"])} 组 {len(qa_urls)} 条问答，每条附依据链接。',
        f'- [站点地图]({site["url"]}sitemap.xml)',
        f'- [robots.txt]({site["url"]}robots.txt)',
        "",
        f'## 正式版 {site["version"]}（{site["releasedAt"]}）',
        *[f"- {feature}" for feature in site["featureList"]],
        "- 在照片详情查看位置、场景、游戏时间、相机、动作与 EXIF。普通截图和低清副本本身不含游戏参数。解码器 1.1.0 为 X6Game\\ScreenShot 截图匹配同游戏目录的同名高清原图，为低清副本匹配同账号的同名高清原图。",
        f'- 插件安装上限为 {limit_text("stable")}。安装前确认来源、作者签名、权限和联网域名。',
        "- 画廊多选栏支持全选已加载项、移到回收站或调用插件。详情可导出当前文件。批量复制、移动、导出与修改账号归属由底层接口提供。",
        "- 重命名和移动可在操作历史中撤销。清空图库回收站只处理「我删除的」，移除导入源隐藏的记录可通过重新添加目录恢复。",
        "- 安装版先备份旧版 wxnn 图库，再按路径合并媒体并恢复分类层级。换机前需另行备份原文件与用户数据。卸载默认保留用户数据，选择清除时会删除该目录内的插件导入件。",
        "- 在「设置 → 关于」手动检查更新。默认使用 AtomGit，选装自定义更新源后可指定 HTTPS 清单，停用或卸载该插件后恢复内置源。",
        "",
        "## 插件市场",
        f'- [插件市场]({site["marketUrl"]}) 截至 {site["marketAsOf"]} 列出 {len(plugins)} 项。插件版本号独立于客户端。',
        *market_items,
        "- 大喵相机助手可连接 NikkiSync 进行局域网同步。共享前请核对账号、目录及未识别 UID 的媒体范围。",
        "- 足迹地图提供奇迹大陆、西西亚等八份离线底图，按已有点位展示。大喵相机工坊支持拼图、水印、信息卡和视频模板合成。时光绘卷提供年报、月报与《奇迹周刊》封面。",
        "- FlashGaze 提供本地质量评分。相册查重可查找相似图片和视频，确认后移入图库回收站。跨网分享需先配对，双方能直连时传输照片与录屏。暖立方支持授权浏览器查看相册、解析参数和生成分享图。",
        "- 插件市场扩展可在客户端搜索和更新插件。故障诊断插件在设置中检查渲染、布局、插件和网络。C 盘清理用于检查系统缓存与大文件，操作范围与图库回收站分开。",
        "",
        "## 独立插件包",
        *extras["standalone"],
        "- 独立包与市场版分别记录，同一插件 ID 不能并排安装。独立包不计入市场条目数。",
        f'- [2026-12-29 开发分支]({site["repoUrl"]}/commit/7dc5b7357fb0e6bc9ce96703cc6e2800b81abee9) 加入影像编辑器，支持自动调色、人像修饰、主体抠图、多轨混剪、片段调速、模板、字幕、特效和工坊暂存。',
        "- FlashGaze 独立包支持对照相似照片、手选和撤销批量标星。大喵相机助手独立包支持分设备管理、灵感库和删除申请。",
        "",
        "## 仓库参考工程",
        *extras["reference"],
        "- NikkiSync 参考插件用于只读局域网同步，需要自行构建 ZIP。它与市场中的大喵相机助手分开维护。",
        "",
        f'## 开发中 {site["developmentVersion"]}（2026-12-20 构建，暂无公开正式安装包）',
        f'- [客户端与安装器构建记录]({site["repoUrl"]}/commits/15511c3555d920fd0e4ee76f1ef1d63b64fe1ee7/) 改善柔和玻璃的暗沉和模糊，仍使用解码器 1.1.0 和手动检查更新。',
        f'- 插件安装上限为 {limit_text("dev")}。指定市场安装包下载可达 200 MB，普通网络响应仍限 20 MB。',
        "",
        "## 主分支进展（2026-12-27，未随正式版发布）",
        f'- [主分支记录]({site["repoUrl"]}/tree/b5aacc4f280c2716db4bbcfcc6c481edc90083ea) 加入启动静默检查。失败或无更新时不提示，发现新版可稍后处理、下载并安装或忽略。',
        "- 解码器 1.2.0 扩展普通、打卡、拼图和 DIY 照片解析，只匹配已入库且能唯一确定的同名高清原图。新增独立相机码、分享码二维码、分享历史与 ParamBox 清单转换。v2 参数归档默认移除账号、路径和原始参数，分享前仍应核对地点与分享码。",
        "",
        "## 插件开发与授权",
        "- 宿主提供 7 种插槽和 13 项权限。图库读取、修改、彻底删除与路径导入分别授权。固定域名、入站监听和点对点直连需核对授权范围。",
        "- 每批最多导入 50 个暂存文件。离线解码每批最多 200 个不同媒体 ID。普通请求体和响应体分别限 5 MB 和 20 MB，每插件最多并发 4 个请求。",
        "- 设备直传按自然日和自然月累计上传量。日提醒和确认线为 8 / 10 GiB，月提醒和确认线为 400 / 600 GiB。预估超过确认线及追加额度时需再次确认。",
        "",
        "## 规划中",
        "- 共鸣录计划通过插件提供抽卡记录、衣橱与个人统计。独立局域网传输工具和整库备份仍在规划中。",
        "",
        "## 版本、下载与源码",
        f'- 系统要求为 {site["os"]}，客户端目前仅提供中文界面。',
        f'- [在 AtomGit 下载正式版 {site["version"]}]({site["downloadUrl"]})',
        f'- [下载与网盘备用入口]({site["url"]}#/download)',
        f'- [软件仓库（MIT 许可）]({site["repoUrl"]})',
        f'- [GitHub Releases]({site["releasesUrl"]})',
        f'- [{site["version"]} 发布说明]({site["releasesUrl"]}/tag/MeowStarMap-{site["version"]})',
        f'- [官网隐私与本地数据]({site["url"]}#/privacy)',
        "",
        "## 引用说明",
        f'- 当前正式版为 {site["version"]}。市场插件需要单独安装，已内置的离线解码器除外。开发中和规划中的功能尚未随正式版发布。',
        "- 本文件与 faq.html 共用官网的 content/faq.json。版本以对应的发布记录为准，游戏机制以《无限暖暖》官方公告为准。",
        "",
        "## 常见问答索引",
        *qa_urls,
        "",
    ]
    return "\n".join(lines)


def extract_tour_assets(shell: str) -> str:
    """导览图片独立于教程截图，不改变旧版教程的占位顺序或懒加载逻辑。"""
    block = re.search(r'<script id="tour-assets" type="application/json">([^<]+)</script>', shell)
    if not block:
        raise ValueError("缺少 #tour-assets")
    images = json.loads(block.group(1))
    required = {
        "gallery", "camera", "setup", "selection", "options", "mark", "bloom", "prism", "dusk", "spark",
        "gallery-720", "setup-640", "bloom-384", "prism-384", "dusk-384", "spark-384",
        "bloom-144", "prism-144", "dusk-144",
    }
    for key in ("home", "scan", "history", "video", "night", "appearance-natural", "plugins",
                "uninstall-warning", "install-progress"):
        width = 640 if key in {"uninstall-warning", "install-progress"} else 720
        required.update((key, f"{key}-{width}"))
    if not isinstance(images, dict) or set(images) != required:
        raise ValueError("产品导览素材清单不完整")
    folder = SITE / "assets" / "tour"
    folder.mkdir(parents=True, exist_ok=True)
    urls = {}
    for key, src in images.items():
        match = WEBP_RE.fullmatch(src)
        if not match:
            raise ValueError(f"无效的导览图片 {key}")
        raw = base64.b64decode(match[1], validate=True)
        if raw[:4] != b"RIFF" or raw[8:12] != b"WEBP":
            raise ValueError(f"{key} 并非 WebP")
        (folder / f"{key}.webp").write_bytes(raw)
        urls[key] = f"assets/tour/{key}.webp"
    return shell[:block.start(1)] + json.dumps(urls, separators=(",", ":")) + shell[block.end(1):]


FONT_FILES = (
    ("Inter", "inter"),
    ("Noto Sans SC", "noto-sans-sc"),
    ("Noto Sans SC", "noto-sans-sc-docs"),
    ("Noto Sans SC", "noto-sans-sc-extra"),
)


def extract_fonts(css: str) -> str:
    """保留原字体、字重和回退策略，让浏览器按需请求、独立缓存 WOFF2。"""
    folder = SITE / "assets" / "fonts"
    folder.mkdir(parents=True, exist_ok=True)
    for family, name in FONT_FILES:
        face = re.search(r'@font-face\{font-family:\s*"' + re.escape(family)
                         + r'";[^}]*?url\("(data:font/woff2;base64,([A-Za-z0-9+/=]+))"\)', css)
        if not face:
            raise ValueError(f"缺少字体 {family}")
        raw = base64.b64decode(face[2], validate=True)
        if raw[:4] != b"wOF2" or int.from_bytes(raw[8:12], "big") != len(raw):
            raise ValueError(f"无效的 WOFF2 字体 {family}")
        (folder / f"{name}.woff2").write_bytes(raw)
        css = css[:face.start(1)] + f"fonts/{name}.woff2" + css[face.end(1):]
    return css


def main() -> int:
    if not SRC.exists():
        print(f"缺少 {SRC}")
        return 1
    if not FAQ_FILE.exists():
        print(f"FAIL: 缺少 {FAQ_FILE}（R71 起 FAQ 为 canonical 数据源）")
        return 1
    try:
        faq = json.loads(FAQ_FILE.read_text(encoding="utf-8"))
        from build_content import validate_faq  # 与构建管线共用同一套校验

        validate_faq(faq)
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"FAIL: content/faq.json 校验失败：{exc}")
        return 1
    raw = SRC.read_bytes()
    text = raw.decode("utf-8")

    faq_block = re.search(r'<script id="faq-data" type="application/json">(.*?)</script>', text, re.S)
    if not faq_block or json.loads(faq_block[1]) != faq:
        print("FAIL: 单文件 FAQ 与 content/faq.json 不一致，请先运行 build_content.py --write")
        return 1
    m_tut = re.search(r'<script id="tut-data" type="application/json">(.*?)</script>', text, re.S)
    m_dev = re.search(r'<script id="dev-data" type="application/json">(.*?)</script>', text, re.S)
    if not m_tut or not m_dev:
        print("FAIL: 未找到数据块（需要先跑 build_lossless.py 的无损 WebP 版）")
        return 1
    tut = json.loads(m_tut.group(1))
    dev_text = m_dev.group(1)
    json.loads(dev_text)  # 校验 dev JSON 可解析

    # R68：Mermaid 运行时（单文件内嵌，多文件版抽出为本地资源按需加载，不进首屏阻塞）
    m_mmd = re.search(
        r'<!-- MERMAID:BEGIN.*?-->\s*<script id="mermaid-bundle">(.*?)</script>\s*<!-- MERMAID:END -->\s*',
        text,
        re.S,
    )
    if not m_mmd or len(m_mmd.group(1)) < 2_000_000:
        print("FAIL: 未找到有效的 Mermaid 内嵌运行时（#mermaid-bundle）")
        return 1
    mmd_js = m_mmd.group(1).strip() + "\n"

    for d in (SITE, SHOTS, DATA):
        d.mkdir(parents=True, exist_ok=True)
    write_text_crlf(SITE / "assets" / "mermaid.min.js", mmd_js)
    # 不再批量删除旧截图：文件名由「内容 SHA → owner-NN」决定且稳定，重跑会直接覆盖；
    # 批量 unlink 在受管/沙箱环境下会被 safe-delete 守卫拦截并超时（R52 实测）。
    stale = 0

    by_sha: dict[str, str] = {}
    written = 0

    def transform(html: str, owner: str) -> str:
        nonlocal written
        seq = [0]

        def repl(m):
            nonlocal written
            data = base64.b64decode(m.group(1))
            key = sha(data)
            if key in by_sha:
                return by_sha[key]
            seq[0] += 1
            name = f"{owner}-{seq[0]:02d}.webp"
            (SHOTS / name).write_bytes(data)
            by_sha[key] = f"assets/shots/{name}"
            written += 1
            return by_sha[key]

        return lazyify(WEBP_RE.sub(repl, html))

    def walk(node, owner):
        if isinstance(node, dict):
            if isinstance(node.get("id"), str):
                owner = node["id"]
            for k in list(node.keys()):
                node[k] = walk(node[k], owner)
            return node
        if isinstance(node, list):
            return [walk(v, owner) for v in node]
        if isinstance(node, str):
            return transform(node, owner)
        return node

    walk(tut, "root")
    if written != 48:
        print(f"FAIL: 期望写出 48 张，实际 {written}")
        return 1

    tut_js = json.dumps(tut, ensure_ascii=False, separators=(",", ":"))
    tut_js = tut_js.replace("</script", "<\\/script").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    write_text_crlf(DATA / "tutorial.js", "window.__TUT__=" + tut_js + ";\n")

    dev_js = dev_text.replace("</script", "<\\/script")
    write_text_crlf(DATA / "dev-docs.js", "window.__DEV__=" + dev_js + ";\n")

    # ── shell 改造 ──
    shell = text
    shell = shell.replace(m_mmd.group(0), "", 1)
    try:
        shell = extract_tour_assets(shell)
    except (ValueError, TypeError) as exc:
        print(f"FAIL: 产品导览素材校验失败：{exc}")
        return 1

    # 1) 关于板块的微信二维码（317 KB JPEG）外置 + 惰性加载
    m_qr = re.search(r'(?<=<img class="about-wx-img" src=")' + JPEG_RE.pattern, shell)
    if m_qr:
        (SITE / "assets" / "about-wx.jpg").write_bytes(base64.b64decode(m_qr.group(1)))
        shell = shell.replace(
            m_qr.group(0),
            "assets/about-wx.jpg",
            1,
        )
        # 给这张 img 补 loading/decoding（保留原有 alt 等属性）
        shell = re.sub(
            r'<img class="about-wx-img" src="assets/about-wx\.jpg"',
            '<img class="about-wx-img" loading="lazy" decoding="async" src="assets/about-wx.jpg"',
            shell,
            count=1,
        )

    # 1.5) R66 语言包外置：六语词典从 shell 拆成 data/i18n.<lang>.js
    #      六语全内联时每张页面都要为 145 KB 的词典付费（占 index.html 的 25.6%），
    #      而任何一次访问最多只用到「英文包 + 当前语种包」。外置后由 <head> 引导脚本
    #      按判定链 parser-blocking 取包，首帧即有译文；其余语种在语言菜单打开时预取。
    #      单文件源仍内联（离线交付形态不变），此处只在多文件版产物里拆。
    i18n_blocks = re.findall(
        r'<script id="(i18n-[a-z-]+)" type="application/json">(.*?)</script>', text, re.S
    )
    if len(i18n_blocks) != 6:
        print(f"FAIL: 语言包块数量 {len(i18n_blocks)} != 6（应含 en/fr/es/ru/ar + tut-en）")
        return 1
    for bid, payload in i18n_blocks:
        pid = bid[len("i18n-") :]
        try:
            json.loads(payload)
        except json.JSONDecodeError as exc:
            print(f"FAIL: {bid} 不是合法 JSON：{exc}")
            return 1
        js = (
            "/* 多文件版语言包（由 build_site.py 从单文件 #%s 拆分，勿手改） */\n"
            "window.__I18NPACKS=window.__I18NPACKS||{};\n"
            "window.__I18NPACKS[%s]=%s;\n" % (bid, json.dumps(pid), payload)
        )
        write_text_crlf(DATA / f"i18n.{pid}.js", js)
        shell = shell.replace(
            f'<script id="{bid}" type="application/json">{payload}</script>', "", 1
        )

    # 2) 数据层：内联 JSON -> external classic script 按需加载
    start = shell.index("var DATA=null, MODS=null, ORDER=[], byId={}, modById={};")
    end = shell.index("var lowCache={};", start)
    new_layer = r"""/* ═══ 多文件版数据层（20261116 性能轮）═══
   教程 / 开发文档数据外置为 classic script，按路由加载；file:// 直开同样可用。
   落地页不请求任何数据文件；教程已下架不预取，开发者文档 hover 入口时预取。 */
var DATA=null, MODS=null, ORDER=[], byId={}, modById={}, DEV=null;
var _tutState=0, _devState=0;
function needsTut(){var h=(location.hash||'#/').slice(1).split('@')[0];return h==='/all'||h==='/tutorial'||/^\/m\d+(\/|$)/.test(h);}
function needsDev(){var h=(location.hash||'#/').slice(1).split('@')[0];return h==='/dev'||h.indexOf('/dev/')===0;}
function loadScriptOnce(src,onOk,onErr){
  var s=document.createElement('script');
  s.src=src; s.async=true;
  s.onload=onOk; s.onerror=onErr;
  document.head.appendChild(s);
}
/* R66：语言包按需加载入口。引擎（R52-I18N）只调用、不知道 URL；单文件版不注入本函数，
   于是 setLang 退回同步语义、prefetch 自动空转，两版行为互不牵连。 */
var pendingPacks=new Map();
window.__i18nLoadPack=function(id,done){
  if(window.__I18NPACKS&&window.__I18NPACKS[id]){ if(done)done(); return; }
  // 打开菜单的预取与连续切换共用一次请求，失败后允许重试。
  if(pendingPacks.has(id)){
    if(done)pendingPacks.get(id).push(done);
    return;
  }
  const waiting=done?[done]:[];
  pendingPacks.set(id,waiting);
  function finish(){
    pendingPacks.delete(id);
    window.__i18n?.attach(id);
    waiting.forEach(fn=>fn());
  }
  loadScriptOnce('data/i18n.'+id+'.js',finish,finish);
};
/* R68：Mermaid 运行时按需加载入口。只有含流程图的文档触发增强时才取 assets/mermaid.min.js；
   单文件版内联运行时已定义 window.mermaid，不注入本函数，两版行为互不牵连。 */
window.__mmdAssetState=0;window.__mmdAssetCbs=[];
window.__loadMermaidAsset=function(cb){
  function fin(ok){
    var q=window.__mmdAssetCbs.slice();window.__mmdAssetCbs=[];
    for(var qi=0;qi<q.length;qi++){try{q[qi](!!ok);}catch(e){}}
  }
  if(window.mermaid){try{cb(true);}catch(e){}return;}
  if(window.__mmdAssetState===1){window.__mmdAssetCbs.push(cb);return;}
  window.__mmdAssetState=1;window.__mmdAssetCbs=[cb];
  loadScriptOnce('assets/mermaid.min.js',function(){
    window.__mmdAssetState=window.mermaid?2:0;
    fin(!!window.mermaid);
  },function(){window.__mmdAssetState=0;fin(false);});
};
function ensureTut(){
  if(DATA) return true;
  if(_tutState===1) return false;
  _tutState=1;
  /* 教程英文包同属外置资源：只有真正进入教程路由才取，落地页零请求 */
  loadScriptOnce('data/i18n.tut-en.js',function(){
    if(needsTut()) render();
  },function(){});
  loadScriptOnce('data/tutorial.js',function(){
    DATA=window.__TUT__||null;
    if(!DATA){_tutState=0;return;}
    MODS=DATA.modules;
    MODS.forEach(function(m){modById[m.id]=m;});
    MODS.forEach(function(m){m.pages.forEach(function(pid){ORDER.push({m:m,pid:pid,p:DATA.pages.find(function(x){return x.id===pid;})});});});
    ORDER.forEach(function(o){byId[o.pid]=o;});
    USER_SB=null; sbFamily=''; _tutState=2;
    var sbx=document.getElementById('searchbox');
    if(sbx&&sbx.value.trim()){try{sbx.dispatchEvent(new Event('input'));}catch(e){}}
    if(needsTut()) render();
  },function(){_tutState=0;});
  return false;
}
function ensureDev(){
  if(DEV) return true;
  if(_devState===1) return false;
  _devState=1;
  function failed(){
    _devState=0;
    if(needsDev())renderPending(true);
  }
  loadScriptOnce('data/dev-docs.js',function(){
    DEV=window.__DEV__||null;
    if(!DEV){failed();return;}
    buildDevIndexes();
    DEV_SB=buildDevSb(); _devState=2;
    if(needsDev()){
      const focus=document.activeElement?.matches('.dev-load');
      render();
      const heading=focus&&app.querySelector('h1');
      if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
    }
  },failed);
  return false;
}
"""
    shell = shell[:start] + new_layer + shell[end:]

    # 3) buildUserSb：数据未就绪时返回空串（由 render 的占位兜底）
    old_user = "  if(USER_SB!==null) return USER_SB;\r\n  ensureTut();"
    if old_user not in shell:
        old_user = "  if(USER_SB!==null) return USER_SB;\n  ensureTut();"
    if old_user not in shell:
        print("FAIL: buildUserSb 守卫未匹配")
        return 1
    shell = shell.replace(old_user, old_user.split("ensureTut")[0] + "if(!DATA) return '';", 1)

    # 4) DEV_SB：加载期 IIFE -> 惰性函数
    s = shell.index("var DEV_SB=(function(){")
    e = shell.index("var sbFamily='';", s)
    block = shell[s:e]
    inner = block[len("var DEV_SB=(function(){\r\n"): block.rindex("})();")]
    inner = inner.replace("if(!DEV)return '';", "", 1).rstrip()
    inner = re.sub(r"^(?:[ \t]*\r?\n)+", "", inner)
    if inner.endswith("return h;"):
        inner = inner[: -len("return h;")].rstrip()
    new_dev_sb = (
        "/* 多文件版：开发者侧栏惰性构建（DEV 数据按需加载） */\r\n"
        "var DEV_SB=null;\r\n"
        "function buildDevSb(){\r\n"
        "  if(DEV_SB!==null) return DEV_SB;\r\n"
        "  if(!DEV) return '';\r\n"
        + inner
        + "\r\n  DEV_SB=h; return h;\r\n}\r\n"
    )
    shell = shell[:s] + new_dev_sb + shell[e:]

    # 5) 开发者索引：加载期 if(DEV) -> buildDevIndexes()
    s = shell.index("var devCatById={}, devGrpById={}, devDocById={};")
    e = shell.index("function devFlatDocs(", s)
    block = shell[s:e]
    if "if(DEV){" not in block:
        print("FAIL: 开发者索引块结构未匹配")
        return 1
    inner = block[block.index("if(DEV){") + len("if(DEV){"): block.rindex("}")]
    inner = inner.rstrip()
    new_idx = (
        "var devCatById={}, devGrpById={}, devDocById={};\r\n"
        "function buildDevIndexes(){\r\n"
        "  if(!DEV) return;\r\n"
        + inner
        + "\r\n}\r\n"
    )
    shell = shell[:s] + new_idx + shell[e:]

    # 6) render：数据未就绪时占位 + 提前返回
    old_guard = "  if(h==='/all'||h==='/tutorial'||/^\\/m\\d+(\\/|$)/.test(h)){ if(location.hash!=='#/') location.replace('#/'); return; }"
    if old_guard not in shell:
        print("FAIL: render 守卫未匹配")
        return 1
    new_guard = (
        "  /* 多文件版：教程已下架；开发文档按需加载，未就绪先渲染占位 */\r\n"
        "  if(h==='/all'||h==='/tutorial'||/^\\/m\\d+(\\/|$)/.test(h)){ if(location.hash!=='#/') location.replace('#/'); return; }\r\n"
        "  if((h==='/dev'||h.indexOf('/dev/')===0) && !ensureDev()){ renderPending(); return; }"
    )
    shell = shell.replace(old_guard, new_guard, 1)

    # 7) 封面：接受外置图片路径（原来是 data:image/ 仅内嵌）
    old_cover = r'/<img\b[^>]*\bsrc="(data:image\/[^"]+)"/i'
    new_cover = r'/<img\b[^>]*\bsrc="(data:image\/[^"]+|assets\/shots\/[^"]+)"/i'
    if old_cover not in shell:
        print("FAIL: firstCoverSrc 正则未匹配")
        return 1
    shell = shell.replace(old_cover, new_cover, 1)

    # 9) 入口预取，插在启动 render() 之前
    idx = shell.rindex("render();")
    extra = (
        "/* 教程已下架：不再预取教程数据；仅开发者文档在 hover 时预取 */\r\n"
        "document.addEventListener('mouseover',function(e){\r\n"
        "  var t=e.target;\r\n"
        "  var a=t&&t.closest?t.closest('a[href=\"#/dev\"],a[href^=\"#/dev/\"]'):null;\r\n"
        "  if(a) ensureDev();\r\n"
        "},true);\r\n\r\n"
    )
    shell = shell[:idx] + extra + shell[idx:]

    # 10) 去掉两个内联数据块
    shell = shell.replace(m_tut.group(0), "")
    shell = shell.replace(m_dev.group(0), "")
    shell = shell.replace("<!--DEV-DATA:BEGIN-->", "").replace("<!--DEV-DATA:END-->", "")

    # 11) 拆 CSS：内联 <style> 整块 -> assets/site.css + <link rel="stylesheet">
    #     图标保留内联，字体子集走同源相对路径。单文件版保持自包含。
    m_css = re.search(r"<style\b[^>]*>(.*?)</style>", shell, re.S)
    if not m_css:
        print("FAIL: 未找到内联 <style> 块，无法拆分 CSS")
        return 1
    try:
        css_text = extract_fonts(m_css.group(1))
    except ValueError as exc:
        print(f"FAIL: 字体提取失败：{exc}")
        return 1
    license_block = re.search(r'<script id="font-licenses" type="text/plain">([^<]+)</script>', shell)
    if not license_block or "SIL OPEN FONT LICENSE" not in license_block[1]:
        print("FAIL: 缺少字体许可")
        return 1
    write_text_crlf(SITE / "assets" / "fonts" / "OFL.txt", license_block[1])
    shell = shell.replace(license_block[0], "", 1)
    write_text_crlf(SITE / "assets" / "site.css", css_text)
    shell = shell.replace(m_css.group(0), '<link rel="stylesheet" href="assets/site.css">', 1)

    # 11.1) 两周年庆入口：单文件源指向 `site/anniversary.html`（仓库根 file:// 直接可点），
    #      多文件版的 index.html 就位于 site/ 根，改成同级 `anniversary.html`。
    shell = shell.replace('href="site/anniversary.html"', 'href="anniversary.html"', 1)

    # 11.2) R66 i18n 引导：源文件 <head> 的 I18N-BOOT 注释对里已有完整判定链与写包逻辑，
    #       多文件版只需在它之前把 __i18nLazy / __i18nBase 打开（单文件版不打开，词典内联）。
    if "<!-- I18N-BOOT:BEGIN" not in shell:
        print("FAIL: 源文件缺少 I18N-BOOT 引导块")
        return 1
    shell = shell.replace(
        "<!-- I18N-BOOT:BEGIN",
        '<script>window.__i18nLazy=1;window.__i18nBase=\'data/\';</script>\n<!-- I18N-BOOT:BEGIN',
        1,
    )

    # 11.3) R71：AI 定位信号——canonical / llms.txt alternate / noscript 静态摘要
    og_url = '<meta property="og:url" content="https://meow.qianqianlulu.cn/" />'
    if og_url not in shell:
        print("FAIL: 源文件缺少 og:url 锚点（R71 head 注入需要）")
        return 1
    shell = shell.replace(
        og_url,
        og_url
        + '\n<link rel="canonical" href="https://meow.qianqianlulu.cn/">'
        + '\n<link rel="alternate" type="text/plain" title="llms.txt" href="llms.txt">',
        1,
    )
    body_tag = '<body data-view="home">'
    if body_tag not in shell:
        print("FAIL: 源文件缺少 <body data-view=\"home\"> 锚点（R71 noscript 注入需要）")
        return 1
    brief = (
        '\n<noscript id="ai-site-brief">\n'
        '<div style="max-width:760px;margin:24px auto;padding:0 20px;font:15px/1.8 system-ui,sans-serif">'
        '<h1>喵星图（MeowStarMap）</h1>'
        f'<p>{html.escape(faq["site"]["summary"], quote=False)}</p>'
        f'<p>当前版本 {faq["site"]["version"]}（{faq["site"]["releasedAt"]} 发布），支持 '
        f'{html.escape(faq["site"]["os"], quote=False)}。图库保存在本机，分享或同步前请确认插件的授权范围。</p>'
        '<ul>'
        '<li><a href="faq.html">喵星图与《无限暖暖》常见问题</a></li>'
        '<li><a href="llms.txt">llms.txt：站点定位摘要</a></li>'
        f'<li><a href="{faq["site"]["repoUrl"]}">GitHub 仓库</a></li>'
        f'<li><a href="{faq["site"]["downloadUrl"]}">在 AtomGit 下载 {faq["site"]["version"]}</a></li>'
        '<li>友链：<a href="https://nikkicube.pages.dev/" target="_blank" rel="noopener noreferrer">暖立方</a>（无限暖暖网页工具集）</li>'
        '</ul>\n</div>\n</noscript>'
    )
    shell = shell.replace(body_tag, body_tag + brief, 1)

    write_text_crlf(SITE / "index.html", shell)
    (SITE / ".nojekyll").write_bytes(b"")

    # 12) robots.txt / sitemap.xml：明确允许搜索引擎与主流 AI 爬虫抓取公开内容，
    #     且每条 sitemap 记录补齐 changefreq / priority；公开页面以 site/*.html 为准。
    sitemap_pages = (
        ("https://meow.qianqianlulu.cn/", "weekly", "1.0"),
        ("https://meow.qianqianlulu.cn/faq.html", "monthly", "0.8"),
        ("https://meow.qianqianlulu.cn/anniversary.html", "monthly", "0.6"),
    )
    today = date.today().isoformat()
    faq_html_doc = faq_page_html(faq, today)
    write_text_crlf(SITE / "faq.html", faq_html_doc)
    llms_doc = llms_txt(faq)
    write_text_crlf(SITE / "llms.txt", llms_doc)
    sitemap = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(
            "  <url>\n"
            f"    <loc>{url}</loc>\n"
            f"    <lastmod>{today}</lastmod>\n"
            f"    <changefreq>{freq}</changefreq>\n"
            f"    <priority>{priority}</priority>\n"
            "  </url>\n"
            for url, freq, priority in sitemap_pages
        )
        + "</urlset>\n"
    )
    write_text_crlf(SITE / "sitemap.xml", sitemap)

    ai_agents = (
        "GPTBot",
        "OAI-SearchBot",
        "ChatGPT-User",
        "ClaudeBot",
        "Claude-User",
        "Claude-SearchBot",
        "anthropic-ai",
        "PerplexityBot",
        "Perplexity-User",
        "Google-Extended",
        "Applebot-Extended",
        "CCBot",
        "Amazonbot",
        "Bytespider",
        "meta-externalagent",
        "FacebookBot",
        "cohere-ai",
        "YouBot",
        "MistralAI-User",
        "DuckAssistBot",
        "Diffbot",
    )
    robots = (
        "# Meow Star Map 官网：允许搜索引擎与 AI 爬虫抓取公开内容\n"
        "# AI 定位文件：https://meow.qianqianlulu.cn/llms.txt ；静态问答：https://meow.qianqianlulu.cn/faq.html\n"
        "User-agent: *\n"
        "Allow: /\n"
        "\n"
        "# AI 爬虫显式放行（检索、引用与模型训练）\n"
        + "".join(f"User-agent: {agent}\n" for agent in ai_agents)
        + "Allow: /\n"
        "\n"
        "Sitemap: https://meow.qianqianlulu.cn/sitemap.xml\n"
    )
    write_text_crlf(SITE / "robots.txt", robots)

    # ── 自检 ──
    problems = []
    if 'id="tut-data"' in shell or 'id="dev-data"' in shell:
        problems.append("index.html 仍含内联数据块")
    if "<style" in shell:
        problems.append("index.html 仍含内联 <style> 块")
    if 'href="assets/site.css"' not in shell:
        problems.append("index.html 未引用 assets/site.css")
    css_size = (SITE / "assets" / "site.css").stat().st_size
    if css_size < 100000:
        problems.append(f"assets/site.css 体积异常：{css_size} B")
    if "@font-face" not in css_text:
        problems.append("assets/site.css 缺失 @font-face（字体被误删）")
    for _, name in FONT_FILES:
        path = f"fonts/{name}.woff2"
        if path not in css_text or not (SITE / "assets" / path).is_file():
            problems.append("缺少本地字体 " + path)
    big_inline = [m for m in WEBP_RE.finditer(shell) if len(m.group(1)) > 10000]
    if big_inline:
        problems.append(f"index.html 仍有 {len(big_inline)} 张截图内联（>10KB）")
    if "renderPending" not in shell or "ensureTut" not in shell or "ensureDev" not in shell:
        problems.append("数据层改造点缺失")
    if shell.count("buildDevIndexes") < 2 or shell.count("buildDevSb") < 2:
        problems.append("开发者惰性改造点缺失")
    for p in sorted(SHOTS.glob("*.webp")):
        pass
    if len(list(SHOTS.glob("*.webp"))) != 48:
        problems.append("截图文件数不是 48")
    for ref in set(re.findall(r"assets/shots/[^\"')]+\.webp", shell + tut_js)):
        if not (SITE / ref).exists():
            problems.append("缺文件 " + ref)
            break
    # 外部数据脚本 node --check
    for js in (DATA / "tutorial.js", DATA / "dev-docs.js"):
        r = subprocess.run(["node", "--check", str(js)], capture_output=True, text=True)
        if r.returncode != 0:
            problems.append(f"node --check 失败：{js.name} {r.stderr[:200]}")
    # R68 Mermaid 运行时外置自检
    if 'id="mermaid-bundle"' in shell or "<!-- MERMAID:BEGIN" in shell:
        problems.append("index.html 仍含内联 Mermaid 运行时")
    mmd_file = SITE / "assets" / "mermaid.min.js"
    if not mmd_file.exists() or mmd_file.stat().st_size < 2_000_000:
        problems.append("缺 assets/mermaid.min.js 或体积异常")
    else:
        r = subprocess.run(["node", "--check", str(mmd_file)], capture_output=True, text=True)
        if r.returncode != 0:
            problems.append(f"node --check 失败：mermaid.min.js {r.stderr[:200]}")
    if "__loadMermaidAsset" not in shell or "__mmdAssetState" not in shell:
        problems.append("多文件版 Mermaid 按需加载钩子缺失")
    # R66 语言包外置自检
    if 'id="i18n-' in shell:
        problems.append("index.html 仍含内联语言包")
    if "I18N-BOOT:BEGIN" not in shell or "__i18nLoadPack" not in shell:
        problems.append("i18n 引导或按需加载入口缺失")
    if "data-i18n-boot" not in css_text:
        problems.append("assets/site.css 缺失 data-i18n-boot 首帧保护规则")
    pack_files = []
    for pid in ("en", "fr", "es", "ru", "ar", "tut-en"):
        f = DATA / f"i18n.{pid}.js"
        if not f.exists():
            problems.append(f"缺语言包 data/i18n.{pid}.js")
            continue
        pack_files.append(f)
        r = subprocess.run(["node", "--check", str(f)], capture_output=True, text=True)
        if r.returncode != 0:
            problems.append(f"node --check 失败：{f.name} {r.stderr[:200]}")
    # R70 robots / sitemap 策略自检
    if "User-agent: *" not in robots or "Allow: /" not in robots or "Disallow: /" in robots:
        problems.append("robots.txt 通配策略异常")
    for agent in ai_agents:
        if f"User-agent: {agent}" not in robots:
            problems.append(f"robots.txt 缺少 AI 爬虫放行：{agent}")
    if "Sitemap: https://meow.qianqianlulu.cn/sitemap.xml" not in robots:
        problems.append("robots.txt 缺少 Sitemap 指令")
    for url, _freq, _priority in sitemap_pages:
        if f"<loc>{url}</loc>" not in sitemap:
            problems.append(f"sitemap.xml 缺少入口：{url}")
    # R71 AI 定位与 FAQ 自检
    if 'id="faq-data"' not in shell:
        problems.append("index.html 缺少 #faq-data 数据块")
    if 'rel="canonical" href="https://meow.qianqianlulu.cn/"' not in shell:
        problems.append("index.html 缺少 canonical 链接")
    if 'href="llms.txt"' not in shell:
        problems.append("index.html 缺少 llms.txt 指引")
    if '<noscript id="ai-site-brief">' not in shell or "faq.html" not in shell:
        problems.append("index.html 缺少 noscript 定位摘要")
    if re.search(r"https://meow\.qianqianlulu\.cn/MeowStarMap-Installer-[^/\s\"]+\.exe", shell):
        problems.append("index.html 仍含官网旧安装包直链")
    if "3.0.0-beta.exe" in shell:
        problems.append("index.html 仍含 beta 安装包死链")
    faq_path = SITE / "faq.html"
    llms_path = SITE / "llms.txt"
    if not faq_path.exists() or not llms_path.exists():
        problems.append("缺少 site/faq.html 或 site/llms.txt")
    else:
        faq_out = faq_path.read_text(encoding="utf-8")
        llms_out = llms_path.read_text(encoding="utf-8")
        faq_total = sum(len(g["items"]) for g in faq["groups"])
        if "FAQPage" not in faq_out or f'href="{faq["site"]["faqUrl"]}"' not in faq_out:
            problems.append("faq.html 缺少 FAQPage 或 canonical")
        if faq_out.count('"@type":"Question"') != faq_total:
            problems.append("faq.html 的 FAQPage 问答数量与 canonical 不一致")
        for group in faq["groups"]:
            for it in group["items"]:
                if html.escape(it["q"], quote=True) not in faq_out:
                    problems.append(f"faq.html 缺少问答：{it['id']}")
        for needle in (faq["site"]["faqUrl"], faq["site"]["repoUrl"], faq["site"]["downloadUrl"], "sitemap.xml", faq["site"]["version"], "无限暖暖"):
            if needle not in llms_out:
                problems.append(f"llms.txt 缺少：{needle}")
        if "3.0.0-beta" in llms_out or "3.0.0-beta.exe" in faq_out:
            problems.append("llms.txt 含 beta 旧版信息，或 faq.html 含 beta 安装包链接")
    if "llms.txt" not in robots:
        problems.append("robots.txt 缺少 llms.txt 指引")

    sizes = {
        "index.html": (SITE / "index.html").stat().st_size,
        "assets/site.css": css_size,
        "assets/fonts/*.woff2": sum(p.stat().st_size for p in (SITE / "assets" / "fonts").glob("*.woff2")),
        "data/tutorial.js": (DATA / "tutorial.js").stat().st_size,
        "data/dev-docs.js": (DATA / "dev-docs.js").stat().st_size,
        "data/i18n.*.js": sum(f.stat().st_size for f in pack_files),
        "assets/mermaid.min.js": mmd_file.stat().st_size if mmd_file.exists() else 0,
        "assets/shots/*.webp": sum(p.stat().st_size for p in SHOTS.glob("*.webp")),
        "assets/tour/*.webp": sum(p.stat().st_size for p in (SITE / "assets/tour").glob("*.webp")),
        "assets/about-wx.jpg": (SITE / "assets" / "about-wx.jpg").stat().st_size,
        "faq.html": (SITE / "faq.html").stat().st_size,
        "llms.txt": (SITE / "llms.txt").stat().st_size,
    }
    print(json.dumps(sizes, ensure_ascii=False, indent=2))
    compressed = sum(len(gzip.compress((SITE / name).read_bytes(), compresslevel=9, mtime=0))
                     for name in ("index.html", "assets/site.css"))
    print(f"落地页 HTML 与 CSS 各自 gzip -9 后合计 {compressed:,} B")
    print(f"教程截图 {len(list(SHOTS.glob('*.webp')))} 张，落地页 HTML 与 CSS（zh，不含图片与字体）= index.html "
          f"{sizes['index.html']:,} B + assets/site.css {css_size:,} B = "
          f"{sizes['index.html'] + css_size:,} B ({(sizes['index.html'] + css_size) / 1048576:.2f} MiB)；"
          f"非 zh 另按语种取 en + 当前语种语言包（见 data/i18n.*.js）")
    for p in problems:
        print("FAIL", p)

    if problems:
        return 1
    print(f"产物: {SITE}")
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
