import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import {
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  Megaphone,
  Pin,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { BrandMark } from "@/components/site-brand"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { api, type Announcement } from "@/lib/api"
import { uiText, useLanguage, type Language } from "@/lib/language"
import { cn, formatDate, formatDateTime } from "@/lib/utils"

type ReadVersions = Record<string, string>

function loadReadVersions(key?: string): ReadVersions {
  if (!key) return {}
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}")
    if (saved && typeof saved === "object" && !Array.isArray(saved)) return saved
  } catch {
    // Private browsing or a damaged entry should not prevent reading announcements.
  }
  return {}
}

function useReadVersions(userId: string | undefined, items: Announcement[]) {
  const key = userId ? `lanqin:announcements:read:${userId}` : undefined
  const [read, setRead] = React.useState(() => loadReadVersions(key))

  React.useEffect(() => {
    if (!key) return
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) setRead(loadReadVersions(key))
    }
    window.addEventListener("storage", sync)
    return () => window.removeEventListener("storage", sync)
  }, [key])

  const markRead = React.useCallback(
    (target?: Announcement) => {
      if (!key) return
      // Rebuild from the live list so withdrawn and superseded versions don't accumulate.
      const next: ReadVersions = {}
      for (const item of items) {
        if (!target || item.id === target.id || read[item.id] === item.version) {
          next[item.id] = item.version
        }
      }
      setRead(next)
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        // Keep the in-memory read state when persistence is disabled.
      }
    },
    [items, key, read]
  )

  return { read, markRead }
}

type AnnouncementCenterProps = { userId?: string; loginPopup?: boolean }

export function AnnouncementCenter(props: AnnouncementCenterProps) {
  return <AnnouncementSheet key={props.userId ?? ""} {...props} />
}

