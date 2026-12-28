import { LayoutBoundary } from "@/components/layout-boundary"
import { useFrontTemplate } from "@/lib/template-layout"
import type { FrontDesktopSlots } from "@/themes/layouts/front/front-layout"
import { frontTemplateLayouts } from "@/themes/layouts/front/registry"
import {
  uiMessage,
  type UiText,
  getInitialLanguage,
  uiText,
  useLanguage as useUiLanguage,
} from "@/lib/language"
import { errorMessage } from "@/lib/ui-errors"
import { LanguageSelector } from "@/components/language-selector"
import { PersonalThemeSetting } from "@/components/personal-theme-setting"
import { MailStatistics } from "@/components/mail-statistics"

import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ImperativePanelHandle } from "react-resizable-panels"
import { useNavigate, useSearchParams } from "react-router-dom"
import {
  ArrowLeft,
  BarChart3,
  Ban,
  Bell,
  CalendarClock,
  Clock3,
  Contact,
  Copy,
  History,
  Info,
  KeyRound,
  Laptop,
  Link2,
  LogOut,
  Mail,
  MailCheck,
  MailX,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PencilLine,
  Plus,
  RefreshCcw,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import {
  api,
  APIToken,
  BlockedSender,
  ExternalImapAccount,
  ExternalImapAccountPayload,
  ExternalImapFolder,
  ExternalImapOAuthProvider,
  ExternalImapStorageMode,
  ExternalImapSyncRun,
  ExternalImapTlsMode,
  ForwardAddress,
  MailboxShare,
  MailboxShareAuditEvent,
  MailboxSharePayload,
  MailboxShareUpdatePayload,
  MailLabel,
  MailRule,
  MailRuleAction,
  MailRuleCondition,
  Mailbox,
  MailboxApplyOptions,
  MailSignature,
  MailStats,
  PermissionLimits,
  ShareUser,
  TelegramSettings,
  UserNotification,
} from "@/lib/api"
import { cn, formatBytes } from "@/lib/utils"
import { applyTheme, getInitialTheme } from "@/lib/theme"
import { DisplayMode, useDisplayMode } from "@/lib/display-mode"
import { useMe } from "@/hooks/use-me"
import { useLogout } from "@/hooks/use-logout"
import { useIsMobile } from "@/hooks/use-mobile"
import { validatePasswordConfirm } from "@/lib/validation"
import { hasPermission } from "@/lib/permissions"
import { Button } from "@/components/ui/button"
import { PasswordInput } from "@/components/ui/password-input"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { TelegramSettingsCard } from "@/components/telegram-settings-card"
import {
  actionSummary,
  commonRuleFolders,
  conditionFieldLabels,
  conditionFields,
  conditionOperatorLabels,
  conditionOperatorsForField,
  conditionPlaceholder,
  conditionSummary,
  defaultConditionOperator,
  isForwardEmail,
  normalizeDraftAction,
  ruleActionLabels,
  type RuleConditionField,
  type RuleConditionOperator,
  type RuleCreatePayload,
} from "@/components/mail-rule-utils"
import { useToast } from "@/hooks/use-toast"

type Tab =
  | "profile"
  | "apiTokens"
  | "mailboxes"
  | "sharing"
  | "clients"
  | "signatures"
  | "contacts"
  | "cleanup"
  | "rules"
  | "blocked"
  | "stats"
type PendingConfirm = {
  title: UiText
  description?: UiText
  confirmText: string
  destructive?: boolean
  onConfirm: () => void
}
const tabs: Record<Tab, { label: string; icon: React.ReactNode }> = {
  profile: { label: "账户资料", icon: <Settings className="h-4 w-4" /> },
  apiTokens: { label: "API Token", icon: <KeyRound className="h-4 w-4" /> },
  mailboxes: { label: "邮箱管理", icon: <Mail className="h-4 w-4" /> },
  sharing: { label: "邮箱共享", icon: <Share2 className="h-4 w-4" /> },
  clients: { label: "第三方客户端", icon: <Laptop className="h-4 w-4" /> },
  signatures: { label: "签名管理", icon: <KeyRound className="h-4 w-4" /> },
  contacts: { label: "联系人管理", icon: <Contact className="h-4 w-4" /> },
  cleanup: { label: "邮件清理", icon: <Trash2 className="h-4 w-4" /> },
  rules: { label: "收件规则", icon: <SlidersHorizontal className="h-4 w-4" /> },
  blocked: { label: "被拦截邮件", icon: <Ban className="h-4 w-4" /> },
  stats: { label: "数据统计", icon: <BarChart3 className="h-4 w-4" /> },
}
const tabKeys = Object.keys(tabs) as Tab[]
export function ProfilePage() {
  useUiLanguage()

  const me = useMe()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const forceClassic = params.get("layout") === "classic"
  const mailboxPath = forceClassic ? "/?layout=classic" : "/"
  const { toast } = useToast()
  const passwordFormRef = React.useRef<HTMLFormElement>(null)
  const twoFactorFormRef = React.useRef<HTMLFormElement>(null)
  const sidebarPanelRef = React.useRef<ImperativePanelHandle>(null)
  const [classicSidebarCollapsed, setSidebarCollapsed] = React.useState(false)
  const [mailboxId, setMailboxId] = React.useState(
    () => localStorage.getItem("lanqin:selected-mailbox") || ""
  )
  const [darkMode, setDarkMode] = React.useState(getInitialTheme)
  const [displayMode, setDisplayMode] = useDisplayMode()
  const [blockedMailboxId, setBlockedMailboxId] = React.useState("all")
  const [ruleDialogOpen, setRuleDialogOpen] = React.useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false)
  const [externalRunAccountId, setExternalRunAccountId] = React.useState("")
  const isMobile = useIsMobile()
  const template = useFrontTemplate()
  const { desktop: DesktopLayout } = template
  const { desktop: ClassicDesktop } = frontTemplateLayouts.classic
  const customLayout = template.desktopId !== "classic"
  const sidebarCollapsed = !isMobile && classicSidebarCollapsed
  React.useEffect(() => {
    if (isMobile || customLayout) setSidebarCollapsed(false)
  }, [isMobile, customLayout])
  const themeMountedRef = React.useRef(false)

  const rawTab = params.get("tab") as Tab | null
  const user = me.data?.user
  const canAccessMail = hasPermission(user, "mail.access")
  const canReadMail = hasPermission(user, "mail.messages.read")
  const canOrganizeMail = hasPermission(user, "mail.messages.organize")
  const canManageLabels = hasPermission(user, "mail.labels.manage")
  const canManageContacts = hasPermission(user, "mail.contacts.manage")
  const canManageSignatures = hasPermission(user, "mail.signatures.manage")
  const canManageRules = hasPermission(user, "mail.rules.manage")
  const canManageBlocked = hasPermission(user, "mail.blocked_senders.manage")
  const canViewStats = hasPermission(user, "mail.stats.view")
  const canApplyMailbox = hasPermission(user, "mail.mailboxes.apply")
  const visibleTabKeys = tabKeys.filter((key) => {
    if (key === "profile") return true
    if (key === "apiTokens") return true
    if (key === "mailboxes") return canAccessMail || canApplyMailbox
    if (key === "sharing") return canAccessMail && canReadMail
    if (key === "clients") return canAccessMail
    if (key === "signatures") return canManageSignatures
    if (key === "contacts") return canManageContacts
    if (key === "cleanup") return canOrganizeMail
    if (key === "rules") return canManageRules
    if (key === "blocked") return canManageBlocked
    if (key === "stats") return canViewStats
    return false
  })
  const tab: Tab = rawTab && visibleTabKeys.includes(rawTab) ? rawTab : "profile"
  const mailboxes = useQuery({
    queryKey: ["mailboxes", "owned"],
    queryFn: api.myOwnedMailboxes,
    enabled: canAccessMail,
  })
  const mailboxApplyOptions = useQuery({
    queryKey: ["mailbox-apply-options"],
    queryFn: api.mailboxApplyOptions,
    enabled: canApplyMailbox,
  })
  const publicSettings = useQuery({ queryKey: ["public-settings"], queryFn: api.publicSettings })
  const apiTokens = useQuery({ queryKey: ["api-tokens"], queryFn: api.apiTokens })
  const contacts = useQuery({
    queryKey: ["contacts"],
    queryFn: api.contacts,
    enabled: canManageContacts,
  })
  const signatures = useQuery({
    queryKey: ["signatures"],
    queryFn: api.signatures,
    enabled: canManageSignatures,
  })
  const rules = useQuery({ queryKey: ["rules"], queryFn: api.rules, enabled: canManageRules })
  const telegramSettings = useQuery({
    queryKey: ["telegram-settings"],
    queryFn: api.telegramSettings,
    enabled: canManageRules,
  })
  const forwardAddresses = useQuery({
    queryKey: ["forward-addresses"],
    queryFn: api.forwardAddresses,
    enabled: canManageRules,
  })
  const blocked = useQuery({
    queryKey: ["blocked-senders"],
    queryFn: api.blockedSenders,
    enabled: canManageBlocked,
  })
  const selectedMailbox = React.useMemo(
    () => mailboxes.data?.items.find((m) => m.id === mailboxId),
    [mailboxes.data?.items, mailboxId]
  )
  const activeMailboxId = selectedMailbox?.id || ""
  const externalImapEnabled = publicSettings.data?.externalImapEnabled ?? false
  const externalImapAccounts = useQuery({
    queryKey: ["external-imap-accounts", activeMailboxId],
    queryFn: () => api.externalImapAccounts(activeMailboxId),
    enabled: !!activeMailboxId && canAccessMail && externalImapEnabled,
  })
  React.useEffect(() => {
    if (!externalRunAccountId) return
    if (externalImapAccounts.data?.items.some((item) => item.id === externalRunAccountId)) return
    setExternalRunAccountId("")
  }, [externalImapAccounts.data?.items, externalRunAccountId])
  const selectedExternalRunAccount = externalImapAccounts.data?.items.find(
    (item) => item.id === externalRunAccountId
  )
  const externalRunFolders = useQuery({
    queryKey: ["external-imap-run-folders", externalRunAccountId],
    queryFn: () => api.externalFolders(externalRunAccountId),
    enabled:
      !!externalRunAccountId &&
      !!selectedExternalRunAccount &&
      canAccessMail &&
      externalImapEnabled,
  })
  const externalSyncRuns = useQuery({
    queryKey: ["external-imap-sync-runs", externalRunAccountId],
    queryFn: () => api.externalImapSyncRuns(externalRunAccountId),
    enabled:
      !!externalRunAccountId &&
      !!selectedExternalRunAccount &&
      canAccessMail &&
      externalImapEnabled,
  })
  const ruleLabels = useQuery({
    queryKey: ["labels", "rules", activeMailboxId],
    queryFn: () => api.labels(activeMailboxId),
    enabled: !!activeMailboxId && canManageRules && (canReadMail || canManageLabels),
  })
  const stats = useQuery({
    queryKey: ["mail-stats", activeMailboxId],
    queryFn: () => api.mailStats(activeMailboxId),
    enabled: !!activeMailboxId && canViewStats,
  })

  const profile = useMutation({
    mutationFn: (form: FormData) =>
      api.updateProfile({ displayName: String(form.get("displayName") || "") }),
    onSuccess: (data) => {
      qc.setQueryData(["me"], data)
      toast({ title: "个人资料已保存" })
    },
    onError: (error) => toast({ title: "保存失败", description: errorMessage(error) }),
  })
  const password = useMutation({
    mutationFn: (form: FormData) => {
      const newPassword = String(form.get("newPassword") || "")
      validatePasswordConfirm(
        newPassword,
        String(form.get("confirmPassword") || ""),
        "两次输入的新密码不一致"
      )
      return api.changePassword({
        currentPassword: String(form.get("currentPassword") || ""),
        newPassword,
      })
    },
    onSuccess: () => {
      passwordFormRef.current?.reset()
      toast({ title: "密码已更新" })
    },
    onError: (error) => toast({ title: "修改失败", description: errorMessage(error) }),
  })
  const setupTwoFactor = useMutation({
    mutationFn: api.setupTwoFactor,
    onSuccess: () => toast({ title: "双因素密钥已生成" }),
    onError: (error) => toast({ title: "生成失败", description: errorMessage(error) }),
  })
  const enableTwoFactor = useMutation({
    mutationFn: (form: FormData) => api.enableTwoFactor(String(form.get("code") || "")),
    onSuccess: (data) => {
      qc.setQueryData(["me"], data)
      setupTwoFactor.reset()
      twoFactorFormRef.current?.reset()
      toast({ title: "双因素认证已启用" })
    },
    onError: (error) => toast({ title: "启用失败", description: errorMessage(error) }),
  })
  const disableTwoFactor = useMutation({
    mutationFn: (form: FormData) =>
      api.disableTwoFactor(
        String(form.get("code") || ""),
        String(form.get("currentPassword") || "")
      ),
    onSuccess: (data) => {
      qc.setQueryData(["me"], data)
      twoFactorFormRef.current?.reset()
      toast({ title: "双因素认证已关闭" })
    },
    onError: (error) => toast({ title: "关闭失败", description: errorMessage(error) }),
  })
  const createApiToken = useMutation({
    mutationFn: (payload: { name: string; expiresAt?: string; scopes: string[] }) =>
      api.createApiToken(payload),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["api-tokens"] })
      toast({ title: "API Token 已创建" })
      return res
    },
    onError: (error) => toast({ title: "创建失败", description: errorMessage(error) }),
  })
  const updateApiToken = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string
      payload: { name?: string; expiresAt?: string; disabled?: boolean; scopes?: string[] }
    }) => api.updateApiToken(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["api-tokens"] })
      toast({ title: "API Token 已更新" })
    },
    onError: (error) => toast({ title: "更新失败", description: errorMessage(error) }),
  })
  const deleteApiToken = useMutation({
    mutationFn: api.deleteApiToken,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["api-tokens"] })
      toast({ title: "API Token 已撤销" })
    },
    onError: (error) => toast({ title: "撤销失败", description: errorMessage(error) }),
  })
  const createContact = useMutation({
    mutationFn: (form: FormData) =>
      api.createContact({
        name: String(form.get("name") || ""),
        email: String(form.get("email") || ""),
        note: String(form.get("note") || ""),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["contacts"] })
      toast({ title: "联系人已保存" })
    },
    onError: (error) => toast({ title: "保存失败", description: errorMessage(error) }),
  })
  const deleteContact = useMutation({
    mutationFn: api.deleteContact,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["contacts"] })
      toast({ title: "联系人已删除" })
    },
  })
  const createSignature = useMutation({
    mutationFn: (form: FormData) =>
      api.createSignature({
        mailboxId: String(form.get("mailboxId") || ""),
        name: String(form.get("name") || ""),
        content: String(form.get("content") || ""),
        isDefault: form.get("isDefault") === "on",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["signatures"] })
      qc.invalidateQueries({ queryKey: ["signature"] })
      toast({ title: "签名已保存" })
    },
    onError: (error) => toast({ title: "保存失败", description: errorMessage(error) }),
  })
  const updateSignature = useMutation({
    mutationFn: ({ id, form }: { id: string; form: FormData }) =>
      api.updateSignature(id, {
        mailboxId: String(form.get("mailboxId") || ""),
        name: String(form.get("name") || ""),
        content: String(form.get("content") || ""),
        isDefault: form.get("isDefault") === "on",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["signatures"] })
      qc.invalidateQueries({ queryKey: ["signature"] })
      toast({ title: "签名已更新" })
    },
    onError: (error) => toast({ title: "保存失败", description: errorMessage(error) }),
  })
  const setDefaultSignature = useMutation({
    mutationFn: api.setDefaultSignature,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["signatures"] })
      qc.invalidateQueries({ queryKey: ["signature"] })
      toast({ title: "默认签名已更新" })
    },
    onError: (error) => toast({ title: "设置失败", description: errorMessage(error) }),
  })
  const deleteSignature = useMutation({
    mutationFn: api.deleteSignature,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["signatures"] })
      qc.invalidateQueries({ queryKey: ["signature"] })
      toast({ title: "签名已删除" })
    },
  })
  const createRule = useMutation({
    mutationFn: (payload: {
      mailboxId: string
      name: string
      matchMode: "all" | "any"
      conditions: MailRuleCondition[]
      actions: MailRuleAction[]
      applyToExisting: boolean
      stopProcessing: boolean
      enabled: boolean
    }) => api.createRule(payload),
    onSuccess: (rule) => {
      qc.invalidateQueries({ queryKey: ["rules"] })
      qc.invalidateQueries({ queryKey: ["messages"] })
      qc.invalidateQueries({ queryKey: ["mail-stats"] })
      qc.invalidateQueries({ queryKey: ["labels"] })
      setRuleDialogOpen(false)
      toast({
        title: rule.appliedExistingCount
          ? uiMessage("收件规则已保存，已应用 {0} 封邮件", [rule.appliedExistingCount])
          : "收件规则已保存",
      })
    },
    onError: (error) => toast({ title: "保存失败", description: errorMessage(error) }),
  })
  const deleteRule = useMutation({
    mutationFn: api.deleteRule,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rules"] })
      toast({ title: "规则已删除" })
    },
  })
  const saveTelegramSettings = useMutation({
    mutationFn: api.saveTelegramSettings,
    onSuccess: (item) => {
      qc.setQueryData(["telegram-settings"], item)
      toast({ title: "Telegram 通知已保存" })
    },
    onError: (error) => toast({ title: "保存失败", description: errorMessage(error) }),
  })
  const testTelegramSettings = useMutation({
    mutationFn: api.testTelegramSettings,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["telegram-settings"] })
      toast({ title: "Telegram 测试消息已发送" })
    },
    onError: (error) => {
      qc.invalidateQueries({ queryKey: ["telegram-settings"] })
      toast({ title: "测试失败", description: errorMessage(error) })
    },
  })
  const deleteTelegramSettings = useMutation({
    mutationFn: api.deleteTelegramSettings,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["telegram-settings"] })
      toast({ title: "Telegram 配置已删除" })
    },
    onError: (error) => toast({ title: "删除失败", description: errorMessage(error) }),
  })
  const requestForwardAddress = useMutation({
    mutationFn: api.requestForwardAddressVerification,
    onSuccess: (item) => {
      qc.invalidateQueries({ queryKey: ["forward-addresses"] })
      toast({ title: item.verified ? "邮箱已验证" : "验证码已发送" })
    },
    onError: (error) => toast({ title: "发送失败", description: errorMessage(error) }),
  })
  const verifyForwardAddress = useMutation({
    mutationFn: ({ id, code }: { id: string; code: string }) => api.verifyForwardAddress(id, code),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["forward-addresses"] })
      toast({ title: "转发邮箱验证成功" })
    },
    onError: (error) => toast({ title: "验证失败", description: errorMessage(error) }),
  })
  const deleteForwardAddress = useMutation({
    mutationFn: api.deleteForwardAddress,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["forward-addresses"] })
      toast({ title: "转发邮箱已移除" })
    },
    onError: (error) => toast({ title: "移除失败", description: errorMessage(error) }),
  })
  const createBlocked = useMutation({
    mutationFn: (form: FormData) =>
      api.createBlockedSender({
        mailboxId: blockedMailboxId === "all" ? "" : blockedMailboxId,
        email: String(form.get("email") || ""),
        reason: String(form.get("reason") || ""),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["blocked-senders"] })
      toast({ title: "拦截规则已保存" })
    },
    onError: (error) => toast({ title: "保存失败", description: errorMessage(error) }),
  })
  const deleteBlocked = useMutation({
    mutationFn: api.deleteBlockedSender,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["blocked-senders"] })
      toast({ title: "拦截规则已删除" })
    },
  })
  const cleanup = useMutation({
    mutationFn: (target: "empty-trash" | "empty-spam" | "archive-read-inbox") =>
      api.cleanupMail({ mailboxId, target }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["mail-stats"] })
      qc.invalidateQueries({ queryKey: ["folders"] })
      qc.invalidateQueries({ queryKey: ["messages"] })
      toast({ title: uiMessage("已处理 {0} 封邮件", [res.affected]) })
    },
    onError: (error) => toast({ title: "清理失败", description: errorMessage(error) }),
  })
  const applyMailbox = useMutation({
    mutationFn: api.applyMailbox,
    onSuccess: (mailbox) => {
      qc.invalidateQueries({ queryKey: ["mailboxes", "owned"] })
      qc.invalidateQueries({ queryKey: ["mailbox-apply-options"] })
      qc.invalidateQueries({ queryKey: ["me"] })
      setMailboxId(mailbox.id)
      toast({ title: "邮箱已申请" })
    },
    onError: (error) => toast({ title: "申请失败", description: errorMessage(error) }),
  })
  const createExternalImap = useMutation({
    mutationFn: api.createExternalImapAccount,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["external-imap-accounts"] })
      qc.invalidateQueries({ queryKey: ["mail-external-accounts"] })
      toast({ title: "外部 IMAP 已保存" })
    },
    onError: (error) => toast({ title: "保存失败", description: errorMessage(error) }),
  })
  const updateExternalImap = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ExternalImapAccountPayload }) =>
      api.updateExternalImapAccount(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["external-imap-accounts"] })
      qc.invalidateQueries({ queryKey: ["mail-external-accounts"] })
      toast({ title: "外部 IMAP 已更新" })
    },
    onError: (error) => toast({ title: "更新失败", description: errorMessage(error) }),
  })
  const deleteExternalImap = useMutation({
    mutationFn: api.deleteExternalImapAccount,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["external-imap-accounts"] })
      qc.invalidateQueries({ queryKey: ["mail-external-accounts"] })
      toast({ title: "外部 IMAP 已删除" })
    },
    onError: (error) => toast({ title: "删除失败", description: errorMessage(error) }),
  })
  const testExternalImap = useMutation({
    mutationFn: api.testExternalImapAccount,
    onSuccess: (res) => toast({ title: uiMessage("连接成功，发现 {0} 个文件夹", [res.folders]) }),
    onError: (error) => toast({ title: "连接失败", description: errorMessage(error) }),
  })
  const syncExternalImap = useMutation({
    mutationFn: api.syncExternalImapAccount,
    onSuccess: (run) => {
      qc.invalidateQueries({ queryKey: ["external-imap-accounts"] })
      qc.invalidateQueries({ queryKey: ["external-imap-sync-runs"] })
      qc.invalidateQueries({ queryKey: ["folders"] })
      qc.invalidateQueries({ queryKey: ["messages"] })
      toast({ title: uiMessage("同步完成：导入 {0}，跳过 {1}", [run.imported, run.skipped]) })
    },
    onError: (error) => toast({ title: "同步失败", description: errorMessage(error) }),
  })
  const syncExternalImapFolder = useMutation({
    mutationFn: ({ id, folder }: { id: string; folder: string }) =>
      api.syncExternalImapFolder(id, folder),
    onSuccess: (run) => {
      qc.invalidateQueries({ queryKey: ["external-imap-accounts"] })
      qc.invalidateQueries({ queryKey: ["external-imap-sync-runs"] })
      qc.invalidateQueries({ queryKey: ["folders"] })
      qc.invalidateQueries({ queryKey: ["messages"] })
      toast({
        title: uiMessage("{0} 同步完成：导入 {1}，跳过 {2}", [
          run.folder || "文件夹",
          run.imported,
          run.skipped,
        ]),
      })
    },
    onError: (error) => toast({ title: "同步失败", description: errorMessage(error) }),
  })
  const startExternalOAuth = useMutation({
    mutationFn: ({
      provider,
      mailboxId,
      email,
      storageMode,
    }: {
      provider: ExternalImapOAuthProvider
      mailboxId: string
      email: string
      storageMode: ExternalImapStorageMode
    }) =>
      api.startExternalImapOAuth(provider, {
        mailboxId,
        email,
        storageMode,
        syncReadState: true,
        enabled: true,
      }),
    onSuccess: (res) => {
      window.location.href = res.url
    },
    onError: (error) => toast({ title: "授权失败", description: errorMessage(error) }),
  })

  React.useEffect(() => {
    if (!mailboxes.isSuccess) return
    const items = mailboxes.data?.items || []
    if (items.length === 0) {
      if (mailboxId) setMailboxId("")
      localStorage.removeItem("lanqin:selected-mailbox")
      return
    }
    if (!mailboxId || !items.some((m) => m.id === mailboxId)) setMailboxId(items[0].id)
  }, [mailboxId, mailboxes.isSuccess, mailboxes.data?.items])
  React.useEffect(() => {
    if (mailboxId) localStorage.setItem("lanqin:selected-mailbox", mailboxId)
    else localStorage.removeItem("lanqin:selected-mailbox")
  }, [mailboxId])
  React.useEffect(() => {
    applyTheme(darkMode, themeMountedRef.current)
    themeMountedRef.current = true
  }, [darkMode])
  React.useEffect(() => {
    const result = params.get("linuxdo")
    if (!result) return
    const messages: Record<string, { title: string; description?: string }> = {
      linked: { title: "Linux.do 账号已绑定" },
      cancelled: { title: "已取消 Linux.do 授权" },
      state: { title: "Linux.do 绑定失败", description: "授权状态无效或已过期，请重试" },
      code: { title: "Linux.do 绑定失败", description: "Linux.do 未返回授权码" },
      upstream: { title: "Linux.do 绑定失败", description: "无法验证 Linux.do 账号，请稍后重试" },
      configuration: {
        title: "Linux.do 绑定失败",
        description: "Linux.do SSO 配置已变更或当前不可用",
      },
      ineligible: { title: "Linux.do 绑定失败", description: "该 Linux.do 账号未激活或已被禁言" },
      conflict: { title: "Linux.do 绑定失败", description: "该身份或当前用户已有其他绑定" },
      session: { title: "Linux.do 绑定失败", description: "登录会话已失效，请重新登录" },
      save: { title: "Linux.do 绑定失败", description: "绑定信息保存失败，请稍后重试" },
    }
    toast(messages[result] || { title: "Linux.do 绑定未完成" })
    if (result === "linked") qc.invalidateQueries({ queryKey: ["linuxdo-identity"] })
    const next = new URLSearchParams(params)
    next.delete("linuxdo")
    setParams(next, { replace: true })
  }, [params, qc, setParams, toast])

  const logout = useLogout()
  async function copy(text: string) {
    await navigator.clipboard.writeText(text)
    toast({ title: "已复制" })
  }
  function setTab(next: Tab) {
    const visibleNext = visibleTabKeys.includes(next) ? next : "profile"
    const search = new URLSearchParams()
    if (forceClassic) search.set("layout", "classic")
    if (visibleNext !== "profile") search.set("tab", visibleNext)
    setParams(search)
    setMobileSidebarOpen(false)
  }
  function toggleSidebar() {
    if (sidebarCollapsed) {
      sidebarPanelRef.current?.expand(14)
      setSidebarCollapsed(false)
    } else {
      sidebarPanelRef.current?.collapse()
      setSidebarCollapsed(true)
    }
  }
  if (me.isLoading)
    return (
      <div className="grid h-svh place-items-center text-muted-foreground">
        {uiText("加载中...")}
      </div>
    )
  if (me.isError || !user)
    return (
      <div className="grid h-svh place-items-center text-muted-foreground">
        {uiText("登录状态已失效")}
      </div>
    )

  const profileNavigation = (
    <SidebarContent>
      <SidebarGroup>
        {!sidebarCollapsed && <SidebarGroupLabel>{uiText("个人中心")}</SidebarGroupLabel>}
        <SidebarGroupContent>
          <SidebarMenu>
            {visibleTabKeys.map((key) => (
              <SidebarMenuItem key={key}>
                <SidebarMenuButton
                  isActive={tab === key}
                  className={cn(sidebarCollapsed && "justify-center px-0")}
                  onClick={() => setTab(key)}
                >
                  {tabs[key].icon}
                  {!sidebarCollapsed && <span>{uiText(tabs[key].label)}</span>}
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>
  )
  const profileIdentity = (
    <AccountHeader
      collapsed={sidebarCollapsed}
      name={user.displayName || selectedMailbox?.address || "LanQin"}
      email={user.email || selectedMailbox?.address}
      darkMode={darkMode}
      onToggleTheme={() => setDarkMode((v) => !v)}
      onBack={() => navigate(mailboxPath)}
    />
  )
  const sidebarContent = (
    <Sidebar collapsible="none" className="h-full w-full border-r bg-sidebar">
      <SidebarHeader className={cn("border-b py-4", sidebarCollapsed ? "px-2" : "px-4")}>
        {profileIdentity}
      </SidebarHeader>
      {profileNavigation}
      <div
        className={cn("mt-auto border-t p-2", sidebarCollapsed ? "flex flex-col items-center" : "")}
      >
        <Button
          type="button"
          variant="ghost"
          size={sidebarCollapsed ? "icon" : "sm"}
          className={cn("text-muted-foreground", !sidebarCollapsed && "w-full justify-start")}
          onClick={logout}
        >
          <LogOut className="h-4 w-4" />
          {!sidebarCollapsed && <span>{uiText("退出登录")}</span>}
        </Button>
        {!isMobile && !customLayout && (
          <>
            <Separator className="my-2" />
            <Button
              type="button"
              variant="ghost"
              size={sidebarCollapsed ? "icon" : "sm"}
              className={cn(!sidebarCollapsed && "w-full justify-start")}
              onClick={toggleSidebar}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
              {!sidebarCollapsed && <span>{uiText("收起侧栏")}</span>}
            </Button>
          </>
        )}
      </div>
    </Sidebar>
  )

  const desktopSlots: FrontDesktopSlots = {
    sidebar: sidebarContent,
    userMenu: profileIdentity,
    onToggleTheme: () => setDarkMode((value) => !value),
    navigation: (
      <>
        {profileNavigation}
        <div className="border-t p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full justify-start text-muted-foreground"
            onClick={logout}
          >
            <LogOut className="h-4 w-4" />
            {uiText("退出登录")}
          </Button>
        </div>
      </>
    ),
    identity: <div className="w-48 min-w-0">{profileIdentity}</div>,
    toolbar: <div className="text-sm font-semibold">{uiText(tabs[tab].label)}</div>,
    content: (
      <ScrollArea className="min-h-0 flex-1">
        <main className="mx-auto w-full max-w-6xl p-6">{!isMobile && renderTab()}</main>
      </ScrollArea>
    ),
    sidebarPanelRef,
    onSidebarToggle: setSidebarCollapsed,
  }

  return (
    <div className="h-svh overflow-hidden bg-background">
      <SidebarProvider className="h-full min-h-0 w-full">
        {isMobile ? (
          <div className="flex h-full w-full min-w-0 max-w-full flex-col">
            <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
              <Sheet open={mobileSidebarOpen} onOpenChange={setMobileSidebarOpen}>
                <SheetTrigger asChild>
                  <Button size="icon" variant="ghost" aria-label={uiText("打开导航")}>
                    <PanelLeftOpen className="h-4 w-4" />
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="left"
                  className="w-[86vw] max-w-80 p-0 [&>button]:hidden"
                  aria-describedby={undefined}
                >
                  <SheetTitle className="sr-only">{uiText("个人中心导航")}</SheetTitle>
                  <div className="h-svh">{sidebarContent}</div>
                </SheetContent>
              </Sheet>
              <div className="min-w-0 flex-1 text-sm font-semibold">{uiText(tabs[tab].label)}</div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => navigate(mailboxPath)}
                aria-label={uiText("返回邮箱")}
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </header>
            <ScrollArea className="min-h-0 min-w-0 flex-1 [&>[data-radix-scroll-area-viewport]>div]:!block">
              <main className="w-full min-w-0 max-w-full overflow-x-hidden p-4">{renderTab()}</main>
            </ScrollArea>
          </div>
        ) : customLayout ? (
          <LayoutBoundary
            layoutId={template.desktopId}
            fallback={<ClassicDesktop {...desktopSlots} />}
          >
            <DesktopLayout {...desktopSlots} />
          </LayoutBoundary>
        ) : (
          <ClassicDesktop {...desktopSlots} />
        )}
      </SidebarProvider>
    </div>
  )
  function renderTab() {
    if (tab === "mailboxes")
      return (
        <MailboxManagement
          mailboxes={canAccessMail ? mailboxes.data?.items || [] : []}
          applyOptions={mailboxApplyOptions.data}
          applyPending={applyMailbox.isPending}
          mailboxQuota={
            user
              ? {
                  used: user.mailboxCount,
                  limit:
                    user.limits.maxMailboxes > 0
                      ? user.limits.maxMailboxes + user.mailboxQuotaBonus
                      : 0,
                }
              : undefined
          }
          selectedMailboxId={mailboxId}
          externalImapEnabled={externalImapEnabled}
          externalAccounts={externalImapAccounts.data?.items || []}
          externalPending={
            createExternalImap.isPending ||
            updateExternalImap.isPending ||
            deleteExternalImap.isPending ||
            testExternalImap.isPending ||
            syncExternalImap.isPending ||
            syncExternalImapFolder.isPending ||
            startExternalOAuth.isPending
          }
          externalSyncingId={syncExternalImap.isPending ? syncExternalImap.variables || "" : ""}
          externalFolderSyncingId={
            syncExternalImapFolder.isPending ? syncExternalImapFolder.variables?.id || "" : ""
          }
          selectedExternalRunAccountId={externalRunAccountId}
          externalRunFolders={externalRunFolders.data?.items || []}
          externalSyncRuns={externalSyncRuns.data?.items || []}
          onSelectExternalRunAccount={setExternalRunAccountId}
          onSelect={setMailboxId}
          onCopy={copy}
          onOpen={(id) => {
            if (!canAccessMail) return
            setMailboxId(id)
            navigate(mailboxPath)
          }}
          onApply={(payload) => applyMailbox.mutateAsync(payload).then(() => undefined)}
          onCreateExternal={(payload) => createExternalImap.mutate(payload)}
          onStartExternalOAuth={(provider, payload) =>
            startExternalOAuth.mutate({ provider, ...payload })
          }
          onUpdateExternal={(id, payload) => updateExternalImap.mutate({ id, payload })}
          onDeleteExternal={(id) => deleteExternalImap.mutate(id)}
          onTestExternal={(id) => testExternalImap.mutate(id)}
          onSyncExternal={(id) => syncExternalImap.mutate(id)}
          onSyncExternalFolder={(id, folder) => syncExternalImapFolder.mutate({ id, folder })}
        />
      )
    if (tab === "sharing") return <MailboxSharingSection mailboxes={mailboxes.data?.items || []} />
    if (tab === "apiTokens")
      return (
        <ApiTokensSection
          items={apiTokens.data?.items || []}
          loading={apiTokens.isLoading}
          pending={createApiToken.isPending || updateApiToken.isPending || deleteApiToken.isPending}
          onCreate={(payload) => createApiToken.mutateAsync(payload)}
          onUpdate={(id, payload) => updateApiToken.mutate({ id, payload })}
          onDelete={(id) => deleteApiToken.mutate(id)}
          onCopy={copy}
        />
      )
    if (tab === "clients")
      return (
        <ClientSettingsSection
          mailboxes={mailboxes.data?.items || []}
          selectedMailboxId={mailboxId}
          hostname={publicSettings.data?.publicHostname}
          onSelectMailbox={setMailboxId}
          onCopy={copy}
        />
      )
    if (tab === "signatures")
      return (
        <SignaturesSection
          items={signatures.data?.items || []}
          mailboxes={mailboxes.data?.items || []}
          loading={signatures.isLoading}
          pending={
            createSignature.isPending ||
            updateSignature.isPending ||
            setDefaultSignature.isPending ||
            deleteSignature.isPending
          }
          onCreate={(form) => createSignature.mutate(form)}
          onUpdate={(id, form) => updateSignature.mutate({ id, form })}
          onSetDefault={(id) => setDefaultSignature.mutate(id)}
          onDelete={(id) => deleteSignature.mutate(id)}
        />
      )
    if (tab === "contacts")
      return (
        <ContactsSection
          items={contacts.data?.items || []}
          loading={contacts.isLoading}
          pending={createContact.isPending}
          onCreate={(form) => createContact.mutate(form)}
          onDelete={(id) => deleteContact.mutate(id)}
          onCopy={copy}
        />
      )
    if (tab === "cleanup")
      return (
        <CleanupSection
          mailbox={selectedMailbox}
          stats={canViewStats ? stats.data : undefined}
          showStats={canViewStats}
          pending={cleanup.isPending}
          onCleanup={(target) => cleanup.mutate(target)}
        />
      )
    if (tab === "rules")
      return (
        <RulesSection
          items={rules.data?.items || []}
          mailboxes={mailboxes.data?.items || []}
          labels={ruleLabels.data?.items || []}
          forwardAddresses={forwardAddresses.data?.items || []}
          telegram={telegramSettings.data}
          open={ruleDialogOpen}
          onOpenChange={setRuleDialogOpen}
          onCreate={(payload) => createRule.mutate(payload)}
          onDelete={(id) => deleteRule.mutate(id)}
          onRequestForwardAddress={(email) => requestForwardAddress.mutateAsync(email)}
          onVerifyForwardAddress={(id, code) => verifyForwardAddress.mutateAsync({ id, code })}
          onDeleteForwardAddress={(id) => deleteForwardAddress.mutate(id)}
          onSaveTelegram={(payload) => saveTelegramSettings.mutateAsync(payload)}
          onTestTelegram={() => testTelegramSettings.mutateAsync().then(() => undefined)}
          onDeleteTelegram={() => deleteTelegramSettings.mutateAsync().then(() => undefined)}
          pending={
            createRule.isPending ||
            requestForwardAddress.isPending ||
            verifyForwardAddress.isPending ||
            deleteForwardAddress.isPending ||
            saveTelegramSettings.isPending ||
            testTelegramSettings.isPending ||
            deleteTelegramSettings.isPending
          }
        />
      )
    if (tab === "blocked")
      return (
        <BlockedSection
          items={blocked.data?.items || []}
          mailboxes={mailboxes.data?.items || []}
          mailboxId={blockedMailboxId}
          onMailboxChange={setBlockedMailboxId}
          onCreate={(form) => createBlocked.mutate(form)}
          onDelete={(id) => deleteBlocked.mutate(id)}
          pending={createBlocked.isPending}
        />
      )
    if (tab === "stats")
      return (
        <StatsSection
          stats={stats.data}
          loading={stats.isPending}
          failed={stats.isError}
          mailboxes={mailboxes.data?.items || []}
          onMailboxChange={setMailboxId}
          mailbox={selectedMailbox}
          onRefresh={() => stats.refetch()}
        />
      )
    return (
      <ProfileOverview
        user={user!}
        profile={profile}
        password={password}
        passwordFormRef={passwordFormRef}
        stats={canViewStats ? stats.data : undefined}
        showStats={canViewStats}
        displayMode={displayMode}
        onDisplayModeChange={setDisplayMode}
        twoFactorFormRef={twoFactorFormRef}
        setupTwoFactor={setupTwoFactor}
        enableTwoFactor={enableTwoFactor}
        disableTwoFactor={disableTwoFactor}
        onCopy={copy}
      />
    )
  }
}

function ProfileOverview({
  user,
  profile,
  password,
  passwordFormRef,
  stats,
  showStats,
  displayMode,
  onDisplayModeChange,
  twoFactorFormRef,
  setupTwoFactor,
  enableTwoFactor,
  disableTwoFactor,
  onCopy,
}: {
  user: {
    id: string
    email: string
    displayName: string
    role: string
    disabled: boolean
    twoFactorEnabled: boolean
    createdAt: string
    limits?: PermissionLimits
  }
  profile: { mutate: (form: FormData) => void; isPending: boolean }
  password: { mutate: (form: FormData) => void; isPending: boolean }
  passwordFormRef: React.RefObject<HTMLFormElement>
  stats?: MailStats
  showStats: boolean
  displayMode: DisplayMode
  onDisplayModeChange: (mode: DisplayMode) => void
  twoFactorFormRef: React.RefObject<HTMLFormElement>
  setupTwoFactor: {
    data?: { secret: string; otpauthUrl: string }
    mutate: () => void
    reset: () => void
    isPending: boolean
  }
  enableTwoFactor: { mutate: (form: FormData) => void; isPending: boolean }
  disableTwoFactor: { mutate: (form: FormData) => void; isPending: boolean }
  onCopy: (text: string) => void
}) {
  useUiLanguage()

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{uiText("账号配额")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <LimitBadge label={uiText("附件上限")} value={user.limits?.maxAttachmentMb} unit="MB" />
            <LimitBadge label={uiText("SMTP 每日")} value={user.limits?.smtpDailyLimit} unit="人" />
            <LimitBadge
              label={uiText("SMTP 每分钟")}
              value={user.limits?.smtpMinuteLimit}
              unit="封"
            />
            <LimitBadge
              label={uiText("IMAP 每分钟")}
              value={user.limits?.imapMinuteLimit}
              unit="次"
            />
            <LimitBadge
              label={uiText("POP3 每分钟")}
              value={user.limits?.pop3MinuteLimit}
              unit="次"
            />
          </div>
        </CardContent>
      </Card>

      {showStats && <StatsSummary stats={stats} />}

      <Card>
        <CardHeader>
          <CardTitle>{uiText("账户信息")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              profile.mutate(new FormData(e.currentTarget))
            }}
          >
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={uiText("用户名")}>
                <Input value={user.email} readOnly />
              </Field>
              <Field label={uiText("显示名称")}>
                <Input name="displayName" defaultValue={user.displayName} required />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button disabled={profile.isPending}>
                {profile.isPending ? uiText("保存中...") : uiText("保存资料")}
              </Button>
            </div>
          </form>

          <Separator />

          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="flex items-center gap-2 text-sm">
                <ShieldCheck className="h-4 w-4" />
                {uiText("角色")}
              </div>
              <Badge>{user.role === "admin" ? uiText("超级管理员") : uiText("普通用户")}</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3 text-sm">
              <span>{uiText("账号状态")}</span>
              <Badge variant={user.disabled ? "secondary" : "default"}>
                {user.disabled ? uiText("已停用") : uiText("正常")}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3 text-sm">
              <span>{uiText("创建时间")}</span>
              <span>{new Date(user.createdAt).toLocaleString(getInitialLanguage())}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <LinuxDoAuthSection twoFactorEnabled={user.twoFactorEnabled} />

      <Card>
        <CardHeader>
          <CardTitle>{uiText("界面设置")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label={uiText("显示模式")}>
            <Select
              value={displayMode}
              onValueChange={(value) => onDisplayModeChange(value as DisplayMode)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="detailed">{uiText("详细")}</SelectItem>
                <SelectItem value="compact">{uiText("简洁")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <PersonalThemeSetting key={user.id} userId={user.id} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{uiText("双因素认证")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div className="flex items-center gap-2 text-sm">
              <KeyRound className="h-4 w-4" />
              {uiText("认证状态")}
            </div>
            <Badge variant={user.twoFactorEnabled ? "default" : "secondary"}>
              {user.twoFactorEnabled ? uiText("已启用") : uiText("未启用")}
            </Badge>
          </div>

          {!user.twoFactorEnabled && !setupTwoFactor.data && (
            <Button onClick={() => setupTwoFactor.mutate()} disabled={setupTwoFactor.isPending}>
              {setupTwoFactor.isPending ? uiText("生成中...") : uiText("启用双因素认证")}
            </Button>
          )}

          {!user.twoFactorEnabled && setupTwoFactor.data && (
            <form
              ref={twoFactorFormRef}
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                enableTwoFactor.mutate(new FormData(e.currentTarget))
              }}
            >
              <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
                <div className="flex justify-center rounded-lg border bg-white p-4">
                  <QRCodeSVG value={setupTwoFactor.data.otpauthUrl} size={184} level="M" />
                </div>
                <div className="space-y-4">
                  <Field label={uiText("密钥")}>
                    <div className="flex gap-2">
                      <Input value={setupTwoFactor.data.secret} readOnly />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => onCopy(setupTwoFactor.data!.secret)}
                      >
                        <Copy className="h-4 w-4" />
                        {uiText("复制")}
                      </Button>
                    </div>
                  </Field>
                  <Field label={uiText("绑定地址")}>
                    <div className="flex gap-2">
                      <Input value={setupTwoFactor.data.otpauthUrl} readOnly />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => onCopy(setupTwoFactor.data!.otpauthUrl)}
                      >
                        <Copy className="h-4 w-4" />
                        {uiText("复制")}
                      </Button>
                    </div>
                  </Field>
                </div>
              </div>
              <Field label={uiText("验证码")}>
                <Input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  minLength={6}
                  maxLength={6}
                  required
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setupTwoFactor.reset()}>
                  {uiText("取消")}
                </Button>
                <Button disabled={enableTwoFactor.isPending}>
                  {enableTwoFactor.isPending ? uiText("启用中...") : uiText("确认启用")}
                </Button>
              </div>
            </form>
          )}

          {user.twoFactorEnabled && (
            <form
              ref={twoFactorFormRef}
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                disableTwoFactor.mutate(new FormData(e.currentTarget))
              }}
            >
              <Field label={uiText("当前验证码")}>
                <Input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  minLength={6}
                  maxLength={6}
                  required
                />
              </Field>
              <Field label={uiText("当前密码")}>
                <PasswordInput name="currentPassword" autoComplete="current-password" required />
              </Field>
              <div className="flex justify-end">
                <Button variant="destructive" disabled={disableTwoFactor.isPending}>
                  {disableTwoFactor.isPending ? uiText("关闭中...") : uiText("关闭双因素认证")}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{uiText("修改密码")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            ref={passwordFormRef}
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              password.mutate(new FormData(e.currentTarget))
            }}
          >
            <Field label={uiText("当前密码")}>
              <PasswordInput name="currentPassword" required />
            </Field>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={uiText("新密码")}>
                <PasswordInput name="newPassword" minLength={8} required />
              </Field>
              <Field label={uiText("确认新密码")}>
                <PasswordInput name="confirmPassword" minLength={8} required />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button disabled={password.isPending}>
                {password.isPending ? uiText("更新中...") : uiText("更新密码")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

function LinuxDoAuthSection({ twoFactorEnabled }: { twoFactorEnabled: boolean }) {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const formRef = React.useRef<HTMLFormElement>(null)
  const identity = useQuery({ queryKey: ["linuxdo-identity"], queryFn: api.linuxDoIdentity })
  const link = useMutation({
    mutationFn: (form: FormData) =>
      api.startLinuxDoLink({
        currentPassword: String(form.get("currentPassword") || ""),
        twoFactorCode: String(form.get("twoFactorCode") || ""),
      }),
    onSuccess: (data) => window.location.assign(data.url),
    onError: (error) => toast({ title: "无法开始绑定", description: errorMessage(error) }),
  })
  const unlink = useMutation({
    mutationFn: (form: FormData) =>
      api.unlinkLinuxDo({
        currentPassword: String(form.get("currentPassword") || ""),
        twoFactorCode: String(form.get("twoFactorCode") || ""),
      }),
    onSuccess: () => {
      formRef.current?.reset()
      qc.invalidateQueries({ queryKey: ["linuxdo-identity"] })
      toast({ title: "Linux.do 账号已解除绑定" })
    },
    onError: (error) => toast({ title: "解除绑定失败", description: errorMessage(error) }),
  })
  const linked = !!identity.data?.linked
  return (
    <Card>
      <CardHeader>
        <CardTitle>Linux.do SSO</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Link2 className="h-4 w-4" />
              {uiText("Linux.do 账号")}
            </div>
            {linked && (
              <div className="mt-1 truncate text-xs text-muted-foreground">
                @{identity.data?.username}
              </div>
            )}
          </div>
          <Badge variant={linked ? "default" : "secondary"}>
            {identity.isLoading ? uiText("加载中") : linked ? uiText("已绑定") : uiText("未绑定")}
          </Badge>
        </div>
        <form
          ref={formRef}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            if (linked) unlink.mutate(form)
            else link.mutate(form)
          }}
        >
          <div className={cn("grid gap-4", twoFactorEnabled && "md:grid-cols-2")}>
            <Field label={uiText("当前密码")}>
              <PasswordInput name="currentPassword" autoComplete="current-password" required />
            </Field>
            {twoFactorEnabled && (
              <Field label={uiText("双因素验证码")}>
                <Input
                  name="twoFactorCode"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  minLength={6}
                  maxLength={6}
                  required
                />
              </Field>
            )}
          </div>
          <div className="flex justify-end">
            <Button
              type="submit"
              variant={linked ? "destructive" : "default"}
              disabled={identity.isLoading || link.isPending || unlink.isPending}
            >
              <Link2 className="h-4 w-4" />
              {link.isPending
                ? uiText("正在跳转...")
                : unlink.isPending
                  ? uiText("解除中...")
                  : linked
                    ? uiText("解除绑定")
                    : uiText("绑定 Linux.do")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

function LimitBadge({ label, value, unit }: { label: string; value?: number; unit: string }) {
  useUiLanguage()

  return (
    <div className="rounded-lg border p-3 text-center">
      <div className="text-xs text-muted-foreground">{uiText(label)}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums tracking-tight">
        {value !== undefined && value > 0 ? value : uiText("不限")}
      </div>
      {value !== undefined && value > 0 && (
        <div className="text-xs text-muted-foreground">{uiText(unit)}</div>
      )}
    </div>
  )
}

function MailboxManagement({
  mailboxes,
  applyOptions,
  applyPending,
  mailboxQuota,
  selectedMailboxId,
  externalImapEnabled,
  externalAccounts,
  externalPending,
  externalSyncingId,
  externalFolderSyncingId,
  selectedExternalRunAccountId,
  externalRunFolders,
  externalSyncRuns,
  onSelectExternalRunAccount,
  onSelect,
  onCopy,
  onOpen,
  onApply,
  onCreateExternal,
  onStartExternalOAuth,
  onUpdateExternal,
  onDeleteExternal,
  onTestExternal,
  onSyncExternal,
  onSyncExternalFolder,
}: {
  mailboxes: Mailbox[]
  applyOptions?: MailboxApplyOptions
  applyPending: boolean
  mailboxQuota?: { used: number; limit: number }
  selectedMailboxId: string
  externalImapEnabled: boolean
  externalAccounts: ExternalImapAccount[]
  externalPending: boolean
  externalSyncingId: string
  externalFolderSyncingId: string
  selectedExternalRunAccountId: string
  externalRunFolders: ExternalImapFolder[]
  externalSyncRuns: ExternalImapSyncRun[]
  onSelectExternalRunAccount: (id: string) => void
  onSelect: (id: string) => void
  onCopy: (text: string) => void
  onOpen: (id: string) => void
  onApply: (payload: { domainId: string; localPart: string; displayName: string }) => Promise<void>
  onCreateExternal: (payload: ExternalImapAccountPayload) => void
  onStartExternalOAuth: (
    provider: ExternalImapOAuthProvider,
    payload: { mailboxId: string; email: string; storageMode: ExternalImapStorageMode }
  ) => void
  onUpdateExternal: (id: string, payload: ExternalImapAccountPayload) => void
  onDeleteExternal: (id: string) => void
  onTestExternal: (id: string) => void
  onSyncExternal: (id: string) => void
  onSyncExternalFolder: (id: string, folder: string) => void
}) {
  useUiLanguage()
  const queryClient = useQueryClient()

  const push = useMutation({
    mutationFn: async (mailbox: Mailbox) => {
      const email = window.prompt(uiText("请输入接收方站内用户邮箱"))?.trim()
      if (!email) return
      const result = await api.shareUsers(email)
      const target = result.items.find((item) => item.email.toLowerCase() === email.toLowerCase())
      if (!target) throw new Error(uiText("未找到可用的站内用户"))
      return api.createMailboxPush(mailbox.id, target.id)
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["mailbox-push-requests"] }),
  })

  const canApply = !!applyOptions?.enabled && (applyOptions.domains || []).length > 0
  const selectedMailbox = mailboxes.find((item) => item.id === selectedMailboxId)
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-3">
        {mailboxQuota && (
          <Badge variant="secondary" className="font-normal">
            {uiText("邮箱额度{0}{1}", [
              " ",
              mailboxQuota.limit > 0
                ? `${mailboxQuota.used} / ${mailboxQuota.limit}`
                : uiText("{0} / 不限", [mailboxQuota.used]),
            ])}
          </Badge>
        )}
        {canApply && (
          <ApplyMailboxDialog options={applyOptions} pending={applyPending} onApply={onApply} />
        )}
      </div>
      <MailboxPushRequests />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {mailboxes.map((m) => (
          <Card key={m.id} className={cn(selectedMailboxId === m.id && "border-primary")}>
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <CardTitle className="truncate text-base">{m.address}</CardTitle>
                </div>
                {selectedMailboxId === m.id && <Badge>{uiText("当前")}</Badge>}
              </div>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => onSelect(m.id)}>
                {uiText("设为当前")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => onCopy(m.address)}>
                <Copy className="h-4 w-4" />
                {uiText("复制")}
              </Button>
              <Button size="sm" onClick={() => onOpen(m.id)}>
                {uiText("进入邮箱")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => push.mutate(m)}
                disabled={push.isPending}
              >
                <UserPlus className="h-4 w-4" />
                {uiText("PUSH")}
              </Button>
            </CardContent>
          </Card>
        ))}
        {mailboxes.length === 0 && (
          <EmptyState text={canApply ? "暂无邮箱账号，点击申请邮箱创建" : "暂无邮箱账号"} />
        )}
      </div>
      {externalImapEnabled && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>{uiText("外部 IMAP 接入")}</CardTitle>
                <div className="mt-1 text-sm text-muted-foreground">
                  {uiText("接入其他邮箱，可选择同步到本地，或每次打开时直接从远端读取。")}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <ExternalImapOAuthDialog
                  provider="gmail"
                  selectedMailbox={selectedMailbox}
                  disabled={!selectedMailbox}
                  pending={externalPending}
                  onStart={onStartExternalOAuth}
                />
                <ExternalImapOAuthDialog
                  provider="outlook"
                  selectedMailbox={selectedMailbox}
                  disabled={!selectedMailbox}
                  pending={externalPending}
                  onStart={onStartExternalOAuth}
                />
                <ExternalImapDialog
                  mailboxId={selectedMailboxId}
                  disabled={!selectedMailbox}
                  pending={externalPending}
                  onSubmit={onCreateExternal}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {!selectedMailbox && <EmptyState text={uiText("请先选择一个本地邮箱")} />}
            {selectedMailbox && externalAccounts.length === 0 && (
              <EmptyState text={uiText("暂无外部 IMAP 账号")} />
            )}
            {selectedMailbox &&
              externalAccounts.map((account) => {
                const selectedForRuns = selectedExternalRunAccountId === account.id
                return (
                  <div key={account.id} className="space-y-3 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="truncate font-medium">{account.name}</div>
                          <Badge variant={account.enabled ? "secondary" : "outline"}>
                            {account.enabled ? uiText("已启用") : uiText("已停用")}
                          </Badge>
                          <Badge variant="outline">
                            {account.storageMode === "local"
                              ? uiText("本地存储")
                              : uiText("远端直连")}
                          </Badge>
                        </div>
                        <div className="mt-1 truncate text-xs text-muted-foreground">
                          {account.username} · {account.host}:{uiText("{0}", [account.port])} ·{" "}
                          {account.tlsMode.toUpperCase()}
                          {account.authMode === "oauth2"
                            ? ` · ${externalOAuthProviderLabel(account.oauthProvider)}`
                            : ""}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {uiText("状态：{0}{1}{2}", [
                            uiText(externalStatusLabel(account.lastStatus)),
                            account.lastSyncAt
                              ? uiText(" · 最近同步 {0}", [formatDateTime(account.lastSyncAt)])
                              : "",
                            account.lastError
                              ? ` · ${uiText(errorMessage(account.lastError))}`
                              : "",
                          ])}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={externalPending}
                          onClick={() => onTestExternal(account.id)}
                        >
                          <Link2 className="h-4 w-4" />
                          {uiText("测试")}
                        </Button>
                        {account.storageMode === "local" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={externalPending}
                            onClick={() => onSyncExternal(account.id)}
                          >
                            <RefreshCcw
                              className={cn(
                                "h-4 w-4",
                                externalSyncingId === account.id && "animate-spin"
                              )}
                            />
                            {externalSyncingId === account.id
                              ? uiText("同步中...")
                              : uiText("同步")}
                          </Button>
                        )}
                        {account.storageMode === "local" && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              onSelectExternalRunAccount(selectedForRuns ? "" : account.id)
                            }
                          >
                            {uiText("历史")}
                          </Button>
                        )}
                        <ExternalImapDialog
                          account={account}
                          mailboxId={selectedMailboxId}
                          pending={externalPending}
                          onSubmit={(payload) => onUpdateExternal(account.id, payload)}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={externalPending}
                          onClick={() =>
                            onUpdateExternal(account.id, {
                              ...externalPayloadFromAccount(account),
                              enabled: !account.enabled,
                            })
                          }
                        >
                          {account.enabled ? uiText("停用") : uiText("启用")}
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={externalPending}
                          onClick={() => onDeleteExternal(account.id)}
                        >
                          {uiText("删除")}
                        </Button>
                      </div>
                    </div>
                    {selectedForRuns && (
                      <ExternalImapSyncPanel
                        account={account}
                        folders={externalRunFolders}
                        runs={externalSyncRuns}
                        pending={externalPending}
                        syncing={externalFolderSyncingId === account.id}
                        onSyncFolder={onSyncExternalFolder}
                      />
                    )}
                  </div>
                )
              })}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function MailboxPushRequests() {
  const qc = useQueryClient()
  const query = useQuery({ queryKey: ["mailbox-push-requests"], queryFn: api.mailboxPushRequests })
  const resolve = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "accept" | "reject" | "cancel" }) =>
      action === "accept"
        ? api.acceptMailboxPush(id)
        : action === "reject"
          ? api.rejectMailboxPush(id)
          : api.cancelMailboxPush(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["mailbox-push-requests"] }),
  })
  const pending = (query.data?.items || []).filter((item) => item.status === "pending")
  if (!pending.length) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>{uiText("邮箱转移请求")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {pending.map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 last:border-0 last:pb-0"
          >
            <div className="text-sm">
              {uiText("{0} · {1} → {2}", [item.mailboxAddress, item.fromEmail, item.toEmail])}
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => resolve.mutate({ id: item.id, action: "accept" })}>
                {uiText("接受")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => resolve.mutate({ id: item.id, action: "reject" })}
              >
                {uiText("拒绝")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => resolve.mutate({ id: item.id, action: "cancel" })}
              >
                {uiText("取消")}
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function ApplyMailboxDialog({
  options,
  pending,
  onApply,
}: {
  options: MailboxApplyOptions
  pending: boolean
  onApply: (payload: { domainId: string; localPart: string; displayName: string }) => Promise<void>
}) {
  useUiLanguage()

  const [open, setOpen] = React.useState(false)
  const [domainId, setDomainId] = React.useState(options.domains[0]?.id || "")
  React.useEffect(() => {
    if (!open) return
    setDomainId((current) =>
      options.domains.some((domain) => domain.id === current)
        ? current
        : options.domains[0]?.id || ""
    )
  }, [open, options.domains])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    try {
      await onApply({
        domainId,
        localPart: String(form.get("localPart") || ""),
        displayName: String(form.get("displayName") || ""),
      })
      event.currentTarget.reset()
      setOpen(false)
    } catch {
      // The mutation reports the failure to the user.
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        {uiText("申请邮箱")}
      </Button>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{uiText("申请邮箱")}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <Field label={uiText("邮箱前缀")}>
            <Input name="localPart" autoFocus required placeholder="your-name" />
          </Field>
          <Field label={uiText("域名后缀")}>
            <Select value={domainId} onValueChange={setDomainId}>
              <SelectTrigger>
                <SelectValue placeholder={uiText("选择域名")} />
              </SelectTrigger>
              <SelectContent>
                {options.domains.map((domain) => (
                  <SelectItem key={domain.id} value={domain.id}>
                    @{domain.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={uiText("显示名称")}>
            <Input name="displayName" placeholder={uiText("可选")} />
          </Field>
          <DialogFooter className="gap-2 [&>button]:w-full sm:[&>button]:w-auto">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {uiText("取消")}
            </Button>
            <Button disabled={pending || !domainId}>
              {pending ? uiText("申请中...") : uiText("申请")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ExternalImapOAuthDialog({
  provider,
  selectedMailbox,
  disabled,
  pending,
  onStart,
}: {
  provider: ExternalImapOAuthProvider
  selectedMailbox?: Mailbox
  disabled?: boolean
  pending: boolean
  onStart: (
    provider: ExternalImapOAuthProvider,
    payload: { mailboxId: string; email: string; storageMode: ExternalImapStorageMode }
  ) => void
}) {
  useUiLanguage()

  const [open, setOpen] = React.useState(false)
  const [storageMode, setStorageMode] = React.useState<ExternalImapStorageMode>("local")
  const label = provider === "gmail" ? "Gmail OAuth" : "Microsoft 365 / Outlook OAuth"

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedMailbox) return
    const form = new FormData(event.currentTarget)
    onStart(provider, {
      mailboxId: selectedMailbox.id,
      email: String(form.get("email") || ""),
      storageMode,
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || pending}
        onClick={() => setOpen(true)}
      >
        {uiText(label)}
      </Button>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{uiText(label)}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
            {uiText(
              "OAuth 只适用于{0}{1}{2}托管邮箱。自建域名邮箱请使用“添加外部邮箱”的普通 IMAP 方式。",
              [
                " ",
                provider === "gmail" ? "Google Gmail" : "Microsoft 365 / Outlook / Exchange Online",
                " ",
              ]
            )}
          </div>
          <Field label={uiText("外部邮箱地址（可选）")}>
            <Input
              name="email"
              type="email"
              placeholder={selectedMailbox?.address || "name@example.com"}
            />
          </Field>
          <div className="text-xs text-muted-foreground">
            {uiText(
              "留空时会以 OAuth 服务商返回的真实授权邮箱为准；填写后，回调时会校验它和真实授权邮箱一致。"
            )}
          </div>
          <Field label={uiText("存储模式")}>
            <Select
              value={storageMode}
              onValueChange={(value) => setStorageMode(value as ExternalImapStorageMode)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="local">{uiText("同步到本地")}</SelectItem>
                <SelectItem value="remote">{uiText("远端直连")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <DialogFooter className="gap-2 [&>button]:w-full sm:[&>button]:w-auto">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {uiText("取消")}
            </Button>
            <Button disabled={pending || !selectedMailbox}>
              {pending ? uiText("跳转中...") : uiText("前往授权")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ExternalImapDialog({
  account,
  mailboxId,
  disabled,
  pending,
  onSubmit,
}: {
  account?: ExternalImapAccount
  mailboxId: string
  disabled?: boolean
  pending: boolean
  onSubmit: (payload: ExternalImapAccountPayload) => void
}) {
  useUiLanguage()

  const [open, setOpen] = React.useState(false)
  const [tlsMode, setTlsMode] = React.useState<ExternalImapTlsMode>(account?.tlsMode || "tls")
  const [storageMode, setStorageMode] = React.useState<ExternalImapStorageMode>(
    account?.storageMode || "local"
  )
  const [syncReadState, setSyncReadState] = React.useState(account?.syncReadState ?? true)
  const [enabled, setEnabled] = React.useState(account?.enabled ?? true)
  React.useEffect(() => {
    if (!open) return
    setTlsMode(account?.tlsMode || "tls")
    setStorageMode(account?.storageMode || "local")
    setSyncReadState(account?.syncReadState ?? true)
    setEnabled(account?.enabled ?? true)
  }, [account, open])

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const payload: ExternalImapAccountPayload = {
      mailboxId,
      name: String(form.get("name") || ""),
      host: String(form.get("host") || ""),
      port: Number(form.get("port") || (tlsMode === "tls" ? 993 : 143)),
      tlsMode,
      username: String(form.get("username") || ""),
      password: String(form.get("password") || ""),
      storageMode,
      syncReadState,
      enabled,
    }
    onSubmit(payload)
    if (!pending) setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant={account ? "outline" : "default"}
        size={account ? "sm" : "default"}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {account ? (
          uiText("编辑")
        ) : (
          <>
            <Plus className="h-4 w-4" />
            {uiText("添加外部邮箱")}
          </>
        )}
      </Button>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{account ? uiText("编辑外部 IMAP") : uiText("添加外部 IMAP")}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={uiText("显示名称")}>
              <Input
                name="name"
                defaultValue={account?.name || ""}
                placeholder={uiText("Gmail / 工作邮箱")}
              />
            </Field>
            <Field label={uiText("用户名")}>
              <Input
                name="username"
                defaultValue={account?.username || ""}
                required
                placeholder="name@example.com"
              />
            </Field>
            <Field label={uiText("服务器")}>
              <Input
                name="host"
                defaultValue={account?.host || ""}
                required
                placeholder="imap.example.com"
              />
            </Field>
            <Field label={uiText("端口")}>
              <Input
                name="port"
                type="number"
                min={1}
                max={65535}
                defaultValue={account?.port || (tlsMode === "tls" ? 993 : 143)}
              />
            </Field>
            <Field label={uiText("加密方式")}>
              <Select
                value={tlsMode}
                onValueChange={(value) => setTlsMode(value as ExternalImapTlsMode)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="tls">SSL/TLS</SelectItem>
                  <SelectItem value="starttls">STARTTLS</SelectItem>
                  <SelectItem value="plain">{uiText("不加密")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label={uiText("存储模式")}>
              <Select
                value={storageMode}
                onValueChange={(value) => setStorageMode(value as ExternalImapStorageMode)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="local">{uiText("同步到本地")}</SelectItem>
                  <SelectItem value="remote">{uiText("远端直连")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field label={account ? uiText("密码（留空则不修改）") : uiText("密码")}>
            <PasswordInput
              name="password"
              required={!account}
              placeholder={account ? uiText("不修改请留空") : uiText("外部邮箱密码或授权码")}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-2 rounded-lg border p-3 text-sm">
              <Checkbox
                checked={syncReadState}
                onCheckedChange={(checked) => setSyncReadState(checked === true)}
              />
              {uiText("同步已读状态")}
            </label>
            <label className="flex items-center gap-2 rounded-lg border p-3 text-sm">
              <Checkbox
                checked={enabled}
                onCheckedChange={(checked) => setEnabled(checked === true)}
              />
              {uiText("启用此账号")}
            </label>
          </div>
          <DialogFooter className="gap-2 [&>button]:w-full sm:[&>button]:w-auto">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {uiText("取消")}
            </Button>
            <Button disabled={pending || !mailboxId}>
              {pending ? uiText("保存中...") : uiText("保存")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function externalPayloadFromAccount(account: ExternalImapAccount): ExternalImapAccountPayload {
  return {
    mailboxId: account.mailboxId,
    name: account.name,
    host: account.host,
    port: account.port,
    tlsMode: account.tlsMode,
    username: account.username,
    password: "",
    storageMode: account.storageMode,
    syncReadState: account.syncReadState,
    enabled: account.enabled,
  }
}

function externalStatusLabel(status: string) {
  return (
    (
      {
        idle: "未同步",
        ok: "正常",
        partial: "部分成功",
        error: "错误",
        running: "同步中",
      } as Record<string, string>
    )[status] ||
    status ||
    "未知"
  )
}

function externalOAuthProviderLabel(provider?: ExternalImapOAuthProvider) {
  return provider === "gmail"
    ? "Gmail OAuth"
    : provider === "outlook"
      ? "Microsoft 365 / Outlook OAuth"
      : "OAuth"
}

function ExternalImapSyncPanel({
  account,
  folders,
  runs,
  pending,
  syncing,
  onSyncFolder,
}: {
  account: ExternalImapAccount
  folders: ExternalImapFolder[]
  runs: ExternalImapSyncRun[]
  pending: boolean
  syncing: boolean
  onSyncFolder: (id: string, folder: string) => void
}) {
  useUiLanguage()

  const [folder, setFolder] = React.useState("")
  React.useEffect(() => {
    if (folder && folders.some((item) => item.name === folder)) return
    setFolder(folders[0]?.name || "INBOX")
  }, [folder, folders])
  return (
    <div className="rounded-lg bg-muted/40 p-3">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <Field label={uiText("单文件夹同步")}>
          <Select value={folder} onValueChange={setFolder}>
            <SelectTrigger>
              <SelectValue placeholder={uiText("选择远端文件夹")} />
            </SelectTrigger>
            <SelectContent>
              {folders.map((item) => (
                <SelectItem key={item.name} value={item.name}>
                  {folderLabel(item.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Button
          type="button"
          variant="outline"
          disabled={pending || !folder}
          onClick={() => onSyncFolder(account.id, folder)}
        >
          <RefreshCcw className={cn("h-4 w-4", syncing && "animate-spin")} />
          {syncing ? uiText("同步中...") : uiText("同步文件夹")}
        </Button>
      </div>
      <div className="mt-3 space-y-2">
        <div className="text-xs font-medium text-muted-foreground">{uiText("最近同步记录")}</div>
        {runs.length === 0 && (
          <div className="rounded-md border bg-background p-3 text-sm text-muted-foreground">
            {uiText("暂无同步记录")}
          </div>
        )}
        {runs.slice(0, 6).map((run) => (
          <div
            key={run.id}
            className="grid gap-2 rounded-md border bg-background p-3 text-sm md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={
                    run.status === "ok"
                      ? "secondary"
                      : run.status === "failed"
                        ? "destructive"
                        : "outline"
                  }
                >
                  {uiText(externalStatusLabel(run.status))}
                </Badge>
                <span className="truncate">
                  {run.folder ? folderLabel(run.folder) : uiText("全部文件夹")}
                </span>
              </div>
              {run.error && (
                <div className="mt-1 truncate text-xs text-destructive">
                  {uiText(errorMessage(run.error))}
                </div>
              )}
            </div>
            <div className="text-xs text-muted-foreground md:text-right">
              <div>
                {uiText("导入 {0} · 跳过 {1} · 失败 {2}", [run.imported, run.skipped, run.failed])}
              </div>
              <div>{formatDateTime(run.startedAt)}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function formatDateTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(getInitialLanguage())
}

function dateInputValue(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function dateInputToISOString(value: string) {
  if (!value) return undefined
  const [year, month, day] = value.split("-").map(Number)
  return new Date(year, month - 1, day, 23, 59, 59, 999).toISOString()
}

function ClientSettingsSection({
  mailboxes,
  selectedMailboxId,
  hostname,
  onSelectMailbox,
  onCopy,
}: {
  mailboxes: Mailbox[]
  selectedMailboxId: string
  hostname?: string
  onSelectMailbox: (id: string) => void
  onCopy: (text: string) => void
}) {
  useUiLanguage()

  const selected = mailboxes.find((item) => item.id === selectedMailboxId) || mailboxes[0]
  const server = clientServerHost(hostname, selected?.address)
  const rows = [
    { label: "IMAP 服务器", value: `${server}:993`, security: "SSL" },
    { label: "POP3 服务器", value: `${server}:995`, security: "SSL" },
    { label: "SMTP 服务器", value: `${server}:465`, security: "SSL" },
  ]
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <div>
              <CardTitle>{uiText("第三方客户端")}</CardTitle>
              <div className="mt-1 text-sm text-muted-foreground">
                {uiText("IMAP / POP3 / SMTP 配置用于 Thunderbird、Apple Mail、手机邮件客户端等。")}
              </div>
            </div>
            {!!selected && <Badge variant="secondary">{selected.address}</Badge>}
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <Field label={uiText("选择邮箱")}>
            <Select value={selected?.id || ""} onValueChange={onSelectMailbox}>
              <SelectTrigger>
                <SelectValue placeholder={uiText("选择邮箱")} />
              </SelectTrigger>
              <SelectContent>
                {mailboxes.map((mailbox) => (
                  <SelectItem key={mailbox.id} value={mailbox.id}>
                    {mailbox.address}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          {selected ? (
            <>
              <div className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{selected.address}</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Badge variant="secondary" className="bg-emerald-100 text-emerald-700">
                        ● IMAP
                      </Badge>
                      <Badge variant="secondary" className="bg-emerald-100 text-emerald-700">
                        ● POP3
                      </Badge>
                      <Badge variant="secondary" className="bg-emerald-100 text-emerald-700">
                        ● SMTP
                      </Badge>
                    </div>
                  </div>
                  <Badge variant="outline">{uiText("已启用")}</Badge>
                </div>
              </div>

              <div className="rounded-lg bg-muted p-5">
                <div className="mb-4 font-medium">{uiText("客户端配置")}</div>
                <div className="space-y-3">
                  {rows.map((row) => (
                    <ClientConfigRow
                      key={row.label}
                      label={row.label}
                      value={row.value}
                      security={row.security}
                      onCopy={onCopy}
                    />
                  ))}
                </div>
                <Separator className="my-4" />
                <div className="grid gap-3 text-sm sm:grid-cols-[120px_minmax(0,1fr)]">
                  <div className="text-muted-foreground">{uiText("用户名")}</div>
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <span className="truncate text-right sm:text-left">{selected.address}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      onClick={() => onCopy(selected.address)}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="text-muted-foreground">{uiText("密码")}</div>
                  <div>{uiText("邮箱登录密码")}</div>
                </div>
              </div>
            </>
          ) : (
            <EmptyState text={uiText("暂无邮箱账号，创建邮箱后可查看客户端配置")} />
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function ClientConfigRow({
  label,
  value,
  security,
  onCopy,
}: {
  label: string
  value: string
  security: string
  onCopy: (text: string) => void
}) {
  useUiLanguage()

  return (
    <div className="grid items-center gap-2 text-sm sm:grid-cols-[120px_minmax(0,1fr)]">
      <div className="text-muted-foreground">{uiText(label)}</div>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <code className="truncate rounded border bg-background px-2 py-1 text-xs">{value}</code>
        <div className="flex shrink-0 items-center gap-1">
          <span className="text-xs font-medium text-emerald-600">{security}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => onCopy(value)}
          >
            <Copy className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  )
}

const apiTokenScopeOptions = [
  ["messages:send", "发送邮件"],
  ["messages:read", "读取邮件与投递状态"],
  ["messages:manage", "重试或取消发送"],
  ["domains:read", "查看域名"],
  ["domains:write", "管理域名"],
  ["mailboxes:read", "查看邮箱"],
  ["mailboxes:write", "管理邮箱"],
  ["dns:read", "查看 DNS"],
  ["dns:check", "执行 DNS 检测"],
  ["aliases:read", "查看别名"],
  ["aliases:write", "管理别名"],
] as const

function ApiTokensSection({
  items,
  loading,
  pending,
  onCreate,
  onUpdate,
  onDelete,
  onCopy,
}: {
  items: APIToken[]
  loading: boolean
  pending: boolean
  onCreate: (payload: {
    name: string
    expiresAt?: string
    scopes: string[]
  }) => Promise<{ token: string; item: APIToken }>
  onUpdate: (
    id: string,
    payload: { name?: string; expiresAt?: string; disabled?: boolean; scopes?: string[] }
  ) => void
  onDelete: (id: string) => void
  onCopy: (text: string) => void
}) {
  useUiLanguage()

  const [createdToken, setCreatedToken] = React.useState("")
  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null)
  const [scopes, setScopes] = React.useState<string[]>(["messages:send", "messages:read"])
  const [editingToken, setEditingToken] = React.useState<APIToken | null>(null)
  const [editingScopes, setEditingScopes] = React.useState<string[]>([])
  const defaultExpiresAt = React.useMemo(
    () => dateInputValue(new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)),
    []
  )

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const target = event.currentTarget
    const form = new FormData(target)
    const expiresAt = dateInputToISOString(String(form.get("expiresAt") || ""))
    try {
      const res = await onCreate({ name: String(form.get("name") || ""), expiresAt, scopes })
      setCreatedToken(res.token)
      target.reset()
      setScopes(["messages:send", "messages:read"])
    } catch {
      // Mutation-level error handling already shows the toast.
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>API Token</CardTitle>
              <div className="mt-1 text-sm text-muted-foreground">
                {uiText("用于服务端集成调用 `/api/open`，创建后请立即保存。")}
              </div>
            </div>
            <Badge variant="secondary">{uiText("{0} 个", [items.length])}</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {createdToken && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">
              <div className="text-sm font-medium">{uiText("只显示一次")}</div>
              <div className="mt-2 flex min-w-0 flex-col gap-2 sm:flex-row">
                <code className="min-w-0 flex-1 overflow-x-auto rounded border bg-background px-3 py-2 text-xs">
                  {createdToken}
                </code>
                <Button type="button" variant="outline" onClick={() => onCopy(createdToken)}>
                  <Copy className="h-4 w-4" />
                  {uiText("复制")}
                </Button>
              </div>
            </div>
          )}

          <form className="space-y-4" onSubmit={submit}>
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px_auto] md:items-end">
              <Field label={uiText("名称")}>
                <Input name="name" required maxLength={80} placeholder="billing-system" />
              </Field>
              <Field label={uiText("到期日期")}>
                <Input
                  name="expiresAt"
                  type="date"
                  defaultValue={defaultExpiresAt}
                  min={dateInputValue(new Date())}
                  required
                />
              </Field>
              <Button disabled={pending || scopes.length === 0}>
                {pending ? uiText("创建中...") : uiText("创建 Token")}
              </Button>
            </div>
            <Field label={uiText("授权范围")}>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {apiTokenScopeOptions.map(([value, label]) => (
                  <label
                    key={value}
                    className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
                  >
                    <Checkbox
                      checked={scopes.includes(value)}
                      onCheckedChange={(checked) =>
                        setScopes((current) =>
                          checked === true
                            ? [...current, value]
                            : current.filter((scope) => scope !== value)
                        )
                      }
                    />
                    <span>{uiText(label)}</span>
                  </label>
                ))}
              </div>
            </Field>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{uiText("已创建的 Token")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {items.map((item) => {
            const expired = item.expiresAt
              ? new Date(item.expiresAt).getTime() <= Date.now()
              : false
            return (
              <div
                key={item.id}
                className="grid gap-3 rounded-lg border p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="truncate font-medium">{item.name}</div>
                    <Badge variant={item.disabled || expired ? "secondary" : "default"}>
                      {item.disabled
                        ? uiText("已禁用")
                        : expired
                          ? uiText("已过期")
                          : uiText("可用")}
                    </Badge>
                  </div>
                  <div className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-3">
                    <span>{uiText("创建：{0}", [formatDateTime(item.createdAt)])}</span>
                    <span>
                      {uiText("过期：{0}", [
                        item.expiresAt ? formatDateTime(item.expiresAt) : uiText("未设置"),
                      ])}
                    </span>
                    <span>
                      {uiText("最后使用：{0}", [
                        item.lastUsedAt ? formatDateTime(item.lastUsedAt) : uiText("从未使用"),
                      ])}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(item.scopes || ["*"]).map((scope) => (
                      <Badge key={scope} variant="outline">
                        {scope}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() => {
                      setEditingToken(item)
                      setEditingScopes(
                        item.scopes?.includes("*")
                          ? ["messages:send", "messages:read"]
                          : item.scopes || []
                      )
                    }}
                  >
                    {uiText("编辑权限")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pending || expired}
                    onClick={() => onUpdate(item.id, { disabled: !item.disabled })}
                  >
                    {item.disabled ? uiText("启用") : uiText("禁用")}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      setPendingConfirm({
                        title: "撤销 API Token？",
                        description: uiMessage(
                          "Token “{0}” 撤销后无法恢复，正在使用它的集成会立即失效。",
                          [item.name]
                        ),
                        confirmText: "撤销 Token",
                        destructive: true,
                        onConfirm: () => {
                          onDelete(item.id)
                          setPendingConfirm(null)
                        },
                      })
                    }
                  >
                    {uiText("撤销")}
                  </Button>
                </div>
              </div>
            )
          })}
          {!loading && items.length === 0 && <EmptyState text={uiText("暂无 API Token")} />}
        </CardContent>
      </Card>

      <Dialog
        open={!!editingToken}
        onOpenChange={(open) => {
          if (!open) setEditingToken(null)
        }}
      >
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{uiText("编辑 Token 权限")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-2 sm:grid-cols-2">
            {apiTokenScopeOptions.map(([value, label]) => (
              <label
                key={value}
                className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <Checkbox
                  checked={editingScopes.includes(value)}
                  onCheckedChange={(checked) =>
                    setEditingScopes((current) =>
                      checked === true
                        ? [...current, value]
                        : current.filter((scope) => scope !== value)
                    )
                  }
                />
                <span>{uiText(label)}</span>
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditingToken(null)}>
              {uiText("取消")}
            </Button>
            <Button
              type="button"
              disabled={pending || editingScopes.length === 0}
              onClick={() => {
                if (editingToken) onUpdate(editingToken.id, { scopes: editingScopes })
                setEditingToken(null)
              }}
            >
              {uiText("保存权限")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!pendingConfirm}
        title={pendingConfirm?.title || ""}
        description={pendingConfirm?.description}
        confirmText={pendingConfirm?.confirmText || uiText("撤销")}
        destructive={!!pendingConfirm?.destructive}
        pending={pending}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </div>
  )
}

function SignaturesSection({
  items,
  mailboxes,
  loading,
  pending,
  onCreate,
  onUpdate,
  onSetDefault,
  onDelete,
}: {
  items: MailSignature[]
  mailboxes: Mailbox[]
  loading: boolean
  pending: boolean
  onCreate: (form: FormData) => void
  onUpdate: (id: string, form: FormData) => void
  onSetDefault: (id: string) => void
  onDelete: (id: string) => void
}) {
  useUiLanguage()

  const [mailboxId, setMailboxId] = React.useState("all")
  const [isDefault, setIsDefault] = React.useState(false)
  const [editing, setEditing] = React.useState<MailSignature | null>(null)
  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null)
  const editingMailboxId = editing?.mailboxId || "all"
  const editingIsDefault = editing?.isDefault || false
  function resetCreateForm(form: HTMLFormElement) {
    form.reset()
    setMailboxId("all")
    setIsDefault(false)
  }
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <div>
              <CardTitle>{uiText("签名管理")}</CardTitle>
              <div className="mt-1 text-sm text-muted-foreground">
                {uiText("支持全局签名和按发件邮箱绑定的默认签名。")}
              </div>
            </div>
            <div className="text-sm text-muted-foreground">
              {uiText("共 {0} 个签名", [items.length])}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4 rounded-lg border p-4"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              form.set("mailboxId", mailboxId === "all" ? "" : mailboxId)
              form.set("isDefault", isDefault ? "on" : "")
              onCreate(form)
              resetCreateForm(e.currentTarget)
            }}
          >
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={uiText("签名名称")}>
                <Input name="name" required placeholder={uiText("例如：默认签名")} />
              </Field>
              <Field label={uiText("绑定邮箱")}>
                <MailboxSelect value={mailboxId} mailboxes={mailboxes} onChange={setMailboxId} />
              </Field>
            </div>
            <Field label={uiText("签名内容")}>
              <Textarea
                name="content"
                required
                className="min-h-40"
                placeholder={uiText("支持多行文本，写信时会自动转为 HTML")}
              />
            </Field>
            <label className="flex items-center gap-3 text-sm font-medium">
              <Checkbox
                checked={isDefault}
                onCheckedChange={(value) => setIsDefault(value === true)}
              />
              <span>{uiText("设为当前范围默认签名")}</span>
            </label>
            <Button disabled={pending}>{pending ? uiText("保存中...") : uiText("创建签名")}</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{uiText("签名列表")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {items.map((item) => {
            const mailbox = item.mailboxId
              ? mailboxes.find((m) => m.id === item.mailboxId)?.address || uiText("未知邮箱")
              : uiText("全局签名")
            return (
              <div key={item.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="font-medium">{item.name}</div>
                      {item.isDefault && <Badge>{uiText("默认")}</Badge>}
                      <Badge variant="outline">{mailbox}</Badge>
                    </div>
                    <div className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                      {item.content}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {!item.isDefault && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        onClick={() => onSetDefault(item.id)}
                      >
                        {uiText("设为默认")}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      disabled={pending}
                      onClick={() => setEditing(item)}
                    >
                      <PencilLine className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8 text-destructive"
                      disabled={pending}
                      onClick={() =>
                        setPendingConfirm({
                          title: "删除签名？",
                          description: uiMessage("签名“{0}”将被删除。", [item.name]),
                          confirmText: "删除签名",
                          onConfirm: () => {
                            onDelete(item.id)
                            setPendingConfirm(null)
                          },
                        })
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
          {!loading && items.length === 0 && <EmptyState text={uiText("暂无签名")} />}
        </CardContent>
      </Card>
      <Dialog
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
      >
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{uiText("编辑签名")}</DialogTitle>
          </DialogHeader>
          {editing && (
            <form
              key={editing.id}
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                const form = new FormData(e.currentTarget)
                form.set("mailboxId", editingMailboxId === "all" ? "" : editingMailboxId)
                form.set("isDefault", editingIsDefault ? "on" : "")
                onUpdate(editing.id, form)
                setEditing(null)
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label={uiText("签名名称")}>
                  <Input name="name" defaultValue={editing.name} required />
                </Field>
                <Field label={uiText("绑定邮箱")}>
                  <MailboxSelect
                    value={editingMailboxId}
                    mailboxes={mailboxes}
                    onChange={(value) =>
                      setEditing((current) =>
                        current ? { ...current, mailboxId: value === "all" ? "" : value } : current
                      )
                    }
                  />
                </Field>
              </div>
              <Field label={uiText("签名内容")}>
                <Textarea
                  name="content"
                  required
                  className="min-h-44"
                  defaultValue={editing.content}
                />
              </Field>
              <label className="flex items-center gap-3 text-sm font-medium">
                <Checkbox
                  checked={editingIsDefault}
                  onCheckedChange={(value) =>
                    setEditing((current) =>
                      current ? { ...current, isDefault: value === true } : current
                    )
                  }
                />
                <span>{uiText("设为当前范围默认签名")}</span>
              </label>
              <DialogFooter className="gap-2 [&>button]:w-full sm:[&>button]:w-auto">
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                  {uiText("取消")}
                </Button>
                <Button disabled={pending}>
                  {pending ? uiText("保存中...") : uiText("保存修改")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!pendingConfirm}
        title={pendingConfirm?.title || ""}
        description={pendingConfirm?.description}
        confirmText={pendingConfirm?.confirmText || uiText("删除")}
        destructive
        pending={pending}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </div>
  )
}

function ContactsSection({
  items,
  loading,
  onCreate,
  onDelete,
  onCopy,
  pending,
}: {
  items: { id: string; name: string; email: string; note: string }[]
  loading: boolean
  onCreate: (form: FormData) => void
  onDelete: (id: string) => void
  onCopy: (text: string) => void
  pending: boolean
}) {
  useUiLanguage()

  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null)
  return (
    <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>{uiText("新增联系人")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              onCreate(new FormData(e.currentTarget))
              e.currentTarget.reset()
            }}
          >
            <Field label={uiText("姓名")}>
              <Input name="name" placeholder={uiText("张三")} />
            </Field>
            <Field label={uiText("邮箱")}>
              <Input name="email" type="email" required />
            </Field>
            <Field label={uiText("备注")}>
              <Input name="note" />
            </Field>
            <Button className="w-full" disabled={pending}>
              {pending ? uiText("保存中...") : uiText("保存联系人")}
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{uiText("联系人列表")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-lg border p-3"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{item.name}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {item.email}
                  {item.note ? ` · ${item.note}` : ""}
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  onClick={() => onCopy(item.email)}
                >
                  <Copy className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 text-destructive"
                  onClick={() =>
                    setPendingConfirm({
                      title: "删除联系人？",
                      description: uiMessage("{0} 将从联系人列表中移除。", [item.email]),
                      confirmText: "删除联系人",
                      onConfirm: () => {
                        onDelete(item.id)
                        setPendingConfirm(null)
                      },
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
          {!loading && items.length === 0 && <EmptyState text={uiText("暂无联系人")} />}
        </CardContent>
      </Card>
      <ConfirmDialog
        open={!!pendingConfirm}
        title={pendingConfirm?.title || ""}
        description={pendingConfirm?.description}
        confirmText={pendingConfirm?.confirmText || uiText("删除")}
        destructive
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </div>
  )
}

function CleanupSection({
  mailbox,
  stats,
  showStats,
  pending,
  onCleanup,
}: {
  mailbox?: Mailbox
  stats?: MailStats
  showStats: boolean
  pending: boolean
  onCleanup: (target: "empty-trash" | "empty-spam" | "archive-read-inbox") => void
}) {
  useUiLanguage()

  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null)
  function confirmCleanup(
    target: "empty-trash" | "empty-spam" | "archive-read-inbox",
    title: string,
    destructive = false
  ) {
    setPendingConfirm({
      title,
      description: mailbox
        ? uiMessage("将对 {0} 执行此清理操作。", [mailbox.address])
        : "请先选择邮箱。",
      confirmText: destructive ? "确认清空" : "确认处理",
      destructive,
      onConfirm: () => {
        onCleanup(target)
        setPendingConfirm(null)
      },
    })
  }
  return (
    <div className="space-y-6">
      {showStats && <StatsSummary stats={stats} />}
      <Card>
        <CardHeader>
          <CardTitle>{uiText("清理当前邮箱")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          <CleanupButton
            icon={<MailCheck className="h-4 w-4" />}
            title={uiText("归档已读收件箱")}
            disabled={!mailbox || pending}
            onClick={() => confirmCleanup("archive-read-inbox", "归档已读收件箱？")}
          />
          <CleanupButton
            icon={<MailX className="h-4 w-4" />}
            title={uiText("清空垃圾邮件")}
            disabled={!mailbox || pending}
            onClick={() => confirmCleanup("empty-spam", "清空垃圾邮件？", true)}
          />
          <CleanupButton
            icon={<Trash2 className="h-4 w-4" />}
            title={uiText("清空回收站")}
            disabled={!mailbox || pending}
            onClick={() => confirmCleanup("empty-trash", "清空回收站？", true)}
          />
        </CardContent>
      </Card>
      <ConfirmDialog
        open={!!pendingConfirm}
        title={pendingConfirm?.title || ""}
        description={pendingConfirm?.description}
        confirmText={pendingConfirm?.confirmText || uiText("确认")}
        destructive={!!pendingConfirm?.destructive}
        pending={pending}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </div>
  )
}

function RulesSection({
  items,
  mailboxes,
  labels,
  forwardAddresses,
  telegram,
  open,
  onOpenChange,
  onCreate,
  onDelete,
  onRequestForwardAddress,
  onVerifyForwardAddress,
  onDeleteForwardAddress,
  onSaveTelegram,
  onTestTelegram,
  onDeleteTelegram,
  pending,
}: {
  items: MailRule[]
  mailboxes: Mailbox[]
  labels: MailLabel[]
  forwardAddresses: ForwardAddress[]
  telegram?: TelegramSettings
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreate: (payload: RuleCreatePayload) => void
  onDelete: (id: string) => void
  onRequestForwardAddress: (email: string) => Promise<ForwardAddress>
  onVerifyForwardAddress: (id: string, code: string) => Promise<ForwardAddress>
  onDeleteForwardAddress: (id: string) => void
  onSaveTelegram: (payload: {
    botToken?: string
    chatId: string
    enabled: boolean
  }) => Promise<TelegramSettings>
  onTestTelegram: () => Promise<void>
  onDeleteTelegram: () => Promise<void>
  pending: boolean
}) {
  useUiLanguage()

  const telegramReady = Boolean(telegram?.available && telegram.configured && telegram.enabled)
  return (
    <div className="space-y-4">
      <TelegramSettingsCard
        item={telegram}
        pending={pending}
        onSave={onSaveTelegram}
        onTest={onTestTelegram}
        onDelete={onDeleteTelegram}
      />
      <ForwardAddressesCard
        items={forwardAddresses}
        pending={pending}
        onRequest={onRequestForwardAddress}
        onVerify={onVerifyForwardAddress}
        onDelete={onDeleteForwardAddress}
      />
      <div className="flex justify-end">
        <Button onClick={() => onOpenChange(true)}>
          <Plus className="h-4 w-4" />
          {uiText("新建规则")}
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{uiText("规则列表")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {items.map((item) => (
            <RuleListItem key={item.id} item={item} mailboxes={mailboxes} onDelete={onDelete} />
          ))}
          {items.length === 0 && <EmptyState text={uiText("暂无收件规则")} />}
        </CardContent>
      </Card>
      <RuleDialog
        open={open}
        onOpenChange={onOpenChange}
        mailboxes={mailboxes}
        labels={labels}
        forwardAddresses={forwardAddresses.filter((item) => item.verified)}
        telegramReady={telegramReady}
        pending={pending}
        onCreate={onCreate}
      />
    </div>
  )
}

function ForwardAddressesCard({
  items,
  pending,
  onRequest,
  onVerify,
  onDelete,
}: {
  items: ForwardAddress[]
  pending: boolean
  onRequest: (email: string) => Promise<ForwardAddress>
  onVerify: (id: string, code: string) => Promise<ForwardAddress>
  onDelete: (id: string) => void
}) {
  useUiLanguage()

  const [email, setEmail] = React.useState("")
  async function requestVerification(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = email.trim()
    if (!value) return
    try {
      await onRequest(value)
      setEmail("")
    } catch {
      // Mutation-level error handling shows the failure and the input remains available for retry.
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{uiText("转发邮箱验证")}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {uiText("自动转发只能使用已通过验证码确认的目标邮箱。")}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={requestVerification}>
          <Input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={uiText("目标邮箱")}
            required
          />
          <Button type="submit" variant="outline" disabled={pending || !isForwardEmail(email)}>
            <ShieldCheck className="h-4 w-4" />
            {uiText("发送验证码")}
          </Button>
        </form>
        {items.map((item) => (
          <ForwardAddressRow
            key={item.id}
            item={item}
            pending={pending}
            onVerify={onVerify}
            onDelete={onDelete}
          />
        ))}
        {items.length === 0 && <EmptyState text={uiText("暂无已验证的转发邮箱")} />}
      </CardContent>
    </Card>
  )
}

function ForwardAddressRow({
  item,
  pending,
  onVerify,
  onDelete,
}: {
  item: ForwardAddress
  pending: boolean
  onVerify: (id: string, code: string) => Promise<ForwardAddress>
  onDelete: (id: string) => void
}) {
  useUiLanguage()

  const [code, setCode] = React.useState("")
  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (code.length !== 6) return
    try {
      await onVerify(item.id, code)
      setCode("")
    } catch {
      // Mutation-level error handling shows the failure and the code remains available for correction.
    }
  }
  return (
    <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{item.email}</div>
        <Badge variant={item.verified ? "default" : "secondary"} className="mt-1">
          {item.verified ? uiText("已验证") : uiText("等待验证")}
        </Badge>
      </div>
      {!item.verified && (
        <form className="flex min-w-0 gap-2" onSubmit={verify}>
          <Input
            className="w-32"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder={uiText("6 位验证码")}
          />
          <Button size="sm" disabled={pending || code.length !== 6}>
            {uiText("验证")}
          </Button>
        </form>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="size-8 shrink-0 text-destructive"
        disabled={pending}
        onClick={() => onDelete(item.id)}
        aria-label={uiText("移除转发邮箱")}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  )
}

function RuleDialog({
  open,
  onOpenChange,
  mailboxes,
  labels,
  forwardAddresses,
  telegramReady,
  pending,
  onCreate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mailboxes: Mailbox[]
  labels: MailLabel[]
  forwardAddresses: ForwardAddress[]
  telegramReady: boolean
  pending: boolean
  onCreate: (payload: RuleCreatePayload) => void
}) {
  useUiLanguage()

  const [name, setName] = React.useState("我的规则")
  const [mailboxId, setMailboxId] = React.useState("all")
  const [matchMode, setMatchMode] = React.useState<"all" | "any">("all")
  const [conditions, setConditions] = React.useState<MailRuleCondition[]>([
    { field: "from", operator: "contains", value: "" },
  ])
  const [actions, setActions] = React.useState<MailRuleAction[]>([
    { type: "label", value: labels[0]?.name || "" },
  ])
  const [enabled, setEnabled] = React.useState(true)
  const [applyToExisting, setApplyToExisting] = React.useState(false)
  const [stopProcessing, setStopProcessing] = React.useState(false)
  const selectedMailboxId = mailboxId === "all" ? "" : mailboxId
  const labelQuery = useQuery({
    queryKey: ["labels", "rule-dialog", selectedMailboxId],
    queryFn: () => api.labels(selectedMailboxId),
    enabled: !!selectedMailboxId,
  })
  const availableLabels = selectedMailboxId ? labelQuery.data?.items || [] : labels

  React.useEffect(() => {
    if (!open) return
    setName("我的规则")
    setMailboxId("all")
    setMatchMode("all")
    setConditions([{ field: "from", operator: "contains", value: "" }])
    setActions([{ type: "label", value: labels[0]?.name || "" }])
    setEnabled(true)
    setApplyToExisting(false)
    setStopProcessing(false)
  }, [open, labels])

  function updateCondition(index: number, patch: Partial<MailRuleCondition>) {
    setConditions((items) =>
      items.map((item, i) => {
        if (i !== index) return item
        const next = { ...item, ...patch }
        if (patch.field === "all") {
          next.operator = "equals"
          next.value = "true"
        }
        if (
          patch.field &&
          !conditionOperatorsForField(patch.field).includes(next.operator || "contains")
        ) {
          next.operator = defaultConditionOperator(patch.field)
        }
        return next
      })
    )
  }
  function updateAction(index: number, patch: Partial<MailRuleAction>) {
    setActions((items) =>
      items.map((item, i) =>
        i === index ? normalizeDraftAction({ ...item, ...patch }, availableLabels) : item
      )
    )
  }
  function addCondition() {
    setConditions((items) => [...items, { field: "subject", operator: "contains", value: "" }])
  }
  function addAction() {
    setActions((items) => [...items, { type: "star" }])
  }
  function removeCondition(index: number) {
    setConditions((items) => (items.length > 1 ? items.filter((_, i) => i !== index) : items))
  }
  function removeAction(index: number) {
    setActions((items) => (items.length > 1 ? items.filter((_, i) => i !== index) : items))
  }

  const validConditions = conditions
    .map((item) =>
      item.field === "all"
        ? { field: "all" as const, operator: "equals" as const, value: "true" }
        : { ...item, value: (item.value || "").trim() }
    )
    .filter((item) => item.field && item.operator && item.value)
  const validActions = actions
    .map((item) => normalizeDraftAction(item, availableLabels))
    .filter((item) => item.type !== "label" || item.value || item.labelId)
    .filter((item) => item.type !== "move" || item.value)
    .filter((item) => item.type !== "forward" || isForwardEmail(item.value))
  const canCreate =
    validConditions.length > 0 &&
    validActions.length > 0 &&
    !pending &&
    (telegramReady || !validActions.some((item) => item.type === "telegram"))

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canCreate) return
    onCreate({
      mailboxId: selectedMailboxId,
      name: name.trim() || "我的规则",
      matchMode,
      conditions: validConditions,
      actions: validActions,
      applyToExisting,
      stopProcessing,
      enabled,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-svh w-screen max-w-none gap-0 overflow-hidden p-0 sm:h-auto sm:max-h-[92vh] sm:w-[min(94vw,84rem)]">
        <DialogHeader className="border-b px-4 py-4 text-left sm:px-8 sm:py-6">
          <DialogTitle className="text-xl sm:text-2xl">{uiText("新建规则")}</DialogTitle>
        </DialogHeader>
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:space-y-7 sm:px-8 sm:py-7">
            <Field label={uiText("名称")}>
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={uiText("我的规则")}
              />
            </Field>
            <Field label={uiText("适用邮箱")}>
              <MailboxSelect value={mailboxId} mailboxes={mailboxes} onChange={setMailboxId} />
            </Field>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span>{uiText("当新邮件到达时，满足以下")}</span>
                <Select
                  value={matchMode}
                  onValueChange={(value) => setMatchMode(value as "all" | "any")}
                >
                  <SelectTrigger className="h-9 w-[132px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{uiText("所有条件")}</SelectItem>
                    <SelectItem value="any">{uiText("任一条件")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-3">
                {conditions.map((condition, index) => (
                  <div
                    key={index}
                    className="grid gap-3 md:grid-cols-[220px_150px_minmax(0,1fr)_auto_auto]"
                  >
                    <Select
                      value={condition.field || "from"}
                      onValueChange={(value) =>
                        updateCondition(index, { field: value as RuleConditionField })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {conditionFields.map((value) => (
                          <SelectItem key={value} value={value}>
                            {uiText(conditionFieldLabels[value])}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {condition.field === "all" ? (
                      <Input className="md:col-span-2" value="全部收到的邮件" readOnly />
                    ) : (
                      <>
                        <Select
                          value={condition.operator || defaultConditionOperator(condition.field)}
                          onValueChange={(value) =>
                            updateCondition(index, { operator: value as RuleConditionOperator })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {conditionOperatorsForField(condition.field).map((value) => (
                              <SelectItem key={value} value={value}>
                                {uiText(conditionOperatorLabels[value])}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          type={condition.field === "date" ? "date" : "text"}
                          value={condition.value || ""}
                          onChange={(event) =>
                            updateCondition(index, { value: event.target.value })
                          }
                          placeholder={uiText(conditionPlaceholder(condition.field))}
                        />
                      </>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground"
                      onClick={() => removeCondition(index)}
                      disabled={conditions.length === 1}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" onClick={addCondition}>
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div className="text-sm">{uiText("执行以下动作")}</div>
              <div className="space-y-3">
                {actions.map((action, index) => (
                  <div
                    key={index}
                    className="grid gap-3 md:grid-cols-[220px_minmax(0,1fr)_auto_auto]"
                  >
                    <Select
                      value={action.type}
                      onValueChange={(value) =>
                        updateAction(index, {
                          type: value as MailRuleAction["type"],
                          value: "",
                          labelId: "",
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(ruleActionLabels) as MailRuleAction["type"][]).map(
                          (value) => (
                            <SelectItem
                              key={value}
                              value={value}
                              disabled={value === "telegram" && !telegramReady}
                            >
                              {uiText(ruleActionLabels[value])}
                            </SelectItem>
                          )
                        )}
                      </SelectContent>
                    </Select>
                    <RuleActionValue
                      action={action}
                      labels={availableLabels}
                      forwardAddresses={forwardAddresses}
                      onChange={(patch) => updateAction(index, patch)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground"
                      onClick={() => removeAction(index)}
                      disabled={actions.length === 1}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" onClick={addAction}>
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <Separator />

            <div className="space-y-4">
              <RuleCheckbox
                checked={enabled}
                onCheckedChange={setEnabled}
                label={uiText("立即启用")}
              />
              <RuleCheckbox
                checked={applyToExisting}
                onCheckedChange={setApplyToExisting}
                label={uiText("应用于现有邮件（不执行自动转发或 Telegram 通知）")}
              />
              <div className="flex items-center gap-2">
                <RuleCheckbox
                  checked={stopProcessing}
                  onCheckedChange={setStopProcessing}
                  label={uiText("终止规则：命中此规则后不再应用其他规则")}
                />
                <Info className="h-4 w-4 text-muted-foreground" />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2 border-t px-4 py-4 sm:px-8 sm:py-5 [&>button]:w-full sm:[&>button]:w-auto">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {uiText("取消")}
            </Button>
            <Button disabled={!canCreate}>{pending ? uiText("创建中...") : uiText("创建")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function RuleActionValue({
  action,
  labels,
  forwardAddresses,
  onChange,
}: {
  action: MailRuleAction
  labels: MailLabel[]
  forwardAddresses: ForwardAddress[]
  onChange: (patch: Partial<MailRuleAction>) => void
}) {
  useUiLanguage()

  if (action.type === "label") {
    if (labels.length > 0) {
      return (
        <Select
          value={action.value || labels[0].name}
          onValueChange={(value) =>
            onChange({ value, labelId: labels.find((item) => item.name === value)?.id || "" })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder={uiText("选择标签")} />
          </SelectTrigger>
          <SelectContent>
            {labels.map((label) => (
              <SelectItem key={label.id} value={label.name}>
                {label.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )
    }
    return (
      <Input
        value={action.value || ""}
        onChange={(event) => onChange({ value: event.target.value, labelId: "" })}
        placeholder={uiText("标签名称")}
      />
    )
  }
  if (action.type === "move") {
    const value = action.value || "Archive"
    return (
      <div className="grid gap-2 md:grid-cols-[180px_minmax(0,1fr)]">
        <Select
          value={commonRuleFolders.includes(value) ? value : "__custom"}
          onValueChange={(next) => onChange({ value: next === "__custom" ? "" : next })}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Inbox">{uiText("收件箱")}</SelectItem>
            <SelectItem value="Archive">{uiText("归档")}</SelectItem>
            <SelectItem value="Spam">{uiText("垃圾邮件")}</SelectItem>
            <SelectItem value="Trash">{uiText("回收站")}</SelectItem>
            <SelectItem value="__custom">{uiText("自定义文件夹")}</SelectItem>
          </SelectContent>
        </Select>
        <Input
          value={value}
          onChange={(event) => onChange({ value: event.target.value })}
          placeholder={uiText("输入或选择文件夹名")}
        />
      </div>
    )
  }
  if (action.type === "forward") {
    return (
      <Select
        value={action.value || ""}
        onValueChange={(value) => onChange({ value })}
        disabled={forwardAddresses.length === 0}
      >
        <SelectTrigger>
          <SelectValue
            placeholder={
              forwardAddresses.length > 0 ? uiText("选择已验证邮箱") : uiText("请先验证转发邮箱")
            }
          />
        </SelectTrigger>
        <SelectContent>
          {forwardAddresses.map((item) => (
            <SelectItem key={item.id} value={item.email}>
              {item.email}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }
  return <Input value="无需填写" readOnly />
}

function RuleCheckbox({
  checked,
  onCheckedChange,
  label,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  label: string
}) {
  useUiLanguage()

  const id = React.useId()
  return (
    <div className="flex items-center gap-3">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <Label htmlFor={id} className="text-base font-medium">
        {uiText(label)}
      </Label>
    </div>
  )
}

function RuleListItem({
  item,
  mailboxes,
  onDelete,
}: {
  item: MailRule
  mailboxes: Mailbox[]
  onDelete: (id: string) => void
}) {
  useUiLanguage()

  const mailbox = item.mailboxId
    ? mailboxes.find((m) => m.id === item.mailboxId)?.address
    : "全部邮箱"
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
      <div className="min-w-0 space-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
          <span className="truncate">{item.name}</span>
          <Badge variant={item.enabled ? "default" : "secondary"}>
            {item.enabled ? uiText("启用") : uiText("停用")}
          </Badge>
          {item.actions.map((action, index) => (
            <Badge key={`${action.type}-${index}`} variant="outline">
              {actionSummary(action)}
            </Badge>
          ))}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {mailbox} · {item.matchMode === "any" ? uiText("任一条件") : uiText("所有条件")} ·{" "}
          {conditionSummary(item.conditions, item.fromContains, item.subjectContains)}
        </div>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="size-8 shrink-0 text-destructive"
        onClick={() => setConfirmOpen(true)}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
      <ConfirmDialog
        open={confirmOpen}
        title={uiText("删除收件规则？")}
        description={uiText("规则“{0}”将不再处理后续邮件。", [item.name])}
        confirmText={uiText("删除规则")}
        destructive
        onOpenChange={setConfirmOpen}
        onConfirm={() => {
          onDelete(item.id)
          setConfirmOpen(false)
        }}
      />
    </div>
  )
}

function BlockedSection({
  items,
  mailboxes,
  mailboxId,
  onMailboxChange,
  onCreate,
  onDelete,
  pending,
}: {
  items: BlockedSender[]
  mailboxes: Mailbox[]
  mailboxId: string
  onMailboxChange: (value: string) => void
  onCreate: (form: FormData) => void
  onDelete: (id: string) => void
  pending: boolean
}) {
  useUiLanguage()

  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null)
  return (
    <div className="grid gap-6 lg:grid-cols-[420px_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>{uiText("新增拦截发件人")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              onCreate(new FormData(e.currentTarget))
              e.currentTarget.reset()
            }}
          >
            <Field label={uiText("适用邮箱")}>
              <MailboxSelect value={mailboxId} mailboxes={mailboxes} onChange={onMailboxChange} />
            </Field>
            <Field label={uiText("发件人邮箱")}>
              <Input name="email" type="email" required />
            </Field>
            <Field label={uiText("原因")}>
              <Input name="reason" />
            </Field>
            <Button className="w-full" disabled={pending}>
              {pending ? uiText("保存中...") : uiText("加入拦截")}
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{uiText("被拦截邮件")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-lg border p-3"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{item.email}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {item.mailboxId
                    ? mailboxes.find((m) => m.id === item.mailboxId)?.address
                    : uiText("全部邮箱")}
                  {item.reason ? ` · ${item.reason}` : ""}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-destructive"
                onClick={() =>
                  setPendingConfirm({
                    title: "移除拦截规则？",
                    description: uiMessage("{0} 之后将不再被此规则拦截。", [item.email]),
                    confirmText: "移除规则",
                    onConfirm: () => {
                      onDelete(item.id)
                      setPendingConfirm(null)
                    },
                  })
                }
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {items.length === 0 && <EmptyState text={uiText("暂无拦截发件人")} />}
        </CardContent>
      </Card>
      <ConfirmDialog
        open={!!pendingConfirm}
        title={pendingConfirm?.title || ""}
        description={pendingConfirm?.description}
        confirmText={pendingConfirm?.confirmText || uiText("移除")}
        destructive
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </div>
  )
}

function MailboxSharingSection({ mailboxes }: { mailboxes: Mailbox[] }) {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const [mailboxId, setMailboxId] = React.useState("")
  const [userQuery, setUserQuery] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  const [selectedUser, setSelectedUser] = React.useState<ShareUser | null>(null)
  const [scope, setScope] = React.useState<"all" | "custom">("all")
  const [folderIds, setFolderIds] = React.useState<string[]>([])
  const [labelIds, setLabelIds] = React.useState<string[]>([])
  const [includeStarred, setIncludeStarred] = React.useState(false)
  const [allowAttachments, setAllowAttachments] = React.useState(true)
  const [expiration, setExpiration] = React.useState<"0" | "7" | "30" | "90" | "custom">("0")
  const [customExpiresAt, setCustomExpiresAt] = React.useState("")
  const [view, setView] = React.useState<"sent" | "received">("sent")
  const [editing, setEditing] = React.useState<MailboxShare | null>(null)
  const [revoking, setRevoking] = React.useState<MailboxShare | null>(null)
  const [leaving, setLeaving] = React.useState<MailboxShare | null>(null)
  const [auditShare, setAuditShare] = React.useState<MailboxShare | null>(null)

  React.useEffect(() => {
    if (!mailboxId || !mailboxes.some((mailbox) => mailbox.id === mailboxId))
      setMailboxId(mailboxes[0]?.id || "")
  }, [mailboxId, mailboxes])
  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(userQuery.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [userQuery])
  React.useEffect(() => {
    setFolderIds([])
    setLabelIds([])
    setIncludeStarred(false)
  }, [mailboxId])

  const shares = useQuery({ queryKey: ["mailbox-shares"], queryFn: () => api.mailboxShares() })
  const receivedShares = useQuery({
    queryKey: ["mailbox-shares", "received"],
    queryFn: api.receivedMailboxShares,
  })
  const notifications = useQuery({ queryKey: ["notifications"], queryFn: api.notifications })
  const folders = useQuery({
    queryKey: ["share-folders", mailboxId],
    queryFn: () => api.folders(mailboxId),
    enabled: !!mailboxId,
  })
  const labels = useQuery({
    queryKey: ["share-labels", mailboxId],
    queryFn: () => api.labels(mailboxId),
    enabled: !!mailboxId,
  })
  const users = useQuery({
    queryKey: ["share-users", debouncedQuery],
    queryFn: () => api.shareUsers(debouncedQuery),
    enabled: debouncedQuery.length >= 2 && !selectedUser,
  })
  const selectedCount = folderIds.length + labelIds.length + (includeStarred ? 1 : 0)
  const customExpirationValid =
    expiration !== "custom" ||
    (!!customExpiresAt && new Date(customExpiresAt).getTime() > Date.now())
  const canSubmit =
    !!mailboxId && !!selectedUser && (scope === "all" || selectedCount > 0) && customExpirationValid
  const create = useMutation({
    mutationFn: (payload: MailboxSharePayload) => api.createMailboxShare(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mailbox-shares"] })
      setSelectedUser(null)
      setUserQuery("")
      setScope("all")
      setFolderIds([])
      setLabelIds([])
      setIncludeStarred(false)
      setAllowAttachments(true)
      setExpiration("0")
      setCustomExpiresAt("")
      toast({ title: "邮箱已共享" })
    },
    onError: (error) => toast({ title: "共享失败", description: errorMessage(error) }),
  })
  const remove = useMutation({
    mutationFn: api.deleteMailboxShare,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mailbox-shares"] })
      qc.invalidateQueries({ queryKey: ["mailboxes"] })
      setRevoking(null)
      toast({ title: "共享已撤销" })
    },
    onError: (error) => toast({ title: "撤销失败", description: errorMessage(error) }),
  })
  const update = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: MailboxShareUpdatePayload }) =>
      api.updateMailboxShare(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mailbox-shares"] })
      qc.invalidateQueries({ queryKey: ["mailboxes"] })
      setEditing(null)
      toast({ title: "共享设置已更新" })
    },
    onError: (error) => toast({ title: "更新失败", description: errorMessage(error) }),
  })
  const leave = useMutation({
    mutationFn: api.leaveMailboxShare,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mailbox-shares"] })
      qc.invalidateQueries({ queryKey: ["mailboxes"] })
      qc.invalidateQueries({ queryKey: ["notifications"] })
      setLeaving(null)
      toast({ title: "已退出邮箱共享" })
    },
    onError: (error) => toast({ title: "退出失败", description: errorMessage(error) }),
  })
  const readNotification = useMutation({
    mutationFn: api.readNotification,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  })
  function submit() {
    if (!canSubmit || !selectedUser) return
    const expiry =
      expiration === "custom"
        ? { expiresAt: new Date(customExpiresAt).toISOString() }
        : { expiresInDays: Number(expiration) as 0 | 7 | 30 | 90 }
    create.mutate({
      mailboxId,
      sharedWithUserId: selectedUser.id,
      scope,
      folderIds,
      labelIds,
      includeStarred,
      allowAttachments,
      ...expiry,
    })
  }
  function toggleID(
    id: string,
    selected: boolean,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) {
    setter((current) =>
      selected ? Array.from(new Set([...current, id])) : current.filter((item) => item !== id)
    )
  }
  const displayedShares =
    view === "sent" ? shares.data?.items || [] : receivedShares.data?.items || []
  const unreadNotifications = (notifications.data?.items || []).filter((item) => !item.readAt)

  return (
    <div className="space-y-8">
      <section className="overflow-hidden rounded-lg border bg-background">
        <div className="flex items-center gap-3 border-b px-5 py-4">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
            <UserPlus className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold">{uiText("创建只读共享")}</div>
            <div className="text-xs text-muted-foreground">{uiText("只读访问")}</div>
          </div>
        </div>
        <div className="space-y-5 p-5">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_12rem]">
            <Field label={uiText("共享邮箱")}>
              <Select value={mailboxId} onValueChange={setMailboxId}>
                <SelectTrigger>
                  <SelectValue placeholder={uiText("选择邮箱")} />
                </SelectTrigger>
                <SelectContent>
                  {mailboxes.map((mailbox) => (
                    <SelectItem key={mailbox.id} value={mailbox.id}>
                      {mailbox.address}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={uiText("站内用户")}>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={userQuery}
                  onChange={(event) => {
                    setUserQuery(event.target.value)
                    setSelectedUser(null)
                  }}
                  placeholder={uiText("搜索用户名或邮箱")}
                  className="pl-9"
                />
                {!selectedUser && debouncedQuery.length >= 2 && (
                  <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border bg-popover p-1 shadow-md">
                    {users.isFetching && (
                      <div className="px-3 py-2 text-sm text-muted-foreground">
                        {uiText("搜索中...")}
                      </div>
                    )}
                    {!users.isFetching && (users.data?.items || []).length === 0 && (
                      <div className="px-3 py-2 text-sm text-muted-foreground">
                        {uiText("未找到可共享用户")}
                      </div>
                    )}
                    {(users.data?.items || []).map((item) => (
                      <Button
                        key={item.id}
                        type="button"
                        variant="ghost"
                        className="h-auto w-full justify-start gap-3 rounded-sm px-3 py-2 text-left"
                        onClick={() => {
                          setSelectedUser(item)
                          setUserQuery(item.email)
                        }}
                      >
                        <Avatar className="h-8 w-8">
                          <AvatarFallback>
                            {Array.from(item.displayName || item.email)[0]?.toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">
                            {item.displayName || item.email}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {item.email}
                          </span>
                        </span>
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            </Field>
            <Field label={uiText("有效期")}>
              <Select
                value={expiration}
                onValueChange={(value) =>
                  setExpiration(value as "0" | "7" | "30" | "90" | "custom")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">{uiText("永不过期")}</SelectItem>
                  <SelectItem value="7">{uiText("7 天")}</SelectItem>
                  <SelectItem value="30">{uiText("30 天")}</SelectItem>
                  <SelectItem value="90">{uiText("90 天")}</SelectItem>
                  <SelectItem value="custom">{uiText("自定义时间")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>

          {expiration === "custom" && (
            <Field label={uiText("自定义到期时间")}>
              <Input
                type="datetime-local"
                value={customExpiresAt}
                min={dateTimeLocalValue(new Date(Date.now() + 60_000))}
                onChange={(event) => setCustomExpiresAt(event.target.value)}
              />
              {!customExpirationValid && (
                <div className="text-xs text-destructive">{uiText("到期时间必须晚于当前时间")}</div>
              )}
            </Field>
          )}

          <Separator />
          <div className="space-y-4">
            <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm font-medium">{uiText("共享范围")}</div>
              <div className="grid w-full grid-cols-2 rounded-md border bg-muted/40 p-1 sm:w-auto">
                <Button
                  type="button"
                  size="sm"
                  variant={scope === "all" ? "default" : "ghost"}
                  className="h-8"
                  onClick={() => setScope("all")}
                >
                  {uiText("全部内容")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={scope === "custom" ? "default" : "ghost"}
                  className="h-8"
                  onClick={() => setScope("custom")}
                >
                  {uiText("自定义范围")}
                </Button>
              </div>
            </div>
            {scope === "custom" && (
              <div className="grid gap-5 border-l-2 border-primary/30 pl-4 lg:grid-cols-2">
                <div className="space-y-2">
                  <div className="text-xs font-medium uppercase text-muted-foreground">
                    {uiText("文件夹")}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {(folders.data?.items || []).map((folder) => (
                      <ScopeCheckbox
                        key={folder.id}
                        label={folderLabel(folder.name)}
                        checked={folderIds.includes(folder.id)}
                        onCheckedChange={(checked) => toggleID(folder.id, checked, setFolderIds)}
                      />
                    ))}
                    <ScopeCheckbox
                      label={uiText("星标邮件")}
                      checked={includeStarred}
                      onCheckedChange={setIncludeStarred}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium uppercase text-muted-foreground">
                    {uiText("标签")}
                  </div>
                  {(labels.data?.items || []).length === 0 ? (
                    <div className="text-sm text-muted-foreground">{uiText("暂无自定义标签")}</div>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(labels.data?.items || []).map((label) => (
                        <ScopeCheckbox
                          key={label.id}
                          label={label.name}
                          checked={labelIds.includes(label.id)}
                          onCheckedChange={(checked) => toggleID(label.id, checked, setLabelIds)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
            {scope === "custom" && selectedCount === 0 && (
              <div className="text-sm text-destructive">
                {uiText("请至少选择一个文件夹、标签或星标邮件")}
              </div>
            )}
          </div>
          <div className="flex items-center justify-between gap-4 border-t pt-4">
            <div>
              <div className="text-sm font-medium">{uiText("允许下载附件")}</div>
              <div className="text-xs text-muted-foreground">
                {uiText("关闭后仍可阅读邮件正文，但附件下载入口不可用")}
              </div>
            </div>
            <Switch checked={allowAttachments} onCheckedChange={setAllowAttachments} />
          </div>
          <div className="flex justify-end">
            <Button type="button" onClick={submit} disabled={!canSubmit || create.isPending}>
              <Share2 className="h-4 w-4" />
              {create.isPending ? uiText("共享中...") : uiText("创建共享")}
            </Button>
          </div>
        </div>
      </section>

      {unreadNotifications.length > 0 && (
        <section className="space-y-2 border-y py-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Bell className="h-4 w-4" />
            {uiText("共享通知")}
            <Badge variant="secondary">{uiText("{0}", [unreadNotifications.length])}</Badge>
          </div>
          {unreadNotifications.slice(0, 3).map((item: UserNotification) => (
            <Button
              key={item.id}
              type="button"
              variant="ghost"
              className="h-auto w-full items-start justify-between gap-4 px-3 py-2 text-left font-normal"
              onClick={() => readNotification.mutate(item.id)}
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium">{item.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{item.body}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {new Date(item.createdAt).toLocaleString(getInitialLanguage())}
              </span>
            </Button>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold">
            <Users className="h-4 w-4" />
            {uiText("共享记录")}
          </div>
          <div className="grid grid-cols-2 rounded-md border bg-muted/40 p-1">
            <Button
              type="button"
              size="sm"
              variant={view === "sent" ? "default" : "ghost"}
              className="h-8"
              onClick={() => setView("sent")}
            >
              {uiText("我发起的")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={view === "received" ? "default" : "ghost"}
              className="h-8"
              onClick={() => setView("received")}
            >
              {uiText("共享给我")}
            </Button>
          </div>
        </div>
        {(view === "sent" ? shares.isLoading : receivedShares.isLoading) ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            {uiText("加载中...")}
          </div>
        ) : displayedShares.length === 0 ? (
          <div className="grid min-h-56 place-items-center border-y py-10 text-center">
            <div>
              <Share2 className="mx-auto h-9 w-9 text-muted-foreground" />
              <div className="mt-3 text-sm font-medium">{uiText("暂无共享记录")}</div>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {displayedShares.map((share) => (
              <div key={share.id} className="flex min-w-0 items-start gap-3 rounded-lg border p-4">
                <Avatar className="h-10 w-10 shrink-0">
                  <AvatarFallback>
                    {Array.from(
                      view === "sent"
                        ? share.sharedWithName || share.sharedWithEmail
                        : share.ownerName || share.ownerEmail
                    )[0]?.toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <div className="truncate text-sm font-medium">
                      {view === "sent"
                        ? share.sharedWithName || share.sharedWithEmail
                        : share.ownerName || share.ownerEmail}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {view === "sent" ? share.sharedWithEmail : share.ownerEmail}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="outline">{share.mailboxAddress}</Badge>
                    <ShareStatusBadge status={share.status} />
                    <Badge variant="secondary">
                      {share.scope === "all" ? uiText("全部内容") : shareScopeText(share)}
                    </Badge>
                    <Badge variant="outline">
                      {share.allowAttachments ? uiText("可下载附件") : uiText("仅正文")}
                    </Badge>
                  </div>
                  {share.scope === "custom" && (
                    <div className="text-xs text-muted-foreground">{shareScopeNames(share)}</div>
                  )}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Clock3 className="h-3.5 w-3.5" />
                      {share.expiresAt
                        ? uiText("{0} 到期", [
                            new Date(share.expiresAt).toLocaleString(getInitialLanguage()),
                          ])
                        : uiText("永不过期")}
                    </span>
                    {share.lastAccessedAt && (
                      <span>
                        {uiText("最后访问 {0}", [
                          new Date(share.lastAccessedAt).toLocaleString(getInitialLanguage()),
                        ])}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {view === "sent" ? (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground"
                        title={uiText("查看审计")}
                        onClick={() => setAuditShare(share)}
                      >
                        <History className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground"
                        title={
                          share.status === "active" || share.status === "expiring"
                            ? uiText("编辑共享")
                            : uiText("续期或恢复")
                        }
                        onClick={() => setEditing(share)}
                      >
                        {share.status === "active" || share.status === "expiring" ? (
                          <PencilLine className="h-4 w-4" />
                        ) : (
                          <CalendarClock className="h-4 w-4" />
                        )}
                      </Button>
                      {share.status !== "revoked" && share.status !== "left" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          title={uiText("撤销共享")}
                          onClick={() => setRevoking(share)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </>
                  ) : (
                    (share.status === "active" || share.status === "expiring") && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        title={uiText("退出共享")}
                        onClick={() => setLeaving(share)}
                      >
                        <LogOut className="h-4 w-4" />
                      </Button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <MailboxShareEditDialog
        share={editing}
        open={!!editing}
        pending={update.isPending}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        onSave={(payload) => {
          if (editing) update.mutate({ id: editing.id, payload })
        }}
      />
      <MailboxShareAuditDialog
        share={auditShare}
        open={!!auditShare}
        onOpenChange={(open) => {
          if (!open) setAuditShare(null)
        }}
      />
      <ConfirmDialog
        open={!!revoking}
        title={uiText("撤销邮箱共享？")}
        description={
          revoking
            ? uiText("{0} 将立即失去 {1} 的只读访问权限。", [
                revoking.sharedWithEmail,
                revoking.mailboxAddress,
              ])
            : undefined
        }
        confirmText={uiText("撤销共享")}
        destructive
        pending={remove.isPending}
        onOpenChange={(open) => {
          if (!open) setRevoking(null)
        }}
        onConfirm={() => {
          if (revoking) remove.mutate(revoking.id)
        }}
      />
      <ConfirmDialog
        open={!!leaving}
        title={uiText("退出邮箱共享？")}
        description={
          leaving ? uiText("退出后，你将无法继续读取 {0}。", [leaving.mailboxAddress]) : undefined
        }
        confirmText={uiText("退出共享")}
        destructive
        pending={leave.isPending}
        onOpenChange={(open) => {
          if (!open) setLeaving(null)
        }}
        onConfirm={() => {
          if (leaving) leave.mutate(leaving.id)
        }}
      />
    </div>
  )
}

function MailboxShareEditDialog({
  share,
  open,
  pending,
  onOpenChange,
  onSave,
}: {
  share: MailboxShare | null
  open: boolean
  pending: boolean
  onOpenChange: (open: boolean) => void
  onSave: (payload: MailboxShareUpdatePayload) => void
}) {
  useUiLanguage()

  const [scope, setScope] = React.useState<"all" | "custom">("all")
  const [folderIds, setFolderIds] = React.useState<string[]>([])
  const [labelIds, setLabelIds] = React.useState<string[]>([])
  const [includeStarred, setIncludeStarred] = React.useState(false)
  const [allowAttachments, setAllowAttachments] = React.useState(true)
  const [expiration, setExpiration] = React.useState<"keep" | "0" | "7" | "30" | "90" | "custom">(
    "0"
  )
  const [customExpiresAt, setCustomExpiresAt] = React.useState("")
  const folders = useQuery({
    queryKey: ["share-edit-folders", share?.mailboxId],
    queryFn: () => api.folders(share?.mailboxId || ""),
    enabled: open && !!share?.mailboxId,
  })
  const labels = useQuery({
    queryKey: ["share-edit-labels", share?.mailboxId],
    queryFn: () => api.labels(share?.mailboxId || ""),
    enabled: open && !!share?.mailboxId,
  })

  React.useEffect(() => {
    if (!share) return
    setScope(share.scope)
    setFolderIds(share.folderIds)
    setLabelIds(share.labelIds)
    setIncludeStarred(share.includeStarred)
    setAllowAttachments(share.allowAttachments)
    setExpiration(share.expiresAt ? "keep" : "0")
    setCustomExpiresAt(share.expiresAt ? dateTimeLocalValue(new Date(share.expiresAt)) : "")
  }, [share])

  const selectedCount = folderIds.length + labelIds.length + (includeStarred ? 1 : 0)
  const customExpirationValid =
    expiration !== "custom" ||
    (!!customExpiresAt && new Date(customExpiresAt).getTime() > Date.now())
  const canSave = !!share && (scope === "all" || selectedCount > 0) && customExpirationValid
  function toggleID(
    id: string,
    selected: boolean,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) {
    setter((current) =>
      selected ? Array.from(new Set([...current, id])) : current.filter((item) => item !== id)
    )
  }
  function save() {
    if (!canSave) return
    const payload: MailboxShareUpdatePayload = {
      scope,
      folderIds,
      labelIds,
      includeStarred,
      allowAttachments,
      version: share.version,
    }
    if (expiration === "custom") payload.expiresAt = new Date(customExpiresAt).toISOString()
    else if (expiration !== "keep") payload.expiresInDays = Number(expiration) as 0 | 7 | 30 | 90
    onSave(payload)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{uiText("编辑邮箱共享")}</DialogTitle>
        </DialogHeader>
        {share && (
          <>
            <div className="grid gap-3 border-y py-4 sm:grid-cols-2">
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">{uiText("共享邮箱")}</div>
                <div className="truncate text-sm font-medium">{share.mailboxAddress}</div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">{uiText("共享给")}</div>
                <div className="truncate text-sm font-medium">
                  {share.sharedWithName || share.sharedWithEmail}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {share.sharedWithEmail}
                </div>
              </div>
            </div>
            <Field label={uiText("有效期")}>
              <Select
                value={expiration}
                onValueChange={(value) =>
                  setExpiration(value as "keep" | "0" | "7" | "30" | "90" | "custom")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {share.expiresAt && (
                    <SelectItem value="keep">
                      {uiText("保持当前（{0} 到期）", [
                        new Date(share.expiresAt).toLocaleDateString(getInitialLanguage()),
                      ])}
                    </SelectItem>
                  )}
                  <SelectItem value="0">{uiText("永不过期")}</SelectItem>
                  <SelectItem value="7">{uiText("重新设置为 7 天")}</SelectItem>
                  <SelectItem value="30">{uiText("重新设置为 30 天")}</SelectItem>
                  <SelectItem value="90">{uiText("重新设置为 90 天")}</SelectItem>
                  <SelectItem value="custom">{uiText("自定义时间")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {expiration === "custom" && (
              <Field label={uiText("自定义到期时间")}>
                <Input
                  type="datetime-local"
                  value={customExpiresAt}
                  min={dateTimeLocalValue(new Date(Date.now() + 60_000))}
                  onChange={(event) => setCustomExpiresAt(event.target.value)}
                />
                {!customExpirationValid && (
                  <div className="text-xs text-destructive">
                    {uiText("到期时间必须晚于当前时间")}
                  </div>
                )}
              </Field>
            )}
            <div className="space-y-4">
              <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm font-medium">{uiText("共享范围")}</div>
                <div className="grid w-full grid-cols-2 rounded-md border bg-muted/40 p-1 sm:w-auto">
                  <Button
                    type="button"
                    size="sm"
                    variant={scope === "all" ? "default" : "ghost"}
                    className="h-8"
                    onClick={() => setScope("all")}
                  >
                    {uiText("全部内容")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={scope === "custom" ? "default" : "ghost"}
                    className="h-8"
                    onClick={() => setScope("custom")}
                  >
                    {uiText("自定义范围")}
                  </Button>
                </div>
              </div>
              {scope === "custom" && (
                <div className="grid gap-5 border-l-2 border-primary/30 pl-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <div className="text-xs font-medium uppercase text-muted-foreground">
                      {uiText("文件夹")}
                    </div>
                    <div className="grid gap-2">
                      {(folders.data?.items || []).map((folder) => (
                        <ScopeCheckbox
                          key={folder.id}
                          label={folderLabel(folder.name)}
                          checked={folderIds.includes(folder.id)}
                          onCheckedChange={(checked) => toggleID(folder.id, checked, setFolderIds)}
                        />
                      ))}
                      <ScopeCheckbox
                        label={uiText("星标邮件")}
                        checked={includeStarred}
                        onCheckedChange={setIncludeStarred}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-medium uppercase text-muted-foreground">
                      {uiText("标签")}
                    </div>
                    {(labels.data?.items || []).length === 0 ? (
                      <div className="text-sm text-muted-foreground">
                        {uiText("暂无自定义标签")}
                      </div>
                    ) : (
                      <div className="grid gap-2">
                        {(labels.data?.items || []).map((label) => (
                          <ScopeCheckbox
                            key={label.id}
                            label={label.name}
                            checked={labelIds.includes(label.id)}
                            onCheckedChange={(checked) => toggleID(label.id, checked, setLabelIds)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
              {scope === "custom" && selectedCount === 0 && (
                <div className="text-sm text-destructive">
                  {uiText("请至少选择一个文件夹、标签或星标邮件")}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-4 border-t pt-4">
              <div>
                <div className="text-sm font-medium">{uiText("允许下载附件")}</div>
                <div className="text-xs text-muted-foreground">
                  {uiText("关闭后接收人只能阅读正文")}
                </div>
              </div>
              <Switch checked={allowAttachments} onCheckedChange={setAllowAttachments} />
            </div>
          </>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            {uiText("取消")}
          </Button>
          <Button type="button" onClick={save} disabled={!canSave || pending}>
            {pending ? uiText("保存中...") : uiText("保存更改")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function MailboxShareAuditDialog({
  share,
  open,
  onOpenChange,
}: {
  share: MailboxShare | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  useUiLanguage()

  const audit = useQuery({
    queryKey: ["mailbox-share-audit", share?.id],
    queryFn: () => api.mailboxShareAudit(share?.id || ""),
    enabled: open && !!share,
  })
  const labels: Record<MailboxShareAuditEvent["event"], string> = {
    created: "创建共享",
    updated: "更新权限",
    renewed: "续期或恢复",
    revoked: "撤销共享",
    left: "接收人退出",
    accessed: "访问邮箱",
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{uiText("共享审计")}</DialogTitle>
        </DialogHeader>
        {share && (
          <div className="text-sm text-muted-foreground">
            {share.mailboxAddress} · {share.sharedWithEmail}
          </div>
        )}
        <div className="max-h-[55vh] space-y-1 overflow-y-auto border-y py-3">
          {audit.isLoading ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              {uiText("加载中...")}
            </div>
          ) : (audit.data?.items || []).length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              {uiText("暂无审计记录")}
            </div>
          ) : (
            (audit.data?.items || []).map((item) => (
              <div
                key={item.id}
                className="grid grid-cols-[0.5rem_minmax(0,1fr)_auto] items-start gap-3 px-2 py-2"
              >
                <span className="mt-1.5 h-2 w-2 rounded-full bg-primary" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{uiText(labels[item.event])}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {item.actorEmail}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {new Date(item.createdAt).toLocaleString(getInitialLanguage())}
                </span>
              </div>
            ))
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {uiText("关闭")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ShareStatusBadge({ status }: { status: MailboxShare["status"] }) {
  useUiLanguage()

  const labels: Record<MailboxShare["status"], string> = {
    active: "生效中",
    expiring: "即将到期",
    expired: "已过期",
    revoked: "已撤销",
    left: "对方已退出",
  }
  return (
    <Badge
      variant={
        status === "expired" || status === "revoked"
          ? "destructive"
          : status === "active"
            ? "outline"
            : "secondary"
      }
    >
      {uiText(labels[status])}
    </Badge>
  )
}

function shareScopeText(share: MailboxShare) {
  return uiText("{0} 项", [
    share.folderIds.length + share.labelIds.length + (share.includeStarred ? 1 : 0),
  ])
}

function shareScopeNames(share: MailboxShare) {
  const names = [
    ...share.folderNames.map(folderLabel),
    ...share.labelNames,
    ...(share.includeStarred ? [uiText("星标邮件")] : []),
  ]
  return names.length > 0 ? names.join(uiText("、")) : uiText("未选择范围")
}

function dateTimeLocalValue(date: Date) {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

function ScopeCheckbox({
  label,
  checked,
  onCheckedChange,
}: {
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  useUiLanguage()

  return (
    <label className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent">
      <Checkbox checked={checked} onCheckedChange={(value) => onCheckedChange(value === true)} />
      <span className="truncate">{label}</span>
    </label>
  )
}

function StatsSection({
  stats,
  mailbox,
  mailboxes,
  onMailboxChange,
  loading,
  failed,
  onRefresh,
}: {
  stats?: MailStats
  mailbox?: Mailbox
  mailboxes: Mailbox[]
  onMailboxChange: (id: string) => void
  loading: boolean
  failed: boolean
  onRefresh: () => Promise<unknown>
}) {
  useUiLanguage()

  const [refreshing, setRefreshing] = React.useState(false)
  async function refresh() {
    if (refreshing) return
    setRefreshing(true)
    try {
      await Promise.all([onRefresh(), new Promise((resolve) => window.setTimeout(resolve, 500))])
    } finally {
      setRefreshing(false)
    }
  }
  return (
    <div className="space-y-4" data-lanqin-i18n-ignore>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Select
          value={mailbox?.id || ""}
          onValueChange={onMailboxChange}
          disabled={mailboxes.length === 0}
        >
          <SelectTrigger className="w-full sm:w-72" aria-label={uiText("选择邮箱")}>
            <SelectValue placeholder={uiText("未选择邮箱")} />
          </SelectTrigger>
          <SelectContent data-lanqin-i18n-ignore>
            {mailboxes.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.address}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={() => void refresh()} disabled={refreshing || !mailbox}>
          <RefreshCcw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          {refreshing ? uiText("刷新中...") : uiText("刷新")}
        </Button>
      </div>
      {!mailbox ? (
        <EmptyState text={uiText("请先选择一个本地邮箱")} />
      ) : failed ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 p-6 text-sm text-destructive"
        >
          {uiText("统计加载失败，请刷新重试")}
        </div>
      ) : loading || !stats ? (
        <div
          role="status"
          className="rounded-lg border p-12 text-center text-sm text-muted-foreground"
        >
          {uiText("正在加载统计数据...")}
        </div>
      ) : (
        <>
          <StatsSummary stats={stats} />
          <MailStatistics stats={stats} folderLabel={folderLabel} />
        </>
      )}
    </div>
  )
}

function StatsSummary({ stats }: { stats?: MailStats }) {
  useUiLanguage()

  const quotaLabel = stats?.quotaBytes
    ? `${formatBytes(stats.storageBytes || 0)} / ${formatBytes(stats.quotaBytes)}`
    : formatBytes(stats?.storageBytes || 0)
  const cards = [
    { label: "总邮件", value: stats?.totalMessages || 0 },
    { label: "未读", value: stats?.unreadMessages || 0 },
    { label: "星标", value: stats?.starredMessages || 0 },
    {
      label: "附件",
      value: `${stats?.attachmentCount || 0} / ${formatBytes(stats?.attachmentBytes || 0)}`,
    },
    {
      label: stats?.quotaBytes
        ? uiText("容量 {0}%", [Math.min(stats.quotaUsedPct || 0, 999).toFixed(1)])
        : "容量",
      value: quotaLabel,
    },
  ]
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {cards.map((c) => (
        <Card key={c.label}>
          <CardContent className="p-4">
            <div className="text-2xl font-semibold tracking-tight">{c.value}</div>
            <div className="text-xs text-muted-foreground">{uiText(c.label)}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function CleanupButton({
  icon,
  title,
  disabled,
  onClick,
}: {
  icon: React.ReactNode
  title: string
  disabled: boolean
  onClick: () => void
}) {
  useUiLanguage()

  return (
    <Button
      variant="outline"
      className="h-auto justify-start p-4 text-left"
      disabled={disabled}
      onClick={onClick}
    >
      <div className="mr-3 rounded-lg bg-muted p-2">{icon}</div>
      <div className="font-medium">{uiText(title)}</div>
    </Button>
  )
}
function MailboxSelect({
  value,
  mailboxes,
  onChange,
}: {
  value: string
  mailboxes: Mailbox[]
  onChange: (value: string) => void
}) {
  useUiLanguage()

  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{uiText("全部邮箱")}</SelectItem>
        {mailboxes.map((m) => (
          <SelectItem key={m.id} value={m.id}>
            {m.address}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  useUiLanguage()

  return (
    <div className="space-y-2">
      <Label>{uiText(label)}</Label>
      {children}
    </div>
  )
}
function EmptyState({ text }: { text: string }) {
  useUiLanguage()

  return (
    <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
      {uiText(text)}
    </div>
  )
}
function folderLabel(folder: string) {
  const labels: Record<string, string> = {
    Inbox: "收件箱",
    Sent: "已发送",
    Drafts: "草稿箱",
    Archive: "归档",
    Spam: "垃圾邮件",
    Trash: "回收站",
  }
  return labels[folder] ? uiText(labels[folder]) : folder
}
function clientServerHost(hostname?: string, address?: string) {
  const value = (hostname || "").trim()
  if (value) return value
  const domain = (address || "").split("@")[1]
  return domain ? `mail.${domain}` : "mail.example.com"
}
function AccountHeader({
  collapsed,
  name,
  email,
  darkMode,
  onToggleTheme,
  onBack,
}: {
  collapsed: boolean
  name: string
  email?: string
  darkMode: boolean
  onToggleTheme: () => void
  onBack: () => void
}) {
  useUiLanguage()

  const displayName = cleanAccountName(name, email)
  if (collapsed)
    return (
      <div className="flex justify-center">
        <Avatar className="size-9 rounded-full">
          <AvatarFallback className="bg-primary text-sm font-semibold text-primary-foreground">
            {accountInitial(displayName, email)}
          </AvatarFallback>
        </Avatar>
      </div>
    )
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Avatar className="size-8 shrink-0 rounded-full">
          <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
            {accountInitial(displayName, email)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 text-sm">
          <div className="truncate text-sm font-semibold leading-5">{displayName}</div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 rounded-md text-muted-foreground"
          onClick={onToggleTheme}
        >
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
        <LanguageSelector />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 rounded-md text-muted-foreground"
          onClick={onBack}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
function cleanAccountName(name: string, email?: string) {
  const value = name.trim()
  if (!value || (email && value.toLowerCase() === email.toLowerCase()))
    return email?.split("@")[0] || "用户"
  return value
}
function accountInitial(name: string, email?: string) {
  const source = cleanAccountName(name, email)
  const first = Array.from(source.trim())[0]
  return (first || "蓝").toUpperCase()
}
