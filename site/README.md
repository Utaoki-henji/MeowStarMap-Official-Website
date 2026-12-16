# site/ — Meow Star Map 多文件版站点

`perf/tools/build_site.py` 从根目录的 `Meow Star Map 官网.html`（无损 WebP + 六语词典版）生成。
用于**线上部署**：落地页只加载约 1.38 MiB 的 shell（`index.html` + `assets/site.css`），教程图片与开发者文档按需加载。

> 根目录的单文件版仍保留为「离线双击」交付形态；`site/` 是同一份站点的网络优化版。

## 体积（2026-12-15 R66 实测）

| 文件 | 原始 | gzip -9 | 加载时机 |
|---|---|---|---|
| `index.html` | 426,761 B（416.8 KiB） | 158,232 | 首屏阻塞 |
| `assets/site.css` | 907,721 B（886.4 KiB） | 576,128 | 首屏阻塞（与 index 并行，可独立缓存） |
| `data/i18n.en.js` | 19,731 B | 6,608 | 非中文首屏必取（工作区英文兜底） |
| `data/i18n.{fr,es,ru,ar}.js` | 17,407 / 16,955 / 24,401 / 20,117 B | 5,814 / 5,544 / 6,536 / 5,894 | 仅当前语种首屏取；其余语种在语言菜单打开时预取 |
| `data/i18n.tut-en.js` | 48,121 B | 14,133 | 教程路由（入口已下架，落地页不请求） |
| `data/tutorial.js` | 66,743 B（65.2 KiB） | 17,015 | 教程路由（入口已下架，落地页不请求） |
| `data/dev-docs.js` | 83,512 B（81.6 KiB） | — | 首次进入 `#/dev` |
| `assets/shots/*.webp`（48 张） | 15,991,294 B | — | 每页 1–3 张，`loading="lazy"` |
| `assets/about-wx.jpg` | 238,007 B（232.4 KiB） | 199,337 | 打开「关于 → 微信」时懒加载 |

首屏阻塞（本地 HTTP、无压缩）：`index.html` + `assets/site.css` = **1,334,482 B（1.27 MiB）**。
中文首屏不再下载任何语言包；其它语种另取 en + 本语种两包（fr 1,371,620 B / es 1,371,168 B /
ar 1,374,330 B / ru 1,378,614 B）。R64 基线是 1,473,090 B（六语全内联），R66 中文口径 **-138,608 B（-9.4%）**，
`index.html` 单项 **-140,233 B（-24.7%）**。
原单文件版仍是 23,260,283 B（22.18 MiB），与首屏口径相差约 17×。

## 运行

HTTP（推荐，方便开压缩与缓存）：

```bash
cd site
python -m http.server 8080
# http://localhost:8080/
```

`file://` 也可直接双击 `index.html`：字体与图标内联，教程/开发者数据用 classic script
加载，不触发 CORS。

## 部署建议

- 开 gzip 或 brotli：首屏阻塞 1,334,482 B → gzip-9 734,360 B（约 0.70 MiB），其中 `index.html` 单项 158,232 B。
- 缓存：`assets/shots/*` 内容随截图更新，`assets/site.css` 内容随样式更新；文件名均未带内容哈希，部署时应让 `index.html` 与 `assets/site.css` 同步失效。`data/*` 建议较短缓存或 `no-cache`；`data/i18n.*.js` 随译文更新，同样按 `no-cache` 处理最稳。
- 服务器需要能返回 `.webp` 的正确 MIME（`image/webp`）；字体与图标以 `data:` 内联，无独立 `.woff2` 请求。
- `.nojekyll` 已放置：GitHub Pages 部署时不会走 Jekyll 处理。

## 结构

```
site/
  index.html            单页应用 shell（CSS 外链 assets/site.css；JS/字体/图标内联，六语词典外置）
  assets/site.css       全站样式（字体子集与图标仍以 data: 内联）
  data/i18n.<lang>.js   window.__I18NPACKS['<lang>'] = {...}  六语词典 + 教程英文包（R66 外置）
  data/tutorial.js      window.__TUT__ = {...}   教程数据（图片为相对路径）
  data/dev-docs.js      window.__DEV__  = {...}  开发者文档
  assets/shots/*.webp   48 张 1400×900 截图（无损 WebP，逐像素等同原 PNG）
  assets/about-wx.jpg   关于板块微信二维码
  anniversary.html      两周年庆独立静态页（手工放置；单文件自包含，已移除原 dist 的 file:// 重定向）
  README.md             本文件
  .nojekyll
```

> `anniversary.html` 是手工放置的独立静态页（8.14 MiB，资产全部内联），**不由** `build_site.py` 生成、也不会被重建覆盖。首页入口按钮在单文件源里写 `site/anniversary.html`（仓库根 `file://` 可直接点），`build_site.py` 在步骤 11.1 把它改写为同级 `anniversary.html`。

在仓库根目录重新生成：`python perf/tools/build_site.py`（数据、CSS、图片、图标、词典均由单文件版重建）。
若改动了译文，**先**跑 `python perf/tools/build_i18n.py --write` 注入单文件，**再**跑本脚本，否则 `site/` 会缺词典。
