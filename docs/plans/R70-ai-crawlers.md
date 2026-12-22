# R70 放开 AI 爬虫抓取（robots.txt / sitemap.xml）实施计划

- 日期：2026-12-21
- 范围：`D:/项目/静态/MeowStarMap官网/MeowStarMap-Official-Website`
- 目标：明确允许搜索引擎与主流 AI 爬虫抓取官网公开内容，并同步完善 `sitemap.xml` 与生成脚本，保证 `build_site.py` 重建后策略不回退。

## 1. 现状

| 产物 | 现状 | 问题 |
|---|---|---|
| `site/robots.txt` | 仅 `User-agent: *` + `Allow: /` + `Sitemap:` | 虽已全局放行，但未显式声明 AI 爬虫放行策略；上游若调整通配规则或平台侧按 UA 识别时缺少明确信号 |
| `site/sitemap.xml` | 仅列出 `/`、`/anniversary.html` 与 `<lastmod>` | 缺少 `changefreq` / `priority`；无自动校验，重建后可能遗漏页面 |
| `perf/tools/build_site.py` | 第 12 步硬编码生成 robots / sitemap | 修改产物必须同步改生成器，否则下次重建会被覆盖 |

## 2. 依赖声明

- 运行时：无新增依赖，站点仍为纯静态产物。
- 构建：Python 3.10+（现有 `perf/tools/build_site.py`，仅标准库）。
- 测试：Node.js ≥ 22（零 npm 依赖，使用 `node:test` / `node:assert` 标准库），不依赖浏览器。

## 3. 启动与验证说明

```bash
# 1) 红灯：新增策略测试，在修改前应失败
node --test tests/robots_sitemap_check.mjs

# 2) 修改生成器并重建 site/
python perf/tools/build_site.py

# 3) 绿灯验证
node --test tests/robots_sitemap_check.mjs
python perf/tools/build_content.py --check
python perf/tools/build_i18n.py --check
python -m py_compile perf/tools/build_site.py
```

## 4. 错误处理规范

- `build_site.py` 继续用 `write_text_crlf` 写盘；生成 robots / sitemap 后增加自检：缺失 `Allow: /`、缺失 AI 爬虫显式条目、缺失 `Sitemap:` 或 sitemap 不含入口 URL 时计入 `problems` 并返回非零退出码。
- 测试失败时以非零退出码输出具体缺失项，不静默跳过。
- 不修改现有站点页面逻辑；若 robots / sitemap 生成异常，不得写出半成品，沿用脚本写盘前校验机制。

## 5. 参数校验规则

- robots.txt：
  - 全局组必须包含 `User-agent: *` 与 `Allow: /`，不得出现 `Disallow: /`。
  - 显式 AI 爬虫组必须包含：`GPTBot`、`OAI-SearchBot`、`ChatGPT-User`、`ClaudeBot`、`Claude-User`、`Claude-SearchBot`、`PerplexityBot`、`Perplexity-User`、`Google-Extended`、`Applebot-Extended`、`CCBot`、`Amazonbot`、`Bytespider`、`meta-externalagent`、`cohere-ai`、`YouBot`；每个 UA 匹配的组内必须有 `Allow: /` 且无 `Disallow: /`。
  - `Sitemap:` 必须为绝对 HTTPS URL，指向 `https://meow.qianqianlulu.cn/sitemap.xml`。
- sitemap.xml：
  - 合法 XML 声明与 `urlset` 命名空间；`<loc>` 仅为站点公开静态入口，不含 `#` 片段。
  - 覆盖 `site/*.html` 中的公开入口（`/`、`/anniversary.html`）；每条含 ISO `YYYY-MM-DD` 格式 `lastmod`、合法 `changefreq` 与 `0.0–1.0` 的 `priority`。
- 测试内解析函数需能识别并拒绝：`Disallow: /` 阻断、缺失 Sitemap、非法 URL、非法 lastmod / priority、缺少页面。

## 6. 测试用例（覆盖三类场景）

新增 `tests/robots_sitemap_check.mjs`（`node --test` 零依赖）：

