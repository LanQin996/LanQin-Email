# LanQin Email Docker 部署说明

不使用 Docker、需要完整自建邮件服务时，见[Debian 12 / SQLite 原生部署指南](../docs/native-deployment.md)，包含 API、Nginx、Postfix、Dovecot、Rspamd 和 systemd 配置及验收步骤。原生指南尚未完成真实 Linux 端到端验收。

## 最简单部署：单容器镜像版

服务器上不需要源码构建，只要 `docker-compose.yml` 和 `.env` 即可。

```bash
cd deploy
cp .env.example .env
# 修改 LANQIN_PUBLIC_HOSTNAME / LANQIN_PUBLIC_BASE_URL / LANQIN_ADMIN_EMAIL / LANQIN_ADMIN_PASSWORD
docker compose pull
docker compose up -d
```

也可以使用脚本：

```bash
cd deploy
bash install.sh
```

第一次执行会生成 `.env` 并提示你修改配置；修改完成后再次执行 `bash install.sh`。

默认只启动一个业务容器：

```text
lanqin-email
```

容器内部包含：

- Go API
- Web 静态站点
- Nginx
- Postfix
- Dovecot
- Rspamd

常用命令：

```bash
# 查看日志
docker compose logs -f lanqin-email

# 更新镜像并重启
docker compose pull
docker compose up -d

# 停止
docker compose down
```

## 网站图标

网站图标由 `/api/favicon.ico` 提供，优先使用后台上传的 ICO，未上传时返回内置蓝狐。外部反向代理或 CDN 不要将 `/favicon.ico` 回退到首页或缓存为 HTML。若使用自己的 Nginx 且已配置 `/api/` 代理，可在同一个 `server` 中加入：

```nginx
location = /favicon.ico { rewrite ^ /api/favicon.ico last; }
```

执行 `nginx -t` 通过后再重载。确认两个地址都返回 `200`、`Content-Type: image/x-icon` 和相同的图标内容；如有旧缓存，仅清理对应图标路径。回滚时移除此规则并重新检查、重载。

## GHCR 镜像权限

