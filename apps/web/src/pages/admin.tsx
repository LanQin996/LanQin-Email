import { AdminResourceMonitor } from "@/components/admin-resource-monitor"
import { AdminAnnouncements } from "@/components/admin-announcements"
import { SiteBrandingCard } from "@/components/site-branding-card"
import { SenderIconsCard } from "@/components/sender-icons-card"
import { SpamLearning, SpamSettingsPanel } from "@/components/spam-settings"
import { canLearnSpam } from "@/lib/spam-policy"
import { LayoutSettingsCard } from "@/components/layout-settings-card"
import { DomainCollectionDialog } from "@/components/domain-collection-dialog"
import { BackupDestinationsSection } from "@/components/backup-destinations-section"
import { localizePermissionInfo, permissionMessages } from "@/lib/permission-translations"
import { dnsCheckMessage, dnsStatusLabel } from "@/lib/diagnostic-messages"
import { uiMessage, type UiText, uiText, useLanguage as useUiLanguage } from "@/lib/language"
import { errorMessage } from "@/lib/ui-errors"

import * as React from "react"
import { useSearchParams } from "react-router-dom"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  ClipboardList,
  Copy,
  ExternalLink,
  GitBranch,
  Github,
  Globe2,
  Mailbox,
  MoreHorizontal,
  Plus,
  RefreshCcw,
  Scale,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  Users,
} from "lucide-react"
import {
  api,
  AdminUser,
  Alias,
  DNSRecord,
  Domain,
  Mailbox as MailboxType,
  MailMessage,
  MailTemplate,
  MaildirSyncHealth,
  PermissionGroup,
  PermissionInfo,
  PermissionLimits,
  RegistrationInvite,
  SystemSettings,
} from "@/lib/api"
import { cn, decodeMimeHeader, formatBytes, formatDate, formatDateTime } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { ConfirmDialog } from "@/components/confirm-dialog"
import {
  adminSectionKeys as sectionKeys,
  adminSectionLabels as sectionLabels,
  adminSectionPermissions as sectionPermissions,
  defaultPermissionLimits,
  groupPermissionCatalog,
  permissionLimitText as limitText,
  type AdminSection as Section,
} from "@/components/admin-config"
import { MailHtmlFrame } from "@/components/mail-html-frame"
import { MailRisk } from "@/components/mail-risk"
import { blockRemoteMailContent } from "@/components/mail-content"
import { MailSenderAvatar } from "@/components/sender-avatar"
import { MailAttachment } from "@/components/mail-attachment"
import { useMe } from "@/hooks/use-me"
import { useToast } from "@/hooks/use-toast"
import { hasAnyPermission, hasPermission } from "@/lib/permissions"
import type { PermissionKey } from "@/lib/api-types"
import type { AdminOverviewSlots } from "@/themes/layouts/admin/contract"
import { AdminLayoutContext, getAdminLayoutTemplate } from "@/themes/layouts/admin/registry"

type PendingConfirm = {
  title: UiText
  description?: UiText
  confirmText: string
  onConfirm: () => void
}
const projectRepository = "LanQinTech/LanQin-Email"
const projectRepositoryUrl = `https://github.com/${projectRepository}`
const projectTelegramUrl = "https://t.me/+EhII7MSyi3QwNDQ5"
const projectTag = import.meta.env.VITE_APP_VERSION || ""
const projectReleaseUrl =
  import.meta.env.VITE_RELEASE_URL ||
  (projectTag ? `${projectRepositoryUrl}/releases/tag/${projectTag}` : "")

export function AdminPage() {
  useUiLanguage()

  const me = useMe()
  const user = me.data?.user
  const [params, setParams] = useSearchParams()
  const canOverview = hasPermission(user, "admin.overview.view")
  const canUsersView = hasPermission(user, "admin.users.view")
  const canPermissionGroupsView = hasPermission(user, "admin.permission_groups.view")
  const canDomainsView = hasPermission(user, "admin.domains.view")
  const canDNSView = hasPermission(user, "admin.dns.view")
  const canMailboxesView = hasPermission(user, "admin.mailboxes.view")
  const canAliasesView = hasPermission(user, "admin.aliases.view")
  const canMessagesView = hasPermission(user, "admin.messages.view")
  const canSettingsView = hasPermission(user, "admin.settings.view")
  const canSettingsUpdate = hasPermission(user, "admin.settings.update")
  const canTemplatesView = hasPermission(user, "admin.templates.view")
  const visibleSections = sectionKeys.filter((key) =>
    key === "backups" || key === "monitoring" || key === "announcements"
      ? user?.role === "admin"
      : hasAnyPermission(user, sectionPermissions[key])
  )
  const rawSection = params.get("section") as Section | null
  const section: Section =
    rawSection && visibleSections.includes(rawSection)
      ? rawSection
      : visibleSections[0] || "overview"
  const needsDomains =
    section === "overview" ||
    section === "domains" ||
    section === "mailboxes" ||
    section === "aliases" ||
    section === "settings"
  const overview = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: api.adminOverview,
    enabled: !!user && canOverview && section === "overview",
  })
  const users = useQuery({
    queryKey: ["admin", "users"],
    queryFn: api.users,
    enabled:
      !!user &&
      ((section === "users" && canUsersView) || (section === "mailboxes" && canMailboxesView)),
  })
  const permissionGroups = useQuery({
    queryKey: ["admin", "permission-groups"],
    queryFn: api.permissionGroups,
    enabled:
      !!user &&
      ((section === "permissionGroups" && canPermissionGroupsView) ||
        (section === "users" && canUsersView)),
  })
  const domains = useQuery({
    queryKey: ["admin", "domains"],
    queryFn: api.domains,
    enabled:
      !!user &&
      needsDomains &&
      (canDomainsView ||
        canDNSView ||
        canMailboxesView ||
        canAliasesView ||
        canSettingsView ||
        canTemplatesView),
  })
  const mailboxes = useQuery({
    queryKey: ["admin", "mailboxes"],
    queryFn: api.mailboxes,
    enabled:
      !!user &&
      ((section === "mailboxes" && canMailboxesView) ||
        ((section === "messages" || section === "sendAudit") && canMessagesView)),
  })
  const aliases = useQuery({
    queryKey: ["admin", "aliases"],
    queryFn: api.aliases,
    enabled: !!user && canAliasesView && section === "aliases",
  })
  const settings = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: api.systemSettings,
    enabled: !!user && canSettingsView && (section === "overview" || section === "settings"),
  })
  const deliveryQueue = useQuery({
    queryKey: ["admin", "delivery-queue"],
    queryFn: () => api.adminDeliveryQueue({ limit: 100 }),
    enabled: !!user && canSettingsView && section === "deliveryQueue",
    refetchInterval: 15000,
  })

  const domainItems = domains.data?.items || []
  const mailboxItems = mailboxes.data?.items || []
  const aliasItems = aliases.data?.items || []
  const userItems = users.data?.items || []
  const assignablePermissionGroups = (permissionGroups.data?.items || []).filter(
    (group) => group.id !== "pg_super_admin" && group.id !== "pg_regular_user"
  )
  const metrics = canOverview ? (
    <>
      <Stat icon={<Users />} label={uiText("用户")} value={overview.data?.users || 0} />
      <Stat icon={<Globe2 />} label={uiText("域名")} value={overview.data?.domains || 0} />
      <Stat icon={<Mailbox />} label={uiText("邮箱账号")} value={overview.data?.mailboxes || 0} />
      <Stat
        icon={<ShieldCheck />}
        label={uiText("存储")}
        value={formatBytes(overview.data?.storageBytes || 0)}
      />
    </>
  ) : null
  return (
    <main className="p-4 sm:p-6">
      {section === "announcements" && user?.role === "admin" ? (
        <AdminAnnouncements key={user.id} userId={user.id} />
      ) : (
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">
            {uiText(sectionLabels[section])}
          </h1>
        </div>
      )}

      {section === "overview" && (
        <OverviewSection
          metrics={metrics}
          overview={overview.data}
          domains={domainItems}
          settings={settings.data}
          visibleSections={visibleSections}
          onSectionChange={(next) =>
            setParams({
              ...(next === "overview" ? {} : { section: next }),
              ...(params.get("layout") === "classic" ? { layout: "classic" } : {}),
            })
          }
        />
      )}
      {section === "users" && canUsersView && (
        <UsersSection
          users={userItems}
          permissionGroups={assignablePermissionGroups}
          loading={users.isPending}
          failed={users.isError}
          refreshing={users.isFetching}
          onRefresh={() => void users.refetch()}
        />
      )}
      {section === "permissionGroups" && (
        <PermissionGroupsSection
          groups={permissionGroups.data?.items || []}
          catalog={(permissionGroups.data?.catalog || []).map(localizePermissionInfo)}
        />
      )}
      {section === "domains" && <DomainsSection domains={domainItems} />}
      {section === "mailboxes" && (
        <MailboxesSection mailboxes={mailboxItems} users={userItems} domains={domainItems} />
      )}
      {section === "aliases" && <AliasesSection aliases={aliasItems} domains={domainItems} />}
      {section === "messages" && <AdminMessagesSection mailboxes={mailboxItems} />}
      {section === "sendAudit" && <AdminSendAuditSection mailboxes={mailboxItems} />}
      {section === "deliveryQueue" && (
        <AdminDeliveryQueueSection
          items={deliveryQueue.data?.items || []}
          canUpdate={canSettingsUpdate}
        />
      )}
      {section === "settings" && (
        <SystemSettingsSection settings={settings.data} domains={domainItems} />
      )}
      {section === "backups" && user?.role === "admin" && <BackupDestinationsSection />}
      {section === "monitoring" && user?.role === "admin" && (
        <AdminResourceMonitor userId={user.id} />
      )}
    </main>
  )
}

