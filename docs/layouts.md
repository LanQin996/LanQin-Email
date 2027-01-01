# React 主题管理

## 更换自己的邮箱主题

1. 登录邮箱，点击设置齿轮进入「个人中心」`/profile`，在「账户资料 → 界面设置 → 邮箱主题」中选择。可跟随站点默认，也可指定四款内置主题之一或超级管理员已开放的签名前台包。
2. 点击「保存主题」。先保存草稿或未提交的表单，再重新加载。**下次重载才生效**，仅改变本账号登录后的邮箱和个人中心，不影响登录页、注册页、后台、站点默认或其他用户。
3. 想重新跟随管理员的调整，选择「跟随站点默认」并保存。指定「经典」则始终使用经典，不等于跟随默认。所选包被撤销开放、卸载或无法通过验签时，个人选择不可用，改为跟随站点默认。

## 管理站点默认主题

进入 **系统管理 → 系统设置 → 外观与主题 → 主题中心**。这里管理的是网站界面，不是发给收件人的邮件模板。需要开发新主题，请看 [React 开发指南](themes.md) 或 [English guide](themes.en.md)。

1. 在「用户前台」或「管理后台」选择主题卡片。标题旁的标记显示已保存的主题和版本，卡片高亮表示待预览或应用的选择。
2. 点击「预览主题」，切换页面、手机尺寸和深浅色。关闭预览不会写入配置。
3. 点击「应用主题」只更新当前区域。两侧选中相同主题时，可点「同时应用到前后台」。只具备设置查看权限时可以预览，不能保存。
4. 用跟随站点默认的账号在新标签页打开邮箱，或重新打开后台验证。已有页面保留进入时的布局；若要刷新，请先保存草稿和表单。

## 发件人头像

超级管理员在 **系统管理 → 系统设置 → 外观与主题 → 发件人头像** 中管理。只有发件域和签名匹配并通过本地 DKIM 校验的邮件才会使用品牌图标。依次选择精确域名的自定义图标、内置图标、已缓存的网站图标，最后显示首字母。关闭「显示品牌头像」不会删除已上传的图标。首字母配色可单独关闭。

- 自定义图标：填写实际发件域名（例如 `news.example.org`，不含协议、路径、通配符或邮箱地址）。最多 48 个，每个不超过 256 KB。支持静态 SVG、PNG、ICO、WebP、JPEG，统一转换为 64×64 PNG。品牌名称仅供后台管理，不改写发件人名称。删除自定义项后恢复默认选择。
- 自动获取默认关闭。开启后，服务器仅向符合要求的发件域发送 HTTPS 请求，依次尝试 `/favicon.ico`、`/favicon.png`、`/favicon.svg` 和 `/apple-touch-icon.png`，不提交邮箱地址和正文。对方仍可看到服务器 IP 和访问时间。网站图标带地球标记，不代表官方认证。部分公共邮箱域名不支持自动获取或自定义。
- 获取在后台进行，刷新收件箱后可看到结果。成功默认缓存 30 天，失败默认 24 小时内不重试；到期后下次使用时重新获取。每个 API 实例最多保留 128 条记录，存放在数据目录的 `sender-icon-cache.json`。清空缓存不删除自定义图标。若要停止外连，先关闭自动获取并保存；多实例部署需分别清理本地缓存。
- 历史邮件会根据已保存的品牌头像策略在后台分批补验；超级管理员可查看进度、暂停、继续或重新识别。正常退出/重启保留进度；每批最多处理 8 条记录、最多执行一次 DNS 验签，仅从配置的 Maildir 读取不超过 8 MiB 的原件，优先处理当前打开的邮件。仅补充本地 DKIM 验签标记，不重导邮件、不改变文件夹或已读状态；历史认证头不作为可信证明；可检测的临时 DNS 失败每轮最多自动再试一次。原件缺失、外部 IMAP 已重建的无签名副本、签名失败或密钥轮换时仍显示首字母。远程 IMAP 仅有摘要时无法验签，打开原文后才能判断。关闭品牌头像停止补验；网站图标外连仍遵守独立的自动获取设置。

## 内置主题

- **经典**：前台可调宽度的分栏和后台侧栏，也是其他主题缺省组件的来源。
- **工作台**：前台常用文件夹上移，后台采用顶部导航。
- **极简收件箱**：仅前台。图标导航、首字头像、手机底部操作栏。
- **墨笺**：原生 React 示例，覆盖登录框架、阅读分栏、邮件行、正文与附件区域和后台概览，其余使用经典组件。

主题中心按区域列出支持该区域的内置主题和可信安装包。预览提供合成数据，但主题代码仍以应用权限运行，务必先审查。站点品牌、邮件模板和个人深浅色偏好独立于主题。

## 主题市场

