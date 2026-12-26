import type { ComponentType, ReactNode, RefObject } from "react"
import type { ImperativePanelHandle } from "react-resizable-panels"

export type FrontDesktopSlots = {
  preview?: boolean
  /** Existing interactive folder, label, mailbox, or profile navigation. */
  navigation: ReactNode
  /** Complete classic sidebar, including the rail-specific controls. */
  sidebar: ReactNode
  /** Account and mailbox controls for the Workbench top bar. */
  identity?: ReactNode
  /** Independent host controls for themes that replace the combined sidebar. */
  userMenu?: ReactNode
  onToggleTheme?: () => void
  mailboxSwitcher?: ReactNode
  composeButton?: ReactNode
  folderList?: ReactNode
  externalAccounts?: ReactNode
  labelList?: ReactNode
  primaryNavigation?: ReactNode
  quickCompose?: ReactNode
  navigationMenu?: ReactNode
  /** Existing actions and search, independent of layout. */
  toolbar: ReactNode
  search?: ReactNode
  /** Already-authorized mail or profile content. Never place data fetching here. */
  content: ReactNode
  sidebarPanelRef: RefObject<ImperativePanelHandle>
  onSidebarToggle: (collapsed: boolean) => void
}

export type FrontReaderSlots = {
  preview?: boolean
  list: ReactNode
  reader: ReactNode
}

export type MessageDetailSlots = Readonly<{
  body: ReactNode
  attachments: ReactNode
}>
export type SenderAvatarProps = Readonly<{ name: string; unread: boolean }>

export type FrontAuthSlots = {
  /** Site identity and existing language control. */
  brand: ReactNode
  /** Login or registration form and its existing navigation/actions. */
  children: ReactNode
  footer?: ReactNode
}

export type DockSlots = {
  menu: ReactNode
  folders: ReactNode
  compose: ReactNode
}

export type AdminLayoutLink = Readonly<{
  key: string
  href: string
  label: string
  icon: ReactNode
}>

export type AdminShellSlots = Readonly<{
  previewMobile?: boolean
  brand: ReactNode
  brandLabel: string
  sidebarLanguage: ReactNode
  compactLanguage: ReactNode
  account: ReactNode
  accountLabel: string
  signOut: ReactNode
  navigationLabel: string
  openNavigationLabel: string
  currentLabel: string
  activeKey: string
  links: readonly AdminLayoutLink[]
  children: ReactNode
}>

export type AdminOverviewSlots = Readonly<{
  metrics?: ReactNode
  status: ReactNode
  setup: ReactNode
  domains: ReactNode
  runtime: ReactNode
}>

export type ThemeLanguage = "zh-CN" | "zh-TW" | "en"
export type Surface = "front" | "admin"
export type ThemeText = Readonly<Record<ThemeLanguage, string>>
export type MessageItemProps = Readonly<{
  children: ReactNode
  active: boolean
  unread: boolean
  compact: boolean
}>
export type AuthProps = FrontAuthSlots & { layoutId: string }

export type FrontComponents = {
  desktop: ComponentType<FrontDesktopSlots>
  reader: ComponentType<FrontReaderSlots>
  login: ComponentType<AuthProps>
  register: ComponentType<AuthProps>
  messageItem: ComponentType<MessageItemProps>
  messageDetail?: ComponentType<MessageDetailSlots>
  mobileDock?: ComponentType<DockSlots>
  senderAvatar?: ComponentType<SenderAvatarProps>
  iconNavigation?: boolean
}
export type AdminComponents = {
  Shell: ComponentType<AdminShellSlots>
  Overview: ComponentType<AdminOverviewSlots>
}

export type ReactTheme = Readonly<{
  id: string
  name: string | ThemeText
  version: string
  front?: Partial<FrontComponents>
  admin?: Partial<AdminComponents>
}>
export type DefaultTheme = ReactTheme & { front: FrontComponents; admin: AdminComponents }
