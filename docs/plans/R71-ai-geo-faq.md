# R71 引导 AI 准确定位与《无限暖暖》× 喵星图长尾 FAQ 实施计划

- 日期：2026-12-21
- 范围：`D:/项目/静态/MeowStarMap官网/MeowStarMap-Official-Website`
- 目标：
  1. 为 AI 搜索 / 聊天助手补充稳定、结构化、可引用的定位信号：`llms.txt`、静态 FAQ 页 `site/faq.html`（正文静态 HTML + `FAQPage` 结构化数据）、首页 `canonical` / Open Graph / `noscript` 定位摘要、修正并扩充 JSON-LD、sitemap / robots 同步。
  2. 以 canonical 数据文件维护一批《无限暖暖》与喵星图相关的长尾问答（直问直答），每条事实可追溯到软件仓库真实功能、游戏真实机制或社区真实用户问题，并在页面中展示依据链接。

## 1. 现状与问题

| 位置 | 现状 | 问题 |
|---|---|---|
| `Meow Star Map 官网.html` `<head>` | 仅一条 `SoftwareApplication` JSON-LD；`downloadUrl` 指向 Releases 页；无 `softwareVersion` / `datePublished` / `featureList`；无 `og:*` 与 `canonical` | AI 难以确认版本、下载地址与站点实体关系；搜索摘要缺少社交卡片字段 |
| 首页本地下载直链 | 两处指向 `MeowStarMap-Installer-3.0.0-beta.exe` | 该地址线上 404；正式文件为 `MeowStarMap-Installer-3.0.0.exe`（已实测 200） |
| `site/index.html` | 单页应用空壳，`#app` 由 JS 渲染 | 不执行 JS 的抓取器几乎读不到正文；缺少静态定位摘要与 `llms.txt` 指引 |
| FAQ | 仅 `#/download/start` 内 3 条短问答（数据存在哪里 / 支持 macOS 或手机 / 设备同步怎么用） | 缺少面向长尾搜索与 AI 引用的问答；没有静态 HTML 与 `FAQPage` 结构化数据 |
| 数据管线 | `content/` 仅有 `tutorial.json`、`dev-docs.json` | FAQ 无 canonical 数据源、无校验、重建会丢 |
| `build_site.py` | 生成 index、资源、robots、sitemap（首页 + 两周年页） | 不生成 `faq.html` / `llms.txt`，sitemap 未覆盖 FAQ 页 |

## 2. 依赖声明

- 运行时：无新增依赖，产物仍为纯静态文件。
- 构建：Python 3.10+（现有 `perf/tools/build_content.py`、`perf/tools/build_i18n.py`、`perf/tools/build_site.py`，仅标准库；`build_content.py` 需支持第三个 JSON 块 `faq-data`）。
- 测试：Node.js ≥ 22，零 npm 依赖（`node:test` / `node:assert` 标准库），新增测试不依赖浏览器。
- 内容依据（编写 FAQ 时逐条核对，不新增外部抓取依赖）：
  - 软件仓库 `https://github.com/QianQianLuLu1/MeowStarMap`（README、`meow-star-map/README.md`、插件 README、`path-classifier.ts`、`roots.ts`、Releases）。
  - 插件市场 `https://plugin.qianqianlulu.cn/`。
  - 官网现有 i18n 文案与隐私 / 功能 / 共鸣录专题口径。
  - 《无限暖暖》官方概率公示、2.11 更新公告（Steam / 国际服官网）与社区公开攻略（3DM、游侠、九游、NGA、巴哈姆特、17173、gamege、dvg）。

## 3. 启动与验证说明

```bash
cd "D:/项目/静态/MeowStarMap官网/MeowStarMap-Official-Website"

# 1) 红灯：先写测试，改动前运行应失败
node --test tests/ai_faq_check.mjs

# 2) 编写 content/faq.json → 注入单文件 faq-data → 抽取/补全 3 个 i18n 键 → 重建多文件版
python perf/tools/build_content.py --check
python perf/tools/build_content.py --write
python perf/tools/build_i18n.py --extract
# 手工补全 locales/ui.{en,fr,es,ru,ar}.json 的 3 个新键后：
python perf/tools/build_i18n.py --write
python perf/tools/build_site.py

# 3) 绿灯与全量回归
node --test tests/ai_faq_check.mjs
node --test tests/robots_sitemap_check.mjs
python perf/tools/build_content.py --check
python perf/tools/build_i18n.py --check
python -m py_compile perf/tools/build_site.py perf/tools/build_content.py
node tests/persistent_nav_check.mjs --target site
node tests/mermaid_render_check.mjs --target site
node tests/look_menu_glass_check.mjs --target site
CHROME="C:/Users/Qian Lu/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe" node perf/tools/test_i18n.mjs
```

