# LanQin Email API

LanQin Email exposes versioned integration APIs under `/api/open/v1`. The original `/api/open` paths remain compatibility aliases.

这些接口用于外部系统集成，稳定版本入口为 `/api/open/v1`。原 `/api/open` 路径继续作为兼容别名。它们不是匿名公开接口，只接受 API Token，不接受浏览器登录 Session Cookie。

Machine-readable OpenAPI 3.1 contract: [`docs/openapi.json`](./openapi.json).

机器可读的 OpenAPI 3.1 契约见 [`docs/openapi.json`](./openapi.json)。

The web-only appearance settings are outside the Open API contract. See the [React theme administration guide](./layouts.md) for the browser routes.

## Site announcements

These are browser routes, not Open API token endpoints. Drafts are visible only to super admins. Public visibility and local email delivery are separate opt-ins.

- 可选的 `loginPopup` 默认为关闭，仅允许与 `public: true` 同时启用。登录页每次进入最多自动弹出一条未关闭的公告，置顶优先，同组按更新时间排序；关闭后按浏览器和公告版本记忆，更新发布后重新提醒。注册页、登录二次验证和邮箱内不自动弹窗。关闭弹窗不影响公告中心的已读状态。

- 超级管理员在「公告管理」中维护最多 30 条公告（含草稿），标题最多 80 字，正文最多 2000 字，仅支持纯文本。登录用户从邮箱工具栏的公告中心查看，已读状态按账号和公告版本保存在当前浏览器。
- `GET /api/public/announcements` 仅提供已发布且勾选「登录前公开」的公告，登录页和注册页均可查看。`GET /api/me/announcements` 需要登录并返回全部已发布公告。两者均不公开收件人数或地址。
- `GET /api/admin/announcements` 和 `POST /api/admin/announcements` 仅允许超级管理员。写入提交当前 `revision` 和 `action`（`draft`、`publish`、`withdraw`、`delete`）；已发布的公告必须先撤下再删除。公告或收件范围变更导致 409 时应重新获取列表并确认，不能自动重放发布请求。
- 仅发布时可同时设置 `notifyByEmail: true` 和已确认的 `audienceRevision`。每个启用账号只选一个自有、启用、未共享的本地邮箱，优先登录地址匹配的邮箱，其次为最早创建的合格邮箱。无合格邮箱的用户仍可看站内公告。通知不通过外部 IMAP、别名、域归集或自动转发规则发送。
- 公告和本地投递任务在同一事务中写入，`emailCount` 表示入队数量，不代表全部送达。投递前复核收件资格。同一公告只能安排一次邮件，修改或撤下不会撤回或重发已安排的通知。更换域名前请保持旧入口可访问，登录前公开并不能让用户自动找到新地址。

## Base URL

All API endpoints are relative to your LanQin Email instance:

所有接口地址都相对于你的 LanQin Email 实例：

```
https://your-instance.example.com
```

## HTTP Status Codes

The API uses standard HTTP status codes:

接口使用标准 HTTP 状态码：

| Code 状态码 | Meaning 含义 |
|------|---------|
| `200 OK` | Request succeeded / 请求成功 |
| `201 Created` | Resource created successfully / 资源创建成功 |
| `400 Bad Request` | Invalid request parameters or validation error / 请求参数无效或校验失败 |
| `401 Unauthorized` | Missing or invalid API token / 缺少或无效的 API Token |
| `403 Forbidden` | Token lacks required permissions / Token 缺少所需权限 |
| `404 Not Found` | Resource does not exist / 资源不存在 |
| `409 Conflict` | Idempotency key conflict or concurrent status change / 幂等键冲突或状态并发变化 |
| `429 Too Many Requests` | Rate limit exceeded / 超过频率限制 |
| `500 Internal Server Error` | Server error / 服务器错误 |

Validation failures — including a duplicate domain name — return `400 Bad Request`, not `409`.

校验失败（包括域名重复）会返回 `400 Bad Request`，而不是 `409`。

## Permission Group Fallback / 权限组回退规则

- Non-admin users without custom groups use the regular-user group. Explicit custom groups replace that fallback; their permissions are combined by union and their quota limits retain the existing merge rules (zero means unlimited).
- 未分配自定义组的普通用户使用“普通用户”默认组；已分配自定义组时，仅合并显式分配的组，不再叠加默认组。多组功能权限取并集，配额沿用原有合并规则（数值 `0` 表示不限额，而不是禁止使用）。
- A group with no permissions does not grant access to protected mail or admin APIs. It does not deny permissions granted by another explicit group, disable the account, or block public login pages.
- 零功能组不授予受保护的邮箱或后台 API 权限，但不会否决另一个显式组授予的权限，也不等同于停用账户或禁止访问公开登录页。已有登录会话和 API Token 在后续请求中使用最新权限。

**Upgrade note / 升级注意：** existing custom-group users no longer inherit regular-user permissions or higher default quotas. Before upgrading, explicitly add required permissions and quotas to their custom groups. This authorization tightening does not delete existing mailboxes or messages.

现有自定义组用户升级后不再继承普通组的功能权限或较高配额。升级前应核对并在自定义组中显式补齐所需权限与配额；该权限收紧不会删除已有邮箱或邮件。

## Backup Destination Administration / 备份地点管理

These session-authenticated routes require an actual super administrator (`user.role=admin`), not a permission group with `admin.settings.*`. They are not part of the bearer-token `/api/open/v1` API described by `openapi.json`.

以下接口仅允许真正的超级管理员，普通系统设置管理员不能调用；所有响应均不回显凭据。完整字段及密钥运维说明见 [备份地点管理](backup-admin.md)。已接通 SQLite 在线快照、PostgreSQL/MySQL 原生导出备份、每日计划、Drive OAuth、既有密文上传及历史，以及远端发现和隔离恢复。可选主机维护交接只接受预批准计划 ID 和已认证恢复任务，不给 API Docker socket 或任意命令权限；操作、停服及覆盖由独立 root helper 控制。