function AnnouncementSheet({ userId, loginPopup }: AnnouncementCenterProps) {
  const scope = userId ? "me" : "public"
  const query = useQuery({
    queryKey: ["announcements", scope, userId ?? ""],
    queryFn: ({ signal }) => api.announcements(scope, signal),
    select: ({ items }) =>
      items
        .filter((item) => item.published && (scope === "me" || item.public))
        .sort(
          (a, b) =>
            Number(b.pinned) - Number(a.pinned) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
        ),
    staleTime: 30_000,
    refetchOnMount: loginPopup ? "always" : true,
    refetchInterval: 60_000,
    retry: 1,
  })

  const items = query.data ?? []
  const [language] = useLanguage()
  const [open, setOpen] = React.useState(false)
  const [expanded, setExpanded] = React.useState<Pick<Announcement, "id" | "version"> | null>()
  const { read, markRead } = useReadVersions(userId, items)
  const first = items[0]
  const unread = userId ? items.filter((item) => read[item.id] !== item.version).length : 0
  const title = uiText("公告中心")
  const publicTrigger = React.useRef<HTMLButtonElement>(null)

  React.useEffect(() => {
    // Freeze the initial selection: a background refresh must not read a new version for the user.
    if (!open || expanded !== undefined || !first) return
    setExpanded({ id: first.id, version: first.version })
    if (userId && read[first.id] !== first.version) markRead(first)
  }, [expanded, first, markRead, open, read, userId])

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setExpanded(undefined)
          void query.refetch()
        }
      }}
    >
      {loginPopup && !userId && query.isFetchedAfterMount && (
        <LoginAnnouncement
          items={query.isSuccess ? items : []}
          sheetOpen={open}
          trigger={publicTrigger}
        />
      )}
      {userId ? (
        <SheetTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="relative shrink-0"
            title={title}
            data-lanqin-i18n-ignore
          >
            <Bell aria-hidden />
            <span className="sr-only">{title}</span>
            {unread > 0 && (
              <>
                <span className="sr-only">{uiText("未读 {0}", [unread])}</span>
                <span
                  aria-hidden
                  className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-foreground px-1 text-[10px] leading-4 text-background ring-2 ring-background"
                >
                  {unread}
                </span>
              </>
            )}
          </Button>
        </SheetTrigger>
      ) : first ? (
        <SheetTrigger asChild>
          <Button
            ref={publicTrigger}
            type="button"
            variant="ghost"
            title={title}
            data-lanqin-i18n-ignore
            className="mb-5 h-auto w-full min-w-0 justify-start gap-3 rounded-lg border bg-muted/40 p-3 text-left"
          >
            <Megaphone aria-hidden />
            <span className="min-w-0 flex-1" translate="no">
              <span className="sr-only">{title}</span>
              <span dir="auto" className="block truncate">
                {first.title}
              </span>
              <span
                dir="auto"
                className="mt-0.5 block truncate text-xs font-normal text-muted-foreground"
              >
                {Array.from(first.body).slice(0, 80).join("")}
              </span>
            </span>
            <ChevronRight aria-hidden className="text-muted-foreground" />
          </Button>
        </SheetTrigger>
      ) : null}

      <SheetContent
        side="right"
        aria-describedby={undefined}
        data-lanqin-i18n-ignore
        className="flex w-full flex-col gap-0 p-0 shadow-none sm:max-w-[30rem]"
      >
        <SheetHeader className="shrink-0 flex-row flex-wrap items-center gap-2 space-y-0 border-b py-4 pl-5 pr-12">
          <SheetTitle className="mr-auto flex items-center gap-2 text-base">
            <Bell className="size-4" aria-hidden />
            {title}
          </SheetTitle>
          {userId && items.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="px-2"
              disabled={!unread}
              onClick={() => markRead()}
            >
              <CheckCheck aria-hidden />
              {uiText("全部已读")}
            </Button>
          )}
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-muted/25 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">
          {query.isPending ? (
            <div
              role="status"
              className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground"
            >
              <Loader2 aria-hidden className="size-4 animate-spin" />
              {uiText("加载中...")}
            </div>
          ) : query.isError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-center gap-3 py-5 text-sm"
            >
              {uiText("公告加载失败")}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void query.refetch()}
              >
                {uiText("重试")}
              </Button>
            </div>
          ) : !first ? (
            <div className="flex flex-col items-center gap-3 py-16 text-sm text-muted-foreground">
              <Megaphone className="size-6" aria-hidden />
              {uiText("暂无公告")}
            </div>
          ) : null}
          {items.map((item) => {
            const active = expanded?.id === item.id && expanded.version === item.version
            const isUnread = userId && read[item.id] !== item.version
            return (
              <article key={item.id} className="rounded-xl border bg-background">
                <h3>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-expanded={active}
                    className="h-auto w-full justify-between gap-3 whitespace-normal rounded-xl p-4 text-left hover:bg-muted/50"
                    onClick={() => {
                      setExpanded(active ? null : { id: item.id, version: item.version })
                      if (!active && isUnread) markRead(item)
                    }}
                  >
                    <span className="min-w-0 space-y-2">
                      <span className="flex flex-wrap items-center gap-2 text-xs font-normal text-muted-foreground">
                        {isUnread && (
                          <span className="size-2 rounded-full bg-foreground">
                            <span className="sr-only">{uiText("未读")}</span>
                          </span>
                        )}
                        {item.pinned && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-secondary px-1.5 py-0.5 font-medium text-secondary-foreground [&_svg]:size-3">
                            <Pin aria-hidden />
                            {uiText("置顶")}
                          </span>
                        )}
                        <time dateTime={item.updatedAt}>
                          {formatDateTime(item.updatedAt, language)}
                        </time>
                      </span>
                      <span
                        translate="no"
                        dir="auto"
                        className="block text-[15px] font-semibold leading-6 [overflow-wrap:anywhere]"
                      >
                        {item.title}
                      </span>
                    </span>
                    <ChevronDown
                      aria-hidden
                      className={cn(
                        "text-muted-foreground transition-transform",
                        active && "rotate-180"
                      )}
                    />
                  </Button>
                </h3>
                {active && (
                  <AnnouncementBody key={item.version} body={item.body} language={language} />
                )}
              </article>
            )
          })}
        </div>
      </SheetContent>
    </Sheet>
  )
}

const popupKey = "lanqin:announcements:login"