## 4. 设计

### 4.1 canonical FAQ 数据 `content/faq.json`

```jsonc
{
  "version": "1.0",
  "lang": "zh-CN",
  "updatedAt": "2026-12-21",
  "page": { "kicker": "常见问题", "title": "喵星图 × 无限暖暖 长尾问答", "lead": "...", "note": "..." },
  "site": {
    "name": "喵星图（MeowStarMap）",
    "tagline": "...", "summary": "...",
    "url": "https://meow.qianqianlulu.cn/",
    "faqUrl": "https://meow.qianqianlulu.cn/faq.html",
    "repoUrl": "https://github.com/QianQianLuLu1/MeowStarMap",
    "releasesUrl": "...", "downloadUrl": ".../MeowStarMap-Installer-3.0.0.exe",
    "marketUrl": "https://plugin.qianqianlulu.cn/",
    "version": "3.0.0", "releasedAt": "2026-12-19",
    "os": "Windows 10 (1803+) / Windows 11 · x64",
    "facts": [ ... ]            // llms.txt 与 faq.html 的关键事实
  },
  "groups": [
    { "id": "basics", "name": "产品定位与下载", "desc": "...", "items": [
      { "id": "what-is-meowstarmap", "q": "喵星图（MeowStarMap）是什么？", "a": "...",
        "keywords": ["喵星图", "MeowStarMap"],
        "sources": [{ "label": "软件仓库 README", "url": "https://github.com/..." }] }
    ] }
  ]
}
```

分组 8 个：产品定位与下载 / 游戏照片位置与导入 / 图库浏览与整理 / 内置解码器与拍照参数 / 插件生态 / 共鸣录与抽卡 / 数据隐私与迁移 / 常见故障与设置；总计 36–44 条。

### 4.2 单文件源改动

- `<head>`：`meta robots`、`og:*`（无 `<link>`，遵守 `build_i18n.py --check` 的「零非 data: `<link>`」不变量）；JSON-LD 改为 `@graph`：`WebSite` + `Organization` + `SoftwareApplication`（`softwareVersion` 3.0.0、`datePublished` 2026-12-19、`downloadUrl` 指向本地直链、`codeRepository`、`license`、`releaseNotes`、`featureList`、`inLanguage`）。
- 下载直链：两处 `MeowStarMap-Installer-3.0.0-beta.exe` 改为 `MeowStarMap-Installer-3.0.0.exe`。
- 新增 `#faq-data` JSON 块（由 `build_content.py --write` 注入），`pgFaqView()` 读取渲染 `#/faq`；`render()` 将 `/faq` 纳入 landing 子页并设置标题；页脚「支持」列新增「常见问题」；`/download/start` 的常见问题区增加「查看全部常见问题 →」。
- 新增 CSS：`.pg-faq-*`（分组、条目、关键词、依据链接），写入现有主 `<style>` 末尾（不新增第二个 `<style>`，避免 `build_site.py` 自检失败）。
- i18n 新增 3 个 MKT 键：`title.faq`、`foot.faq`、`pg.st.faqMore`，六语补全。

### 4.3 多文件产物（`build_site.py`）

- `site/faq.html`：从 `content/faq.json` 生成的自包含静态页（内联轻量 CSS，无外部请求），正文为全部问答 + 关键词 + 依据链接；含 `canonical`、`og:*`、`FAQPage` JSON-LD、`BreadcrumbList`、`WebSite`/`SoftwareApplication` 引用；支持 `prefers-color-scheme` 深色；返回首页 / 下载 / llms.txt 链接。
- `site/llms.txt`：llmstxt.org 格式——H1 站点名、引用块定位摘要、关键事实、主要页面（首页 / FAQ / sitemap）、功能与边界（本地数据、共鸣录未随 3.0 发布、仅 Windows、规划中功能）、插件生态、依据链接。
- `site/index.html`（shell 注入）：`<link rel="canonical" href="https://meow.qianqianlulu.cn/">`、`<link rel="alternate" type="text/plain" title="llms.txt" href="llms.txt">`、`og:url` 等；`<body>` 开头插入 `<noscript>` 定位摘要（含指向 `faq.html`、`llms.txt`、仓库的链接）。
- `site/sitemap.xml`：新增 `https://meow.qianqianlulu.cn/faq.html`（`monthly` / `0.8`）。
- `site/robots.txt`：注释中注明 `llms.txt` 与 `faq.html` 位置，策略主体不变。
- 自检新增：`faq.html` 存在且含 `FAQPage` 与全部问答；`llms.txt` 存在且含关键链接；sitemap 含 FAQ 页；`index.html` 含 canonical 与 noscript 链接。