| Endpoint | Semantics / 语义 |
|------|---------|
| `GET /api/admin/backups/destinations` | `{encryptionConfigured, revision, items}`，仅返回配置元数据和凭据存在标志 |
| `POST /api/admin/backups/destinations` | 新增独立地点；传入当前 `revision` 及完整初始凭据，成功 `201` |
| `POST /api/admin/backups/destinations/{id}` | 更新地点；传入当前 `revision`，同地址下凭据留空保留，类型不可变 |
| `DELETE /api/admin/backups/destinations/{id}` | JSON body 为 `{revision}`；仅删除配置，不删除远端备份 |
| `GET /api/admin/backups/artifacts` | `{available, items, maxBytes}`，仅列出宿主机发布的认证密文目录；不接收文件路径 |
| `GET /api/admin/backups/capabilities` | `{onlineBackupAvailable, restoreAvailable, discoveryAvailable, restoreMaxBytes, driveOAuthAvailable, encryptionMode?, recipient?, reason?}`；独立发现不依赖本地归档目录，恢复大小上限以 `restoreMaxBytes` 为准；Drive 标志仅表示 OAuth 客户端配置可用，地点是否授权看 `credentialsSet`；不返回密码、私钥、客户端 secret 或本地路径 |
| `GET /api/admin/backups/encryption` | `{mode,configured,passwordSet,recipient,revision,environmentKeyConfigured}`；`mode` 仅为 `password`；未设置密码（含旧公钥配置）时 `configured/passwordSet=false`、`recipient=""`，初始无记录的 `revision="0"`；设置后 `recipient` 为不透明密码配置代，不返回密码；`environmentKeyConfigured` 为废弃兼容字段，恒为 `false` |
| `POST /api/admin/backups/encryption` | `{revision,mode,password,confirmPassword,currentPassword?}`；仅接受 `mode=password`，管理员须自行输入并确认新密码；已有密码时修改须原备份密码；不自动生成密码，不接受切换到公钥模式 |
| `GET /api/admin/backups/schedules` | `{revision, items}`，每地点独立计划，返回启停、执行周期及适用参数、IANA 时区、下次触发、最近入队 ID 和安全错误码；不返回私有锚点、配置代或凭据 |
| `POST /api/admin/backups/destinations/{id}/schedule` | `{revision,destinationsRevision,expectedRecipient,enabled,timezone,period?,time?,minute?,weekdays?,dayOfMonth?,interval?,unit?}`；周期参数见下文，启用前绑定当前加密配置及地点配置，CAS 防陈旧更新 |
| `POST /api/admin/backups/destinations/{id}/retention` | `{revision, keepLast, confirm}`；`keepLast` 为 0–100，0 禁用旧备份清理，正数须 `confirm=true`；地点配置版本须匹配，成功 `200 {ok:true}` |
| `GET /api/admin/backups/drive/client` | 返回 `{source,configured,editable,clientId,clientSecretSet,revision,redirectUri}`；来源为 `environment/database/none`，不返回 Client Secret |
| `POST /api/admin/backups/drive/client` | `{revision,clientId,clientSecret}`；仅未由环境变量管理时可写，加密保存后即时生效；同 Client ID 可留空保留密钥，换 ID 必须填写新密钥；成功 `200 {ok:true}` |
| `POST /api/admin/backups/destinations/{id}/drive/authorize` | `{revision}`，返回固定 Google `authorizationUrl`；不接受客户端令牌、私钥或回调 URL |
| `GET /api/admin/backups/drive/oauth/callback` | 同发起超级管理员会话完成授权；单次 state/PKCE，成功或失败均重定向固定管理页，不回显 provider 信息 |
| `POST /api/admin/backups/snapshots` | `{destinationIds, requestId, destinationsRevision, expectedRecipient}`；须已自设备份密码，绑定当前密码配置代并入队，立即返回 `202` 及任务，不接受本地路径或私钥 |
| `POST /api/admin/backups/discoveries` | `{destinationId, destinationsRevision, requestId, sourceFolderId?}`；单地点后台读取认证云索引，立即返回 `202` 的 `kind=discover` 任务；仅 Drive 可显式选原文件夹，不修改地点配置 |
| `GET /api/admin/backups/jobs/{id}/discovery?cursor=...` | 仅成功且 ready 的发现任务可读；每页最多 32 条 `{id,originalDestinationId,objectKey,sha256,bytes,completedAt}`，服务端返回 `nextCursor`，最多 128 条；游标不能跨任务 |
| `POST /api/admin/backups/restores` | `{sourceJobId,destinationId,expectedSHA256,destinationsRevision,requestId,encryptionMode?,identity?,backupPassword?,password,twoFactorCode?,confirm}`；`encryptionMode=key`（默认）用 `identity`，`password` 模式用 `backupPassword`，不可混传；`password` 字段始终是当前管理员重新认证密码；从发现结果恢复再附 `discoveryEntryId`；绝不接受对象名、endpoint 或本地路径 |
| `GET /api/admin/backups/maintenance/plans` | `{available,items:[{id,templateSHA256,driver,queueQuarantine}]}`；仅返回 root helper 预批准计划的安全元数据；未配置/不可用时 `200 {available:false,items:[]}`，不返回 socket、路径或密钥 |
| `POST /api/admin/backups/maintenance/requests` | `{sourceJobId,planId,templateSHA256,requestId,password,twoFactorCode?,confirm:true}`；源必须为成功、ready、未取消的在线恢复任务，driver 与计划匹配；密码/TOTP 重新认证和限流后提交本地主机 helper，返回 `202` 安全状态；不接受私钥、路径、命令、UID/GID 或 DSN |
| `GET /api/admin/backups/maintenance/requests/{id}` | 查询 helper 的持久安全状态 `{version,id,planId,webJob,state,phase,errorCode?,createdAt,updatedAt,progress?:{step,startedAt}}`；仅当前超级管理员会话，不依赖原恢复数据库仍保留旧任务或原发起人会话 |
| `GET /api/admin/backups/jobs?cursor=...` | `{items, nextCursor}`，每页最多 20 条；游标由服务端返回 |
| `POST /api/admin/backups/jobs` | `{artifactId, destinationIds, requestId, destinationsRevision}`，校验后入队并立即返回 `202` 及任务，不在 HTTP 请求中上传 |
| `GET /api/admin/backups/jobs/{id}` | 查询任务及逐地点结果；`?download=1` 下载同一脱敏 JSON 报告 |
| `POST /api/admin/backups/jobs/{id}/cancel` | 返回 `202`；排队任务移出队列，运行任务异步取消，不删除远端对象 |
| `POST /api/admin/backups/jobs/{id}/resume` | `{destinationsRevision}`；返回 `202` 及任务，仅续传符合条件的失败密文目标，保留已成功结果；限制见下文 |

并发修改返回 `409`，错误/缺失加密密钥返回 `503`，无效配置返回 `400`，数量或配置体积达到上限返回 `413`。改变远端地址须重新填写完整凭据；更新 S3 密钥对时不会保留旧会话令牌。

备份新密码须为 8–128 个 Unicode 字符（按码点计数）、非全空白且不含控制字符，首尾空格不修剪；当前备份密码错误返回 `403`。密码通过 `LANQIN_BACKUP_SECRET_KEY` 加密后保存在既有 `system_settings`；GET 仅返回状态与不透明配置代。未设置密码时不能新建或启用计划备份，即使旧 `.env` 仍有 `LANQIN_BACKUP_RECIPIENT` 也不会自动启用或生成密码。更换密码只影响新归档，旧归档不会自动改密，仍需当时的历史密码或 age 私钥；历史公钥归档恢复及原始 CLI 显式公钥参数仍兼容。密码归档可用 CLI `restore --password-file` 跨服务器离线解密，但云端自动发现仍要求原索引主密钥与云端访问权限；`LANQIN_BACKUP_SECRET_KEY` 是加密配置/索引认证主密钥，不是归档恢复密码，备份密码不能替代索引信任。

