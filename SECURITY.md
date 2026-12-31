# 安全政策

## 私下报告官网安全问题

发现页面注入、下载链接被篡改、内嵌资源异常等问题时，请避免在公开 Issue、评论或群聊中披露细节。

1. 若本仓库的 Security 页面提供 “Report a vulnerability”，请使用 [GitHub 私密漏洞报告](https://github.com/QianQianLuLu1/MeowStarMap-Official-Website/security/advisories/new)。
2. 若该入口不可用，可通过官网「关于」中的微信联系维护者，或在 QQ 群询问私下联系方式。确认接收方身份后再发送详情。
3. 请说明受影响的页面地址或路由、浏览器及版本、复现步骤和可能的影响。附截图或日志前请遮盖个人信息、令牌和凭据。

维护者会审查报告并处理已确认的问题，本项目不承诺具体响应时限。桌面软件 MeowStarMap 的安全问题请按[软件仓库](https://github.com/QianQianLuLu1/MeowStarMap)说明报告。

## 资源与网络访问

官网是静态站点，没有自建登录、鉴权或文件上传接口。图库与插件演示使用随站示例数据，无需访问访客的照片或设备。

- [单文件版](Meow%20Star%20Map%20官网.html)内嵌主站样式、字体、图标、示例图、内容数据、语言包和 Mermaid 运行时。周年庆是单独的页面。
- [部署版](site/README.md)将样式、WOFF2 字体、导览图、微信二维码、开发者文档、Mermaid 和五个外语界面包拆成同源文件，浏览器按需加载。主页面保留中文默认文案、FAQ 数据及主要交互脚本。历史教程数据、截图与教程英文包仍单独存放，教程入口已下架。
- 两个版本的主页面都会尝试加载百度统计脚本 `hm.baidu.com/hm.js`。通过 `file:` 打开或主机名为 `localhost`、`127.0.0.1`、`[::1]` 时跳过统计。使用局域网 IP 地址预览时仍会尝试加载统计。
- 下载、源码和插件链接会跳转到 AtomGit、第三方网盘、GitHub 或插件市场等外部服务。点击复制提取码时，页面尝试写入剪贴板，权限不足时可手动复制。

## 浏览器存储

主站使用 `localStorage` 记录主题、外观、背景动效、首页配色、身份选择和语言偏好，对应 `nikki_theme`、`nikki_look`、`nikki_flow`、`nikki_lp_theme`、`nikki_role`、`nikki_lang`。身份选择用于切换视图，不涉及账号登录。

主站在浏览器历史记录中保存 `msmEntry` 序号。当前页面在内存中保留最多 80 条阅读记录，包含阅读位置、展开项和文档筛选，刷新后清空。[周年庆页](site/anniversary.html)另用 `localStorage` 的 `birthday.music` 记忆音乐开关，用 `sessionStorage` 的 `sjNav` 临时传递转场颜色。
