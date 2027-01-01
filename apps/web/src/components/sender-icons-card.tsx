import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Globe, Plus } from "lucide-react"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  api,
  type SenderIconChange,
  type SenderIconPolicy,
  type SenderIconSettings,
} from "@/lib/api"
import { uiText, useLanguage } from "@/lib/language"
import { ApiError } from "@/lib/ui-errors"

const switches = [
  ["enabled", "显示品牌头像"],
  ["builtin", "使用内置品牌图标"],
  ["auto", "自动获取发件域的网站图标"],
  ["colors", "彩色首字母头像"],
] as const

async function encodeIcon(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let data = ""
  for (let i = 0; i < bytes.length; i += 8192)
    data += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(data)
}

function iconError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 409) return "设置已被修改，请刷新后重试。"
    if (error.status === 400) return "请检查发件域名、品牌名称或缓存时间。"
    if (error.status === 415) return "无法读取图标，请选择有效的图片或静态 SVG。"
    if (error.status === 422) return "最多可添加 48 个自定义图标。"
    if (error.status === 403) return "仅超级管理员可管理发件人头像。"
  }
  return "发件人头像设置失败，请稍后重试。"
}

export function SenderIconsCard({ userId }: { userId: string }) {
  useLanguage()
  const settings = useQuery({
    queryKey: ["sender-icons", userId],
    queryFn: api.senderIcons,
    retry: false,
    gcTime: 0,
  })
  return (
    <Card data-lanqin-i18n-ignore>
      <CardHeader>
        <CardTitle>{uiText("发件人头像")}</CardTitle>
      </CardHeader>
      <CardContent>
        {settings.data && !settings.isError ? (
          <SenderIconEditor
            data={settings.data}
            userId={userId}
            refresh={() => void settings.refetch()}
            refreshing={settings.isFetching}
          />
        ) : settings.isError ? (
          <div role="alert">
            {uiText(iconError(settings.error))}
            <Button variant="outline" onClick={() => void settings.refetch()}>
              {uiText("重试")}
            </Button>
          </div>
        ) : (
          <p role="status">{uiText("加载中...")}</p>
        )}
      </CardContent>
    </Card>
  )
}

