# 六语资源清单与 R66 变更说明

本文件是 R66（2026-12-15）多语言体系优化的**资源清单 + 变更说明**，面向后续维护者。
编辑规范仍以 [README.md](README.md) 为准；本文件只描述「有什么、多大、怎么加载、R66 改了什么」。

## 1. 覆盖范围（不变）

| 侧 | 覆盖 | 语种 | 资源 |
|---|---|---|---|
| 营销侧 | 落地页、5 个二级页、页脚、关于、`#lp-nav`、下载面板、配色/外观/主题、卡片详情 | zh en fr es ru ar | `locales/ui.{en,fr,es,ru,ar}.json` + 源码内联中文默认值 |
| 工作区侧 | 身份门、教程族（入口下架、数据保留）、开发者工作台页框 | zh + en | 同上（en 包内含 BI 键） |
| 开发者文档库正文 | 22 篇技术文档（6 板块） | **永久不译** | `content/dev-docs.json` |

- 阿拉伯语 `dir="rtl"`；工作区视图内部固定 `dir="ltr"`（英文正文），入口判定在引擎 `fixDir()`。
- 开发者工作台正文、`content/dev-docs.json`、`#dev-data` 本轮**未动**，也不允许扩成六语。

## 2. 资源清单（R66 后）

| 文件 | 用途 | 键数 | 字节 | 可否手改 |
|---|---|---|---|---|
| `locales/ui.zh.json` | 源码键表快照（`--extract` 生成） | 361 | 19,083 | 否（跑 `--extract`） |
| `locales/ui.en.json` | 英文（含 BI 键 + 复数键） | 373（361 + 12 复数） | 21,059 | 是 |
| `locales/ui.fr.json` | 法语（仅 MKT） | 281 | 18,368 | 是 |
| `locales/ui.es.json` | 西语（仅 MKT） | 281 | 17,916 | 是 |
| `locales/ui.ru.json` | 俄语（仅 MKT） | 281 | 25,362 | 是 |
| `locales/ui.ar.json` | 阿语（仅 MKT，RTL） | 281 | 21,078 | 是 |
| `locales/tutorial.en.json` | 教程英文包（图片占位 48） | 9 mods + 36 pages | 49,313 | 是 |

> 上表「字节」是**源文件**体积；多文件版外置产物 `site/data/i18n.<id>.js` 会多一行
> `window.__I18NPACKS[...]` 包装（en 19,731 / fr 17,407 / es 16,955 / ru 24,401 / ar 20,117 / tut-en 48,121 B）。

键分层：**MKT 281**（六语必填）+ **BI 80**（只做中英）+ **复数键 12**（en 专属派生键）。

> 复数键计 12 条：`dev.docsCount` `dev.catsTip` `dev.countPages` `dev.countGroups`
> `dev.countDocs` `tut.allTip` 各补 `.one` / `.other`。其中 `dev.*` 的 10 条落在同一 361 键表内的
> 基名上，`tut.allTip` 的 2 条同样计入，故 en 包共 373 键（`--check` 单独放行这两个后缀）。

```
locales/ui.<lang>.json ──build_i18n.py --write──▶ #i18n-<lang>（单文件，内联 JSON）
                                              └──build_site.py──▶ site/data/i18n.<lang>.js
```

| 数据块 | 单文件（23,260,283 B） | 多文件版 |
|---|---|---|
| `#i18n-en` | 内联 18,852 B | `site/data/i18n.en.js` 19,731 B |
| `#i18n-fr` | 内联 17,315 B | `site/data/i18n.fr.js` 17,407 B |
| `#i18n-es` | 内联 16,859 B | `site/data/i18n.es.js` 16,955 B |
| `#i18n-ru` | 内联 24,310 B | `site/data/i18n.ru.js` 24,401 B |
| `#i18n-ar` | 内联 20,022 B | `site/data/i18n.ar.js` 20,117 B |
| `#i18n-tut-en` | 内联 48,006 B | `site/data/i18n.tut-en.js` 48,121 B |