主仓库已迁至 [LanQinTech/LanQin-Email](https://github.com/LanQinTech/LanQin-Email)。GitHub 的仓库跳转不适用于 GHCR。现有 Compose 和 `.env.example` 继续使用下面的兼容地址，**不要覆盖已有的 `.env`**。

新版本以 GitHub 正式 Release 为准。旧版本不保证在 `ghcr.io/lanqintech/` 下有副本。如要改用组织镜像，先用 `docker buildx imagetools inspect` 检查两个命名空间下同名、同版本标签的顶层 Digest 是否一致。分体部署应同时核对全部组件，固定同一版本，不要混用不同版本的 `latest`。拉取失败或摘要不符时，保留原版本和运行中的容器，等发布完成再升级。

默认镜像：

```text
ghcr.io/lanqin996/lanqin-email:latest
ghcr.io/lanqin996/lanqin-email-api:latest
ghcr.io/lanqin996/lanqin-email-web:latest
ghcr.io/lanqin996/lanqin-email-postfix:latest
ghcr.io/lanqin996/lanqin-email-dovecot:latest
ghcr.io/lanqin996/lanqin-email-rspamd:latest
```

如果拉取时报：

```text
unauthorized
```

先核对包名、版本和可见性。若是私有包，二选一：

1. 到 GitHub Packages 把镜像改成 Public。
2. 在服务器登录 GHCR：

```bash
echo "<github_token>" | docker login ghcr.io -u <github_user> --password-stdin
```

## 本地源码构建

如果你是在完整源码仓库里本机构建，使用 build override：

```bash
cd deploy
cp .env.example .env
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

这样会使用 `deploy/all-in-one/Dockerfile` 构建单容器镜像。

## 可选：多容器调试部署

如果需要分别查看 Postfix / Dovecot / Rspamd 日志，可以使用 stack 编排。

拉取镜像版：

```bash
cd deploy
docker compose -f docker-compose.stack.yml up -d
```

源码构建版：

```bash
cd deploy
docker compose -f docker-compose.stack.yml -f docker-compose.stack.build.yml up -d --build
```

## DNS

进入 Web 管理后台后，在域名管理中查看每个域名需要配置的：

- MX
- 域名 SPF TXT
- `LANQIN_PUBLIC_HOSTNAME` 的 HELO SPF TXT
- DKIM TXT
- DMARC TXT

配置完成后点击“检测”。

## Linux.do SSO

1. 确认 `LANQIN_PUBLIC_BASE_URL` 是用户实际访问的 HTTPS 地址。
2. 前往 [Connect.Linux.Do](https://connect.linux.do/) 的“我的应用接入 > 申请新接入”创建应用。
3. 使用管理后台“系统设置 > 安全”中显示的只读地址作为回调地址，格式为：

```text
https://你的站点/api/auth/linuxdo/callback
```

4. 在同一区域填写 Client ID、Client Secret，开启“Linux.do 登录”；按需独立开启“允许 Linux.do 用户注册本站账号”。

Client Secret 保存在现有 `system_settings` 中，接口和前端只显示“已配置”状态，后续留空保存不会清除。关闭 SSO 不会删除 `oauth_identities` 中已有绑定。既有用户应先使用本站邮箱密码登录，再在个人设置中绑定；系统不会按 Linux.do 用户名自动匹配本站账号。启用了本地 TOTP 的用户通过 SSO 登录时仍需输入 TOTP。

## 邀请码注册

在管理后台“系统设置 > 安全”开启“邀请码注册”，然后在同一区域创建邀请码并设置可用次数。邀请码会完整保存在数据库中，管理员之后仍可查看和复制；每次普通账号注册成功会原子扣减一次。普通“开放注册”开启时不要求邀请码，两种开关都关闭时普通注册入口不可用。Linux.do 注册不受邀请码开关影响。

## 邮件服务边界

- Postfix 读取 `/data/lanqin.db` 中的 `domains`、`mailboxes`、`aliases`。
- Dovecot 读取同一个 SQLite 数据库进行邮箱认证，并使用 `/var/mail/vhosts` 作为 Maildir 根目录。
- 第三方客户端可使用 IMAP SSL `993`、POP3 SSL `995`、SMTP SSL `465` 或 Submission `587`。
- Rspamd 通过 milter 接入 Postfix，负责 DKIM 签名和垃圾邮件标记。
- Rspamd 会周期性从 SQLite 导出域名 DKIM 私钥到容器内 `/var/lib/rspamd/dkim`。
- 后台“别名转发”是 Postfix 地址别名投递；用户收件箱保留邮件后再自动转发，请先在“个人设置 → 收件规则”中通过验证码验证目标邮箱，再添加“自动转发到”动作。历史邮件、自动生成邮件和已自动转发邮件不会再次转发。
- Go API 是 Webmail 和管理后台入口；浏览器不直接连接 SMTP/IMAP/POP3。
- Go API 会读取 `LANQIN_MAILDIR_ROOT=/var/mail/vhosts`，周期扫描 Maildir，把 Postfix/Dovecot 入站邮件同步成 Webmail 索引。
- 第三方客户端可通过 LanQin API 提供的 SMTP `465/587` 发信；Webmail/API 和第三方客户端的“已发送”都由 API 写入，外发投递进入发送队列并由 API worker relay/retry，客户端后续 IMAP APPEND 到 Sent 会按 `Message-ID` 去重。
- 用户可在个人邮箱管理中接入外部 IMAP 账号；默认关闭，可在后台“系统设置 > 外部 IMAP”开启并配置密钥/OAuth。本地存储模式会同步到 LanQin，远端直连模式每次从远端读取。启用前必须配置外部 IMAP 密码加密密钥，默认不允许连接 localhost / 内网 / link-local IMAP 主机。Gmail / Microsoft 365 / Outlook OAuth2 需要在对应控制台配置回调地址：`/api/external-imap-oauth/gmail/callback` 或 `/api/external-imap-oauth/outlook/callback`。
- send-as v1 支持本人邮箱、启用的别名转发 source 指向本人邮箱，或数据库表 `send_as_grants` 中显式授权的地址。

## 本地收件反垃圾

自动分箱发生在**新邮件投递时**，不需要额外配置代理。Postfix 在调用 milter 前清除来信自带的 `X-LanQin-Spam-Status` 和 `X-Spam`。Rspamd 按 [actions.conf](rspamd/local.d/actions.conf) 判定（默认 `add_header = 6`），由 [milter_headers.conf](rspamd/local.d/milter_headers.conf) 写入本站结果。Dovecot LMTP 的 [Sieve 脚本](dovecot/lanqin-spam.sieve) 将 `Yes, score=*` 投到 `Spam`，不删除邮件。milter 不可用时 Postfix 默认放行，未标记的邮件不会因此进入垃圾箱。应监控 Rspamd 和投递日志，不能把“收信成功”当作扫描成功。

- **信任边界**：单容器默认只监听 `127.0.0.1:24`；split 镜像通过 `lanqin-split-lmtp.conf` 在容器内监听 `0.0.0.0:24`。不要发布此端口，限制为本站 Postfix 可达。split 的同网容器仍可能直连，不能混入不可信服务。直接向 LMTP 投递会绕过清头和扫描。
- **风险提示**：本地收件箱中评分达到 4 分的邮件标为可疑，15 分及以上标为高风险。查看可疑或垃圾邮件时，不自动加载正文中的远程图片。提高分箱阈值或命中白名单不会取消风险提示；主动恢复的邮件不再展示原有的垃圾判定。
- **仅本次显示图片**：有可加载的正文图片时，读者可手动通过本站代理加载，关闭或切换邮件后恢复拦截。不添加白名单、不移动邮件。只处理原文 `img src` 中的 HTTP、HTTPS 和 `//` 地址，每次最多 20 个不同地址；CSS 背景和 `srcset` 不加载。图片链接可能包含跟踪标识，即使经过代理，发件人仍可能知道邮件已打开。
- **评分开关**：`LANQIN_LOCAL_SPAM_HEADERS` 在单容器和 split 中默认 `true`，独立 API 默认 `false`。它只控制 API 是否读取本地评分用于风险提示；设为 `false` 不会停用 Sieve 或垃圾箱保护。自建链路不满足上述边界时应关闭此项且不要启用该 Sieve 规则。旧邮件或 IMAP APPEND 带入的同名头不能证明经过本站扫描。
- **适用范围**：不会重扫历史邮件或替外部 IMAP 服务分箱。直接投到垃圾箱的邮件不触发个人收件规则转发或 Telegram 通知；这不拦截 Postfix 地址别名转发。有移动权限的本地邮箱用户可用“不是垃圾邮件”移回收件箱，同步不会按旧评分再次分箱。

### 管理策略和统计

超级管理员进入 **系统设置 → 反垃圾**（`/admin?section=settings&tab=spam`）。数量为本地已注册邮箱中当前的收件箱、垃圾箱和未读垃圾邮件数，包含手工移动的邮件，不含外部 IMAP 和未注册收件，不是历史拦截量。

- 初次保存前按 Rspamd 原始判定分箱。保存后对新扫描的入站邮件比较实际分数与阈值（1–100，最多两位小数，默认 6，达到即进垃圾箱）。只更改本站分箱，不改变 SMTP 拒收策略和 Rspamd 的原始分数；若扫描器不可用，名单也不会执行。
- 名单每行一个完整邮箱或精确域名，每份最多 200 条；不支持通配符和隐式子域名。按单一 MIME From 匹配，黑名单优先；白名单还要求本站 Rspamd 的 `DMARC_POLICY_ALLOW`，不信任来信自带的认证头。DMARC 是域级验证，不能证明具体个人身份。不要将共享邮箱服务商整域加入白名单。个人黑名单、收件规则仍可进一步处理收件箱中的邮件。
- API 原子替换 `/data/lanqin-spam/policy.json`，Rspamd 每封读取，无需重启。请只运行一个策略写入实例。单容器及新版 split 自动配置目录；split 给 Rspamd 启动进程额外挂载此子目录设置组权限，其余 `/data` 仍只读。确保目录为 `root:_rspamd`、模式 `2750`，文件为 `0640` 且扫描进程能遍历父目录。不要公开名单。不能读取策略时使用静态判定；后台保存成功不代表下游已正确挂载，需用测试信验证。

### 可选的贝叶斯学习

官方 Debian 单容器自动准备 [SQLite 分类器](rspamd/lanqin-bayes.conf)，不需要 Redis。**默认关闭手动学习**。超级管理员可在 **系统设置 → 反垃圾** 单独切换，即时生效，无需保存阈值、名单或重启。关闭只阻止新的手动训练，不移除模型、不停止已有模型评分。

`LANQIN_SPAM_LEARNING` 决定部署是否允许切换：

- `auto`（使用内置分类器且未设置时的默认值）：初始关闭；`true`：初始开启。两者都优先使用已保存的开关。
- `false`：强制不可用，忽略但不删除已保存的开关。旧部署若明确设置了 `false`，需改为 `auto` 并重建容器才能在后台切换；恢复可用后会重新读取原开关。
- split 始终不支持；独立 API 未设置时也不可用。已有自定义 `override.d/classifier-bayes.conf` 不会被替换，此时未设置环境变量默认不可用。使用示例中的 `auto` 前，请先确认自定义分类器支持本机训练。

后台开启时，API 先检查同容器 `127.0.0.1:11334/ping`，失败不改变开关，关闭无需控制器在线。不要对外开放控制器。探测成功仅说明控制器可达，不保证模型可写。开启后，超级管理员可在 **全部邮件** 打开本地收件箱或垃圾箱中的邮件，确认学习为正常或垃圾。每次仅向本机控制器提交一封不超过 10 MiB 的 Maildir 原件。操作影响全站模型，不移动邮件；“不是垃圾邮件”只移动，不自动训练。

通过容器内 `rspamc stat` 检查两类样本计数，通过 `rspamadm configdump classifier` 核对最少样本要求。成功学习少量样本不意味着马上改变评分。重复、内容过短或不符合条件的邮件可能被跳过。

API 在 `LANQIN_DATA_DIR` 下独立保存开关 `spam-learning.json` 和去重记录 `spam-learn-recent.json`（均为 `0600`）。开关损坏时禁止训练，可在后台重新保存。去重记录只存最近 4096 个成功样本的摘要和分类，不存放原文；同一样本允许更正分类。不要把此记录当作完整的训练历史。

将这两个文件、`./data/lanqin-spam` 和 `./data/lanqin-bayes` 一并纳入停机备份，保留权限和 SQLite 辅助文件；不要假定应用数据库备份包含它们。回退策略可恢复阈值 6 并清空名单，或停机移出策略文件以使用静态判定。回退手动学习可直接在后台关闭；如需禁止再次开启，设置 `LANQIN_SPAM_LEARNING=false` 并重建容器。

### 升级、验收与回滚

1. 记录当前镜像版本和 Compose 配置，备份数据库、附件、Maildir 和密钥。维护窗口暂停新收发，用 `postqueue -p` 在运行 Postfix 的容器内确认队列已排空再重建。默认 Compose 未挂载 `/var/spool/postfix`，重建可能丢失排队邮件；旧队列也不应绕过新版清头直接投给新 Sieve。
2. 单容器更新整个镜像；split 同步更新 `docker-compose.stack.yml` 和同一版本的 Postfix、Rspamd、Dovecot、API、Web 镜像。**不要先单独升级 Dovecot**。先确认所有入站路径都经过新版 Postfix 清头和 Rspamd 标记，再允许新版 LMTP 接受投递。
3. split 的 API 挂载由 `./mail:/var/mail/vhosts:ro` 改为读写，恢复和移动需要修改 Maildir 原件。仅挂载专用邮件目录，核对权限和备份；这也扩大了 API 对邮件原件的写权限。若保留只读挂载，不能依赖 Webmail 完成移动或恢复。
4. 用受控外部 SMTP 来源投递正常和高评分合成样本，核对 Rspamd 判定、IMAP 和 Webmail 文件夹；将误判移回收件箱，等待下一次同步后复查。不要仅用本机或已认证发信测试，Rspamd 默认可跳过这些来源。
5. 如需回退，暂停入站，先停用新 Sieve 分箱，再回退清头配置；使用配套旧镜像及 Compose 配置（包括 split 原只读挂载）。保留数据卷和队列，核对升级期间的新邮件。已分箱的邮件不会自动移回。

## 邮件客户端 TLS 证书

Web 站点可以由宿主机 Nginx / 宝塔反代到容器 `80`，但 SMTP/IMAP/POP3 端口不会使用 Web 反代的证书。
如果第三方客户端连接 `993/995` 时提示证书是 `localhost`，说明 Dovecot 仍在使用容器自带的测试证书。LanQin API 的 SMTP `465/587` submission 不会使用自签测试证书；启用前必须配置可读的真实证书。

生产环境请把域名证书挂载进容器，并在 `.env` 指向证书文件：

```env
LANQIN_TLS_CERT_FILE=/certs/fullchain.pem
LANQIN_TLS_KEY_FILE=/certs/privkey.pem
LANQIN_SUBMISSION_ADDR=:587
LANQIN_SUBMISSION_TLS_ADDR=:465
```

单容器示例：

```yaml
services:
  lanqin-email:
    volumes:
      - ./data:/data
      - ./mail:/var/mail/vhosts
      - ./dkim:/var/lib/rspamd/dkim
      - /etc/letsencrypt:/etc/letsencrypt:ro
```

证书域名必须覆盖 `LANQIN_PUBLIC_HOSTNAME`。更新后执行：

```bash
docker compose up -d --force-recreate
```

## SMTP 发信排查

单容器部署时，Webmail 发信默认提交给同容器内的 Postfix：

```env
LANQIN_SMTP_HOST=127.0.0.1
LANQIN_SMTP_PORT=25
LANQIN_SMTP_REQUIRE_TLS=false
```

如需把上游服务商或 DSN 处理器的最终送达、退信、投诉、拒收事件写回开放 API，请设置：

```env
LANQIN_DELIVERY_WEBHOOK_SECRET=replace-with-a-long-random-secret
```

回调地址、签名算法和事件格式见仓库中的 `docs/API.md` 与 `docs/openapi.json`。该接口未配置密钥时返回 `503`。

如需把状态变化主动推送到集成方，可额外设置：

```env
LANQIN_STATUS_WEBHOOK_URL=https://integration.example.com/hooks/lanqin
LANQIN_STATUS_WEBHOOK_SECRET=replace-with-another-long-random-secret
LANQIN_STATUS_WEBHOOK_ALLOW_PRIVATE_HOSTS=false
```

事件先写入数据库 outbox，再由后台 worker 投递；非 2xx 响应会按退避策略重试，最多 10 次。默认只允许公网 HTTPS，禁止重定向、URL 用户信息和私网/本机目标。只有可信内网或本地测试才应开启 `LANQIN_STATUS_WEBHOOK_ALLOW_PRIVATE_HOSTS`。

如需启用用户级 Telegram 收件通知，先配置独立的加密主密钥：

```env
LANQIN_NOTIFICATION_SECRET_KEY=replace-with-a-long-random-secret
```

该值不需要向 Telegram 申请：它是部署级 AES-GCM 根密钥，只用于加密数据库中的 Bot Token。请在部署机使用密码学安全随机源生成并写入 `.env`（PowerShell：`$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Fill($b); [Convert]::ToBase64String($b)`；OpenSSL：`openssl rand -base64 32`），然后重启 API。务必备份并限制 `.env` 权限；更换或丢失此密钥会使已有 Token 无法解密。出于密钥分层和轮换安全，系统不会通过后台 UI 保存该根密钥。

重启服务后，拥有“管理收件规则”权限的用户可在“个人中心 > 收件规则”中填写自己的 Bot Token 和 Chat ID，并把“发送 Telegram 通知”添加为规则动作。Token 使用该主密钥加密后保存；更换或丢失主密钥会导致已有 Token 无法解密。通知先写入 outbox，再异步投递并按退避策略最多重试 10 次。

Split stack 使用 `docker-compose.stack.yml` 时，API 容器默认会把 `LANQIN_SMTP_HOST` 覆盖为 `postfix`，让 Webmail 和 SMTP 提交都 relay 到 Postfix service。只有改用外部 SMTP 时才需要在 `.env` 明确填写 `LANQIN_STACK_SMTP_HOST` / `LANQIN_STACK_SMTP_PORT`。

如果发送队列里出现 relay 失败，通常是 Postfix 会话被中断或外部 SMTP 配置错误。优先检查：

```bash
docker compose exec lanqin-email supervisorctl status
docker compose exec lanqin-email postconf -M smtp/inet
# SMTP 提交 465/587 由 LanQin API 提供，不再由 Postfix 监听。
docker compose exec lanqin-email sqlite3 /data/lanqin.db "select key,value from system_settings where key like 'smtp%' order by key;"
docker compose exec lanqin-email sqlite3 /data/lanqin.db "select status,attempt_count,last_error from send_queue order by created_at desc limit 10;"
docker compose logs --tail=200 lanqin-email
```

确认后台“系统设置”里没有把本机 Postfix 的 `SMTP Require TLS` 打开；本机 `127.0.0.1:25` 必须保持 TLS=false。

## 数据库版本选择

默认 SQLite 部署：

```bash
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d
```

MySQL 8.4 部署需要先在 `deploy/.env` 设置 `LANQIN_MYSQL_ROOT_PASSWORD` 和 `LANQIN_MYSQL_PASSWORD`：

```bash
docker compose --env-file deploy/.env -f deploy/docker-compose.yml -f deploy/docker-compose.mysql.yml up -d
```

PostgreSQL 16 部署需要先在 `deploy/.env` 设置 `LANQIN_POSTGRES_ADMIN_PASSWORD` 和 `LANQIN_POSTGRES_PASSWORD`。应用账号不是 PostgreSQL 超级用户；应用密码必须使用字母、数字、点、下划线、波浪线或连字符：

```bash
docker compose --env-file deploy/.env -f deploy/docker-compose.yml -f deploy/docker-compose.postgres.yml up -d
```

两种模式都保留单个 `lanqin-email` 主容器，只额外增加一个数据库容器。数据库使用独立 Docker volume，端口默认不暴露到宿主机。首次启动必须使用空数据库，应用不会自动迁移 SQLite 数据；不要同时叠加 MySQL 和 PostgreSQL 两个 override。已有数据库 volume 的账号密码不会因修改 `.env` 自动轮换，应先在数据库内更新密码。

## 生产注意

- 建议在服务器或边缘网关配置 HTTPS。
- 云厂商通常默认封禁 25 端口，需要单独申请解封。
- SQLite 适合轻量单机部署；MySQL/PostgreSQL 版本必须使用对应 Compose override，使 API、Postfix、Dovecot 与 Rspamd 保持同库。

## 健康检查

API 提供三个无需认证的健康端点，响应不会包含数据库 DSN、文件路径或底层错误：

- `GET /livez`：只表示 API 进程仍在运行，始终不检查外部依赖，适合作为 Kubernetes liveness probe。
- `GET /readyz`：检查数据库连接、schema 初始化/外部数据库版本、附件与 Maildir 目录，以及所有实际启用的后台 worker；任一检查失败返回 `503`，适合作为 readiness probe 和负载均衡摘流量依据。
- `GET /healthz`：保留给旧部署的兼容入口，语义与 `/readyz` 相同。

Compose 已为单容器及 split stack 配置 healthcheck。单容器还会检查 Nginx、Postfix、Dovecot 和 Rspamd；split stack 会分别检查 API、Web、反向代理及邮件组件。初次启动或数据库迁移期间短暂显示 `starting` 属正常现象。