function SenderIconEditor({
  data,
  userId,
  refresh,
  refreshing,
}: {
  data: SenderIconSettings
  userId: string
  refresh: () => void
  refreshing: boolean
}) {
  const [language] = useLanguage()
  const client = useQueryClient()
  const [draft, setDraft] = React.useState<SenderIconPolicy>()
  const [editing, setEditing] = React.useState<string>()
  const [confirm, setConfirm] =
    React.useState<Extract<SenderIconChange, { action: "clear" | "delete" }>>()
  const [fileError, setFileError] = React.useState("")
  const [reading, setReading] = React.useState(false)
  const policy = draft ?? data.policy
  const change = useMutation({
    mutationFn: (payload: SenderIconChange) =>
      api.changeSenderIcons({ ...payload, revision: data.revision }),
    onSuccess: (next, payload) => {
      client.setQueryData(["sender-icons", userId], next)
      if (payload.action === "settings") setDraft(undefined)
      setEditing(undefined)
      setConfirm(undefined)
      for (const key of [
        ["public-settings"],
        ["messages"],
        ["external-messages"],
        ["message"],
        ["message-thread"],
        ["admin", "messages"],
        ["admin", "message"],
      ]) {
        void client.invalidateQueries({ queryKey: key })
      }
    },
  })
  const pending = change.isPending || reading
  const error = fileError || (change.isError ? iconError(change.error) : "")
  const reset = () => {
    setFileError("")
    change.reset()
    setEditing(undefined)
    setConfirm(undefined)
  }
  const openEditor = (domain: string) => {
    reset()
    setEditing(domain)
  }
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (pending) return
    const form = new FormData(e.currentTarget)
    const domain = String(form.get("domain")).trim().toLowerCase().replace(/\.$/, "")
    const name = String(form.get("name")).trim()
    const file = form.get("icon")
    setFileError("")
    if (!editing && Object.prototype.hasOwnProperty.call(data.custom, domain)) {
      setFileError("此域名已存在，请编辑现有图标。")
      return
    }
    if (
      !(file instanceof File) ||
      file.size > 256 * 1024 ||
      (!file.size && (!editing || file.name))
    ) {
      setFileError("请选择不超过 256 KB 的图标。")
      return
    }
    setReading(true)
    try {
      change.mutate({
        action: "save",
        domain,
        name,
        image: file.size ? await encodeIcon(file) : undefined,
      })
    } catch {
      setFileError("无法读取图标，请选择有效的图片或静态 SVG。")
    } finally {
      setReading(false)
    }
  }
  return (
    <div className="space-y-5 text-sm">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!pending && draft) change.mutate({ action: "settings", policy })
        }}
      >
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {switches.map(([key, label]) => (
            <div key={key} className="flex items-center justify-between gap-2">
              <Label htmlFor={"sender-" + key}>{uiText(label)}</Label>
              <Switch
                id={"sender-" + key}
                checked={policy[key]}
                disabled={pending || (!policy.enabled && (key === "builtin" || key === "auto"))}
                onCheckedChange={(value) => setDraft({ ...policy, [key]: value })}
              />
            </div>
          ))}
        </div>
        {policy.enabled && policy.auto && (
          <div className="flex gap-2 rounded-md border p-3 text-muted-foreground">
            <Globe className="size-4 shrink-0" aria-hidden />
            {uiText(
              "服务器会通过 HTTPS 访问已验签的发件域，对方可看到服务器 IP。网站图标不代表官方认证。"
            )}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="icon-days">{uiText("成功缓存天数（1–90）")}</Label>
            <Input
              id="icon-days"
              type="number"
              min={1}
              max={90}
              required
              value={policy.days || ""}
              disabled={pending}
              onChange={(e) => setDraft({ ...policy, days: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="icon-retry">{uiText("失败重试间隔（1–168 小时）")}</Label>
            <Input
              id="icon-retry"
              type="number"
              min={1}
              max={168}
              required
              value={policy.retryHours || ""}
              disabled={pending}
              onChange={(e) => setDraft({ ...policy, retryHours: Number(e.target.value) })}
            />
          </div>
        </div>
        <Button type="submit" disabled={!draft || pending || refreshing}>
          {uiText(
            change.isPending && change.variables?.action === "settings"
              ? "保存中..."
              : "保存头像设置"
          )}
        </Button>
      </form>
      {editing === undefined && !confirm && error && (
        <p role="alert" className="text-destructive">
          {uiText(error)}
        </p>
      )}
      {change.isSuccess && !draft && <p role="status">{uiText("发件人头像已更新")}</p>}
      <SenderBrandBackfill userId={userId} revision={data.revision} />
      <div className="space-y-3 border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">
            {uiText("自定义品牌图标")} · {Object.keys(data.custom).length}
          </h3>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending || refreshing}
            onClick={() => openEditor("")}
          >
            <Plus />
            {uiText("添加图标")}
          </Button>
        </div>
        {Object.entries(data.custom)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([domain, item]) => (
            <div key={domain} className="flex flex-wrap items-center gap-2">
              <img
                className="size-9 rounded-full border bg-white p-1"
                alt=""
                src={"data:image/png;base64," + item.png}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{item.name}</div>
                <div className="truncate text-muted-foreground">{domain}</div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={uiText("编辑图标 {0}", [domain])}
                disabled={pending || refreshing}
                onClick={() => openEditor(domain)}
              >
                {uiText("编辑")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={uiText("删除图标 {0}", [domain])}
                disabled={pending || refreshing}
                onClick={() => {
                  reset()
                  setConfirm({ action: "delete", domain })
                }}
              >
                {uiText("删除")}
              </Button>
            </div>
          ))}
      </div>
      <div className="border-t pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto font-medium">
            {uiText("网站图标缓存")} · {data.cache.length}
          </h3>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending || refreshing}
            onClick={() => {
              reset()
              refresh()
            }}
          >
            {uiText(refreshing ? "加载中..." : "刷新")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending || refreshing}
            onClick={() => {
              reset()
              setConfirm({ action: "clear" })
            }}
          >
            {uiText("清空图标缓存")}
          </Button>
        </div>
        {data.cache.length > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer text-muted-foreground">
              {uiText("查看缓存明细")}
            </summary>
            <div className="mt-2 max-h-60 divide-y overflow-auto">
              {data.cache.map((item) => (
                <div key={item.domain} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="break-all">{item.domain}</span>
                  <span className="text-muted-foreground">
                    {uiText(item.found ? "缓存到期：{0}" : "下次可重试：{0}", [
                      new Date(item.expires).toLocaleString(language),
                    ])}
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
      <Dialog
        open={editing !== undefined}
        onOpenChange={(open) => {
          if (!open && !pending) reset()
        }}
      >
        <DialogContent
          aria-describedby={undefined}
          closeLabel={uiText("关闭")}
          data-lanqin-i18n-ignore
          className="max-h-[90dvh] overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>{uiText(editing ? "编辑品牌图标" : "添加品牌图标")}</DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={submit}>
            <div className="space-y-2">
              <Label htmlFor="sender-domain">{uiText("发件域名（精确匹配）")}</Label>
              <Input
                id="sender-domain"
                name="domain"
                required
                maxLength={253}
                readOnly={!!editing}
                defaultValue={editing}
                placeholder={"example.org"}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sender-name">{uiText("品牌名称")}</Label>
              <Input
                id="sender-name"
                name="name"
                required
                maxLength={64}
                defaultValue={editing ? data.custom[editing]?.name : ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sender-file">
                {uiText("静态 SVG、PNG、ICO、WebP 或 JPEG，最大 256 KB")}
              </Label>
              <Input
                id="sender-file"
                name="icon"
                type="file"
                required={!editing}
                accept=".svg,.png,.ico,.webp,.jpg,.jpeg"
              />
              {editing && <p>{uiText("不选择文件将保留原图标。")}</p>}
            </div>
            {error && (
              <p role="alert" className="text-destructive">
                {uiText(error)}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={reset}>
                {uiText("取消")}
              </Button>
              <Button type="submit" disabled={pending}>
                {uiText(pending ? "保存中..." : "保存更改")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!confirm}
        title={
          confirm?.action === "delete"
            ? uiText("删除 {0} 的自定义图标？", [confirm.domain])
            : uiText("清空网站图标缓存？")
        }
        confirmText={confirm?.action === "delete" ? "删除" : "确认清空"}
        destructive
        pending={pending}
        error={error || undefined}
        onOpenChange={(open) => {
          if (!open && !pending) reset()
        }}
        onConfirm={() => {
          if (confirm && !pending) change.mutate(confirm)
        }}
      />
    </div>
  )
}

const backfillStates = {
  idle: "等待识别",
  queued: "准备识别",
  running: "正在识别历史邮件",
  paused: "历史识别已暂停",
  done: "历史识别已完成",
  disabled: "历史识别已关闭",
} as const

function SenderBrandBackfill({ userId, revision }: { userId: string; revision: string }) {
  const client = useQueryClient()
  const queryKey = ["sender-brand-backfill", userId, revision]
  const progress = useQuery({
    queryKey,
    queryFn: api.senderBrandBackfill,
    retry: false,
    gcTime: 0,
    refetchInterval: ({ state: { data, dataUpdateCount } }) => {
      // A new revision can still report the previous sweep until the worker picks it up.
      if (dataUpdateCount <= 1 || ["idle", "queued", "running"].includes(data?.state ?? "idle")) {
        return 5000
      }
      return 30000
    },
    refetchIntervalInBackground: false,
  })
  const action = useMutation({
    mutationFn: api.changeSenderBrandBackfill,
    onSuccess: (data) => client.setQueryData(queryKey, data),
  })
  const state = progress.data?.state
  const active = state === "running" || state === "queued"
  return (
    <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{uiText("历史邮件头像识别")}</h3>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!state || state === "disabled" || action.isPending}
          onClick={() => action.mutate(active ? "pause" : "start")}
        >
          {uiText(
            active ? "暂停历史识别" : state === "paused" ? "继续历史识别" : "重新识别历史邮件头像"
          )}
        </Button>
      </div>
      {progress.data && !progress.isError ? (
        <div className="space-y-2">
          <p role="status">{uiText(backfillStates[progress.data.state])}</p>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(
              [
                ["pending", "待识别"],
                ["scanned", "已扫描"],
                ["verified", "补验成功"],
                ["skipped", "已跳过"],
                ["failed", "补验失败"],
              ] as const
            ).map(([key, label]) => (
              <div className="rounded-md border p-2" key={key}>
                <dt className="text-muted-foreground">{uiText(label)}</dt>
                <dd className="font-medium tabular-nums">{progress.data[key]}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : progress.isError ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert">{uiText("无法读取历史识别进度，请稍后重试。")}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => void progress.refetch()}>
            {uiText("重试")}
          </Button>
        </div>
      ) : (
        <p role="status">{uiText("加载中...")}</p>
      )}
      {action.isError && (
        <p role="alert" className="text-destructive">
          {uiText("历史识别操作失败，请刷新后重试。")}
        </p>
      )}
    </section>
  )
}