## 3. 加载机制（R66）

判定链与 R52 完全一致：`__i18nPin` > `?lang=` > `localStorage.nikki_lang` > `navigator.languages` > `zh`。

| 形态 | 首帧 | 切换语言 | 其余语种 |
|---|---|---|---|
| 单文件版（离线） | 词典内联，引擎同步 `applyStatic()`；非中文时 `<head>` 先挂 `html[data-i18n-boot]` 隐藏 body，引擎跑完摘除（防首帧出中文） | 同步（`commitLang`） | 已内联，无需请求 |
| 多文件版（线上） | `<head>` 引导脚本按判定链 parser-blocking 取 **en + 当前语种**（zh 不取包），到位后摘除 `data-i18n-boot` | 包已在则同步原子切换；未在则先 `__i18nLoadPack()` 再切，等待期界面保持原语言 | 语言菜单打开时 `prefetch()` 预取；失败降级英文，不露键名 |

- `t()` / `TN()` / `window.__i18n` 的调用方式与返回值**未变**，仍是同步取值；懒加载只作用于「包到达前」的取包动作。
- 首屏按语种实际下载：zh = 0 个包；en = 1 个包；fr/es/ru/ar = en + 本语种 2 个包（原先每张页面都带 6 个包）。
- 教程英文包 `i18n.tut-en.js` 只在进入教程路由时取（教程入口已下架，落地页零请求）。

## 4. R66 变更清单

### 4.1 审计与清理
- 删除失效键 `nav.dlBtn`（源码无消费者，六个包同步移除）。
- 删除 `<title>` 上的 `data-i18n="doc.title|…"`：标题已由 `render()` 按视图用 `title.*` 接管，静态键会在切换语言时把标题刷成 BI 英文兜底；`doc.title` 一并从键表移除（361 键）。
- `build_i18n.py --check` 新增：同名重复键 FAIL、插值集合 parity FAIL（多声明/漏声明都算）、非中文包汉字残留 WARN、TN 复数后缀放行、各语种完整度输出。
- 数据行长度基线对齐当前 canonical content（`dev` 23,841 → 52,958），不再常驻 WARN。

### 4.2 加载优化
- 多文件版把 6 个语言包从 shell 拆到 `site/data/i18n.<id>.js`（`index.html` 少 140 KB，-24.7%）。
- 新增 `<head>` 内的 `I18N-BOOT` 引导块（源文件内，单文件/多文件共用）与 `html[data-i18n-boot]` 首帧保护。
- 引擎新增 `rawPack()` 外置注册表通道、`attach()` 接入、`prefetch()` 预取、`setLang()` 异步取包分支；对外接口新增 `attach` / `prefetch` / `lazy`，原有字段不变。
- 单文件版零外链不变量保持不变（包写在源文件中，只有多文件版注入 `__i18nLoadPack`）。

### 4.3 键名与译文补全
- `--check` 把 en 的完整性提升为「MKT + BI + TN 复数键全必填」，任何一项缺失即 FAIL（此前 BI 只查「多」，不查「缺」）。
- 补 12 条 TN 复数键（`dev.docsCount` / `dev.catsTip` / `dev.countPages` / `dev.countGroups` / `dev.countDocs` / `tut.allTip` 的 `.one` / `.other`）。此前 `tc()` 查不到复数键会静默回落中文默认值，英文工作区直接显示「3 篇文档 →」。
- `pg.dl.o1.d` 五语补拉丁作者名（`Xianlu (纤璐不会玩摄影)`），与「作者名 → Xianlu」口径一致，同时保留站外账号原名便于搜索。
- `--check` 现在输出完整度：**en/fr/es/ru/ar 均 281/281（100%）**；en 的 BI 80/80、复数键 12/12 也纳入必填。
- 补 `search.count` 英文（开发者文档过滤提示），此前英文工作区显示「显示 3 / 22 项」。

