import { useTheme, useThemeText, type MessageItemProps } from "@lanqin/theme-sdk"
import {
  AdminDomains,
  AdminMetrics,
  AdminRuntime,
  AdminSetup,
  AdminStatus,
  AttachmentList,
  Badge,
  cn,
  LoginBrand,
  LoginFooter,
  LoginForm,
  MessageBody,
  MessageItemContent,
  MessageList,
  MessageReader,
} from "@lanqin/theme-ui"

export function InkLogin() {
  return (
    <main
      className="mx-auto grid min-h-svh max-w-5xl items-center gap-8 px-6 py-12 md:grid-cols-2"
      data-ink="login"
    >
      <header className="border-l-4 border-primary pl-6">
        <LoginBrand />
      </header>
      <section className="w-full max-w-md rounded-xl border bg-card p-6 text-card-foreground">
        <LoginForm />
        <LoginFooter />
      </section>
    </main>
  )
}

export function InkReader() {
  return (
    <div
      data-ink="reader"
      className="grid min-h-0 flex-1 grid-cols-[minmax(17rem,35%)_minmax(0,1fr)] gap-3 bg-muted/50 p-3"
    >
      <MessageList className="min-h-0 overflow-hidden rounded-xl bg-background" />
      <MessageReader className="min-h-0 overflow-hidden rounded-xl border bg-card text-card-foreground" />
    </div>
  )
}

export function InkDetail() {
  return (
    <div data-ink="detail">
      <MessageBody />
      <AttachmentList />
    </div>
  )
}

export function InkItem({ active, unread, compact }: MessageItemProps) {
  const { dark } = useTheme()
  return (
    <div
      data-ink="message"
      className={cn(
        "border-l-2 border-transparent",
        unread && "border-primary",
        !compact && "mx-1 my-1 rounded-lg overflow-hidden",
        active && (dark ? "bg-accent" : "bg-muted")
      )}
    >
      <MessageItemContent />
    </div>
  )
}

export function InkOverview() {
  const title = useThemeText("运行概览")
  return (
    <div className="space-y-5" data-ink="overview">
      <Badge variant="secondary" data-lanqin-i18n-ignore>
        {title}
      </Badge>
      <AdminMetrics className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <AdminStatus />
          <AdminDomains />
        </div>
        <div className="min-w-0 space-y-5">
          <AdminSetup />
          <AdminRuntime />
        </div>
      </div>
    </div>
  )
}
