# Meow Star Map 官网部署版

`site/` 是已生成并纳入版本管理的静态站点。部署时将目录内容放到网站根目录，保留 `assets/` 和 `data/` 的相对路径。[自动部署说明](../README.md#部署)列出了工作流触发条件、FTPS 配置和同步范围。

## 预览与构建

在仓库根目录启动静态服务器，打开[首页](http://localhost:8080/)或[交互导览](http://localhost:8080/#/features)。

```bash
python -m http.server 8080 --bind localhost --directory site
```

主站在 `file:`、`localhost`、`127.0.0.1` 和 `[::1]` 下跳过百度统计。也可以直接打开仓库根目录的 `Meow Star Map 官网.html` 离线浏览主站。若要从单文件版进入周年庆，请一同保留 `site/anniversary.html`。

- 修改产品资料、FAQ、开发文档或教程后，按[构建顺序](../README.md#构建与回归工具链)将数据注入单文件并校验。中文默认文案或外语译文有变化时，参照[翻译流程](../locales/README.md)同步词典。
- 运行 `python perf/tools/build_site.py` 更新部署版。生成器会覆盖首页、样式、拆出的资源和数据文件，并写入空的 `.nojekyll`。
- 本说明和 [anniversary.html](anniversary.html) 独立维护。构建时，首页中的周年庆链接从 `site/anniversary.html` 改为同目录的 `anniversary.html`。单独修改这两份手工维护的文件无需重建，但推送到 `main` 仍会触发部署。

## 资源大小

`index.html` 与 `assets/site.css` 共 **953,207 B（0.91 MiB）**，分别使用 gzip -9 压缩后合计 **307,932 B**。这两项不含字体、图片和独立脚本。下表按构建产物的文件字节数统计，浏览器会按语言、屏幕尺寸、字形和当前路由选择资源。

| 路径 | 原始大小 B | gzip -9 B | 用途与加载时机 |
| --- | ---: | ---: | --- |
| `index.html` | 581,693 | 210,609 | 首页文档，含导航、导览逻辑、中文文案和 FAQ |
| `assets/site.css` | 371,514 | 97,323 | 全站样式和图标，可独立缓存 |
| `assets/fonts/*.woff2`（4 个文件） | 507,796 | — | 按页面字形请求 Inter 和 Noto Sans SC 子集 |
| `assets/tour/*.webp`（37 个文件） | 1,769,484 | — | 首屏优先加载画廊截图及应用图标，其余按需取图 |
| `data/i18n.en.js` | 41,437 | 14,642 | 英文界面和工作区的英文回退 |
| `data/i18n.fr.js` | 40,919 | 14,076 | 法语界面 |
| `data/i18n.es.js` | 39,621 | 13,574 | 西班牙语界面 |
| `data/i18n.ru.js` | 57,348 | 16,160 | 俄语界面 |
| `data/i18n.ar.js` | 51,521 | 14,920 | 阿拉伯语界面 |
| `data/dev-docs.js` | 106,544 | 37,750 | 进入开发者工作区时加载，也会在鼠标移到开发者链接上时预取 |
| `assets/mermaid.min.js` | 2,757,867 | 790,164 | 首次打开含流程图的文档 doc004、doc005 或 doc006 |
| `faq.html` | 86,815 | 25,111 | 独立访问的静态问答页，含依据与结构化数据 |
| `llms.txt` | 16,244 | 6,538 | 产品定位、版本边界、插件清单及问答链接 |
| `assets/about-wx.jpg` | 238,007 | — | 关于板块的企业微信二维码，使用浏览器原生懒加载 |
| `data/tutorial.js` | 66,743 | 17,015 | 历史教程，入口已下架 |
| `data/i18n.tut-en.js` | 48,121 | 14,133 | 历史教程英文包 |
| `assets/shots/*.webp`（48 个文件） | 15,991,294 | — | 历史教程截图，不在导览中请求 |
| `anniversary.html` | 8,151,864 | 5,721,374 | 独立周年庆页面，手工维护 |

- 中文首页跳过外语包。英文只取 `en`，法、西、俄、阿另取当前语言包。打开语言菜单时预取其余界面词典。
- 3.0 导览共 19 张主图与 18 张预览图。R78 补入首页、扫描、录屏、操作历史、插件管理、日间与夜间外观、安装进度和卸载确认共 9 张截图，各附一张预览图。支持多尺寸的截图通过 `srcset` 和 `sizes` 选图，放大时读取完整版本。详见[功能与版本依据](../README.md#功能与版本依据)。
- 首页沿用单文件中的 Open Graph 和 JSON-LD。生成器补充 canonical、`llms.txt` 的备用链接和无脚本摘要，生成[静态 FAQ](faq.html)、[产品摘要](llms.txt)、[抓取规则](robots.txt)与[站点地图](sitemap.xml)。FAQ 页脚的生成日期和站点地图的 `lastmod` 使用构建当天的日期。

## 部署检查

1. 为 HTML、CSS、JS 和文本文件开启 gzip 或 Brotli。确保 WebP 和 WOFF2 的 MIME 类型分别是 `image/webp` 和 `font/woff2`。保留[字体许可证](assets/fonts/OFL.txt)。
2. 静态文件名没有内容哈希。更新时让首页、样式、图片、字体和 `data/` 同步生效，使用 ETag 或 Last-Modified 配合缓存重验证。部署后核对同大小文件是否实际更新。
3. 检查首页和 `#/download` 的 [AtomGit 发布页](https://atomgit.com/gcw_UrA9sdDn/MeowStarMap/releases)、迅雷、百度和移动云盘入口。确认正式版名称和安装包文件名一致。
4. 直接打开[日夜对比](http://localhost:8080/#/features@topic-contrast)与[插件权限](http://localhost:8080/#/features@topic-auth)，确认演示已切换到目标状态。点 `net.listen` 后应定位到权限表对应行。按版本分别查看 12 月 20 日的[构建预览](http://localhost:8080/#/features@release-build)与 12 月 27 日的[主分支进展](http://localhost:8080/#/features@release-dev)。
5. 打开周年庆、静态 FAQ 和开发者文档，确认首次进入流程图文档时能加载 Mermaid。键盘、触摸、减少动态效果和连续操作的复测方式见[贡献指南](../CONTRIBUTING.md)。