### 4.4 渲染兼容
- RTL：`html[dir="rtl"] body[data-view="identity"] #app{padding:0}`——镜像层的 306px 侧栏内边距会盖掉身份门的全幅设置，阿拉伯语 360px 下身份门整体左移出屏（实测 `left=-122`）。
- RTL：`hashchange` 里的 `fixDir()` 改为延后一拍执行，修复阿拉伯语经 hash 进入工作区视图时 `#app` 漏加 `dir="ltr"` 的问题。
- 长文本：`#app` 内 `h1-h4` 允许 `overflow-wrap:break-word`（768px 下 `Acknowledgements` 曾越出 118px 卡片 9px）。
- 长文本：`#lp-nav .lp-themebtn{flex:0 0 auto}`——导航圆钮在 `.lp-links` 的 flex 里被法语/西语长文案挤扁（实测 360px 下仅剩 5px）。

### 4.5 测试
- 新增 `perf/tools/test_i18n.mjs`（零依赖，直接驱动本机 Chrome 的 CDP），覆盖 6 语 × 2 交付形态 × 首帧/切换/工作区/RTL/复数/布局。
- 运行：`node perf/tools/test_i18n.mjs`（前置：`build_i18n.py --write` + `build_site.py`）。

## 5. 首屏体积

| 口径 | R64 基线 | R66 | 变化 |
|---|---|---|---|
| `site/index.html` | 566,994 B | 426,761 B | **-140,233 B（-24.7%）** |
| `index.html` + `site.css`（zh 首屏） | 1,473,090 B（1.40 MiB） | 1,334,482 B（1.27 MiB） | **-138,608 B（-9.4%）** |
| 以上 gzip -9 | 771,111 B | 734,360 B | -36,751 B |
| fr 首屏（+ en 19,731 + fr 17,407） | 1,473,090 B | 1,371,620 B | -101,470 B |
| es / ar / ru 首屏 | 1,473,090 B | 1,371,168 / 1,374,330 / 1,378,614 B | -101,922 / -98,760 / -94,476 B |
| `tut-en` 包 | 48,006 B 随页面 | 0 B（进教程路由才取） | -48,006 B |

## 6. 未破坏的既有约束

1. `locales/` 仍是唯一编辑入口；`#i18n-*` 数据块仍只由 `build_i18n.py --write` 注入。
2. 键值格式（扁平 JSON，`{{name}}` 插值，`escapeValue:false`）与 i18next 实例配置未改。
3. `window.T` / `window.TN` / `window.__i18n.*` 既有字段与语义未改；`t()` 仍同步返回。
4. 中文默认值仍在源码里（zh 分支短路），中文输出逐字节不变。
5. 开发者文档库正文永久不译；BI 键（`dev` `doc` `gate` `notice` `search` `top` `tut`）仍只允许出现在 en 包。
6. 单文件版零外链、`@font-face` 计数、数据行长度口径等不变量全部保留。
7. `site/` 仍是生成产物，`build_site.py` 重跑结果幂等（md5 一致）。

## 7. 已知限制

1. 非中文首次进入时，工作区 shell（`body[data-view="home"]` 的顶栏）在 `render()` 接管前仍是中文品牌字；该帧与 R64 一致，落地页 `render()` 后顶栏即隐藏（`data-view="landing"`），工作区视图内的品牌字由 `render()` 按视图取 `top.logoUser/top.logoDev`（非中英回落英文）。
2. 语言包按语种拆分为「en + 本语种」，因此 fr/es/ru/ar 首屏比 zh 多约 17–24 KB；这是工作区侧「非中英回落英文」的既有契约所必需。
3. `≤360px` 下导航 `.lp-links` 仍是设计上的横向滚动条（滚动条隐藏），长语种会有被裁项——R42 起的既定取舍，本轮未改。
4. 阿拉伯语数字量词仍统一取复数形式（见 locales/README「已知限制」）。
