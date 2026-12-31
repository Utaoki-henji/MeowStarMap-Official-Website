# 官网界面与历史教程译文

主站支持中文、英文、法语、西班牙语、俄语和阿拉伯语。中文界面的默认文案在 [单文件源](../Meow%20Star%20Map%20官网.html) 中。`ui.zh.json` 是从源码提取的键表快照，修改中文时请从源码入手。

| 内容 | 语言与来源 |
| --- | --- |
| 首页、产品导览、导航、下载、主题与外观等界面 | 中文默认文案和五个外语包 `ui.{en,fr,es,ru,ar}.json` |
| 身份选择和开发者工作区界面 | 中文默认文案和 [英文包](ui.en.json)。其余四种语言回退到英文，`notice.bi` 提示可用语言 |
| FAQ 问答和开发者文档正文 | 目前提供中文，分别维护在 [faq.json](../content/faq.json) 和 [dev-docs.json](../content/dev-docs.json) |
| 历史教程 | [中文数据](../content/tutorial.json) 和 [英文包](tutorial.en.json) 仍随站点分发，旧教程路由返回首页 |

## 更新译文

在仓库根目录操作。只改外语文案时，编辑对应的 JSON 文件后直接运行下方的校验和构建命令。

- 如果同时修改了 `content/*.json`，先执行 `python perf/tools/build_content.py --write`，再用 `python perf/tools/build_content.py --check` 核对单文件中的内容。
- 如果更改了中文默认值或增删了键，执行 `python perf/tools/build_i18n.py --extract` 刷新 `ui.zh.json`，再同步对应的外语包。提取范围包括 `T()`、`TN()`、`data-i18n` 系列属性以及动态生成的配色、明暗主题和外观选项。

```bash
python perf/tools/build_i18n.py --check
python perf/tools/build_i18n.py --write
python perf/tools/build_site.py
```

`--check` 核对键集合和插值。仅修改同一键的中文措辞时，仍需对照译文确认含义。`--write` 将五个外语界面包和历史教程英文包写入单文件的六个 `#i18n-*` 数据块。`build_site.py` 再将它们拆为 `site/data/i18n.<id>.js`。

## 词条与插值

当前 [中文键表](ui.zh.json) 有 717 个键。校验脚本按前缀区分两组，法、西、俄、阿四个包各有 619 个键。英文包包含两组和 12 个复数键，共 729 个键。

| 分组 | 前缀 | 键数 |
| --- | --- | ---: |
| 公共界面（MKT） | `about` `dl` `foot` `hero` `lang` `look` `nav` `palette` `pg` `theme` `title` `toast` `tour` | 619 |
| 工作区和历史教程界面（BI） | `dev` `doc` `gate` `notice` `search` `top` `tut` | 98 |

- 译文可按语序调整占位符的位置，变量名集合与中文默认值保持一致。例如 `tour.p75Picked` 中的 `{{s}}` 表示入选线，`{{n}}` 表示入选张数。
- `TN()` 的六个基础键为 `dev.docsCount`、`dev.catsTip`、`dev.countPages`、`dev.countGroups`、`dev.countDocs` 和 `tut.allTip`。英文包为每个键另提供 `.one` 和 `.other`。中文直接使用默认值，阿拉伯语界面下的工作区计数使用英文 `.other`。
- 英文名称沿用 Meow Star Map、Infinity Nikki 和 Xianlu。阿拉伯语需留意箭头方向，例如返回首页用 `→`。
- 「按任务找功能」和「按版本看更新」共用导览的 `tour.*` 词条。翻译链接标题时保留路由中的主题和版本标识，例如 `topic-recover`、`release-build` 和 `release-dev`。技术名称、权限标识与插件 ID 沿用原文。
- 核对版本译文时须区分 3.0.0 正式版、12 月 20 日未公开发布的 3.0.1 构建、12 月 27 日主分支新增的解码器 1.2.0 和启动更新提示，以及 12 月 29 日的影像编辑器独立插件。
- 市场条目取自 `site.marketPlugins`，独立包和参考插件取自 `site.extraPlugins`，插件安装上限取自 `site.pluginLimits`。这些字段都在 `content/faq.json` 中。

## 校验范围

[build_i18n.py](../perf/tools/build_i18n.py) 的 `--check` 将错误和警告分开报告。

| 检查项 | 判定方式 |
| --- | --- |
| 中文默认值和外语界面包 | 同一键的中文默认值冲突、快照与源码的键集合不符，或外语包出现缺键、多余键、重复键、插值不符及空值，校验都会失败。外语译文含 `</script`、U+2028、U+2029、NUL 或 `undefined` 也会失败 |
| 历史教程 | 核对页数、各英文页面和模块概览中的图片占位数量以及合计 48 个占位符。模块 ID 集合未作完整校验 |
| 单文件结构 | 检查 4 个 `@font-face` 声明、建站脚本依赖的源码片段，以及非 `data:` 的 `<link>`、`<script src` 和 `url(http` 等引用形式 |
| 仅警告 | 法、西、俄、阿四个包出现汉字时会提示，保留账号原名的 `pg.dl.o1.d` 除外。`#tut-data` 或 `#dev-data` 的整行长度与基线不同也只会提示 |

历史教程英文包用 `mods` 对应中文的 `modules`，现有 9 个模块、36 页。图片用 `{{img1}}`、`{{img2}}` 等占位符表示，渲染时按出现顺序填入原图。

## 加载与回归

首屏语言按调试值 `window.__i18nPin`、查询参数 `?lang=`、本地偏好 `localStorage.nikki_lang`、浏览器语言和默认中文的顺序选择。部署版中文首屏无需外语包，英文只加载英文包，其他语言加载英文和当前语言两个包。打开语言菜单时会预取其余界面包。单文件版直接读取内联数据。

`t()` 在非中文界面先查当前语言，缺少译文时尝试英文，最后使用源码默认值。阿拉伯语页面使用从右到左的排版，身份选择和开发者工作区的 `#app` 保持从左到右。字体子集缺少的字形由系统字体补足。

运行 `node perf/tools/test_i18n.mjs` 可检查两个版本的首屏语言、切换、英文回退、复数和多种屏宽下的布局。浏览器路径和其他回归命令见 [构建与回归工具链](../README.md#构建与回归工具链)，资源分发见 [部署版说明](../site/README.md)。