function LoginAnnouncement({
  items,
  sheetOpen,
  trigger,
}: {
  items: Announcement[]
  sheetOpen: boolean
  trigger: React.RefObject<HTMLButtonElement>
}) {
  const [language] = useLanguage()
  const heading = React.useRef<HTMLHeadingElement>(null)
  // Only choose once on entry. A poll must not interrupt sign-in or chain dialogs.
  const [version, setVersion] = React.useState(() => {
    if (sheetOpen || (document.activeElement && document.activeElement !== document.body)) return
    const seen = loadReadVersions(popupKey)
    return items.find((item) => item.loginPopup && seen[item.id] !== item.version)?.version
  })
  const item = version && items.find((entry) => entry.version === version && entry.loginPopup)
  if (!item || sheetOpen) return null

  function dismiss() {
    const seen = loadReadVersions(popupKey)
    const next: ReadVersions = {}
    for (const entry of items) {
      if (entry.version === version || seen[entry.id] === entry.version)
        next[entry.id] = entry.version
    }
    try {
      localStorage.setItem(popupKey, JSON.stringify(next))
    } catch {
      // Storage may be blocked. Never block the login form on persistence.
    }
    setVersion(undefined)
  }

  return (
    <Dialog
      open
      onOpenChange={(visible) => {
        if (!visible) dismiss()
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        data-lanqin-i18n-ignore
        className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md flex-col gap-0 overflow-hidden rounded-xl p-0 shadow-none sm:rounded-xl"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          heading.current?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          trigger.current?.focus({ preventScroll: true })
        }}
      >
        <div className="flex shrink-0 items-center gap-2 border-b px-5 py-4 pr-12 text-sm font-medium">
          <BrandMark className="size-6" />
          {uiText("网站公告")}
          <time
            className="ml-auto whitespace-nowrap text-xs font-normal text-muted-foreground max-[370px]:hidden"
            dateTime={item.updatedAt}
            title={formatDateTime(item.updatedAt, language)}
          >
            {formatDate(item.updatedAt, language)}
          </time>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6" tabIndex={0}>
          <DialogTitle
            ref={heading}
            tabIndex={-1}
            dir="auto"
            translate="no"
            className="mb-3 text-xl leading-snug outline-none [overflow-wrap:anywhere]"
          >
            {item.title}
          </DialogTitle>
          <p
            dir="auto"
            translate="no"
            className="select-text whitespace-pre-wrap text-sm leading-6 text-foreground/85 [overflow-wrap:anywhere]"
          >
            {item.body}
          </p>
        </div>
        <div className="flex shrink-0 items-center justify-between gap-2 border-t bg-muted/25 px-5 py-4">
          <CopyAnnouncement body={item.body} language={language} />
          <DialogClose asChild>
            <Button type="button">{uiText("继续登录")}</Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  )
}

type AnnouncementBodyProps = { body: string; language: Language }

function AnnouncementBody({ body, language }: AnnouncementBodyProps) {
  return (
    <div className="px-4 pb-3">
      <p
        translate="no"
        dir="auto"
        className="select-text whitespace-pre-wrap text-sm leading-7 text-foreground/85 [overflow-wrap:anywhere]"
      >
        {body}
      </p>
      <div className="mt-4 flex justify-end border-t pt-2">
        <CopyAnnouncement body={body} language={language} />
      </div>
    </div>
  )
}

function CopyAnnouncement({ body, language }: AnnouncementBodyProps) {
  const [status, setStatus] = React.useState<"copied" | "failed">()
  React.useEffect(() => {
    if (!status) return
    const timer = window.setTimeout(() => setStatus(undefined), 2500)
    return () => window.clearTimeout(timer)
  }, [status])

  async function copy() {
    try {
      await navigator.clipboard.writeText(body)
      setStatus("copied")
    } catch {
      setStatus("failed")
    }
  }

  return (
    <div
      aria-live="polite"
      className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
    >
      {status === "failed" && <span>{uiText("复制失败，请手动复制", undefined, language)}</span>}
      <Button type="button" size="sm" variant="ghost" className="shrink-0 px-2" onClick={copy}>
        {status === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
        {status === "copied"
          ? uiText("已复制", undefined, language)
          : uiText("复制", undefined, language)}
      </Button>
    </div>
  )
}