## 5. 错误处理规范

- `build_content.py`：
  - 数据块缺失/多出/JSON 非法 → `ValueError` → 打印 `FAIL ...` 并返回 1，不写盘。
  - `--write` 注入前后对 `tut-data` / `dev-data` / `faq-data` 之外文本做哈希比对（`data_envelope_hash`），不一致则拒绝写盘；注入后做 round-trip 校验。
  - FAQ 违反任一校验规则 → 返回 1 并指出具体分组/条目 id。
- `build_i18n.py`：3 个新键缺失译文、含非法字符或插值不一致 → `--check` FAIL，不进入后续构建。
- `build_site.py`：
  - 读取 `content/faq.json` 失败或校验失败 → 直接 `FAIL` 返回 1，不写出半成品。
  - 生成后的 `faq.html` / `llms.txt` / `sitemap.xml` 自检失败 → 计入 `problems` 并返回 1。
  - HTML 转义统一走 `html.escape`，JSON-LD 中 `</` 转义为 `<\/`，禁止把原始用户文本拼入 `<script>`。
- 测试失败以非零退出码输出具体断言，不静默跳过。

## 6. 参数校验规则

`content/faq.json`：
- `version` 为非空字符串；`lang == "zh-CN"`；`updatedAt` 匹配 `YYYY-MM-DD`。
- `page`：`kicker` / `title` / `lead` / `note` 非空字符串，长度 ≤ 200/200/400/400。
- `site`：`name/tagline/summary/url/faqUrl/repoUrl/releasesUrl/downloadUrl/marketUrl/version/releasedAt/os` 非空；URL 必须 `https://` 且属于允许域名；`facts` 为 6–14 条非空字符串。
- `groups`：≥ 6 组；`id` 匹配 `^[a-z][a-z0-9-]*$` 且唯一；`name`/`desc` 非空；每组 `items` ≥ 3。
- 条目：`id` 匹配 `^[a-z][a-z0-9-]*$` 且全局唯一；`q` 以 `？` 或 `?` 结尾，长度 8–80；`a` 长度 40–600；`keywords` 1–8 个非空唯一字符串，每个长度 2–24；`sources` ≥ 1 条，每条 `label` 非空、`url` 为 `https://` 且 host 在白名单内（`github.com` 且路径以 `/QianQianLuLu1/MeowStarMap` 开头、`plugin.qianqianlulu.cn`、`meow.qianqianlulu.cn`、`infinitynikki.nuanpaper.com`、`infinitynikki.infoldgames.com`、`steamcommunity.com`、`forum.gamer.com.tw`、`nga.178.com`、`shouyou.3dmgame.com`、`app.ali213.net`、`a.9game.cn`、`www.gamege.com`、`news.17173.com`、`m.dvg.cn`）。
- 条目数：总条目 36–44；所有 `q` 不得重复。
- 文本安全：`q`/`a`/`keywords`/`sources.label`/`page.*`/`site.facts` 不得包含 `<` `>`（除 `→` 等全角符号外禁止 ASCII 尖括号）、`</script`、`url(http`、`T('`、控制字符；不得出现无依据绝对化词：`免费`、`最强`、`永久免费`、`破解`、`万能`。
- 交叉一致：`faq.html` 中 `FAQPage.mainEntity` 的问题/答案数量与 `content/faq.json` 完全一致，且每条问题文本出现在正文；`site/index.html` 的 `softwareVersion` / `downloadUrl` 与 `site` 字段一致；`llms.txt` 必须链接 `site.url`、`site.faqUrl`、`site.repoUrl`、`site.releasesUrl`、`site.marketUrl`、`/sitemap.xml`。

## 7. 测试用例（覆盖三类场景）

新增 `tests/ai_faq_check.mjs`（`node --test`，零依赖）：

