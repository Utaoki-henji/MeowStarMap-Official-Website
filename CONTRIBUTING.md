# 贡献指引

本站以单文件 HTML 为站点源，同时维护 `locales/`、`perf/` 和生成的多文件版 `site/`；一次改动可能涉及多个文件。

## 编辑方式

- 定位编辑目标用 **grep 锚点**（如 `grep -n "R37:BEGIN"`），不要依赖绝对行号——行号随每轮增量漂移；grep 巨型数据行时截断输出（如 `cut -c`）。
- 巨型数据行（`#tut-data`、`#dev-data`、`#i18n-*`）由脚本生成：改 `content/*.json` 或 `locales/*.json` 后重新注入，不直接编辑数据块。
- 新增中文文案后，如涉及字体子集，按 `perf/tools/` 内工具重新子集化 Noto Sans SC；西文/西里尔/阿拉伯文超出 Inter 子集时回落系统字体。
- HTML 注释内不要出现连续双连字符（`--`），避免 W3C 解析问题。

## 数据与译文

```bash
pip install -r perf/requirements.txt
python perf/tools/build_content.py --write    # 注入 content/*.json 到单文件
python perf/tools/build_i18n.py --extract     # 正文默认文案有改动时刷新键表
python perf/tools/build_i18n.py --check       # 校验译文与锚点
python perf/tools/build_i18n.py --write       # 注入六语词典
```

译文只改 `locales/*.json`，流程见 [locales/README.md](locales/README.md)。

## 生成多文件版

```bash
python perf/tools/build_site.py               # 由单文件生成 site/
```

`site/` 生成后与源文件一起提交；推送到 `main` 且命中 `site/` 时会自动部署（见 [README](README.md)「部署」）。

## 报告问题与提交改动

- 托管仓库：<https://github.com/QianQianLuLu1/MeowStarMap-Official-Website>。按 `.github/` 内 Issue / PR 模板提交；也可经软件仓库 [Issues](https://github.com/QianQianLuLu1/MeowStarMap/issues) 或站内「关于」板块社交入口反馈。
- 报告站点问题时附：路由 hash、浏览器/引擎与版本、视口宽度、主题态（明暗 / 中性-彩色-极简 / landing 配色）、界面语言（zh/en/fr/es/ru/ar）、控制台报错。