8–128 字符限制仅用于新设置或修改的密码；旧规则下已保存的密码继续可读、可执行备份及验证旧密码，历史归档恢复也不受新长度限制影响。字符按 Unicode 码点计数，不按 UTF-8 字节或浏览器 UTF-16 长度计数，不进行 Unicode 归一化。

计划 `period` 省略时兼容旧 `daily`；仅提交所选周期适用的字段：

| period | 周期参数与语义 |
| --- | --- |
| `daily` | `time:"HH:MM"`，按 `timezone` 每日执行 |
| `hourly` | `minute:0..59`，每个本地小时的指定分钟；重复小时只选早一次 |
| `weekly` | `time` 与 `weekdays:[0..6]`，0 为星期日，至少一天，不可重复 |
| `monthly` | `time` 与 `dayOfMonth:1..31`；月份不足所选日时取月底 |
| `interval` | `interval` 与 `unit:"minutes"|"hours"|"days"`；分别为 5–527040 分钟、1–8760 小时或 1–366 天，以服务端新配置锚点计算固定时长，首轮在一个完整间隔后执行 |

所有周期仍要求明确 IANA `timezone`，`hourly/interval` 可省略 `time`；固定间隔按绝对时长计算，不受 DST 影响。客户端不能提交 `anchorAt`。暂不支持秒级计划、任意 cron 或脚本。保存新计划不会立即创建备份；立即执行复用 `POST /api/admin/backups/snapshots`，可在计划关闭时单地点手动创建，不改变计划游标。去重以地点、配置代和实际 UTC 触发点为准；错过多期只补最近一期，队列满时保留未消费的触发点。

上传任务最多选择 16 个已启用地点，`requestId` 为 16–80 个字母、数字、`_` 或 `-`，同一用户、同一 ID 和同一请求重试不重复建任务；更换请求内容返回 `409`。地点版本必须来自当前列表；最多 16 个待执行任务，队列满返回 `429`。逐地点失败不是 HTTP 入队失败，需查询任务结果。取消/进程中断时远端可能已接收数据，不能把取消当作回滚。地点列表的 `lastSuccessAt` 仅代表同一配置下最近被远端接受的上传，不代表恢复演练通过。

续传仅接受 `failed/partial/interrupted`、未请求取消、存在传输检查点且仍有失败密文目标的非恢复任务，每个任务最多续传 10 次。服务端重新验证本地认证密文、当前地点版本、失败目标配置及检查点；目标须仍启用，Drive 须仍授权。已进入排队或运行的续传请求重试返回同一任务。不符合续传条件返回 `409 backup_resume_unavailable`；仅恢复索引发布失败而密文全部成功时不能通过此接口重发索引。

逐地点结果可包含 `index_state`（`succeeded` 或 `failed`）和安全分类 `index_error_code`，表示密文完整回读后认证云端恢复索引的发布结果；它们与密文的 `state/object_key/completed_at` 分开。索引失败仍保留成功密文收据，任务报告 `partial` 和 `recovery_index_publish_failed`，该地点不执行本轮旧备份清理。旧任务没有这些字段，不追认为已发布独立恢复索引。索引主密钥和 HMAC 派生材料不进入响应，见 [恢复索引](backup-discovery.md)。

发现任务复用队列、跨进程租约、取消和中断处理，`phase=queued/discovering/completed`，返回 `discovery:{count,ready,sourceFolderId?}`。结果按 32 条独立加密分页，只在成功完成后开放，失败不返回部分库存。发现不改变最近上传成功时间或触发清理；从其条目恢复仍验证当前地点配置、签名来源、摘要/字节数和重新认证。Drive 保留索引原地点 ID 与原 folder，用当前已授权凭据下载，不把新配置 ID 当作旧媒体归属。索引认证仅证明观察到历史收据，不证明列表完整、最新或文件当前仍存在。

维护请求的 host ID 是 `SHA256(UTF8(user.id + ":" + requestId))` 的前 16 字节小写 hex，不带前缀；客户端应在 POST 前持有它，响应丢失后查询同一 ID，不自动重新 POST。`409 backup_maintenance_conflict` 表示原批准摘要/请求不匹配，`404 backup_maintenance_not_found` 不表示已回滚或安全失败，未知 helper 错误统一 `503 backup_maintenance_unavailable`。状态 `state` 仅为 `queued/preparing/maintaining/succeeded/failed/needsRecovery`，`phase` 仅为 `queued/preparing/importing/maintenance/completed/interrupted`；不能把已排队或 Web 验证完成当成生产切换成功。可选 `progress` 只返回固定阶段 `step` 与该阶段起始时间 `startedAt`，不返回执行器日志、主机路径或文件名；旧 helper/历史记录省略时以 `phase` 降级显示。阶段为 `queued/checking-source/copying/checking-copy/importing/preflight/stopping/installing/validating/committing/starting/health-check/rolling-back/recovering-original/completed`；数据库类型和失败恢复路径可跳过不适用阶段，阶段序号不代表百分比或剩余时间。主机停服会导致 API 短时不可达，安装会撤销旧会话；断连时客户端应明确显示最后已知状态与时间，不能把本地计时器当作实时进度。仅重试 GET，重新登录后才可继续认证查询；401、404 或网络恢复均不能视为切换成功。配置和部署边界见 [主机维护交接](backup-maintenance-host.md)。

新建备份复用同一队列与资源限额，不另开无限并发 worker。任务 `kind` 为 `upload`、`snapshot`、`restore` 或 `discover`，`status` 沿用排队/运行/终态。`phase` 是阶段而非百分比：备份/上传使用 `queued/collecting/encrypting/uploading/retaining/completed` 中适用的阶段，隔离恢复使用 `downloading/decrypting/completed`，发现使用 `queued/discovering/completed`。snapshot 未生成归档时 `artifact.id` 为空，不应展示虚假的 SHA 或时间；生成后才附入经过认证发布的 artifact。`summary` 只包含日期、计数、字节及备份运行态清理标志，不含原始清单、来源路径、邮件 ID 或凭据。所有运行阶段可请求取消；配置变化后排队任务不会悄悄更改加密目标，而会失败要求重新确认。

## Health Endpoints / 健康检查

Health endpoints do not require authentication and never include database DSNs, storage paths, or underlying errors in their responses.

健康检查接口无需认证，响应不会包含数据库 DSN、存储路径或底层错误。