- **A. 正常路径**
  - A1：`content/faq.json` 通过结构校验（分组数、条目数、唯一 id、长度、依据白名单、禁用词、无 HTML/脚本残留）。
  - A2：`site/faq.html` 含 canonical、`og:url`、`FAQPage` JSON-LD，问题/答案数量和文本与 canonical 一致，页面为静态正文（无脚本即可读）。
  - A3：`site/llms.txt` 含定位摘要、关键事实与全部必备链接，长度受控。
  - A4：`site/index.html` 含 canonical、`og:*`、JSON-LD 版本/下载地址、`noscript` 定位摘要，且不存在 `3.0.0-beta.exe` 死链。
  - A5：单文件源含 `faq-data` 且与 canonical 相等，含 `/faq` 路由与 `pgFaqView`，无 `3.0.0-beta.exe`，无非 `data:` `<link>`。
  - A6：`site/sitemap.xml` 覆盖 `/faq.html`，`robots.txt` 提及 `llms.txt`。
- **B. 重建一致性**
  - B1：`build_site.py` 包含 FAQ / llms 生成步骤、canonical / noscript 注入锚点、sitemap 的 `faq.html` 入口与对应自检。
  - B2：`build_content.py` 包含 `faq-data` 块正则、`FAQ_FILE`、`validate_faq` 与注入 payload。
  - B3：`site/faq.html`、`site/llms.txt` 中所有站内相对链接指向的文件均存在。
- **C. 边界与失败**
  - C1：合成 FAQ 分别缺 `sources`、重复 `id`、非法 URL、含 `<script>`、含禁用词、条目不足、问题不以问号结尾 → 校验函数逐项报错。
  - C2：合成 `FAQPage` 缺答案 / 数量与 canonical 不一致 → 被拒绝。
  - C3：合成 `llms.txt` 缺必备链接 / 缺关键事实 → 被拒绝。
  - C4：合成静止页缺某条问题文本 → 过期检测报错。

## 8. 子任务拆分

### T1 红灯：新增 AI 定位与 FAQ 回归测试
- 文件：`tests/ai_faq_check.mjs`（新增）
- 输入：当前仓库（尚无 `content/faq.json`、`site/faq.html`、`site/llms.txt`，无 `faq-data`）
- 输出：覆盖 A/B/C 三类场景的零依赖测试
- 验收：改动前运行 `node --test tests/ai_faq_check.mjs` 必现 FAIL（缺文件/缺块/缺字段）

### T2 canonical FAQ 数据
- 文件：`content/faq.json`（新增）
- 输入：软件仓库真实功能、游戏真实机制、社区真实问题、官网现有口径
- 输出：8 组、40 条左右长尾问答，每条含 `keywords` 与 ≥1 条可访问依据链接
- 验收：`python perf/tools/build_content.py --check` 在注入后通过；条数与校验规则满足第 6 节

### T3 内容管线扩展
- 文件：`perf/tools/build_content.py`
- 输入：`content/faq.json` 与单文件源
- 输出：支持 `faq-data` 块抽取/校验/注入；`--check` 校验 canonical 与内嵌块一致；`--write` 注入且不改动其它文本
- 验收：`python -m py_compile perf/tools/build_content.py` 通过；`--check` OK

### T4 单文件源改造
- 文件：`Meow Star Map 官网.html`、`locales/ui.zh.json`、`locales/ui.{en,fr,es,ru,ar}.json`（及 `--extract` / `--write` 重新注入的 `#i18n-*` 块）
- 输入：T2 数据、现有渲染框架
- 输出：`@graph` JSON-LD、`meta robots`/`og:*`、修正下载直链、`#faq-data` 块、`pgFaqView()` + `#/faq` 路由、页脚与 `/download/start` 入口、`.pg-faq-*` 样式、3 个 i18n 键六语译文
- 验收：`python perf/tools/build_i18n.py --check` OK；单文件无非法 `<link>` / `<script src`

### T5 多文件构建器扩展
- 文件：`perf/tools/build_site.py`
- 输入：单文件源、`content/faq.json`
- 输出：生成 `site/faq.html`、`site/llms.txt`；注入 canonical / `llms.txt` alternate / `noscript`；sitemap 增加 FAQ 页；robots 注释说明；新增自检项
- 验收：`python -m py_compile perf/tools/build_site.py` 通过；重建无 FAIL；测试 A/B 全 PASS

