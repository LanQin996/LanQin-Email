import { defineTheme, type MessageItemProps } from "@lanqin/theme-sdk"
import {
  AttachmentList,
  ComposeButton,
  LoginBrand,
  LoginFooter,
  LoginForm,
  MailboxContent,
  MailboxSwitcher,
  MailNavigation,
  MailToolbar,
  MessageBody,
  MessageItemContent,
  MessageList,
  MessageReader,
  MobileCompose,
  MobileFolders,
  MobileMenu,
  PrimaryFolders,
  RegisterBrand,
  RegisterFooter,
  RegisterForm,
  SearchBar,
  UserMenu,
} from "@lanqin/theme-ui"
import "./grove.css"

function GroveAuth({ register = false }: { register?: boolean }) {
  return (
    <main className="grove-auth mx-auto grid min-h-svh max-w-4xl items-center gap-6 px-5 py-10 md:grid-cols-2 md:gap-12">
      <header className="min-w-0 text-center md:text-left">
        <div className="grove-sprout" aria-hidden="true" />
        {register ? <RegisterBrand /> : <LoginBrand />}
      </header>
      <section className="mx-auto w-full min-w-0 max-w-md rounded-3xl border bg-card p-6 sm:p-8">
        {register ? <RegisterForm /> : <LoginForm />}
        {register ? <RegisterFooter /> : <LoginFooter />}
      </section>
    </main>
  )
}

function GroveDesktop() {
  return (
    <div className="grove-desk flex h-full min-h-0 w-full flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-3 px-4 py-3">
        <UserMenu className="flex w-52 min-w-0 items-center gap-2" />
        <PrimaryFolders className="min-w-0 flex-1 overflow-x-auto" />
        <SearchBar className="ml-auto w-52 lg:w-72" />
      </header>
      <div className="grove-workspace grid min-h-0 flex-1 gap-3 px-3 pb-3">
        <div className="flex min-h-0 min-w-0 flex-col overflow-y-auto rounded-2xl bg-sidebar text-sidebar-foreground">
          <MailboxSwitcher className="px-3 pt-3" />
          <ComposeButton className="grove-compose p-3" />
          <MailNavigation />
        </div>
        <section className="flex min-h-0 min-w-0 flex-col gap-3">
          <MailToolbar className="shrink-0 rounded-2xl bg-card px-3 py-2" />
          <MailboxContent />
        </section>
      </div>
    </div>
  )
}

function GroveReader() {
  return (
    <div className="grove-reader grid min-h-0 min-w-0 flex-1 gap-3">
      <MessageList className="min-h-0 min-w-0 overflow-hidden rounded-2xl border bg-card" />
      <MessageReader className="min-h-0 min-w-0 overflow-hidden rounded-2xl bg-card" />
    </div>
  )
}

function GroveItem({ active, unread, compact }: MessageItemProps) {
  return (
    <div className="grove-row" data-active={active} data-unread={unread} data-compact={compact}>
      <MessageItemContent />
    </div>
  )
}

function GroveDetail() {
  return (
    <div className="mx-auto min-w-0 max-w-4xl">
      <MessageBody />
      <AttachmentList className="grove-files" />
    </div>
  )
}

function GroveDock() {
  return (
    <footer className="grove-dock flex shrink-0 items-center gap-1 border-t bg-card px-2 pt-2">
      <MobileMenu />
      <MobileFolders className="flex min-w-0 flex-1 overflow-x-auto py-1" />
      <MobileCompose />
    </footer>
  )
}

export default defineTheme({
  id: "grove",
  name: { "zh-CN": "青屿", "zh-TW": "青嶼", en: "Grove" },
  version: "1.0.0",
  author: "LanQin",
  front: {
    login: () => <GroveAuth />,
    register: () => <GroveAuth register />,
    desktop: GroveDesktop,
    reader: GroveReader,
    messageItem: GroveItem,
    messageDetail: GroveDetail,
    mobileDock: GroveDock,
  },
})