| Endpoint | Semantics / 语义 |
|------|---------|
| `GET /livez` | Process liveness only; returns `200` while the API process can serve HTTP / 仅检查 API 进程存活，能处理 HTTP 时返回 `200` |
| `GET /readyz` | Checks database, schema, storage, and enabled workers; returns `503` when unavailable / 检查数据库、schema、存储和已启用 worker，不可用时返回 `503` |
| `GET /healthz` | Backward-compatible alias of `/readyz` / `/readyz` 的向后兼容别名 |

## Error Responses

All API errors return JSON with this structure:

所有接口的错误都以如下 JSON 结构返回：

```json
{
  "error": "error message"
}
```

**Important**: The API uses `DisallowUnknownFields()` for JSON parsing. Sending fields not defined in the request schema will result in a `400 Bad Request` error.

**重要提示**：接口在解析 JSON 时启用了 `DisallowUnknownFields()`。如果请求体中包含 schema 未定义的字段，将返回 `400 Bad Request` 错误。

Examples:

示例：

```json
{
  "error": "invalid token"
}
```

```json
{
  "error": "domain not found"
}
```

```json
{
  "error": "localPart is required"
}
```

## Authentication

Open API requests must use a Bearer API Token:

Open API 请求必须使用 Bearer API Token：

```http
Authorization: Bearer lq_xxx
```

Create tokens in **Profile / API Token**. The plain token is shown only once after creation, so store it securely and revoke it if it may have leaked.

请在 **个人中心 / API Token** 中创建 Token。明文 Token 只会在创建后显示一次，请安全保存；如果怀疑泄露，应立即撤销并重新创建。

Created token example:

创建后的 Token 示例：

```json
{
  "token": "lq_xxx"
}
```

Tokens created without a custom expiration default to 90 days. You can disable or revoke tokens from the same profile page.

如果没有自定义到期时间，Token 默认 90 天后过期。你可以在同一个个人中心页面中禁用或撤销 Token。

Each token has independent scopes. Scopes only reduce the permissions of the owning user; they never grant permissions the user does not already have. Existing tokens created before scope support are migrated to `*` for compatibility.

每个 Token 都有独立 scope。scope 只会收缩 Token 所属用户已有的权限，不会授予用户原本没有的权限。scope 功能上线前创建的 Token 会迁移为 `*`，以保持兼容。

| Scope | Purpose |
|---|---|
| `domains:read` / `domains:write` | View or manage sending domains |
| `mailboxes:read` / `mailboxes:write` | View or manage mailboxes; password reset is a write operation |
| `messages:read` / `messages:send` / `messages:manage` | Read messages/status, send, or retry/cancel |
| `aliases:read` / `aliases:write` | View or manage aliases |
| `dns:read` / `dns:check` | View required records or execute DNS checks |
| `*` | Compatibility wildcard; avoid for new integrations |

## Permissions

All Open API endpoints require an API token with appropriate permissions and role requirements:

所有 Open API 接口都需要具备相应权限和角色的 API Token：

| Endpoint group | Required scope | Role |
|---|---|---|
| Domains | `domains:read` or `domains:write` | admin |
| Mailboxes | `mailboxes:read` or `mailboxes:write` | admin |
| DNS | `dns:read` or `dns:check` | admin |
| Aliases | `aliases:read` or `aliases:write` | admin |
| Send / status / messages | `messages:send`, `messages:read`, or `messages:manage` | user or admin |

**Notes:**
- Admin endpoints check for `requireAdminAccess` (role must be `admin`).
- Mail sending/reading endpoints work for regular users but only for mailboxes they own.
- Users can only read messages from their own active mailboxes.

**说明：**
- 域名和邮箱管理接口会检查 `requireAdminAccess`（角色必须为 `admin`）。
- 发信/读信接口对普通用户也可用，但只能操作自己拥有的邮箱。
- 用户只能读取自己拥有的 active 邮箱中的邮件。

## Domains

### List domains

```http
GET /api/open/v1/domains
Authorization: Bearer lq_xxx
```

**Status:** `200 OK`

**Response:**

```json
{
  "items": [
    {
      "id": "dom_xxx",
      "name": "example.com",
      "status": "active",
      "dkimSelector": "lanqin",
      "dkimPublicKey": "v=DKIM1; k=rsa; p=MIIBIjANBgkq...",
      "dnsStatus": "unchecked",
      "dnsCheckedAt": null,
      "createdAt": "2026-06-29T00:00:00Z"
    }
  ]
}
```

**Field descriptions:**
- `status`: `active` or `disabled`
- `dnsStatus`: `unchecked` (initial), `ok` (all DNS records verified), or `error` (verification failed)
- `dnsCheckedAt`: Timestamp of last DNS check (nullable)
- `dkimPublicKey`: Public key for DKIM signing (omitted in some contexts)

**字段说明：**
- `status`：`active` 或 `disabled`
- `dnsStatus`：`unchecked`（初始）、`ok`（所有 DNS 记录校验通过）或 `error`（校验失败）
- `dnsCheckedAt`：上次 DNS 检查的时间戳（可为 null）
- `dkimPublicKey`：用于 DKIM 签名的公钥（部分场景下会省略）

**Note:** This endpoint returns all domains without pagination.

**注意：** 该接口一次性返回所有域名，不分页。

### Create domain

```http
POST /api/open/v1/domains
Authorization: Bearer lq_xxx
Content-Type: application/json

{
  "name": "example.com"
}
```

**Status:** `201 Created`

**Response:**

```json
{
  "id": "dom_xxx",
  "name": "example.com",
  "status": "active",
  "dkimSelector": "lanqin",
  "dkimPublicKey": "v=DKIM1; k=rsa; p=MIIBIjANBgkq...",
  "dnsStatus": "unchecked",
  "dnsCheckedAt": null,
  "createdAt": "2026-06-29T00:00:00Z"
}
```

**Notes:**
- Domain name is automatically normalized to lowercase
- DKIM keys are generated automatically
- Initial `dnsStatus` is `unchecked`

**说明：**
- 域名会自动规范化为小写
- DKIM 密钥会自动生成
- 初始 `dnsStatus` 为 `unchecked`

### Get domain

```http
GET /api/open/v1/domains/{id}
Authorization: Bearer lq_xxx
```

**Status:** `200 OK` or `404 Not Found`

**Response:** Same as domain object in list response.

**响应：** 与列表接口中的 domain 对象结构相同。

### Update domain status

```http
POST /api/open/v1/domains/{id}
Authorization: Bearer lq_xxx
Content-Type: application/json

{
  "status": "active"
}
```

**Status:** `200 OK` or `404 Not Found`

**Request body:**
- `status`: Must be `active` or `disabled`

**请求体：**
- `status`：必须为 `active` 或 `disabled`

**Response:** Updated domain object.

**响应：** 更新后的 domain 对象。

**Note:** This endpoint uses `POST` (not `PATCH`/`PUT`) for simplicity in client implementations.

