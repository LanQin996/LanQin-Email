import { Link } from "react-router-dom"
import { Moon, Sun } from "lucide-react"
import { useTheme, useThemeText } from "./index"
import { Button } from "@/components/ui/button"
import { part, useViewSlots, type PartProps } from "./slots"

// Each part renders an existing host node. Missing controls (including actions
// the current mailbox cannot perform) disappear without leaving an empty box.
export const MailSidebar = part("MailSidebar", "desktop", (s) => s.sidebar)
export const MailIdentity = part("MailIdentity", "desktop", (s) => s.identity)
export const UserMenu = part("UserMenu", "desktop", (s) => s.userMenu)
export const MailboxSwitcher = part("MailboxSwitcher", "desktop", (s) => s.mailboxSwitcher)
export const ComposeButton = part("ComposeButton", "desktop", (s) => s.composeButton)
export function ThemeToggle({ className }: PartProps) {
  const { dark, preview } = useTheme()
  const { onToggleTheme } = useViewSlots("desktop")
  const label = useThemeText(dark ? "切换到浅色模式" : "切换到深色模式")
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className={className}
      aria-label={label}
      title={label}
      disabled={preview || !onToggleTheme}
      onClick={onToggleTheme}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}
export const MailNavigation = part("MailNavigation", "desktop", (s) => s.navigation)
export const NavigationMenu = part("NavigationMenu", "desktop", (s) => s.navigationMenu)
export const PrimaryFolders = part("PrimaryFolders", "desktop", (s) => s.primaryNavigation)
export const FolderList = part("FolderList", "desktop", (s) => s.folderList)
export const ExternalAccounts = part("ExternalAccounts", "desktop", (s) => s.externalAccounts)
export const LabelList = part("LabelList", "desktop", (s) => s.labelList)
export const MailToolbar = part("MailToolbar", "desktop", (s) => s.toolbar)
export const SearchBar = part("SearchBar", "desktop", (s) => s.search)
export const MailboxContent = part("MailboxContent", "desktop", (s) => s.content)

export const MessageList = part("MessageList", "reader", (s) => s.list)
export const MessageReader = part("MessageReader", "reader", (s) => s.reader)
export const MessageItemContent = part("MessageItemContent", "messageItem", (s) => s.children)
export const MessageBody = part("MessageBody", "messageDetail", (s) => s.body)
export const AttachmentList = part("AttachmentList", "messageDetail", (s) => s.attachments)

export const MobileMenu = part("MobileMenu", "mobileDock", (s) => s.menu)
export const MobileFolders = part("MobileFolders", "mobileDock", (s) => s.folders)
export const MobileCompose = part("MobileCompose", "mobileDock", (s) => s.compose)

export const LoginBrand = part("LoginBrand", "login", (s) => s.brand)
export const LoginForm = part("LoginForm", "login", (s) => s.children)
export const LoginFooter = part("LoginFooter", "login", (s) => s.footer)
export const RegisterBrand = part("RegisterBrand", "register", (s) => s.brand)
export const RegisterForm = part("RegisterForm", "register", (s) => s.children)
export const RegisterFooter = part("RegisterFooter", "register", (s) => s.footer)

export const AdminBrand = part("AdminBrand", "Shell", (s) => s.brand)
export const AdminAccount = part("AdminAccount", "Shell", (s) => s.account)
export const AdminLanguage = part("AdminLanguage", "Shell", (s) => s.compactLanguage)
export const AdminSignOut = part("AdminSignOut", "Shell", (s) => s.signOut)
export const AdminContent = part("AdminContent", "Shell", (s) => s.children)

export function AdminNavigation({ className }: PartProps) {
  const { activeKey, links, navigationLabel } = useViewSlots("Shell")
  if (!links.length) return null
  return (
    <nav aria-label={navigationLabel} className={className}>
      {links.map(({ key, href, icon, label }) => (
        <Button
          key={key}
          size="sm"
          className="shrink-0 gap-2"
          variant={key === activeKey ? "secondary" : "ghost"}
          asChild
        >
          <Link to={href} aria-current={key === activeKey ? "page" : undefined}>
            {icon}
            {label}
          </Link>
        </Button>
      ))}
    </nav>
  )
}

export const AdminMetrics = part("AdminMetrics", "Overview", (s) => s.metrics)
export const AdminStatus = part("AdminStatus", "Overview", (s) => s.status)
export const AdminDomains = part("AdminDomains", "Overview", (s) => s.domains)
export const AdminSetup = part("AdminSetup", "Overview", (s) => s.setup)
export const AdminRuntime = part("AdminRuntime", "Overview", (s) => s.runtime)