function OverviewSection({
  metrics,
  overview,
  domains,
  settings,
  visibleSections,
  onSectionChange,
}: {
  metrics: React.ReactNode
  overview?: {
    activeUsers: number
    activeMailboxes: number
    aliases: number
    messages: number
    unreadMessages: number
  }
  domains: Domain[]
  settings?: SystemSettings
  visibleSections: Section[]
  onSectionChange: (section: Section) => void
}) {
  useUiLanguage()

  const checklist = setupChecklist(overview, domains, settings).filter((item) =>
    visibleSections.includes(item.section)
  )
  const layoutId = React.useContext(AdminLayoutContext)
  const { Overview } = getAdminLayoutTemplate(layoutId)
  const slots: AdminOverviewSlots = {
    metrics,
    status: (
      <Card>
        <CardHeader>
          <CardTitle>{uiText("系统状态")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <InfoBox label={uiText("活跃用户")} value={overview?.activeUsers || 0} />
          <InfoBox label={uiText("活跃邮箱")} value={overview?.activeMailboxes || 0} />
          <InfoBox label={uiText("别名转发")} value={overview?.aliases || 0} />
          <InfoBox label={uiText("未读邮件")} value={overview?.unreadMessages || 0} />
        </CardContent>
      </Card>
    ),
    setup: (
      <Card>
        <CardHeader>
          <CardTitle>{uiText("首次配置")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {checklist.map((item) => (
            <Button
              key={item.key}
              type="button"
              variant="outline"
              className="h-auto w-full justify-start gap-3 px-3 py-2 text-left font-normal"
              onClick={() => onSectionChange(item.section)}
            >
              {item.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{uiText(item.title)}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {uiText(item.detail)}
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Button>
          ))}
        </CardContent>
      </Card>
    ),
    domains: (
      <Card>
        <CardHeader>
          <CardTitle>{uiText("DNS 状态")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {domains.map((domain) => (
            <DomainBadgeRow key={domain.id} domain={domain} />
          ))}
          {domains.length === 0 && <Empty text={uiText("暂无域名")} />}
        </CardContent>
      </Card>
    ),
    runtime: (
      <Card>
        <CardHeader>
          <CardTitle>{uiText("运行提示")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <InfoLine label={uiText("公网地址")} value={settings?.publicBaseUrl || "-"} />
          <InfoLine
            label="SMTP"
            value={settings?.smtpHost ? `${settings.smtpHost}:${settings.smtpPort}` : "-"}
          />
          <InfoLine
            label={uiText("注册")}
            value={
              settings?.openRegistration
                ? "已开放"
                : settings?.inviteRegistrationEnabled
                  ? "仅邀请码"
                  : "已关闭"
            }
          />
          <InfoLine
            label={uiText("用户自助申请")}
            value={settings?.userMailboxApplyEnabled ? "已启用" : "已关闭"}
          />
        </CardContent>
      </Card>
    ),
  }

  return <Overview {...slots} />
}

function setupChecklist(
  overview:
    | {
        activeUsers: number
        activeMailboxes: number
        aliases: number
        messages: number
        unreadMessages: number
      }
    | undefined,
  domains: Domain[],
  settings?: SystemSettings
) {
  const hasDomain = domains.length > 0
  const dnsReady = domains.some((domain) => domain.dnsStatus === "ok")
  const hasMailbox = (overview?.activeMailboxes || 0) > 0
  const hasMail = (overview?.messages || 0) > 0
  return [
    {
      key: "domain",
      title: "添加邮件域名",
      detail: hasDomain
        ? uiText("{0} 个域名已添加", [domains.length])
        : "先添加 example.com 这样的邮件域名",
      done: hasDomain,
      section: "domains" as Section,
    },
    {
      key: "dns",
      title: "完成 DNS 检测",
      detail: dnsReady ? "至少一个域名 DNS 正常" : "配置 MX、SPF、DKIM、DMARC 后执行检测",
      done: dnsReady,
      section: "domains" as Section,
    },
    {
      key: "mailbox",
      title: "添加邮箱",
      detail: hasMailbox
        ? uiText("{0} 个活跃邮箱", [overview?.activeMailboxes || 0])
        : "给超级管理员或普通用户创建第一个邮箱",
      done: hasMailbox,
      section: "mailboxes" as Section,
    },
    {
      key: "smtp",
      title: "确认发信链路",
      detail: settings?.smtpHost
        ? uiText("内置 Postfix：{0}:{1}", [settings.smtpHost, settings.smtpPort])
        : "默认使用内置 Postfix",
      done: true,
      section: "settings" as Section,
    },
    {
      key: "mail",
      title: "完成收发测试",
      detail: hasMail
        ? uiText("{0} 封邮件已入库", [overview?.messages || 0])
        : "发送或接收一封测试邮件",
      done: hasMail,
      section: "messages" as Section,
    },
  ]
}

function InfoLine({ label, value }: { label: string; value: React.ReactNode }) {
  useUiLanguage()

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
      <span>{uiText(label)}</span>
      <span className="min-w-0 truncate font-medium text-foreground">
        {typeof value === "string" ? uiText(value) : value}
      </span>
    </div>
  )
}

function UsersSection({
  users,
  permissionGroups,
  loading,
  failed,
  refreshing,
  onRefresh,
}: {
  users: AdminUser[]
  permissionGroups: PermissionGroup[]
  loading: boolean
  failed: boolean
  refreshing: boolean
  onRefresh: () => void
}) {
  useUiLanguage()

  const me = useMe()
  const user = me.data?.user
  const qc = useQueryClient()
  const { toast } = useToast()
  const [query, setQuery] = React.useState("")
  const [roleFilter, setRoleFilter] = React.useState("all")
  const [statusFilter, setStatusFilter] = React.useState("all")
  const [securityFilter, setSecurityFilter] = React.useState("all")
  const [detailUserId, setDetailUserId] = React.useState<string | null>(null)
  const detailTrigger = React.useRef<HTMLButtonElement | null>(null)
  const detailUser = users.find((item) => item.id === detailUserId)
  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null)
  const canCreate = hasPermission(user, "admin.users.create")
  const canDelete = hasPermission(user, "admin.users.delete")
  const filteredUsers = users.filter((user) => {
    const keyword = query.trim().toLowerCase()
    const matchesKeyword =
      !keyword ||
      [user.id, user.email, user.displayName, ...(user.mailboxes || [])].some((value) =>
        value.toLowerCase().includes(keyword)
      )
    const matchesRole = roleFilter === "all" || user.role === roleFilter
    const matchesStatus =
      statusFilter === "all" || (statusFilter === "active" ? !user.disabled : user.disabled)
    const matchesSecurity =
      securityFilter === "all" ||
      (securityFilter === "enabled" ? user.twoFactorEnabled : !user.twoFactorEnabled)
    return matchesKeyword && matchesRole && matchesStatus && matchesSecurity
  })
  const remove = useMutation({
    mutationFn: api.deleteUser,
    onSuccess: () => {
      setPendingConfirm(null)
      invalidateAdmin(qc)
      toast({ title: "用户已删除" })
    },
    onError: (e) => toast({ title: "删除失败", description: errorMessage(e) }),
  })
  return (
    <div className="space-y-4" data-lanqin-i18n-ignore>
      {!loading && !failed && (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Stat icon={<Users />} label={uiText("用户总数")} value={uiText("{0}", [users.length])} />
          <Stat
            icon={<CheckCircle2 />}
            label={uiText("正常用户")}
            value={uiText("{0}", [users.filter((item) => !item.disabled).length])}
          />
          <Stat
            icon={<Circle />}
            label={uiText("已停用用户")}
            value={uiText("{0}", [users.filter((item) => item.disabled).length])}
          />
          <Stat
            icon={<ShieldCheck />}
            label={uiText("双因素认证已启用")}
            value={uiText("{0}", [users.filter((item) => item.twoFactorEnabled).length])}
          />
        </div>
      )}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <CardTitle>{uiText("用户管理")}</CardTitle>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={onRefresh} disabled={refreshing}>
                <RefreshCcw className={cn("mr-2 h-4 w-4", refreshing && "animate-spin")} />
                {refreshing ? uiText("刷新中...") : uiText("刷新")}
              </Button>
              {canCreate && <CreateUserDialog permissionGroups={permissionGroups} />}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4" aria-busy={refreshing}>
          {loading ? (
            <div role="status">
              <Empty text={uiText("正在加载用户...")} />
            </div>
          ) : failed ? (
            <div role="alert">
              <Empty text={uiText("无法加载用户列表，请刷新重试")} />
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-3 xl:flex-row">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={uiText("搜索用户、邮箱、显示名称或 ID")}
                    aria-label={uiText("搜索用户、邮箱、显示名称或 ID")}
                    className="pl-9"
                  />
                </div>
                <Select value={roleFilter} onValueChange={setRoleFilter}>
                  <SelectTrigger className="xl:w-36" aria-label={uiText("身份")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{uiText("全部角色")}</SelectItem>
                    <SelectItem value="admin">{uiText("超级管理员")}</SelectItem>
                    <SelectItem value="user">{uiText("普通用户")}</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="xl:w-36" aria-label={uiText("状态")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{uiText("全部状态")}</SelectItem>
                    <SelectItem value="active">{uiText("正常")}</SelectItem>
                    <SelectItem value="disabled">{uiText("停用")}</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={securityFilter} onValueChange={setSecurityFilter}>
                  <SelectTrigger className="xl:w-48" aria-label={uiText("双因素认证")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{uiText("全部双因素认证状态")}</SelectItem>
                    <SelectItem value="enabled">{uiText("已启用")}</SelectItem>
                    <SelectItem value="disabled">{uiText("未启用")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="text-sm text-muted-foreground" role="status">
                {uiText("显示 {0} / {1} 位用户", [filteredUsers.length, users.length])}
              </div>
              <div className="space-y-3 md:hidden">
                {filteredUsers.map((user) => (
                  <div key={user.id} className="rounded-lg border p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Button
                          variant="link"
                          className="h-auto max-w-full justify-start p-0 text-left"
                          onClick={(event) => {
                            detailTrigger.current = event.currentTarget
                            setDetailUserId(user.id)
                          }}
                          aria-label={uiText("查看用户详情：{0}", [user.displayName || user.email])}
                        >
                          <span className="truncate">{user.displayName || user.email}</span>
                        </Button>
                        <div className="truncate text-xs text-muted-foreground">{user.email}</div>
                      </div>
                      <UserActions
                        user={user}
                        permissionGroups={permissionGroups}
                        onDelete={
                          canDelete
                            ? () =>
                                setPendingConfirm({
                                  title: "删除用户？",
                                  description: uiMessage("将删除 {0} 及其关联数据。", [user.email]),
                                  confirmText: "删除用户",
                                  onConfirm: () => remove.mutate(user.id),
                                })
                            : undefined
                        }
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <RoleBadge user={user} />
                      <Badge variant={user.disabled ? "secondary" : "default"}>
                        {user.disabled ? uiText("停用") : uiText("正常")}
                      </Badge>
                      <UserSecurityBadge user={user} />
                    </div>
                    <div className="mt-3">
                      <UserPermissionGroupsCell user={user} />
                    </div>
                    <div className="mt-3">
                      <UserMailboxCell user={user} />
                    </div>
                    <div className="mt-3 text-xs text-muted-foreground">
                      {uiText("创建时间：{0}", [formatDateTime(user.createdAt)])}
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden w-0 min-w-full md:block">
                <Table className="[&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{uiText("用户")}</TableHead>
                      <TableHead>{uiText("身份")}</TableHead>
                      <TableHead>{uiText("权限组")}</TableHead>
                      <TableHead>{uiText("邮箱")}</TableHead>
                      <TableHead>{uiText("状态")}</TableHead>
                      <TableHead>{uiText("双因素认证")}</TableHead>
                      <TableHead>{uiText("创建时间")}</TableHead>
                      <TableHead className="sticky right-0 z-10 w-40 bg-background text-right">
                        {uiText("操作")}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredUsers.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell>
                          <Button
                            variant="link"
                            className="h-auto max-w-64 justify-start p-0 text-left"
                            onClick={(event) => {
                              detailTrigger.current = event.currentTarget
                              setDetailUserId(user.id)
                            }}
                            aria-label={uiText("查看用户详情：{0}", [
                              user.displayName || user.email,
                            ])}
                          >
                            <span className="truncate">{user.displayName || user.email}</span>
                          </Button>
                          <div className="text-xs text-muted-foreground">{user.email}</div>
                        </TableCell>
                        <TableCell>
                          <RoleBadge user={user} />
                        </TableCell>
                        <TableCell>
                          <UserPermissionGroupsCell user={user} />
                        </TableCell>
                        <TableCell>
                          <UserMailboxCell user={user} />
                        </TableCell>
                        <TableCell>
                          <Badge variant={user.disabled ? "secondary" : "default"}>
                            {user.disabled ? uiText("停用") : uiText("正常")}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <UserSecurityBadge user={user} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDateTime(user.createdAt)}
                        </TableCell>
                        <TableCell className="sticky right-0 bg-background">
                          <UserActions
                            user={user}
                            permissionGroups={permissionGroups}
                            onDelete={
                              canDelete
                                ? () =>
                                    setPendingConfirm({
                                      title: "删除用户？",
                                      description: uiMessage("将删除 {0} 及其关联数据。", [
                                        user.email,
                                      ]),
                                      confirmText: "删除用户",
                                      onConfirm: () => remove.mutate(user.id),
                                    })
                                : undefined
                            }
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {filteredUsers.length === 0 && (
                <Empty text={uiText(users.length === 0 ? "暂无用户" : "没有匹配的用户")} />
              )}
            </>
          )}
        </CardContent>
        <ConfirmDialog
          open={!!pendingConfirm}
          title={pendingConfirm?.title || ""}
          description={pendingConfirm?.description}
          confirmText={pendingConfirm?.confirmText || uiText("删除")}
          destructive
          pending={remove.isPending}
          onOpenChange={(open) => {
            if (!open) setPendingConfirm(null)
          }}
          onConfirm={() => pendingConfirm?.onConfirm()}
        />
      </Card>
      {detailUser && !loading && !failed && (
        <UserDetailsDialog
          user={detailUser}
          onClose={() => setDetailUserId(null)}
          onRestoreFocus={() => detailTrigger.current?.focus()}
        />
      )}
    </div>
  )
}

function PermissionGroupsSection({
  groups,
  catalog,
}: {
  groups: PermissionGroup[]
  catalog: PermissionInfo[]
}) {
  useUiLanguage()

  const me = useMe()
  const user = me.data?.user
  const qc = useQueryClient()
  const { toast } = useToast()
  const [query, setQuery] = React.useState("")
  const [editing, setEditing] = React.useState<PermissionGroup | null>(null)
  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null)
  const canCreate = hasPermission(user, "admin.permission_groups.create")
  const canUpdate = hasPermission(user, "admin.permission_groups.update")
  const canDelete = hasPermission(user, "admin.permission_groups.delete")
  const remove = useMutation({
    mutationFn: api.deletePermissionGroup,
    onSuccess: () => {
      setPendingConfirm(null)
      invalidateAdmin(qc)
      toast({ title: "权限组已删除" })
    },
    onError: (e) => toast({ title: "删除失败", description: errorMessage(e) }),
  })
  const filtered = groups.filter((group) => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return true
    return [group.name, group.description, ...group.permissions].some((value) =>
      value.toLowerCase().includes(keyword)
    )
  })
  const isEditable = (group: PermissionGroup) => group.id !== "pg_super_admin"
  const isDeletable = (group: PermissionGroup) => !group.system && group.userCount === 0
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle>{uiText("权限组管理")}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {uiText(
                "注册用户默认继承“普通用户”系统组；编辑该组并取消“发送邮件”即可统一设为只收不发。"
              )}
            </p>
          </div>
          {canCreate && <PermissionGroupDialog catalog={catalog} />}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={uiText("搜索权限组、说明或权限键")}
            className="pl-9"
          />
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {filtered.map((group) => (
            <div key={group.id} className="rounded-lg border p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="font-medium">
                      {group.id === "pg_super_admin" || group.id === "pg_regular_user"
                        ? uiText(group.name)
                        : group.name}
                    </div>
                    {group.system && <Badge variant="outline">{uiText("系统组")}</Badge>}
                    {!group.system && <Badge variant="secondary">{uiText("自定义")}</Badge>}
                    <Badge variant="outline">{uiText("{0} 人", [group.userCount])}</Badge>
                  </div>
                  <div className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {group.system
                      ? uiText(group.description)
                      : group.description || uiText("未填写说明")}
                  </div>
                </div>
                {(canUpdate || canDelete) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        disabled={!isEditable(group) || !canUpdate}
                        onSelect={() => setEditing(group)}
                      >
                        {uiText("编辑权限组")}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-destructive"
                        disabled={!isDeletable(group) || !canDelete}
                        onSelect={() =>
                          setPendingConfirm({
                            title: "删除权限组？",
                            description: uiMessage("{0} 删除后不能再分配给用户。", [group.name]),
                            confirmText: "删除权限组",
                            onConfirm: () => remove.mutate(group.id),
                          })
                        }
                      >
                        {uiText("删除权限组")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
              <PermissionBadges permissions={group.permissions} catalog={catalog} />
              <PermissionLimitBadges limits={group.limits} />
            </div>
          ))}
        </div>
        {filtered.length === 0 && <Empty text={uiText("暂无匹配的权限组")} />}
      </CardContent>
      {editing && (
        <PermissionGroupDialog
          group={editing}
          catalog={catalog}
          open={!!editing}
          onOpenChange={(open) => {
            if (!open) setEditing(null)
          }}
        />
      )}
      <ConfirmDialog
        open={!!pendingConfirm}
        title={pendingConfirm?.title || ""}
        description={pendingConfirm?.description}
        confirmText={pendingConfirm?.confirmText || uiText("删除")}
        destructive
        pending={remove.isPending}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </Card>
  )
}

function PermissionGroupDialog({
  group,
  catalog,
  open,
  onOpenChange,
}: {
  group?: PermissionGroup
  catalog: PermissionInfo[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const [internalOpen, setInternalOpen] = React.useState(false)
  const dialogOpen = open ?? internalOpen
  const setDialogOpen = onOpenChange ?? setInternalOpen
  const defaultLimitsQuery = useQuery({
    queryKey: ["admin", "permission-limits", "defaults"],
    queryFn: api.defaultPermissionLimits,
    enabled: dialogOpen,
  })
  const defaultLimits = defaultLimitsQuery.data || defaultPermissionLimits
  const [permissions, setPermissions] = React.useState<PermissionKey[]>(group?.permissions || [])
  const [limits, setLimits] = React.useState<PermissionLimits>(
    group?.limits || defaultPermissionLimits
  )
  React.useEffect(() => {
    if (dialogOpen) {
      setPermissions(group?.permissions || [])
      setLimits(group?.limits || defaultLimits)
    }
  }, [defaultLimits, dialogOpen, group])
  const mutation = useMutation({
    mutationFn: (form: FormData) => {
      const payload = {
        name: String(form.get("name") || ""),
        description: String(form.get("description") || ""),
        permissions,
        limits,
      }
      return group
        ? api.updatePermissionGroup(group.id, payload)
        : api.createPermissionGroup(payload)
    },
    onSuccess: () => {
      invalidateAdmin(qc)
      setDialogOpen(false)
      toast({ title: group ? "权限组已更新" : "权限组已创建" })
    },
    onError: (e) => toast({ title: group ? "更新失败" : "创建失败", description: errorMessage(e) }),
  })
  const trigger = group ? null : (
    <DialogTrigger asChild>
      <Button size="sm">
        <Plus className="h-4 w-4" />
        {uiText("权限组")}
      </Button>
    </DialogTrigger>
  )
  return (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      {trigger}
      <DialogContent className="max-h-[86vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{group ? uiText("编辑权限组") : uiText("创建权限组")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate(new FormData(event.currentTarget))
          }}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Field
              name="name"
              label={uiText("名称")}
              defaultValue={group?.name || ""}
              placeholder={uiText("例如：客服主管")}
            />
            <Field
              name="description"
              label={uiText("说明")}
              defaultValue={group?.description || ""}
              required={false}
            />
          </div>
          <PermissionLimitEditor value={limits} onChange={setLimits} />
          <PermissionPicker catalog={catalog} value={permissions} onChange={setPermissions} />
          <DialogFooter>
            <Button disabled={mutation.isPending}>
              {mutation.isPending ? uiText("保存中...") : uiText("保存")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PermissionPicker({
  catalog,
  value,
  onChange,
}: {
  catalog: PermissionInfo[]
  value: PermissionKey[]
  onChange: (value: PermissionKey[]) => void
}) {
  useUiLanguage()

  const grouped = groupPermissionCatalog(catalog)
  function toggle(permission: PermissionKey, checked: boolean) {
    onChange(
      checked
        ? Array.from(new Set([...value, permission]))
        : value.filter((item) => item !== permission)
    )
  }
  function toggleCategory(items: PermissionInfo[], checked: boolean) {
    const keys = items.map((item) => item.key)
    onChange(
      checked
        ? Array.from(new Set([...value, ...keys]))
        : value.filter((item) => !keys.includes(item))
    )
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Label>{uiText("菜单与操作权限")}</Label>
        <Badge variant="outline">{uiText("{0} 项", [value.length])}</Badge>
      </div>
      <div className="space-y-3">
        {grouped.map(({ category, items }) => {
          const allChecked = items.every((item) => value.includes(item.key))
          return (
            <div key={items[0]?.key || category} className="rounded-lg border">
              <div className="flex items-center justify-between gap-3 border-b px-3 py-2">
                <label className="flex items-center gap-2 font-medium">
                  <Checkbox
                    checked={allChecked}
                    onCheckedChange={(next) => toggleCategory(items, next === true)}
                  />
                  {uiText(category)}
                </label>
                <span className="text-xs text-muted-foreground">
                  {uiText("{0}", [items.filter((item) => value.includes(item.key)).length])}/
                  {uiText("{0}", [items.length])}
                </span>
              </div>
              <div className="grid gap-2 p-3 md:grid-cols-2">
                {items.map((item) => (
                  <label
                    key={item.key}
                    className="flex min-h-16 items-start gap-3 rounded-md border px-3 py-2"
                  >
                    <Checkbox
                      checked={value.includes(item.key)}
                      onCheckedChange={(next) => toggle(item.key, next === true)}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{uiText(item.label)}</span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">
                        {uiText(item.description)}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function PermissionLimitEditor({
  value,
  onChange,
}: {
  value: PermissionLimits
  onChange: (value: PermissionLimits) => void
}) {
  useUiLanguage()

  function update(key: keyof PermissionLimits, raw: string) {
    const next = Number(raw)
    onChange({ ...value, [key]: Number.isFinite(next) && next > 0 ? Math.floor(next) : 0 })
  }
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <Label>{uiText("账号配额")}</Label>
        <span className="text-xs text-muted-foreground">{uiText("填 0 表示不限制")}</span>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-2">
          <Label>{uiText("附件上限 MB")}</Label>
          <Input
            type="number"
            min={0}
            value={value.maxAttachmentMb}
            onChange={(event) => update("maxAttachmentMb", event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label>{uiText("SMTP 每日收件人数")}</Label>
          <Input
            type="number"
            min={0}
            value={value.smtpDailyLimit}
            onChange={(event) => update("smtpDailyLimit", event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label>{uiText("SMTP 每分钟封数")}</Label>
          <Input
            type="number"
            min={0}
            value={value.smtpMinuteLimit}
            onChange={(event) => update("smtpMinuteLimit", event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label>{uiText("IMAP 每分钟命令数")}</Label>
          <Input
            type="number"
            min={0}
            value={value.imapMinuteLimit}
            onChange={(event) => update("imapMinuteLimit", event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label>{uiText("POP3 每分钟命令数")}</Label>
          <Input
            type="number"
            min={0}
            value={value.pop3MinuteLimit}
            onChange={(event) => update("pop3MinuteLimit", event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <Label>{uiText("邮箱数量上限")}</Label>
            <Badge variant="outline">{uiText("按当前拥有邮箱数计算")}</Badge>
          </div>
          <Input
            type="number"
            min={0}
            value={value.maxMailboxes}
            onChange={(event) => update("maxMailboxes", event.target.value)}
          />
          <Badge variant="outline">{uiText("删除邮箱会释放总额度")}</Badge>
        </div>
        <div className="space-y-2">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <Label>{uiText("每日新建邮箱上限")}</Label>
            <span className="text-xs text-muted-foreground">{uiText("滚动 24 小时")}</span>
          </div>
          <Input
            type="number"
            min={0}
            value={value.maxMailboxesPerDay}
            onChange={(event) => update("maxMailboxesPerDay", event.target.value)}
          />
          <span className="block text-xs text-muted-foreground">
            {uiText("额度不累积，与数量上限同时生效")}
          </span>
        </div>
      </div>
    </div>
  )
}

function PermissionBadges({
  permissions,
  catalog,
}: {
  permissions: PermissionKey[]
  catalog: PermissionInfo[]
}) {
  useUiLanguage()

  const labelByKey = new Map(catalog.map((item) => [item.key, item.label]))
  if (permissions.length === 0)
    return <div className="mt-3 text-sm text-muted-foreground">{uiText("无后台权限")}</div>
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {permissions.slice(0, 10).map((permission) => (
        <Badge key={permission} variant="outline" className="font-normal">
          {uiText(labelByKey.get(permission) || permission)}
        </Badge>
      ))}
      {permissions.length > 10 && (
        <Badge variant="secondary">+{uiText("{0}", [permissions.length - 10])}</Badge>
      )}
    </div>
  )
}

function PermissionLimitBadges({ limits }: { limits?: PermissionLimits }) {
  useUiLanguage()

  const defaultLimitsQuery = useQuery({
    queryKey: ["admin", "permission-limits", "defaults"],
    queryFn: api.defaultPermissionLimits,
  })
  const value = limits || defaultLimitsQuery.data || defaultPermissionLimits
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      <Badge variant="secondary" className="font-normal">
        {uiText("附件 {0}", [limitText(value.maxAttachmentMb, "MB")])}
      </Badge>
      <Badge variant="secondary" className="font-normal">
        {uiText("SMTP 每日 {0}", [limitText(value.smtpDailyLimit, uiText("人"))])}
      </Badge>
      <Badge variant="secondary" className="font-normal">
        {uiText("SMTP 每分钟 {0}", [limitText(value.smtpMinuteLimit, uiText("封"))])}
      </Badge>
      <Badge variant="secondary" className="font-normal">
        {uiText("IMAP 每分钟 {0}", [limitText(value.imapMinuteLimit, uiText("次"))])}
      </Badge>
      <Badge variant="secondary" className="font-normal">
        {uiText("POP3 每分钟 {0}", [limitText(value.pop3MinuteLimit, uiText("次"))])}
      </Badge>
      <Badge variant="secondary" className="font-normal">
        {uiText("邮箱数量 {0}", [limitText(value.maxMailboxes, uiText("个"))])}
      </Badge>
      <Badge variant="secondary" className="font-normal">
        {uiText("每日新建 {0}", [limitText(value.maxMailboxesPerDay, uiText("个"))])}
      </Badge>
    </div>
  )
}

function DomainsSection({ domains }: { domains: Domain[] }) {
  useUiLanguage()

  const me = useMe()
  const user = me.data?.user
  const qc = useQueryClient()
  const { toast } = useToast()
  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null)
  const canCreate = hasPermission(user, "admin.domains.create")
  const canUpdate = hasPermission(user, "admin.domains.update")
  const canDelete = hasPermission(user, "admin.domains.delete")
  const canViewDNS = hasPermission(user, "admin.dns.view")
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.updateDomain(id, { status }),
    onSuccess: () => {
      invalidateAdmin(qc)
      toast({ title: "域名已更新" })
    },
    onError: (e) => toast({ title: "更新失败", description: errorMessage(e) }),
  })
  const remove = useMutation({
    mutationFn: api.deleteDomain,
    onSuccess: () => {
      setPendingConfirm(null)
      invalidateAdmin(qc)
      toast({ title: "域名已删除" })
    },
    onError: (e) => toast({ title: "删除失败", description: errorMessage(e) }),
  })
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <CardTitle>{uiText("域名管理")}</CardTitle>
          {canCreate && <CreateDomainDialog />}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {domains.map((domain) => (
          <div
            key={domain.id}
            className="flex flex-col gap-3 rounded-lg border p-4 md:flex-row md:items-center md:justify-between"
          >
            <div>
              <div className="font-medium">{domain.name}</div>
              <div className="text-xs text-muted-foreground">
                {uiText("选择器：")}
                {domain.dkimSelector}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={domain.status === "active" ? "default" : "secondary"}>
                {domain.status === "active" ? uiText("启用") : uiText("停用")}
              </Badge>
              <Badge variant={domain.dnsStatus === "ok" ? "default" : "secondary"}>
                {dnsStatusLabel(domain.dnsStatus)}
              </Badge>
              {canViewDNS && <DomainDNSDialog domain={domain} />}
              {user?.role === "admin" && canUpdate && (
                <DomainCollectionDialog domainId={domain.id} domainName={domain.name} />
              )}
              {canUpdate && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    update.mutate({
                      id: domain.id,
                      status: domain.status === "active" ? "disabled" : "active",
                    })
                  }
                >
                  {domain.status === "active" ? uiText("停用") : uiText("启用")}
                </Button>
              )}
              {canDelete && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setPendingConfirm({
                      title: "删除域名？",
                      description: uiMessage("将删除 {0}，相关邮箱、别名和邮件也可能受影响。", [
                        domain.name,
                      ]),
                      confirmText: "删除域名",
                      onConfirm: () => remove.mutate(domain.id),
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                  {uiText("删除")}
                </Button>
              )}
            </div>
          </div>
        ))}
        {domains.length === 0 && <Empty text={uiText("暂无域名")} />}
      </CardContent>
      <ConfirmDialog
        open={!!pendingConfirm}
        title={pendingConfirm?.title || ""}
        description={pendingConfirm?.description}
        confirmText={pendingConfirm?.confirmText || uiText("删除")}
        destructive
        pending={remove.isPending}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </Card>
  )
}

function DomainDNSDialog({ domain }: { domain: Domain }) {
  useUiLanguage()

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          DNS
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[86vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{domain.name} DNS</DialogTitle>
        </DialogHeader>
        <DNSPanel domain={domain} embedded />
      </DialogContent>
    </Dialog>
  )
}

function MailboxesSection({
  mailboxes,
  users,
  domains,
}: {
  mailboxes: MailboxType[]
  users: AdminUser[]
  domains: Domain[]
}) {
  useUiLanguage()

  const me = useMe()
  const user = me.data?.user
  const qc = useQueryClient()
  const { toast } = useToast()
  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null)
  const canCreate = hasPermission(user, "admin.mailboxes.create")
  const canUpdate = hasPermission(user, "admin.mailboxes.update")
  const canDelete = hasPermission(user, "admin.mailboxes.delete")
  const remove = useMutation({
    mutationFn: api.deleteMailbox,
    onSuccess: () => {
      setPendingConfirm(null)
      invalidateAdmin(qc)
      toast({ title: "邮箱已删除" })
    },
    onError: (e) => toast({ title: "删除失败", description: errorMessage(e) }),
  })
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <CardTitle>{uiText("邮箱账号管理")}</CardTitle>
          {canCreate && <CreateMailboxDialog domains={domains} users={users} />}
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-3 md:hidden">
          {mailboxes.map((mailbox) => (
            <div key={mailbox.id} className="rounded-lg border p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{mailbox.address}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {mailbox.userEmail || mailbox.userId}
                  </div>
                </div>
                <MailboxActions
                  mailbox={mailbox}
                  users={users}
                  canUpdate={canUpdate}
                  onDelete={
                    canDelete
                      ? () =>
                          setPendingConfirm({
                            title: "删除邮箱？",
                            description: uiMessage("将删除 {0} 和其中邮件。", [mailbox.address]),
                            confirmText: "删除邮箱",
                            onConfirm: () => remove.mutate(mailbox.id),
                          })
                      : undefined
                  }
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge variant={mailbox.status === "active" ? "default" : "secondary"}>
                  {mailbox.status === "active" ? uiText("启用") : uiText("停用")}
                </Badge>
                <Badge variant="outline">{uiText("{0}", [mailbox.quotaMb])} MB</Badge>
                <Badge variant="outline">{mailbox.displayName || uiText("未命名")}</Badge>
              </div>
            </div>
          ))}
        </div>
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{uiText("地址")}</TableHead>
                <TableHead>{uiText("归属用户")}</TableHead>
                <TableHead>{uiText("名称")}</TableHead>
                <TableHead>{uiText("配额")}</TableHead>
                <TableHead>{uiText("状态")}</TableHead>
                <TableHead className="w-16"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {mailboxes.map((mailbox) => (
                <TableRow key={mailbox.id}>
                  <TableCell className="font-medium">{mailbox.address}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {mailbox.userEmail || mailbox.userId}
                  </TableCell>
                  <TableCell>{mailbox.displayName}</TableCell>
                  <TableCell>{uiText("{0}", [mailbox.quotaMb])} MB</TableCell>
                  <TableCell>
                    <Badge variant={mailbox.status === "active" ? "default" : "secondary"}>
                      {mailbox.status === "active" ? uiText("启用") : uiText("停用")}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <MailboxActions
                      mailbox={mailbox}
                      users={users}
                      canUpdate={canUpdate}
                      onDelete={
                        canDelete
                          ? () =>
                              setPendingConfirm({
                                title: "删除邮箱？",
                                description: uiMessage("将删除 {0} 和其中邮件。", [
                                  mailbox.address,
                                ]),
                                confirmText: "删除邮箱",
                                onConfirm: () => remove.mutate(mailbox.id),
                              })
                          : undefined
                      }
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {mailboxes.length === 0 && <Empty text={uiText("暂无邮箱账号")} />}
      </CardContent>
      <ConfirmDialog
        open={!!pendingConfirm}
        title={pendingConfirm?.title || ""}
        description={pendingConfirm?.description}
        confirmText={pendingConfirm?.confirmText || uiText("删除")}
        destructive
        pending={remove.isPending}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </Card>
  )
}

function AliasesSection({ aliases, domains }: { aliases: Alias[]; domains: Domain[] }) {
  useUiLanguage()

  const me = useMe()
  const user = me.data?.user
  const qc = useQueryClient()
  const { toast } = useToast()
  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null)
  const canCreate = hasPermission(user, "admin.aliases.create")
  const canUpdate = hasPermission(user, "admin.aliases.update")
  const canDelete = hasPermission(user, "admin.aliases.delete")
  const update = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string
      payload: { source: string; destination: string; enabled: boolean }
    }) => api.updateAlias(id, payload),
    onSuccess: () => {
      invalidateAdmin(qc)
      toast({ title: "别名已更新" })
    },
    onError: (e) => toast({ title: "更新失败", description: errorMessage(e) }),
  })
  const remove = useMutation({
    mutationFn: api.deleteAlias,
    onSuccess: () => {
      setPendingConfirm(null)
      invalidateAdmin(qc)
      toast({ title: "别名已删除" })
    },
    onError: (e) => toast({ title: "删除失败", description: errorMessage(e) }),
  })
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle>{uiText("地址别名投递")}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {uiText(
                "将某个收件地址投递到目标邮箱；用户收件后的自动转发请在“个人设置 → 收件规则”中配置。"
              )}
            </p>
          </div>
          {canCreate && <CreateAliasDialog domains={domains} />}
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-3 md:hidden">
          {aliases.map((alias) => (
            <div key={alias.id} className="rounded-lg border p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{alias.source}</div>
                  <div className="truncate text-xs text-muted-foreground">{alias.destination}</div>
                </div>
                <AliasActions
                  alias={alias}
                  onToggle={
                    canUpdate
                      ? () =>
                          update.mutate({
                            id: alias.id,
                            payload: {
                              source: alias.source,
                              destination: alias.destination,
                              enabled: !alias.enabled,
                            },
                          })
                      : undefined
                  }
                  onDelete={
                    canDelete
                      ? () =>
                          setPendingConfirm({
                            title: "删除别名？",
                            description: uiMessage("{0} 将不再转发到 {1}。", [
                              alias.source,
                              alias.destination,
                            ]),
                            confirmText: "删除别名",
                            onConfirm: () => remove.mutate(alias.id),
                          })
                      : undefined
                  }
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge variant={alias.enabled ? "default" : "secondary"}>
                  {alias.enabled ? uiText("启用") : uiText("停用")}
                </Badge>
                <Badge variant="outline">
                  {domains.find((d) => d.id === alias.domainId)?.name || alias.domainId}
                </Badge>
              </div>
            </div>
          ))}
        </div>
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{uiText("来源")}</TableHead>
                <TableHead>{uiText("目标")}</TableHead>
                <TableHead>{uiText("域名")}</TableHead>
                <TableHead>{uiText("状态")}</TableHead>
                <TableHead className="w-16"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {aliases.map((alias) => (
                <TableRow key={alias.id}>
                  <TableCell className="font-medium">{alias.source}</TableCell>
                  <TableCell>{alias.destination}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {domains.find((d) => d.id === alias.domainId)?.name || alias.domainId}
                  </TableCell>
                  <TableCell>
                    <Badge variant={alias.enabled ? "default" : "secondary"}>
                      {alias.enabled ? uiText("启用") : uiText("停用")}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <AliasActions
                      alias={alias}
                      onToggle={
                        canUpdate
                          ? () =>
                              update.mutate({
                                id: alias.id,
                                payload: {
                                  source: alias.source,
                                  destination: alias.destination,
                                  enabled: !alias.enabled,
                                },
                              })
                          : undefined
                      }
                      onDelete={
                        canDelete
                          ? () =>
                              setPendingConfirm({
                                title: "删除别名？",
                                description: uiMessage("{0} 将不再转发到 {1}。", [
                                  alias.source,
                                  alias.destination,
                                ]),
                                confirmText: "删除别名",
                                onConfirm: () => remove.mutate(alias.id),
                              })
                          : undefined
                      }
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {aliases.length === 0 && <Empty text={uiText("暂无别名转发")} />}
      </CardContent>
      <ConfirmDialog
        open={!!pendingConfirm}
        title={pendingConfirm?.title || ""}
        description={pendingConfirm?.description}
        confirmText={pendingConfirm?.confirmText || uiText("删除")}
        destructive
        pending={remove.isPending}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </Card>
  )
}

function AdminMessagesSection({ mailboxes }: { mailboxes: MailboxType[] }) {
  useUiLanguage()

  const qc = useQueryClient()
  const [refreshing, setRefreshing] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [mailboxId, setMailboxId] = React.useState("all")
  const [folder, setFolder] = React.useState("all")
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const messages = useInfiniteQuery({
    queryKey: ["admin", "messages", mailboxId, folder, query],
    queryFn: ({ pageParam }) =>
      api.adminMessages({
        mailboxId: mailboxId === "all" ? "" : mailboxId,
        folder: folder === "all" ? "" : folder,
        q: query,
        cursor: typeof pageParam === "string" ? pageParam : "",
      }),
    initialPageParam: "",
    getNextPageParam: (lastPage) => lastPage.nextCursor || undefined,
  })
  const detail = useQuery({
    queryKey: ["admin", "message", selectedId],
    queryFn: () => api.adminMessage(selectedId!),
    enabled: !!selectedId,
  })
  const items = messages.data?.pages.flatMap((page) => page.items || []) || []
  async function refresh() {
    if (refreshing) return
    setRefreshing(true)
    try {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin", "messages"] }),
        new Promise((resolve) => window.setTimeout(resolve, 500)),
      ])
    } finally {
      setRefreshing(false)
    }
  }
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <CardTitle>{uiText("全部邮件")}</CardTitle>
          <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={refreshing}>
            <RefreshCcw className={cn("h-4 w-4", refreshing && "animate-spin")} />
            {refreshing ? uiText("刷新中...") : uiText("刷新")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-3 xl:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={uiText("搜索主题、发件人、收件人、邮箱")}
              className="pl-9"
            />
          </div>
          <Select value={mailboxId} onValueChange={setMailboxId}>
            <SelectTrigger className="xl:w-72">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{uiText("全部邮箱")}</SelectItem>
              <SelectItem value="unregistered">{uiText("未注册收件")}</SelectItem>
              {mailboxes.map((mailbox) => (
                <SelectItem key={mailbox.id} value={mailbox.id}>
                  {mailbox.address}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={folder} onValueChange={setFolder}>
            <SelectTrigger className="xl:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{uiText("全部文件夹")}</SelectItem>
              <SelectItem value="Inbox">{uiText("收件箱")}</SelectItem>
              <SelectItem value="Sent">{uiText("已发送")}</SelectItem>
              <SelectItem value="Archive">{uiText("归档")}</SelectItem>
              <SelectItem value="Spam">{uiText("垃圾邮件")}</SelectItem>
              <SelectItem value="Trash">{uiText("回收站")}</SelectItem>
              <SelectItem value="Unregistered">{uiText("未注册收件")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-3 md:hidden">
          {items.map((message) => (
            <div key={message.id} className="rounded-lg border p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{message.subject}</div>
                  <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                    {message.snippet}
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setSelectedId(message.id)}>
                  {uiText("查看")}
                </Button>
              </div>
              <div className="mt-3 space-y-2 text-sm">
                <div className="truncate text-muted-foreground">
                  {uiText("邮箱：{0}", [message.mailboxAddress || message.recipientAddress || "-"])}
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <MailSenderAvatar
                    name={adminSenderDisplayName(message)}
                    address={message.from}
                    brand={message.senderBrand}
                    icon={message.senderIcon}
                    remote={message.senderIconRemote}
                    size="small"
                  />
                  <span className="truncate">
                    {uiText("发件人：{0}", [adminSenderDisplayName(message)])}
                  </span>
                </div>
                <div className="truncate text-muted-foreground">
                  {uiText("收件人：{0}", [
                    message.recipientAddress || message.to?.join(", ") || "",
                  ])}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge variant="secondary">{folderName(message.folder)}</Badge>
                <Badge variant="outline">{formatDate(message.receivedAt)}</Badge>
              </div>
            </div>
          ))}
        </div>
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{uiText("邮件")}</TableHead>
                <TableHead>{uiText("邮箱")}</TableHead>
                <TableHead>{uiText("发件人")}</TableHead>
                <TableHead>{uiText("收件人")}</TableHead>
                <TableHead>{uiText("文件夹")}</TableHead>
                <TableHead>{uiText("时间")}</TableHead>
                <TableHead className="w-20"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((message) => (
                <TableRow key={message.id}>
                  <TableCell className="max-w-[360px]">
                    <div className="truncate font-medium">{message.subject}</div>
                    <div className="truncate text-xs text-muted-foreground">{message.snippet}</div>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">
                      {message.mailboxAddress || message.recipientAddress || "-"}
                    </div>
                    {message.ownerEmail && (
                      <div className="text-xs text-muted-foreground">{message.ownerEmail}</div>
                    )}
                  </TableCell>
                  <TableCell className="max-w-[220px] truncate" title={adminSenderTitle(message)}>
                    <div className="flex items-center gap-2">
                      <MailSenderAvatar
                        name={adminSenderDisplayName(message)}
                        address={message.from}
                        brand={message.senderBrand}
                        icon={message.senderIcon}
                        remote={message.senderIconRemote}
                        size="small"
                      />
                      <span className="truncate">{adminSenderDisplayName(message)}</span>
                    </div>
                  </TableCell>
                  <TableCell className="max-w-[220px] truncate">
                    {message.recipientAddress || message.to?.join(", ") || ""}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{folderName(message.folder)}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(message.receivedAt)}
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="sm" onClick={() => setSelectedId(message.id)}>
                      {uiText("查看")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {messages.isLoading && <Empty text={uiText("加载中...")} />}
        {!messages.isLoading && items.length === 0 && <Empty text={uiText("暂无邮件")} />}
        {!messages.isLoading && messages.hasNextPage && (
          <div className="flex justify-center">
            <Button
              variant="outline"
              size="sm"
              disabled={messages.isFetchingNextPage}
              onClick={() => messages.fetchNextPage()}
            >
              {messages.isFetchingNextPage ? uiText("加载中...") : uiText("加载更多")}
            </Button>
          </div>
        )}
      </CardContent>
      <AdminMessageDialog
        message={detail.data}
        loading={detail.isLoading}
        open={!!selectedId}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null)
        }}
      />
    </Card>
  )
}

function AdminSendAuditSection({ mailboxes }: { mailboxes: MailboxType[] }) {
  useUiLanguage()

  const qc = useQueryClient()
  const [refreshing, setRefreshing] = React.useState(false)
  const [mailboxId, setMailboxId] = React.useState("all")
  const [event, setEvent] = React.useState("all")
  const [messageId, setMessageId] = React.useState("")
  const [from, setFrom] = React.useState("")
  const [to, setTo] = React.useState("")
  const audit = useInfiniteQuery({
    queryKey: ["admin", "send-audit", mailboxId, event, messageId, from, to],
    queryFn: ({ pageParam }) =>
      api.adminSendAudit({
        mailboxId: mailboxId === "all" ? "" : mailboxId,
        event: event === "all" ? "" : event,
        messageId: messageId.trim(),
        from,
        to,
        cursor: typeof pageParam === "string" ? pageParam : "",
      }),
    initialPageParam: "",
    getNextPageParam: (lastPage) => lastPage.nextCursor || undefined,
  })
  const items = audit.data?.pages.flatMap((page) => page.items || []) || []
  async function refresh() {
    if (refreshing) return
    setRefreshing(true)
    try {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin", "send-audit"] }),
        new Promise((resolve) => window.setTimeout(resolve, 500)),
      ])
    } finally {
      setRefreshing(false)
    }
  }
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5" />
            {uiText("发送审计")}
          </CardTitle>
          <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={refreshing}>
            <RefreshCcw className={cn("h-4 w-4", refreshing && "animate-spin")} />
            {refreshing ? uiText("刷新中...") : uiText("刷新")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_180px_180px_160px_160px]">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={messageId}
              onChange={(event) => setMessageId(event.target.value)}
              placeholder={uiText("Message-ID 或已发送邮件 ID")}
              className="pl-9"
            />
          </div>
          <Select value={mailboxId} onValueChange={setMailboxId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{uiText("全部邮箱")}</SelectItem>
              {mailboxes.map((mailbox) => (
                <SelectItem key={mailbox.id} value={mailbox.id}>
                  {mailbox.address}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={event} onValueChange={setEvent}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{uiText("全部事件")}</SelectItem>
              {sendAuditEvents.map((item) => (
                <SelectItem key={item} value={item}>
                  {uiText(sendAuditEventLabel(item))}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            aria-label={uiText("开始日期")}
          />
          <Input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            aria-label={uiText("结束日期")}
          />
        </div>
        <div className="space-y-3 md:hidden">
          {items.map((item) => (
            <div key={item.id} className="rounded-lg border p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium">{uiText(sendAuditEventLabel(item.event || ""))}</div>
                  <div className="mt-1 truncate text-xs text-muted-foreground">
                    {item.mailboxAddress || item.mailboxId || "-"}
                  </div>
                </div>
                <Badge variant={sendAuditBadgeVariant(item.event)}>
                  {uiText(sendAuditEventLabel(item.status || item.event || ""))}
                </Badge>
              </div>
              <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                <div className="truncate">
                  {uiText("收件人：{0}", [(item.recipients || []).join(", ") || "-"])}
                </div>
                <div className="truncate">
                  Message-ID：{item.messageId || item.sentMessageId || "-"}
                </div>
                {item.error && (
                  <div className="line-clamp-2 text-destructive">
                    {uiText("错误：{0}", [uiText(errorMessage(item.error))])}
                  </div>
                )}
              </div>
              <div className="mt-3 text-xs text-muted-foreground">{formatDate(item.createdAt)}</div>
            </div>
          ))}
        </div>
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{uiText("事件")}</TableHead>
                <TableHead>{uiText("邮箱")}</TableHead>
                <TableHead>{uiText("收件人")}</TableHead>
                <TableHead>Message-ID</TableHead>
                <TableHead>{uiText("错误")}</TableHead>
                <TableHead>{uiText("时间")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <Badge variant={sendAuditBadgeVariant(item.event)}>
                      {uiText(sendAuditEventLabel(item.event || ""))}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-[220px] truncate">
                    {item.mailboxAddress || item.mailboxId || "-"}
                  </TableCell>
                  <TableCell
                    className="max-w-[260px] truncate"
                    title={(item.recipients || []).join(", ")}
                  >
                    {(item.recipients || []).join(", ") || "-"}
                  </TableCell>
                  <TableCell
                    className="max-w-[240px] truncate"
                    title={item.messageId || item.sentMessageId || ""}
                  >
                    {item.messageId || item.sentMessageId || "-"}
                  </TableCell>
                  <TableCell
                    className="max-w-[260px] truncate text-destructive"
                    title={item.error ? uiText(errorMessage(item.error)) : ""}
                  >
                    {item.error ? uiText(errorMessage(item.error)) : "-"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDate(item.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {audit.isLoading && <Empty text={uiText("加载中...")} />}
        {!audit.isLoading && items.length === 0 && <Empty text={uiText("暂无发送审计")} />}
        {!audit.isLoading && audit.hasNextPage && (
          <div className="flex justify-center">
            <Button
              variant="outline"
              size="sm"
              disabled={audit.isFetchingNextPage}
              onClick={() => audit.fetchNextPage()}
            >
              {audit.isFetchingNextPage ? uiText("加载中...") : uiText("加载更多")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function AdminDeliveryQueueSection({
  items,
  canUpdate,
}: {
  items: import("@/lib/api-types").AdminDeliveryQueueItem[]
  canUpdate: boolean
}) {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const [type, setType] = React.useState("all")
  const [status, setStatus] = React.useState("failed")
  const filtered = items.filter(
    (item) =>
      (type === "all" || item.queueType === type) && (status === "all" || item.status === status)
  )
  const retry = useMutation({
    mutationFn: (item: import("@/lib/api-types").AdminDeliveryQueueItem) =>
      api.retryAdminDeliveryQueue(item.queueType, item.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "delivery-queue"] })
      toast({ title: "已重新加入队列" })
    },
    onError: (e) => toast({ title: "重试失败", description: errorMessage(e) }),
  })
  const cancel = useMutation({
    mutationFn: (item: import("@/lib/api-types").AdminDeliveryQueueItem) =>
      api.cancelAdminDeliveryQueue(item.queueType, item.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "delivery-queue"] })
      toast({ title: "任务已取消" })
    },
    onError: (e) => toast({ title: "取消失败", description: errorMessage(e) }),
  })
  const label = (value: string) =>
    (
      ({
        send: "发信",
        webhook: "状态 Webhook",
        telegram: "Telegram",
        pending: "待处理",
        failed: "失败",
        delivered: "已投递",
        canceled: "已取消",
      }) as Record<string, string>
    )[value] || value
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <CardTitle className="flex items-center gap-2">
            <RefreshCcw className="h-5 w-5" />
            {uiText("投递队列")}
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{uiText("全部类型")}</SelectItem>
                <SelectItem value="send">{uiText("发信")}</SelectItem>
                <SelectItem value="webhook">{uiText("状态 Webhook")}</SelectItem>
                <SelectItem value="telegram">Telegram</SelectItem>
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="w-[120px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{uiText("全部状态")}</SelectItem>
                <SelectItem value="pending">{uiText("待处理")}</SelectItem>
                <SelectItem value="failed">{uiText("失败")}</SelectItem>
                <SelectItem value="delivered">{uiText("已投递")}</SelectItem>
                <SelectItem value="canceled">{uiText("已取消")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-3 md:hidden">
          {filtered.map((item) => (
            <div key={`${item.queueType}:${item.id}`} className="rounded-lg border p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium">{uiText(label(item.queueType))}</div>
                  <div className="truncate text-xs text-muted-foreground">{item.id}</div>
                </div>
                <Badge variant={item.status === "failed" ? "destructive" : "secondary"}>
                  {uiText(label(item.status))}
                </Badge>
              </div>
              <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                <div>{uiText("尝试：{0}/{1}", [item.attemptCount, item.maxAttempts])}</div>
                <div>
                  {uiText("下次重试：{0}", [
                    item.nextAttemptAt ? formatDate(item.nextAttemptAt) : "-",
                  ])}
                </div>
                <div>{uiText("更新时间：{0}", [formatDate(item.updatedAt)])}</div>
                {item.lastError && (
                  <div className="line-clamp-2 text-destructive">
                    {uiText(errorMessage(item.lastError))}
                  </div>
                )}
              </div>
              <div className="mt-3 flex gap-2">
                {canUpdate && item.status === "failed" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => retry.mutate(item)}
                    disabled={retry.isPending}
                  >
                    {uiText("重试")}
                  </Button>
                )}
                {canUpdate && item.status !== "delivered" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => cancel.mutate(item)}
                    disabled={cancel.isPending}
                  >
                    {uiText("取消")}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{uiText("类型")}</TableHead>
                <TableHead>{uiText("任务 ID")}</TableHead>
                <TableHead>{uiText("状态")}</TableHead>
                <TableHead>{uiText("尝试")}</TableHead>
                <TableHead>{uiText("下次重试")}</TableHead>
                <TableHead>{uiText("错误")}</TableHead>
                <TableHead>{uiText("更新时间")}</TableHead>
                <TableHead className="text-right">{uiText("操作")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((item) => (
                <TableRow key={`${item.queueType}:${item.id}`}>
                  <TableCell>{uiText(label(item.queueType))}</TableCell>
                  <TableCell className="max-w-[220px] truncate" title={item.id}>
                    {item.id}
                  </TableCell>
                  <TableCell>
                    <Badge variant={item.status === "failed" ? "destructive" : "secondary"}>
                      {uiText(label(item.status))}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {uiText("{0}", [item.attemptCount])}/{uiText("{0}", [item.maxAttempts])}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {item.nextAttemptAt ? formatDate(item.nextAttemptAt) : "-"}
                  </TableCell>
                  <TableCell
                    className="max-w-[240px] truncate text-destructive"
                    title={item.lastError ? uiText(errorMessage(item.lastError)) : ""}
                  >
                    {item.lastError ? uiText(errorMessage(item.lastError)) : "-"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDate(item.updatedAt)}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {canUpdate && item.status === "failed" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => retry.mutate(item)}
                          disabled={retry.isPending}
                        >
                          {uiText("重试")}
                        </Button>
                      )}
                      {canUpdate && item.status !== "delivered" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => cancel.mutate(item)}
                          disabled={cancel.isPending}
                        >
                          {uiText("取消")}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {filtered.length === 0 && <Empty text={uiText("暂无队列任务")} />}
      </CardContent>
    </Card>
  )
}

function SystemSettingsSection({
  settings,
  domains,
}: {
  settings?: SystemSettings
  domains: Domain[]
}) {
  useUiLanguage()

  const me = useMe()
  const user = me.data?.user
  const qc = useQueryClient()
  const { toast } = useToast()
  const canSettingsView = hasPermission(user, "admin.settings.view")
  const canUpdateSettings = hasPermission(user, "admin.settings.update")
  // Invite codes and the Linux.do registration group are restricted to real super
  // administrators server-side, because both can grant permission groups. Gating on
  // identity rather than a permission keeps the UI from offering actions that always
  // return 403.
  const isSuperAdmin = user?.role === "admin"
  const canTestSMTP = hasPermission(user, "admin.settings.test_smtp")
  const canViewTemplates = hasPermission(user, "admin.templates.view")
  const canUpdateTemplates = hasPermission(user, "admin.templates.update")
  const canResetTemplates = hasPermission(user, "admin.templates.reset")
  const templates = useQuery({
    queryKey: ["admin", "mail-templates"],
    queryFn: api.mailTemplates,
    enabled: canViewTemplates,
  })
  const [settingsParams, setSettingsParams] = useSearchParams()
  const [localSettingsTab, setLocalSettingsTab] = React.useState<
    "base" | "smtp" | "storage" | "mail" | "externalImap" | "templates" | "security" | "about"
  >("base")
  const requestedTab = settingsParams.get("tab")
  const settingsTab =
    (requestedTab === "appearance" && canSettingsView) || (requestedTab === "spam" && isSuperAdmin)
      ? requestedTab
      : localSettingsTab

  function setSettingsTab(next: typeof settingsTab) {
    const linkedTab = next === "appearance" || next === "spam"
    if (!linkedTab) setLocalSettingsTab(next)
    if (linkedTab || requestedTab === "appearance" || requestedTab === "spam") {
      const params = new URLSearchParams(settingsParams)
      if (linkedTab) params.set("tab", next)
      else params.delete("tab")
      setSettingsParams(params, { replace: true })
    }
  }
  const maildirHealth = useQuery({
    queryKey: ["admin", "maildir-sync", "health"],
    queryFn: api.maildirSyncHealth,
    enabled: canSettingsView && settingsTab === "storage",
    refetchInterval: (query) => (query.state.data?.running ? 2000 : false),
  })
  const [smtpRequireTls, setSmtpRequireTls] = React.useState(false)
  const [allowInsecureHttp, setAllowInsecureHttp] = React.useState(true)
  const [openRegistration, setOpenRegistration] = React.useState(false)
  const [inviteRegistrationEnabled, setInviteRegistrationEnabled] = React.useState(false)
  const [twoFactorEnabled, setTwoFactorEnabled] = React.useState(false)
  const [turnstileEnabled, setTurnstileEnabled] = React.useState(false)
  const [linuxDoSSOEnabled, setLinuxDoSSOEnabled] = React.useState(false)
  const [linuxDoRegistrationEnabled, setLinuxDoRegistrationEnabled] = React.useState(false)
  const [linuxDoRegistrationGroupIds, setLinuxDoRegistrationGroupIds] = React.useState<string[]>([])
  const settingsPermissionGroups = useQuery({
    queryKey: ["admin", "permission-groups"],
    queryFn: api.permissionGroups,
    enabled: linuxDoRegistrationEnabled,
  })
  const [catchAllEnabled, setCatchAllEnabled] = React.useState(false)
  const [mailAutoRefresh, setMailAutoRefresh] = React.useState(true)
  const [userMailboxApplyEnabled, setUserMailboxApplyEnabled] = React.useState(false)
  const [userMailboxDomainIds, setUserMailboxDomainIds] = React.useState<string[]>([])
  const [externalImapEnabled, setExternalImapEnabled] = React.useState(false)
  const [externalImapAllowPrivateHosts, setExternalImapAllowPrivateHosts] = React.useState(false)
  // Branding can update the shared settings cache without overwriting unsaved controls.
  const {
    smtpRequireTls: savedSmtpRequireTls,
    allowInsecureHttp: savedAllowInsecureHttp,
    openRegistration: savedOpenRegistration,
    inviteRegistrationEnabled: savedInviteRegistrationEnabled,
    twoFactorEnabled: savedTwoFactorEnabled,
    turnstileEnabled: savedTurnstileEnabled,
    linuxDoSSOEnabled: savedLinuxDoSSOEnabled,
    linuxDoRegistrationEnabled: savedLinuxDoRegistrationEnabled,
    linuxDoRegistrationGroupIds: savedLinuxDoRegistrationGroupIds,
    catchAllEnabled: savedCatchAllEnabled,
    mailAutoRefresh: savedMailAutoRefresh,
    userMailboxApplyEnabled: savedUserMailboxApplyEnabled,
    userMailboxDomainIds: savedUserMailboxDomainIds,
    externalImapEnabled: savedExternalImapEnabled,
    externalImapAllowPrivateHosts: savedExternalImapAllowPrivateHosts,
  } = settings ?? {}
  React.useEffect(() => {
    if (savedSmtpRequireTls !== undefined) setSmtpRequireTls(savedSmtpRequireTls)
    if (savedAllowInsecureHttp !== undefined) setAllowInsecureHttp(savedAllowInsecureHttp)
    if (savedOpenRegistration !== undefined) setOpenRegistration(savedOpenRegistration)
    if (savedInviteRegistrationEnabled !== undefined)
      setInviteRegistrationEnabled(savedInviteRegistrationEnabled)
    if (savedTwoFactorEnabled !== undefined) setTwoFactorEnabled(savedTwoFactorEnabled)
    if (savedTurnstileEnabled !== undefined) setTurnstileEnabled(savedTurnstileEnabled)
    if (savedLinuxDoSSOEnabled !== undefined) setLinuxDoSSOEnabled(savedLinuxDoSSOEnabled)
    if (savedLinuxDoRegistrationEnabled !== undefined)
      setLinuxDoRegistrationEnabled(savedLinuxDoRegistrationEnabled)
    if (savedLinuxDoRegistrationGroupIds !== undefined)
      setLinuxDoRegistrationGroupIds(savedLinuxDoRegistrationGroupIds)
    if (savedCatchAllEnabled !== undefined) setCatchAllEnabled(savedCatchAllEnabled)
    if (savedMailAutoRefresh !== undefined) setMailAutoRefresh(savedMailAutoRefresh)
    if (savedUserMailboxApplyEnabled !== undefined)
      setUserMailboxApplyEnabled(savedUserMailboxApplyEnabled)
    if (savedUserMailboxDomainIds !== undefined) setUserMailboxDomainIds(savedUserMailboxDomainIds)
    if (savedExternalImapEnabled !== undefined) setExternalImapEnabled(savedExternalImapEnabled)
    if (savedExternalImapAllowPrivateHosts !== undefined)
      setExternalImapAllowPrivateHosts(savedExternalImapAllowPrivateHosts)
  }, [
    savedSmtpRequireTls,
    savedAllowInsecureHttp,
    savedOpenRegistration,
    savedInviteRegistrationEnabled,
    savedTwoFactorEnabled,
    savedTurnstileEnabled,
    savedLinuxDoSSOEnabled,
    savedLinuxDoRegistrationEnabled,
    savedLinuxDoRegistrationGroupIds,
    savedCatchAllEnabled,
    savedMailAutoRefresh,
    savedUserMailboxApplyEnabled,
    savedUserMailboxDomainIds,
    savedExternalImapEnabled,
    savedExternalImapAllowPrivateHosts,
  ])
  const save = useMutation({
    mutationFn: (form: FormData) =>
      api.updateSystemSettings({
        publicHostname: fieldValue(form, "publicHostname", settings?.publicHostname || ""),
        publicBaseUrl: fieldValue(form, "publicBaseUrl", settings?.publicBaseUrl || ""),
        smtpHost: fieldValue(form, "smtpHost", settings?.smtpHost || ""),
        smtpPort: fieldValue(form, "smtpPort", settings?.smtpPort || "25"),
        smtpUsername: fieldValue(form, "smtpUsername", settings?.smtpUsername || ""),
        smtpPassword: fieldValue(form, "smtpPassword", ""),
        smtpRequireTls,
        maildirRoot: fieldValue(form, "maildirRoot", settings?.maildirRoot || ""),
        maildirScanSeconds: fieldNumber(
          form,
          "maildirScanSeconds",
          settings?.maildirScanSeconds || 5
        ),
        sessionTtlHours: fieldNumber(form, "sessionTtlHours", settings?.sessionTtlHours || 168),
        allowInsecureHttp,
        openRegistration,
        inviteRegistrationEnabled,
        twoFactorEnabled,
        turnstileEnabled,
        turnstileSiteKey: fieldValue(form, "turnstileSiteKey", settings?.turnstileSiteKey || ""),
        turnstileSecretKey: fieldValue(form, "turnstileSecretKey", ""),
        linuxDoSSOEnabled,
        linuxDoRegistrationEnabled,
        linuxDoRegistrationGroupIds,
        linuxDoClientId: fieldValue(form, "linuxDoClientId", settings?.linuxDoClientId || ""),
        linuxDoClientSecret: fieldValue(form, "linuxDoClientSecret", ""),
        catchAllEnabled,
        mailAutoRefresh,
        mailRefreshSeconds: fieldNumber(
          form,
          "mailRefreshSeconds",
          settings?.mailRefreshSeconds || 30
        ),
        userMailboxApplyEnabled,
        userMailboxDomainIds,
        reservedMailboxPrefixes: fieldValue(
          form,
          "reservedMailboxPrefixes",
          settings?.reservedMailboxPrefixes || ""
        ),
        externalImapEnabled,
        externalImapSecretKey: fieldValue(form, "externalImapSecretKey", ""),
        externalImapSyncSeconds: fieldNumber(
          form,
          "externalImapSyncSeconds",
          settings?.externalImapSyncSeconds || 300
        ),
        externalImapAllowPrivateHosts,
        externalImapGmailClientId: fieldValue(
          form,
          "externalImapGmailClientId",
          settings?.externalImapGmailClientId || ""
        ),
        externalImapGmailClientSecret: fieldValue(form, "externalImapGmailClientSecret", ""),
        externalImapOutlookClientId: fieldValue(
          form,
          "externalImapOutlookClientId",
          settings?.externalImapOutlookClientId || ""
        ),
        externalImapOutlookClientSecret: fieldValue(form, "externalImapOutlookClientSecret", ""),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "settings"] })
      qc.invalidateQueries({ queryKey: ["admin", "maildir-sync", "health"] })
      qc.invalidateQueries({ queryKey: ["dns-records"] })
      qc.invalidateQueries({ queryKey: ["public-settings"] })
      toast({ title: "系统设置已保存" })
    },
    onError: (e) => toast({ title: "保存失败", description: errorMessage(e) }),
  })
  const formKey = settings
    ? [
        settings.publicHostname,
        settings.publicBaseUrl,
        settings.smtpHost,
        settings.smtpPort,
        settings.smtpUsername,
        settings.smtpPasswordSet,
        settings.smtpRequireTls,
        settings.maildirRoot,
        settings.maildirScanSeconds,
        settings.sessionTtlHours,
        settings.allowInsecureHttp,
        settings.openRegistration,
        settings.inviteRegistrationEnabled,
        settings.twoFactorEnabled,
        settings.turnstileEnabled,
        settings.turnstileSiteKey,
        settings.turnstileSecretSet,
        settings.linuxDoSSOEnabled,
        settings.linuxDoRegistrationEnabled,
        settings.linuxDoRegistrationGroupIds,
        settings.linuxDoClientId,
        settings.linuxDoClientSecretSet,
        settings.linuxDoCallbackUrl,
        settings.catchAllEnabled,
        settings.mailAutoRefresh,
        settings.mailRefreshSeconds,
        settings.userMailboxApplyEnabled,
        (settings.userMailboxDomainIds || []).join(","),
        settings.reservedMailboxPrefixes,
        settings.externalImapEnabled,
        settings.externalImapSecretSet,
        settings.externalImapSyncSeconds,
        settings.externalImapAllowPrivateHosts,
        settings.externalImapGmailClientId,
        settings.externalImapGmailClientSecretSet,
        settings.externalImapOutlookClientId,
        settings.externalImapOutlookClientSecretSet,
      ].join("|")
    : "loading"
  const tabs = React.useMemo<{ key: typeof settingsTab; label: string }[]>(
    () => [
      ...(canSettingsView
        ? [
            { key: "base" as const, label: "基础" },
            { key: "appearance" as const, label: "外观与主题" },
            { key: "smtp" as const, label: "SMTP" },
            { key: "storage" as const, label: "存储" },
            { key: "mail" as const, label: "邮件" },
            ...(isSuperAdmin ? [{ key: "spam" as const, label: "反垃圾" }] : []),
            { key: "externalImap" as const, label: "外部 IMAP" },
          ]
        : []),
      ...(canViewTemplates ? [{ key: "templates" as const, label: "邮件模板" }] : []),
      ...(canSettingsView ? [{ key: "security" as const, label: "安全" }] : []),
      { key: "about", label: "关于" },
    ],
    [canSettingsView, canViewTemplates, isSuperAdmin]
  )
  React.useEffect(() => {
    if (tabs.some((tab) => tab.key === settingsTab)) return
    const first = tabs[0]?.key
    setLocalSettingsTab(first && first !== "appearance" && first !== "spam" ? first : "about")
  }, [settingsTab, tabs])
  const settingsNavigation = (
    <div className="flex flex-wrap gap-2 rounded-lg border bg-card p-2">
      {tabs.map((tab) => (
        <Button
          key={tab.key}
          type="button"
          variant={settingsTab === tab.key ? "default" : "ghost"}
          size="sm"
          onClick={() => setSettingsTab(tab.key)}
        >
          {uiText(tab.label)}
        </Button>
      ))}
    </div>
  )

  if (
    settingsTab === "appearance" ||
    settingsTab === "spam" ||
    settingsTab === "templates" ||
    settingsTab === "about"
  ) {
    return (
      <div className="space-y-6">
        {settingsNavigation}
        {settingsTab === "spam" && isSuperAdmin && (
          <SpamSettingsPanel key={user.id} userId={user.id} />
        )}
        {settingsTab === "appearance" && canSettingsView && user?.id && (
          <div className="space-y-4">
            <LayoutSettingsCard
              key={user.id}
              userId={user.id}
              canUpdate={canUpdateSettings}
              canInstall={isSuperAdmin}
            />
            <SiteBrandingCard title={settings?.siteTitle} canUpdate={canUpdateSettings} />
            {isSuperAdmin && <SenderIconsCard key={user.id + "-icons"} userId={user.id} />}
          </div>
        )}
        {settingsTab === "templates" && canViewTemplates && (
          <MailTemplatesPanel
            templates={templates.data?.items || []}
            loading={templates.isLoading}
            canUpdate={canUpdateTemplates}
            canReset={canResetTemplates}
          />
        )}
        {settingsTab === "about" && <AboutProjectCard />}
      </div>
    )
  }

  return (
    <form
      key={formKey}
      onSubmit={(event) => {
        event.preventDefault()
        if (canUpdateSettings && settings) save.mutate(new FormData(event.currentTarget))
      }}
      className="space-y-6"
    >
      {settingsNavigation}

      {settingsTab === "base" && (
        <Card>
          <CardHeader>
            <CardTitle>{uiText("基础设置")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Field
              name="publicHostname"
              label={uiText("公网主机名")}
              defaultValue={settings?.publicHostname || ""}
              placeholder="mail.example.com"
            />
            <Field
              name="publicBaseUrl"
              label={uiText("访问地址")}
              defaultValue={settings?.publicBaseUrl || ""}
              placeholder="https://mail.example.com"
              required={false}
            />
            <Field
              name="sessionTtlHours"
              label={uiText("登录有效期小时")}
              type="number"
              defaultValue={String(settings?.sessionTtlHours || 168)}
            />
            <Field
              name="maildirScanSeconds"
              label={uiText("Maildir 扫描秒数")}
              type="number"
              min={1}
              defaultValue={String(settings?.maildirScanSeconds || 5)}
            />
            <SwitchRow
              label={uiText("允许 HTTP 调试")}
              checked={allowInsecureHttp}
              onCheckedChange={setAllowInsecureHttp}
              className="md:col-span-2"
            />
          </CardContent>
        </Card>
      )}

      {settingsTab === "smtp" && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle>{uiText("发信通道")}</CardTitle>
              </div>
              {canTestSMTP && <TestSMTPDialog disabled={!settings} />}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
              <div className="font-medium text-foreground">{uiText("当前默认：内置 Postfix")}</div>
              <div>
                {uiText(
                  "Host 填 127.0.0.1、端口 25、用户名/密码留空、强制 TLS 关闭。这里的“强制 TLS”仅用于外部 SMTP 中继（587 STARTTLS 或 465 TLS）。"
                )}
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field
                name="smtpHost"
                label={uiText("发信主机")}
                defaultValue={settings?.smtpHost || ""}
                placeholder="127.0.0.1"
                required={false}
              />
              <Field
                name="smtpPort"
                label={uiText("发信端口")}
                defaultValue={settings?.smtpPort || "25"}
              />
              <Field
                name="smtpUsername"
                label={uiText("中继用户名（内置 Postfix 留空）")}
                defaultValue={settings?.smtpUsername || ""}
                required={false}
              />
              <Field
                name="smtpPassword"
                label={
                  settings?.smtpPasswordSet
                    ? uiText("中继密码（留空不变）")
                    : uiText("中继密码（内置 Postfix 留空）")
                }
                type="password"
                required={false}
              />
              <SwitchRow
                label={uiText("外部中继强制 TLS")}
                checked={smtpRequireTls}
                onCheckedChange={setSmtpRequireTls}
                className="md:col-span-2"
              />
            </div>
          </CardContent>
        </Card>
      )}

      {settingsTab === "storage" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{uiText("存储设置")}</CardTitle>
            </CardHeader>
            <CardContent>
              <Field
                name="maildirRoot"
                label={uiText("Maildir 根目录")}
                defaultValue={settings?.maildirRoot || ""}
                required={false}
              />
            </CardContent>
          </Card>
          <MaildirSyncHealthCard
            health={maildirHealth.data}
            loading={maildirHealth.isLoading}
            error={maildirHealth.error}
            onRefresh={() => maildirHealth.refetch()}
            refreshing={maildirHealth.isFetching}
            fallbackRoot={settings?.maildirRoot || ""}
          />
        </div>
      )}

      {settingsTab === "mail" && (
        <Card>
          <CardHeader>
            <CardTitle>{uiText("邮件设置")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <SwitchRow
              label={uiText("无人收件")}
              checked={catchAllEnabled}
              onCheckedChange={setCatchAllEnabled}
            />
            <Separator />
            <SwitchRow
              label={uiText("用户自助申请邮箱")}
              checked={userMailboxApplyEnabled}
              onCheckedChange={setUserMailboxApplyEnabled}
            />
            {userMailboxApplyEnabled && (
              <div className="space-y-5 border-t pt-5">
                <div className="space-y-3">
                  <Label>{uiText("开放域名")}</Label>
                  <div className="grid gap-2 md:grid-cols-2">
                    {domains.map((domain) => {
                      const checked = userMailboxDomainIds.includes(domain.id)
                      const disabled = domain.status !== "active"
                      return (
                        <label
                          key={domain.id}
                          className={cn(
                            "flex min-h-11 items-center gap-3 rounded-md border px-3 py-2",
                            disabled && "cursor-not-allowed opacity-50"
                          )}
                        >
                          <Checkbox
                            checked={checked}
                            disabled={disabled}
                            onCheckedChange={(value) =>
                              setUserMailboxDomainIds((items) =>
                                value === true
                                  ? Array.from(new Set([...items, domain.id]))
                                  : items.filter((id) => id !== domain.id)
                              )
                            }
                          />
                          <span className="text-sm font-medium">{domain.name}</span>
                        </label>
                      )
                    })}
                  </div>
                  {domains.length === 0 && <Empty text={uiText("暂无域名")} />}
                </div>
                <div className="space-y-2">
                  <Label>{uiText("禁止前缀")}</Label>
                  <Textarea
                    name="reservedMailboxPrefixes"
                    defaultValue={settings?.reservedMailboxPrefixes || ""}
                    className="min-h-28 font-mono text-sm"
                  />
                </div>
              </div>
            )}
            <Separator />
            <SwitchRow
              label={uiText("自动刷新")}
              checked={mailAutoRefresh}
              onCheckedChange={setMailAutoRefresh}
            />
            {mailAutoRefresh && (
              <div className="border-t pt-5">
                <Field
                  name="mailRefreshSeconds"
                  label={uiText("刷新间隔秒数")}
                  type="number"
                  min={5}
                  defaultValue={String(settings?.mailRefreshSeconds || 30)}
                />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {settingsTab === "externalImap" && (
        <Card>
          <CardHeader>
            <CardTitle>{uiText("外部 IMAP 接入")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
              {uiText("默认关闭。关闭后用户端会隐藏外部 IMAP 接入，相关后端接口也会返回禁用。")}
            </div>
            <SwitchRow
              label={uiText("启用外部 IMAP")}
              checked={externalImapEnabled}
              onCheckedChange={setExternalImapEnabled}
            />
            {externalImapEnabled && (
              <div className="space-y-5 border-t pt-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <Field
                    name="externalImapSecretKey"
                    label={
                      settings?.externalImapSecretSet
                        ? uiText("密码加密密钥（留空不变）")
                        : uiText("密码加密密钥")
                    }
                    type="password"
                    required={!settings?.externalImapSecretSet}
                  />
                  <Field
                    name="externalImapSyncSeconds"
                    label={uiText("后台同步间隔秒数")}
                    type="number"
                    min={30}
                    defaultValue={String(settings?.externalImapSyncSeconds || 300)}
                  />
                </div>
                <SwitchRow
                  label={uiText("允许 localhost / 内网 / link-local IMAP 主机")}
                  checked={externalImapAllowPrivateHosts}
                  onCheckedChange={setExternalImapAllowPrivateHosts}
                />
                <Separator />
                <div className="space-y-3">
                  <div>
                    <div className="font-medium">Gmail OAuth2</div>
                    <div className="text-xs text-muted-foreground">
                      {uiText("回调地址：{0}/api/external-imap-oauth/gmail/callback", [
                        (settings?.publicBaseUrl || "${LANQIN_PUBLIC_BASE_URL}").replace(/\/$/, ""),
                      ])}
                    </div>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <Field
                      name="externalImapGmailClientId"
                      label={uiText("Gmail 客户端 ID")}
                      defaultValue={settings?.externalImapGmailClientId || ""}
                      required={false}
                    />
                    <Field
                      name="externalImapGmailClientSecret"
                      label={
                        settings?.externalImapGmailClientSecretSet
                          ? uiText("Gmail Client Secret（留空不变）")
                          : "Gmail Client Secret"
                      }
                      type="password"
                      required={false}
                    />
                  </div>
                </div>
                <Separator />
                <div className="space-y-3">
                  <div>
                    <div className="font-medium">Microsoft 365 / Outlook OAuth2</div>
                    <div className="text-xs text-muted-foreground">
                      {uiText("回调地址：{0}/api/external-imap-oauth/outlook/callback", [
                        (settings?.publicBaseUrl || "${LANQIN_PUBLIC_BASE_URL}").replace(/\/$/, ""),
                      ])}
                    </div>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <Field
                      name="externalImapOutlookClientId"
                      label={uiText("Outlook 客户端 ID")}
                      defaultValue={settings?.externalImapOutlookClientId || ""}
                      required={false}
                    />
                    <Field
                      name="externalImapOutlookClientSecret"
                      label={
                        settings?.externalImapOutlookClientSecretSet
                          ? uiText("Outlook Client Secret（留空不变）")
                          : "Outlook Client Secret"
                      }
                      type="password"
                      required={false}
                    />
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {settingsTab === "security" && (
        <Card>
          <CardHeader>
            <CardTitle>{uiText("安全设置")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <SwitchRow
              label={uiText("开放注册")}
              checked={openRegistration}
              onCheckedChange={setOpenRegistration}
            />
            <SwitchRow
              label={uiText("邀请码注册")}
              checked={inviteRegistrationEnabled}
              onCheckedChange={setInviteRegistrationEnabled}
            />
            <div className="text-xs text-muted-foreground">
              {uiText("普通注册关闭时，用户可凭有效邀请码注册；两者都关闭时不允许普通账号注册。")}
            </div>
            {isSuperAdmin && <RegistrationInvitesPanel />}
            <Separator />
            <SwitchRow
              label={uiText("双因素认证 (2FA)")}
              checked={twoFactorEnabled}
              onCheckedChange={setTwoFactorEnabled}
            />
            <Separator />
            <SwitchRow
              label="Turnstile"
              checked={turnstileEnabled}
              onCheckedChange={setTurnstileEnabled}
            />
            {turnstileEnabled && (
              <div className="grid gap-4 border-t pt-5 md:grid-cols-2">
                <Field
                  name="turnstileSiteKey"
                  label={uiText("站点密钥")}
                  defaultValue={settings?.turnstileSiteKey || ""}
                  required
                />
                <Field
                  name="turnstileSecretKey"
                  label={
                    settings?.turnstileSecretSet ? uiText("Secret Key（留空不变）") : "Secret Key"
                  }
                  type="password"
                  required={!settings?.turnstileSecretSet}
                />
              </div>
            )}
            <Separator />
            <div className="space-y-5">
              <div>
                <div className="font-medium">Linux.do SSO</div>
                <div className="text-xs text-muted-foreground">
                  {uiText("关闭 SSO 不会删除用户已有的 Linux.do 绑定。")}
                </div>
              </div>
              <SwitchRow
                label={uiText("启用 Linux.do 登录")}
                checked={linuxDoSSOEnabled}
                onCheckedChange={setLinuxDoSSOEnabled}
              />
              <SwitchRow
                label={uiText("允许 Linux.do 用户注册本站账号")}
                checked={linuxDoRegistrationEnabled}
                onCheckedChange={setLinuxDoRegistrationEnabled}
              />
              {linuxDoRegistrationEnabled && isSuperAdmin && (
                <div className="space-y-2">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <Label>{uiText("Linux.do 注册后加入的用户组")}</Label>
                    <span className="text-xs text-muted-foreground">
                      {uiText("留空则仅普通用户")}
                    </span>
                  </div>
                  <Select
                    value={linuxDoRegistrationGroupIds[0] || "none"}
                    onValueChange={(value) =>
                      setLinuxDoRegistrationGroupIds(value === "none" ? [] : [value])
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{uiText("默认用户组")}</SelectItem>
                      {(settingsPermissionGroups.data?.items || [])
                        .filter(
                          (item) => item.id !== "pg_super_admin" && item.id !== "pg_regular_user"
                        )
                        .map((item) => (
                          <SelectItem key={item.id} value={item.id}>
                            {item.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="grid gap-4 md:grid-cols-2">
                <Field
                  name="linuxDoClientId"
                  label={uiText("客户端 ID")}
                  defaultValue={settings?.linuxDoClientId || ""}
                  required={linuxDoSSOEnabled}
                />
                <Field
                  name="linuxDoClientSecret"
                  label={
                    settings?.linuxDoClientSecretSet
                      ? uiText("Client Secret（留空不变）")
                      : "Client Secret"
                  }
                  type="password"
                  required={linuxDoSSOEnabled && !settings?.linuxDoClientSecretSet}
                />
              </div>
              <Field
                name="linuxDoCallbackUrl"
                label={uiText("回调地址")}
                value={settings?.linuxDoCallbackUrl || ""}
                readOnly
                required={false}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {canUpdateSettings && (
        <div className="flex justify-end">
          <Button type="submit" disabled={save.isPending || !settings}>
            {save.isPending ? uiText("保存中...") : uiText("保存设置")}
          </Button>
        </div>
      )}
    </form>
  )
}

function RegistrationInvitesPanel() {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const invites = useQuery({
    queryKey: ["admin", "registration-invites"],
    queryFn: api.registrationInvites,
  })
  const [createOpen, setCreateOpen] = React.useState(false)
  const [code, setCode] = React.useState("")
  const [maxUses, setMaxUses] = React.useState(1)
  const [groupId, setGroupId] = React.useState("")
  const [removeItem, setRemoveItem] = React.useState<RegistrationInvite | null>(null)
  const groups = useQuery({
    queryKey: ["admin", "permission-groups"],
    queryFn: api.permissionGroups,
    enabled: createOpen,
  })
  // pg_super_admin and pg_regular_user are not assignable: the former would let a
  // code hand out super administrator rights, the latter is inherited by everyone.
  const assignableGroups = (groups.data?.items || []).filter(
    (item) => item.id !== "pg_super_admin" && item.id !== "pg_regular_user"
  )
  const create = useMutation({
    mutationFn: () =>
      api.createRegistrationInvite({
        code: code.trim() || undefined,
        maxUses,
        permissionGroupIds: groupId ? [groupId] : [],
      }),
    onSuccess: (item) => {
      qc.invalidateQueries({ queryKey: ["admin", "registration-invites"] })
      setCreateOpen(false)
      setCode("")
      setMaxUses(1)
      setGroupId("")
      toast({ title: "邀请码已创建", description: item.code })
    },
    onError: (error) => toast({ title: "创建失败", description: errorMessage(error) }),
  })
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteRegistrationInvite(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "registration-invites"] })
      setRemoveItem(null)
      toast({ title: "邀请码已删除" })
    },
    onError: (error) => toast({ title: "删除失败", description: errorMessage(error) }),
  })
  const items = invites.data?.items || []
  const submitCreate = () => {
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1_000_000) {
      toast({ title: "可用次数必须在 1 到 1000000 之间" })
      return
    }
    create.mutate()
  }
  return (
    <div className="space-y-3 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-medium">{uiText("邀请码")}</div>
          <div className="text-xs text-muted-foreground">
            {uiText("邀请码可重复查看，每次成功注册会扣减一次。")}
          </div>
        </div>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button type="button" size="sm">
              <Plus className="h-4 w-4" />
              {uiText("创建邀请码")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{uiText("创建邀请码")}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="registrationInviteCode">{uiText("邀请码")}</Label>
                <Input
                  id="registrationInviteCode"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  maxLength={64}
                  autoComplete="off"
                  className="font-mono uppercase"
                  placeholder={uiText("留空自动生成")}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="registrationInviteMaxUses">{uiText("可用次数")}</Label>
                <Input
                  id="registrationInviteMaxUses"
                  type="number"
                  min={1}
                  max={1_000_000}
                  value={maxUses}
                  onChange={(event) => setMaxUses(Number(event.target.value))}
                />
              </div>
              <div className="space-y-2">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <Label>{uiText("注册后加入的用户组")}</Label>
                  <span className="text-xs text-muted-foreground">
                    {uiText("留空则仅普通用户")}
                  </span>
                </div>
                <Select
                  value={groupId || "none"}
                  onValueChange={(value) => setGroupId(value === "none" ? "" : value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{uiText("默认用户组")}</SelectItem>
                    {assignableGroups.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={create.isPending}
              >
                {uiText("取消")}
              </Button>
              <Button type="button" onClick={submitCreate} disabled={create.isPending}>
                {create.isPending ? uiText("创建中...") : uiText("创建")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{uiText("邀请码")}</TableHead>
              <TableHead>{uiText("用户组")}</TableHead>
              <TableHead>{uiText("使用情况")}</TableHead>
              <TableHead>{uiText("创建人")}</TableHead>
              <TableHead>{uiText("创建时间")}</TableHead>
              <TableHead className="w-14" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  <div className="flex min-w-48 items-center gap-2">
                    <span className="font-mono text-sm">{item.code}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      title={uiText("复制邀请码")}
                      aria-label={uiText("复制邀请码")}
                      onClick={() =>
                        navigator.clipboard
                          .writeText(item.code)
                          .then(() => toast({ title: "邀请码已复制" }))
                      }
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {(item.permissionGroups || []).length === 0 ? (
                    <span className="text-sm text-muted-foreground">{uiText("默认用户组")}</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {item.permissionGroups.map((group) => (
                        <Badge key={group.id} variant="secondary" className="font-normal">
                          {group.id === "pg_super_admin" || group.id === "pg_regular_user"
                            ? uiText(group.name)
                            : group.name}
                        </Badge>
                      ))}
                    </div>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {uiText("{0}", [item.usedCount])} / {uiText("{0}", [item.maxUses])}{" "}
                  <span className="text-muted-foreground">
                    {uiText("（剩余 {0}）", [item.remainingUses])}
                  </span>
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {item.createdByEmail || "-"}
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {formatDate(item.createdAt)}
                </TableCell>
                <TableCell>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title={uiText("删除邀请码")}
                    aria-label={uiText("删除邀请码")}
                    onClick={() => setRemoveItem(item)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {invites.isLoading && <Empty text={uiText("正在加载邀请码...")} />}
      {!invites.isLoading && items.length === 0 && <Empty text={uiText("暂无邀请码")} />}
      <ConfirmDialog
        open={!!removeItem}
        title={uiText("删除邀请码")}
        description={removeItem ? uiText("邀请码 {0} 删除后将立即失效。", [removeItem.code]) : ""}
        confirmText={uiText("删除")}
        destructive
        pending={remove.isPending}
        onOpenChange={(open) => {
          if (!open) setRemoveItem(null)
        }}
        onConfirm={() => removeItem && remove.mutate(removeItem.id)}
      />
    </div>
  )
}

function MaildirSyncHealthCard({
  health,
  loading,
  error,
  onRefresh,
  refreshing,
  fallbackRoot,
}: {
  health?: MaildirSyncHealth
  loading: boolean
  error: Error | null
  onRefresh: () => void
  refreshing: boolean
  fallbackRoot: string
}) {
  useUiLanguage()

  const root = health?.root || fallbackRoot
  const configured = health?.configured ?? !!root
  const currentRun = health?.currentRun
  const lastRun = health?.lastRun
  const counters = lastRun?.counts || health?.summary
  const recentErrors = health?.recentErrors || []
  const status = health?.running ? "running" : lastRun?.status || (configured ? "idle" : "disabled")
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle>{uiText("Maildir 同步健康")}</CardTitle>
            <div className="break-all text-xs text-muted-foreground">
              {root || uiText("未配置 Maildir 根目录")}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={configured ? "default" : "secondary"}>
              {configured ? uiText("已配置") : uiText("未配置")}
            </Badge>
            <Badge
              variant={
                health?.running ? "default" : health?.workerStarted ? "outline" : "secondary"
              }
            >
              {health?.running
                ? uiText("运行中")
                : health?.workerStarted
                  ? uiText("worker 已启动")
                  : uiText("worker 未启动")}
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              disabled={loading || refreshing}
            >
              <RefreshCcw className={cn("mr-2 h-4 w-4", refreshing && "animate-spin")} />
              {uiText("刷新")}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {uiText(errorMessage(queryErrorMessage(error)))}
          </div>
        )}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <InfoLine label={uiText("当前状态")} value={<MaildirStatusBadge status={status} />} />
          <InfoLine
            label={uiText("最近开始")}
            value={formatOptionalDate(currentRun?.startedAt || lastRun?.startedAt)}
          />
          <InfoLine
            label={uiText("最近结束")}
            value={
              lastRun?.finishedAt
                ? formatOptionalDate(lastRun.finishedAt)
                : currentRun
                  ? "进行中"
                  : "-"
            }
          />
          <InfoLine label={uiText("最近耗时")} value={formatRunDuration(currentRun, lastRun)} />
          <InfoLine
            label={uiText("扫描间隔")}
            value={health?.scanSeconds ? uiText("{0} 秒", [health.scanSeconds]) : "-"}
          />
          <InfoLine label={uiText("下次运行")} value={formatOptionalDate(health?.nextRunAt)} />
          <InfoLine
            label={uiText("最后错误")}
            value={
              lastRun?.error || health?.lastError
                ? uiText(errorMessage(lastRun?.error || health?.lastError))
                : "-"
            }
          />
          <InfoLine label={uiText("错误数")} value={counterValue(counters, "fileErrors")} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {maildirCounterRows(counters).map((item) => (
            <InfoBox key={item.key} label={uiText(item.label)} value={item.value} />
          ))}
        </div>
        <div className="space-y-2">
          <div className="text-sm font-medium">{uiText("最近错误")}</div>
          {recentErrors.length === 0 && (
            <Empty text={loading ? "正在读取同步状态..." : "暂无同步错误"} />
          )}
          {recentErrors.length > 0 && (
            <div className="space-y-2">
              {recentErrors.slice(0, 5).map((item, index) => (
                <div key={`${item}-${index}`} className="rounded-lg border px-3 py-2 text-sm">
                  <div className="break-words text-destructive">{uiText(errorMessage(item))}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function MaildirStatusBadge({ status }: { status: string }) {
  useUiLanguage()

  const normalized = status.toLowerCase()
  if (normalized === "running") return <Badge>{uiText("运行中")}</Badge>
  if (["ok", "success", "succeeded", "idle"].includes(normalized))
    return (
      <Badge variant="outline">
        {normalized === "idle" ? uiText("等待下次扫描") : uiText("正常")}
      </Badge>
    )
  if (normalized === "partial") return <Badge variant="secondary">{uiText("部分成功")}</Badge>
  if (["error", "failed", "failure"].includes(normalized))
    return <Badge variant="destructive">{uiText("失败")}</Badge>
  if (["disabled", "not_configured"].includes(normalized))
    return <Badge variant="secondary">{uiText("未启用")}</Badge>
  return <Badge variant="secondary">{status || "-"}</Badge>
}

function maildirCounterRows(counters?: Record<string, number | undefined>) {
  return [
    {
      key: "directoriesChecked",
      label: "检查目录",
      value: counterValue(counters, "directoriesChecked"),
    },
    {
      key: "directoriesScanned",
      label: "扫描目录",
      value: counterValue(counters, "directoriesScanned"),
    },
    { key: "filesScanned", label: "扫描文件", value: counterValue(counters, "filesScanned") },
    { key: "imported", label: "导入", value: counterValue(counters, "imported") },
    { key: "backfilled", label: "回填", value: counterValue(counters, "backfilled") },
    { key: "cleaned", label: "清理", value: counterValue(counters, "cleaned") },
    { key: "fileErrors", label: "文件错误", value: counterValue(counters, "fileErrors") },
  ]
}

function counterValue(counters: Record<string, number | undefined> | undefined, key: string) {
  return Number(counters?.[key] || 0)
}

function formatOptionalDate(value?: string) {
  return value ? formatDate(value) || "-" : "-"
}

function formatDuration(value?: number) {
  if (value == null || !Number.isFinite(value)) return "-"
  if (value < 1000) return `${value} ms`
  return uiText("{0} 秒", [(value / 1000).toFixed(value < 10_000 ? 1 : 0)])
}

function formatRunDuration(
  currentRun?: MaildirSyncHealth["currentRun"],
  lastRun?: MaildirSyncHealth["lastRun"]
) {
  if (currentRun) {
    const startedAt = Date.parse(currentRun.startedAt)
    if (Number.isFinite(startedAt)) {
      return uiText("进行中 {0}", [formatDuration(Math.max(0, Date.now() - startedAt))])
    }
  }
  return formatDuration(lastRun?.durationMs)
}

function queryErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "读取 Maildir 同步健康失败"
}

function parseSemver(tag: string): number[] {
  return (tag.startsWith("v") ? tag.slice(1) : tag).split(".").map(Number)
}

function AboutProjectCard() {
  useUiLanguage()

  const { toast } = useToast()
  const latestRelease = useQuery({
    queryKey: ["github", "latest-release"],
    queryFn: async () => {
      const res = await fetch(`https://api.github.com/repos/${projectRepository}/releases/latest`)
      if (!res.ok) throw new Error("rate limited or unavailable")
      return res.json() as Promise<{ tag_name: string; html_url: string }>
    },
    enabled: !!projectTag,
    staleTime: 1000 * 60 * 60, // 1 hour
    retry: 1,
  })
  const updateAvailable = React.useMemo(() => {
    if (!projectTag || !latestRelease.data) return false
    const current = parseSemver(projectTag)
    const latest = parseSemver(latestRelease.data.tag_name)
    for (let i = 0; i < Math.max(current.length, latest.length); i++) {
      const a = current[i] ?? 0
      const b = latest[i] ?? 0
      if (b > a) return true
      if (a > b) return false
    }
    return false
  }, [latestRelease.data])

  React.useEffect(() => {
    if (updateAvailable && latestRelease.data) {
      toast({
        title: "发现新版本",
        description: uiMessage("{0} 已可用，点击版本号查看详情。", [latestRelease.data.tag_name]),
      })
    }
    // Only toast once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updateAvailable])

  return (
    <Card>
      <CardHeader>
        <CardTitle>{uiText("关于")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <AboutRow label={uiText("版本")}>
          {projectTag ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-11 justify-start px-4 text-base font-normal"
                asChild
              >
                <a href={projectReleaseUrl} target="_blank" rel="noreferrer">
                  <GitBranch className="h-5 w-5 text-primary" />
                  {projectTag}
                </a>
              </Button>
              {updateAvailable && latestRelease.data && (
                <Button
                  type="button"
                  variant="default"
                  className="h-11 px-4 text-base font-normal"
                  asChild
                >
                  <a href={latestRelease.data.html_url} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-5 w-5" />
                    {uiText("新版本 {0}", [latestRelease.data.tag_name])}
                  </a>
                </Button>
              )}
              {latestRelease.isLoading && (
                <span className="text-xs text-muted-foreground">{uiText("检查更新中...")}</span>
              )}
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="h-11 justify-start px-4 text-base font-normal"
              disabled
            >
              <GitBranch className="h-5 w-5 text-muted-foreground" />
              {uiText("未发布版本")}
            </Button>
          )}
        </AboutRow>
        <AboutRow label={uiText("交流")}>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-11 justify-start px-4 text-base font-normal"
              asChild
            >
              <a href={projectRepositoryUrl} target="_blank" rel="noreferrer">
                <Github className="h-5 w-5" />
                GitHub
              </a>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 justify-start px-4 text-base font-normal"
              asChild
            >
              <a href={`${projectRepositoryUrl}/issues`} target="_blank" rel="noreferrer">
                <Circle className="h-5 w-5 text-muted-foreground" />
                {uiText("问题反馈")}
              </a>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 justify-start px-4 text-base font-normal"
              asChild
            >
              <a href={projectTelegramUrl} target="_blank" rel="noreferrer">
                <ExternalLink className="h-5 w-5 text-sky-500" />
                {uiText("Telegram 群组")}
              </a>
            </Button>
          </div>
        </AboutRow>
        <AboutRow label={uiText("支持")}>
          <Button
            type="button"
            variant="outline"
            className="h-11 justify-start px-4 text-base font-normal"
            asChild
          >
            <a href={projectRepositoryUrl} target="_blank" rel="noreferrer">
              <Star className="h-5 w-5 text-yellow-500" />
              {uiText("给项目点 Star")}
            </a>
          </Button>
        </AboutRow>
        <AboutRow label={uiText("帮助")}>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-11 justify-start px-4 text-base font-normal"
              asChild
            >
              <a href={`${projectRepositoryUrl}#readme`} target="_blank" rel="noreferrer">
                <BookOpen className="h-5 w-5 text-sky-500" />
                {uiText("项目文档")}
              </a>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 justify-start px-4 text-base font-normal"
              asChild
            >
              <a
                href={`${projectRepositoryUrl}/blob/main/LICENSE`}
                target="_blank"
                rel="noreferrer"
              >
                <Scale className="h-5 w-5 text-emerald-500" />
                {uiText("开源协议")}
              </a>
            </Button>
          </div>
        </AboutRow>
      </CardContent>
    </Card>
  )
}

function AboutRow({ label, children }: { label: string; children: React.ReactNode }) {
  useUiLanguage()

  return (
    <div className="grid gap-2 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:items-center">
      <div className="font-medium text-muted-foreground">{uiText(label)}：</div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function TestSMTPDialog({ disabled }: { disabled?: boolean }) {
  useUiLanguage()

  const { toast } = useToast()
  const [open, setOpen] = React.useState(false)
  const test = useMutation({
    mutationFn: (form: FormData) => api.testSmtp(String(form.get("to") || "")),
    onSuccess: () => {
      setOpen(false)
      toast({ title: "测试邮件已发送" })
    },
    onError: (e) => toast({ title: "发送失败", description: errorMessage(e) }),
  })
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled}>
          {uiText("测试发送")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{uiText("SMTP 测试发送")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            test.mutate(new FormData(event.currentTarget))
          }}
        >
          <Field name="to" label={uiText("收件邮箱")} type="email" placeholder="test@example.com" />
          <DialogFooter>
            <Button disabled={test.isPending}>
              {test.isPending ? uiText("发送中...") : uiText("发送")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function MailTemplatesPanel({
  templates,
  loading,
  canUpdate,
  canReset,
}: {
  templates: MailTemplate[]
  loading: boolean
  canUpdate: boolean
  canReset: boolean
}) {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const [selectedKey, setSelectedKey] = React.useState("")
  const selected = templates.find((template) => template.key === selectedKey) || templates[0]
  const [subject, setSubject] = React.useState("")
  const [bodyText, setBodyText] = React.useState("")
  const [bodyHtml, setBodyHtml] = React.useState("")
  React.useEffect(() => {
    if (!selectedKey && templates[0]) setSelectedKey(templates[0].key)
  }, [selectedKey, templates])
  React.useEffect(() => {
    if (!selected) return
    setSubject(selected.subject)
    setBodyText(selected.bodyText)
    setBodyHtml(selected.bodyHtml)
  }, [selected])
  const save = useMutation({
    mutationFn: () => api.updateMailTemplate(selected!.key, { subject, bodyText, bodyHtml }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "mail-templates"] })
      toast({ title: "模板已保存" })
    },
    onError: (e) => toast({ title: "保存失败", description: errorMessage(e) }),
  })
  const reset = useMutation({
    mutationFn: () => api.resetMailTemplate(selected!.key),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "mail-templates"] })
      toast({ title: "模板已恢复" })
    },
    onError: (e) => toast({ title: "恢复失败", description: errorMessage(e) }),
  })
  if (loading)
    return (
      <Card>
        <CardContent className="p-6">
          <Empty text={uiText("加载中...")} />
        </CardContent>
      </Card>
    )
  if (!selected)
    return (
      <Card>
        <CardContent className="p-6">
          <Empty text={uiText("暂无模板")} />
        </CardContent>
      </Card>
    )
  return (
    <Card>
      <CardHeader>
        <CardTitle>{uiText("邮件模板")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <SelectField
          label={uiText("模板")}
          value={selected.key}
          onValueChange={setSelectedKey}
          items={templates.map((template) => [template.key, template.name])}
        />
        <div className="space-y-2">
          <Label>{uiText("主题")}</Label>
          <Input value={subject} onChange={(event) => setSubject(event.target.value)} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <Label>{uiText("纯文本")}</Label>
            <Textarea
              value={bodyText}
              onChange={(event) => setBodyText(event.target.value)}
              className="min-h-64 font-mono text-sm"
            />
          </div>
          <div className="space-y-2">
            <Label>HTML</Label>
            <Textarea
              value={bodyHtml}
              onChange={(event) => setBodyHtml(event.target.value)}
              className="min-h-64 font-mono text-sm"
            />
          </div>
        </div>
        {(canUpdate || canReset) && (
          <div className="flex justify-end gap-2">
            {canReset && (
              <Button
                type="button"
                variant="outline"
                disabled={reset.isPending || save.isPending}
                onClick={() => reset.mutate()}
              >
                {reset.isPending ? uiText("恢复中...") : uiText("恢复默认")}
              </Button>
            )}
            {canUpdate && (
              <Button
                type="button"
                disabled={save.isPending || reset.isPending}
                onClick={() => save.mutate()}
              >
                {save.isPending ? uiText("保存中...") : uiText("保存模板")}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function AdminMessageDialog({
  message,
  loading,
  open,
  onOpenChange,
}: {
  message?: MailMessage
  loading: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  useUiLanguage()
  const user = useMe().data?.user
  const canDownloadAttachments = hasPermission(user, "admin.messages.attachments")

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[86vh] overflow-y-auto sm:max-w-4xl"
      >
        <DialogHeader>
          <DialogTitle>
            {loading ? uiText("加载中...") : message?.subject || uiText("邮件详情")}
          </DialogTitle>
        </DialogHeader>
        {message && (
          <div className="space-y-5">
            <div className="grid gap-3 rounded-lg border p-4 text-sm md:grid-cols-2">
              <MessageMeta
                label={uiText("所属邮箱")}
                value={message.mailboxAddress || message.recipientAddress || ""}
              />
              <MessageMeta label={uiText("所属用户")} value={message.ownerEmail || ""} />
              <div className="flex min-w-0 items-center gap-2">
                <MailSenderAvatar
                  name={adminSenderDisplayName(message)}
                  address={message.from}
                  brand={message.senderBrand}
                  icon={message.senderIcon}
                  remote={message.senderIconRemote}
                />
                <MessageMeta label={uiText("发件人")} value={adminSenderTitle(message)} />
              </div>
              <MessageMeta
                label={uiText("收件人")}
                value={message.recipientAddress || message.to?.join(", ") || ""}
              />
              <MessageMeta label={uiText("文件夹")} value={folderName(message.folder)} />
              <MessageMeta label={uiText("时间")} value={formatDate(message.receivedAt)} />
            </div>
            <MailRisk message={message} />
            {open && canLearnSpam(user, message) && (
              <SpamLearning key={message.id} userId={user.id} messageId={message.id} />
            )}
            <div className="overflow-hidden rounded-lg border">
              <MailHtmlFrame
                blockRemote={blockRemoteMailContent(message)}
                imageEndpoint={`/api/admin/messages/${encodeURIComponent(message.id)}/remote-images`}
                bodyHtml={message.bodyHtml}
                bodyText={message.bodyText || message.snippet}
              />
            </div>
            {message.attachments && message.attachments.length > 0 && (
              <div className="rounded-lg border p-4">
                <div className="mb-3 font-medium">{uiText("附件")}</div>
                <div className="space-y-2">
                  {message.attachments.map((attachment) => (
                    <MailAttachment
                      key={`${message.id}-${attachment.id}`}
                      {...attachment}
                      href={`/api/admin/attachments/${encodeURIComponent(attachment.id)}`}
                      allowed={canDownloadAttachments}
                      sizeLabel={formatBytes(attachment.sizeBytes)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function MessageMeta({ label, value }: { label: string; value: string }) {
  useUiLanguage()

  return (
    <div className="min-w-0">
      <div className="text-xs text-muted-foreground">{uiText(label)}</div>
      <div className="truncate font-medium">{value || "-"}</div>
    </div>
  )
}

function folderName(folder: string) {
  const labels: Record<string, string> = {
    Inbox: "收件箱",
    Sent: "已发送",
    Drafts: "草稿箱",
    Archive: "归档",
    Spam: "垃圾邮件",
    Trash: "回收站",
    Unregistered: "未注册收件",
  }
  return labels[folder] ? uiText(labels[folder]) : folder
}

function adminSenderDisplayName(message: MailMessage) {
  const fromName = decodeMimeHeader(message.fromName?.trim() || "")
  if (fromName) return fromName
  const text = decodeMimeHeader(message.from.trim())
  const namedAddress = text.match(/^"?([^"<]+?)"?\s*<[^>]+>$/)
  const name = namedAddress?.[1]?.trim()
  if (name) return name
  const address = text.match(/<([^>]+)>/)?.[1]?.trim() || text
  return address.split("@")[0]?.trim() || text || "未知发件人"
}

function adminSenderTitle(message: MailMessage) {
  const name = decodeMimeHeader(message.fromName?.trim() || "")
  const from = decodeMimeHeader(message.from)
  return name ? `${name} <${from}>` : from
}

const sendAuditEvents = ["accepted", "queued", "retry", "delivered", "failed", "canceled"]

function sendAuditEventLabel(event: string) {
  switch (event) {
    case "accepted":
      return "已接受"
    case "queued":
      return "已入队"
    case "retry":
      return "重试"
    case "delivered":
      return "已投递"
    case "failed":
      return "失败"
    case "canceled":
      return "已取消"
    default:
      return event || "-"
  }
}

function sendAuditBadgeVariant(event?: string) {
  if (event === "failed") return "destructive"
  if (event === "delivered" || event === "accepted") return "default"
  return "secondary"
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode
  label: string
  value: React.ReactNode
}) {
  useUiLanguage()

  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4 sm:gap-4 sm:p-5">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-muted text-foreground sm:h-10 sm:w-10">
          {icon}
        </div>
        <div className="min-w-0">
          <div className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{value}</div>
          <div className="text-xs text-muted-foreground">{uiText(label)}</div>
        </div>
      </CardContent>
    </Card>
  )
}
function InfoBox({ label, value }: { label: string; value: React.ReactNode }) {
  useUiLanguage()

  return (
    <div className="rounded-lg border p-4">
      <div className="text-xl font-semibold tracking-tight sm:text-2xl">{value}</div>
      <div className="text-xs text-muted-foreground">{uiText(label)}</div>
    </div>
  )
}
function Empty({ text }: { text: string }) {
  useUiLanguage()

  return (
    <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
      {uiText(text)}
    </div>
  )
}
function DomainBadgeRow({ domain }: { domain: Domain }) {
  useUiLanguage()

  return (
    <div className="flex items-center justify-between rounded-lg border p-3">
      <span className="font-medium">{domain.name}</span>
      <Badge variant={domain.dnsStatus === "ok" ? "default" : "secondary"}>
        {dnsStatusLabel(domain.dnsStatus)}
      </Badge>
    </div>
  )
}
function invalidateAdmin(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["admin"] })
  qc.invalidateQueries({ queryKey: ["mailboxes"] })
  qc.invalidateQueries({ queryKey: ["me"] })
}

function UserMailboxCell({ user }: { user: AdminUser }) {
  useUiLanguage()

  const mailboxes = user.mailboxes || []
  if (mailboxes.length === 0)
    return <span className="text-muted-foreground">{uiText("未绑定")}</span>
  return (
    <div className="space-y-1">
      <div className="text-xs text-muted-foreground">
        {uiText("邮箱数量 {0}", [user.mailboxCount])}
      </div>
      <div className="flex max-w-md flex-wrap gap-1">
        {mailboxes.slice(0, 2).map((mailbox) => (
          <Badge key={mailbox} variant="outline" className="break-all font-normal">
            {mailbox}
          </Badge>
        ))}
        {mailboxes.length > 2 && (
          <Badge variant="secondary">+{uiText("{0}", [mailboxes.length - 2])}</Badge>
        )}
      </div>
    </div>
  )
}

function UserSecurityBadge({ user }: { user: AdminUser }) {
  useUiLanguage()
  return (
    <Badge variant="outline" className="whitespace-nowrap">
      <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
      {uiText(user.twoFactorEnabled ? "双因素认证已启用" : "双因素认证未启用")}
    </Badge>
  )
}

function UserDetailsDialog({
  user,
  onClose,
  onRestoreFocus,
}: {
  user: AdminUser
  onClose: () => void
  onRestoreFocus: () => void
}) {
  useUiLanguage()
  const limits = user.limits
  const mailboxLimit = limits.maxMailboxes > 0 ? limits.maxMailboxes + user.mailboxQuotaBonus : 0
  const permissions = groupPermissionCatalog(
    (user.permissions || [])
      .filter((key) => Object.prototype.hasOwnProperty.call(permissionMessages, key))
      .map((key) => localizePermissionInfo({ key, ...permissionMessages[key] }))
  )
  const fields: { label: string; value: React.ReactNode }[] = [
    { label: "用户 ID", value: user.id },
    { label: "显示名称", value: user.displayName || "—" },
    { label: "登录邮箱", value: user.email },
    { label: "创建时间", value: formatDateTime(user.createdAt) },
    { label: "身份", value: <RoleBadge user={user} /> },
    { label: "状态", value: uiText(user.disabled ? "停用" : "正常") },
    { label: "双因素认证", value: uiText(user.twoFactorEnabled ? "已启用" : "未启用") },
    { label: "权限组", value: <UserPermissionGroupsCell user={user} /> },
  ]
  const quotaFields = [
    { label: "已用邮箱额度", value: uiText("{0}", [user.mailboxCount]) },
    { label: "累计创建邮箱", value: uiText("{0}", [user.mailboxesCreatedTotal]) },
    { label: "额外邮箱额度", value: uiText("{0}", [user.mailboxQuotaBonus]) },
    { label: "邮箱数量上限", value: limitText(mailboxLimit, "").trim() },
    { label: "每日新建邮箱上限", value: limitText(limits.maxMailboxesPerDay, "").trim() },
    { label: "附件上限 MB", value: limitText(limits.maxAttachmentMb, "").trim() },
    { label: "SMTP 每日收件人数", value: limitText(limits.smtpDailyLimit, "").trim() },
    { label: "SMTP 每分钟封数", value: limitText(limits.smtpMinuteLimit, "").trim() },
    { label: "IMAP 每分钟命令数", value: limitText(limits.imapMinuteLimit, "").trim() },
    { label: "POP3 每分钟命令数", value: limitText(limits.pop3MinuteLimit, "").trim() },
  ]
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        className="max-h-[90svh] overflow-y-auto sm:max-w-2xl"
        aria-describedby={undefined}
        data-lanqin-i18n-ignore
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onRestoreFocus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{uiText("用户详情")}</DialogTitle>
        </DialogHeader>
        <dl className="grid gap-4 sm:grid-cols-2">
          {fields.map(({ label, value }) => (
            <div key={label} className="min-w-0 space-y-1">
              <dt className="text-sm text-muted-foreground">{uiText(label)}</dt>
              <dd className="break-all text-sm font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <Separator />
        <section className="space-y-3">
          <h3 className="font-medium">{uiText("绑定邮箱（{0}）", [user.mailboxCount])}</h3>
          {user.mailboxes?.length ? (
            <div className="flex flex-wrap gap-2">
              {user.mailboxes.map((mailbox) => (
                <Badge key={mailbox} variant="outline" className="break-all font-normal">
                  {mailbox}
                </Badge>
              ))}
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">{uiText("未绑定")}</div>
          )}
        </section>
        <Separator />
        <section className="space-y-3">
          <h3 className="font-medium">{uiText("配额与限制")}</h3>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">{uiText("按当前拥有邮箱数计算")}</Badge>
            <Badge variant="outline">{uiText("删除邮箱会释放总额度")}</Badge>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2">
            {quotaFields.map(({ label, value }) => (
              <div
                key={label}
                className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm"
              >
                <dt className="text-muted-foreground">{uiText(label)}</dt>
                <dd className="shrink-0 font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <Separator />
        <section className="space-y-3">
          <h3 className="font-medium">{uiText("已授予权限")}</h3>
          {user.disabled && <Badge variant="secondary">{uiText("账号已停用，权限暂不可用")}</Badge>}
          {permissions.length ? (
            permissions.map(({ category, items }) => (
              <div key={category} className="space-y-2">
                <h4 className="text-sm text-muted-foreground">{category}</h4>
                <div className="flex flex-wrap gap-1">
                  {items.map((item) => (
                    <Badge key={item.key} variant="secondary" className="font-normal">
                      {item.label}
                    </Badge>
                  ))}
                </div>
              </div>
            ))
          ) : (
            <div className="text-sm text-muted-foreground">{uiText("未授予权限")}</div>
          )}
        </section>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {uiText("关闭")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function UserPermissionGroupsCell({ user }: { user: AdminUser }) {
  useUiLanguage()

  const groups = user.permissionGroups || []
  if (groups.length === 0)
    return <span className="text-muted-foreground">{uiText("普通用户")}</span>
  return (
    <div className="flex max-w-md flex-wrap gap-1">
      {groups.map((group) => (
        <Badge
          key={group.id}
          variant={group.id === "pg_super_admin" ? "default" : "secondary"}
          className="font-normal"
        >
          {group.id === "pg_super_admin" || group.id === "pg_regular_user"
            ? uiText(group.name)
            : group.name}
        </Badge>
      ))}
    </div>
  )
}

function assignableUserGroupIDs(user: AdminUser) {
  return (user.permissionGroupIds || []).filter(
    (id) => id !== "pg_super_admin" && id !== "pg_regular_user"
  )
}

function PermissionGroupPicker({
  groups,
  value,
  onChange,
}: {
  groups: PermissionGroup[]
  value: string[]
  onChange: (value: string[]) => void
}) {
  useUiLanguage()

  function toggle(groupID: string, checked: boolean) {
    onChange(
      checked ? Array.from(new Set([...value, groupID])) : value.filter((id) => id !== groupID)
    )
  }
  return (
    <div className="space-y-2">
      <Label>{uiText("权限组")}</Label>
      <div className="grid gap-2 md:grid-cols-2">
        {groups.map((group) => {
          const checked = value.includes(group.id)
          return (
            <label
              key={group.id}
              className="flex min-h-16 items-start gap-3 rounded-md border px-3 py-2"
            >
              <Checkbox
                checked={checked}
                onCheckedChange={(next) => toggle(group.id, next === true)}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">
                  {group.id === "pg_super_admin" || group.id === "pg_regular_user"
                    ? uiText(group.name)
                    : group.name}
                </span>
                <span className="line-clamp-2 text-xs text-muted-foreground">
                  {group.system ? uiText(group.description) : group.description}
                </span>
              </span>
            </label>
          )
        })}
      </div>
      {groups.length === 0 && <Empty text={uiText("暂无可分配权限组")} />}
    </div>
  )
}

function RoleBadge({ user }: { user: AdminUser }) {
  useUiLanguage()

  return (
    <div className="flex flex-wrap gap-1">
      <Badge variant={user.role === "admin" ? "default" : "secondary"}>
        {user.role === "admin" ? uiText("超级管理员") : uiText("普通用户")}
      </Badge>
      {user.protected && <Badge variant="outline">{uiText("默认账号")}</Badge>}
    </div>
  )
}

function UserActions({
  user,
  permissionGroups,
  onDelete,
}: {
  user: AdminUser
  permissionGroups: PermissionGroup[]
  onDelete?: () => void
}) {
  useUiLanguage()

  const me = useMe()
  const currentUser = me.data?.user
  const qc = useQueryClient()
  const { toast } = useToast()
  const [editOpen, setEditOpen] = React.useState(false)
  const [passwordOpen, setPasswordOpen] = React.useState(false)
  const [pendingStatus, setPendingStatus] = React.useState<boolean | null>(null)
  const canUpdate = hasPermission(currentUser, "admin.users.update")
  const canChangeStatus = canUpdate && (user.role !== "admin" || currentUser?.role === "admin")
  const canResetPassword = hasPermission(currentUser, "admin.users.reset_password")
  const resetTwoFactor = useMutation({
    mutationFn: () => api.resetUserTwoFactor(user.id),
    onSuccess: () => {
      invalidateAdmin(qc)
      toast({ title: "已重置双因素认证", description: "该用户的会话与 API Token 已同时失效" })
    },
    onError: (e) => toast({ title: "重置失败", description: errorMessage(e) }),
  })
  const update = useMutation({
    mutationFn: (payload: {
      displayName: string
      role: "admin" | "user"
      disabled: boolean
      permissionGroupIds?: string[]
    }) => api.updateUser(user.id, payload),
    onSuccess: () => {
      setPendingStatus(null)
      invalidateAdmin(qc)
      toast({ title: "用户已更新" })
    },
    onError: (e) => toast({ title: "更新失败", description: errorMessage(e) }),
  })
  function quickPatch(patch: Partial<{ role: "admin" | "user"; disabled: boolean }>) {
    const role = patch.role || user.role
    update.mutate({
      displayName: user.displayName,
      role,
      disabled: patch.disabled ?? user.disabled,
      permissionGroupIds: role === "user" ? assignableUserGroupIDs(user) : [],
    })
  }
  if (!canUpdate && !canResetPassword && !onDelete) return null
  return (
    <div className="flex shrink-0 items-center justify-end gap-1">
      {canChangeStatus && (
        <Button
          variant="outline"
          size="sm"
          disabled={user.protected || update.isPending}
          title={user.protected ? uiText("默认管理员不可停用") : undefined}
          aria-label={uiText(user.disabled ? "启用用户：{0}" : "停用用户：{0}", [user.email])}
          onClick={() => setPendingStatus(!user.disabled)}
        >
          {user.protected ? uiText("不可停用") : user.disabled ? uiText("启用") : uiText("停用")}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            disabled={update.isPending}
            aria-label={uiText("用户操作：{0}", [user.email])}
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canUpdate && (
            <DropdownMenuItem onSelect={() => setEditOpen(true)}>
              {uiText("编辑用户")}
            </DropdownMenuItem>
          )}
          {canResetPassword && (
            <DropdownMenuItem onSelect={() => setPasswordOpen(true)}>
              {uiText("重置密码")}
            </DropdownMenuItem>
          )}
          {canResetPassword && user.twoFactorEnabled && (
            <DropdownMenuItem
              disabled={resetTwoFactor.isPending}
              onSelect={() => resetTwoFactor.mutate()}
            >
              {uiText("重置双因素认证")}
            </DropdownMenuItem>
          )}
          {!user.protected && canUpdate && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => quickPatch({ role: user.role === "admin" ? "user" : "admin" })}
              >
                {user.role === "admin" ? uiText("设为普通用户") : uiText("设为超级管理员")}
              </DropdownMenuItem>
            </>
          )}
          {!user.protected && onDelete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive" onSelect={onDelete}>
                {uiText("删除用户")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={pendingStatus !== null}
        title={uiMessage(pendingStatus ? "确认停用用户 {0}？" : "确认启用用户 {0}？", [user.email])}
        confirmText={pendingStatus ? "停用用户" : "启用用户"}
        destructive={pendingStatus === true}
        pending={update.isPending}
        onOpenChange={(open) => {
          if (!open && !update.isPending) setPendingStatus(null)
        }}
        onConfirm={() => {
          if (pendingStatus !== null && canChangeStatus && !user.protected && !update.isPending)
            quickPatch({ disabled: pendingStatus })
        }}
      />
      {canUpdate && (
        <EditUserDialog
          user={user}
          permissionGroups={permissionGroups}
          open={editOpen}
          onOpenChange={setEditOpen}
        />
      )}
      {canResetPassword && (
        <ResetPasswordDialog user={user} open={passwordOpen} onOpenChange={setPasswordOpen} />
      )}
    </div>
  )
}

function CreateUserDialog({ permissionGroups }: { permissionGroups: PermissionGroup[] }) {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const [open, setOpen] = React.useState(false)
  const [role, setRole] = React.useState<"admin" | "user">("user")
  const [status, setStatus] = React.useState("active")
  const [permissionGroupIds, setPermissionGroupIds] = React.useState<string[]>([])
  const create = useMutation({
    mutationFn: (form: FormData) =>
      api.createUser({
        email: String(form.get("email") || ""),
        displayName: String(form.get("displayName") || ""),
        password: String(form.get("password") || ""),
        role,
        disabled: status === "disabled",
        permissionGroupIds: role === "user" ? permissionGroupIds : [],
      }),
    onSuccess: () => {
      invalidateAdmin(qc)
      setOpen(false)
      setPermissionGroupIds([])
      toast({ title: "用户已创建" })
    },
    onError: (e) => toast({ title: "创建失败", description: errorMessage(e) }),
  })
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="h-4 w-4" />
          {uiText("用户")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{uiText("创建用户")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            create.mutate(new FormData(event.currentTarget))
          }}
        >
          <Field
            name="email"
            label={uiText("登录邮箱")}
            type="email"
            placeholder="user@example.com"
          />
          <Field name="displayName" label={uiText("显示名称")} placeholder={uiText("用户名称")} />
          <Field name="password" label={uiText("初始密码")} type="password" minLength={8} />
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label={uiText("身份")}
              value={role}
              onValueChange={(value) => setRole(value as "admin" | "user")}
              items={[
                ["user", "普通用户"],
                ["admin", "超级管理员"],
              ]}
            />
            <SelectField
              label={uiText("状态")}
              value={status}
              onValueChange={setStatus}
              items={[
                ["active", "正常"],
                ["disabled", "停用"],
              ]}
            />
          </div>
          {role === "user" && (
            <PermissionGroupPicker
              groups={permissionGroups}
              value={permissionGroupIds}
              onChange={setPermissionGroupIds}
            />
          )}
          <DialogFooter>
            <Button disabled={create.isPending}>
              {create.isPending ? uiText("创建中...") : uiText("创建")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function MailboxActions({
  mailbox,
  users,
  canUpdate,
  onDelete,
}: {
  mailbox: MailboxType
  users: AdminUser[]
  canUpdate: boolean
  onDelete?: () => void
}) {
  useUiLanguage()

  const [open, setOpen] = React.useState(false)
  if (!canUpdate && !onDelete) return null
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon">
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canUpdate && (
            <DropdownMenuItem onSelect={() => setOpen(true)}>{uiText("编辑邮箱")}</DropdownMenuItem>
          )}
          {canUpdate && onDelete && <DropdownMenuSeparator />}
          {onDelete && (
            <DropdownMenuItem className="text-destructive" onSelect={onDelete}>
              {uiText("删除邮箱")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {canUpdate && (
        <EditMailboxDialog mailbox={mailbox} users={users} open={open} onOpenChange={setOpen} />
      )}
    </>
  )
}

function AliasActions({
  alias,
  onToggle,
  onDelete,
}: {
  alias: Alias
  onToggle?: () => void
  onDelete?: () => void
}) {
  useUiLanguage()

  if (!onToggle && !onDelete) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon">
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onToggle && (
          <DropdownMenuItem onSelect={onToggle}>
            {alias.enabled ? uiText("停用") : uiText("启用")}
          </DropdownMenuItem>
        )}
        {onToggle && onDelete && <DropdownMenuSeparator />}
        {onDelete && (
          <DropdownMenuItem className="text-destructive" onSelect={onDelete}>
            {uiText("删除别名")}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function EditUserDialog({
  user,
  permissionGroups,
  open,
  onOpenChange,
}: {
  user: AdminUser
  permissionGroups: PermissionGroup[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const [role, setRole] = React.useState(user.role)
  const [disabled, setDisabled] = React.useState(user.disabled ? "disabled" : "active")
  const [permissionGroupIds, setPermissionGroupIds] = React.useState<string[]>(
    assignableUserGroupIDs(user)
  )
  React.useEffect(() => {
    setRole(user.role)
    setDisabled(user.disabled ? "disabled" : "active")
    setPermissionGroupIds(assignableUserGroupIDs(user))
  }, [user, open])
  const mut = useMutation({
    mutationFn: (form: FormData) =>
      api.updateUser(user.id, {
        displayName: String(form.get("displayName") || ""),
        role,
        disabled: disabled === "disabled",
        permissionGroupIds: role === "user" ? permissionGroupIds : [],
      }),
    onSuccess: () => {
      invalidateAdmin(qc)
      onOpenChange(false)
      toast({ title: "用户已更新" })
    },
    onError: (e) => toast({ title: "更新失败", description: errorMessage(e) }),
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{uiText("编辑用户")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            mut.mutate(new FormData(e.currentTarget))
          }}
        >
          <Field name="email" label={uiText("登录邮箱")} value={user.email} readOnly />
          <Field name="displayName" label={uiText("显示名称")} defaultValue={user.displayName} />
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label={uiText("身份")}
              value={role}
              onValueChange={(value) => setRole(value as "admin" | "user")}
              items={[
                ["user", "普通用户"],
                ["admin", "超级管理员"],
              ]}
              disabled={user.protected}
            />
            <SelectField
              label={uiText("状态")}
              value={disabled}
              onValueChange={setDisabled}
              items={[
                ["active", "正常"],
                ["disabled", "停用"],
              ]}
              disabled={user.protected}
            />
          </div>
          {role === "user" && !user.protected && (
            <PermissionGroupPicker
              groups={permissionGroups}
              value={permissionGroupIds}
              onChange={setPermissionGroupIds}
            />
          )}
          <DialogFooter>
            <Button disabled={mut.isPending}>
              {mut.isPending ? uiText("保存中...") : uiText("保存")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ResetPasswordDialog({
  user,
  open,
  onOpenChange,
}: {
  user: AdminUser
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  useUiLanguage()

  const { toast } = useToast()
  const mut = useMutation({
    mutationFn: (form: FormData) =>
      api.resetUserPassword(user.id, String(form.get("password") || "")),
    onSuccess: () => {
      onOpenChange(false)
      toast({ title: "密码已重置" })
    },
    onError: (e) => toast({ title: "重置失败", description: errorMessage(e) }),
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{uiText("重置密码")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            mut.mutate(new FormData(e.currentTarget))
            e.currentTarget.reset()
          }}
        >
          <Field name="email" label={uiText("用户")} value={user.email} readOnly />
          <Field name="password" label={uiText("新密码")} type="password" minLength={8} />
          <DialogFooter>
            <Button disabled={mut.isPending}>
              {mut.isPending ? uiText("重置中...") : uiText("重置")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function EditMailboxDialog({
  mailbox,
  users,
  open,
  onOpenChange,
}: {
  mailbox: MailboxType
  users: AdminUser[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const [userId, setUserId] = React.useState(mailbox.userId)
  const [status, setStatus] = React.useState(mailbox.status)
  React.useEffect(() => {
    setUserId(mailbox.userId)
    setStatus(mailbox.status)
  }, [mailbox, open])
  const mut = useMutation({
    mutationFn: (form: FormData) =>
      api.updateMailbox(mailbox.id, {
        userId,
        displayName: String(form.get("displayName") || ""),
        quotaMb: Number(form.get("quotaMb") || 1024),
        status,
      }),
    onSuccess: () => {
      invalidateAdmin(qc)
      onOpenChange(false)
      toast({ title: "邮箱已更新" })
    },
    onError: (e) => toast({ title: "更新失败", description: errorMessage(e) }),
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{uiText("编辑邮箱")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            mut.mutate(new FormData(e.currentTarget))
          }}
        >
          <Field name="address" label={uiText("邮箱地址")} value={mailbox.address} readOnly />
          <SelectField
            label={uiText("归属用户")}
            value={userId}
            onValueChange={setUserId}
            items={users.filter((u) => !u.disabled).map((u) => [u.id, u.email])}
          />
          <div className="grid grid-cols-2 gap-3">
            <Field
              name="displayName"
              label={uiText("显示名称")}
              defaultValue={mailbox.displayName}
            />
            <Field
              name="quotaMb"
              label={uiText("配额 MB")}
              type="number"
              defaultValue={String(mailbox.quotaMb)}
            />
          </div>
          <SelectField
            label={uiText("状态")}
            value={status}
            onValueChange={setStatus}
            items={[
              ["active", "启用"],
              ["disabled", "停用"],
            ]}
          />
          <DialogFooter>
            <Button disabled={mut.isPending}>
              {mut.isPending ? uiText("保存中...") : uiText("保存")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CreateDomainDialog() {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const [open, setOpen] = React.useState(false)
  const mut = useMutation({
    mutationFn: (form: FormData) => api.createDomain(String(form.get("name"))),
    onSuccess: () => {
      invalidateAdmin(qc)
      setOpen(false)
      toast({ title: "域名已创建" })
    },
    onError: (e) => toast({ title: "创建失败", description: errorMessage(e) }),
  })
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Plus className="h-4 w-4" />
          {uiText("域名")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{uiText("添加域名")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            mut.mutate(new FormData(e.currentTarget))
          }}
        >
          <Field name="name" label={uiText("域名")} placeholder="example.com" />
          <DialogFooter>
            <Button disabled={mut.isPending}>{uiText("创建")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CreateMailboxDialog({ domains, users }: { domains: Domain[]; users: AdminUser[] }) {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const [open, setOpen] = React.useState(false)
  const [domainId, setDomainId] = React.useState("")
  const [userId, setUserId] = React.useState("")
  const activeUsers = users.filter((user) => !user.disabled)
  const selectedUserId = activeUsers.some((user) => user.id === userId) ? userId : ""
  React.useEffect(() => {
    if (!domainId && domains[0]) setDomainId(domains[0].id)
    const activeUser = users.find((user) => !user.disabled)
    if (!users.some((user) => user.id === userId && !user.disabled)) {
      setUserId(activeUser?.id || "")
    }
  }, [domains, domainId, users, userId])
  const mut = useMutation({
    mutationFn: (form: FormData) =>
      api.createMailbox({
        domainId,
        localPart: String(form.get("localPart")),
        displayName: String(form.get("displayName")),
        quotaMb: Number(form.get("quotaMb") || 1024),
        userId: selectedUserId,
      }),
    onSuccess: () => {
      invalidateAdmin(qc)
      setOpen(false)
      toast({ title: "邮箱已创建" })
    },
    onError: (e) => toast({ title: "创建失败", description: errorMessage(e) }),
  })
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4" />
          {uiText("添加邮箱")}
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} data-lanqin-i18n-ignore>
        <DialogHeader>
          <DialogTitle>{uiText("添加邮箱")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!selectedUserId) return
            mut.mutate(new FormData(e.currentTarget))
          }}
        >
          <DomainSelect domains={domains} value={domainId} onChange={setDomainId} />
          <div className="grid grid-cols-2 gap-3">
            <Field name="localPart" label={uiText("账号")} placeholder="alice" />
            <Field name="displayName" label={uiText("显示名")} placeholder="Alice" />
          </div>
          <SelectField
            label={uiText("所属用户")}
            value={selectedUserId}
            onValueChange={setUserId}
            items={activeUsers.map((user) => [user.id, user.email])}
            disabled={activeUsers.length === 0}
          />
          {activeUsers.length === 0 && <Empty text={uiText("请先在用户管理中创建并启用用户")} />}
          <Field name="quotaMb" label={uiText("配额 MB")} type="number" defaultValue="1024" />
          <DialogFooter>
            <Button disabled={mut.isPending || !domainId || !selectedUserId}>
              {mut.isPending ? uiText("创建中...") : uiText("添加邮箱")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CreateAliasDialog({ domains }: { domains: Domain[] }) {
  useUiLanguage()

  const qc = useQueryClient()
  const { toast } = useToast()
  const [open, setOpen] = React.useState(false)
  const [domainId, setDomainId] = React.useState("")
  React.useEffect(() => {
    if (!domainId && domains[0]) setDomainId(domains[0].id)
  }, [domains, domainId])
  const mut = useMutation({
    mutationFn: (form: FormData) =>
      api.createAlias({
        domainId,
        source: String(form.get("source")),
        destination: String(form.get("destination")),
        enabled: true,
      }),
    onSuccess: () => {
      invalidateAdmin(qc)
      setOpen(false)
      toast({ title: "别名已创建" })
    },
    onError: (e) => toast({ title: "创建失败", description: errorMessage(e) }),
  })
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Plus className="h-4 w-4" />
          {uiText("别名")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{uiText("创建别名/转发")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            mut.mutate(new FormData(e.currentTarget))
          }}
        >
          <DomainSelect domains={domains} value={domainId} onChange={setDomainId} />
          <Field
            name="source"
            label={uiText("来源")}
            placeholder={uiText("sales 或 sales@example.com")}
          />
          <Field name="destination" label={uiText("目标邮箱")} placeholder="alice@example.com" />
          <DialogFooter>
            <Button disabled={mut.isPending || !domainId}>{uiText("创建")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function DNSPanel({ domain, embedded = false }: { domain?: Domain; embedded?: boolean }) {
  useUiLanguage()

  const me = useMe()
  const user = me.data?.user
  const canCheckDNS = hasPermission(user, "admin.dns.check")
  const { toast } = useToast()
  const qc = useQueryClient()
  const records = useQuery({
    queryKey: ["dns-records", domain?.id],
    queryFn: () => api.dnsRecords(domain!.id),
    enabled: !!domain,
  })
  const check = useMutation({
    mutationFn: () => api.checkDns(domain!.id),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["admin", "domains"] })
      toast({
        title: res.status === "ok" ? "DNS 检测通过" : "DNS 检测未通过",
        description: Object.values(res.checks)
          .map((c) => c.message)
          .join("；"),
      })
    },
  })
  if (!domain)
    return (
      <Card>
        <CardContent className="p-6 text-muted-foreground">{uiText("请选择域名")}</CardContent>
      </Card>
    )
  const content = (
    <>
      <p className="mb-3 text-sm text-muted-foreground">
        {uiText("以下为需要在域名 DNS 管理中添加的记录：")}
      </p>
      <div className="space-y-3">
        {records.data?.items.map((r) => (
          <DNSRecordRow key={`${r.type}-${r.name}`} record={r} />
        ))}
      </div>
      {check.data && (
        <>
          <Separator className="my-4" />
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <CheckCircle2 className="h-4 w-4" />
            {uiText("检测结果")}
          </div>
          <div className="mt-2 space-y-2">
            {Object.entries(check.data.checks).map(([k, v]) => (
              <div key={k} className="flex items-center gap-2 text-sm">
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 ${v.ok ? "text-green-600" : "text-destructive"}`}
                />
                <span className="font-medium">{uiText(dnsCheckLabel(k))}:</span>{" "}
                {dnsCheckMessage(v.message, v.ok)}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
  const checkButton = canCheckDNS ? (
    <Button variant="outline" size="sm" onClick={() => check.mutate()} disabled={check.isPending}>
      <RefreshCcw className={cn("h-4 w-4", check.isPending && "animate-spin")} />
      {check.isPending ? uiText("检测中...") : uiText("检测")}
    </Button>
  ) : null
  const header = (
    <div className="flex items-center justify-between">
      <CardTitle>{uiText("DNS 记录")}</CardTitle>
      {checkButton}
    </div>
  )
  if (embedded)
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="font-medium">{uiText("DNS 记录")}</div>
          {checkButton}
        </div>
        {content}
      </div>
    )
  return (
    <Card>
      <CardHeader>{header}</CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  )
}

function dnsCheckLabel(key: string): string {
  if (key === "helo_spf") return "HELO SPF"
  return key.toUpperCase()
}

function dnsDescription(record: DNSRecord): string {
  if (record.type === "TXT" && record.name.startsWith("_dmarc"))
    return "声明域名的 DMARC 策略（如何处理未通过 SPF/DKIM 验证的邮件）。"
  if (record.type === "TXT" && record.value.includes("DKIM1"))
    return "DKIM 公钥。收件服务器用此密钥验证邮件是否由你发出。"
  if (record.type === "TXT" && record.value === "v=spf1 a -all")
    return "授权邮件服务器主机名用于 SMTP HELO，避免对方报告 HELO 未发布 SPF。"
  if (record.type === "TXT" && record.value.includes("spf1"))
    return "声明哪些服务器有权使用你的域名发件，防止伪造。"
  if (record.type === "MX")
    return uiText("确保 {0} 的 A 记录已指向你的服务器 IP，邮件才能到达。", [record.name])
  return ""
}

function DNSRecordRow({ record }: { record: DNSRecord }) {
  useUiLanguage()

  const { toast } = useToast()
  const text = `${record.type} ${record.name} ${record.value}`
  const desc = dnsDescription(record)
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <Badge variant="outline" className="font-mono">
          {record.type}
        </Badge>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1 text-xs"
          onClick={() => {
            navigator.clipboard.writeText(text)
            toast({ title: "已复制" })
          }}
        >
          <Copy className="h-3.5 w-3.5" />
          {uiText("复制")}
        </Button>
      </div>
      {desc && <p className="mb-2 text-xs text-muted-foreground">{uiText(desc)}</p>}
      <div className="break-all font-mono text-xs text-muted-foreground">
        <div>
          <span className="text-foreground">{uiText("名称：")}</span> {record.name}
        </div>
        <div>
          <span className="text-foreground">{uiText("值：")}</span> {record.value}
        </div>
        <div>
          <span className="text-foreground">TTL:</span> {uiText("{0}", [record.ttl])}s
        </div>
      </div>
    </div>
  )
}

function fieldValue(form: FormData, name: string, fallback: string) {
  const value = form.get(name)
  return value === null ? fallback : String(value)
}
function fieldNumber(form: FormData, name: string, fallback: number) {
  const value = form.get(name)
  if (value === null) return fallback
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}
function SwitchRow({
  label,
  checked,
  onCheckedChange,
  className = "",
}: {
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  className?: string
}) {
  useUiLanguage()

  return (
    <div className={`flex min-h-14 items-center justify-between gap-4 ${className}`}>
      <Label className="text-base font-medium">{uiText(label)}</Label>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  )
}
function Field({
  label,
  required = true,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  useUiLanguage()

  return (
    <div className="space-y-2">
      <Label>{uiText(label)}</Label>
      <Input required={required} {...props} />
    </div>
  )
}
function SelectField({
  label,
  value,
  onValueChange,
  items,
  disabled = false,
}: {
  label: string
  value: string
  onValueChange: (value: string) => void
  items: string[][]
  disabled?: boolean
}) {
  useUiLanguage()

  return (
    <div className="space-y-2">
      <Label>{uiText(label)}</Label>
      <Select value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {uiText(label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
function DomainSelect({
  domains,
  value,
  onChange,
}: {
  domains: Domain[]
  value: string
  onChange: (value: string) => void
}) {
  useUiLanguage()

  return (
    <div className="space-y-2">
      <Label>{uiText("域名")}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue placeholder={uiText("选择域名")} />
        </SelectTrigger>
        <SelectContent>
          {domains.map((d) => (
            <SelectItem key={d.id} value={d.id}>
              {d.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