**注意：** 该接口使用 `POST`（而非 `PATCH`/`PUT`），以简化客户端实现。

### Delete domain

```http
DELETE /api/open/v1/domains/{id}
Authorization: Bearer lq_xxx
```

**Status:** `200 OK`, `404 Not Found`, or `400 Bad Request`

**Response:**

```json
{
  "ok": true
}
```

**Error cases:**
- `400`: Domain still has mailboxes (must delete mailboxes first)
- `404`: Domain not found

**错误情况：**
- `400`：域名下仍有邮箱（需先删除邮箱）
- `404`：域名不存在

## Mailboxes

### List mailboxes

```http
GET /api/open/v1/mailboxes
Authorization: Bearer lq_xxx
```

**Status:** `200 OK`

**Response:**

```json
{
  "items": [
    {
      "id": "mbx_xxx",
      "userId": "usr_xxx",
      "userEmail": "alice@example.com",
      "domainId": "dom_xxx",
      "localPart": "alice",
      "address": "alice@example.com",
      "displayName": "Alice",
      "quotaMb": 1024,
      "status": "active",
      "createdAt": "2026-06-29T00:00:00Z"
    }
  ]
}
```

**Note:** This endpoint returns all mailboxes without pagination.

**注意：** 该接口一次性返回所有邮箱，不分页。

### Create mailbox

The management UI's **Add mailbox** action (`POST /api/admin/mailboxes`) only attaches a mailbox to an active, existing `userId` and inherits that user's password. Create login users separately in **User Management** (`POST /api/admin/users`). It does not create users or change their password or role; legacy `password`, `role`, and `ownerEmail` fields are ignored. The public OpenAPI endpoint below retains its existing owner-resolution and password behavior.

管理界面的**添加邮箱**（`POST /api/admin/mailboxes`）仅向已启用的已有 `userId` 追加邮箱，并沿用该用户的密码。登录用户应在**用户管理**（`POST /api/admin/users`）中单独创建；添加邮箱不会创建用户，也不会修改用户密码或身份，旧客户端传入的 `password`、`role` 和 `ownerEmail` 字段会被忽略。下方对外 OpenAPI 保持原有的拥有者解析和密码行为。

```http
POST /api/open/v1/mailboxes
Authorization: Bearer lq_xxx
Content-Type: application/json

{
  "domainId": "dom_xxx",
  "localPart": "alice",
  "displayName": "Alice",
  "password": "Password123!",
  "quotaMb": 1024,
  "ownerEmail": "alice@example.com"
}
```

**Status:** `201 Created`

**Request fields:**

| Field 字段 | Required 必填 | Description 说明 |
|-------|----------|-------------|
| `domainId` | Yes | ID of an existing domain / 已存在域名的 ID |
| `localPart` | Yes | Local part of the address. Normalized to lowercase; only `a-z 0-9 . _ % + -` are kept, other characters stripped / 地址本地部分。会规范化为小写，仅保留 `a-z 0-9 . _ % + -`，其余字符会被移除 |
| `password` | Yes | At least 8 characters. Used as the mailbox password / 至少 8 位，用作邮箱密码 |
| `displayName` | No | Defaults to the mailbox address if omitted / 省略时默认使用邮箱地址 |
| `quotaMb` | No | Mailbox quota in MB / 邮箱配额（MB） |
| `ownerEmail` | No | Owner's email. See owner resolution below / 拥有者邮箱，见下方拥有者解析规则 |
| `userId` | No | Bind to an existing user by ID. Takes precedence over `ownerEmail` / 绑定到已有用户的 ID，优先级高于 `ownerEmail` |

**Owner resolution:**
- If `userId` is provided, the mailbox is bound to that existing user (must be an active user).
- Otherwise, if `ownerEmail` is provided, LanQin Email looks up an active user with that email.
- If `ownerEmail` is omitted, the mailbox address is used as the owner email.
- If no active user with that email exists, a new user is created automatically.

**拥有者解析规则：**
- 如果传了 `userId`，邮箱会绑定到该已有用户（必须是启用状态的用户）。
- 否则，如果传了 `ownerEmail`，系统会查找该邮箱对应的启用用户。
- 如果省略 `ownerEmail`，则使用邮箱地址作为拥有者邮箱。
- 如果不存在对应的启用用户，系统会自动创建一个新用户。

**Response:** Created mailbox object (same shape as list response).

**响应：** 创建后的 mailbox 对象（结构与列表接口相同）。

This endpoint is not blocked by the owner's permission group mailbox limits (`maxMailboxes`, `maxMailboxesPerDay`), but the mailbox still counts towards both, which may leave the owner unable to create further mailboxes themselves.

本接口不受拥有者所在权限组的邮箱数量上限（`maxMailboxes`）与每日新建上限（`maxMailboxesPerDay`）约束，但创建的邮箱仍会计入两者，可能导致拥有者之后无法再自助创建邮箱。

### Get mailbox

```http
GET /api/open/v1/mailboxes/{id}
Authorization: Bearer lq_xxx
```

**Status:** `200 OK` or `404 Not Found`

**Response:** Mailbox object (same shape as list response).

**响应：** mailbox 对象（结构与列表接口相同）。

### Update mailbox

```http
POST /api/open/v1/mailboxes/{id}
Authorization: Bearer lq_xxx
Content-Type: application/json

{
  "displayName": "Alice Work",
  "quotaMb": 2048,
  "status": "active",
  "userId": "usr_xxx"
}
```

**Status:** `200 OK` or `404 Not Found`

All fields are optional. Omitted (or empty / non-positive) fields keep their current value. `status` can be `active` or `disabled`. When `userId` is provided, the target user must exist and be active.

所有字段均可选。省略（或为空 / 非正数）的字段会保留原值。`status` 可为 `active` 或 `disabled`。如果传了 `userId`，目标用户必须存在且处于启用状态。

**Response:** Updated mailbox object.

**响应：** 更新后的 mailbox 对象。

### Delete mailbox

```http
DELETE /api/open/v1/mailboxes/{id}
Authorization: Bearer lq_xxx
```

**Status:** `200 OK`, `404 Not Found`, or `400 Bad Request`

**Response:**

```json
{
  "ok": true
}
```

**Notes:**
- Deleting a mailbox also deletes all of its messages.
- If the token owner is deleting their own mailbox, it cannot be their last remaining mailbox (returns `400`).

**说明：**
- 删除邮箱会同时删除该邮箱下的所有邮件。
- 如果 Token 拥有者删除的是自己的邮箱，则不能删除最后一个邮箱（会返回 `400`）。

## Send Mail

```http
POST /api/open/v1/send
Authorization: Bearer lq_xxx
Idempotency-Key: invoice-2026-0001
Content-Type: application/json

{
  "mailboxId": "mbx_xxx",
  "to": ["bob@example.com"],
  "cc": [],
  "bcc": [],
  "subject": "Hello",
  "text": "Plain text body",
  "html": "<p>HTML body</p>",
  "attachments": [
    {
      "filename": "report.pdf",
      "contentType": "application/pdf",
      "contentBase64": "JVBERi0xLjQK..."
    }
  ]
}
```

