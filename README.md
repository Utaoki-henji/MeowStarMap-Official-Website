# Meow Star Map 官网

喵星图是为《无限暖暖》玩家设计的 Windows 本地相册。本仓库维护[官网](https://meow.qianqianlulu.cn/)和开发者文档。[客户端源码](https://github.com/QianQianLuLu1/MeowStarMap)与[官网源码](https://github.com/QianQianLuLu1/MeowStarMap-Official-Website)分别维护。

**[从 AtomGit 下载正式版](https://atomgit.com/gcw_UrA9sdDn/MeowStarMap/releases)** · [网盘备用入口](https://meow.qianqianlulu.cn/#/download) · [功能总览](https://meow.qianqianlulu.cn/#/features) · [常见问题](https://meow.qianqianlulu.cn/faq.html) · [更新记录](CHANGELOG.md)

## 喵星图 3.0

公开下载的是 **3.0.0 正式版**。从 AtomGit 的 `MeowStarMap-3.0.0` 标签下选择 `MeowStarMap-Installer-3.0.0.exe`。首次打开画廊时扫描游戏目录，后续可在「设置 → 关于」手动检查更新。

| 时间与来源 | 可以做什么 |
| --- | --- |
| [3.0.0 测试版](https://meow.qianqianlulu.cn/#/features@release-beta) · 2026-12-12 | 迁移旧图库，扫描照片与录屏，在瀑布流、网格、列表和时间线之间切换，安装扩展插件。 |
| [3.0.0 正式版](https://github.com/QianQianLuLu1/MeowStarMap/releases/tag/MeowStarMap-3.0.0) · 2026-12-19 | 启动直达画廊。按收藏与星级选片，有账号或套装记录时还可按这些字段筛选。内置解码器 1.1.0 在照片详情中显示原片参数。新增三档玻璃材质、点触光感和四档动效。 |
| [3.0.1 构建预览](https://github.com/QianQianLuLu1/MeowStarMap/commits/15511c3555d920fd0e4ee76f1ef1d63b64fe1ee7/) · 2026-12-20 | 改进柔和玻璃，将插件 ZIP、单文件和解压总量上限提高到 200 MB。仍内置解码器 1.1.0，暂无公开正式安装包。 |
| [主分支](https://github.com/QianQianLuLu1/MeowStarMap/tree/b5aacc4f280c2716db4bbcfcc6c481edc90083ea) · 2026-12-27 | 新增启动时静默检查更新。解码器 1.2.0 扩展打卡、拼图与 DIY 照片解析，支持独立相机码、分享码二维码、分享历史、ParamBox 清单和 v2 归档。 |
| [影像编辑器 1.4.0](https://github.com/QianQianLuLu1/MeowStarMap/commit/7dc5b7357fb0e6bc9ce96703cc6e2800b81abee9) · 2026-12-29 | 开发分支新增独立插件，支持批量调色、主体抠图、人像修饰、模板与多轨混剪。需要支持 200 MB 插件包的客户端，3.0.0 正式版无法安装。 |
| [插件市场](https://plugin.qianqianlulu.cn/) · 2026-12-30 | 市场列出 13 项，含已内置的离线解码器。FlashGaze 1.4.0 和大喵相机助手 1.1.3 另有独立包。NikkiSync 1.0.0 为只读参考工程，需自行构建。 |
| [规划中](https://meow.qianqianlulu.cn/#/features@release-planned) | 共鸣录、独立局域网传输与整库备份。 |

客户端支持 Windows 10（1803 及以上）和 Windows 11 x64，界面目前使用中文。官网界面有中、英、法、西、俄、阿六种语言。插件和客户端各自使用独立的版本号。

## 官网入口

| 路由 | 内容 |
| --- | --- |
| `#/` | 3.0 客户端界面截图、AtomGit 下载、迅雷 / 百度 / 移动云盘、交互示例与关于 |
| `#/features` | 按任务找功能或按版本看更新，保留扫描、画廊、整理、照片参数、插件、外观、安装与更新、版本进展八个章节 |
| `#/features@gallery` · `#/features@topic-recover` | 章节链接定位到画廊，主题链接可直接选中相应演示，例如从普通截图查找高清原图 |
| `#/features@release-build` · `#/features@release-dev` | 分别定位到 12 月 20 日的构建和 12 月 27 日的主分支进展 |
| `#/resonance` · `#/privacy` | 共鸣录规划、共享授权与诊断说明 |
| `#/download` · `#/download/start` | 安装包来源、系统要求和首次扫描 |
| `#/faq` | 8 组 42 条问答及依据，另提供 [静态 FAQ](site/faq.html) |
| `#/identity` · `#/dev` | 身份选择与开发者工作区，含 22 篇文档和 3 张 Mermaid 图 |
| `#/tutorial` · `#/m1` · `#/m1/m1p1` · `#/all` | 历史教程已下架，旧链接返回首页 |
| [anniversary.html](site/anniversary.html) | 独立的两周年庆页面，点击开始，可跳过开场 |

## 功能与版本依据

[功能总览](https://meow.qianqianlulu.cn/#/features)把任务分为图库与整理、参数与足迹、选片与创作、同步与分享、外观与维护、插件与权限、插件开发七组。按版本浏览时，可分别查看[正式版](https://meow.qianqianlulu.cn/#/features@release-stable)、[构建预览](https://meow.qianqianlulu.cn/#/features@release-build)、[主分支](https://meow.qianqianlulu.cn/#/features@release-dev)与[独立包和参考工程](https://meow.qianqianlulu.cn/#/features@release-extra)。

### 3.0 更新日志的 37 个主题

下表沿用独立版更新日志的三类主题。点选链接可打开对应演示或开发者文档。

| 分类 | 场景 | 主题直达 |
| --- | --- | --- |
| **图库与管理 · 10 项** | 浏览与导入 | [首页与画廊](https://meow.qianqianlulu.cn/#/features@topic-home) · [筛选、多选与分类](https://meow.qianqianlulu.cn/#/features@topic-filter) · [大图、录屏与参数](https://meow.qianqianlulu.cn/#/features@topic-video) · [导入与扫描](https://meow.qianqianlulu.cn/#/features@topic-scan) |
|  | 整理与外观 | [导出与操作历史](https://meow.qianqianlulu.cn/#/features@topic-export) · [回收站与隐藏记录](https://meow.qianqianlulu.cn/#/features@topic-trash) · [外观与动效](https://meow.qianqianlulu.cn/#/features@topic-look) |
|  | 安装与维护 | [通用设置与诊断](https://meow.qianqianlulu.cn/#/features@topic-diag) · [安装与旧库迁移](https://meow.qianqianlulu.cn/#/features@topic-upgrade) · [更新源与提示](https://meow.qianqianlulu.cn/#/features@topic-update) |
| **插件体系 · 22 项** | 选片与创作 | [FlashGaze 选片](https://meow.qianqianlulu.cn/#/features@topic-review) · [相册查重](https://meow.qianqianlulu.cn/#/features@topic-dedupe) · [大喵相机工坊](https://meow.qianqianlulu.cn/#/features@topic-studio) · [影像编辑器](https://meow.qianqianlulu.cn/#/features@topic-editor) |
|  | 回顾与分享 | [足迹地图](https://meow.qianqianlulu.cn/#/features@topic-map) · [时光绘卷](https://meow.qianqianlulu.cn/#/features@topic-report) · [大喵相机助手](https://meow.qianqianlulu.cn/#/features@topic-assistant) · [同步页与 NikkiSync](https://meow.qianqianlulu.cn/#/features@topic-sync) |
|  | 设备与工具 | [跨网分享](https://meow.qianqianlulu.cn/#/features@topic-send) · [暖立方](https://meow.qianqianlulu.cn/#/features@topic-cube) · [C 盘清理](https://meow.qianqianlulu.cn/#/features@topic-cleaner) |
|  | 平台与安装 | [微内核与内置插件](https://meow.qianqianlulu.cn/#/dev/d-arch/doc005) · [启停与健康监测](https://meow.qianqianlulu.cn/#/features@topic-manage) · [插件市场与签名](https://meow.qianqianlulu.cn/#/features@topic-market) |
|  | 解码与诊断 | [内置解码器 1.1.0](https://meow.qianqianlulu.cn/#/features@topic-decoder) · [主分支解码器 1.2.0](https://meow.qianqianlulu.cn/#/features@topic-codes) · [故障诊断](https://meow.qianqianlulu.cn/#/features@topic-doctor) |
|  | 界面与后台 | [材质与动效接入](https://meow.qianqianlulu.cn/#/dev/d-motion/doc018) · [后台任务与托盘](https://meow.qianqianlulu.cn/#/dev/d-plugin/g-plugin-runtime/doc010) · [媒体、文件与视频合成](https://meow.qianqianlulu.cn/#/dev/d-host/doc013) |
|  | 设备连接 | [联网授权、密钥与直连](https://meow.qianqianlulu.cn/#/dev/d-plugin/g-plugin-runtime/doc011) · [局域网与浏览器服务](https://meow.qianqianlulu.cn/#/dev/d-host/doc013@本地服务与发现) |
| **权限与配额 · 5 项** | 扩展与授权 | [七种插件插槽](https://meow.qianqianlulu.cn/#/dev/d-host/doc012@渲染层插槽) · [权限与授权范围](https://meow.qianqianlulu.cn/#/features@topic-auth) |
|  | 资源用量 | [安装包、存储与调用](https://meow.qianqianlulu.cn/#/dev/d-host/doc012@资源与调用限额) · [媒体、文件与解码](https://meow.qianqianlulu.cn/#/dev/d-plugin/doc021@示例与参考) · [网络、监听与上传](https://meow.qianqianlulu.cn/#/dev/d-plugin/g-plugin-runtime/doc011@点对点上传确认) |

维护时请对照[产品资料和问答](content/faq.json)、[开发者文档](content/dev-docs.json)与上方发布记录。`site.marketPlugins` 记录市场条目，`site.extraPlugins` 另列 3 个独立包和 1 个参考工程。`site.pluginLimits` 按 ZIP、单文件和解压总量排列，正式版依次为 20、20、100 MB，12 月 20 日的构建三项均为 200 MB。

## 交互与动效

画廊、照片参数、导出和插件示例共用当前选片。演示只使用随站数据，不读取访客文件，也不连接设备。

- 首页的下载入口和截图从首帧即可操作。[功能目录](https://meow.qianqianlulu.cn/#/features)支持连续切换任务和版本，目录下方的章节会随内容高度移动。
- 在[画廊](https://meow.qianqianlulu.cn/#/features@gallery)收藏样图后，可切换到首页放映或幻灯片。连续点上一张、下一张时，放映会从画面当前的混合比例继续。拖动录屏进度时立即切帧，转入后台时暂停播放。
- 打开[照片参数](https://meow.qianqianlulu.cn/#/features@topic-params)，可比较原片、低清副本和[同名截图](https://meow.qianqianlulu.cn/#/features@topic-recover)。在[操作历史](https://meow.qianqianlulu.cn/#/features@topic-history)中试着撤销改名或移动。
- 拖动[日夜对比](https://meow.qianqianlulu.cn/#/features@topic-contrast)滑杆查看界面差异。插件权限名称可直达授权明细，例如 [net.listen](https://meow.qianqianlulu.cn/#/dev/d-host/doc012@scope-net.listen)。[视频合成](https://meow.qianqianlulu.cn/#/dev/d-host/g-host-tools/doc014@FFmpeg工具链)和媒体导入另有流程图。
- 图库重排时仍可选片、收藏、筛选或切换布局。从首页进入功能页会接续照片布局。大图支持下拉关闭，加载失败可原地重试。
- 导航、面板和照片过渡支持中途切换。启用减少动态效果时直接显示操作结果。浏览器前进、后退可恢复阅读位置、展开项和文档筛选。页面内存最多保留 80 条快照，刷新后清空。
- 在文档中，滚轮可以接管回顶滚动，按住 Ctrl 滚动可以接管流程图缩放。用键盘回顶会直接聚焦标题。[静态 FAQ](site/faq.html)使用原生目录定位，支持 CSS 滚动时间线的浏览器还会显示阅读进度。
- 周年庆页面支持提前进入。许愿后可用同一按钮重新点亮蜡烛。打开信件时舞台暂停，关信后焦点回到入口。键盘、触摸、焦点和低动效检查见[交互动效复验](CONTRIBUTING.md#交互动效复验)。

## 本地运行

**离线浏览**可直接用浏览器打开 [Meow Star Map 官网.html](Meow%20Star%20Map%20官网.html)（约 27.5 MiB）。主站所需的界面、字体、示例图片、语言包、文档和 Mermaid 均在文件内。若需进入周年庆，保留相邻的 `site/anniversary.html`。访问外部下载、插件市场和在线参考资料需要联网。

**预览部署版**可在仓库根目录启动静态服务器，打开 [http://localhost:8080/](http://localhost:8080/)。仓库已包含构建好的 `site/`，预览前无需重建。

```bash
python -m http.server 8080 --bind localhost --directory site
```

通过 `file:` 打开主站或使用 `localhost`、`127.0.0.1`、`[::1]` 预览时跳过百度统计。其他主机名或局域网 IP 下仍会尝试加载统计。浏览器存储和第三方服务说明见[安全政策](SECURITY.md)。

## 部署

[部署工作流](.github/workflows/deploy-site.yml)直接同步仓库中的 `site/`。推送到 `main` 且变更涉及 `site/**` 或工作流文件本身时触发，也可从 Actions 手动运行。只修改 `site/README.md` 也会命中部署条件。

在仓库 Actions Secrets 或 `production` 环境中配置以下密钥。

| Secret | 用途 |
| --- | --- |
| `FTP_HOST` | FTPS 服务器主机名或地址 |
| `FTP_USER` | 部署账号 |
| `FTP_PASSWORD` | 部署密码 |
| `FTP_PORT` | 可选，默认 21 |

缺少前三项中的任一项时，工作流在警告和运行摘要中列出缺失项，跳过检出、安装和同步，且不会建立 FTP 连接。

- 工作流使用 `lftp`、显式 TLS 和被动模式。当前配置关闭了服务器证书校验，连接加密但未验证服务器身份。
- 推送触发时按 `github.event.before..HEAD` 计算本次变化的 `site/` 文件并逐文件全量覆盖上传（不使用 `--continue`，避免旧文件前缀与新文件后缀拼接损坏），上传写入临时文件后再重命名；手动运行可在 `base` 输入指定比较基准提交（留空则全量同步当前 `site/`），或在 `files` 输入指定要上传的 `site/` 相对路径（逗号分隔）。
- `site/` 同步到 FTP 账号可见的根目录 `/`。根目录不清理多余文件，仅删除本次变化中从仓库移除的文件；`/assets/` 和 `/data/` 额外使用 `--delete` 清理远端多余文件。部署后可按[部署检查](site/README.md#部署检查)核对实际文件和页面。

## 构建与回归工具链

常规构建使用 Python 3.10+ 标准库和 Node.js。`build_site.py` 调用 `node --check` 检查生成的脚本。运行回归测试建议使用 Node.js 22 或更高版本，无需安装 npm 包。以下命令从仓库根目录运行，按修改范围选择步骤。

### 更新站点

1. 修改 `content/` 后运行 [build_content.py](perf/tools/build_content.py)，将三个 JSON 数据源同步至 `#tut-data`、`#dev-data` 和 `#faq-data`。只读检查现有内容时可单独执行 `--check`。

   ```bash
   python perf/tools/build_content.py --write
   python perf/tools/build_content.py --check
   ```

2. 改动 HTML 中的中文键或默认文案后，运行 `python perf/tools/build_i18n.py --extract` 刷新 `locales/ui.zh.json` 键表快照。按[译文说明](locales/README.md)补齐外语词条，再校验并写入单文件。仅修改外语包时从下面的校验开始。

   ```bash
   python perf/tools/build_i18n.py --check
   python perf/tools/build_i18n.py --write
   ```

3. 更新单文件或生成器后，运行 [build_site.py](perf/tools/build_site.py) 并核对生成结果。部署版的 `README.md` 和 `anniversary.html` 独立维护，`.nojekyll` 由构建器写入。

   ```bash
   python perf/tools/build_site.py
   ```

### 内容和抓取规则

```bash
node --test tests/robots_sitemap_check.mjs tests/ai_faq_check.mjs
```

前者检查 robots 和站点地图，后者核对 FAQ、结构化数据、`llms.txt`、下载入口和资源。两者也会核对生成器中的相关规则。FAQ 每条问答附依据。脚本检查 HTTPS、允许的域名和部分路径规则，链接能否打开、内容是否支持结论需另行核实。

### 浏览器回归

使用本机 Chrome、Chromium 或 Edge。可用 `CHROME` 指定浏览器可执行文件。六语脚本默认查找 `/opt/google/chrome/chrome`，在 Windows PowerShell 中可先使用项目的浏览器查找逻辑设置路径。

```powershell
$env:CHROME = node --input-type=module -e "import {CHROME} from './tests/browser_session.mjs'; console.log(CHROME)"
```

下表中的脚本支持 `--target site`（部署版）和 `--target single`（单文件版）。以导览和导航为例，以下命令分别检查部署版的导览和单文件版的完整导航。

```bash
node tests/persistent_nav_check.mjs --target site --tour-only
node tests/persistent_nav_check.mjs --target single
```

| 脚本 | 检查范围 |
| --- | --- |
| `tests/persistent_nav_check.mjs` | 导航、FAQ、移动菜单、产品演示和下载回归，可用 `--tour-only` 单测导览 |
| `tests/guide_check.mjs` | 七组任务、38 个演示链接和六个版本节点，检查权限定位、选择恢复、日夜对照、五组动效偏好与六语布局 |
| `tests/product_extras_check.mjs` | 导览回归，覆盖选片联动、插件渠道与编辑器、安装和版本、宿主权限与容量、六语窄屏布局 |
| `tests/motion_check.mjs` | 动效中断、焦点、触屏、语言切换、减少动态效果，部署版另测静态 FAQ 与周年庆 |
| `tests/continuity_check.mjs` | 首屏按下、导航与功能目录折返、换图与播放、撤销与容量预览、复制竞态、回顶与流程图中断 |
| `tests/gallery_motion_check.mjs` | 图库移动时命中、跨帧按下与松开、筛选、RTL 与多选 |
| `tests/photo_motion_check.mjs` | 配色折返、截图失败重试、共享照片、大图下拉、复制提取码 |
| `tests/motion_perf_check.mjs` | 桌面与窄屏的首页布局偏移、功能目录、图库视图、卡片大小与插件切换帧间隔。加 `--budget` 时检查性能阈值 |
| `tests/tour_motion_check.mjs` | 截图乱序解码、插件选框、录屏复用与缺少动画能力时的回退 |
| `tests/shell_motion_check.mjs` | 历史方向、目录复点、手势接续、通知和焦点 |
| `tests/look_menu_glass_check.mjs` | 顶栏「视觉风格」弹窗 iOS 毛玻璃回归，覆盖视觉、交互和降级 |
| `tests/mermaid_render_check.mjs` | 开发者文档 Mermaid 渲染回归，覆盖渲染、交互和失败回退 |

另有两项独立检查。六语测试默认覆盖两个版本的首屏语言、切换、布局和复数形式。周年庆专项覆盖独立页面的 2D 与软件 WebGL、触摸、键盘及多语小屏表现。

```bash
node perf/tools/test_i18n.mjs
node tests/anniversary_motion_check.mjs
```

完整开场、连续交互及可选性能阈值见[贡献指南](CONTRIBUTING.md#交互动效复验)。

### 历史截图工具

`perf/tools/extract_shots.py` 从历史 PNG 输入中提取图片，`convert_shots.py` 负责无损 WebP 转换和逐像素核对，`build_lossless.py` 用于重建历史 PNG 版本。后两者用到 Pillow，可用 `python -m pip install -r perf/requirements.txt` 安装。当前教程已使用 WebP，常规构建不需要这些步骤。`perf/assets/` 与 `perf/dist/` 是 Git 忽略的本地产物目录。

## 目录与加载方式

| 位置 | 内容和维护方式 |
| --- | --- |
| `Meow Star Map 官网.html` | 单文件主站源，包含界面逻辑、样式、中文默认值和内嵌资源。生成器通过 `MERMAID`、`I18N-BOOT` 等标记定位片段。 |
| [content/](content/) | `faq.json` 存放产品资料和 8 组 42 条问答。`dev-docs.json` 含 6 个板块、2 个子分类、22 篇文档及 3 张流程图。`tutorial.json` 保留历史教程的 9 个模块、36 页和 48 张图。 |
| [locales/](locales/README.md) | 五个外语界面包、中文键表快照及历史教程英文包。部署版中文首屏不加载外语包，英文仅加载英文包，其他语言加载英文和当前语言包。打开语言菜单时预取其余界面包。 |
| [site/](site/README.md) | 部署版首页 HTML 和 CSS 合计约 0.91 MiB。浏览器按需加载同源 WOFF2 字体和导览图片。开发文档可在悬停链接时预取，打开流程图文档时再加载 Mermaid，渲染失败时保留源码。 |
| [perf/tools/](perf/tools/) 与 [tests/](tests/) | 内容同步、翻译、建站、六语回归及专项测试。 |
| [.github/](.github/) | Issue 与 PR 模板、自动部署工作流。 |

首页的 Open Graph 和 JSON-LD 位于单文件源中。部署版另加 canonical、`llms.txt` 备用链接和无脚本摘要。构建器生成[静态 FAQ](site/faq.html)及其 `FAQPage` 结构化数据、[产品摘要](site/llms.txt)、[抓取规则](site/robots.txt)和[站点地图](site/sitemap.xml)。抓取规则允许搜索引擎及列出的 AI 爬虫访问公开内容，站点地图包含首页、FAQ 和周年庆。

## 第三方资产与授权

本项目自身代码采用 [MIT 许可证](LICENSE)。第三方组件和素材适用各自的许可。

| 资产 | 来源 | 许可证 |
|------|------|--------|
| GSAP 3.13.0（核心） | GreenSock | [GreenSock Standard License](https://gsap.com/standard-license) |
| morphdom 2.7.8（UMD 内嵌） | [patrick-steele-idem/morphdom](https://github.com/patrick-steele-idem/morphdom) | [MIT](https://github.com/patrick-steele-idem/morphdom/blob/v2.7.8/LICENSE) |
| i18next 23.16.8（UMD 内嵌） | i18next（unpkg `i18next@23.16.8`） | MIT |
| Mermaid 11.12.2（单文件内嵌 / 多文件 `assets/mermaid.min.js`） | mermaid-js/mermaid | MIT |
| Three.js r160（周年庆内嵌） | Three.js Authors | MIT |
| Inter v4.1 可变字体 | rsms/inter | [SIL OFL 1.1](site/assets/fonts/OFL.txt) |
| Noto Sans SC 可变字体子集 | google/fonts（ofl/notosanssc） | [SIL OFL 1.1](site/assets/fonts/OFL.txt) |
| Feather v4.29.2 图标（内联 SVG） | feathericons.com | MIT |
| 网盘图标图形 | [Arcticons](https://github.com/Arcticons-Team/Arcticons) | CC BY-SA 4.0（图形副本以相同许可提供） |
| QQ / 微信 / 抖音图标字形 | [Simple Icons](https://github.com/simple-icons/simple-icons)（tencentqq / wechat / tiktok） | CC0 1.0（商标归原权利方） |
| GitHub 图标 | [Octicons](https://github.com/primer/octicons) mark-github-16 | MIT |

3.0 导览中的界面截图、应用图标和示例照片来自项目更新资料。《无限暖暖》的游戏美术版权归叠纸游戏所有。再分发时请保留 Arcticons 图形的署名与 CC BY-SA 4.0 许可声明。

## 贡献与联系

- 官网问题与功能建议可提交到[官网仓库 Issues](https://github.com/QianQianLuLu1/MeowStarMap-Official-Website/issues)。桌面软件问题请前往[客户端仓库](https://github.com/QianQianLuLu1/MeowStarMap/issues)。
- 修改方式和回归步骤见[贡献指南](CONTRIBUTING.md)。项目协作适用[行为准则](CODE_OF_CONDUCT.md)。
- 维护者为 [QianQianLuLu1](https://github.com/QianQianLuLu1)。官网「关于」板块提供社交入口。发现安全问题时，请按[安全政策](SECURITY.md)私下报告。
