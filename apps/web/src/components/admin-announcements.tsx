import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  Bell,
  Copy,
  Eye,
  Globe,
  PanelsTopLeft,
  Mail,
  Megaphone,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Undo2,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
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
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/hooks/use-toast"
import {
  api,
  type AdminAnnouncement,
  type AnnouncementBoard,
  type AnnouncementChange,
} from "@/lib/api"
import { uiText, useLanguage } from "@/lib/language"
import { ApiError } from "@/lib/ui-errors"
import { cn, formatDateTime } from "@/lib/utils"

const empty: AdminAnnouncement = {
  id: "",
  title: "",
  body: "",
  public: false,
  loginPopup: false,
  pinned: false,
  published: false,
  updatedAt: "",
  version: "",
}

export function AdminAnnouncements({ userId }: { userId: string }) {
  const [language] = useLanguage()
  const { toast } = useToast()
  const client = useQueryClient()
  const queryKey = ["admin", "announcements", userId]
  const board = useQuery({
    queryKey,
    queryFn: ({ signal }) => api.adminAnnouncements(signal),
    refetchOnWindowFocus: false,
    retry: false,
  })
  const [filter, setFilter] = React.useState<"all" | "published" | "draft">("all")
  const [selected, setSelected] = React.useState<string>()
  const [form, setForm] = React.useState<AdminAnnouncement>()
  const [preview, setPreview] = React.useState(false)
  const [notify, setNotify] = React.useState(false)
  const [confirm, setConfirm] = React.useState<"withdraw" | "delete" | "publish">()
  const [pendingSelection, setPendingSelection] = React.useState<string>()
  const [revision, setRevision] = React.useState<string>()
  const editor = React.useRef<HTMLDivElement>(null)
  const items = board.data?.items ?? []
  const current =
    items.find((item) => item.id === selected) ??
    (selected === undefined ? items[0] : undefined) ??
    empty
  const draft = form ?? current
  const audience = board.data?.audience
  const hasEmail = !!current.emailCount
  const save = useMutation({
    mutationFn: api.changeAnnouncement,
    onSuccess: async (updated: AnnouncementBoard, change) => {
      await client.cancelQueries({ queryKey, exact: true })
      client.setQueryData(queryKey, updated)
      void client.invalidateQueries({ queryKey: ["announcements"] })
      setFilter("all")
      setSelected(change.action === "delete" ? undefined : change.id || updated.items[0]?.id)
      setForm(undefined)
      setRevision(undefined)
      setPreview(false)
      setNotify(false)
      setConfirm(undefined)
      toast({
        title:
          change.action === "publish" && change.notifyByEmail
            ? "公告已发布，邮件通知已入队"
            : "公告已保存",
      })
    },
    onError: () => setConfirm(undefined),
  })
  const error = save.error
  const errorCode = error instanceof ApiError ? error.status : 0
  const busy = save.isPending
  const filtered = items.filter(
    (item) => filter === "all" || item.published === (filter === "published")
  )
  const valid =
    draft.title.trim() &&
    draft.body.trim() &&
    Array.from(draft.title).length <= 80 &&
    Array.from(draft.body).length <= 2000

  function change(fields: Partial<AdminAnnouncement>) {
    setForm({ ...draft, ...fields })
    setRevision(revision ?? board.data?.revision)
  }

  function choose(id: string) {
    setSelected(id)
    setForm(undefined)
    setRevision(undefined)
    setPendingSelection(undefined)
    setPreview(false)
    setNotify(false)
    save.reset()
    if (window.matchMedia("(max-width: 1023px)").matches)
      editor.current?.scrollIntoView({ block: "start" })
  }

  function select(id: string) {
    if (form || notify) setPendingSelection(id)
    else choose(id)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(draft.title.trim() + "\n\n" + draft.body.trim())
      toast({ title: "已复制" })
    } catch {
      toast({ title: "无法复制公告，请手动复制" })
    }
  }

  function submit(action: AnnouncementChange["action"]) {
    if (!board.data || busy) return
    const base = { revision: revision ?? board.data.revision, id: draft.id }
    if (action === "delete" || action === "withdraw") {
      save.mutate({ ...base, action })
      return
    }
    if (!valid) return
    save.mutate({
      ...base,
      action,
      title: draft.title.trim(),
      body: draft.body.trim(),
      public: draft.public,
      loginPopup: draft.public && !!draft.loginPopup,
      pinned: draft.pinned,
      ...(notify && action === "publish"
        ? { notifyByEmail: true, audienceRevision: audience?.revision }
        : {}),
    })
  }

  const confirmationTitle =
    confirm === "delete"
      ? "删除这条草稿？"
      : confirm === "withdraw"
        ? "撤下这条公告？"
        : notify
          ? "确认发布并发送邮件？"
          : draft.public
            ? "确认公开发布？"
            : "确认发布公告？"
  return (
    <div className="mx-auto max-w-6xl space-y-5" data-lanqin-i18n-ignore>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{uiText("公告管理")}</h1>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label={uiText("刷新")}
            title={uiText("刷新")}
            disabled={busy || board.isFetching || !!form || notify}
            onClick={() => void board.refetch()}
          >
            <RefreshCw className={cn(board.isFetching && "animate-spin")} />
          </Button>
          <Button disabled={!board.data || busy} onClick={() => select("")}>
            <Plus />
            {uiText("新建公告")}
          </Button>
        </div>
      </div>
      {board.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {uiText("正在加载公告…")}
        </p>
      )}
      {board.isError && (
        <div role="alert" className="flex items-center gap-3 text-sm">
          {uiText("公告加载失败")}
          <Button variant="outline" size="sm" onClick={() => void board.refetch()}>
            {uiText("重试")}
          </Button>
        </div>
      )}
      {board.data && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(17rem,2fr)_minmax(0,3fr)]">
          <Card className="min-w-0 overflow-hidden shadow-none">
            <div className="flex items-center gap-1 border-b p-3">
              {(["all", "published", "draft"] as const).map((f) => (
                <Button
                  key={f}
                  variant={filter === f ? "secondary" : "ghost"}
                  size="sm"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                >
                  {uiText(f === "all" ? "全部" : f === "published" ? "已发布" : "草稿")}
                  <span className="tabular-nums text-muted-foreground">
                    {
                      items.filter((item) => f === "all" || item.published === (f === "published"))
                        .length
                    }
                  </span>
                </Button>
              ))}
            </div>
            <div className="max-h-72 divide-y overflow-y-auto lg:max-h-[calc(100svh-12rem)]">
              {!filtered.length && (
                <div className="grid justify-items-center gap-3 px-4 py-12 text-sm text-muted-foreground">
                  <Megaphone aria-hidden className="size-6" />
                  {uiText("暂无公告")}
                </div>
              )}
              {filtered.map((item) => (
                <Button
                  key={item.id}
                  variant="ghost"
                  disabled={busy}
                  aria-pressed={item.id === draft.id}
                  className={cn(
                    "relative flex h-auto w-full flex-col items-stretch gap-2 whitespace-normal rounded-none px-5 py-4 text-left font-normal",
                    item.id === draft.id &&
                      "bg-muted/70 before:absolute before:inset-y-3 before:left-0 before:w-0.5 before:bg-foreground"
                  )}
                  onClick={() => select(item.id)}
                >
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        item.published ? "bg-foreground" : "bg-muted-foreground/40"
                      )}
                    />
                    {uiText(item.published ? "已发布" : "草稿")}
                    {item.pinned && <Pin className="!size-3" aria-label={uiText("置顶")} />}
                    <span className="ml-auto">{formatDateTime(item.updatedAt, language)}</span>
                  </span>
                  <span className="truncate text-sm font-semibold" dir="auto">
                    {item.title}
                  </span>
                  <span
                    dir="auto"
                    className="line-clamp-2 break-words text-xs leading-5 text-muted-foreground"
                  >
                    {item.body}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      {item.public ? <Globe className="!size-3" /> : <Bell className="!size-3" />}
                      {uiText(
                        item.loginPopup ? "登录页弹窗" : item.public ? "登录前公开" : "仅登录后"
                      )}
                    </span>
                    {!!item.emailCount && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="!size-3" />
                        {uiText("已入队 {0} 封", [item.emailCount])}
                      </span>
                    )}
                  </span>
                </Button>
              ))}
            </div>
          </Card>
          <Card ref={editor} className="min-w-0 scroll-mt-3 shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-6">
              <div className="flex items-center gap-2">
                <h2 className="font-semibold">{uiText(draft.id ? "编辑公告" : "新建公告")}</h2>
                {draft.id && (
                  <Badge variant="secondary">{uiText(draft.published ? "已发布" : "草稿")}</Badge>
                )}
              </div>
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" disabled={!valid} onClick={() => void copy()}>
                  <Copy />
                  {uiText("复制公告")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-pressed={preview}
                  disabled={!valid}
                  onClick={() => setPreview(!preview)}
                >
                  {preview ? <Pencil /> : <Eye />}
                  {uiText(preview ? "编辑" : "预览")}
                </Button>
              </div>
            </div>
            <div className="space-y-5 p-4 sm:p-6">
              {preview ? (
                <AnnouncementPreview item={draft} />
              ) : (
                <>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="announcement-title">{uiText("公告标题")}</Label>
                      <span className="text-xs text-muted-foreground">
                        {Array.from(draft.title).length}/80
                      </span>
                    </div>
                    <Input
                      id="announcement-title"
                      value={draft.title}
                      disabled={busy}
                      onChange={(e) => change({ title: e.target.value })}
                      placeholder={uiText("输入公告标题")}
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="announcement-body">{uiText("公告正文")}</Label>
                      <span className="text-xs text-muted-foreground">
                        {Array.from(draft.body).length}/2000
                      </span>
                    </div>
                    <Textarea
                      id="announcement-body"
                      className="min-h-44 leading-6"
                      value={draft.body}
                      disabled={busy}
                      onChange={(e) => change({ body: e.target.value })}
                      placeholder={uiText("输入公告正文，支持换行")}
                    />
                  </div>
                  {(Array.from(draft.title).length > 80 ||
                    Array.from(draft.body).length > 2000) && (
                    <p role="alert" className="text-sm text-destructive">
                      {uiText("公告标题或正文超出字数限制")}
                    </p>
                  )}
                </>
              )}
              <div className="divide-y rounded-lg border px-4">
                <Label className="flex items-center gap-3 py-3" htmlFor="announcement-pinned">
                  <Pin aria-hidden className="size-4 text-muted-foreground" />
                  <span className="flex-1">{uiText("置顶公告")}</span>
                  <Switch
                    id="announcement-pinned"
                    checked={draft.pinned}
                    disabled={busy}
                    onCheckedChange={(pinned) => change({ pinned })}
                  />
                </Label>
                <Label className="flex items-center gap-3 py-3" htmlFor="announcement-public">
                  <Globe aria-hidden className="size-4 text-muted-foreground" />
                  <span className="flex-1">{uiText("登录前公开")}</span>
                  <Switch
                    id="announcement-public"
                    checked={draft.public}
                    disabled={busy}
                    onCheckedChange={(visible) => change({ public: visible, loginPopup: false })}
                  />
                </Label>
                {draft.public && (
                  <Label className="flex items-center gap-3 py-3" htmlFor="announcement-popup">
                    <PanelsTopLeft aria-hidden className="size-4 text-muted-foreground" />
                    <span className="flex-1 leading-5">{uiText("登录页弹窗")}</span>
                    <span className="text-xs text-muted-foreground">{uiText("每个版本一次")}</span>
                    <Switch
                      id="announcement-popup"
                      checked={!!draft.loginPopup}
                      disabled={busy}
                      onCheckedChange={(loginPopup) => change({ loginPopup })}
                    />
                  </Label>
                )}
                <Label
                  className="flex flex-wrap items-center gap-3 py-3"
                  htmlFor="announcement-email"
                >
                  <Mail aria-hidden className="size-4 text-muted-foreground" />
                  <span className="flex-1 leading-5">{uiText("同时发送邮件通知")}</span>
                  <span className="text-xs text-muted-foreground">
                    {hasEmail
                      ? uiText("已入队 {0} 封", [current.emailCount])
                      : uiText("可通知 {0} 人", [audience?.mailboxes ?? 0])}
                  </span>
                  <Switch
                    id="announcement-email"
                    checked={notify}
                    disabled={busy || hasEmail || !audience?.mailboxes}
                    onCheckedChange={(next) => {
                      setNotify(next)
                      setRevision(revision ?? board.data?.revision)
                    }}
                  />
                </Label>
              </div>
              {hasEmail && (
                <p className="text-sm text-muted-foreground">
                  {uiText("此公告已安排邮件通知，修改或撤下不会重发或撤回邮件。")}
                </p>
              )}
              {error && (
                <div role="alert" className="space-y-2 text-sm text-destructive">
                  <p>
                    {uiText(
                      errorCode === 409
                        ? "公告或收件名单已变化，请刷新后重新确认。"
                        : errorCode === 422
                          ? "最多保留 30 条公告，请先删除不需要的草稿。"
                          : "未能确认保存结果，请刷新公告列表。"
                    )}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={board.isFetching}
                    onClick={() => {
                      void board.refetch().then((result) => {
                        if (result.isSuccess) choose("")
                      })
                    }}
                  >
                    {uiText("放弃编辑并刷新")}
                  </Button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t p-4 sm:px-6">
              {draft.id && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  className="mr-auto"
                  onClick={() => setConfirm(draft.published ? "withdraw" : "delete")}
                >
                  {draft.published ? <Undo2 /> : <Trash2 />}
                  {uiText(draft.published ? "撤下" : "删除")}
                </Button>
              )}
              {!draft.published && !notify && (
                <Button variant="outline" disabled={!valid || busy} onClick={() => submit("draft")}>
                  {uiText("保存草稿")}
                </Button>
              )}
              <Button
                disabled={!valid || busy || (!form && !notify && draft.published)}
                onClick={() => setConfirm("publish")}
              >
                <Send />
                {uiText(
                  busy
                    ? "保存中..."
                    : notify
                      ? "发布并通知"
                      : draft.published
                        ? "更新公告"
                        : "发布公告"
                )}
              </Button>
            </div>
          </Card>
        </div>
      )}
      <Dialog
        open={!!confirm || pendingSelection !== undefined}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setConfirm(undefined)
            setPendingSelection(undefined)
          }
        }}
      >
        <DialogContent
          className="max-h-[90svh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl"
          aria-describedby={undefined}
          data-lanqin-i18n-ignore
        >
          <DialogHeader>
            <DialogTitle>
              {uiText(pendingSelection !== undefined ? "放弃未保存的修改？" : confirmationTitle)}
            </DialogTitle>
          </DialogHeader>
          {confirm === "publish" ? (
            <>
              <AnnouncementPreview item={draft} />
              <div className="space-y-3 rounded-lg border p-4 text-sm leading-6">
                <div className="flex items-start gap-3">
                  <Globe className="mt-1 size-4 shrink-0" aria-hidden />
                  <span>
                    {uiText(
                      draft.public
                        ? "登录页和注册页对所有访客公开，登录后也可查看。"
                        : "仅登录用户可在公告中心查看。"
                    )}
                  </span>
                </div>
                {draft.public && draft.loginPopup && (
                  <div className="flex items-start gap-3">
                    <PanelsTopLeft className="mt-1 size-4 shrink-0" aria-hidden />
                    {uiText(
                      "登录页将自动弹出此公告，同一浏览器关闭后不再弹出，更新公告后重新提醒。"
                    )}
                  </div>
                )}
                {notify && audience && (
                  <div className="flex items-start gap-3">
                    <Mail aria-hidden className="mt-1 size-4 shrink-0" />
                    <div>
                      <strong>{uiText("向 {0} 位用户各投递一封邮件", [audience.mailboxes])}</strong>
                      <p>
                        {uiText(
                          "仅投递到自有本地邮箱，优先使用登录地址对应的邮箱。邮件发出后无法撤回。"
                        )}
                      </p>
                      {audience.users > audience.mailboxes && (
                        <p>
                          {uiText("{0} 位用户没有可用的本地邮箱，仅接收站内公告。", [
                            audience.users - audience.mailboxes,
                          ])}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="break-words text-sm">{current.title}</p>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setConfirm(undefined)
                setPendingSelection(undefined)
              }}
            >
              {uiText("取消")}
            </Button>
            <Button
              disabled={busy}
              variant={confirm === "publish" ? "default" : "destructive"}
              onClick={() => {
                if (pendingSelection !== undefined) choose(pendingSelection)
                else if (confirm) submit(confirm)
              }}
            >
              {uiText(
                busy
                  ? "保存中..."
                  : pendingSelection !== undefined
                    ? "放弃修改"
                    : confirm === "publish"
                      ? notify
                        ? "确认发布并通知"
                        : "确认发布"
                      : confirm === "withdraw"
                        ? "确认撤下"
                        : "确认删除"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AnnouncementPreview({ item }: { item: AdminAnnouncement }) {
  return (
    <div
      className="min-w-0 space-y-3 break-words rounded-lg bg-muted/50 p-4 [overflow-wrap:anywhere]"
      data-lanqin-i18n-ignore
    >
      <h3 className="font-semibold" dir="auto">
        {item.title.trim()}
      </h3>
      <div className="max-h-60 overflow-y-auto whitespace-pre-wrap text-sm leading-6" dir="auto">
        {item.body.trim()}
      </div>
    </div>
  )
}
