# Docker Release 构建与回滚

发布保留 `linux/amd64` 和 `linux/arm64`，不改变部署镜像名称和版本标签。

- API 构建阶段使用 `$BUILDPLATFORM` 的 Go，通过 `TARGETOS` / `TARGETARCH`
  交叉编译；`CGO_ENABLED=0` 保持不变。运行镜像仍使用目标架构。
- Web 构建阶段使用宿主架构的 Node，静态资源可以供两种架构共用。
- QEMU 仅用于非宿主架构运行镜像中的包安装等命令，不用于 Go / Node 编译。
- 每个 GHCR 镜像使用自己的 `:buildcache` 标签保存中间层，避免不同镜像竞争
  同一个缓存，并允许不同发布 tag 复用缓存。`buildcache` 不是部署标签。
- Go 模块保留在依赖层中；registry 缓存不会保存 `RUN --mount=type=cache`
  的内容。源码变化时可以复用依赖层，但全新的 runner 仍可能需要重新编译 Go 包。

首次运行需要填充缓存，不保证达到热缓存耗时。`mode=max` 会保存构建源码等
中间层，因此该方案面向本公开仓库；不可向构建上下文添加凭据或私有邮件数据。
不要把 `:buildcache` 用作运行镜像，也不要在仍需加速发布时清理该标签。

## 主题附件与发布顺序

从 v1.5.0 开始，推送版本标签会先测试、再创建同名 GitHub **预发布**。工作流使用冻结的独立工程锁文件，生成开发包、签名墨笺示例和仅供这个示例使用的公钥。私钥临时生成，不进入附件、仓库或站点配置。

1. 在干净目录解压开发包，执行冻结安装、构建和示例签名；用临时数据库验证本地上传。
2. 将开发包、墨笺示例与公钥、官方市场附件放入预发布。使用公开 GitHub 接口查询该标签，在隔离实例中实际下载、验签、安装墨笺示例并检查前后台模块。该步骤要求仓库和附件公开，不能用私有仓库的工作流令牌代替用户身份。
3. 验证成功后才构建并推送六组镜像，全部成功后将预发布转为正式版。发布结束前不要升级；部署建议固定已验证的版本标签。

如果预发布阶段失败，先检查 GitHub API 可用性和限流、附件是否完整及标签对应的提交。临时故障可重跑失败的作业；工作流复用已发布的示例和公钥，不会覆盖已有附件。不要移动版本标签或在未验证时手动标为最新版本。

维护独立工程依赖时，重新生成脚手架，在独立工程目录运行 `pnpm install --lockfile-only --no-frozen-lockfile` 和 `pnpm audit`，审查后将更新的 `pnpm-lock.yaml` 同步到 `apps/web/scripts/theme-starter/`。在仓库根目录可用 `python .github/scripts/build-theme-assets.py v0.0.0-ci ../lanqin-theme-check` 验证打包，输出目录须为空。

### 官方市场包维护（v1.6.0 开发中）

市场源码位于 `themes/folio`、`themes/grove`。每个版本的签名 ZIP 和对应公钥位于 `apps/api/internal/app/market`。请在独立环境中审查源码、依赖、顶层副作用和 CSS 作用域，确认可授予与应用相同的浏览器权限，再生成新的包。

1. 使用严格的三段数字版本号，修改主题须提升版本。执行 `python .github/scripts/build-theme-assets.py v0.0.0-ci ../lanqin-market-check --prepare-market`，使用新的空输出目录。该参数仅在归档与公钥都不存在时创建新版本，私钥随临时目录销毁。不要替换旧版本的 ZIP 或公钥。
2. 将变更的源码和生成的 `.zip`、`.pub` 一同提交。常规 CI 不生成信任记录，而是从冻结的开发包重新构建并比较清单与模块内容；Go 测试验签。保留仍需支持的旧版本，否则使用这些版本的站点会回退。
3. 预发布中的 `LanQin-Market-<主题 ID>-<版本>.zip` 供版本发现及归档。市场「检查更新」仅比较本仓库最新正式 Release 的附件名称。安装入口使用 API 编译时固定的包，不使用远程公钥。只有升级到含有新版包的 API 后，管理员才能并行安装新版，再按需更改默认值或开放个人选择。

## 发布验证

在有 Docker Engine 的环境中，先运行不推送镜像的验证：

```bash
docker buildx build --platform linux/amd64,linux/arm64 --file deploy/api.Dockerfile --output type=cacheonly .
docker buildx build --platform linux/amd64,linux/arm64 --file deploy/web.Dockerfile --output type=cacheonly .
docker buildx build --platform linux/amd64,linux/arm64 --file deploy/all-in-one/Dockerfile --output type=cacheonly .
```

非原生平台需要已配置 QEMU 的 builder；发布工作流会自动配置。
发布后使用 `docker buildx imagetools inspect <镜像>:<版本>` 核对两种架构。
分别在 AMD64、ARM64 环境启动合成测试配置，检查 API readiness 和前端加载。
比较 Actions 的构建日志、缓存命中和 `Build and push` 耗时，不能只依据总时长
判断优化效果。

## 回滚

构建问题可同时回退 `.github/workflows/docker.yml`、`deploy/api.Dockerfile`、
`deploy/web.Dockerfile`、`deploy/all-in-one/Dockerfile` 的本次优化，再使用新的
版本 tag 发布；不要移动已发布 tag。旧发布流程不使用 `:buildcache`，无需删除
该缓存即可回退。运行环境需要回滚时，将镜像固定到上一已验证版本，保留现有
配置和数据卷；本次修改不包含数据库迁移。