- **A. 正常路径**：真实 `site/robots.txt` 允许 `*` 与全部显式 AI 爬虫；真实 `site/sitemap.xml` 格式、字段、URL 与页面覆盖全部通过；生成器 `perf/tools/build_site.py` 含相同 AI UA 列表与 sitemap 入口。
- **B. 重建一致性**：解析 `build_site.py` 中 robots/sitemap 生成片段，断言其包含全部 AI UA、`Allow: /`、两个入口 URL 与 `changefreq`/`priority`；重复解析结果稳定。
- **C. 边界与失败**：构造缺少 AI UA、含 `Disallow: /`、缺少 Sitemap、非法 lastmod、非法 priority、含 `#` 的 URL、缺少页面的合成输入，断言校验函数逐项报错。

## 7. 子任务拆分

### T1 红灯：新增策略回归测试
- 修改/新增文件：`D:/项目/静态/MeowStarMap官网/MeowStarMap-Official-Website/tests/robots_sitemap_check.mjs`（新增）
- 输入：当前 `site/robots.txt`、`site/sitemap.xml`、`perf/tools/build_site.py`
- 输出：覆盖 A/B/C 三类场景的零依赖测试
- 验收：在修改前运行必须存在 FAIL（缺显式 AI UA 组、缺 sitemap 元数据等）

### T2 更新生成器
- 修改文件：`D:/项目/静态/MeowStarMap官网/MeowStarMap-Official-Website/perf/tools/build_site.py`
- 输入：当前第 12 步 robots / sitemap 生成逻辑
- 输出：robots.txt 显式放行全部 AI 爬虫并保留 `User-agent: * / Allow: /`；sitemap 增加 `changefreq` / `priority` 并按公开页面生成；增加自检项
- 验收：`python -m py_compile perf/tools/build_site.py` 通过；重建后测试全 PASS

### T3 重建产物与文档
- 修改/生成文件：`site/robots.txt`、`site/sitemap.xml`、`README.md`、`CHANGELOG.md`、`CONTRIBUTING.md`、本计划文件
- 输入：更新后的生成器
- 输出：重建后的 `site/` 产物与同步文档
- 验收：测试全 PASS；`git diff` 仅含预期文档与产物改动

### T4 全量回归
- 运行：`node --test tests/robots_sitemap_check.mjs`、`python perf/tools/build_content.py --check`、`python perf/tools/build_i18n.py --check`、`node tests/persistent_nav_check.mjs --target site`、`node tests/mermaid_render_check.mjs --target site`
- 验收：全部 PASS，无失败/跳过

## 8. 回滚策略

- 还原 `perf/tools/build_site.py` 第 12 步 robots/sitemap 生成逻辑，删除 `tests/robots_sitemap_check.mjs`，重跑 `python perf/tools/build_site.py` 恢复旧产物；无数据迁移与接口变更。

## 9. 执行记录（2026-12-21）

| 校验项 | 命令 | 结果 |
|---|---|---|
| 策略测试红灯 | `node --test tests/robots_sitemap_check.mjs` | 9 项中 4 项 FAIL（A1/A2 缺 AI 显式放行与 sitemap 字段，B1/B2 生成器模板缺对应策略），确认红灯 |
| 策略测试绿灯 | `node --test tests/robots_sitemap_check.mjs` | 9 项 PASS / 0 FAIL |
| 静态检查 | `python -m py_compile perf/tools/build_site.py` | 通过 |
| 数据校验 | `python perf/tools/build_content.py --check` / `python perf/tools/build_i18n.py --check` | 均 OK（372 键，MKT 281 / BI 91，复数键 12/12） |
| 常驻任务栏回归 | `node tests/persistent_nav_check.mjs --target site` | 54 项 PASS 54 / FAIL 0（期间将移动端抽屉固定等待改为轮询至动画稳定，断言不变） |
| Mermaid 回归 | `node tests/mermaid_render_check.mjs --target site` | 31 项 PASS 31 / FAIL 0 |
| 毛玻璃弹窗回归 | `node tests/look_menu_glass_check.mjs --target site` | 25 项 PASS / 0 FAIL |
| 六语 i18n 回归 | `CHROME=... node perf/tools/test_i18n.mjs` | 332 项 PASS / 0 FAIL |

- 重建产物：`site/robots.txt`（显式放行 21 个 AI 爬虫 UA，保留 `User-agent: * / Allow: /`）与 `site/sitemap.xml`（首页 + 两周年页，含 `lastmod` / `changefreq` / `priority`）；`site/index.html`、`site/assets/*` 内容与重建前一致。
- 测试数据：`node --test tests/robots_sitemap_check.mjs` 9 / 9；其余浏览器回归均通过（`test_i18n` 本机需用 `CHROME` 指向本地 Chromium/Chrome 可执行文件）。
