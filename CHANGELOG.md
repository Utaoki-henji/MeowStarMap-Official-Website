# Changelog

本文件记录 Meow Star Map 官网的基线变化。格式参考 Keep a Changelog；项目使用固定 R 编号，不使用 SemVer。仓库当前无版本 tag，因此首条以日期 + R 基线记录。

## [Unreleased]

### Added
- 新增 `locales/INVENTORY.md`：六语资源清单、加载机制、R66 变更与体积/测试数据。
- 新增 `perf/tools/test_i18n.mjs`：零依赖（直接驱动本机 Chrome CDP）的六语全场景回归，覆盖首帧语言、语言切换、工作区回落、RTL、TN 复数与三档布局。
- 新增 `I18N-BOOT` 首帧引导块与 `html[data-i18n-boot]` 可见性保护：非中文首访在首帧前取到语言包，避免先出中文再跳译文。
- 多文件版新增 `site/data/i18n.<lang>.js`（六语词典 + 教程英文包外置）与 `__i18nLoadPack()` 按需加载入口、`prefetch()` 菜单预取。
- 资源下载面板与下载与支持页新增「本地下载」直链（`https://meow.qianqianlu.cn/MeowStarMap-Installer-3.0.0.exe`），六语译文同步。
- 下载与支持页「获取安装包」旁新增官网同款下载按钮（下拉含本地直链与三网盘）；版本文案更新为 3.0.0。
- 主页页脚「推荐」改为「友链」，新增插件平台与暖立方两个入口。
- 新增 R64-SPATIAL 动效层与 R64-SPATIAL-UI 引擎：顶栏视觉风格、语言、下载、QQ / 微信、窄屏配色浮层与移动端抽屉统一改为「触发元素矩形 → 目标完整尺寸」的锚点缩放，关闭反向缩回原触发元素；页面跳转以被点击的导航链接 / 卡片为缩放原点，浏览器前进后退按历史方向边缘滑入。

### Changed
- 六语词典改为按需加载：`site/index.html` 由 566,994 B 降至 426,761 B（-24.7%），中文首屏不再取任何语言包，其它语种只取 en + 本语种；首屏阻塞 1,473,090 B → 1,334,482 B（1.27 MiB）。
- `build_i18n.py --check` 新增同名重复键、插值集合 parity、中文残留 WARN、TN 复数后缀放行与完整度输出；数据行长度基线对齐当前 canonical content。
- 补 12 条 TN 复数键（`dev.docsCount` / `dev.catsTip` / `dev.countPages` / `dev.countGroups` / `dev.countDocs` / `tut.allTip`），修复英文工作区「3 篇文档 →」回落中文默认值的问题。
- 阿拉伯语身份门修复：RTL 镜像层的 `#app` 侧栏内边距不再盖掉全幅 `padding:0`（360px 下曾整体左移 122px）；`hashchange` 后 `fixDir()` 延后一拍，修复经 hash 进入工作区视图时 `#app` 漏加 `dir="ltr"`。
- 长文本韧性：`#app` 标题允许超长单词断行、导航主题圆钮不再被长语种文案挤扁（360px 下曾仅剩 5px）。
- `pg.dl.o1.d` 五语补拉丁作者名（`Xianlu (纤璐不会玩摄影)`），与「作者名 → Xianlu」口径一致。
- 顶栏「视觉风格」由三态收为两态：外观状态只保留 `color`（彩色氛围）与 `plain`（极简全白），`color` 成为默认外观；`html[data-look]` 首帧引导、`nikki_look` 持久化迁移与外观菜单色点同步收敛，旧值 `neutral` 自动回落为 `color`。
- 全站文案按 3.0 更新：插件生态与 8 款官方插件、4 种图库视图、6 项内置管理；编辑/查重/分享/备份/共鸣录标注「规划中」，语言与主题口径改为中文界面 + 日夜双主题。
- 开发者文档重写为 3.0 文档集（5 板块 / 2 子分类 / 17 篇 / 9797 字），替换原 2.x 的 12 板块 / 104 篇；导航、统计与快捷入口同步。
- 动效参数对齐 iOS 原生：打开 340ms / 关闭 320ms，曲线统一 `ease-out-cubic`（`cubic-bezier(.215,.61,.355,1)`）；浮层与抽屉支持手势拖拽，位移 + 缩放 + 透明度实时跟随，松手按 88px 位移或 0.6px/ms 速度判定收起/回弹。
- 主题按钮改为新旧图标在按钮原位交叉缩放；语言切换后整页重渲同样从语言按钮锚点展开，避免内容凭空替换。
- 路由切换期间临时关闭 `html` 平滑滚动，并用文档坐标 + `offsetTop/Left` 链计算锚点原点，消除回顶滚动造成的位置漂移。
- 多文件版首屏阻塞更新为 `site/index.html` 426,761 B + `site/assets/site.css` 907,721 B = 1,334,482 B（1.27 MiB）；单文件版 23,260,283 B（22.18 MiB）。

