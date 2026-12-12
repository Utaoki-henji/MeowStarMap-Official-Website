# Changelog

本文件记录 Meow Star Map 官网的基线变化。格式参考 Keep a Changelog；项目使用固定 R 编号，不使用 SemVer。仓库当前无版本 tag，因此首条以日期 + R 基线记录。

## [Unreleased]

### Added
- 资源下载面板与下载与支持页新增「本地下载」直链（`https://meow.qianqianlulu.cn/MeowStarMap-Installer-3.0.0.exe`），六语译文同步。
- 下载与支持页「获取安装包」旁新增官网同款下载按钮（下拉含本地直链与三网盘）；版本文案更新为 3.0.0。
- 主页页脚「推荐」改为「友链」，新增插件平台与暖立方两个入口。

### Changed
- 全站文案按 3.0 更新：插件生态与 8 款官方插件、4 种图库视图、6 项内置管理；编辑/查重/分享/备份/共鸣录标注「规划中」，语言与主题口径改为中文界面 + 日夜双主题。
- 开发者文档重写为 3.0 文档集（5 板块 / 2 子分类 / 17 篇 / 9797 字），替换原 2.x 的 12 板块 / 104 篇；导航、统计与快捷入口同步。
- 多文件版首屏阻塞更新为 `site/index.html` 555,703 B + `site/assets/site.css` 906,653 B = 1,462,356 B（1.39 MiB）；单文件版 23,195,629 B（22.12 MiB）。

### Removed
- 下载与支持页移除「获取安装包」横幅卡片及其下拉按钮，下载入口统一由下方 GitHub Releases 与「资源下载」卡片承担。
- 用户教程入口暂时下架（`#/tutorial`、`#/all`、`#/mX` 旧链接重定向 `#/`），顶栏搜索框与「连续阅读」一并移除，教程数据不再预取；教程数据与 48 张截图仍随产物保留。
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