**Status:** `201 Created`

**Request fields:**

| Field 字段 | Required 必填 | Description 说明 |
|-------|----------|-------------|
| `mailboxId` | Yes | Sending mailbox ID (must be owned by the token user) / 发信邮箱 ID（必须属于 Token 拥有者） |
| `to` | Yes | Recipient addresses (at least one recipient across to/cc/bcc, at most 100 after deduplication) / 收件人地址（to/cc/bcc 至少需有一个收件人，去重后最多 100 个） |
| `cc` | No | CC addresses / 抄送地址 |
| `bcc` | No | BCC addresses / 密送地址 |
| `subject` | No | Message subject / 邮件主题 |
| `text` | No | Plain text body / 纯文本正文 |
| `html` | No | HTML body / HTML 正文 |
| `attachments` | No | List of attachments, at most 20 (see below) / 附件列表，最多 20 个（见下方） |

**Attachment fields:**

| Field 字段 | Description 说明 |
|-------|-------------|
| `filename` | Attachment file name / 附件文件名 |
| `contentType` | MIME type, e.g. `application/pdf` / MIME 类型，如 `application/pdf` |
| `contentBase64` | Base64-encoded file content / Base64 编码的文件内容 |

Each attachment is limited by the sender's permission group (`maxAttachmentMb`, default 25 MB), and one message carries at most 20 attachments. Exceeding either returns `400`.

每个附件的大小受发信人所在权限组限制（`maxAttachmentMb`，默认 25 MB），单封邮件最多 20 个附件。超出任一限制都会返回 `400`。

**Response:**

```json
{
  "id": "mail_xxx",
  "queueId": "snd_xxx",
  "status": "queued",
  "messageId": "mail_xxx",
  "rfcMessageId": "<msg_xxx@example.com>",
  "mailboxId": "mbx_xxx",
  "mailboxAddress": "alice@example.com",
  "subject": "Hello",
  "recipients": ["bob@example.com"],
  "attemptCount": 0,
  "maxAttempts": 5,
  "createdAt": "2026-06-29T00:00:00Z"
}
```

**Response fields:**

| Field 字段 | Description 说明 |
|-------|-------------|
| `id` | Send identifier; use it with `GET /api/open/v1/send/{id}` / 发信标识，可配合 `GET /api/open/v1/send/{id}` 使用 |
| `queueId` | SMTP queue item id. Omitted when the message was only `accepted` / SMTP 队列项 ID；仅 `accepted` 时不返回 |
| `status` | Delivery status, see values below / 投递状态，见下方取值 |
| `messageId` | Internal stored message id / 内部存储的消息 ID |
| `rfcMessageId` | RFC 5322 `Message-ID` header / RFC 5322 的 `Message-ID` 头 |
| `mailboxAddress` | Sending mailbox address / 发信邮箱地址 |
| `recipients` | Deduplicated recipients (to + cc + bcc) / 去重后的收件人（to + cc + bcc） |
| `attemptCount` / `maxAttempts` | Delivery attempt counters (queue only) / 投递尝试次数（仅队列项返回） |
| `nextAttemptAt` / `lastError` | Next retry time / last delivery error (present when applicable) / 下次重试时间 / 最近一次投递错误（在适用时返回） |
| `updatedAt` / `deliveredAt` | Update / delivery timestamps (present when applicable) / 更新 / 投递时间戳（在适用时返回） |

When SMTP delivery is not configured, the message can be stored as accepted without a queue item:

如果没有配置 SMTP 投递，邮件可能只会进入 `accepted` 状态，不会产生 `queueId`。

`id` is always the stable stored send id (`mail_*`). `queueId` is the queue item (`snd_*`) and may be absent. A repeated request with the same `Idempotency-Key` and identical body returns the original send with `200` and `Idempotency-Replayed: true`; reusing the key with a different body returns `409`. Keys are retained for 24 hours.

`id` 始终是稳定的发送邮件 ID（`mail_*`）；`queueId` 是队列项 ID（`snd_*`），可能不存在。相同 `Idempotency-Key` 与相同请求体重试时返回原发送结果、状态码 `200`，并带 `Idempotency-Replayed: true`；相同 key 配不同请求体返回 `409`。key 保留 24 小时。

Current status values:

当前状态取值：

- `accepted`: message was accepted and stored, but no SMTP queue item exists.
- `queued`: queued for SMTP delivery.
- `sending`: currently being delivered.
- `relayed`: the configured upstream SMTP server accepted the message; this is not final recipient delivery.
- `failed`: delivery failed and may be retried.
- `canceled`: delivery was canceled.
- `delivered`, `bounced`, `complained`, `rejected`, `deferred`: final per-recipient provider/DSN event.
- `partial`: final events currently differ between recipients or only cover part of the recipient list.

<br>

- `accepted`：邮件已被接受并存储，但没有 SMTP 队列项。
- `queued`：已进入 SMTP 投递队列。
- `sending`：正在投递中。
- `relayed`：配置的上游 SMTP 已接受邮件，但这不代表最终收件成功。
- `failed`：投递失败，可能会重试。
- `canceled`：投递已取消。
- `delivered`、`bounced`、`complained`、`rejected`、`deferred`：每个收件人的最终供应商或 DSN 事件。
- `partial`：不同收件人的最终状态不同，或当前只收到了部分收件人的事件。

**Error cases:**

| Status 状态码 | Cause 原因 |
|--------|-------|
| `400` | No recipients / more than 100 recipients / invalid MIME / attachment too large or too many attachments / 无收件人、收件人超过 100 个、MIME 无效、附件过大或附件数量过多 |
| `403` | Sender address is not authorized / 发信地址未被授权 |
| `404` | Mailbox not found or not owned by the token user / 邮箱不存在或不属于 Token 拥有者 |
| `429` | SMTP send rate limit exceeded / 超过 SMTP 发信频率限制 |
| `507` | Mailbox quota exceeded / 邮箱配额已满 |

Final delivery events are exposed in `recipientStatuses` and through `GET /api/open/v1/send/{id}/events`.

最终投递事件会出现在 `recipientStatuses`，完整时间线可通过 `GET /api/open/v1/send/{id}/events` 获取。

## Send Status

```http
GET /api/open/v1/send/{id}
Authorization: Bearer lq_xxx
```

**Status:** `200 OK` or `404 Not Found`

`id` can be the value returned by `POST /api/open/v1/send`. If a queue item exists, it can also be the queue id.

`id` 可以使用发信接口返回的 `id`；如果存在队列项，也可以使用 `queueId`。