### T6 文档同步
- 文件：`README.md`、`site/README.md`、`CHANGELOG.md`、`docs/plans/R71-ai-geo-faq.md`
- 输出：说明 FAQ 数据源、`llms.txt` / `faq.html` 产物、工具链与测试清单、R71 变更条目与验证记录
- 验收：文档描述与实际产物一致；`git status` 仅含预期改动

### T7 全量回归
- 运行：`node --test tests/ai_faq_check.mjs`、`node --test tests/robots_sitemap_check.mjs`、`python perf/tools/build_content.py --check`、`python perf/tools/build_i18n.py --check`、`node tests/persistent_nav_check.mjs --target site`、`node tests/mermaid_render_check.mjs --target site`、`node tests/look_menu_glass_check.mjs --target site`、`CHROME=... node perf/tools/test_i18n.mjs`
- 验收：全部 PASS，无失败/跳过；浏览器回归同时覆盖新增 `#/faq` 路由可直达且无报错

## 9. 回滚策略

- 还原 `build_site.py` / `build_content.py` / `Meow Star Map 官网.html` / `locales/*.json`，删除 `content/faq.json`、`site/faq.html`、`site/llms.txt` 与 `tests/ai_faq_check.mjs`，重跑 `build_content.py --write`、`build_i18n.py --write`、`build_site.py` 恢复旧产物；无数据迁移与接口变更。

## 10. 执行记录（2026-12-21）

| 校验项 | 命令 | 结果 |
|---|---|---|
| 红灯 | `node --test tests/ai_faq_check.mjs` | 13 项 FAIL（缺 `content/faq.json`、`site/faq.html`、`site/llms.txt`、`#faq-data` 等），确认红灯 |
| 绿灯 | `node --test tests/ai_faq_check.mjs` | 13 项 PASS / 0 FAIL |
| 数据校验 | `python perf/tools/build_content.py --check` | OK（8 组 / 41 条，canonical 与 `#faq-data` 一致） |
| 词典校验 | `python perf/tools/build_i18n.py --check` | OK（375 键：MKT 284 / BI 91；en 387 键；六语完整度 100%） |
| 静态检查 | `python -m py_compile perf/tools/build_site.py perf/tools/build_content.py` | 通过 |
| 策略测试 | `node --test tests/robots_sitemap_check.mjs` | 9 项 PASS / 0 FAIL（sitemap 自动覆盖 `/faq.html`） |
| 常驻任务栏回归 | `node tests/persistent_nav_check.mjs --target site` / `--target single` | 均 62 项 PASS / 0 FAIL（新增 `#/faq` 路由、目录锚点、390px 断言） |
| 毛玻璃回归 | `node tests/look_menu_glass_check.mjs --target site` / `--target single` | 均 25 项 PASS / 0 FAIL（残影移除改 3s 轮询、`waitRoute` 空安全，断言不变） |
| Mermaid 回归 | `node tests/mermaid_render_check.mjs --target site` | 31 项 PASS / 0 FAIL |
| 六语 i18n 回归 | `CHROME=... node perf/tools/test_i18n.mjs` | 332 项 PASS / 0 FAIL |

### 实施偏差与修复

- `build_i18n.py --check` 的「零非 data: `<link>`」不变量要求在单文件源中不能新增 canonical `<link>`：改为在 `build_site.py` 中向 `site/index.html` 注入 canonical 与 `llms.txt` alternate，单文件源只保留 `meta` / JSON-LD。
- 首次构建自检失败：`faq.html` 的答案中说明旧版 `3.0.0-beta` 直链失效被误判为旧版信息 → 自检精确为「`llms.txt` 不含 beta 字样、`faq.html` 不含 `3.0.0-beta.exe`」。
- 浏览器回归发现 `#/faq` 分组锚点 `faq-data` 与内嵌脚本 `id="faq-data"` 冲突，hash 切换后 `faqData()` 取到分组节点导致回退 → 锚点统一为 `faq-g-*`（分组）/ `faq-q-*`（条目），并在测试中断言脚本节点仍存在。
- 红灯前先核对线上资源：`MeowStarMap-Installer-3.0.0-beta.exe` 返回 404、`MeowStarMap-Installer-3.0.0.exe` 返回 200，故一并修正两处直链与 JSON-LD `downloadUrl`。
- 基线：单文件 26,110,422 B（24.90 MiB）；多文件首屏 `index.html` 501,570 B + `assets/site.css` 919,121 B = 1,420,691 B（1.35 MiB）；`site/faq.html` 72,868 B；`site/llms.txt` 11,198 B。
