# locales/ — 六语 i18n 译文

本目录是**译文的唯一编辑入口**。站点仍是单文件 `Meow Star Map 官网.html`，译文由
`perf/tools/build_i18n.py --write` 单向注入其中的 `#i18n-*` 数据块，注入是幂等且可校验的。

## 语种与范围（两条线，不是一刀切）

| 侧 | 覆盖 | 语种 | 文件 |
|---|---|---|---|
| 营销侧 | 落地页、5 个二级页、页脚、关于、`#lp-nav`、下载面板、配色/外观/主题、卡片详情 | zh en fr es ru ar | `ui.{en,fr,es,ru,ar}.json`（zh 是源码里的 inline default） |
| 工作区侧 | 身份门、教程族（入口暂时下架，数据保留）、开发者工作台页框 | zh + en | 仅 `ui.en.json` |
| 开发者文档库正文 | 22 篇技术文档（6 个板块） | **永久不译** | — |

**开发者文档库永久只提供中文原文**，这是既定产品边界：它的读者是开发者，
逐语维护的成本与失真风险都不可接受。
工作区侧在 fr/es/ru/ar 下经 `fallbackLng` 回落英文，并由 `ui.notice.bi` 那行英文通告说明这一点。

## 编辑流程（单向）

```bash
# 0) 教程/开发者数据有改动时，先同步 canonical source
python perf/tools/build_content.py --write
python perf/tools/build_content.py --check
# 1) 改译文
vi locales/ui.fr.json
# 2) 校验：分层 parity / 空值 / 非法字符 / 教程占位 / 零外链 / build_site 锚点
python perf/tools/build_i18n.py --check
# 3) 注入单文件 HTML
python perf/tools/build_i18n.py --write
# 4) 再生多文件站点
python perf/tools/build_site.py
```

若改了源码里的 `T('key','中文默认值')`，先跑 `python perf/tools/build_i18n.py --extract`
刷新 `ui.zh.json`（它是**从源码抽出的键表快照**，勿手改），再按 `--check` 的缺口补译文。

## 键的两个归属（重要）

键表共 **372 键**（`ui.zh.json`），按前缀分两层：

| 层 | 前缀 | 键数 | 要求 |
|---|---|---|---|
| **MKT**（营销侧，6 语必填） | `about` `adv` `dl` `dt` `feat` `foot` `hero` `lang` `look` `nav` `palette` `pg` `stats` `theme` `title` `toast` | 281 | `ui.{en,fr,es,ru,ar}.json` 五个文件**键集合必须一致**；缺一即 `--check` 判 FAIL |
| **BI**（工作区侧，只做中英） | `dev` `doc` `gate` `notice` `search` `top` `tut` | 91 | 这 7 个前缀的键**不允许**出现在 `ui.{fr,es,ru,ar}.json`，出现即判 FAIL，避免出现「半译」状态 |

> 注：`cta.*` 不在当前键表中，相关文案归入 `pg.*` / `dt.*`；
> `title.*` 是 MKT 前缀，容易被误当成 BI，请勿混淆。
> R68 新增 11 条 `dev.mmd.*` 界面文案（Mermaid 工具栏/错误态），只留在 `dev` 前缀的 BI 层并补入 `ui.en.json`；en 包合计 384 键（372 + 12 条复数键）。

### 复数键（唯一允许的派生键）

`TN('key',n,'中文默认值')` 在运行期查的是 `key.one` / `key.other`（引擎 `tc()`，见单文件
`R52-I18N` 引擎）。因此 `ui.en.json` 里**允许**并且**必须**为每个 `TN()` 基名补
`<key>.one` 与 `<key>.other` 两条；缺失时英文界面会静默回落到中文默认值（`{{n}} 篇`）。

- 只有 en 需要：zh 由 `tc()` 直接走中文默认值；BI 前缀本身不允许出现在 fr/es/ru/ar。
- `--check` 会按源码里的 `TN()` 基名放行这两个后缀，其它任何「键表里没有的键」仍判 FAIL。
- 当前 6 个 TN 基名：`dev.docsCount` `dev.catsTip` `dev.countPages` `dev.countGroups`
  `dev.countDocs` `tut.allTip`（12 条复数键）。

## 校验口径（`--check` 逐项）