**Response:** Same shape as the `POST /api/open/v1/send` response. Only messages belonging to the token user's mailboxes are returned; otherwise `404`.

**响应：** 结构与 `POST /api/open/v1/send` 的响应相同。只会返回属于 Token 拥有者邮箱的邮件，否则返回 `404`。

## Received Messages

```http
GET /api/open/v1/mailboxes/{id}/messages?folder=Inbox&limit=30&cursor=opaque&q=keyword
Authorization: Bearer lq_xxx
```

**Status:** `200 OK` or `404 Not Found`

Query parameters:

查询参数：

- `folder`: folder name. Defaults to `Inbox`; use `all` for all folders.
- `limit`: page size, defaults to `30`, maximum `100`.
- `cursor`: opaque stable cursor. Pass back `nextCursor` unchanged. Numeric offsets remain accepted for compatibility.
- `q`: optional search keyword. Matches subject, from, to, snippet, and body text.

<br>

- `folder`：文件夹名称。默认为 `Inbox`；使用 `all` 表示所有文件夹。
- `limit`：每页数量，默认 `30`，最大 `100`。
- `cursor`：数字偏移量。把上一次响应中的 `nextCursor` 传回即可获取下一页。
- `q`：可选搜索关键词。会匹配主题、发件人、收件人、摘要和正文。

Response:

响应：

```json
{
  "items": [
    {
      "id": "mail_xxx",
      "mailboxId": "mbx_xxx",
      "folder": "Inbox",
      "messageId": "<message@example.com>",
      "subject": "Hello",
      "from": "sender@example.com",
      "to": ["alice@example.com"],
      "receivedAt": "2026-06-29T00:00:00Z",
      "snippet": "Preview text",
      "isRead": false,
      "hasAttachments": false
    }
  ],
  "nextCursor": ""
}
```

`nextCursor` is empty when there are no more pages. Otherwise it contains the offset to pass as `cursor` for the next request.

当没有更多分页时，`nextCursor` 为空字符串；否则应将它原样作为下一次请求的 `cursor` 传入。

Users can only read messages from their own active mailboxes. Fetch message bodies and attachment metadata with `GET /api/open/v1/messages/{id}`; download an owned attachment with `GET /api/open/v1/attachments/{id}`.

用户只能读取自己拥有的 active 邮箱。

## Additional V1 Endpoints / 其他 V1 接口

- `GET /api/open/v1/send`: paginated send records.
- `GET /api/open/v1/send/{id}/events`: queue audit and final delivery events.
- `POST /api/open/v1/send/{id}/retry`: retry a failed queue item.
- `POST /api/open/v1/send/{id}/cancel`: cancel a queued or failed item.
- `POST /api/open/v1/mailboxes/{id}/password`: reset the owner user's password and all mailbox passwords owned by that user. This is a containment action: it also ends every session of that user and disables their API tokens.
- `GET /api/open/v1/domains/{id}/dns-records` and `POST .../dns-check`: DNS configuration and check.
- `/api/open/v1/aliases`: alias CRUD.

Domain names and mailbox addresses are immutable. Renaming them requires a storage/identity migration and is intentionally not exposed as a normal update operation.

域名名称和邮箱地址不可直接修改。重命名需要迁移存储路径及身份信息，因此不作为普通更新操作开放。

## Delivery Event Webhook / 投递事件回调

Configure `LANQIN_DELIVERY_WEBHOOK_SECRET`, then post up to 100 events to `POST /api/open/v1/delivery-events`. This endpoint does not accept an API Token. Set the Unix timestamp in `X-LanQin-Timestamp`, compute `HMAC-SHA256(secret, timestamp + "." + rawBody)`, and send the lowercase hexadecimal digest as `X-LanQin-Signature: sha256=<digest>`. Timestamps outside five minutes are rejected. `(provider, event id)` is idempotent.

配置 `LANQIN_DELIVERY_WEBHOOK_SECRET` 后，可向 `POST /api/open/v1/delivery-events` 一次提交最多 100 条事件。该接口不接受 API Token。将 Unix 时间戳放入 `X-LanQin-Timestamp`，计算 `HMAC-SHA256(secret, timestamp + "." + 原始请求体)`，再以 `X-LanQin-Signature: sha256=<小写十六进制>` 发送。超过五分钟的时间戳会被拒绝；`(provider, event id)` 具备幂等性。

Accepted event statuses: `delivered`, `bounced`, `complained`, `rejected`, `deferred`. Every event must identify an existing send using `queueId`, `messageId`, or `rfcMessageId`, and its recipient must belong to that send.

## Outbound Status Webhook / 主动状态推送

Set `LANQIN_STATUS_WEBHOOK_URL` and `LANQIN_STATUS_WEBHOOK_SECRET` to receive status changes proactively. Events are persisted in a SQLite outbox before delivery. Non-2xx responses are retried with backoff up to 10 attempts. Delivered and retry-exhausted records are removed after 30 days.

设置 `LANQIN_STATUS_WEBHOOK_URL` 和 `LANQIN_STATUS_WEBHOOK_SECRET` 后，可主动接收状态变化。事件会先持久化到 SQLite outbox，非 2xx 响应会按退避策略重试，最多 10 次；已送达和重试耗尽的记录会在 30 天后清理。

Outbound requests include `X-LanQin-Webhook-Id`, `X-LanQin-Timestamp`, and `X-LanQin-Signature`. Signature calculation is the same HMAC-SHA256 construction used by the inbound delivery-event endpoint: `HMAC(secret, timestamp + "." + rawBody)`. Event types include `send.accepted`, `send.queued`, `send.retry`, `send.delivered` (upstream SMTP accepted), `send.failed`, `send.canceled`, and `delivery.<final-status>`.

出站请求包含 `X-LanQin-Webhook-Id`、`X-LanQin-Timestamp` 和 `X-LanQin-Signature`。签名算法与入站投递事件相同：`HMAC(secret, timestamp + "." + 原始请求体)`。事件类型包括 `send.accepted`、`send.queued`、`send.retry`、`send.delivered`（上游 SMTP 接受）、`send.failed`、`send.canceled` 和 `delivery.<最终状态>`。

The target must be a public HTTPS URL by default. Redirects, URL credentials, loopback, private, link-local, and unspecified addresses are rejected. `LANQIN_STATUS_WEBHOOK_ALLOW_PRIVATE_HOSTS=true` relaxes this for explicitly trusted private deployments and also permits HTTP.

目标地址默认必须是公网 HTTPS。重定向、URL 用户信息、loopback、私网、链路本地和未指定地址都会被拒绝。只有明确可信的私有部署才应设置 `LANQIN_STATUS_WEBHOOK_ALLOW_PRIVATE_HOSTS=true`；开启后也允许 HTTP。

## Webmail Message Threads / Webmail 邮件会话

Authenticated Webmail users with `mail.read` can list one representative message per conversation and load all messages in a conversation:

