# <img src="./apps/web/src/assets/lanqin.svg" width="32" height="32" alt=""> LanQin Email

[![English](https://img.shields.io/badge/English-README-blue)](./README.md)
[![简体中文](https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-README-green)](./README.zh-CN.md)

![Go](https://img.shields.io/badge/Go-1.27+-00ADD8?logo=go)
![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript)
![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker)
![Postfix](https://img.shields.io/badge/Postfix-5E3C2B?logo=maildotru)
![Dovecot](https://img.shields.io/badge/Dovecot-4B8BBE)
![Rspamd](https://img.shields.io/badge/Rspamd-FFD045)

LanQin Email 是一套可自托管的邮箱系统。前端使用 React 和 TypeScript，后端使用 Go，邮件服务由 Postfix、Dovecot 和 Rspamd 组成。默认使用 SQLite，也可选择 PostgreSQL 或 MySQL。

[快速开始](#快速开始) · [反垃圾](#反垃圾) · [部署指南](./deploy/README.md) · [React 主题](#react-主题) · [开放 API](./docs/API.md) · [加密备份](./docs/backup.md) · [开发与验证](#开发与验证)

交流群组：[Telegram 群组](https://t.me/+EhII7MSyi3QwNDQ5)

**仓库迁移**：项目现由 [LanQinTech/LanQin-Email](https://github.com/LanQinTech/LanQin-Email) 维护，旧 GitHub 链接会自动跳转。使用旧 HTTPS 地址的本地仓库可执行 `git remote set-url origin https://github.com/LanQinTech/LanQin-Email.git`。已部署的 Docker 实例无需改镜像名或覆盖 `.env`，升级前请[核对镜像标签](./deploy/README.md#ghcr-镜像权限)。

## 功能特性

- **公告管理**：超级管理员可新建草稿、预览、置顶或撤下公告。登录前仅展示明确公开的公告；发布时可选邮件通知，每个符合条件的账号一封。[投递与权限说明](./docs/API.md#site-announcements)
- **Webmail 客户端**：多邮箱切换、文件夹、邮件读写、草稿、定时发送、附件、搜索、标签、星标、移动/删除、已读/未读。
- **附件预览**：在浏览器中查看图片和多页 PDF，打开加密 PDF 时可直接输入密码。预览上限为 25 MB，超限或不支持的附件仍可下载，不发送给第三方预览服务。
- **发件人头像**：按通过 DKIM 验证的发件域匹配品牌图标。超级管理员可在「系统设置 → 外观与主题 → 发件人头像」上传静态 SVG 等自定义图标，或开启网站图标缓存。自动获取网站图标默认关闭。
- **邮箱增强**：联系人、签名、收件规则（包括收件后自动转发）、发件人黑名单、邮件统计、归档已读、清空回收站/垃圾邮件。
- **多域名/多邮箱**：域名管理、DKIM 密钥生成、DNS 记录展示与检测、邮箱账号、地址别名投递（不是用户收件后的自动转发）、无人收件开关。
- **账号与权限**：邮箱密码登录、Linux.do OAuth2 SSO、会话管理（改密码会撤销其他会话；管理员重置密码会撤销全部会话并停用该用户的 API Token）、TOTP 两步验证（关闭需验证当前密码）、Cloudflare Turnstile、用户自助申请邮箱、权限组/RBAC，并可按权限组限制附件大小、发信频率与邮箱数量。
- **邮箱接入**：在本地邮箱、只读共享邮箱和外部 IMAP 账户间切换。外部账户可选择本地同步或远程直连。
- **管理后台**：管理用户、权限组、域名、邮箱、别名、邮件及系统设置，配置邮件模板、测试 SMTP。邮箱前台和管理后台可以分别预览、应用 React 主题。
- **邮件服务栈**：Postfix 投递、Rspamd 评分与 DKIM 签名、Dovecot Sieve 自动分箱、IMAP/POP3 接入，支持将 Maildir 同步到所选数据库。
- **部署友好**：默认 all-in-one 单容器，也提供多容器 stack 方便调试 Postfix/Dovecot/Rspamd。

## 反垃圾

从 [v1.7.1](./.github/release-notes/v1.7.1.md) 起，内置邮件服务在投递时对新入站邮件分箱，不重扫历史邮件，也不改变外部 IMAP 服务器的分类。以下是未命中名单或个人收件规则时的默认行为：

| 评分 | 投递位置 | 阅读提示 |
| --- | --- | --- |
| 低于 4 分 | 收件箱 | 正常显示 |
| 4 分至不足 6 分 | 收件箱 | 可疑邮件 |
| 6 分至不足 15 分 | 垃圾邮件 | 垃圾邮件 |
| 15 分及以上 | 垃圾邮件 | 高风险邮件 |

**只想看图片？** 可疑邮件和垃圾邮件默认拦截远程图片。点击正文上方的「仅本次显示图片」，本站会代理加载支持的图片，重新打开邮件后恢复拦截。无需配置额外代理，也不会将发件人加入白名单。图片中的跟踪标识仍可能让发件人知道你打开了邮件。普通邮件中的 HTTP 图片也可按需加载。

**邮件被误判？** 在垃圾箱点击「不是垃圾邮件」即可移回收件箱，不会自动训练模型。直接投到垃圾箱的邮件不触发个人收件规则转发或 Telegram 通知。

**超级管理员**可在「系统设置 → 反垃圾」查看当前邮件数量，调整分箱阈值和邮箱或域名黑白名单。黑名单优先，白名单还需通过 DMARC 验证。官方 Debian 单容器支持手动贝叶斯学习，默认关闭；开启后可在「全部邮件」中将本地样本标为正常或垃圾供模型学习，不移动原件。分离部署暂不支持手动学习。

> 若 Rspamd 不可用，默认仍接收邮件，但本次扫描、名单匹配和自动分箱可能不会执行。详见[反垃圾配置与验收](./deploy/README.md#本地收件反垃圾)。

## 界面预览

| Webmail 邮件阅读与列表 | 写邮件 · 富文本编辑工具栏 |
| --- | --- |
| ![Webmail 邮件阅读与列表](./docs/screenshots/mail-preview.png) | ![写邮件富文本编辑工具栏](./docs/screenshots/compose-preview.png) |
| 多邮箱切换、文件夹、搜索、标签、星标与邮件阅读面板。 | 富文本工具栏支持字体、标题、加粗、斜体、下划线、颜色、高亮、列表、对齐、引用、代码块、附件、表情与定时发送。 |
| 管理后台 · 系统概览 | 第三方客户端配置 |
| ![管理后台系统概览](./docs/screenshots/admin-preview.png) | ![第三方客户端配置](./docs/screenshots/client-preview.png) |
| 管理用户、权限组、域名、邮箱、别名、系统设置与发送审计。 | 一键查看 IMAP / POP3 / SMTP 服务器、端口、安全方式与账号信息。 |

## React 主题

[使用 GitHub 开发模板](https://github.com/LanQin996/LanQin-Email-Theme-Starter/generate) · [提交社区主题](https://github.com/LanQin996/LanQin-Email-Themes/issues/new?template=submit-theme.yml) · [审核规范](https://github.com/LanQin996/LanQin-Email-Themes/blob/main/REVIEW_POLICY.md)

模板提供独立预览、打包和签名发布工作流。每个版本单独申请审核，合并后还需收录到签名索引才算上架。[首版市场索引 market-1798461019](https://github.com/LanQin996/LanQin-Email-Themes/releases/tag/market-1798461019)。

**只想换自己的主题？** 在「个人中心 → 账户资料 → 界面设置 → 邮箱主题」中选择跟随站点默认、经典、工作台、极简收件箱、墨笺，或超级管理员已开放的签名主题。点击「保存主题」后，下次重载生效，请先保存草稿。仅影响自己登录后的邮箱和个人中心，不改变登录页、注册页、管理后台或其他账号。所选主题不可用时跟随站点默认。可用 `/profile?layout=classic` 临时恢复经典。

**管理站点主题？** 在「系统设置 → 外观与主题 → 主题中心」分别预览和应用前后台默认主题。极简收件箱仅限前台。独立核验发布者公钥并在 API 配置 `LANQIN_THEME_PUBLIC_KEYS` 后，超级管理员可上传签名 ZIP 或从公开 GitHub Release 安装。安装不会自动应用，也不会自动开放给用户；请审查后按前台安装包逐个开启「允许用户选择」。详见[管理与恢复指南](./docs/layouts.md)。

**主题中心 → 主题市场（v1.6.0）：** 可预览纸序（前后台）和青屿（仅前台）。两款官方包随 API 嵌入并校验，超级管理员首次安装也无需联网。新旧版本可并存，升级和回退都需手动应用。

**社区主题：** 默认信任官方市场公钥。只有超级管理员点击「同步社区目录」才会拉取索引。关闭「允许主题市场和 GitHub 联网」会阻止同步、下载和检查更新，但已验签的缓存和已安装主题仍可用，**不等于撤销主题**。详见[信任配置与停用方法](docs/layouts.md#community-catalog)。

**想开发自己的主题？** 从对应版本的 GitHub Release 下载并解压 `LanQin-React-Theme-Starter-<tag>.zip`。这是带冻结锁文件 `pnpm-lock.yaml` 的开发工程，**不能上传安装**。准备 Node.js 24 LTS 和 pnpm 10.34.10，在含 `package.json` 的目录执行最后两条命令。也可从仓库根目录执行全部四条命令，在仓库旁创建独立工程：

```sh
pnpm --dir apps/web run create:theme ../../../my-lanqin-theme
cd ../my-lanqin-theme
pnpm install --frozen-lockfile
pnpm dev
```

打开 Vite 输出的本地地址，点击「官方组件库 → front.reader」复制示例，或直接编辑 `src/themes/ink/views.tsx`。邮件操作由主程序提供。审查后的源码可以随 Web 构建发布，也可另行生成签名 ZIP。

**升级至 v1.5.0：** 修复切换主题后进入 `/profile` 时独立的 `profile-*.js` 加载失败问题。请同步更新 Web、API 和代理规则。降级前先恢复内置默认主题，撤销对用户开放的 ZIP。缓存和回退步骤见[管理与恢复指南](./docs/layouts.md)。

[主题开发完整指南](./docs/themes.md) · [官方组件速查](./apps/web/scripts/theme-starter/COMPONENTS.md) · [墨笺源码](./apps/web/src/themes/ink/) · [English guide](./docs/themes.en.md)

## 目录结构

```text
.
├── apps/api              # Go API、数据库支持和邮件处理
├── apps/web              # React/Vite 邮箱、管理界面、主题 SDK 和脚手架
├── deploy                # Compose 配置、镜像构建和邮件服务配置
├── docs                  # API、部署、主题开发和备份指南
└── .github/workflows     # 持续集成和发布工作流
```

## 环境要求

### 开发环境

- API：Go 1.27.5 或更高版本，以 [go.mod](./apps/api/go.mod) 为准。
- Web 和主题开发：Node.js 24 LTS、pnpm 10.34.10。独立主题工程打包还需要系统 `tar` 命令。

### 部署环境

- Docker Engine
- Docker Compose v2
- 可解析的邮件域名，以及可用的 25 / 465 / 587 / 993 / 995 等端口

> 公网收发邮件还需要正确配置 MX、域名 SPF、HELO 主机 SPF、DKIM、DMARC，并确认云厂商未封禁 SMTP 端口。

## 快速开始

### 本地开发

后端：

```bash
cd apps/api
go mod download
go test ./...
go run ./cmd/server
```

前端（新终端）：

```bash
cd apps/web
corepack enable
corepack prepare pnpm@10.34.10 --activate
pnpm install
pnpm run dev
```

访问：

- Web：`http://localhost:5173`
- API：`http://localhost:8080`

默认管理员邮箱为 `admin@lanqin.local`。建议开发时显式设置 `LANQIN_ADMIN_PASSWORD`；如果未设置，后端首次启动会随机生成密码并输出到日志。

### Docker 部署（单容器）

> **从旧版升级到 v1.7.0**：先备份配置、数据库、附件、Maildir 和 DKIM 密钥，暂停新收发并确认 Postfix 队列已排空，再重建容器。分离部署需同步更新 Compose 和全部六个镜像，不能先单独升级 Dovecot。API 的 Maildir 挂载已改为读写，以支持恢复邮件。请先阅读[升级与回滚说明](./deploy/README.md#升级验收与回滚)。

服务器只需要 `deploy/` 下的 Compose 文件和配置，不需要源码构建：

```bash
cd deploy
# 仅首次创建，保留已有配置
if [ ! -e .env ]; then cp .env.example .env; fi
# 修改 .env：域名、访问地址、管理员邮箱、管理员密码等
docker compose pull
docker compose up -d
```

常用命令：

```bash
# 查看日志
docker compose logs -f lanqin-email

# 更新镜像并重启
docker compose pull
docker compose up -d

# 停止服务
docker compose down
```

如需在完整源码仓库中本地构建镜像：

```bash
cd deploy
if [ ! -e .env ]; then cp .env.example .env; fi
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

更多部署细节见 [`deploy/README.md`](./deploy/README.md)。

### 非 Docker 部署（完整邮件服务）

可在宿主机运行 API、Nginx、Postfix、Dovecot 和 Rspamd。Debian 12 / SQLite 的构建、systemd、权限、TLS 续期、DNS、收发验收和回滚步骤见[原生部署指南](./docs/native-deployment.md)。该指南尚未完成真实 Linux 端到端验收；仅启动 API 和前端不代表公网邮件服务已部署完成。

## 首次部署清单

1. 编辑 `deploy/.env`：至少修改 `LANQIN_PUBLIC_HOSTNAME`、`LANQIN_PUBLIC_BASE_URL`、`LANQIN_ADMIN_EMAIL`、`LANQIN_ADMIN_PASSWORD`。
2. 生产环境建议挂载真实 TLS 证书，并设置 `LANQIN_TLS_CERT_FILE` / `LANQIN_TLS_KEY_FILE`。
3. 登录管理后台，添加邮件域名。
4. 在域名管理中复制并配置 MX、SPF、DKIM、DMARC 记录，然后点击 DNS 检测。
5. 创建邮箱账号、地址别名或权限组，按需开启注册、2FA、Turnstile、自助申请邮箱。地址别名用于改写投递目标；收件后自动转发在“个人设置 → 收件规则”中配置，目标邮箱必须先通过验证码验证。原邮件会保留在收件箱；历史邮件、自动生成邮件及已自动转发邮件不会再次转发。
6. 使用后台 SMTP 测试与 Webmail 收发测试确认链路正常。

## Linux.do SSO

Linux.do SSO 默认关闭，在“**管理后台 > 系统设置 > 安全**”中配置：

1. 访问 [Connect.Linux.Do](https://connect.linux.do/)，进入“**我的应用接入 > 申请新接入**”。
2. 将回调地址填写为 `https://你的站点/api/auth/linuxdo/callback`，必须与 LanQin 后台显示的只读回调地址完全一致。
3. 把申请得到的 Client ID、Client Secret 填入后台，再启用 Linux.do 登录。Client Secret 不会返回浏览器；以后保存时留空会保留原值。
4. 可独立开启 Linux.do 用户注册，不受普通“开放注册”开关影响。新用户授权后仍需选择本站活跃邮箱域名和前缀，并设置本地密码；如果启用了 Turnstile，补全注册同样需要完成人机验证。

既有用户必须先用本站账号登录，再到“**个人设置 > 账户资料**”绑定 Linux.do。系统只按 Linux.do 不可变 `id` 绑定，绝不会按用户名或邮箱前缀自动关联。本地密码仍可正常登录；用户启用 TOTP 后，SSO 登录及绑定/解绑也必须通过 TOTP。关闭 SSO 只会隐藏登录入口，不会删除已有绑定。

生产环境必须为 `LANQIN_PUBLIC_BASE_URL` 配置有效 HTTPS 地址。系统固定使用 Linux.do 官方 OAuth 端点，并且只申请 `user` scope。

## 邀请码注册

在“**管理后台 > 系统设置 > 安全**”中独立开启邀请码注册。普通开放注册关闭、邀请码注册开启时，用户必须填写有效邀请码；普通开放注册开启时仍可直接注册。管理员可以自定义邀请码或让系统自动生成，设置最大可用次数，之后随时查看、复制、检查剩余次数或删除。用户创建与邀请码次数扣减在同一数据库事务中完成。Linux.do 注册继续由其独立开关控制。

每个邀请码还可以绑定一个用户组：用该码注册的用户会自动加入该组，不必再逐个编辑新账号的权限。不选则仅继承普通用户组，与原有行为一致。超级管理员组永远不可绑定。由于能授出用户组的邀请码属于授权工具而非普通设置项，**邀请码管理现在需要超级管理员身份**，`admin.settings.update` 权限不再足够。

如果绑定的用户组在邀请码使用前被删除，注册会明确报错而不是静默退回默认组，并且不会扣减该邀请码的可用次数。

## Linux.do 注册用户组

开启 Linux.do 注册后，可以指定一个用户组，所有通过 Linux.do 注册的用户都会自动加入。与邀请码不同，这里配置的用户组若已被删除，只会跳过并记录日志，不会阻断注册 —— 因为它是一份静态配置，管理员删组后容易忘记同步。

## 权限组配额

每个权限组都带一组配额，在“**管理后台 > 权限组**”中编辑：附件大小、SMTP 每日收件人数与每分钟封数、IMAP 与 POP3 每分钟命令数、可创建的邮箱数量，以及每日可新建的邮箱数量。以上字段**填 `0` 表示不限制**。用户同时属于多个权限组时，每个字段取各组中最宽松的值。

SMTP 每日额度按**收件人数**扣减，一封发给 10 个地址的邮件扣 10；每分钟额度仍按**封数**统计，用于限制请求频率。单封邮件的 To/CC/BCC 去重后最多 100 个收件人，附件最多 20 个，附件大小上限按单个附件计。

邮箱数量配额按**累计创建数**统计，已删除的邮箱同样计入，因此删除邮箱不会释放额度 —— 这是为了防止用户反复创建再删除来突破上限。达到上限后，“个人设置 > 邮箱账号”中的自助申请会被拒绝；管理员在后台或通过开放 API 创建的邮箱不受上限约束，但同样计入累计数。普通用户默认可创建 3 个邮箱。

每日上限与总量上限**叠加生效**，两者都通过才能创建。它按滚动 24 小时统计而非自然日，以免 23:59 与 00:01 各建一个就突破了“每天一个”的限制。**额度不累积**：今天没用完，明天也只有一个。默认值为每日 1 个，因此升级后会立即开始生效；需要恢复原先的不限制行为请改为 `0`。

## 关键环境变量

完整配置见 [`deploy/.env.example`](./deploy/.env.example)。常用变量如下：

| 变量 | 说明 | 默认/示例 |
|------|------|-----------|
| `LANQIN_IMAGE` | all-in-one 镜像 | `ghcr.io/lanqin996/lanqin-email:latest` |
| `LANQIN_PUBLIC_HOSTNAME` | 邮件服务器主机名，影响 Postfix/DNS 展示/链接 | `mail.example.com` |
| `LANQIN_PUBLIC_BASE_URL` | Webmail 对外访问地址 | `https://mail.example.com` |
| `LANQIN_ADMIN_EMAIL` | 初始管理员邮箱 | `admin@example.com` |
| `LANQIN_ADMIN_PASSWORD` | 初始管理员密码，生产必须修改 | `ChangeMe123!` |
| `LANQIN_DB_PATH` | SQLite 数据库路径 | `/data/lanqin.db` |
| `LANQIN_ALLOW_INSECURE_HTTP` | 是否允许非 HTTPS Cookie，本地调试可开；同时决定是否放通 localhost 跨域 | `false` |
| `LANQIN_TRUSTED_PROXY_COUNT` | API 前面可信反向代理的层数。`0` 表示忽略转发头、只用 TCP 对端地址；本仓库 compose 由 Nginx 反代，因此设为 `1` | `0` |
| `LANQIN_OPEN_REGISTRATION` | 是否开放注册 | `false` |
| `LANQIN_THEME_MARKET_ENABLED` | 是否允许超级管理员开启主题联网操作；`false` 或非法值强制关闭 | `true` |
| `LANQIN_THEME_CATALOG_PUBLIC_KEY` | 留空信任官方市场公钥；可用单个 Ed25519 公钥（SPKI DER 的 Base64）覆盖，或用 `off` 禁用社区目录和已安装社区模块 | 空 |
| `LANQIN_THEME_PUBLIC_KEYS` | 手动上传 ZIP 和从 GitHub 安装时独立信任的发布者公钥，多个用逗号分隔 | 空 |
| `LANQIN_TWO_FACTOR_ENABLED` | 2FA 功能总开关 | `false` |
| `LANQIN_TURNSTILE_ENABLED` | 是否启用 Turnstile | `false` |
| `LANQIN_SMTP_HOST` / `LANQIN_SMTP_PORT` | Webmail 发信 SMTP | `127.0.0.1` / `25` |
| `LANQIN_MAILDIR_ROOT` | Maildir 根目录 | `/var/mail/vhosts` |
| `LANQIN_MAILDIR_SCAN_SECONDS` | Maildir 收件扫描间隔（秒） | `5` |
| `LANQIN_LOCAL_SPAM_HEADERS` | 读取本站评分用于风险提示，关闭不会停用投递分箱 | 单容器和分离部署为 `true`，独立 API 为 `false` |
| `LANQIN_SPAM_LEARNING` | 手动贝叶斯学习：`auto` 初始关闭，`true` 初始开启，均优先使用后台已保存的选择；`false` 强制禁用 | 官方 Debian 单容器内置分类器为 `auto` |
| `LANQIN_CATCH_ALL_ENABLED` | 未注册收件地址是否进入全部邮件 | `false` |
| `LANQIN_USER_MAILBOX_APPLY_ENABLED` | 是否允许用户自助申请邮箱 | `false` |
| `LANQIN_EXTERNAL_IMAP_ENABLED` | 是否启用外部 IMAP 接入；也可在后台“系统设置 > 外部 IMAP”配置 | `false` |
| `LANQIN_EXTERNAL_IMAP_SECRET_KEY` | 外部 IMAP 密码加密密钥，启用接入前必须设置；也可在后台配置 | 随机长字符串 |
| `LANQIN_EXTERNAL_IMAP_SYNC_SECONDS` | 外部 IMAP 本地存储模式同步间隔；也可在后台配置 | `300` |
| `LANQIN_EXTERNAL_IMAP_ALLOW_PRIVATE_HOSTS` | 是否允许外部 IMAP 连接内网/localhost 主机；也可在后台配置 | `false` |
| `LANQIN_EXTERNAL_IMAP_GMAIL_CLIENT_ID` / `LANQIN_EXTERNAL_IMAP_GMAIL_CLIENT_SECRET` | Gmail 外部 IMAP OAuth2，回调为 `/api/external-imap-oauth/gmail/callback` | 空 |
| `LANQIN_EXTERNAL_IMAP_OUTLOOK_CLIENT_ID` / `LANQIN_EXTERNAL_IMAP_OUTLOOK_CLIENT_SECRET` | Microsoft 365 / Outlook 外部 IMAP OAuth2，回调为 `/api/external-imap-oauth/outlook/callback` | 空 |
| `LANQIN_NOTIFICATION_SECRET_KEY` | 用户级 Telegram Bot Token 的加密主密钥，启用 Telegram 规则动作前必须设置；同时用于加密 TOTP 两步验证种子 | 随机长字符串 |
| `LANQIN_AUTH_POLICY_SECRET` | Dovecot 查询 IMAP/POP3 频率限制的共享密钥。仅在直接暴露 API 8080 时需要设置 | 空 |

该密钥无需向 Telegram 申请，由部署者自行生成并保管。例如 PowerShell 可运行 `$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Fill($b); [Convert]::ToBase64String($b)`，Linux/macOS 可运行 `openssl rand -base64 32`，再写入部署环境的 `.env` 并重启 API。它是加密根密钥，不会通过后台界面保存；丢失或更换会导致已保存的 Bot Token 无法解密，已加密的 TOTP 种子同样失效。配置该密钥之前写入的种子仍以明文保存、照常可用；受影响的用户可由管理员在“**管理后台 > 用户 > 重置双因素认证**”清除后重新绑定，该操作同时会撤销该用户的会话并停用其 API Token。

## 架构

```text
┌────────────────────────────────────────────────────────────┐
│                    lanqin-email 单容器                     │
│                                                            │
│  ┌─────────┐       ┌────────────┐       ┌──────────────┐   │
│  │  Nginx  │ ───▶  │ Go API     │ ───▶  │ SQLite /data │   │
│  │ Web 静态│       │ Webmail API│       └──────┬───────┘   │
│  └─────────┘       └─────┬──────┘              │           │
│                          │ Maildir sync        │ maps      │
│  ┌─────────┐       ┌─────▼──────┐       ┌──────▼───────┐   │
│  │ Rspamd  │ ◀───▶ │ Postfix    │ ───▶  │ Dovecot/LMTP │   │
│  │ DKIM/AS │       │ SMTP/MTA   │       │ IMAP/POP3    │   │
│  └─────────┘       └────────────┘       └──────────────┘   │
└────────────────────────────────────────────────────────────┘
```

邮件流转：

1. **收件**：Postfix 清除来信自带的分箱标记 → Rspamd 评分并写入本站判定 → Dovecot LMTP 通过 Sieve 将邮件投到对应的 Maildir 文件夹 → API 同步到数据库 → Webmail 展示。
2. **发件**：Webmail 调用 API → API 构造 MIME → SMTP 提交给 Postfix 或外部 SMTP → 投递到目标地址。
3. **本地投递**：开发环境中，系统内邮箱互发可直接写入对方 Inbox；未配置 `LANQIN_SMTP_HOST` 时不会真正投递外部收件人。
4. **第三方客户端**：可通过 SMTP 465/587、IMAP 993、POP3 995 连接；生产环境请配置匹配 `LANQIN_PUBLIC_HOSTNAME` 的证书。
5. **外部邮箱接入**：个人邮箱管理可添加外部 IMAP 账号。本地存储模式会同步入库；远端直连模式每次读取远端，不写入本地邮件表。

## 开放 API

外部系统应使用版本化的 `/api/open/v1` 接口和带 scope 的 API Token。详细说明见 [API 文档](docs/API.md)，机器可读契约见 [OpenAPI 3.1](docs/openapi.json)。发信支持幂等键；最终投递事件可通过签名入口写入，全部状态变化也可通过可靠的签名 webhook outbox 主动推送。

## 开发与验证

从仓库根目录开始。以下 Bash 命令在子 Shell 中执行 API 检查，不会改变后续 Web 命令的工作目录。

```bash
(cd apps/api && gofmt -l . && go vet ./... && go test ./...)
pnpm install --frozen-lockfile --filter lanqin-email-web...
pnpm --dir apps/web run check
```

`gofmt -l .` 不应输出文件名。Web 完整检查包括组件规范、多语言、ESLint、格式、主题测试、TypeScript 和生产构建。需要验证 Docker 源码构建时，请使用独立的测试环境和配置，参阅[部署指南](./deploy/README.md)。

## 生产注意事项

- 生产环境必须修改默认管理员密码，妥善保管并备份 `.env`、所选数据库、附件、Maildir、DKIM 私钥、反垃圾策略和学习数据。
- Web 可放在宿主机 Nginx/宝塔/边缘网关后，但 SMTP/IMAP/POP3 证书需要单独挂载给容器内 Postfix/Dovecot。
- 云厂商常默认封禁 25 端口；无法收发公网邮件时先检查端口、安全组、防火墙与反向 DNS。
- SQLite 适合单机部署；多节点部署前需要迁移数据库，并同步调整 Postfix/Dovecot 查询配置。
- Dovecot 查询 IMAP/POP3 频率限制的 `/auth-policy` 注册在 `/api` 之外且不校验会话，只依赖它不经 Nginx 反代、仅容器内可达。如果你把 API 的 `8080` 直接暴露到公网，请设置 `LANQIN_AUTH_POLICY_SECRET`，并在 `LANQIN_AUTH_POLICY_URL` 后追加 `?key=<该值>`。

## SMTP 提交

- 第三方客户端的 SMTP 提交 `465/587` 由 LanQin API 进程处理。
- 启用 SMTP 提交前必须配置 `LANQIN_TLS_CERT_FILE` / `LANQIN_TLS_KEY_FILE`；API 不会用 localhost 自签证书对外提供 465/587。
- Postfix 只保留 `25` 端口，用于公网入站邮件和内部/外部 relay。
- Webmail/API 和第三方客户端发信都会先写入 Sent，再进入发送队列。
- 发送队列由 LanQin API 后台 worker relay 到 `LANQIN_SMTP_HOST:LANQIN_SMTP_PORT`，失败会记录审计并按退避策略重试。
- v1 支持本人邮箱发信；如需 send-as，可使用启用的别名转发 source 指向本人邮箱，或在数据库中配置 `send_as_grants`。
- 如果客户端随后又通过 IMAP APPEND 写入自己的 Sent 副本，Maildir 同步会按 Sent 文件夹内的 `Message-ID` 去重。

## 数据库支持

API 现支持 SQLite、MySQL 8.4 和 PostgreSQL 16，SQLite 仍是默认数据库。MySQL/PostgreSQL 必须使用新的空数据库启动，系统不会自动迁移现有 SQLite 数据。

外部数据库配置：

- `LANQIN_DB_DRIVER=mysql` 或 `LANQIN_DB_DRIVER=postgres`
- `LANQIN_DATABASE_URL`：MySQL DSN 或 PostgreSQL URL
- 可通过 `LANQIN_DB_MAX_OPEN_CONNS`、`LANQIN_DB_MAX_IDLE_CONNS` 等变量调整连接池

一体化部署支持 SQLite、MySQL 8.4 和 PostgreSQL 16。SQLite 仍是默认数据库；选择 MySQL/PostgreSQL 时，在基础 `docker-compose.yml` 上叠加对应文件即可。现有 SQLite 数据不会自动迁移，跨库导入应使用单独的数据迁移工具。

```bash
# SQLite（默认）
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d

# MySQL 8.4
docker compose --env-file deploy/.env -f deploy/docker-compose.yml -f deploy/docker-compose.mysql.yml up -d

# PostgreSQL 16
docker compose --env-file deploy/.env -f deploy/docker-compose.yml -f deploy/docker-compose.postgres.yml up -d
```

两种外部数据库模式仍只运行一个 `lanqin-email` 主容器，仅额外增加一个数据库容器。具体必填变量见 `deploy/.env.example`。

## License

Copyright (c) 2026 LanQin996.

LanQin Email 采用 [GNU 通用公共许可证第 3 版（仅限此版本）](./LICENSE)（`GPL-3.0-only`）。

本许可证自引入此次许可证变更的提交起适用。此前已按 MIT 许可证发布的版本仍适用其原有 MIT 条款；此次变更不撤销这些版本已经授予的许可。

第三方组件保留各自的许可证和版权声明。


## Star 趋势

<a href="https://www.star-history.com/?repos=LanQinTech%2FLanQin-Email&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=LanQinTech/LanQin-Email&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=LanQinTech/LanQin-Email&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=LanQinTech/LanQin-Email&type=date&legend=top-left" />
 </picture>
</a>

友情链接：[LINUX DO](https://linux.do/) —— 新的理想型社区

