# Meow Star Map 官网（MeowStarMap-official-website）

「喵星图（Meow Star Map）」的官方网站：产品介绍 + 3.0 开发者文档 + 下载与隐私说明，三合一的**单文件静态站点**。喵星图是一款面向《无限暖暖》的桌面媒体管理工具，软件本体见 [QianQianLuLu1/MeowStarMap](https://github.com/QianQianLuLu1/MeowStarMap)。

> **当前基线 R64（20261215），内容于 2026-12-11 按 3.0 更新**：产品文案、隐私说明与开发者文档已对齐 3.0；用户教程入口暂时下架（旧链接重定向首页，教程资产保留待重写）；R64 起全站页面跳转与浮层/抽屉统一为「触发元素锚点」空间连续动效。
>
> - **单文件版** `Meow Star Map 官网.html`：**23,260,283 B（22.18 MiB）**。48 张教程截图为**无损 WebP**（逐像素等同原 PNG），另内嵌六语词典与 i18next 23.16.8 运行时（MIT）。
> - **多文件版** [`site/`](site/)：首屏阻塞 **1,334,482 B（1.27 MiB）**（`site/index.html` 426,761 B + `site/assets/site.css` 907,721 B）。开发者文档按需加载；六语词典按语种外置到 `site/data/i18n.<lang>.js`（中文首屏零包、其它语种只取 en + 本语种）；教程数据与截图仍随产物发布但入口已下架，落地页不再请求。
> - **六语 i18n**（zh / en / fr / es / ru / ar）：译文唯一编辑入口是 [`locales/`](locales/README.md)，由 `perf/tools/build_i18n.py` 单向注入；资源清单与加载机制见 [`locales/INVENTORY.md`](locales/INVENTORY.md)。
>
> 版本与基线变化见 [CHANGELOG.md](CHANGELOG.md)。

- 本仓库：<https://github.com/QianQianLuLu1/MeowStarMap-Official-Website>。
- 线上地址：<https://meow.qianqianlulu.cn>
- 软件仓库：<https://github.com/QianQianLuLu1/MeowStarMap>
- 软件下载：软件仓库 [Releases](https://github.com/QianQianLuLu1/MeowStarMap/releases)，或站内「资源下载」面板（本地直链 / 迅雷 / 百度 / 移动云盘）

## 项目是什么

站点交付源文件是 `Meow Star Map 官网.html`，包含全部 HTML/CSS/JS、六语词典、字体子集、图标和截图；教程与开发者数据的 canonical source 为 `content/tutorial.json` 与 `content/dev-docs.json`，由 `perf/tools/build_content.py` 注入 HTML 数据块。站点本体无前端构建工具或框架。单文件版资源以 `data:` 内联，唯一外部请求是百度统计脚本（`https://hm.baidu.com/hm.js?40a483c3be263a530cc85b93c7b007c1`，离线或被拦截时静默失败，不影响功能）。

`site/` 是同一份站点的**多文件线上版**（由 `perf/tools/build_site.py` 生成）：首屏阻塞资源为 **1.41 MiB**（`index.html` + `assets/site.css`）。开发者文档拆成独立文件按需加载；教程入口下架后教程数据与 48 张截图仍随产物发布，但落地页不请求。单文件版仍保留作为离线交付。

站点通过 hash 路由组织五级界面：

| 入口 | 内容 |
|------|------|
| `#/` | 一级首页：产品介绍、资源下载、关于 |
| `#/features` / `#/resonance` / `#/privacy` / `#/download` / `#/download/start` | 产品介绍二级页与「开始使用」三级页 |
| `#/identity` | 身份选择门（用户 / 开发者分流） |
| `#/tutorial`、`#/mX`、`#/mX/mYpZ`、`#/all` | 用户教程（暂时下架：旧链接重定向到 `#/`） |
| `#/dev`、`#/dev/...` | 开发者工作台与文档 |

当前外观：明暗主题 × 两态外观（彩色氛围 / 极简全白，默认彩色氛围）× landing 四套配色主题，Bento Grid 布局，全套动效支持 `prefers-reduced-motion` 降级；营销侧提供六语，工作区侧提供中英双语。

## 本地运行

无需安装任何依赖、无需构建：

1. 直接用浏览器打开 `Meow Star Map 官网.html` 即可（`file://` 协议完整可用）。
2. 线上部署请用多文件版 `site/`（首屏阻塞 1.41 MiB，开发者文档按需加载）：
   `python perf/tools/build_site.py` 重新生成，或直接部署已入库的 `site/`。
3. 如需 HTTP 方式访问，在本目录起静态服务器即可，例如：

   ```bash
   python -m http.server 8080
   # 单文件版：http://localhost:8080/Meow%20Star%20Map%20官网.html
   # 多文件版：http://localhost:8080/site/index.html
   ```

## 部署

`site/` 是线上产物（由 `perf/tools/build_site.py` 生成并入库）。推送到 `main` 且改动命中 `site/` 时，[`deploy-site.yml`](.github/workflows/deploy-site.yml) 会通过 FTPS（explicit TLS）把 `site/` 同步到站点根目录 `/www/wwwroot/meow.qianqianlulu.cn`；也可在 Actions 页手动触发。

在仓库 Settings → Secrets and variables → Actions（或 `production` Environment）中配置：

| Secret | 说明 |
| --- | --- |
| `FTP_HOST` | FTP 地址（`106.54.247.49` 或 `meow.qianqianlulu.cn`） |
| `FTP_USER` | FTP 账号（`meow`） |
| `FTP_PASSWORD` | FTP 密码 |
| `FTP_PORT` | FTP 端口，缺省 `21` |

同步按文件大小跳过未变文件（避免每次全量重传）。站点根目录**不执行** `--delete`：宝塔的 `.user.ini`、证书签发的 `.well-known/`、手工上传的安装包与其它静态下载文件都放在根目录，CI 只增改不删除；只有仓库管理的 `assets/`、`data/` 子目录会清理远端多余文件。需要从站点根目录提供下载的静态文件可直接用宝塔上传，不会被后续部署删除。服务器需保持 Pure-FTPd 的 `PassivePortRange 39000 40000`、`ForcePassiveIP` 与对应安全组放行，否则被动模式数据通道连不上。

## 构建工具链

`perf/` 收录构建脚本。Python 构建脚本第三方依赖仅 Pillow：

| 脚本 | 用途 |
|---|---|
| `perf/tools/build_content.py` | canonical 数据：`--check` 校验 / `--write` 注入 HTML 数据块 |
| `perf/tools/build_i18n.py` | 六语 i18n：`--extract` 抽键表快照 → `--check` 校验 parity / 占位 → `--write` 注入单文件 |
| `perf/tools/build_site.py` | 由单文件生成多文件版 `site/`（数据外置、按需加载、懒加载、预取） |
| `perf/tools/test_i18n.mjs` | 六语全场景回归（首帧/切换/RTL/复数/布局；零依赖，直接驱动本机 Chrome） |
| `perf/tools/extract_shots.py` | 历史 PNG 输入工具；当前 `#tut-data` 已是 WebP，不能从当前源提取 PNG |
| `perf/tools/convert_shots.py` | PNG → 无损 WebP（`method=6, exact`）+ 逐像素复核 |
| `perf/tools/build_lossless.py` | 历史 PNG→WebP 重建工具；当前 WebP 源不适用 |

重建顺序（先 canonical 数据、再 i18n、最后建站）：

```bash
pip install -r perf/requirements.txt
python perf/tools/build_content.py --check   # 校验 canonical JSON 与 HTML 数据块
python perf/tools/build_content.py --write   # 有数据改动时注入
python perf/tools/build_i18n.py --extract    # 中文默认值有改动时刷新键表
python perf/tools/build_i18n.py --check      # 校验译文与锚点
python perf/tools/build_i18n.py --write      # 注入单文件
python perf/tools/build_site.py             # 再生 site/
node perf/tools/test_i18n.mjs               # 六语全场景回归（六语 × 单文件/多文件）
```

`perf/assets/`、`perf/dist/` 为可重建产物，已 gitignore。

## 技术要点

- **单文件自包含**：站内资源以 `data:` 内联，图标与字体子集均为 `data:`；唯一外部请求是百度统计脚本。
- **数据块由脚本注入**：`content/tutorial.json` / `content/dev-docs.json` 是 canonical source，`#tut-data` / `#dev-data` 由 `build_content.py --write` 注入；六语词典块 `#i18n-*` 由 `build_i18n.py` 维护。
- **语言包按需加载**：单文件版六语内联（离线自包含）；多文件版由 `build_site.py` 拆成 `site/data/i18n.<lang>.js`，`<head>` 的 `I18N-BOOT` 按判定链首帧只取「en + 当前语种」，其余语种在语言菜单打开时预取。`t()` 仍是同步取值，切换语言不闪、不露键名。
- **注释对组织**：活动 CSS/JS 层按 `RNN:BEGIN/END` 注释对组织，便于整体回滚；定位用 grep 锚点。
- **中文字体子集**：内嵌 Noto Sans SC 按站点字符子集化；新增西文/西里尔/阿拉伯文超出 Inter 子集（381 码位）时按字形回落系统字体。
- **主题与偏好存于浏览器 `localStorage`**（`nikki_theme` / `nikki_look` / `nikki_lp_theme` / `nikki_role` / `nikki_lang`），站点不收集、不上传任何用户数据。

## 目录结构

```
content/                  教程/开发者数据 canonical source
  tutorial.json            9 模块 / 36 页 / 48 张图（入口下架，资产保留）
  dev-docs.json            6 板块 / 2 子分类 / 22 篇（3.0 文档集）
Meow Star Map 官网.html   单文件交付源（数据块由 build_content.py 注入）
site/                     多文件线上版（外壳 + 按需加载的数据/图片 + 语言包外置 data/i18n.<lang>.js）
locales/                  六语译文（唯一编辑入口：ui.{en,fr,es,ru,ar}.json + tutorial.en.json + ui.zh.json 键表快照）
  INVENTORY.md            资源清单、加载机制与 R66 变更说明
perf/                     构建工具链
README.md                 本文件
CHANGELOG.md              基线 / 版本变化记录
LICENSE                   授权（MIT）
CONTRIBUTING.md           贡献指引
SECURITY.md               安全问题披露指引
CODE_OF_CONDUCT.md        行为准则
.github/                  Issue / PR 模板
```

## 第三方资产与授权

站点内嵌了以下第三方资产，**各自保留其原许可证**（依据源文件内注释）：

| 资产 | 来源 | 许可证 |
|------|------|--------|
| GSAP 3.13.0（核心 + ScrollTrigger） | GreenSock | [GreenSock Standard License](https://gsap.com/standard-license) |
| i18next 23.16.8（UMD 内嵌） | i18next（unpkg `i18next@23.16.8`） | MIT |
| Inter v4.1 可变字体（base64 内嵌） | rsms/inter | SIL OFL 1.1 |
| Noto Sans SC 可变字体子集（base64 内嵌） | google/fonts（ofl/notosanssc） | SIL OFL 1.1 |
| Feather v4.29.2 图标（内联 SVG） | feathericons.com | MIT |
| 网盘图标图形 | [Arcticons](https://github.com/Donnnno/Arcticons) | CC BY-SA 4.0（本表即署名；图形副本以相同许可提供） |
| QQ / 微信 / 抖音图标字形 | [Simple Icons](https://github.com/simple-icons/simple-icons)（tencentqq / wechat / tiktok，路径经逐字比对核实） | CC0 1.0（图标公有领域；品牌商标归原权利方，使用时须尊重） |
| GitHub 图标 | [Octicons](https://github.com/primer/octicons) mark-github-16 | MIT |

本项目自身代码采用 [MIT](LICENSE) 许可证（版权行 QianQianLuLu1，经项目所有者确认）。第三方资产的许可证不受本项目 LICENSE 覆盖；再分发时请保留 Arcticons 图形的署名与 CC BY-SA 4.0 许可声明。

## 贡献与联系

- 贡献方式见 [CONTRIBUTING.md](CONTRIBUTING.md)；安全问题见 [SECURITY.md](SECURITY.md)；协作请遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。
- 译文改动见 [`locales/README.md`](locales/README.md)。
- 问题反馈：按 `.github/` 内 Issue 模板提交；也可经站内「关于」板块的社交入口（QQ 群 / 微信 / 抖音）联系。
- 维护者：[QianQianLuLu1](https://github.com/QianQianLuLu1)（GitHub 主页）；安全问题请走 [SECURITY.md](SECURITY.md) 的私下披露渠道。