进入「系统设置 → 外观与主题 → 主题中心 → 主题市场」。可按官方、社区、已安装或可更新筛选，也可搜索名称、作者、仓库和版本。两款官方主题均为 1.0.0：**纸序**（Folio，`folio`，前后台）和 **青屿**（Grove，`grove`，仅前台）。

1. **浏览与预览**：有设置查看权限即可预览官方主题，不写入配置。每款官方主题列出当前 API 随附并校验的最新版本。首次浏览、预览和安装均无需联网或配置外部公钥。社区主题须先安装才能预览。
2. **安装与切换**：仅超级管理员可安装。新旧版本并存，不改变站点默认，也不自动开放给用户。升级或回退时，在对应区域选中目标版本并点击「应用主题」；如需开放个人选择，按版本单独授权。
3. **检查官方更新**：仅超级管理员可主动联网检查。系统只比较固定公开仓库最新正式版的附件文件名，不下载或执行远端主题代码。若线上版本更高，先升级服务端获取新的可信目录，再安装并手动应用。

<a id="community-catalog"></a>

## 同步社区目录

1. 点击「投稿主题」可申请上架。[独立模板](https://github.com/LanQin996/LanQin-Email-Theme-Starter)提供 React 预览与发布工作流。[市场仓库](https://github.com/LanQin996/LanQin-Email-Themes)受理[投稿](https://github.com/LanQin996/LanQin-Email-Themes/issues/new?template=submit-theme.yml)、[更新](https://github.com/LanQin996/LanQin-Email-Themes/issues/new?template=update-theme.yml)与[非敏感反馈](https://github.com/LanQin996/LanQin-Email-Themes/issues/new?template=report-theme.yml)。漏洞或密钥泄露走[私密通道](https://github.com/LanQin996/LanQin-Email-Themes/blob/main/SECURITY.md)。
2. 默认信任官方市场签名公钥。只有超级管理员在「主题中心 → 主题市场」点击「同步社区目录」，系统才会从市场仓库最新正式 Release 获取 `index.json` 和 `index.sig`。打开页面、开启联网或检查官方更新都不会触发同步。[首版索引 market-1798461019](https://github.com/LanQin996/LanQin-Email-Themes/releases/tag/market-1798461019) 收录纸序与青屿，不是邮箱版本号。网络或验签失败时保留上一次有效目录；拒绝序号回退、替换已有版本或遗忘撤销记录。
3. 核对来源、版本、源码提交和许可证。社区包安装需联网，下载时核对附件 ID、ZIP 摘要、作者签名、安装 ID 和包内信息。审核按版本进行，安装不会自动应用或开放。预览也会以应用权限运行代码，不是沙箱。
4. 成功同步撤销记录后，服务端不再提供该社区安装 ID 的模块，清除其用户许可与偏好，受影响的站点默认布局恢复经典。已加载的页面无法远程收回，请保存草稿后关闭旧页面。手动信任的发布者及其安装包不由社区索引撤销。

### 联网开关与公钥

| 目标 | 操作与范围 |
| --- | --- |
| 暂停联网 | 超级管理员可在主题中心切换「允许主题市场和 GitHub 联网」。关闭后，服务端拒绝同步、检查官方更新、下载社区包、第三方 GitHub 查询和安装。新页面仍可用已验签缓存和已安装包；官方预览与离线安装、手动上传 ZIP、管理主题不受影响。 |
| 部署时锁定离线 | API 的 `LANQIN_THEME_MARKET_ENABLED` 默认 `true`，表示允许后台开关；`false` 或非法值强制关闭，优先于后台设置。解除锁定后检查后台开关，按需重新开启。 |
| 使用官方目录 | `LANQIN_THEME_CATALOG_PUBLIC_KEY` 未设置或留空时使用内置 Ed25519 公钥。官方公钥指纹（SPKI DER 的 SHA-256）：`41dc6bab8c5eda94d7324b9ad043613a10743da4c94c5ea1d424dd882da2d3f6`。 |
| 替换验签公钥 | `LANQIN_THEME_CATALOG_PUBLIC_KEY` 仅接受一个独立核验的 Ed25519 公钥（SPKI DER 的 Base64）。替换不改变官方市场仓库地址；格式错误时社区主题不可用，不会回退到官方公钥。不要填作者公钥或私钥。 |
| 禁用社区来源 | 显式设置 `LANQIN_THEME_CATALOG_PUBLIC_KEY=off`，禁用社区目录及已安装社区模块。留空会恢复官方信任，**不是禁用**。官方离线包、独立配置的 `LANQIN_THEME_PUBLIC_KEYS` 不受影响。 |

**断网不是撤销。** 目录和安装包保存在 `system_settings` 中，离线时无法获知新撤销。若需立即停用某个版本，先切换使用它的站点默认，撤销个人开放并卸载；若需停用全部社区模块，用 `off`。更改环境变量后重启 API 或重建对应容器，提醒用户重开页面。恢复联网后主动同步，核对目录序号和撤销结果。

## 安装签名包与开放个人选择

1. 按[开发指南](themes.md)生成签名 ZIP。通过独立渠道核对发布者的 Ed25519 公钥，在 API 环境设置 `LANQIN_THEME_PUBLIC_KEYS`（Base64 SPKI，多个用逗号分隔），重启 API 或重建容器。留空禁用第三方 ZIP，不影响官方市场。切勿配置私钥。
2. 仅超级管理员可在「安装与管理主题」上传签名 ZIP（最大 1 MiB），或输入 GitHub 公开仓库 `owner/repo` 和标签（留空取最新正式版），点「查询发布资源」→「下载并安装」。请选择发布者附加的 ZIP，不是源码归档。
3. **安装、应用为站点默认、允许个人选择是三件事。** 新安装的包默认不应用、不开放。设置管理员按权限选择站点默认；只有超级管理员可按安装 ID 开放或撤销支持前台的签名包。仅后台包不能开放；四款内置前台主题始终可选。
4. 不同版本可共存，按版本和短 ID 区分。撤销开放不改变站点默认；若要彻底停用，先把使用该包的前后台都切到旧包或经典，再撤销开放并由超级管理员卸载。卸载会清理该安装 ID 的开放许可。

### 用 GitHub Release 的墨笺附件试装

建议在隔离实例上操作。仅想使用墨笺时直接选内置版，无需安装或配置公钥。以下文件名中的 `<tag>` 包含前缀 `v`，例如 `v1.5.0`。

| 附件 | 用途 |
| --- | --- |
| `LanQin-React-Theme-Starter-<tag>.zip` | 带冻结锁文件的独立开发工程，不能上传安装。 |
| `LanQin-Theme-Ink-<tag>.zip` | 与内置墨笺同款的签名安装示例，用于验证在线安装。 |
| `LanQin-Theme-Ink-<tag>.pub` | 仅供该版本示例使用的 Ed25519 公钥（Base64 SPKI）。不自动信任，不是长期官方公钥。 |

1. 通过独立可信渠道核验公钥，不能仅凭它和 ZIP 出现在同一 Release 就信任。无法核验时不要安装。将核验后的公钥**内容**追加到 API 的 `LANQIN_THEME_PUBLIC_KEYS`，保留已有可信公钥，重启 API 或重建容器。
2. 在「安装与管理主题」填写本项目 GitHub 仓库的 `owner/repo` 和确切标签，查询并安装对应的墨笺 ZIP。不要选择开发包或 GitHub 源码包。
3. 不改站点默认，只为该安装包开启「允许用户选择」。用普通测试账号在个人中心选中带版本和短 ID 的墨笺，保存并重载，从邮箱进入个人中心。安装版与内置版外观相同，请核对短 ID，不要误选内置版。
4. 试用后恢复跟随站点默认，撤销开放，确认前后台均未使用再卸载。移除仅为试装追加的公钥并重启 API 或重建容器。

## 恢复与排查

| 情况 | 处理方式 |
| --- | --- |
| 只想临时使用经典 | 邮箱打开 `/?layout=classic`，个人中心打开 `/profile?layout=classic`，登录页打开 `/login?layout=classic`，后台打开 `/admin?section=settings&tab=appearance&layout=classic`。参数不写配置，也不绕过认证和权限。 |
| 想永久恢复 | 个人中心选择经典或跟随站点默认并保存；站点管理员可在对应区域点击「恢复经典主题」。去掉恢复参数，重新加载确认。 |
| 个人列表中缺少已安装的包 | 检查该版本是否支持前台、是否仍能验签、超级管理员是否对该安装 ID 开放。站点默认与个人可选列表互相独立。 |
| 找不到主题或显示经典 | 检查是否部署了包含该主题的 Web 构建、是否支持该区域。找不到 ID 时客户端会回退经典。首次配置请求失败或过慢时也可先核对请求，再刷新。 |
| 应用启动即报错 | 启动阶段的静态导入错误、全局 CSS 问题可能早于布局回退生效。回退到已验证的 Web 构建；如同时变更了接口，请使用匹配的 API。 |

### 升级和降级

- v1.5.0 静态导入个人中心，修复切换主题后进入 `/profile` 时旧的 `profile-*.js` 加载失败。旧标签页仍可能运行旧代码。保存工作后重载；若出现路由错误页，可重新加载、使用经典主题打开或返回首页。
- 升级前备份数据库和配置，保留数据卷。同步部署匹配的 Web、API 和代理配置。自定义代理或 CDN 应让 `index.html` 重新验证缓存，缺失的 `/assets/` 文件返回 404，`/profile` 等页面路由仍回退到 `index.html`。清理缓存的旧入口页，避免把 HTML 当作脚本返回。
- 降级到不支持市场或相应签名包的版本前，先将两侧站点默认改回目标版本支持的内置主题，撤销相关个人开放；需要保留的包和公钥另行备份。成套回退 Web、API 和代理配置，勿删除数据卷。重新升级后先核对联网策略和公钥，再同步撤销记录。详见[部署与回滚](docker-release-build.md#回滚)。

## 浏览器内部接口

- `GET /api/me/theme` 返回 `{themeId:string}`。空串表示跟随站点默认，原选择不可用时也返回空串。`POST /api/me/theme` 的请求体和返回值均为 `{themeId:string}`；提交 `{"themeId":""}` 恢复跟随。
- `GET /api/me/themes` 返回 `{items:InstalledTheme[]}`，只含显式开放的已验签前台包。客户端另列 `classic`、`workbench`、`minimal`、`ink`。选择安装包时提交其 `id`（`zip-` 开头），不是清单中的 `themeId`。
- `GET /api/me/themes/{id}` 只提供允许用户选择且已验签的前台模块。不要与后台模块接口 `GET /api/me/react-themes/{id}` 混用。
- `GET /api/admin/react-themes` 额外返回 `allowedIds:string[]`。仅超级管理员可向 `POST /api/admin/react-themes/{id}/availability` 提交 `{allowed:boolean}`，成功返回 `{"ok":true}`。

- `GET /api/public/settings`：主题相关字段只有 `frontLayoutId`，不返回后台主题 ID、源码或下载地址。
- `GET /api/me/site-layout`：向具有管理访问权限的已登录账号提供 `adminLayoutId`。
- `GET /api/admin/settings/layouts`：要求 `admin.settings.view`，返回两侧 ID。
- `POST /api/admin/settings/layouts`：要求 `admin.settings.update`，提交 `frontLayoutId`、`adminLayoutId` 中至少一项。未提供的一侧保持不变。使用 `system_settings` 的 `appearance.react-layouts` 记录。
- 站点标题与图标继续使用独立的 branding 和 favicon 接口。

这些是 Web 内部接口，不属于开放 API。内置主题随 Web 构建更新；签名 ZIP 由 `/api/admin/react-themes` 管理，设置中保存的是 `zip-` 开头的安装 ID。

### 主题市场接口

下列 GET 需要 `admin.settings.view`。POST 仅限超级管理员，均发送 `Content-Type: application/json`；除 `/remote` 外，请求体均为 `{}`。

| 接口 | 返回与含义 |
| --- | --- |
| `GET /api/admin/theme-market` | `items` 包含随 API 提供的官方主题和缓存的已审核社区版本，含安装与更新状态；只读本地数据。下方列出状态字段。 |
| `GET /api/admin/theme-market/{id}/module` | 仅限官方包的安装前预览。已安装的社区包使用 `GET /api/admin/react-themes/{id}` 预览。 |
| `POST /api/admin/theme-market/{id}/install` | 离线安装官方包或在线下载并验证指定社区版本，返回 `InstalledTheme`。 |
| `POST /api/admin/theme-market/check` | 在线检查结果 `{tag:string,catalogAvailable:boolean,updates:[{themeId:string,version:string}]}`；如果正式版缺少可比较的市场附件，`catalogAvailable` 为假，不将其判定为已是最新。不修改本地目录。 |
| `POST /api/admin/theme-market/sync` | 主动同步社区目录；成功返回 `{sequence:number}`。 |
| `POST /api/admin/theme-market/remote` | 严格要求 `{"enabled":true}` 或 `{"enabled":false}`，不接受其他字段。返回 `{remoteEnabled,remoteLocked}`。部署锁定时请求开启返回 403。 |

- `remoteEnabled:boolean` 是当前有效联网状态，`remoteLocked:boolean` 表示部署强制关闭。两者也由 `GET /api/admin/react-themes` 返回，该接口的 `configured` 仍只表示第三方发布者公钥配置状态。
- `catalogConfigured:boolean` 表示有有效市场公钥，不代表联网或已同步。`catalogSequence:number` 为缓存序号；`catalogKeySource` 为 `official`、`custom`、`disabled` 或 `invalid`。`catalogFingerprint:string` 为公钥 SPKI DER 的 SHA-256 小写十六进制，无有效公钥时为空字符串。
- `{id}` 是安装 ID（`zip-` 加 40 位小写十六进制字符），不是 `themeId`。安装项的可选标记 `official`、`community` 区分来源。
- 联网关闭时，服务端对 `/sync`、`/check`、社区包下载、`POST /api/admin/react-themes/releases` 和 `POST /api/admin/react-themes/github` 返回 403。