1. **parity**：五个非中文包的键集合 = MKT 键集合；en 必填 MKT + BI + 上述复数键（工作区侧回落英文，缺一即 FAIL）。
2. **重复键**：同一文件内同名键出现两次即 FAIL（`json.load` 会静默覆盖，必须显式抓）。
3. **空值 / 非法字符**：空串、`</script`、U+2028/2029、NUL、`undefined` 均 FAIL。
4. **插值 parity**：译文里的 `{{x}}` 集合必须与中文默认值一致；多出未声明变量、漏掉已有变量都 FAIL。
5. **中文残留**：非中文包正文出现汉字记 WARN（`pg.dl.o1.d` 的账号原名属白名单）。
6. **教程包**：图片占位 48、页数 36、`mods` 9 与 `#tut-data` 同构。
7. **零外链**：`@font-face` 计数、无外链 `<link>` / `<script src>` / `url(http)`。
8. **数据行口径**：`#tut-data` / `#dev-data` 整行长度对齐生成基线，防止误改数据行。

## 写法约定

- 插值统一 `{{name}}` / `{{n}}` / `{{m}}` / `{{v}}` / `{{at}}` / `{{cat}}` / `{{label}}` / `{{next}}`，
  由 i18next 的 `interpolation` 处理；`escapeValue:false`，译文按原样进 HTML（因此译文里可以带 `<li>` 等标签，
  但**不得**出现 `</script`、U+2028/2029、NUL）。
- 方向符号写进译文，不靠 CSS 翻转：阿拉伯语里「下一个」用 `←`、「返回」用 `→`。
- 品牌名：`喵星图` → `Meow Star Map`；`《无限暖暖》` → `Infinity Nikki`；作者名 `纤璐不会玩摄影` → `Xianlu`。
- 数字与单位：`{{n}} 页` 这类中文量词在英文写成 `{{n}} pages`；阿拉伯语统一用复数形式（已知近似）。

## 教程英文包（tutorial.en.json）

- 结构与 `#tut-data` **同构但键名不同**：译文包用 `home` + **`mods`** + `pages`；
  而单文件里的 `#tut-data` 用 `home` + **`modules`** + `pages`。
  `build_i18n.py` 负责这层映射（`base["modules"]` ↔ `tut["mods"]`），手改任一侧都会导致占位校验失败。
  规模：`mods` 9 条（dict）、`pages` 36 条。
- **图片一律写占位** `{{imgN}}…{{imgM}}`，运行时按 DOM 顺序把原 `<img>` 回填进去；
  绝不复制 48 张内联 WebP（会显著增加数据行并破坏当前长度断言）。
  占位数量必须与中文原文逐页相等，总数 = 48，`--check` 会校验。
- `home` 必须保留 9 张 `.mod-card` 且每张含 `.mc-emoji/.mc-name/.mc-desc/.mc-count`，
  否则 `buildHomeGrid()` 抛错并回退中文首页。
- `pages[].text` 是搜索语料（英文），非中英语种的搜索会同时匹配英文与中文语料。

## 加载与分发（R66）

译文只有两份拷贝，都是生成物，改译文后按「编辑流程」重跑即可：

| 产物 | 形态 | 首帧开销 |
|---|---|---|
| 单文件 `Meow Star Map 官网.html` | 六个 `#i18n-*` 内联 JSON 块 | 0（离线自包含；引擎按需 `JSON.parse`，未激活语种零解析） |
| 多文件 `site/data/i18n.<id>.js` | 每个语种一个 classic script，写入 `window.__I18NPACKS` | zh 0 个包；其它语种 en + 本语种 2 个包 |

- `<head>` 的 `I18N-BOOT` 注释对负责首帧：按判定链取包并以 parser-blocking 写入，随后引擎摘除
  `html[data-i18n-boot]`（该属性存在时 body 不可见，避免先出中文再跳译文）。
- 切换语言：包已在内存则同步原子切换；不在则先 `__i18nLoadPack()` 取包再切，等待期界面保持原语言，
  不会露出键名。语言菜单打开时 `prefetch()` 预取其余语种。
- `t()` / `TN()` / `window.__i18n.*` 的既有调用方式与同步语义不变；单文件版不注入 `__i18nLoadPack`，
  懒加载自动空转。
- 首屏按语种按需加载，避免中文首访额外下载语言包；体积与部署说明见根目录 [README.md](../README.md) 与 [site/README.md](../site/README.md)。

## 已知限制（有意取舍）

1. 内联 Inter 子集只覆盖站内既有西文（当前 381 码位）。法语/西语的重音字符、俄文西里尔、阿拉伯文
   由系统字体按字形兜底（`html[data-lang]` 上配了分语种字体栈），字形与 Inter 可能有细微差异。
2. 阿拉伯语的数字量词统一取复数形式；不追求阿拉伯语六种数的语法完备。
3. 工作区侧的界面在 fr/es/ru/ar 下是英文（含教程正文），语言菜单仍展示 6 项。
4. 界面语言落点为 `html[lang]` / `html[data-lang]` / `html[dir="rtl"]`，偏好存 `localStorage.nikki_lang`；
   `?lang=` 查询参数优先级高于本地偏好，`__i18nPin` 仅供调试钉住语言，不面向用户。