### Removed
- 删除失效键 `nav.dlBtn`（源码无消费者，六包同步移除），键表 362 → 361。
- 删除 `<title>` 上的静态 `data-i18n="doc.title|…"`（标题由 `render()` 按视图以 `title.*` 接管，静态键会在切换语言时把标题刷成 BI 英文兜底）。
- 顶栏「视觉风格」移除「中性黑白」选项：删除 `neutral` 外观状态、`html[data-look="neutral"]` 全部样式规则、菜单色点 `.look-sw-neutral` 与六语 `look.neutral.n` / `look.neutral.d` 词条，菜单仅保留「彩色氛围」「极简全白」两项。
- 下载与支持页移除「获取安装包」横幅卡片及其下拉按钮，下载入口统一由下方 GitHub Releases 与「资源下载」卡片承担。
- 用户教程入口暂时下架（`#/tutorial`、`#/all`、`#/mX` 旧链接重定向 `#/`），顶栏搜索框与「连续阅读」一并移除，教程数据不再预取；教程数据与 48 张截图仍随产物保留。
- 移除无空间锚点的入场动画：`viewIn`、`cardIn`、`dropIn`、`aboutPopIn`、`lpRise`、`lpMenuIn`；`R28-UI`（资源下载 GSAP FLIP）与 `R31B-UI`（关于面板 Fluid Morph）退役，统一并入 R64，`prefers-reduced-motion` 下全部瞬时切换。
- 移除 `tests/` 探针、基线、截图归档，`perf/reports/`，以及 `perf/tools/` 下的对比/冒烟/实测脚本，删除 `AGENTS.md`，并清理 README / CONTRIBUTING / Issue 与 PR 模板中的探针与流程约束说明。

### Documentation
- 新增 `CHANGELOG.md`，建立 R59 基线入口。
- 校正 Markdown 中的 Python 3.12/3.13 直跑限制、R 编号、源码锚点、CSS 外置与体积口径。

## [R60] - 2026-11-28

### Added
- 主页页脚新增“推荐”“鸣谢”两栏；推荐包含 FlashGaze、暖暖照相馆、NikkiSync 三个出站链接，鸣谢包含篝火计划、共创计划、星火计划三个纯文本条目。
- 产品、支持、资源分别补充开始使用、问题反馈、开发者文档入口。
- 新增 `tests/r60_footer_check.py`，覆盖主页五栏与产品二级页原页脚回归。
- Noto Sans SC 子集新增“篝”“馆”，码位数由 1460 增至 1462。

### Changed
- 主页页脚桌面五列，≤640px 保持两列且末栏通栏；产品二级页继续使用原三栏、两条目页脚。
- 营销侧 i18n 键由 360 增至 369，新增页脚文案覆盖 zh/en/fr/es/ru/ar。

## [R59] - 2026-11-27

基线：`f3bc8323b9cabd0530f292499b2a1101e9054d8a`（`main`，与 `origin/main` 同步）。

### Added
- R57：页脚增加 ICP 备案号链接。
- R58：新增 landing 背景流光装饰层 `#r58-flow`。

### Changed
- R56：`site/` 样式从 `index.html` 内联 `<style>` 外置为同源 `assets/site.css`；字体与图标仍以 `data:` 内联。
- R59：将 R58 流光、R61 卡片材质、R62 玻璃模糊统一限制在 `html[data-look="color"]`；neutral/plain 保持原样。
- Windows CRLF 工作树口径：首屏阻塞 `index.html` + `site.css` = 1,425,226 B（1.36 MiB）；计入空闲预取 `tutorial.js` 后为 1,494,677 B（1.43 MiB）。

### Notes
- R61/R62 是 R59 合并前的实现子层标记，仍保留在源码中，不代表独立发版基线。
- 本条为 Git 历史与当前工作树重建的基线记录，不表示已经创建 Git tag 或发布 GitHub Release。
