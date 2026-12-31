# 贡献指引

## 选择编辑位置

| 修改内容 | 从哪里改 |
| --- | --- |
| 页面布局、交互、中文界面文案 | [Meow Star Map 官网.html](Meow%20Star%20Map%20官网.html)。构建脚本会查找 `MERMAID`、`I18N-BOOT` 等标记，调整这些片段时同步检查生成器。 |
| 产品信息、插件清单、FAQ 问答与依据 | [content/faq.json](content/faq.json)。静态问答页的模板在 [build_site.py](perf/tools/build_site.py) 的 `faq_page_html` 中。 |
| 开发者文档与历史教程 | [content/dev-docs.json](content/dev-docs.json) 和 [content/tutorial.json](content/tutorial.json)。旧教程路由会跳回首页。 |
| 外语界面与历史教程英文版 | `locales/ui.<语言>.json` 和 `locales/tutorial.en.json`，详见[翻译流程](locales/README.md)。 |
| 周年庆与部署说明 | 直接编辑 [site/anniversary.html](site/anniversary.html) 或 [site/README.md](site/README.md)。这两份文件独立维护。 |

新增文案后，留意中外文字形、系统字体回退和窄屏换行。构建脚本会提取单文件中已有的 WOFF2 字体，不会自动补充缺失的字形。

## 同步内容与构建

在仓库根目录运行命令。常规构建使用 Python 3.10 及以上版本的标准库，并调用 Node.js 检查生成的脚本。建议使用 Node.js 22 或更高版本，回归脚本无需安装 npm 包。仅处理历史截图转换时需要另装 [Pillow](perf/requirements.txt)。

1. 修改 `content/` 后，运行 `python perf/tools/build_content.py --write` 将内容注入单文件的 `#tut-data`、`#dev-data`、`#faq-data`，再运行 `python perf/tools/build_content.py --check` 核对两处内容。
2. 修改中文界面键或默认文案后，运行 `python perf/tools/build_i18n.py --extract` 刷新键表快照 `locales/ui.zh.json`。补齐对应译文后，依次运行 `python perf/tools/build_i18n.py --check` 和 `python perf/tools/build_i18n.py --write`，更新 `#i18n-*` 数据块。仅修改外语译文可跳过提取。
3. 单文件或站点生成器有改动时，运行 `python perf/tools/build_site.py`，检查并一并提交受影响的 `site/` 产物。构建会写入 `.nojekyll`。仅修改 Markdown 或周年庆页时可跳过构建。

推送到 `main` 且改动涉及 `site/**`（包括部署说明）或[部署工作流](.github/workflows/deploy-site.yml)时会触发部署，也可手动触发。缺少必需密钥时工作流会跳过同步。详见[部署说明](README.md#部署)。

## 按改动选择回归

[构建与回归工具链](README.md#构建与回归工具链)列出了各脚本的用途。浏览器回归使用本机 Chrome、Chromium 或 Edge。可用环境变量 `CHROME` 指定可执行文件。六语脚本默认使用 `/opt/google/chrome/chrome`，其他安装位置需显式指定。

- 修改 **FAQ 或抓取规则**后，运行 `node --test tests/robots_sitemap_check.mjs tests/ai_faq_check.mjs`，对照 `#/faq` 与 `site/faq.html`。脚本校验依据链接的格式和允许范围，链接能否打开、内容能否支持结论还需另行核实。
- 修改**界面语言**后，运行 `node perf/tools/test_i18n.mjs` 检查两个版本。涉及常驻导航或流程图时，分别选用 `tests/persistent_nav_check.mjs` 或 `tests/mermaid_render_check.mjs`，通过 `--target site` 和 `--target single` 指定版本。

### 交互动效复验

主站动效改动可在 PowerShell 中串行检查部署版和单文件版。按改动选择相关脚本即可。

```powershell
foreach ($target in "site", "single") {
    foreach ($name in "continuity", "gallery_motion", "photo_motion", "tour_motion", "shell_motion", "motion") {
        node "tests/$($name)_check.mjs" --target $target
        if ($LASTEXITCODE) { throw "$target $name" }
    }
}
```

在桌面和窄屏上用键盘、鼠标和触屏复验以下行为，也检查系统开启「减少动态效果」时能否直接显示操作结果。

- 首屏出现后立即打开下载选项。快速切换功能目录的任务与版本，检查入口位置与键盘焦点。在幻灯片切换途中点上一张，再切到录屏拖动进度，检查画面与计数是否同步。
- 在图库重排中途点选照片，确认选中的是点击位置显示的照片。进入照片参数区再返回，检查选片是否一致、打断过渡后是否有残留图层遮挡点击。
- 连续切换演示面板和截图，确认最后一次选择生效。模拟图片加载失败后原地重试，下拉关闭大图后焦点回到原控件。
- 中途反向拖动抽屉，检查焦点与遮罩。用浏览器前进、后退，确认阅读位置、展开项和文档筛选随当前页面的历史记录恢复。拒绝剪贴板权限时，应能手动复制网盘提取码。

评估性能时，可在空闲的 60 Hz 环境中运行 `node tests/motion_perf_check.mjs --target site --budget`，再换成 `--target single`。脚本在 1440 和 390 像素宽度检查首页 CLS ≤ 0.05。功能目录、图库视图、卡片大小与插件切换的帧回调间隔 P95 各 ≤ 20 毫秒。省略 `--budget` 可观察本机数据，帧回调间隔不能代表真实设备的显示帧率。

修改周年庆页后，可单独运行以下检查，覆盖 2D 与 WebGL、触摸与键盘操作、提前进入和完整开场。第二条命令同时检查独立 FAQ 页。

```bash
node tests/anniversary_motion_check.mjs
node tests/motion_check.mjs --target site --standalone-only --webgl --full-intro
```

## 反馈与提交

在[官网仓库 Issues](https://github.com/QianQianLuLu1/MeowStarMap-Official-Website/issues) 反馈页面问题时，请附页面地址或路由、复现步骤、浏览器版本和相关环境信息。PR 中说明改动目的、影响范围和实际验证结果。

桌面软件问题请转至[软件仓库 Issues](https://github.com/QianQianLuLu1/MeowStarMap/issues)。官网安全问题请按[安全政策](SECURITY.md)私下报告。
