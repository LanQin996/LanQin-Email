import * as React from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Archive, Github, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { request, type UILayoutSettings } from "@/lib/api"
import { uiText, useLanguage } from "@/lib/language"
import { ApiError } from "@/lib/ui-errors"
import {
  bundleKey,
  isBundle,
  marketKey,
  personalThemeKey,
  remoteActionKey,
  themeActionError,
  themePath,
  type InstalledThemes,
  type InstalledTheme,
} from "@/lib/react-themes"
import { themeName } from "@/themes/layouts/catalog"

type Source = { repo: string; tag: string }
type Release = { tag: string; items: { id: number; name: string; size: number }[] }

export function ThemeInstaller({
  data,
  online,
  networkBusy,
  onDenied,
  active,
  panel,
  onToggle,
}: {
  data: InstalledThemes
  online: boolean
  networkBusy: boolean
  onDenied: (error: Error) => void
  active: UILayoutSettings
  panel?: { id?: string }
  onToggle: () => void
}) {
  const [language] = useLanguage()
  const client = useQueryClient()
  const open = !!panel
  const target = React.useRef<HTMLDivElement>(null)
  const hasTarget = data.items.some((item) => item.id === panel?.id)
  React.useEffect(() => {
    if (!hasTarget || !target.current) return
    target.current.scrollIntoView({ block: "center" })
    const control = target.current.querySelector<HTMLElement>('[role="switch"]') ?? target.current
    control.focus({ preventScroll: true })
  }, [panel, hasTarget])
  const [file, setFile] = React.useState<File>()
  const [repo, setRepo] = React.useState("")
  const [tag, setTag] = React.useState("")
  const [removing, setRemoving] = React.useState("")
  const release = useMutation({
    mutationKey: remoteActionKey,
    onError: onDenied,
    mutationFn: (source: Source) =>
      request<Release>(themePath + "/releases", {
        method: "POST",
        body: JSON.stringify(source),
        timeoutMs: 20000,
      }),
  })
  const install = useMutation({
    mutationKey: remoteActionKey,
    onError: (error) => {
      if (error instanceof ApiError && error.status === 403) release.reset()
      return onDenied(error)
    },
    mutationFn: (source: File | (Source & { asset: number })) =>
      source instanceof File
        ? request<InstalledTheme>(themePath, {
            method: "POST",
            headers: { "Content-Type": "application/zip" },
            body: source,
          })
        : request<InstalledTheme>(themePath + "/github", {
            method: "POST",
            body: JSON.stringify(source),
            timeoutMs: 20000,
          }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: bundleKey }),
        client.invalidateQueries({ queryKey: marketKey }),
      ]),
  })
  const { reset: resetRelease } = release
  const { reset: resetInstall } = install
  const githubInstallFailed = install.isError && !(install.variables instanceof File)
  React.useEffect(() => {
    if (!online || !data.configured) resetRelease()
    if (!online && githubInstallFailed) resetInstall()
  }, [online, data.configured, githubInstallFailed, resetRelease, resetInstall])
  const refreshAvailability = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: bundleKey }),
      client.invalidateQueries({ queryKey: personalThemeKey }),
    ])
  const availability = useMutation({
    mutationFn: ({ id, allowed }: { id: string; allowed: boolean }) =>
      request<{ ok: true }>(themePath + "/" + id + "/availability", {
        method: "POST",
        body: JSON.stringify({ allowed }),
      }),
    onSuccess: refreshAvailability,
  })
  const remove = useMutation({
    mutationFn: (id: string) => request(themePath + "/" + id, { method: "DELETE" }),
    onSuccess: async () => {
      setRemoving("")
      install.reset()
      availability.reset()
      await Promise.all([refreshAvailability(), client.invalidateQueries({ queryKey: marketKey })])
    },
  })
  const busy = release.isPending || install.isPending || remove.isPending || availability.isPending
  const githubDisabled = busy || !online || networkBusy
  const invalidFile = file && (!/\.zip$/i.test(file.name) || !file.size || file.size > 1048576)
  const source = {
    repo: repo
      .trim()
      .replace(/^https:\/\/github\.com\//i, "")
      .replace(/\/$/, ""),
    tag: tag.trim(),
  }
  const entries = [
    ...data.items.map((t) => ({
      id: t.id,
      source: t.community ? "社区" : t.official ? "官方" : "手动安装",
      selectable: isBundle(t.id) && t.surfaces.includes("front"),
      title: themeName(t.name, language) + " · " + t.version,
    })),
    ...data.disabled.map((id) => ({
      id,
      title: uiText("主题不可用"),
      selectable: false,
      source: undefined,
    })),
  ]
  return (
    <div className="space-y-3" data-lanqin-i18n-ignore>
      <Button
        type="button"
        variant="outline"
        aria-expanded={open}
        onClick={() => {
          if (open) setFile(undefined)
          onToggle()
        }}
      >
        <Archive />
        {uiText("安装与管理主题")}
      </Button>
      {open && (
        <div className="space-y-4 rounded-md border p-4">
          {!data.configured ? (
            <p role="status" className="break-words text-sm">
              {uiText("手动上传 ZIP 或从 GitHub 安装需配置受信任发布者公钥：")}
              <code className="break-all">{"LANQIN_THEME_PUBLIC_KEYS"}</code>
            </p>
          ) : (
            <>
              <p role="note">{uiText("原生主题可访问邮箱数据，仅安装已审查的可信代码。")}</p>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="theme-zip">{uiText("主题 ZIP（最大 1 MiB）")}</Label>
                  <Input
                    id="theme-zip"
                    type="file"
                    accept=".zip,application/zip"
                    disabled={busy}
                    onChange={(e) => {
                      setFile(e.target.files?.[0])
                      install.reset()
                    }}
                  />
                  {invalidFile && <p role="alert">{uiText("请选择不超过 1 MiB 的 ZIP 文件")}</p>}
                  <Button
                    type="button"
                    disabled={!file || invalidFile || busy}
                    onClick={() => file && install.mutate(file)}
                  >
                    <Upload />
                    {uiText("上传并安装")}
                  </Button>
                </div>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="theme-repo">{uiText("GitHub 公开仓库")}</Label>
                  {!online && (
                    <Badge variant="outline" className="ml-2">
                      {uiText("需要联网")}
                    </Badge>
                  )}
                  <Input
                    id="theme-repo"
                    placeholder={"owner/repo"}
                    disabled={githubDisabled}
                    value={repo}
                    maxLength={320}
                    onChange={(e) => {
                      const value = e.target.value
                      const link =
                        /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases(?:\/tag\/([^/?#]+)|\/latest)?\/?$/i.exec(
                          value.trim()
                        )
                      setRepo(link?.[1] ?? value)
                      if (link) setTag(link[2] ?? "")
                      release.reset()
                      install.reset()
                    }}
                  />
                  <Label htmlFor="theme-tag">{uiText("版本标签（留空取最新正式版）")}</Label>
                  <Input
                    id="theme-tag"
                    placeholder={"v1.0.0"}
                    disabled={githubDisabled}
                    value={tag}
                    maxLength={128}
                    onChange={(e) => {
                      setTag(e.target.value)
                      release.reset()
                      install.reset()
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={githubDisabled || !source.repo}
                    onClick={() => {
                      install.reset()
                      release.mutate(source)
                    }}
                  >
                    <Github />
                    {uiText("查询发布资源")}
                  </Button>
                  {online && release.isPending && <p role="status">{uiText("正在查询发布资源")}</p>}
                  {online && release.isError && (
                    <p role="alert">
                      {uiText(
                        themeActionError(release.error, "无法获取发布资源，请检查仓库与标签")
                      )}
                    </p>
                  )}
                  {online && release.data && (
                    <div className="space-y-2">
                      <strong>{release.data.tag}</strong>
                      {!release.data.items.length && (
                        <p role="status">{uiText("没有可安装的 ZIP 资源")}</p>
                      )}
                      {release.data.items.map((asset) => (
                        <div
                          key={asset.id}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="break-all">
                            {asset.name} · {Math.ceil(asset.size / 1024)} {"KiB"}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            disabled={githubDisabled}
                            onClick={() =>
                              install.mutate({ ...source, tag: release.data!.tag, asset: asset.id })
                            }
                          >
                            {uiText("下载并安装")}
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {install.isPending && <p role="status">{uiText("正在验证并安装主题")}</p>}
              {install.isSuccess && (
                <p role="status">
                  {uiText("已安装，请预览后应用")} · {themeName(install.data.name, language)} ·{" "}
                  {install.data.id.slice(4, 10)}
                </p>
              )}
              {install.isError && (
                <p role="alert">
                  {install.error instanceof ApiError && install.error.status === 422
                    ? uiText("主题格式错误或签名不受信任")
                    : githubInstallFailed
                      ? uiText(themeActionError(install.error, "主题安装失败"))
                      : uiText("主题安装失败")}
                </p>
              )}
            </>
          )}
          {entries.map(({ id, title, selectable, source }) => (
            <div
              key={id}
              ref={panel?.id === id ? target : undefined}
              tabIndex={-1}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md focus-within:bg-muted/60 focus-within:ring-4 focus-within:ring-muted/60"
            >
              <span id={`theme-name-${id}`} className="break-all">
                {source && <Badge variant="secondary">{uiText(source)}</Badge>} {title} ·{" "}
                {id.slice(4, 10)}
              </span>
              {selectable && (
                <div className="flex items-center gap-2">
                  <Label id={`availability-${id}`} htmlFor={`allow-${id}`}>
                    {uiText("允许用户选择")}
                  </Label>
                  <Switch
                    id={`allow-${id}`}
                    aria-labelledby={`availability-${id} theme-name-${id}`}
                    checked={data.allowedIds?.includes(id) ?? false}
                    disabled={busy}
                    onCheckedChange={(allowed) => availability.mutate({ id, allowed })}
                  />
                </div>
              )}
              {active.frontLayoutId === id || active.adminLayoutId === id ? (
                <span>{uiText("使用中")}</span>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    remove.reset()
                    setRemoving(id)
                  }}
                >
                  {uiText("卸载主题")}
                </Button>
              )}
            </div>
          ))}
          {availability.isPending && <p role="status">{uiText("保存中...")}</p>}
          {availability.isError && <p role="alert">{uiText("无法更新主题开放状态")}</p>}
          <ConfirmDialog
            open={!!removing}
            title={uiText("确认卸载主题？")}
            destructive
            pending={remove.isPending}
            error={remove.isError ? "无法卸载主题，请刷新后重试" : undefined}
            onOpenChange={(value) => {
              if (!value && !remove.isPending) setRemoving("")
            }}
            onConfirm={() => remove.mutate(removing)}
          />
        </div>
      )}
    </div>
  )
}
