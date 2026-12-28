import { defineTheme, useThemeText, type MessageItemProps } from "@lanqin/theme-sdk"
import {
  AdminDomains,
  AdminMetrics,
  AdminRuntime,
  AdminSetup,
  AdminStatus,
  AttachmentList,
  LoginBrand,
  LoginFooter,
  LoginForm,
  MessageBody,
  MessageItemContent,
  MessageList,
  MessageReader,
  RegisterBrand,
  RegisterFooter,
  RegisterForm,
} from "@lanqin/theme-ui"
import "./folio.css"

function FolioAuth({ register = false }: { register?: boolean }) {
  return (
    <main className="folio-auth grid min-h-svh place-items-center px-4 py-8 sm:py-14">
      <div className="w-full min-w-0 max-w-lg border bg-card px-5 py-7 sm:px-12 sm:py-10">
        <header className="folio-masthead mb-7 text-center">
          {register ? <RegisterBrand /> : <LoginBrand />}
        </header>
        {register ? <RegisterForm /> : <LoginForm />}
        {register ? <RegisterFooter /> : <LoginFooter />}
        <div className="folio-endmark" aria-hidden="true" />
      </div>
    </main>
  )
}

function FolioReader() {
  return (
    <div className="folio-spread grid min-h-0 min-w-0 flex-1">
      <MessageList className="min-h-0 min-w-0 overflow-hidden border-r" />
      <MessageReader className="min-h-0 min-w-0 overflow-hidden bg-card" />
    </div>
  )
}

function FolioItem({ active, unread, compact }: MessageItemProps) {
  return (
    <div className="folio-entry" data-active={active} data-unread={unread} data-compact={compact}>
      <MessageItemContent />
    </div>
  )
}

function FolioDetail() {
  return (
    <div className="folio-letter mx-auto min-w-0 max-w-5xl">
      <MessageBody />
      <AttachmentList className="folio-enclosures" />
    </div>
  )
}

function FolioOverview() {
  const title = useThemeText("运行概览")
  return (
    <div className="folio-overview min-w-0 space-y-5">
      <h2 className="folio-masthead text-2xl font-semibold" data-lanqin-i18n-ignore>
        {title}
      </h2>
      <AdminMetrics className="folio-metrics grid gap-px border bg-border sm:grid-cols-2 xl:grid-cols-4" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-5">
          <AdminStatus />
          <AdminDomains />
        </div>
        <div className="min-w-0 space-y-5 lg:border-l lg:pl-5">
          <AdminSetup />
          <AdminRuntime />
        </div>
      </div>
    </div>
  )
}

export default defineTheme({
  id: "folio",
  name: { "zh-CN": "纸序", "zh-TW": "紙序", en: "Folio" },
  version: "1.0.0",
  author: "LanQin",
  front: {
    login: () => <FolioAuth />,
    register: () => <FolioAuth register />,
    reader: FolioReader,
    messageItem: FolioItem,
    messageDetail: FolioDetail,
  },
  admin: { Overview: FolioOverview },
})