- `GET /api/mail/threads?mailboxId={id}` lists the latest message for each thread in the selected mailbox.
- `GET /api/mail/messages/{messageId}/thread` returns all messages sharing that message's thread, ordered oldest first.

已登录且具备 `mail.read` 权限的用户可以按会话查看邮件：以上接口都会校验当前用户对邮箱的读取权限；跨用户或无权邮箱统一返回 `404`，不会因线程 ID 泄露其他用户邮件。

## Telegram Incoming Mail Notifications / Telegram 收件通知

Set `LANQIN_NOTIFICATION_SECRET_KEY` to enable per-user Telegram notification settings. The following authenticated endpoints require the `mail.rules.manage` permission:

- `GET /api/me/telegram`: read availability and the current non-secret settings.
- `POST /api/me/telegram`: save `{ "botToken": "...", "chatId": "...", "enabled": true }`. An empty `botToken` keeps the existing encrypted token.
- `DELETE /api/me/telegram`: delete the user's settings and pending notifications.
- `POST /api/me/telegram/test`: send one test message; requests are limited to one per user every 10 seconds.

配置 `LANQIN_NOTIFICATION_SECRET_KEY` 后，可启用用户级 Telegram 通知。以上接口均要求登录并具备 `mail.rules.manage` 权限；响应只返回 `tokenSet`，不会返回 Bot Token 明文。

Add `{ "type": "telegram" }` to a mail rule's `actions` array. Matching new Inbox messages are written to a persistent outbox and delivered asynchronously. The event key is unique per rule and message. Telegram rate-limit responses honor `retry_after`; other transient failures use exponential backoff, up to 10 attempts. Applying a rule to existing messages never sends Telegram notifications.

在收件规则的 `actions` 中加入 `{ "type": "telegram" }`。新进入 Inbox 且命中规则的邮件会先写入持久化 outbox，再异步发送；同一规则和邮件只会入队一次。Telegram 限流响应会遵循 `retry_after`，其他临时失败按退避策略最多重试 10 次。“应用于现有邮件”不会补发 Telegram 通知。

## Admin Delivery Queue / 管理员投递队列

Administrators with `admin.settings.view` can inspect the unified delivery queue via `GET /api/admin/delivery-queue`. Use `queueType=send|webhook|telegram`, `status=pending|failed|delivered|canceled`, `page` (1-based), and `limit` (1-100) filters. Responses contain only task metadata, attempt counters, timestamps, and a short redacted error; message MIME, webhook payloads, Telegram content, and credentials are never returned.

具有 `admin.settings.view` 权限的管理员可通过 `GET /api/admin/delivery-queue` 查看统一投递队列。支持 `queueType=send|webhook|telegram`、`status=pending|failed|delivered|canceled`、从 1 开始的 `page` 和 1-100 的 `limit` 参数。响应只包含任务元数据、尝试次数、时间戳和脱敏后的短错误信息，不会返回邮件 MIME、Webhook payload、Telegram 内容或任何凭据。

Retry and cancellation require `admin.settings.update`: `POST /api/admin/delivery-queue/{queueType}/{id}/retry` retries an eligible failed task, while `DELETE /api/admin/delivery-queue/{queueType}/{id}` cancels/cleans an undelivered task. Both operations use state and lease conditions, so delivered or concurrently claimed tasks are rejected.

重试和取消需要 `admin.settings.update` 权限：`POST /api/admin/delivery-queue/{queueType}/{id}/retry` 重新投递符合条件的失败任务，`DELETE /api/admin/delivery-queue/{queueType}/{id}` 取消并清理未投递任务。操作均带状态和租约条件，已投递或已被其他 worker 占用的任务会被拒绝。

## 域名统一收件

新增 /domains/{id}/collection 读写、/domain-collection-targets 候选邮箱和 /local-delivery-jobs 本地投递诊断接口。仅管理员加域名权限及相应 domains:read / domains:write scope 可调用。目标允许站内跨域，固定保留原件；目标生命周期变更受 409 引用保护。请求、响应、生产投递语义和迁移步骤见 [统一收件说明](DOMAIN_COLLECTION.md)。

### 管理后台资源监控（Web 会话）

`GET /api/admin/monitoring` 仅允许超级管理员 Web 会话访问，不属于 Open API。响应使用 `Cache-Control: no-store`，不返回请求 URL、查询参数、SQL 原文、邮件内容、账号或路径。指标由每个 API 进程独立采集（多实例不自动聚合），每 30 秒采样一次，最多 120 个样本、1 小时内存历史；重启后清空。刷新页面只读取共享历史，不触发采样，未启用时返回 `enabled:false`。可通过 `LANQIN_MONITORING_ENABLED=false` 并重启关闭采样及驱动计时。

- `latest` 与 `history`：最新及历史样本，`at` 为采样时间，`windowSeconds` 为实际采样间隔；首次采样无前一窗口。超过两个采样间隔返回 `stale:true`。空值表示无法取得或没有足够样本，并非零。
- `os`：Linux API 进程 CPU（100% = 使用一个 CPU 核心）和 RSS，当前可见 cgroup v2 的 CPU（同样以单核为 100%）及内存/配额，数据目录所在文件系统的总量、已用量（不含空闲块）及普通进程可用量。cgroup 是当前资源域，不等于整机指标；不可见限制、无有限配额和其他系统均返回空值。不会遍历邮件目录。
- `runtime`：进程内 Go heap 与 goroutine；分配速率、GC 次数和暂停时间按相邻样本求差。
- `db`：数据库连接池统计和等待增量；慢 SQL 调用指数据库驱动的 Query/Exec 调用耗时 ≥ 200 ms（包括驱动内等待，不含连接池等待、返回后的行遍历；重试回退标记不计入）。非数据库整体服务器监控。
- `requests`、`routes`：最近采样窗口内完成的请求，按注册路由模板及固定 HTTP 方法聚合；4xx/5xx 计为错误，路径与参数不入统计，监控页面的轮询不计入工作负载请求。路由有界（最多 128 项，其他合并）；P50/P95 是固定桶的上界，分别需至少 10/20 个样本，超出最大桶时为空。
- `queue`：SMTP 启用时每 30 秒最多执行一次 250 ms 有界待处理队列统计查询，失败时置空；不包含 Postfix 自身队列。最老等待时间基于任务创建时间（含延迟重试），无待处理任务时为空。
- `tasks`：API 进程启动以来的投递尝试、Maildir 增量/完整扫描和外部 IMAP 同步运行数量、失败次数、成功处理邮件数、最近耗时和成功时间；不含发送地址或错误详情。未启用类别独立标明。

操作系统采集仅使用当前进程有权访问的系统接口，无需特权容器、Docker Socket 或主机目录映射。不提供公开 pprof 端点，也不声明宿主机级 CPU/内存或完整分布式服务指标。
