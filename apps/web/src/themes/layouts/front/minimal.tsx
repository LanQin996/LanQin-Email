import { useState, type ReactNode } from "react"
import { PanelLeftClose, PanelLeftOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Sidebar } from "@/components/ui/sidebar"
import { uiText, useLanguage } from "@/lib/language"
import type { FrontAuthSlots, FrontDesktopSlots, FrontReaderSlots } from "./front-layout"

export type DockSlots = {
  menu: ReactNode
  folders: ReactNode
  compose: ReactNode
}

export function MinimalDock({ menu, folders, compose }: DockSlots) {
  return (
    <div
      data-front-slot="dock"
      className="flex shrink-0 items-center justify-around gap-1 border-t bg-card px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-card-foreground"
    >
      {menu}
      {folders}
      {compose}
    </div>
  )
}

export function MinimalDesktop({
  identity,
  navigation,
  primaryNavigation,
  quickCompose,
  navigationMenu,
  toolbar,
  search,
  content,
}: FrontDesktopSlots) {
  useLanguage()
  const [expanded, setExpanded] = useState(false)
  const showFolders = !primaryNavigation || expanded
  const toggleLabel = uiText(expanded ? "收起侧栏" : "打开导航")
  return (
    <div data-front-layout="minimal" className="flex h-full min-h-0 w-full flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">{identity}</div>
        {search && (
          <div className="min-w-40 flex-1 [&_input]:rounded-full [&_input]:bg-muted/60 [&_input]:shadow-none">
            {search}
          </div>
        )}
        <div className="ml-auto min-w-0">{toolbar}</div>
      </header>
      <div className="flex min-h-0 flex-1">
        {primaryNavigation && (
          <div
            data-front-slot="rail"
            className="flex w-16 shrink-0 flex-col items-center gap-4 overflow-y-auto border-r py-4"
          >
            {navigationMenu && <div className="lg:hidden">{navigationMenu}</div>}
            <Button
              className="shrink-0 max-lg:hidden"
              type="button"
              size="icon"
              variant="ghost"
              aria-expanded={expanded}
              aria-label={toggleLabel}
              title={toggleLabel}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? <PanelLeftClose /> : <PanelLeftOpen />}
            </Button>
            {quickCompose}
            {primaryNavigation}
          </div>
        )}
        {showFolders && (
          <Sidebar
            collapsible="none"
            className={
              primaryNavigation
                ? "hidden min-h-0 w-56 shrink-0 border-r lg:flex"
                : "min-h-0 w-48 shrink-0 border-r lg:w-56"
            }
          >
            {navigation}
          </Sidebar>
        )}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">{content}</section>
      </div>
    </div>
  )
}

export function MinimalReader({ list, reader }: FrontReaderSlots) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[clamp(19rem,32%,28rem)_minmax(0,1fr)]">
      <div className="min-h-0 min-w-0 border-r" data-front-slot="message-list">
        {list}
      </div>
      <div className="min-h-0 min-w-0 bg-card text-card-foreground" data-front-slot="reader">
        {reader}
      </div>
    </div>
  )
}

export function MinimalAuth({ brand, children, footer }: FrontAuthSlots) {
  return (
    <div
      data-front-layout="minimal"
      className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center gap-8 px-6 py-12"
    >
      <header className="border-b pb-6">{brand}</header>
      {children}
      {footer}
    </div>
  )
}

export function SenderAvatar({ name, unread }: { name: string; unread: boolean }) {
  return (
    <span className="relative shrink-0" aria-hidden data-lanqin-i18n-ignore>
      <Avatar className="size-8">
        <AvatarFallback className="bg-muted text-xs font-medium text-foreground">
          {name.trim()[Symbol.iterator]().next().value?.toUpperCase() || "?"}
        </AvatarFallback>
      </Avatar>
      {unread && (
        <span className="absolute -right-0.5 top-0 size-2.5 rounded-full border-2 border-background bg-primary" />
      )}
    </span>
  )
}
