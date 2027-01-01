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
  Language,
  useLanguage,
} from "@/lib/language"
import { errorMessage } from "@/lib/ui-errors"
import {
  ComposeDraftSession,
  trackDraftWrite,
  waitForDraftWrite,
  type ComposeFields,
  type ComposeSnapshot,
} from "@/lib/compose-attachments"
import { LanguageSelector } from "@/components/language-selector"
import { BrandMark } from "@/components/site-brand"
import { AnnouncementCenter } from "@/components/announcement-center"

import * as React from "react"
import { useMailSearch } from "@/hooks/use-mail-search"
import { createLocalReadWriter } from "@/lib/mail-read-cache"
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { Node, mergeAttributes, type Editor } from "@tiptap/core"
import { DOMParser as ProseMirrorDOMParser } from "@tiptap/pm/model"
import { EditorContent, useEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import LinkExtension from "@tiptap/extension-link"
import ImageExtension from "@tiptap/extension-image"
import TextAlign from "@tiptap/extension-text-align"
import Placeholder from "@tiptap/extension-placeholder"
import {
  BackgroundColor,
  Color,
  FontFamily,
  FontSize,
  TextStyle,
} from "@tiptap/extension-text-style"
import { useNavigate, useSearchParams } from "react-router-dom"
import type { ImperativePanelHandle } from "react-resizable-panels"
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Archive,
  ArrowLeft,
  Bold,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Clock3,
  Code2,
  Copy,
  Ellipsis,
  Eraser,
  Eye,
  FileText,
  Forward,
  Highlighter,
  History,
  Image,
  Inbox,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  List,
  ListOrdered,
  Mail,
  MailCheck,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Pencil,
  PencilLine,
  Plus,
  Quote,
  Redo2,
  RefreshCcw,
  Reply,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Signature,
  SlidersHorizontal,
  Smile,
  Star,
  Strikethrough,
  Sun,
  Trash2,
  Type,
  Underline,
  Undo2,
  X,
} from "lucide-react"
import {
  api,
  ExternalImapAccount,
  ListResponse,
  Mailbox,
  MailFolder,
  MailLabel,
  MailMessage,
  SendPayload,
  ScheduledSend,
  SendQueueItem,
  SendQueueAuditEvent,
  SendQueueStatus,
  PermissionLimits,
} from "@/lib/api"
import {
  cn,
  decodeMimeHeader,
  formatBytes,
  formatDate,
  formatDateTime,
  generateLabelColor,
} from "@/lib/utils"
import { applyTheme, getInitialTheme } from "@/lib/theme"
import { useDisplayMode } from "@/lib/display-mode"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Label } from "@/components/ui/label"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { ConfirmDialog } from "@/components/confirm-dialog"
import {
  escapeHtml,
  htmlComposerValue,
  htmlContainsMeaningfulContent,
  plainTextComposerValue,
  plainTextToHtml,
  plainTextToHtmlFragment,
  quotedComposerValue,
  sanitizeComposerHtml,
  stripHtml,
  blockRemoteMailContent,
  withoutRemoteContent,
  withPrefix,
  type ComposerValue,
} from "@/components/mail-content"
import {
  defaultScheduledSendValue,
  defaultScheduleStartValue,
  durationLabel,
  formatTimeOnly,
  normalizeSchedule,
  parseScheduleStart,
  reminderLabel,
  repeatLabel,
  scheduledSendPresets,
  scheduleToFile,
  toDateTimeLocalValue,
  type ScheduleDraft,
} from "@/components/mail-schedule-utils"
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
import { MailHtmlFrame } from "@/components/mail-html-frame"
import { MailRisk } from "@/components/mail-risk"
import { MailSenderAvatar } from "@/components/sender-avatar"
import { AttachmentPreviewScope, MailAttachment } from "@/components/mail-attachment"
import { useMe } from "@/hooks/use-me"
import { useIsMobile } from "@/hooks/use-mobile"
import { useToast } from "@/hooks/use-toast"
import { hasPermission } from "@/lib/permissions"

const folderIcons: Record<string, React.ReactNode> = {
  inbox: <Inbox className="h-4 w-4" />,
  sent: <Send className="h-4 w-4" />,
  drafts: <FileText className="h-4 w-4" />,
  archive: <Archive className="h-4 w-4" />,
  spam: <Trash2 className="h-4 w-4" />,
  trash: <Trash2 className="h-4 w-4" />,
}
const folderLabels: Record<string, string> = {
  Inbox: "收件箱",
  Sent: "已发送",
  Drafts: "草稿箱",
  Archive: "归档",
  Spam: "垃圾邮件",
  Trash: "回收站",
}

type ComposeDraft = {
  key: string
  replyToMessageId?: string
  id?: string
  mailboxId?: string
  to?: string
  cc?: string
  bcc?: string
  subject?: string
  text?: string
  html?: string
  files?: File[]
  isDraft?: boolean
}
type MailFilter = "all" | "unread" | "starred" | "attachments"
type MailView = "folder" | "starred" | "label" | "scheduled" | "sendQueue" | "external"
type MailListResponse = { items?: MailMessage[]; nextCursor?: string; totalCount?: number }
type MailPageSize = 20 | 30 | 50
type PendingConfirm = {
  title: UiText
  description?: UiText
  confirmText: string
  onConfirm: () => void
}
type MailNotificationState = { latestId: string; latestReceivedAt: string }
type ComposeSendIntent = {
  title: string
  description: UiText
  confirmText: string
  onConfirm: () => void
}
type MessageContextMenuState = { message: MailMessage; x: number; y: number }
type SidebarContextMenuState = { item: MailMenuItem; x: number; y: number }
type FolderDropTarget = { key: string; edge: "before" | "after" | "end" }

const MAIL_PAGE_SIZE_KEY = "lanqin:mail-page-size"

function getInitialMailPageSize(): MailPageSize {
  const stored = Number(localStorage.getItem(MAIL_PAGE_SIZE_KEY))
  return stored === 20 || stored === 50 ? stored : 30
}

async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<unknown>
) {
  let nextIndex = 0
  let hasError = false
  let firstError: unknown
  const workerCount = Math.min(Math.max(1, limit), items.length)
  const workers = Array.from({ length: workerCount }, async () => {
    while (!hasError) {
      const index = nextIndex++
      if (index >= items.length) return
      try {
        await task(items[index], index)
      } catch (error) {
        hasError = true
        firstError = error
      }
    }
  })
  await Promise.all(workers)
  if (hasError) throw firstError
}

type MailMenuItem =
  | {
      type: "starred"
      key: string
      label: string
      icon: React.ReactNode
      count: number
      order: number
    }
  | {
      type: "scheduled"
      key: string
      label: string
      icon: React.ReactNode
      count: number
      order: number
    }
  | {
      type: "sendQueue"
      key: string
      label: string
      icon: React.ReactNode
      count: number
      order: number
    }
  | {
      type: "folder"
      key: string
      folderId: string
      folderName: string
      label: string
      icon: React.ReactNode
      count: number
      custom: boolean
      order: number
    }

// Radix measures its content with a display: table wrapper. A long mail field can
// make that wrapper wider than the viewport; only the mail lists need a vertical-only layout.
const mailListScrollClassName = "min-h-0 flex-1 [&_[data-radix-scroll-area-viewport]>div]:!block"

const filterLabels: Record<MailFilter, string> = {
  all: "全部邮件",
  unread: "未读邮件",
  starred: "星标邮件",
  attachments: "有附件",
}

export function MailPage() {
  const qc = useQueryClient()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [urlParams, setURLParams] = useSearchParams()
  const deepLinkMailboxId = urlParams.get("mailboxId") || ""
  const deepLinkMessageId = urlParams.get("messageId") || ""
  const me = useMe()
  const [folder, setFolder] = React.useState("Inbox")
  const [mailView, setMailView] = React.useState<MailView>("folder")
  const [selectedLabelId, setSelectedLabelId] = React.useState("")
  const { input: searchInput, query, inputProps: searchInputProps } = useMailSearch()
  const [messagePageIndex, setMessagePageIndex] = React.useState(0)
  const [messagePageSize, setMessagePageSize] = React.useState<MailPageSize>(getInitialMailPageSize)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [compactSelectedIds, setCompactSelectedIds] = React.useState<string[]>([])
  const [composeOpen, setComposeOpen] = React.useState(false)
  const [composeDraft, setComposeDraft] = React.useState<ComposeDraft | undefined>()
  const [classicSidebarCollapsed, setSidebarCollapsed] = React.useState(false)
  const [mailFilter, setMailFilter] = React.useState<MailFilter>("all")
  const [selectedMailboxId, setSelectedMailboxId] = React.useState(
    () => localStorage.getItem("lanqin:selected-mailbox") || ""
  )
  const [selectedExternalAccountId, setSelectedExternalAccountId] = React.useState("")
  const [expandedExternalAccountIds, setExpandedExternalAccountIds] = React.useState<string[]>([])
  const [externalFolder, setExternalFolder] = React.useState("INBOX")
  const [darkMode, setDarkMode] = React.useState(getInitialTheme)
  const [language] = useLanguage()
  const [displayMode] = useDisplayMode()
  const isMobile = useIsMobile()
  const template = useFrontTemplate()
  const { desktop: DesktopLayout, reader: ReaderLayout, mobileDock: MobileDock } = template
  const iconNavigation = isMobile ? !!MobileDock : template.iconNavigation
  const { desktop: ClassicDesktop, reader: ClassicReader } = frontTemplateLayouts.classic
  const customLayout = template.desktopId !== "classic"
  const sidebarCollapsed = !isMobile && classicSidebarCollapsed
  React.useEffect(() => {
    if (isMobile || customLayout) setSidebarCollapsed(false)
  }, [isMobile, customLayout])
  const [refreshing, setRefreshing] = React.useState(false)
  const [listAutoRefreshing, setListAutoRefreshing] = React.useState(false)
  const [lastAutoRefreshAt, setLastAutoRefreshAt] = React.useState<Date | null>(null)
  const [bulkPending, setBulkPending] = React.useState(false)
  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null)
  const [cancelingScheduledId, setCancelingScheduledId] = React.useState("")
  const [sendQueueStatus, setSendQueueStatus] = React.useState<SendQueueStatus | "all">("all")
  const [sendQueueMessageId, setSendQueueMessageId] = React.useState("")
  const [sendQueueRecipient, setSendQueueRecipient] = React.useState("")
  const [sendQueueFrom, setSendQueueFrom] = React.useState("")
  const [sendQueueTo, setSendQueueTo] = React.useState("")
  const [sendQueueAuditId, setSendQueueAuditId] = React.useState("")
  const [sendQueuePendingId, setSendQueuePendingId] = React.useState("")
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false)
  const [labelEditMode, setLabelEditMode] = React.useState(false)
  const [newLabelEditing, setNewLabelEditing] = React.useState(false)
  const [messageContextMenu, setMessageContextMenu] =
    React.useState<MessageContextMenuState | null>(null)
  const [sidebarContextMenu, setSidebarContextMenu] =
    React.useState<SidebarContextMenuState | null>(null)
  const [folderDialogOpen, setFolderDialogOpen] = React.useState(false)
  const [draggingFolderId, setDraggingFolderId] = React.useState("")
  const [folderDropTarget, setFolderDropTarget] = React.useState<FolderDropTarget | null>(null)
  const sidebarPanelRef = React.useRef<ImperativePanelHandle>(null)
  const themeMountedRef = React.useRef(false)
  const mailNotifyStateRef = React.useRef<Record<string, MailNotificationState>>({})
  const mailAudioContextRef = React.useRef<AudioContext | null>(null)
  const user = me.data?.user
  const canAccessMail = hasPermission(user, "mail.access")
  const canReadMail = hasPermission(user, "mail.messages.read")
  const canSendMail = hasPermission(user, "mail.messages.send")
  const canManageDrafts = hasPermission(user, "mail.messages.drafts")
  const canScheduleMail = hasPermission(user, "mail.messages.schedule")
  const canOrganizeMail = hasPermission(user, "mail.messages.organize")
  const canManageLabels = hasPermission(user, "mail.labels.manage")
  const hasAttachmentPermission = hasPermission(user, "mail.attachments.download")
  const canManageSignatures = hasPermission(user, "mail.signatures.manage")
  const publicSettings = useQuery({ queryKey: ["public-settings"], queryFn: api.publicSettings })
  const externalImapEnabled = publicSettings.data?.externalImapEnabled ?? false

  const mailboxList = useQuery({
    queryKey: ["mailboxes", "mine"],
    queryFn: api.myMailboxes,
    enabled: canAccessMail,
  })
  const externalMailAccounts = useQuery({
    queryKey: ["mail-external-accounts"],
    queryFn: api.externalMailAccounts,
    enabled: canAccessMail && canReadMail && externalImapEnabled,
  })
  const selectedExternalAccount = React.useMemo(
    () =>
      externalImapEnabled
        ? externalMailAccounts.data?.items.find((item) => item.id === selectedExternalAccountId)
        : undefined,
    [externalImapEnabled, externalMailAccounts.data?.items, selectedExternalAccountId]
  )
  const externalFolders = useQuery({
    queryKey: ["mail-external-folders", selectedExternalAccountId],
    queryFn: () => api.externalFolders(selectedExternalAccountId),
    enabled: !!selectedExternalAccountId && canReadMail && externalImapEnabled,
  })
  const externalMessagesStoredLocally = selectedExternalAccount?.storageMode === "local"
  const selectedMailbox = React.useMemo(() => {
    const items = mailboxList.data?.items || []
    return items.find((item) => item.id === selectedMailboxId) || items[0]
  }, [mailboxList.data?.items, selectedMailboxId])
  const activeMailboxId = selectedMailbox?.id || ""
  const selectedMailboxOwned = selectedMailbox?.access !== "read"
  const canDownloadAttachments =
    hasAttachmentPermission &&
    (selectedMailboxOwned || selectedMailbox?.shareAllowsAttachments !== false)
  const canSendSelectedMailbox = canSendMail && selectedMailboxOwned
  const canManageSelectedDrafts = canManageDrafts && selectedMailboxOwned
  const draftReadScope = React.useRef({
    mailboxId: activeMailboxId,
    canManage: canManageSelectedDrafts,
  })
  React.useLayoutEffect(() => {
    draftReadScope.current = { mailboxId: activeMailboxId, canManage: canManageSelectedDrafts }
  }, [activeMailboxId, canManageSelectedDrafts])
  const canScheduleSelectedMailbox = canScheduleMail && selectedMailboxOwned
  const canOrganizeSelectedMailbox = canOrganizeMail && selectedMailboxOwned
  const canManageSelectedLabels = canManageLabels && selectedMailboxOwned
  const restrictedSharedMailbox =
    selectedMailbox?.access === "read" && selectedMailbox.shareScope === "custom"
  const hasMailboxes = (mailboxList.data?.items.length || 0) > 0
  const folders = useQuery({
    queryKey: ["folders", activeMailboxId],
    queryFn: () => api.folders(activeMailboxId),
    enabled: !!activeMailboxId && canReadMail,
  })
  const labels = useQuery({
    queryKey: ["labels", activeMailboxId],
    queryFn: () => api.labels(activeMailboxId),
    enabled: !!activeMailboxId && (canReadMail || canManageLabels),
  })
  const sharedSelectionReady =
    !restrictedSharedMailbox ||
    mailView === "external" ||
    (mailView === "folder" && !!folders.data?.items.some((item) => item.name === folder)) ||
    (mailView === "label" && !!labels.data?.items.some((item) => item.id === selectedLabelId)) ||
    (mailView === "starred" && !!selectedMailbox?.shareIncludesStarred)
  const canViewSendQueue = canReadMail && selectedMailboxOwned
  const sendQueueAudit = useQuery({
    queryKey: ["send-queue-audit", sendQueueAuditId],
    queryFn: () => api.sendQueueAudit(sendQueueAuditId),
    enabled: mailView === "sendQueue" && !!sendQueueAuditId && canViewSendQueue,
  })
  const mailRefreshInterval = publicSettings.data?.mailAutoRefresh
    ? Math.max(publicSettings.data.mailRefreshMs || 30000, 5000)
    : false
  const isPlainInboxView = mailView === "folder" && folder === "Inbox" && query.trim() === ""
  React.useEffect(() => {
    if (externalImapEnabled) return
    setSelectedExternalAccountId("")
    setExpandedExternalAccountIds([])
    if (mailView === "external") setMailView("folder")
  }, [externalImapEnabled, mailView])
  React.useEffect(() => {
    const ids = new Set((externalMailAccounts.data?.items || []).map((item) => item.id))
    setExpandedExternalAccountIds((current) => {
      const next = current.filter((id) => ids.has(id))
      return next.length === current.length ? current : next
    })
  }, [externalMailAccounts.data?.items])
  React.useEffect(() => {
    if (!restrictedSharedMailbox || !folders.isSuccess || !labels.isSuccess) return
    if (mailView === "folder" && folders.data.items.some((item) => item.name === folder)) return
    if (mailView === "label" && labels.data.items.some((item) => item.id === selectedLabelId))
      return
    if (mailView === "starred" && selectedMailbox?.shareIncludesStarred) return
    const firstFolder = folders.data.items[0]
    if (firstFolder) {
      setMailView("folder")
      setFolder(firstFolder.name)
      setSelectedLabelId("")
    } else if (labels.data.items[0]) {
      setMailView("label")
      setSelectedLabelId(labels.data.items[0].id)
    } else if (selectedMailbox?.shareIncludesStarred) {
      setMailView("starred")
      setSelectedLabelId("")
    }
    setSelectedId(null)
  }, [
    folder,
    folders.data?.items,
    folders.isSuccess,
    labels.data?.items,
    labels.isSuccess,
    mailView,
    restrictedSharedMailbox,
    selectedLabelId,
    selectedMailbox?.shareIncludesStarred,
  ])
  const messages = useInfiniteQuery({
    queryKey: [
      "messages",
      activeMailboxId,
      mailView,
      folder,
      selectedLabelId,
      query,
      messagePageSize,
    ],
    queryFn: ({ pageParam, signal }) => {
      const cursor = typeof pageParam === "string" ? pageParam : ""
      if (mailView === "starred")
        return api.starredMessages(query, cursor, activeMailboxId, messagePageSize, signal)
      if (mailView === "label")
        return api.labelMessages(
          selectedLabelId,
          query,
          cursor,
          activeMailboxId,
          messagePageSize,
          signal
        )
      return api.messages(folder, query, cursor, activeMailboxId, messagePageSize, signal)
    },
    initialPageParam: "",
    getNextPageParam: (lastPage) => lastPage.nextCursor || undefined,
    enabled:
      !!activeMailboxId &&
      canReadMail &&
      sharedSelectionReady &&
      mailView !== "scheduled" &&
      mailView !== "sendQueue" &&
      mailView !== "external" &&
      (mailView !== "label" || !!selectedLabelId),
  })
  const externalMessages = useInfiniteQuery({
    queryKey: [
      "external-messages",
      selectedExternalAccountId,
      externalFolder,
      query,
      messagePageSize,
    ],
    queryFn: ({ pageParam, signal }) =>
      api.externalMessages(
        selectedExternalAccountId,
        externalFolder,
        typeof pageParam === "string" ? pageParam : "",
        query,
        messagePageSize,
        signal
      ),
    initialPageParam: "",
    getNextPageParam: (lastPage) => lastPage.nextCursor || undefined,
    enabled:
      !!selectedExternalAccountId && canReadMail && mailView === "external" && externalImapEnabled,
  })
  // Only the page needed to render the mailbox (and authorization data for
  // restricted shares) is critical. Defer counts until the current list has
  // produced data or settled with an error; queue views load immediately.
  const ancillaryReady =
    !canReadMail ||
    mailView === "scheduled" ||
    mailView === "sendQueue" ||
    (mailView === "external"
      ? externalMessages.isSuccess || externalMessages.isError || !selectedExternalAccountId
      : messages.isSuccess || messages.isError)
  const inboxProbe = useQuery({
    queryKey: ["mail-notifications", activeMailboxId],
    queryFn: () => api.messages("Inbox", "", "", activeMailboxId),
    enabled:
      !!activeMailboxId &&
      canReadMail &&
      ancillaryReady &&
      !isPlainInboxView &&
      (!restrictedSharedMailbox || !!folders.data?.items.some((item) => item.name === "Inbox")),
    refetchInterval: mailRefreshInterval,
    refetchIntervalInBackground: true,
  })
  const scheduledSummary = useQuery({
    queryKey: ["scheduled-sends", activeMailboxId, "summary"],
    queryFn: () => api.scheduledSendsSummary(activeMailboxId),
    enabled: !!activeMailboxId && canScheduleSelectedMailbox && ancillaryReady,
    refetchInterval: mailView === "scheduled" ? 30000 : false,
  })
  const sendQueueSummary = useQuery({
    queryKey: ["send-queue", activeMailboxId, "summary"],
    queryFn: () => api.sendQueueSummary(activeMailboxId),
    enabled: !!activeMailboxId && canViewSendQueue && ancillaryReady,
    refetchInterval: mailView === "sendQueue" ? 15000 : false,
  })
  const mailStats = useQuery({
    queryKey: ["mail-stats", activeMailboxId],
    queryFn: () => api.mailStats(activeMailboxId),
    enabled:
      !!activeMailboxId &&
      selectedMailboxOwned &&
      hasPermission(user, "mail.stats.view") &&
      ancillaryReady,
  })
  const scheduledSends = useQuery({
    queryKey: ["scheduled-sends", activeMailboxId],
    queryFn: () => api.scheduledSends(activeMailboxId),
    enabled: !!activeMailboxId && canScheduleSelectedMailbox && mailView === "scheduled",
    refetchInterval: mailView === "scheduled" ? 30000 : false,
  })
  const sendQueue = useQuery({
    queryKey: [
      "send-queue",
      activeMailboxId,
      sendQueueStatus,
      sendQueueMessageId,
      sendQueueRecipient,
      sendQueueFrom,
      sendQueueTo,
    ],
    queryFn: () =>
      api.sendQueue({
        mailboxId: activeMailboxId,
        status: sendQueueStatus,
        messageId: sendQueueMessageId.trim(),
        recipient: sendQueueRecipient.trim(),
        from: datetimeLocalToISO(sendQueueFrom),
        to: datetimeLocalToISO(sendQueueTo),
      }),
    enabled: !!activeMailboxId && canViewSendQueue && mailView === "sendQueue",
    refetchInterval: mailView === "sendQueue" ? 15000 : false,
  })
  React.useEffect(() => {
    setMessagePageIndex(0)
    setCompactSelectedIds([])
  }, [
    activeMailboxId,
    externalFolder,
    folder,
    mailFilter,
    mailView,
    messagePageSize,
    query,
    selectedExternalAccountId,
    selectedLabelId,
  ])
  const detail = useQuery({
    queryKey: ["message", selectedId, mailView, selectedExternalAccountId],
    queryFn: () =>
      mailView === "external"
        ? api.externalMessage(selectedExternalAccountId, selectedId!)
        : api.message(selectedId!, { markRead: false }),
    enabled:
      !!selectedId &&
      canReadMail &&
      (mailView !== "external" || (!!selectedExternalAccountId && externalImapEnabled)),
  })
  const threadScope = JSON.stringify([
    user?.id,
    activeMailboxId,
    selectedMailbox?.access,
    selectedMailbox?.shareScope,
    selectedMailbox?.shareIncludesStarred,
    selectedMailbox?.shareAllowsAttachments,
  ])
  // The current authorized list already counts visible members. A fresh
  // singleton in an owned mailbox needs no second round trip; stale, missing
  // or shared counts still fall back to the permission-checked thread route.
  const selectedThreadCount = React.useMemo(() => {
    if (!selectedId) return undefined
    for (const page of messages.data?.pages || []) {
      const summary = page.items?.find((item) => item.id === selectedId)
      if (summary) return summary.threadCount
    }
    return undefined
  }, [messages.data, selectedId])
  const freshOwnedSingleton = selectedMailboxOwned && !messages.isStale && selectedThreadCount === 1
  const canFetchThread =
    !!selectedId &&
    canReadMail &&
    mailView !== "external" &&
    detail.data?.id === selectedId &&
    detail.data?.mailboxId === activeMailboxId &&
    !!detail.data?.threadId &&
    !freshOwnedSingleton
  const thread = useQuery({
    queryKey: ["message-thread", selectedId, threadScope],
    queryFn: () => api.messageThread(selectedId!),
    enabled: canFetchThread,
    staleTime: 0,
    gcTime: 0,
  })
  const conversationMessages =
    canFetchThread && thread.isSuccess && !thread.isFetching ? thread.data.items || [] : []

  const notificationItems = isPlainInboxView
    ? messages.data?.pages[0]?.items
    : inboxProbe.data?.items
  const autoRefreshing = Boolean(
    publicSettings.data?.mailAutoRefresh && (listAutoRefreshing || inboxProbe.isRefetching)
  )
  function updateCachedMessage(id: string, patch: Partial<MailMessage>) {
    qc.setQueryData(["message", id], (current: MailMessage | undefined) =>
      current ? { ...current, ...patch } : current
    )
    qc.setQueriesData(
      { queryKey: ["messages"] },
      (current: InfiniteData<MailListResponse> | undefined) => {
        if (!current?.pages) return current
        return {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            items: (page.items || []).map((message) =>
              message.id === id ? { ...message, ...patch } : message
            ),
          })),
        }
      }
    )
    qc.setQueriesData(
      { queryKey: ["external-messages"] },
      (current: InfiniteData<MailListResponse> | undefined) => {
        if (!current?.pages) return current
        return {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            items: (page.items || []).map((message) =>
              message.id === id ? { ...message, ...patch } : message
            ),
          })),
        }
      }
    )
  }
  const star = useMutation({
    mutationFn: ({ id, starred }: { id: string; starred: boolean }) => api.star(id, starred),
    onMutate: ({ id, starred }) => updateCachedMessage(id, { isStarred: starred }),
    onSuccess: async (_, variables) => {
      await qc.invalidateQueries({ queryKey: ["messages"] })
      await qc.invalidateQueries({ queryKey: ["message", variables.id] })
      await qc.invalidateQueries({ queryKey: ["mail-stats"] })
      await qc.invalidateQueries({ queryKey: ["labels"] })
    },
    onError: (error) => toast({ title: "操作失败", description: errorMessage(error) }),
  })
  const readSession = React.useMemo(
    () => ({ userId: user?.id, write: createLocalReadWriter(qc, api.markRead) }),
    [qc, user?.id]
  )
  const currentReadSession = React.useRef<typeof readSession>()
  React.useLayoutEffect(() => {
    currentReadSession.current = readSession
    return () => {
      currentReadSession.current = undefined
    }
  }, [readSession])
  function canWriteReadFlags() {
    return !!readSession.userId && currentReadSession.current === readSession
  }
  const markRead = useMutation({
    mutationFn: ({
      id,
      read,
      mailboxId,
      previousRead,
      userId,
    }: {
      id: string
      read: boolean
      mailboxId: string
      previousRead: boolean
      userId: string | undefined
    }) =>
      readSession.write(
        mailboxId,
        [{ id, isRead: previousRead }],
        read,
        () => userId === readSession.userId && canWriteReadFlags()
      ),
    onError: (error, { userId }) => {
      if (userId === readSession.userId && canWriteReadFlags())
        toast({ title: "操作失败", description: errorMessage(error) })
    },
  })
  function refreshExternalReadFlags(accountId: string) {
    return Promise.all([
      qc.invalidateQueries({ queryKey: ["external-messages", accountId] }),
      qc.invalidateQueries({ queryKey: ["mail-external-folders", accountId] }),
      qc.invalidateQueries({
        queryKey: ["message"],
        predicate: ({ queryKey }) => queryKey[2] === "external" && queryKey[3] === accountId,
      }),
    ])
  }
  const markExternalRead = useMutation({
    mutationFn: async ({ id, remoteId, read }: { id: string; remoteId: string; read: boolean }) => {
      if (!canWriteReadFlags()) return
      if (!externalMessagesStoredLocally) return api.markExternalRead(id, remoteId, read)
      await readSession.write(
        selectedExternalAccount?.mailboxId || activeMailboxId,
        [{ id: remoteId, isRead: !read }],
        read,
        canWriteReadFlags
      )
    },
    onMutate: ({ remoteId, read }) => {
      if (canWriteReadFlags()) updateCachedMessage(remoteId, { isRead: read })
      return readSession
    },
    onSettled: async (remoteResult, error, { id }, session) => {
      if (session !== readSession || !canWriteReadFlags()) return
      if (error) toast({ title: "操作失败", description: errorMessage(error) })
      await Promise.all([
        refreshExternalReadFlags(id),
        remoteResult && qc.invalidateQueries({ queryKey: ["folders"] }),
        remoteResult && qc.invalidateQueries({ queryKey: ["mail-stats"] }),
      ])
    },
  })
  const addLabel = useMutation({
    mutationFn: ({ id, label }: { id: string; label: MailLabel }) =>
      api.addLabel(id, { name: label.name, color: label.color }),
    onMutate: async ({ id, label }) => {
      await qc.cancelQueries({ queryKey: ["messages"] })
      if (selectedId) await qc.cancelQueries({ queryKey: ["message", selectedId] })
      const prevMessage = selectedId
        ? qc.getQueryData<MailMessage>(["message", selectedId])
        : undefined
      if (selectedId)
        qc.setQueryData<MailMessage>(["message", selectedId], (current) =>
          current ? { ...current, labels: [...(current.labels || []), label] } : current
        )
      qc.setQueriesData<InfiniteData<MailListResponse>>({ queryKey: ["messages"] }, (current) =>
        current
          ? {
              ...current,
              pages: current.pages.map((page) => ({
                ...page,
                items: (page.items || []).map((m) =>
                  m.id === id ? { ...m, labels: [...(m.labels || []), label] } : m
                ),
              })),
            }
          : current
      )
      return { prevMessage }
    },
    onError: (_error, _vars, context) => {
      if (selectedId && context?.prevMessage)
        qc.setQueryData(["message", selectedId], context.prevMessage)
      qc.invalidateQueries({ queryKey: ["messages"] })
      toast({ title: "添加标签失败" })
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["messages"] })
      qc.invalidateQueries({ queryKey: ["labels"] })
    },
  })
  const removeLabel = useMutation({
    mutationFn: ({ id, labelId }: { id: string; labelId: string }) => api.removeLabel(id, labelId),
    onMutate: async ({ id, labelId }) => {
      await qc.cancelQueries({ queryKey: ["messages"] })
      if (selectedId) await qc.cancelQueries({ queryKey: ["message", selectedId] })
      const prevMessage = selectedId
        ? qc.getQueryData<MailMessage>(["message", selectedId])
        : undefined
      if (selectedId)
        qc.setQueryData<MailMessage>(["message", selectedId], (current) =>
          current
            ? { ...current, labels: (current.labels || []).filter((l) => l.id !== labelId) }
            : current
        )
      qc.setQueriesData<InfiniteData<MailListResponse>>({ queryKey: ["messages"] }, (current) =>
        current
          ? {
              ...current,
              pages: current.pages.map((page) => ({
                ...page,
                items: (page.items || []).map((m) =>
                  m.id === id
                    ? { ...m, labels: (m.labels || []).filter((l) => l.id !== labelId) }
                    : m
                ),
              })),
            }
          : current
      )
      return { prevMessage }
    },
    onError: (_error, _vars, context) => {
      if (selectedId && context?.prevMessage)
        qc.setQueryData(["message", selectedId], context.prevMessage)
      qc.invalidateQueries({ queryKey: ["messages"] })
      toast({ title: "移除标签失败" })
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["messages"] })
      qc.invalidateQueries({ queryKey: ["labels"] })
    },
  })
  const createLabel = useMutation({
    mutationFn: (name: string) => api.createLabel({ mailboxId: activeMailboxId, name }),
    onMutate: async (name) => {
      await qc.cancelQueries({ queryKey: ["labels"] })
      const prevLabels = qc.getQueryData<ListResponse<MailLabel>>(["labels", activeMailboxId])
      const tempLabel: MailLabel = { id: `temp-${Date.now()}`, name, color: "" }
      qc.setQueryData<ListResponse<MailLabel>>(["labels", activeMailboxId], (current) =>
        current
          ? { ...current, items: [...(current.items || []), tempLabel] }
          : { items: [tempLabel] }
      )
      return { prevLabels }
    },
    onError: (_error, _name, context) => {
      if (context?.prevLabels) qc.setQueryData(["labels", activeMailboxId], context.prevLabels)
      toast({ title: "创建标签失败" })
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["labels"] }),
  })
  const deleteLabel = useMutation({
    mutationFn: (id: string) => api.deleteLabel(id, activeMailboxId),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: ["labels"] })
      await qc.cancelQueries({ queryKey: ["messages"] })
      if (selectedId) await qc.cancelQueries({ queryKey: ["message", selectedId] })
      const prevLabels = qc.getQueryData<ListResponse<MailLabel>>(["labels", activeMailboxId])
      const prevMessage = selectedId
        ? qc.getQueryData<MailMessage>(["message", selectedId])
        : undefined
      qc.setQueryData<ListResponse<MailLabel>>(["labels", activeMailboxId], (current) =>
        current ? { ...current, items: (current.items || []).filter((l) => l.id !== id) } : current
      )
      if (selectedId)
        qc.setQueryData<MailMessage>(["message", selectedId], (current) =>
          current
            ? { ...current, labels: (current.labels || []).filter((l) => l.id !== id) }
            : current
        )
      qc.setQueriesData<InfiniteData<MailListResponse>>({ queryKey: ["messages"] }, (current) =>
        current
          ? {
              ...current,
              pages: current.pages.map((page) => ({
                ...page,
                items: (page.items || []).map((m) => ({
                  ...m,
                  labels: (m.labels || []).filter((l) => l.id !== id),
                })),
              })),
            }
          : current
      )
      return { prevLabels, prevMessage }
    },
    onSuccess: (_data, id) => {
      if (mailView === "label" && selectedLabelId === id) {
        setMailView("folder")
        setFolder("Inbox")
        setSelectedLabelId("")
        setSelectedId(null)
      }
    },
    onError: (_error, _id, context) => {
      if (context?.prevLabels) qc.setQueryData(["labels", activeMailboxId], context.prevLabels)
      if (selectedId && context?.prevMessage)
        qc.setQueryData(["message", selectedId], context.prevMessage)
      qc.invalidateQueries({ queryKey: ["messages"] })
      toast({ title: "删除标签失败" })
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["labels"] })
      qc.invalidateQueries({ queryKey: ["messages"] })
    },
  })
  const del = useMutation({
    mutationFn: (id: string) => api.delete(id),
    onSuccess: async () => {
      setSelectedId(null)
      setPendingConfirm(null)
      await qc.invalidateQueries({ queryKey: ["messages"] })
      await qc.invalidateQueries({ queryKey: ["folders"] })
      await qc.invalidateQueries({ queryKey: ["mail-stats"] })
      await qc.invalidateQueries({ queryKey: ["labels"] })
      toast({ title: "已删除" })
    },
    onError: (error) => toast({ title: "删除失败", description: errorMessage(error) }),
  })
  const move = useMutation({
    mutationFn: ({ id, folder }: { id: string; folder: string }) => api.move(id, folder),
    onSuccess: async (_, { id }) => {
      setSelectedId((current) => (current === id ? null : current))
      qc.removeQueries({ queryKey: ["message", id] })
      await qc.invalidateQueries({ queryKey: ["messages"] })
      await qc.invalidateQueries({ queryKey: ["folders"] })
      await qc.invalidateQueries({ queryKey: ["mail-stats"] })
      await qc.invalidateQueries({ queryKey: ["labels"] })
      toast({ title: "已移动" })
    },
    onError: () => toast({ title: "移动失败，请稍后重试。", variant: "destructive" }),
  })
  const cancelScheduledSend = useMutation({
    mutationFn: (item: ScheduledSend) => api.cancelScheduledSend(item.id),
    onMutate: (item) => setCancelingScheduledId(item.id),
    onSuccess: async (_, item) => {
      await qc.invalidateQueries({ queryKey: ["scheduled-sends"] })
      toast({ title: item.status === "failed" ? "已移除失败记录" : "已取消定时发送" })
    },
    onError: (error) =>
      toast({
        title: "操作失败",
        description: errorMessage(error),
      }),
    onSettled: () => setCancelingScheduledId(""),
  })
  const createFolder = useMutation({
    mutationFn: (name: string) => api.createFolder({ mailboxId: activeMailboxId, name }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["folders"] })
      setFolderDialogOpen(false)
      openFolder(created.name)
      toast({ title: "文件夹已创建" })
    },
    onError: (error) =>
      toast({
        title: "创建文件夹失败",
        description: errorMessage(error),
      }),
  })
  const reorderFolders = useMutation({
    mutationFn: (items: { id: string; sortOrder: number }[]) =>
      api.reorderFolders({
        mailboxId: activeMailboxId,
        folderIds: items.map((item) => item.id),
        folders: items,
      }),
    onMutate: async (items) => {
      await qc.cancelQueries({ queryKey: ["folders", activeMailboxId] })
      const previous = qc.getQueryData<ListResponse<MailFolder>>(["folders", activeMailboxId])
      qc.setQueryData<ListResponse<MailFolder>>(["folders", activeMailboxId], (current) => {
        if (!current?.items) return current
        const order = new Map(items.map((item) => [item.id, item.sortOrder]))
        return {
          ...current,
          items: current.items
            .map((item) =>
              order.has(item.id)
                ? { ...item, sortOrder: order.get(item.id) || item.sortOrder }
                : item
            )
            .sort(compareMailFolders),
        }
      })
      return { previous }
    },
    onError: (error, _items, context) => {
      if (context?.previous) qc.setQueryData(["folders", activeMailboxId], context.previous)
      toast({
        title: "文件夹排序失败",
        description: errorMessage(error),
      })
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["folders", activeMailboxId] }),
  })
  const deleteFolder = useMutation({
    mutationFn: (item: Extract<MailMenuItem, { type: "folder" }>) =>
      api.deleteFolder(item.folderId, activeMailboxId),
    onSuccess: async (result, item) => {
      setPendingConfirm(null)
      if (mailView === "folder" && folder === item.folderName) {
        setFolder("Inbox")
        setSelectedId(null)
      }
      await refreshMailData()
      toast({
        title: "文件夹已删除",
        description:
          result.moved > 0 ? uiMessage("已将 {0} 封邮件移回收件箱", [result.moved]) : undefined,
      })
    },
    onError: (error) =>
      toast({
        title: "删除文件夹失败",
        description: errorMessage(error),
      }),
  })
  const retrySendQueue = useMutation({
    mutationFn: (item: SendQueueItem) => api.retrySendQueue(item.id),
    onMutate: (item) => setSendQueuePendingId(item.id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["send-queue"] })
      await qc.invalidateQueries({ queryKey: ["send-queue-audit"] })
      toast({ title: "已重新加入发送队列" })
    },
    onError: (error) =>
      toast({
        title: "重试失败",
        description: errorMessage(error),
      }),
    onSettled: () => setSendQueuePendingId(""),
  })
  const cancelSendQueue = useMutation({
    mutationFn: (item: SendQueueItem) => api.cancelSendQueue(item.id),
    onMutate: (item) => setSendQueuePendingId(item.id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["send-queue"] })
      await qc.invalidateQueries({ queryKey: ["send-queue-audit"] })
      toast({ title: "已取消发送任务" })
    },
    onError: (error) =>
      toast({
        title: "取消失败",
        description: errorMessage(error),
      }),
    onSettled: () => setSendQueuePendingId(""),
  })
  async function writeReadBatch(items: MailMessage[], read: boolean) {
    if (!canOrganizeSelectedMailbox || !canWriteReadFlags()) return false
    const external = mailView === "external" ? selectedExternalAccount : undefined
    if (mailView === "external" && !externalMessagesStoredLocally) return false
    const mailboxId = external?.mailboxId || activeMailboxId
    try {
      await readSession.write(mailboxId, items, read, canWriteReadFlags)
    } finally {
      if (canWriteReadFlags()) {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["labels", mailboxId] }),
          external && refreshExternalReadFlags(external.id),
        ])
      }
    }
    return canWriteReadFlags()
  }
  type MarkAllReadRequest = { items: MailMessage[]; session: typeof readSession }
  const markAllRead = useMutation({
    mutationFn: async ({ items, session }: MarkAllReadRequest) => {
      if (session !== readSession) return
      const unread = items.filter((message) => !message.isRead)
      if (await writeReadBatch(unread, true)) return unread.length
    },
    onSuccess: (count, { session }) => {
      if (count === undefined || session !== readSession || !canWriteReadFlags()) return
      toast({
        title: count > 0 ? uiMessage("已标记 {0} 封邮件为已读", [count]) : "当前没有未读邮件",
      })
    },
    onError: (error, { session }) => {
      if (session === readSession && canWriteReadFlags())
        toast({ title: "操作失败", description: errorMessage(error) })
    },
  })

  React.useEffect(() => {
    if (!mailboxList.isSuccess) return
    const items = mailboxList.data?.items || []
    if (items.length === 0) {
      if (selectedMailboxId) {
        setSelectedMailboxId("")
        setSelectedId(null)
      }
      localStorage.removeItem("lanqin:selected-mailbox")
      return
    }
    if (!selectedMailboxId || !items.some((item) => item.id === selectedMailboxId)) {
      setSelectedMailboxId(items[0].id)
    }
  }, [mailboxList.isSuccess, mailboxList.data?.items, selectedMailboxId])

  React.useEffect(() => {
    if (selectedMailboxId) localStorage.setItem("lanqin:selected-mailbox", selectedMailboxId)
    else localStorage.removeItem("lanqin:selected-mailbox")
  }, [selectedMailboxId])

  React.useEffect(() => {
    setSelectedId(null)
    setMailFilter("all")
  }, [mailView])

  React.useEffect(() => {
    if (!deepLinkMailboxId || !deepLinkMessageId || !mailboxList.isSuccess) return
    const target = mailboxList.data?.items.find((item) => item.id === deepLinkMailboxId)
    if (!target) {
      toast({ title: "无法打开邮件", description: "邮件链接无效或当前账号无权访问" })
      const next = new URLSearchParams(urlParams)
      next.delete("mailboxId")
      next.delete("messageId")
      setURLParams(next, { replace: true })
      return
    }
    if (selectedMailboxId !== target.id) {
      setSelectedMailboxId(target.id)
      return
    }
    if (mailView !== "folder" || folder !== "Inbox") {
      setSelectedExternalAccountId("")
      setSelectedLabelId("")
      setMailView("folder")
      setFolder("Inbox")
      setMailFilter("all")
      return
    }
    setSelectedId(deepLinkMessageId)
    const next = new URLSearchParams(urlParams)
    next.delete("mailboxId")
    next.delete("messageId")
    setURLParams(next, { replace: true })
  }, [
    deepLinkMailboxId,
    deepLinkMessageId,
    folder,
    mailView,
    mailboxList.data?.items,
    mailboxList.isSuccess,
    selectedMailboxId,
    setURLParams,
    toast,
    urlParams,
  ])

  React.useEffect(() => {
    setCompactSelectedIds([])
  }, [selectedMailboxId, mailView, folder, selectedLabelId, query, displayMode])

  React.useEffect(() => {
    applyTheme(darkMode, themeMountedRef.current)
    themeMountedRef.current = true
  }, [darkMode])

  React.useEffect(() => {
    const unlock = () => {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AudioContextCtor && !mailAudioContextRef.current) {
        const ctx = new AudioContextCtor()
        mailAudioContextRef.current = ctx
        if (ctx.state === "suspended") void ctx.resume()
      }
      if ("Notification" in window && Notification.permission === "default") {
        void Notification.requestPermission()
      }
    }
    window.addEventListener("pointerdown", unlock, { once: true })
    window.addEventListener("keydown", unlock, { once: true })
    return () => {
      window.removeEventListener("pointerdown", unlock)
      window.removeEventListener("keydown", unlock)
    }
  }, [])

  React.useEffect(() => {
    if (!activeMailboxId || !notificationItems) return
    const items = notificationItems
    const latest = items[0]
    const nextState = { latestId: latest?.id || "", latestReceivedAt: latest?.receivedAt || "" }
    const prevState = mailNotifyStateRef.current[activeMailboxId]
    if (!prevState) {
      mailNotifyStateRef.current[activeMailboxId] = nextState
      return
    }
    if (nextState.latestReceivedAt < prevState.latestReceivedAt) return
    const newMessages = items.filter(
      (item) => item.receivedAt > prevState.latestReceivedAt && item.id !== prevState.latestId
    )
    mailNotifyStateRef.current[activeMailboxId] = nextState
    if (newMessages.length === 0) return

    void qc.invalidateQueries({ queryKey: ["folders"] })
    void qc.invalidateQueries({ queryKey: ["mail-stats"] })
    void qc.invalidateQueries({ queryKey: ["labels"] })

    const first = newMessages[0]
    const firstSender = senderDisplayName(first)
    const title =
      newMessages.length > 1
        ? uiMessage("收到 {0} 封新邮件", [newMessages.length])
        : uiMessage("新邮件：{0}", [first.subject || uiMessage("(无主题)")])
    const description =
      newMessages.length > 1
        ? uiMessage("{0} 等发来新邮件", [firstSender])
        : uiMessage("{0}", [`${firstSender}${first.snippet ? ` · ${first.snippet}` : ""}`])
    const openFirstMessage = () => {
      setMailView("folder")
      setFolder("Inbox")
      setSelectedId(first.id)
    }
    toast({
      title,
      description,
      onClick: openFirstMessage,
      onKeyDown: (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          openFirstMessage()
        }
      },
      role: "button",
      tabIndex: 0,
    })
    playIncomingMailSound(mailAudioContextRef)
    if ("Notification" in window && Notification.permission === "granted") {
      const notification = new Notification(uiText(title), {
        body: uiText(description),
        tag: `lanqin-mail-${activeMailboxId}`,
      })
      notification.onclick = () => {
        window.focus()
        openFirstMessage()
        notification.close()
      }
    }
  }, [activeMailboxId, notificationItems, qc, toast])

  React.useEffect(() => {
    const events = new EventSource("/api/events", { withCredentials: true })
    events.addEventListener("sync", () => {
      qc.invalidateQueries({ queryKey: ["folders"] })
      qc.invalidateQueries({ queryKey: ["mail-stats"] })
      qc.invalidateQueries({ queryKey: ["labels"] })
      qc.invalidateQueries({ queryKey: ["mail-notifications"] })
    })
    return () => events.close()
  }, [qc])

  React.useEffect(() => {
    if (
      !mailRefreshInterval ||
      !activeMailboxId ||
      !canReadMail ||
      !sharedSelectionReady ||
      mailView === "scheduled" ||
      mailView === "sendQueue"
    )
      return
    if (mailView === "label" && !selectedLabelId) return
    if (mailView === "external" && (!externalImapEnabled || !selectedExternalAccountId)) return

    let stopped = false
    let inFlight = false
    const probeFirstPage = async () => {
      if (inFlight || stopped) return
      const queryKey =
        mailView === "external"
          ? ["external-messages", selectedExternalAccountId, externalFolder, query, messagePageSize]
          : ["messages", activeMailboxId, mailView, folder, selectedLabelId, query, messagePageSize]
      const initial = qc.getQueryData<InfiniteData<MailListResponse>>(queryKey)
      if (!initial?.pages[0] || qc.isFetching({ queryKey, exact: true })) return
      inFlight = true
      setListAutoRefreshing(true)
      let received = false
      try {
        const nextPage =
          mailView === "external"
            ? await api.externalMessages(
                selectedExternalAccountId,
                externalFolder,
                "",
                query,
                messagePageSize
              )
            : mailView === "starred"
              ? await api.starredMessages(query, "", activeMailboxId, messagePageSize)
              : mailView === "label"
                ? await api.labelMessages(
                    selectedLabelId,
                    query,
                    "",
                    activeMailboxId,
                    messagePageSize
                  )
                : await api.messages(folder, query, "", activeMailboxId, messagePageSize)
        received = true
        const current = qc.getQueryData<InfiniteData<MailListResponse>>(queryKey)
        // A switch, mutation or competing refetch may supersede this probe.
        // Do not let an old result overwrite the newer cache.
        if (stopped || current !== initial || qc.isFetching({ queryKey, exact: true })) return
        if (JSON.stringify(initial.pages[0]) === JSON.stringify(nextPage)) return
        if (initial.pages.length === 1) {
          qc.setQueryData<InfiniteData<MailListResponse>>(queryKey, {
            ...initial,
            pages: [nextPage],
          })
        } else {
          // Rebuild subsequent cursors if earlier messages changed.
          await qc.invalidateQueries({ queryKey, exact: true })
        }
      } catch {
        // A transient probe failure should not replace the currently displayed mailbox data.
      } finally {
        inFlight = false
        if (!stopped) {
          if (received) setLastAutoRefreshAt(new Date())
          setListAutoRefreshing(false)
        }
      }
    }
    const timer = window.setInterval(() => void probeFirstPage(), mailRefreshInterval)
    return () => {
      stopped = true
      window.clearInterval(timer)
      setListAutoRefreshing(false)
    }
  }, [
    activeMailboxId,
    canReadMail,
    externalFolder,
    externalImapEnabled,
    folder,
    mailRefreshInterval,
    mailView,
    messagePageSize,
    qc,
    query,
    selectedExternalAccountId,
    selectedLabelId,
    sharedSelectionReady,
  ])

  React.useEffect(() => {
    if (publicSettings.data?.mailAutoRefresh && inboxProbe.dataUpdatedAt > 0 && !isPlainInboxView) {
      setLastAutoRefreshAt(new Date(inboxProbe.dataUpdatedAt))
    }
  }, [inboxProbe.dataUpdatedAt, isPlainInboxView, publicSettings.data?.mailAutoRefresh])

  const viewingSpam =
    mailView === "external"
      ? externalFolders.data?.items.some(
          (item) => item.name === externalFolder && item.role === "Spam"
        )
      : mailView === "folder" && folder === "Spam"
  const selected = detail.data && viewingSpam ? { ...detail.data, spamFolder: true } : detail.data
  const restoreSpam =
    selected?.folder === "Spam" &&
    !selected.externalAccountId &&
    mailView !== "external" &&
    canOrganizeSelectedMailbox &&
    selected.mailboxId === activeMailboxId
      ? () => move.mutate({ id: selected.id, folder: "Inbox" })
      : undefined
  const messagePages =
    (mailView === "external" ? externalMessages.data?.pages : messages.data?.pages) || []
  const currentMessagePage = messagePages[messagePageIndex] || messagePages[0]
  const summaries = currentMessagePage?.items || []
  // A remote IMAP summary has no signed body. Only use the opened message's
  // result for its own row, never for other mail from the same address.
  const allMessages =
    selected?.externalAccountId && (selected.senderBrand || selected.senderIcon)
      ? summaries.map((item) =>
          item.externalAccountId === selected.externalAccountId &&
          item.id === selected.id &&
          item.from === selected.from &&
          item.messageId === selected.messageId &&
          item.subject === selected.subject
            ? {
                ...item,
                senderBrand: selected.senderBrand,
                senderIcon: selected.senderIcon,
                senderIconRemote: selected.senderIconRemote,
              }
            : item
        )
      : summaries
  const messageTotalCount = currentMessagePage?.totalCount
  React.useEffect(() => {
    if (
      messagePageIndex > 0 &&
      currentMessagePage &&
      (currentMessagePage.items?.length || 0) === 0
    ) {
      setMessagePageIndex((page) => Math.max(0, page - 1))
    }
  }, [currentMessagePage, messagePageIndex])
  const visibleMessages = allMessages.filter((message) => {
    if (mailFilter === "unread") return !message.isRead
    if (mailFilter === "starred") return message.isStarred
    if (mailFilter === "attachments") return message.hasAttachments
    return true
  })
  const unreadCount = allMessages.filter((message) => !message.isRead).length
  const starredCount =
    (selectedMailboxOwned && hasPermission(user, "mail.stats.view")
      ? mailStats.data?.starredMessages
      : undefined) ?? (mailView === "starred" ? allMessages.length : 0)
  const scheduledItems = canScheduleSelectedMailbox ? scheduledSends.data?.items || [] : []
  const scheduledDraftIds = new Set(
    canScheduleSelectedMailbox ? scheduledSummary.data?.draftIds || [] : []
  )
  const scheduledCount = canScheduleSelectedMailbox
    ? (scheduledSummary.data?.count ?? scheduledItems.length)
    : 0
  const scheduledQuery = searchInput.trim().toLowerCase()
  const visibleScheduledItems = scheduledQuery
    ? scheduledItems.filter((item) =>
        [item.subject, item.snippet, ...(item.to || [])]
          .join(" ")
          .toLowerCase()
          .includes(scheduledQuery)
      )
    : scheduledItems
  const sendQueueItems = canViewSendQueue ? sendQueue.data?.items || [] : []
  const sendQueueCount = canViewSendQueue ? (sendQueueSummary.data?.count ?? 0) : 0
  const visibleSendQueueItems = sendQueueItems
  const includeStarredView =
    selectedMailboxOwned ||
    selectedMailbox?.shareScope === "all" ||
    !!selectedMailbox?.shareIncludesStarred
  const mailMenuItems = buildMailMenuItems(
    folders.data?.items || [],
    starredCount,
    includeStarredView,
    selectedMailbox?.access === "read" && selectedMailbox.shareScope === "custom",
    canScheduleSelectedMailbox ? scheduledCount : 0,
    canScheduleSelectedMailbox,
    canViewSendQueue ? sendQueueCount : 0,
    canViewSendQueue
  )
  const externalAccountItems = externalImapEnabled ? externalMailAccounts.data?.items || [] : []
  const externalFolderItems = externalImapEnabled ? externalFolders.data?.items || [] : []
  const labelItems = labels.data?.items || []
  const selectedLabel = labelItems.find((item) => item.id === selectedLabelId)
  const viewTitle =
    mailView === "external"
      ? `${selectedExternalAccount?.name || uiText("外部邮箱")} · ${folderLabels[externalFolder] ? uiText(folderLabels[externalFolder]) : externalFolder}`
      : mailView === "sendQueue"
        ? uiText("发送队列")
        : mailView === "scheduled"
          ? uiText("待发送")
          : mailView === "starred"
            ? uiText("星标邮件")
            : mailView === "label"
              ? selectedLabel?.name || uiText("标签")
              : folderLabels[folder]
                ? uiText(folderLabels[folder])
                : folder
  const emptyMessage = getEmptyMessage(
    mailView,
    mailView === "external" ? externalFolder : folder,
    allMessages.length
  )
  const visibleMessageIds = visibleMessages.map((message) => message.id)
  const selectedCountOnPage = compactSelectedIds.filter((id) =>
    visibleMessageIds.includes(id)
  ).length
  const compactAllSelected =
    visibleMessageIds.length > 0 && selectedCountOnPage === visibleMessageIds.length
  const compactSomeSelected = selectedCountOnPage > 0 && !compactAllSelected
  const hasPreviousMessagePage = messagePageIndex > 0
  const hasNextMessagePage =
    !!messagePages[messagePageIndex + 1] || !!currentMessagePage?.nextCursor
  const messagePageLoading =
    mailView === "external" ? externalMessages.isFetchingNextPage : messages.isFetchingNextPage
  function toggleCompactSelectAll(checked: boolean) {
    setCompactSelectedIds(checked ? visibleMessageIds : [])
  }
  function toggleCompactSelect(messageId: string, checked: boolean) {
    setCompactSelectedIds((ids) =>
      checked ? Array.from(new Set([...ids, messageId])) : ids.filter((id) => id !== messageId)
    )
  }
  function setMailPageSize(size: MailPageSize) {
    localStorage.setItem(MAIL_PAGE_SIZE_KEY, String(size))
    setMessagePageSize(size)
    setMessagePageIndex(0)
    setCompactSelectedIds([])
  }
  function previousMessagePage() {
    if (!hasPreviousMessagePage) return
    setMessagePageIndex((page) => Math.max(0, page - 1))
    setCompactSelectedIds([])
  }
  async function nextMessagePage() {
    if (!hasNextMessagePage || messagePageLoading) return
    const nextIndex = messagePageIndex + 1
    if (messagePages[nextIndex]) {
      setMessagePageIndex(nextIndex)
      setCompactSelectedIds([])
      return
    }
    const result =
      mailView === "external"
        ? await externalMessages.fetchNextPage()
        : await messages.fetchNextPage()
    if (result.data?.pages[nextIndex]) {
      setMessagePageIndex(nextIndex)
      setCompactSelectedIds([])
    }
  }
  async function refreshMailData() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["messages"] }),
      qc.invalidateQueries({ queryKey: ["external-messages"] }),
      qc.invalidateQueries({ queryKey: ["mail-external-folders"] }),
      qc.invalidateQueries({ queryKey: ["mail-external-accounts"] }),
      qc.invalidateQueries({ queryKey: ["folders"] }),
      qc.invalidateQueries({ queryKey: ["mail-stats"] }),
      qc.invalidateQueries({ queryKey: ["labels"] }),
      qc.invalidateQueries({ queryKey: ["scheduled-sends"] }),
      qc.invalidateQueries({ queryKey: ["send-queue"] }),
    ])
  }
  async function runBulkAction(action: BulkAction) {
    if (!canOrganizeSelectedMailbox) return
    const ids = compactSelectedIds.filter((id) => visibleMessageIds.includes(id))
    if (ids.length === 0) return
    if (action === "delete") {
      setPendingConfirm({
        title: "删除所选邮件？",
        description: uiMessage("将删除当前选中的 {0} 封邮件，此操作无法从邮件列表中恢复。", [
          ids.length,
        ]),
        confirmText: "删除邮件",
        onConfirm: () => runConfirmedBulkAction("delete", ids),
      })
      return
    }
    await runConfirmedBulkAction(action, ids)
  }
  async function runConfirmedBulkAction(action: BulkAction, ids: string[]) {
    const updatingRead = action === "read" || action === "unread"
    setBulkPending(true)
    try {
      if (updatingRead) {
        const selectedIds = new Set(ids)
        const items = allMessages.filter((item) => selectedIds.has(item.id))
        if (!(await writeReadBatch(items, action === "read"))) return
      } else if (action === "star" || action === "unstar") {
        const starred = action === "star"
        await runWithConcurrency(ids, 4, (id) => api.star(id, starred))
      } else if (action === "delete") {
        await runWithConcurrency(ids, 4, (id) => api.delete(id))
      } else {
        const target = action === "archive" ? "Archive" : action === "trash" ? "Trash" : "Spam"
        await runWithConcurrency(ids, 4, (id) => api.move(id, target))
      }
      if (selectedId && ids.includes(selectedId)) setSelectedId(null)
      setCompactSelectedIds([])
      setPendingConfirm(null)
      if (!updatingRead) await refreshMailData()
      toast({ title: uiMessage("已处理 {0} 封邮件", [ids.length]) })
    } catch (error) {
      if (updatingRead && !canWriteReadFlags()) return
      toast({
        title: "批量操作失败",
        description: errorMessage(error),
      })
    } finally {
      setBulkPending(false)
    }
  }
  function confirmDeleteMessage(message: MailMessage) {
    setPendingConfirm({
      title: "删除这封邮件？",
      description: uiMessage("邮件“{0}”将被删除。", [message.subject || uiMessage("无主题")]),
      confirmText: "删除邮件",
      onConfirm: () => del.mutate(message.id),
    })
  }
  function openCompose(draft?: ComposeDraft) {
    if (draft?.isDraft && !canManageSelectedDrafts) return
    if (!draft?.isDraft && !canSendSelectedMailbox) return
    setComposeDraft(draft || { key: `new-${Date.now()}` })
    setComposeOpen(true)
  }
  function openReply(message: MailMessage, all = false) {
    if (!canSendSelectedMailbox) return
    const self = [
      selectedMailbox?.address,
      message.externalAccountId ? selectedExternalAccount?.username : undefined,
      message.externalAccountId ? selectedExternalAccount?.oauthEmail : undefined,
    ]
      .map((address) => extractAddress(address).toLowerCase())
      .filter(Boolean)
    const seen = new Set(self)
    const unique = (addresses: string[]) =>
      cleanAddressList(addresses).filter((address) => {
        const normalized = address.toLowerCase()
        if (seen.has(normalized)) return false
        seen.add(normalized)
        return true
      })
    const sent =
      message.folder.toLowerCase() === "sent" &&
      self.includes(extractAddress(message.from).toLowerCase())
    const to = unique(sent ? message.to : [message.from, ...(all ? message.to : [])])
    const cc = all ? unique(message.cc) : []
    // Never copy Bcc recipients, and do not silently send to the current
    // account when replying to its own sent message.
    openCompose({
      key: `reply-${message.id}-${Date.now()}`,
      replyToMessageId: message.messageId,
      to: to.join(", "),
      cc: cc.join(", "),
      subject: withPrefix(message.subject, "Re:"),
      ...quoteMessage(message),
    })
  }
  function openForward(message: MailMessage) {
    if (!canSendSelectedMailbox) return
    openCompose({
      key: `forward-${message.id}-${Date.now()}`,
      subject: withPrefix(message.subject, "Fwd:"),
      ...quoteMessage(message),
    })
  }
  async function openDraft(message: MailMessage) {
    if (!canManageSelectedDrafts) return
    const stillInScope = () =>
      draftReadScope.current.mailboxId === activeMailboxId && draftReadScope.current.canManage
    try {
      await waitForDraftWrite(message.id)
      if (!stillInScope()) return
      if (canScheduleSelectedMailbox) {
        // A draft can be opened before the deferred sidebar request settles.
        // Recheck the selected mailbox before opening an editor.
        const summary = await qc.fetchQuery({
          queryKey: ["scheduled-sends", activeMailboxId, "summary"],
          queryFn: () => api.scheduledSendsSummary(activeMailboxId),
          staleTime: 0,
        })
        if (!stillInScope()) return
        if (summary.draftIds.includes(message.id)) {
          toast({
            title: "这封草稿已在待发送队列中",
            description: "请先取消定时发送，再继续编辑。",
          })
          openScheduled()
          return
        }
      }
      const detail = await api.message(message.id, { markRead: false })
      if (!stillInScope()) return
      const files = await attachmentFilesFromMessage(detail)
      if (!stillInScope()) return
      openCompose({
        key: `draft-${detail.id}-${Date.now()}`,
        id: detail.id,
        replyToMessageId: detail.replyToMessageId,
        mailboxId: detail.mailboxId,
        to: detail.to.join(", "),
        cc: detail.cc.join(", "),
        bcc: (detail.bcc || []).join(", "),
        subject: detail.subject === "(无主题)" ? "" : detail.subject,
        text: detail.bodyText || "",
        html: detail.bodyHtml || "",
        files,
        isDraft: true,
      })
      setSelectedId(null)
    } catch (error) {
      toast({
        title: "打开草稿失败",
        description: errorMessage(error),
      })
    }
  }
  function switchMailbox(mailboxId: string) {
    setSelectedMailboxId(mailboxId)
    setSelectedExternalAccountId("")
    setFolder("Inbox")
    setMailView("folder")
    setSelectedLabelId("")
    setSelectedId(null)
    setMailFilter("all")
    setMobileSidebarOpen(false)
  }
  function openFolder(nextFolder: string) {
    setSelectedExternalAccountId("")
    setFolder(nextFolder)
    setMailView("folder")
    setSelectedLabelId("")
    setSelectedId(null)
    setMailFilter("all")
    setMobileSidebarOpen(false)
  }
  function openStarred() {
    setSelectedExternalAccountId("")
    setMailView("starred")
    setSelectedLabelId("")
    setSelectedId(null)
    setMailFilter("all")
    setMobileSidebarOpen(false)
  }
  function openScheduled() {
    setSelectedExternalAccountId("")
    setMailView("scheduled")
    setSelectedLabelId("")
    setSelectedId(null)
    setMailFilter("all")
    setMobileSidebarOpen(false)
  }
  function openMessageContextMenu(event: React.MouseEvent, message: MailMessage) {
    if (mailView === "external") return
    event.preventDefault()
    event.stopPropagation()
    if (message.folder !== "Drafts") setSelectedId(message.id)
    setMessageContextMenu({ message, x: event.clientX, y: event.clientY })
  }
  function closeMessageContextMenu() {
    setMessageContextMenu(null)
  }
  function openSidebarContextMenu(event: React.MouseEvent, item: MailMenuItem) {
    event.preventDefault()
    event.stopPropagation()
    setSidebarContextMenu({ item, x: event.clientX, y: event.clientY })
  }
  function closeSidebarContextMenu() {
    setSidebarContextMenu(null)
  }
  function activateSidebarItem(item: MailMenuItem) {
    if (item.type === "starred") openStarred()
    else if (item.type === "scheduled") openScheduled()
    else if (item.type === "sendQueue") openSendQueue()
    else openFolder(item.folderName)
  }
  function openExternalFolder(account: ExternalImapAccount, folderName = "INBOX") {
    setSelectedExternalAccountId(account.id)
    setExpandedExternalAccountIds([account.id])
    setExternalFolder(folderName)
    setMailView("external")
    setSelectedLabelId("")
    setSelectedId(null)
    setMailFilter("all")
    setMobileSidebarOpen(false)
  }
  function toggleExternalAccount(account: ExternalImapAccount) {
    if (sidebarCollapsed) {
      openExternalFolder(account, "INBOX")
      return
    }
    const expanded = expandedExternalAccountIds.includes(account.id)
    if (expanded) {
      setExpandedExternalAccountIds((items) => items.filter((id) => id !== account.id))
      return
    }
    setExpandedExternalAccountIds([account.id])
    if (selectedExternalAccountId !== account.id || mailView !== "external") {
      openExternalFolder(account, "INBOX")
    }
  }
  function reorderCustomFolder(draggedId: string, target: FolderDropTarget) {
    if (!canOrganizeSelectedMailbox || reorderFolders.isPending) return
    const foldersByID = new Map((folders.data?.items || []).map((item) => [item.id, item]))
    const dragged = foldersByID.get(draggedId)
    if (!dragged || !isCustomMailFolder(dragged)) return
    const menuWithoutDragged = mailMenuItems.filter(
      (item) => !(item.type === "folder" && item.folderId === draggedId)
    )
    let insertIndex = menuWithoutDragged.length
    if (target.edge !== "end") {
      const targetIndex = menuWithoutDragged.findIndex((item) => item.key === target.key)
      if (targetIndex < 0) return
      insertIndex = target.edge === "before" ? targetIndex : targetIndex + 1
    }
    const draggedMenuItem: MailMenuItem = {
      type: "folder",
      key: dragged.id,
      folderId: dragged.id,
      folderName: dragged.name,
      label: folderLabels[dragged.name] ? uiText(folderLabels[dragged.name]) : dragged.name,
      icon: folderIcons[dragged.role] || <Inbox className="h-4 w-4" />,
      count: dragged.name === "Drafts" ? dragged.totalCount : dragged.unreadCount,
      custom: true,
      order: dragged.sortOrder,
    }
    const nextMenu = [...menuWithoutDragged]
    nextMenu.splice(insertIndex, 0, draggedMenuItem)
    const nextFolders = assignCustomFolderOrders(nextMenu)
    reorderFolders.mutate(nextFolders)
  }
  function moveSidebarFolder(item: MailMenuItem, action: "top" | "up" | "down" | "bottom") {
    if (item.type !== "folder" || !item.custom) return
    const currentIndex = mailMenuItems.findIndex((entry) => entry.key === item.key)
    if (currentIndex < 0) return
    if (action === "top") {
      reorderCustomFolder(item.folderId, {
        key: mailMenuItems[0]?.key || "__end__",
        edge: "before",
      })
      return
    }
    if (action === "bottom") {
      reorderCustomFolder(item.folderId, { key: "__end__", edge: "end" })
      return
    }
    const targetIndex = action === "up" ? currentIndex - 1 : currentIndex + 1
    const target = mailMenuItems[targetIndex]
    if (!target) return
    reorderCustomFolder(item.folderId, {
      key: target.key,
      edge: action === "up" ? "before" : "after",
    })
  }
  function confirmDeleteFolder(item: MailMenuItem) {
    if (item.type !== "folder" || !item.custom) return
    setPendingConfirm({
      title: uiMessage("删除文件夹“{0}”？", [item.label]),
      description: "文件夹内的邮件会移回收件箱，不会被删除。",
      confirmText: "删除文件夹",
      onConfirm: () => deleteFolder.mutate(item),
    })
  }
  function handleFolderDragStart(event: React.DragEvent, item: MailMenuItem) {
    if (item.type !== "folder" || !item.custom || sidebarCollapsed || !canOrganizeSelectedMailbox)
      return
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData("text/plain", item.folderId)
    setDraggingFolderId(item.folderId)
  }
  function handleFolderDragOver(event: React.DragEvent, item: MailMenuItem) {
    if (!draggingFolderId || item.key === draggingFolderId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
    const rect = event.currentTarget.getBoundingClientRect()
    setFolderDropTarget({
      key: item.key,
      edge: event.clientY < rect.top + rect.height / 2 ? "before" : "after",
    })
  }
  function handleFolderDrop(event: React.DragEvent, item: MailMenuItem) {
    if (!draggingFolderId) return
    event.preventDefault()
    const draggedId = event.dataTransfer.getData("text/plain") || draggingFolderId
    const rect = event.currentTarget.getBoundingClientRect()
    const edge = event.clientY < rect.top + rect.height / 2 ? "before" : "after"
    setDraggingFolderId("")
    setFolderDropTarget(null)
    reorderCustomFolder(draggedId, { key: item.key, edge })
  }
  function handleFolderDropEnd(event: React.DragEvent) {
    if (!draggingFolderId) return
    event.preventDefault()
    const draggedId = event.dataTransfer.getData("text/plain") || draggingFolderId
    setDraggingFolderId("")
    setFolderDropTarget(null)
    reorderCustomFolder(draggedId, { key: "__end__", edge: "end" })
  }
  function clearFolderDragState() {
    setDraggingFolderId("")
    setFolderDropTarget(null)
  }
  function runMessageContextAction(
    action:
      "open" | "reply" | "forward" | "read" | "star" | "archive" | "trash" | "spam" | "delete",
    message: MailMessage
  ) {
    closeMessageContextMenu()
    if (action === "open") {
      openMessage(message.id)
      return
    }
    if (action === "reply") {
      openReply(message)
      return
    }
    if (action === "forward") {
      openForward(message)
      return
    }
    if (action === "read") {
      if (mailView === "external" && selectedExternalAccountId)
        markExternalRead.mutate({
          id: selectedExternalAccountId,
          remoteId: message.id,
          read: !message.isRead,
        })
      else
        markRead.mutate({
          id: message.id,
          read: !message.isRead,
          mailboxId: message.mailboxId || activeMailboxId,
          previousRead: message.isRead,
          userId: user?.id,
        })
      return
    }
    if (action === "star") {
      if (mailView === "external" && !externalMessagesStoredLocally) return
      star.mutate({ id: message.id, starred: !message.isStarred })
      return
    }
    if (action === "archive") {
      if (mailView === "external" && !externalMessagesStoredLocally) return
      move.mutate({ id: message.id, folder: message.folder === "Archive" ? "Inbox" : "Archive" })
      return
    }
    if (action === "trash") {
      if (mailView === "external" && !externalMessagesStoredLocally) return
      move.mutate({ id: message.id, folder: "Trash" })
      return
    }
    if (action === "spam") {
      if (mailView === "external" && !externalMessagesStoredLocally) return
      move.mutate({ id: message.id, folder: "Spam" })
      return
    }
    if (mailView === "external" && !externalMessagesStoredLocally) return
    confirmDeleteMessage(message)
  }
  function openSendQueue() {
    setSelectedExternalAccountId("")
    setMailView("sendQueue")
    setSelectedLabelId("")
    setSelectedId(null)
    setMailFilter("all")
    setMobileSidebarOpen(false)
  }
  function openMessageSendTimeline(message: MailMessage) {
    if (!message.sendQueueId) return
    setSendQueueAuditId(message.sendQueueId)
  }
  function openLabel(labelId: string) {
    setSelectedExternalAccountId("")
    setSelectedLabelId(labelId)
    setMailView("label")
    setSelectedId(null)
    setMailFilter("all")
    setMobileSidebarOpen(false)
  }
  function openMessage(messageId: string | null) {
    if (!messageId) {
      setSelectedId(null)
      return
    }
    const message = allMessages.find((item) => item.id === messageId)
    if (mailView !== "external" && message?.folder === "Drafts" && canManageSelectedDrafts) {
      void openDraft(message)
      return
    }
    setSelectedId(messageId)
    if (message && !message.isRead && canOrganizeSelectedMailbox) {
      if (mailView === "external" && selectedExternalAccountId)
        markExternalRead.mutate({ id: selectedExternalAccountId, remoteId: message.id, read: true })
      else
        markRead.mutate({
          id: message.id,
          read: true,
          mailboxId: message.mailboxId || activeMailboxId,
          previousRead: message.isRead,
          userId: user?.id,
        })
    }
  }
  async function refreshMail() {
    if (refreshing || autoRefreshing) return
    setRefreshing(true)
    try {
      await refreshMailData()
      setLastAutoRefreshAt(new Date())
    } finally {
      setRefreshing(false)
    }
  }
  async function copyCurrentMailbox() {
    if (!selectedMailbox?.address) return
    await navigator.clipboard.writeText(selectedMailbox.address)
    toast({ title: "邮箱地址已复制" })
  }
  function openSettings() {
    navigate(urlParams.get("layout") === "classic" ? "/profile?layout=classic" : "/profile")
  }
  function accountControl(collapsed: boolean) {
    return (
      <AccountHeader
        collapsed={collapsed}
        name={me.data?.user.displayName || selectedMailbox?.address || "LanQin"}
        email={me.data?.user.email || selectedMailbox?.address}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((value) => !value)}
        onSettings={openSettings}
      />
    )
  }
  function mailboxControl(collapsed: boolean, className?: string) {
    return (
      <div className={cn("flex min-w-0 gap-2", collapsed && "justify-center", className)}>
        <MailboxSwitcher
          collapsed={collapsed}
          mailboxes={mailboxList.data?.items || []}
          selectedMailbox={selectedMailbox}
          onSelect={switchMailbox}
        />
        {!collapsed && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 shrink-0 rounded-md"
            onClick={copyCurrentMailbox}
            disabled={!selectedMailbox}
          >
            <Copy className="h-4 w-4" />
          </Button>
        )}
      </div>
    )
  }
  function composeControl(collapsed: boolean, className?: string) {
    if (!canSendSelectedMailbox) return null
    return (
      <Button
        className={cn("h-10 rounded-md text-sm", collapsed && "px-0", className)}
        size={collapsed ? "icon" : "default"}
        onClick={() => openCompose()}
        disabled={!selectedMailbox}
        aria-label={uiText("写邮件")}
      >
        <PencilLine className="h-4 w-4" />
        {!collapsed && <span>{uiText("写邮件")}</span>}
      </Button>
    )
  }
  function buildNavigation() {
    function folderList(secondaryOnly = false) {
      return (
        <SidebarGroup>
          {!sidebarCollapsed && (
            <div className="flex items-center justify-between px-2 py-1.5">
              <SidebarGroupLabel className="m-0 p-0">{uiText("邮件夹")}</SidebarGroupLabel>
              {canOrganizeSelectedMailbox && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5"
                  onClick={() => setFolderDialogOpen(true)}
                  disabled={!activeMailboxId}
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}
          <SidebarGroupContent>
            <SidebarMenu>
              {mailMenuItems
                .filter((item) => !secondaryOnly || !isPrimaryMailFolder(item))
                .map((item) => (
                  <SidebarMenuItem
                    key={item.key}
                    draggable={
                      item.type === "folder" &&
                      item.custom &&
                      canOrganizeSelectedMailbox &&
                      !sidebarCollapsed
                    }
                    onDragStart={(event) => handleFolderDragStart(event, item)}
                    onDragOver={(event) => handleFolderDragOver(event, item)}
                    onDragLeave={() => {
                      if (folderDropTarget?.key === item.key) setFolderDropTarget(null)
                    }}
                    onDrop={(event) => handleFolderDrop(event, item)}
                    onDragEnd={clearFolderDragState}
                    onContextMenu={(event) => openSidebarContextMenu(event, item)}
                  >
                    <SidebarMenuButton
                      isActive={
                        item.type === "starred"
                          ? mailView === "starred"
                          : item.type === "scheduled"
                            ? mailView === "scheduled"
                            : item.type === "sendQueue"
                              ? mailView === "sendQueue"
                              : mailView === "folder" && folder === item.folderName
                      }
                      className={cn(
                        sidebarCollapsed && "justify-center px-0",
                        item.type === "folder" &&
                          item.custom &&
                          canOrganizeSelectedMailbox &&
                          !sidebarCollapsed &&
                          "cursor-grab active:cursor-grabbing",
                        item.type === "folder" &&
                          item.custom &&
                          draggingFolderId === item.folderId &&
                          "opacity-50",
                        folderDropTarget?.key === item.key && "bg-accent/60",
                        folderDropTarget?.key === item.key &&
                          folderDropTarget.edge === "before" &&
                          "border-t-2 border-t-primary",
                        folderDropTarget?.key === item.key &&
                          folderDropTarget.edge === "after" &&
                          "border-b-2 border-b-primary"
                      )}
                      onClick={() => activateSidebarItem(item)}
                    >
                      {item.icon}
                      {!sidebarCollapsed && (
                        <span>
                          {item.type === "folder" && item.custom ? item.label : uiText(item.label)}
                        </span>
                      )}
                      {!sidebarCollapsed && item.count > 0 && (
                        <Badge variant="secondary" className="ml-auto">
                          {uiText("{0}", [item.count])}
                        </Badge>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              {!sidebarCollapsed && canOrganizeSelectedMailbox && (
                <div
                  className={cn(
                    "mx-2 h-4 rounded-sm border border-dashed border-transparent",
                    folderDropTarget?.edge === "end" && "border-primary bg-accent/60"
                  )}
                  onDragOver={(event) => {
                    if (!draggingFolderId) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = "move"
                    setFolderDropTarget({ key: "__end__", edge: "end" })
                  }}
                  onDragLeave={() => {
                    if (folderDropTarget?.edge === "end") setFolderDropTarget(null)
                  }}
                  onDrop={handleFolderDropEnd}
                />
              )}
            </SidebarMenu>
            {folders.isLoading && <FolderSkeleton />}
          </SidebarGroupContent>
        </SidebarGroup>
      )
    }
    return {
      secondaryFolders: folderList(true),
      sections: {
        folderList: folderList(),
        externalAccounts: externalAccountItems.length > 0 && (
          <SidebarGroup>
            {!sidebarCollapsed && <SidebarGroupLabel>{uiText("外部邮箱")}</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu>
                {externalAccountItems.map((account) => {
                  const expanded = expandedExternalAccountIds.includes(account.id)
                  return (
                    <React.Fragment key={account.id}>
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          isActive={
                            mailView === "external" && selectedExternalAccountId === account.id
                          }
                          size={sidebarCollapsed ? "default" : "lg"}
                          className={cn(sidebarCollapsed && "justify-center px-0")}
                          title={`${externalAccountLabel(account)}${account.name && account.name !== externalAccountLabel(account) ? ` · ${account.name}` : ""}`}
                          onClick={() => toggleExternalAccount(account)}
                        >
                          <Mail className="h-4 w-4" />
                          {!sidebarCollapsed && (
                            <>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate">
                                  {externalAccountLabel(account)}
                                </span>
                                <span className="block truncate text-xs font-normal text-muted-foreground">
                                  {externalAccountSubtitle(account)}
                                </span>
                              </span>
                              <ChevronDown
                                className={cn(
                                  "h-4 w-4 text-muted-foreground transition-transform",
                                  expanded && "rotate-180"
                                )}
                              />
                            </>
                          )}
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                      {!sidebarCollapsed &&
                        expanded &&
                        externalFolderItems.map((item) => (
                          <SidebarMenuItem key={`${account.id}-${item.name}`}>
                            <SidebarMenuButton
                              isActive={externalFolder === item.name}
                              className="pl-8"
                              onClick={() => openExternalFolder(account, item.name)}
                            >
                              {folderIcons[item.role.toLowerCase()] || (
                                <Inbox className="h-4 w-4" />
                              )}
                              <span>
                                {folderLabels[item.role] || folderLabels[item.name]
                                  ? uiText(folderLabels[item.role] || folderLabels[item.name])
                                  : item.name}
                              </span>
                              {item.unreadCount > 0 && (
                                <Badge variant="secondary" className="ml-auto">
                                  {uiText("{0}", [item.unreadCount])}
                                </Badge>
                              )}
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        ))}
                      {!sidebarCollapsed && expanded && externalFolders.isLoading && (
                        <FolderSkeleton />
                      )}
                    </React.Fragment>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ),
        labelList: canReadMail && (
          <SidebarGroup>
            {!sidebarCollapsed && (
              <div className="flex items-center justify-between px-2 py-1.5">
                <SidebarGroupLabel className="m-0 p-0">{uiText("标签")}</SidebarGroupLabel>
                {canManageSelectedLabels && (
                  <div className="flex items-center gap-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5"
                      onClick={() => {
                        setNewLabelEditing(true)
                        setLabelEditMode(true)
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                    {labelItems.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5"
                        onClick={() => setLabelEditMode((v) => !v)}
                      >
                        {labelEditMode ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Pencil className="h-3 w-3" />
                        )}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {canReadMail &&
                  labelItems.map((label) => {
                    const colors = generateLabelColor(label.name)
                    return (
                      <SidebarMenuItem key={label.id}>
                        <SidebarMenuButton
                          isActive={
                            !labelEditMode && mailView === "label" && selectedLabelId === label.id
                          }
                          className={cn(sidebarCollapsed && "justify-center px-0")}
                          onClick={() => {
                            if (!labelEditMode) openLabel(label.id)
                          }}
                        >
                          {sidebarCollapsed ? (
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: colors.backgroundColor }}
                            />
                          ) : (
                            <Badge variant="outline" className="gap-1.5 rounded-md font-normal">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: colors.backgroundColor }}
                              />
                              {label.name}
                            </Badge>
                          )}
                          {!sidebarCollapsed && !labelEditMode && !!label.messageCount && (
                            <span className="ml-auto text-[11px] text-muted-foreground">
                              {uiText("{0}", [label.messageCount])}
                            </span>
                          )}
                          {!sidebarCollapsed && labelEditMode && canManageSelectedLabels && (
                            <button
                              type="button"
                              className="ml-auto flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                              onClick={(e) => {
                                e.stopPropagation()
                                deleteLabel.mutate(label.id)
                              }}
                              disabled={deleteLabel.isPending}
                              aria-label={uiText("删除标签 {0}", [label.name])}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )
                  })}
                {canReadMail &&
                  !sidebarCollapsed &&
                  !labels.isLoading &&
                  labelItems.length === 0 && (
                    <div className="px-2 py-1 text-xs text-muted-foreground">
                      {uiText("暂无标签")}
                    </div>
                  )}
                {canManageSelectedLabels && labelEditMode && newLabelEditing && (
                  <SidebarMenuItem>
                    <NewLabelButton
                      collapsed={sidebarCollapsed}
                      pending={createLabel.isPending}
                      onCreate={(name) => {
                        createLabel.mutate(name)
                        setNewLabelEditing(false)
                      }}
                      editing={newLabelEditing}
                      onEditingChange={setNewLabelEditing}
                    />
                  </SidebarMenuItem>
                )}
              </SidebarMenu>
              {labels.isLoading && <FolderSkeleton />}
            </SidebarGroupContent>
          </SidebarGroup>
        ),
      },
    }
  }
  const { sections, secondaryFolders } = buildNavigation()
  function navigationContent(secondaryOnly = false) {
    return (
      <SidebarContent>
        {secondaryOnly ? secondaryFolders : sections.folderList}
        {sections.externalAccounts}
        {sections.labelList}
      </SidebarContent>
    )
  }
  const primaryNavigation = (
    <nav
      className={cn(
        "flex min-w-0 gap-1",
        iconNavigation ? (isMobile ? "flex-1 justify-around" : "flex-col gap-3") : "overflow-x-auto"
      )}
      aria-label={uiText("邮件夹")}
    >
      {frontPrimaryFolders.map((name) => {
        const item = mailMenuItems
          .filter(isPrimaryMailFolder)
          .find((entry) => entry.folderName === name)
        if (!item) return null
        const active = mailView === "folder" && folder === item.folderName
        return (
          <Button
            key={item.key}
            type="button"
            variant={active ? "secondary" : "ghost"}
            size={iconNavigation ? "icon" : "sm"}
            title={iconNavigation ? uiText(item.label) : undefined}
            className={cn(
              "shrink-0 whitespace-nowrap",
              iconNavigation && "relative size-10 rounded-full"
            )}
            aria-pressed={active}
            onClick={() => activateSidebarItem(item)}
          >
            {item.icon}
            <span className={iconNavigation ? "sr-only" : undefined}>{uiText(item.label)}</span>
            {item.count > 0 && (
              <Badge
                variant="outline"
                className={
                  iconNavigation
                    ? "absolute -right-1 -top-1 bg-background px-1 text-[10px]"
                    : "px-1.5"
                }
              >
                {uiText("{0}", [item.count])}
              </Badge>
            )}
          </Button>
        )
      })}
    </nav>
  )
  const sidebarContent = (
    <Sidebar collapsible="none" className="h-full w-full border-r bg-sidebar">
      <SidebarHeader className={cn("border-b py-3", sidebarCollapsed ? "px-2" : "px-3")}>
        {accountControl(sidebarCollapsed)}
        {mailboxControl(sidebarCollapsed, "mt-2")}
        {composeControl(sidebarCollapsed, "mt-2 w-full")}
      </SidebarHeader>
      {navigationContent()}
      {!isMobile && !customLayout && (
        <div className={cn("mt-auto border-t p-2", sidebarCollapsed ? "flex justify-center" : "")}>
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
        </div>
      )}
    </Sidebar>
  )
  function toggleSidebar() {
    if (sidebarCollapsed) {
      sidebarPanelRef.current?.expand(14)
      setSidebarCollapsed(false)
    } else {
      sidebarPanelRef.current?.collapse()
      setSidebarCollapsed(true)
    }
  }

  const showDesktopReader =
    !isMobile &&
    displayMode !== "compact" &&
    canAccessMail &&
    canReadMail &&
    (mailboxList.isLoading || hasMailboxes) &&
    mailView !== "scheduled" &&
    mailView !== "sendQueue"
  const desktopMessageList = showDesktopReader ? (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between border-b px-5">
        <div className="flex min-w-0 items-center gap-3">
          {canOrganizeSelectedMailbox && (
            <Checkbox
              aria-label={uiText("选择当前页邮件")}
              checked={compactAllSelected ? true : compactSomeSelected ? "indeterminate" : false}
              onCheckedChange={(value) => toggleCompactSelectAll(value === true)}
            />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold">
              {mailView === "label" && selectedLabel && (
                <Badge variant="outline" className="gap-1.5 rounded-md font-normal">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: generateLabelColor(selectedLabel.name).backgroundColor,
                    }}
                  />
                  {selectedLabel.name}
                </Badge>
              )}
              {mailView !== "label" && viewTitle}
            </div>
            <div className="text-xs text-muted-foreground">
              {selectedCountOnPage > 0
                ? uiText("已选 {0} 封", [selectedCountOnPage])
                : uiText("{0} / {1} 封邮件", [
                    visibleMessages.length,
                    messageTotalCount ?? allMessages.length,
                  ])}
            </div>
          </div>
        </div>
        {selectedCountOnPage > 0 && canOrganizeSelectedMailbox && (
          <BulkActionMenu pending={bulkPending} onAction={runBulkAction} />
        )}
      </div>
      <ScrollArea key={`mail-page-${messagePageIndex}`} className={mailListScrollClassName}>
        {(mailView === "external" ? externalMessages.isLoading : messages.isLoading) && (
          <MessageSkeleton />
        )}
        {visibleMessages.map((m) => (
          <MessageRow
            key={m.id}
            message={m}
            active={selectedId === m.id}
            checked={compactSelectedIds.includes(m.id)}
            scheduled={scheduledDraftIds.has(m.id)}
            onCheckedChange={(checked) => toggleCompactSelect(m.id, checked)}
            onClick={() => openMessage(m.id)}
            onContextMenu={(event) => openMessageContextMenu(event, m)}
            onStar={() => {
              if (mailView !== "external" || externalMessagesStoredLocally)
                star.mutate({ id: m.id, starred: !m.isStarred })
            }}
            canOrganize={
              canOrganizeSelectedMailbox &&
              (mailView !== "external" || externalMessagesStoredLocally)
            }
          />
        ))}
        {!(mailView === "external" ? externalMessages.isLoading : messages.isLoading) &&
          visibleMessages.length === 0 && (
            <div className="p-8 text-center text-sm text-muted-foreground">
              {uiText(emptyMessage)}
            </div>
          )}
      </ScrollArea>
      <MailPagination
        pageIndex={messagePageIndex}
        pageSize={messagePageSize}
        itemCount={allMessages.length}
        totalCount={messageTotalCount}
        hasPreviousPage={hasPreviousMessagePage}
        hasNextPage={hasNextMessagePage}
        loading={messagePageLoading}
        onPageSizeChange={setMailPageSize}
        onPreviousPage={previousMessagePage}
        onNextPage={() => void nextMessagePage()}
      />
    </div>
  ) : null
  const desktopMessageReader = showDesktopReader ? (
    <section className="h-full min-h-0">
      {!selectedId && (
        <div className="flex h-full flex-col items-center justify-center gap-4 text-muted-foreground">
          <BrandMark className="size-14" />
          {uiText("选择一封邮件阅读")}
        </div>
      )}
      {detail.isLoading && (
        <div className="space-y-4 p-6">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
          <Separator />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
      {selected && (
        <div className="flex h-full min-h-0 flex-col">
          <div className="border-b p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">{selected.subject}</h2>
              <div className="flex flex-wrap justify-end gap-2">
                {canSendSelectedMailbox && (
                  <Button variant="outline" size="sm" onClick={() => openReply(selected)}>
                    <Reply className="h-4 w-4" />
                    {uiText("回复")}
                  </Button>
                )}
                {canSendSelectedMailbox && (
                  <Button variant="outline" size="sm" onClick={() => openForward(selected)}>
                    <Forward className="h-4 w-4" />
                    {uiText("转发")}
                  </Button>
                )}
                {mailView !== "external" && selected.sendQueueId && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openMessageSendTimeline(selected)}
                  >
                    <History className="h-4 w-4" />
                    {uiText("投递时间线")}
                  </Button>
                )}
                {(mailView !== "external" || externalMessagesStoredLocally) &&
                  canOrganizeSelectedMailbox &&
                  (selected.folder === "Archive" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => move.mutate({ id: selected.id, folder: "Inbox" })}
                    >
                      {uiText("取消归档")}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => move.mutate({ id: selected.id, folder: "Archive" })}
                    >
                      {uiText("归档")}
                    </Button>
                  ))}
                {(mailView !== "external" || externalMessagesStoredLocally) &&
                  canOrganizeSelectedMailbox && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => confirmDeleteMessage(selected)}
                    >
                      {uiText("删除")}
                    </Button>
                  )}
              </div>
            </div>
            <MessageMetaPanel
              message={selected}
              {...(canManageSelectedLabels
                ? {
                    availableLabels: labelItems,
                    onAddLabel: (label: MailLabel) => addLabel.mutate({ id: selected.id, label }),
                    onRemoveLabel: (labelId: string) =>
                      removeLabel.mutate({ id: selected.id, labelId }),
                    labelPending: addLabel.isPending || removeLabel.isPending,
                  }
                : {})}
            />
          </div>
          <ScrollArea className="min-h-0 flex-1">
            <div className="p-6">
              <MailRisk message={selected} onRestore={restoreSpam} restoring={move.isPending} />
              <ConversationReading
                key={`thread-reader:${threadScope}:${selected.id}`}
                selected={selected}
                items={conversationMessages}
                threadScope={threadScope}
                language={language}
                canDownloadAttachments={canDownloadAttachments}
                canSend={canSendSelectedMailbox && selected.folder !== "Drafts"}
                onReply={openReply}
                onForward={openForward}
              />
            </div>
          </ScrollArea>
        </div>
      )}
    </section>
  ) : null

  const contentView = !canAccessMail ? (
    <PermissionEmptyState
      title={uiText("无邮箱前台权限")}
      description={uiText("当前账号未开启邮箱前台访问权限。")}
      onOpenSettings={openSettings}
    />
  ) : !canReadMail ? (
    <PermissionEmptyState
      title={uiText("无邮件查看权限")}
      description={uiText("当前账号可以访问邮箱前台，但未开启邮件查看权限。")}
      onOpenSettings={openSettings}
    />
  ) : !mailboxList.isLoading && !hasMailboxes ? (
    <NoMailboxState onOpenSettings={openSettings} />
  ) : mailView === "scheduled" && canScheduleSelectedMailbox ? (
    <ScheduledSendView
      compact={isMobile || displayMode === "compact"}
      items={visibleScheduledItems}
      total={scheduledItems.length}
      loading={scheduledSends.isLoading}
      query={searchInput}
      cancelingId={cancelingScheduledId}
      onCancel={(item) => cancelScheduledSend.mutate(item)}
    />
  ) : mailView === "scheduled" ? (
    <PermissionEmptyState
      title={uiText("无定时发送权限")}
      description={uiText("当前账号不能查看或管理定时发送任务。")}
      onOpenSettings={openSettings}
    />
  ) : mailView === "sendQueue" && canViewSendQueue ? (
    <SendQueueView
      mobile={isMobile}
      dense={displayMode === "compact"}
      items={visibleSendQueueItems}
      total={sendQueueItems.length}
      loading={sendQueue.isLoading}
      status={sendQueueStatus}
      messageId={sendQueueMessageId}
      recipient={sendQueueRecipient}
      from={sendQueueFrom}
      to={sendQueueTo}
      pendingId={sendQueuePendingId}
      onStatusChange={setSendQueueStatus}
      onMessageIdChange={setSendQueueMessageId}
      onRecipientChange={setSendQueueRecipient}
      onFromChange={setSendQueueFrom}
      onToChange={setSendQueueTo}
      onClearFilters={() => {
        setSendQueueMessageId("")
        setSendQueueRecipient("")
        setSendQueueFrom("")
        setSendQueueTo("")
        setSendQueueStatus("all")
      }}
      onRetry={(item) => retrySendQueue.mutate(item)}
      onCancel={(item) => cancelSendQueue.mutate(item)}
      onAudit={(item) => setSendQueueAuditId(item.id)}
      canMutate={canSendSelectedMailbox}
    />
  ) : mailView === "sendQueue" ? (
    <PermissionEmptyState
      title={uiText("无发送队列权限")}
      description={uiText("当前账号不能查看发送队列。")}
      onOpenSettings={openSettings}
    />
  ) : isMobile || displayMode === "compact" ? (
    <CompactMailView
      title={viewTitle}
      icon={
        mailView === "label" && selectedLabel ? (
          <Badge variant="outline" className="gap-1.5 rounded-md font-normal">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: generateLabelColor(selectedLabel.name).backgroundColor }}
            />
            {selectedLabel.name}
          </Badge>
        ) : undefined
      }
      messages={visibleMessages}
      pageItemCount={allMessages.length}
      total={messageTotalCount}
      selectedIds={compactSelectedIds}
      allSelected={compactAllSelected}
      someSelected={compactSomeSelected}
      loading={mailView === "external" ? externalMessages.isLoading : messages.isLoading}
      pageIndex={messagePageIndex}
      pageSize={messagePageSize}
      hasPreviousPage={hasPreviousMessagePage}
      hasNextPage={hasNextMessagePage}
      pageLoading={messagePageLoading}
      onPageSizeChange={setMailPageSize}
      onPreviousPage={previousMessagePage}
      onNextPage={() => void nextMessagePage()}
      emptyMessage={uiText(emptyMessage)}
      selectedId={selectedId}
      selected={selected}
      detailLoading={detail.isLoading}
      threadMessages={conversationMessages}
      threadScope={threadScope}
      labels={labelItems}
      labelPending={addLabel.isPending || removeLabel.isPending}
      onSelect={openMessage}
      onSelectAll={toggleCompactSelectAll}
      onToggleSelected={toggleCompactSelect}
      scheduledDraftIds={scheduledDraftIds}
      onCloseReader={() => setSelectedId(null)}
      restoreSpam={restoreSpam}
      restoringSpam={move.isPending}
      onStar={(message) => {
        if (mailView !== "external" || externalMessagesStoredLocally)
          star.mutate({ id: message.id, starred: !message.isStarred })
      }}
      onReply={openReply}
      onForward={openForward}
      onSendTimeline={openMessageSendTimeline}
      onArchive={(message) => {
        if (mailView !== "external" || externalMessagesStoredLocally)
          move.mutate({
            id: message.id,
            folder: message.folder === "Archive" ? "Inbox" : "Archive",
          })
      }}
      onDelete={(message) => {
        if (mailView !== "external" || externalMessagesStoredLocally) confirmDeleteMessage(message)
      }}
      onToggleRead={(message) =>
        mailView === "external" && selectedExternalAccountId
          ? markExternalRead.mutate({
              id: selectedExternalAccountId,
              remoteId: message.id,
              read: !message.isRead,
            })
          : markRead.mutate({
              id: message.id,
              read: !message.isRead,
              mailboxId: message.mailboxId || activeMailboxId,
              previousRead: message.isRead,
              userId: user?.id,
            })
      }
      onAddLabel={(message, label) => addLabel.mutate({ id: message.id, label })}
      onRemoveLabel={(message, labelId) => removeLabel.mutate({ id: message.id, labelId })}
      bulkPending={bulkPending}
      onBulkAction={runBulkAction}
      onContextMenu={openMessageContextMenu}
      canSend={canSendSelectedMailbox}
      canOrganize={
        canOrganizeSelectedMailbox && (mailView !== "external" || externalMessagesStoredLocally)
      }
      canManageLabels={canManageSelectedLabels && mailView !== "external"}
      canDownloadAttachments={canDownloadAttachments}
      language={language}
    />
  ) : template.id !== "classic" ? (
    <LayoutBoundary
      layoutId={template.id}
      fallback={<ClassicReader list={desktopMessageList} reader={desktopMessageReader} />}
    >
      <ReaderLayout list={desktopMessageList} reader={desktopMessageReader} />
    </LayoutBoundary>
  ) : (
    <ClassicReader list={desktopMessageList} reader={desktopMessageReader} />
  )

  const desktopToolbar = (
    <div className={cn("flex items-center gap-2", customLayout && "flex-wrap")}>
      {user && <AnnouncementCenter key={user.id} userId={user.id} />}
      <Button
        size="icon"
        variant="ghost"
        onClick={refreshMail}
        disabled={refreshing || autoRefreshing}
        className={cn(
          "transition-all",
          (refreshing || autoRefreshing) && "bg-primary/5 text-primary"
        )}
        title={autoRefreshing ? uiText("自动刷新中") : uiText("刷新邮件")}
      >
        <RefreshCcw className={cn("h-4 w-4", (refreshing || autoRefreshing) && "animate-spin")} />
      </Button>
      {(publicSettings.data?.mailAutoRefresh || autoRefreshing) && (
        <div className="hidden min-w-[118px] text-xs text-muted-foreground sm:block">
          {autoRefreshing
            ? uiText("自动刷新中...")
            : lastAutoRefreshAt
              ? uiText("已刷新 {0}", [
                  lastAutoRefreshAt.toLocaleTimeString(getInitialLanguage(), {
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                ])
              : uiText("自动刷新已开启")}
        </div>
      )}
      {mailView !== "scheduled" &&
        mailView !== "sendQueue" &&
        (mailView !== "external" || externalMessagesStoredLocally) && (
          <>
            {canOrganizeSelectedMailbox && (
              <Button
                variant="outline"
                size="sm"
                disabled={!activeMailboxId || markAllRead.isPending || unreadCount === 0}
                onClick={() => markAllRead.mutate({ items: allMessages, session: readSession })}
              >
                <MailCheck className="h-4 w-4" />
                {uiText("全部已读")}
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <SlidersHorizontal className="h-4 w-4" />
                  {uiText(filterLabels[mailFilter])}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {(Object.keys(filterLabels) as MailFilter[]).map((value) => (
                  <DropdownMenuItem key={value} onSelect={() => setMailFilter(value)}>
                    {uiText(filterLabels[value])}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
    </div>
  )
  const desktopSearch = mailView !== "sendQueue" && (
    <div className="relative w-full max-w-md">
      <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
      <Input
        {...searchInputProps}
        placeholder={
          mailView === "external"
            ? uiText("搜索远端邮件")
            : mailView === "scheduled"
              ? uiText("搜索待发送")
              : uiText("搜索邮件")
        }
        className="pl-9"
      />
    </div>
  )

  const mobileMenu = (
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
        <SheetTitle className="sr-only">{uiText("邮箱导航")}</SheetTitle>
        <div className="h-svh">{sidebarContent}</div>
      </SheetContent>
    </Sheet>
  )
  const userMenu = accountControl(false)
  const composeButton = composeControl(false)
  const desktopSlots: FrontDesktopSlots = {
    sidebar: sidebarContent,
    userMenu,
    mailboxSwitcher: mailboxControl(false),
    composeButton,
    onToggleTheme: () => setDarkMode((value) => !value),
    ...sections,
    navigation: navigationContent(true),
    navigationMenu: mobileMenu,
    quickCompose: iconNavigation
      ? composeControl(true, "size-10 shrink-0 rounded-full")
      : undefined,
    identity: (
      <>
        <div className={iconNavigation ? "w-56 min-w-0" : "w-44 min-w-0"}>{userMenu}</div>
        {mailboxControl(false, iconNavigation ? "max-w-[17rem]" : "max-w-[13rem]")}
        {!iconNavigation && composeButton}
      </>
    ),
    primaryNavigation,
    toolbar: desktopToolbar,
    search: desktopSearch,
    content: contentView,
    sidebarPanelRef,
    onSidebarToggle: setSidebarCollapsed,
  }

  const workspace = (
    <div className="h-svh overflow-hidden bg-background">
      <SidebarProvider className="h-full min-h-0 w-full flex-col">
        {isMobile ? (
          <div className="flex h-full min-h-0 flex-col" data-front-slot="mobile">
            {!selectedId && (
              <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2">
                {!MobileDock && mobileMenu}
                {user && <AnnouncementCenter key={user.id} userId={user.id} />}
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={refreshMail}
                  disabled={refreshing || autoRefreshing}
                  className={cn(
                    "transition-all",
                    (refreshing || autoRefreshing) && "bg-primary/5 text-primary"
                  )}
                  title={autoRefreshing ? uiText("自动刷新中") : uiText("刷新邮件")}
                >
                  <RefreshCcw
                    className={cn("h-4 w-4", (refreshing || autoRefreshing) && "animate-spin")}
                  />
                </Button>
                <div
                  className={cn(
                    "min-w-0 flex-1 text-sm font-semibold",
                    MobileDock && mailView !== "sendQueue" && mailView !== "scheduled" && "sr-only"
                  )}
                >
                  {mailView === "label" && selectedLabel ? (
                    <Badge variant="outline" className="gap-1.5 rounded-md font-normal">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor: generateLabelColor(selectedLabel.name).backgroundColor,
                        }}
                      />
                      {selectedLabel.name}
                    </Badge>
                  ) : (
                    viewTitle
                  )}
                </div>
                {!MobileDock && canSendSelectedMailbox && (
                  <Button
                    type="button"
                    size="icon"
                    onClick={() => openCompose()}
                    disabled={!selectedMailbox}
                    aria-label={uiText("写邮件")}
                  >
                    <PencilLine className="h-4 w-4" />
                  </Button>
                )}
                {mailView !== "sendQueue" && (
                  <div
                    className={cn(
                      "relative",
                      MobileDock && mailView !== "scheduled" ? "min-w-0 flex-1" : "basis-full"
                    )}
                  >
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      {...searchInputProps}
                      placeholder={
                        mailView === "external"
                          ? uiText("搜索远端邮件")
                          : mailView === "scheduled"
                            ? uiText("搜索待发送")
                            : uiText("搜索邮件")
                      }
                      className="h-10 pl-9"
                    />
                  </div>
                )}
              </header>
            )}
            <section className="flex min-h-0 flex-1 flex-col">{contentView}</section>
            {MobileDock && !selectedId && (
              <LayoutBoundary
                layoutId={template.id}
                fallback={
                  <div className="flex justify-between p-2">
                    {mobileMenu}
                    {desktopSlots.quickCompose}
                  </div>
                }
              >
                <MobileDock
                  menu={mobileMenu}
                  folders={primaryNavigation}
                  compose={desktopSlots.quickCompose}
                />
              </LayoutBoundary>
            )}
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

      <ComposeDialog
        mailbox={selectedMailbox}
        open={composeOpen}
        draft={composeDraft}
        limits={user?.limits}
        canSend={canSendSelectedMailbox}
        canManageDrafts={canManageSelectedDrafts}
        canSchedule={canScheduleSelectedMailbox}
        canManageSignatures={canManageSignatures && selectedMailboxOwned}
        onOpenChange={(open) => {
          setComposeOpen(open)
          if (!open) setComposeDraft(undefined)
        }}
        onSent={() => {
          setComposeOpen(false)
          setComposeDraft(undefined)
          qc.invalidateQueries({ queryKey: ["messages"] })
          qc.invalidateQueries({ queryKey: ["folders"] })
          qc.invalidateQueries({ queryKey: ["mail-stats"] })
          qc.invalidateQueries({ queryKey: ["labels"] })
          qc.invalidateQueries({ queryKey: ["scheduled-sends"] })
          qc.invalidateQueries({ queryKey: ["send-queue"] })
        }}
      />
      <SendQueueAuditDialog
        open={!!sendQueueAuditId}
        loading={sendQueueAudit.isLoading}
        events={sendQueueAudit.data?.items || []}
        onOpenChange={(open) => {
          if (!open) setSendQueueAuditId("")
        }}
      />
      <MessageContextMenu
        state={messageContextMenu}
        labels={labelItems}
        folders={folders.data?.items || []}
        canSend={canSendSelectedMailbox}
        canOrganize={canOrganizeSelectedMailbox}
        canManageLabels={canManageSelectedLabels}
        labelPending={addLabel.isPending || removeLabel.isPending}
        onClose={closeMessageContextMenu}
        onAction={runMessageContextAction}
        onMoveToFolder={(message, folderName) => {
          closeMessageContextMenu()
          move.mutate({ id: message.id, folder: folderName })
        }}
        onToggleLabel={(message, label) => {
          const active = (message.labels || []).some((item) => item.id === label.id)
          if (active) removeLabel.mutate({ id: message.id, labelId: label.id })
          else addLabel.mutate({ id: message.id, label })
        }}
      />
      <SidebarContextMenu
        state={sidebarContextMenu}
        canOrganize={canOrganizeSelectedMailbox}
        pending={reorderFolders.isPending}
        onClose={closeSidebarContextMenu}
        onOpen={(item) => {
          closeSidebarContextMenu()
          activateSidebarItem(item)
        }}
        onRefresh={() => {
          closeSidebarContextMenu()
          void refreshMail()
        }}
        onCreateFolder={() => {
          closeSidebarContextMenu()
          setFolderDialogOpen(true)
        }}
        onMove={(item, action) => {
          closeSidebarContextMenu()
          moveSidebarFolder(item, action)
        }}
        onDelete={(item) => {
          closeSidebarContextMenu()
          confirmDeleteFolder(item)
        }}
      />
      <CreateFolderDialog
        open={folderDialogOpen}
        pending={createFolder.isPending}
        onOpenChange={setFolderDialogOpen}
        onCreate={(name) => createFolder.mutate(name)}
      />
      <ConfirmDialog
        open={!!pendingConfirm}
        title={pendingConfirm?.title || ""}
        description={pendingConfirm?.description}
        confirmText={pendingConfirm?.confirmText || uiText("确认")}
        destructive
        pending={del.isPending || bulkPending}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </div>
  )
  const previewItems =
    selected &&
    selected.id === selectedId &&
    canReadMail &&
    canAccessMail &&
    canDownloadAttachments &&
    (mailView !== "external" || externalImapEnabled)
      ? selected.attachments?.map((item) => ({
          ...item,
          href: attachmentHref(selected, item.id),
          allowed: true,
          sizeLabel: formatBytes(item.sizeBytes),
        }))
      : undefined
  return <AttachmentPreviewScope items={previewItems ?? []}>{workspace}</AttachmentPreviewScope>
}

const frontPrimaryFolders = ["Inbox", "Sent", "Drafts", "Archive"]

function isPrimaryMailFolder(
  item: MailMenuItem
): item is Extract<MailMenuItem, { type: "folder" }> {
  return item.type === "folder" && !item.custom && frontPrimaryFolders.includes(item.folderName)
}

function buildMailMenuItems(
  folders: MailFolder[],
  starredCount: number,
  includeStarred: boolean,
  restrictedFolders: boolean,
  scheduledCount: number,
  includeScheduled: boolean,
  sendQueueCount: number,
  includeSendQueue: boolean
): MailMenuItem[] {
  const byName = new Map(folders.map((item) => [item.name, item]))
  const normalizedFolders = restrictedFolders
    ? [...folders]
    : ["Inbox", "Drafts", "Sent", "Archive", "Spam", "Trash"].map(
        (name) =>
          byName.get(name) || {
            id: `virtual-${name}`,
            name,
            role: name.toLowerCase(),
            sortOrder: 0,
            unreadCount: 0,
            totalCount: 0,
            uidValidity: 0,
            uidNext: 1,
            highestModseq: 1,
          }
      )
  for (const item of folders) {
    if (!normalizedFolders.some((folder) => folder.name === item.name)) normalizedFolders.push(item)
  }
  const folderItems: MailMenuItem[] = normalizedFolders.map((item) => ({
    type: "folder",
    key: item.id,
    folderId: item.id,
    folderName: item.name,
    label: folderLabels[item.name] ? uiText(folderLabels[item.name]) : item.name,
    icon: folderIcons[item.role] || <Inbox className="h-4 w-4" />,
    count: item.name === "Drafts" ? item.totalCount : item.unreadCount,
    custom: isCustomMailFolder(item),
    order: isCustomMailFolder(item) ? item.sortOrder || 100000 : menuAnchorOrder(item.name),
  }))
  const starredItem: MailMenuItem = {
    type: "starred",
    key: "starred",
    label: "星标邮件",
    icon: <Star className="h-4 w-4" />,
    count: starredCount,
    order: 2000,
  }
  const scheduledItem: MailMenuItem = {
    type: "scheduled",
    key: "scheduled",
    label: "待发送",
    icon: <Clock3 className="h-4 w-4" />,
    count: scheduledCount,
    order: 3000,
  }
  const sendQueueItem: MailMenuItem = {
    type: "sendQueue",
    key: "send-queue",
    label: "发送队列",
    icon: <History className="h-4 w-4" />,
    count: sendQueueCount,
    order: 4000,
  }
  const specialItems: MailMenuItem[] = includeStarred ? [starredItem] : []
  if (includeScheduled) specialItems.push(scheduledItem)
  if (includeSendQueue) specialItems.push(sendQueueItem)
  return [...folderItems, ...specialItems].sort(
    (a, b) => a.order - b.order || a.label.localeCompare(b.label)
  )
}

function isCustomMailFolder(folder: Pick<MailFolder, "name" | "id">) {
  return (
    !folder.id.startsWith("virtual-") &&
    !["inbox", "sent", "drafts", "archive", "spam", "trash"].includes(
      folder.name.trim().toLowerCase()
    )
  )
}

function compareMailFolders(a: MailFolder, b: MailFolder) {
  return (
    (isCustomMailFolder(a) ? a.sortOrder || 100000 : menuAnchorOrder(a.name)) -
      (isCustomMailFolder(b) ? b.sortOrder || 100000 : menuAnchorOrder(b.name)) ||
    a.name.localeCompare(b.name)
  )
}

function assignCustomFolderOrders(items: MailMenuItem[]) {
  const out: { id: string; sortOrder: number }[] = []
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (!isCustomMenuFolder(item)) continue
    let start = 0
    for (let j = i - 1; j >= 0; j--) {
      if (!isCustomMenuFolder(items[j])) {
        start = items[j].order
        break
      }
    }
    const groupStart = i
    let groupEnd = i
    while (groupEnd + 1 < items.length && isCustomMenuFolder(items[groupEnd + 1])) groupEnd++
    let end = start + (groupEnd - groupStart + 2) * 1000
    for (let j = groupEnd + 1; j < items.length; j++) {
      if (!isCustomMenuFolder(items[j])) {
        end = items[j].order
        break
      }
    }
    const step = Math.max(1, Math.floor((end - start) / (groupEnd - groupStart + 2)))
    for (let j = groupStart; j <= groupEnd; j++) {
      const folder = items[j] as Extract<MailMenuItem, { type: "folder" }>
      out.push({ id: folder.folderId, sortOrder: start + step * (j - groupStart + 1) })
    }
    i = groupEnd
  }
  return out
}

function isCustomMenuFolder(item: MailMenuItem): item is Extract<MailMenuItem, { type: "folder" }> {
  return item.type === "folder" && item.custom
}

function menuAnchorOrder(name: string) {
  switch (name) {
    case "Inbox":
      return 1000
    case "Sent":
      return 5000
    case "Drafts":
      return 6000
    case "Archive":
      return 7000
    case "Spam":
      return 8000
    case "Trash":
      return 9000
    default:
      return 100000
  }
}

function FolderSkeleton() {
  useUiLanguage()

  return (
    <div className="space-y-2 p-2">
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-8 w-4/5" />
      <Skeleton className="h-8 w-3/4" />
    </div>
  )
}
function MessageSkeleton() {
  useUiLanguage()

  return (
    <div className="space-y-0">
      {Array.from({ length: 6 }).map((_, i) => (
        <div className="space-y-2 border-b p-4" key={i}>
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-3 w-full" />
        </div>
      ))}
    </div>
  )
}

function getEmptyMessage(mailView: MailView, folder: string, total: number) {
  if (mailView === "external")
    return total === 0 ? "远端文件夹没有邮件" : "当前筛选条件下没有远端邮件"
  if (mailView === "scheduled") return total === 0 ? "没有待发送邮件" : "当前搜索没有匹配的定时邮件"
  if (mailView === "sendQueue") return total === 0 ? "发送队列为空" : "当前搜索没有匹配的发送任务"
  if (total > 0) return "当前筛选条件下没有邮件"
  if (mailView === "starred") return "暂无星标邮件"
  if (mailView === "label") return "当前标签没有邮件"
  if (folder === "Inbox") return "收件箱暂时为空"
  if (folder === "Drafts") return "还没有草稿"
  if (folder === "Sent") return "还没有已发送邮件"
  if (folder === "Trash") return "回收站是空的"
  if (folder === "Spam") return "暂无垃圾邮件"
  return "当前文件夹没有邮件"
}

function externalAccountLabel(account: ExternalImapAccount) {
  return account.oauthEmail || account.username || account.name || uiText("外部邮箱")
}

function externalAccountSubtitle(account: ExternalImapAccount) {
  const label = externalAccountLabel(account)
  const mode = uiText(account.storageMode === "local" ? "同步" : "直连")
  const name = account.name && account.name !== label ? account.name : ""
  return [name, account.host, mode].filter(Boolean).join(" · ")
}

function NoMailboxState({ onOpenSettings }: { onOpenSettings: () => void }) {
  useUiLanguage()

  return (
    <div className="grid min-h-0 flex-1 place-items-center p-6">
      <div className="w-full max-w-md rounded-lg border border-dashed p-8 text-center">
        <BrandMark className="mx-auto mb-4 size-12" />
        <div className="text-lg font-semibold">{uiText("还没有可用邮箱")}</div>
        <div className="mt-2 text-sm text-muted-foreground">
          {uiText("请在个人中心申请邮箱，或联系管理员为当前账号分配邮箱。")}
        </div>
        <Button className="mt-5" onClick={onOpenSettings}>
          <Settings className="h-4 w-4" />
          {uiText("前往个人中心")}
        </Button>
      </div>
    </div>
  )
}

function PermissionEmptyState({
  title,
  description,
  onOpenSettings,
}: {
  title: string
  description: string
  onOpenSettings: () => void
}) {
  useUiLanguage()

  return (
    <div className="grid min-h-0 flex-1 place-items-center p-6">
      <div className="w-full max-w-md rounded-lg border border-dashed p-8 text-center">
        <div className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-muted">
          <ShieldCheck className="h-5 w-5 text-muted-foreground" />
        </div>
        <div className="text-lg font-semibold">{uiText(title)}</div>
        <div className="mt-2 text-sm text-muted-foreground">{uiText(description)}</div>
        <Button className="mt-5" onClick={onOpenSettings}>
          <Settings className="h-4 w-4" />
          {uiText("前往个人中心")}
        </Button>
      </div>
    </div>
  )
}

function ScheduledSendView({
  compact,
  items,
  total,
  loading,
  query,
  cancelingId,
  onCancel,
}: {
  compact: boolean
  items: ScheduledSend[]
  total: number
  loading: boolean
  query: string
  cancelingId: string
  onCancel: (item: ScheduledSend) => void
}) {
  useUiLanguage()

  const empty = query.trim() ? "当前搜索没有匹配的定时邮件" : "没有待发送邮件"
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div
        className={cn(
          "flex shrink-0 items-center justify-between gap-3 border-b",
          compact ? "h-12 px-4" : "h-14 px-5"
        )}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Clock3 className="h-4 w-4" />
            {uiText("待发送")}
          </div>
          <div className="text-xs text-muted-foreground">
            {uiText("{0} / {1} 封定时邮件", [items.length, total])}
          </div>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        {loading && <ScheduledSendSkeleton />}
        {!loading && items.length === 0 && (
          <div className="p-8 text-center text-sm text-muted-foreground">{empty}</div>
        )}
        {!loading &&
          items.map((item) => (
            <ScheduledSendRow
              key={item.id}
              item={item}
              compact={compact}
              pending={cancelingId === item.id}
              onCancel={() => onCancel(item)}
            />
          ))}
      </ScrollArea>
    </div>
  )
}

function ScheduledSendSkeleton() {
  useUiLanguage()

  return (
    <div className="space-y-0">
      {Array.from({ length: 4 }).map((_, index) => (
        <div className="space-y-3 border-b p-4" key={index}>
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="h-8 w-32" />
        </div>
      ))}
    </div>
  )
}

function ScheduledSendRow({
  item,
  compact,
  pending,
  onCancel,
}: {
  item: ScheduledSend
  compact: boolean
  pending: boolean
  onCancel: () => void
}) {
  useUiLanguage()

  const recipients = item.to?.length ? item.to.join(", ") : "未填写收件人"
  const failed = item.status === "failed"
  return (
    <div
      className={cn("border-b transition-colors hover:bg-accent/40", compact ? "p-4" : "px-5 py-4")}
    >
      <div
        className={cn(
          "gap-4",
          compact ? "space-y-3" : "grid grid-cols-[minmax(0,1fr)_180px_116px] items-center"
        )}
      >
        <div className="min-w-0">
          <div className="mb-1 flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold">
              {item.subject || uiText("(无主题)")}
            </span>
            <ScheduledStatusBadge status={item.status} />
          </div>
          <div className="truncate text-xs text-muted-foreground">
            {uiText("发给 {0}", [recipients])}
          </div>
          {item.snippet && (
            <div className="mt-1 line-clamp-1 text-xs text-muted-foreground">{item.snippet}</div>
          )}
          {failed && item.error && (
            <div className="mt-2 text-xs text-destructive">{uiText(errorMessage(item.error))}</div>
          )}
        </div>
        <div className="text-sm">
          <div className="text-xs text-muted-foreground">{uiText("发送时间")}</div>
          <div className="mt-1 font-medium">{formatDateTime(item.sendAt)}</div>
        </div>
        <div className={cn("flex", compact ? "justify-start" : "justify-end")}>
          <Button
            type="button"
            variant={failed ? "outline" : "destructive"}
            size="sm"
            disabled={pending || item.status === "sending"}
            onClick={onCancel}
          >
            {pending ? uiText("处理中...") : failed ? uiText("移除记录") : uiText("取消发送")}
          </Button>
        </div>
      </div>
    </div>
  )
}

function ScheduledStatusBadge({ status }: { status: ScheduledSend["status"] }) {
  useUiLanguage()

  const label =
    status === "pending"
      ? "等待发送"
      : status === "sending"
        ? "发送中"
        : status === "failed"
          ? "发送失败"
          : status === "sent"
            ? "已发送"
            : "已取消"
  return (
    <Badge
      variant={status === "failed" ? "destructive" : status === "sending" ? "secondary" : "outline"}
      className="h-5 shrink-0 rounded-md px-1.5 text-[11px] font-normal"
    >
      {uiText(label)}
    </Badge>
  )
}

function attachmentHref(message: MailMessage, attachmentId: string) {
  if (message.externalAccountId) {
    return `/api/mail/external-accounts/${encodeURIComponent(message.externalAccountId)}/attachments/${encodeURIComponent(message.id)}/${encodeURIComponent(attachmentId)}`
  }
  return `/api/mail/attachments/${attachmentId}`
}

const sendQueueStatusOptions: { value: SendQueueStatus | "all"; label: string }[] = [
  { value: "all", label: "全部状态" },
  { value: "queued", label: "排队中" },
  { value: "sending", label: "发送中" },
  { value: "failed", label: "发送失败" },
  { value: "delivered", label: "已投递" },
  { value: "canceled", label: "已取消" },
]

function SendQueueView({
  mobile,
  dense,
  items,
  total,
  loading,
  status,
  messageId,
  recipient,
  from,
  to,
  pendingId,
  onStatusChange,
  onMessageIdChange,
  onRecipientChange,
  onFromChange,
  onToChange,
  onClearFilters,
  onRetry,
  onCancel,
  onAudit,
  canMutate,
}: {
  mobile: boolean
  dense: boolean
  items: SendQueueItem[]
  total: number
  loading: boolean
  status: SendQueueStatus | "all"
  messageId: string
  recipient: string
  from: string
  to: string
  pendingId: string
  onStatusChange: (status: SendQueueStatus | "all") => void
  onMessageIdChange: (value: string) => void
  onRecipientChange: (value: string) => void
  onFromChange: (value: string) => void
  onToChange: (value: string) => void
  onClearFilters: () => void
  onRetry: (item: SendQueueItem) => void
  onCancel: (item: SendQueueItem) => void
  onAudit: (item: SendQueueItem) => void
  canMutate: boolean
}) {
  useUiLanguage()

  const [filtersOpen, setFiltersOpen] = React.useState(false)
  const hasFilters = status !== "all" || messageId.trim() || recipient.trim() || from || to
  const activeFilterCount = [
    status !== "all",
    !!messageId.trim(),
    !!recipient.trim(),
    !!from,
    !!to,
  ].filter(Boolean).length
  const empty = hasFilters ? "当前筛选没有匹配的发送任务" : "发送队列为空"
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className={cn("shrink-0 border-b bg-muted/15", mobile ? "px-4 py-3" : "px-5 py-3")}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-base font-semibold">
              <History className="h-4 w-4" />
              {uiText("发送队列")}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {uiText("{0} / {1} 个发送任务", [items.length, total])}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {mobile && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-1.5"
                onClick={() => setFiltersOpen((open) => !open)}
                aria-expanded={filtersOpen}
              >
                <SlidersHorizontal className="h-4 w-4" />
                {uiText("筛选")}
                {activeFilterCount > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 text-[11px] text-background">
                    {uiText("{0}", [activeFilterCount])}
                  </span>
                )}
              </Button>
            )}
            <Select
              value={status}
              onValueChange={(value) => onStatusChange(value as SendQueueStatus | "all")}
            >
              <SelectTrigger className="h-9 w-[116px] bg-background sm:w-[132px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sendQueueStatusOptions.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {uiText(item.label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {(!mobile || filtersOpen) && (
          <div
            className={cn(
              "mt-3 grid gap-2",
              mobile
                ? "grid-cols-1"
                : "grid-cols-2 xl:grid-cols-[minmax(220px,1.15fr)_minmax(190px,1fr)_minmax(420px,1.5fr)_auto]"
            )}
          >
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={messageId}
                onChange={(event) => onMessageIdChange(event.target.value)}
                placeholder={uiText("搜索 Message-ID")}
                className="h-9 bg-background pl-9"
              />
            </div>
            <div className="relative min-w-0">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={recipient}
                onChange={(event) => onRecipientChange(event.target.value)}
                placeholder={uiText("搜索收件人")}
                className="h-9 bg-background pl-9"
              />
            </div>
            <div
              className={cn(
                "flex min-w-0 items-center rounded-md border bg-background px-2 shadow-sm focus-within:ring-1 focus-within:ring-ring",
                mobile ? "flex-col items-stretch gap-1 p-2" : "col-span-2 xl:col-span-1"
              )}
            >
              <div className="flex shrink-0 items-center gap-1.5 px-1 text-xs text-muted-foreground">
                <Clock3 className="h-4 w-4" />
                {uiText("时间")}
              </div>
              <Input
                aria-label={uiText("开始时间")}
                type="datetime-local"
                value={from}
                onChange={(event) => onFromChange(event.target.value)}
                className="h-8 min-w-0 border-0 px-2 shadow-none focus-visible:ring-0"
              />
              {!mobile && (
                <span className="shrink-0 text-xs text-muted-foreground">{uiText("至")}</span>
              )}
              <Input
                aria-label={uiText("结束时间")}
                type="datetime-local"
                value={to}
                onChange={(event) => onToChange(event.target.value)}
                className="h-8 min-w-0 border-0 px-2 shadow-none focus-visible:ring-0"
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn("h-9 w-9 text-muted-foreground", mobile && "justify-self-end")}
              disabled={!hasFilters}
              onClick={onClearFilters}
              title={uiText("重置筛选")}
              aria-label={uiText("重置筛选")}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
      <ScrollArea className="min-h-0 flex-1">
        {loading && <ScheduledSendSkeleton />}
        {!loading && items.length === 0 && (
          <div className="flex min-h-52 flex-col items-center justify-center px-6 py-10 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <History className="h-5 w-5" />
            </div>
            <div className="text-sm font-medium">{empty}</div>
            {hasFilters && (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="mt-1 text-muted-foreground"
                onClick={onClearFilters}
              >
                {uiText("重置筛选")}
              </Button>
            )}
          </div>
        )}
        {!loading && !mobile && items.length > 0 && (
          <div className="sticky top-0 z-10 hidden grid-cols-[120px_minmax(260px,1.5fr)_minmax(180px,0.75fr)_190px_104px] items-center gap-4 border-b bg-background/95 px-5 py-2 text-[11px] font-medium text-muted-foreground backdrop-blur xl:grid">
            <div>{uiText("状态")}</div>
            <div>{uiText("邮件")}</div>
            <div>{uiText("投递信息")}</div>
            <div>{uiText("更新时间")}</div>
            <div className="text-right">{uiText("操作")}</div>
          </div>
        )}
        {!loading &&
          items.map((item) => (
            <SendQueueRow
              key={item.id}
              item={item}
              mobile={mobile}
              dense={dense}
              pending={pendingId === item.id}
              onRetry={() => onRetry(item)}
              onCancel={() => onCancel(item)}
              onAudit={() => onAudit(item)}
              canMutate={canMutate}
            />
          ))}
      </ScrollArea>
    </div>
  )
}

function SendQueueRow({
  item,
  mobile,
  dense,
  pending,
  onRetry,
  onCancel,
  onAudit,
  canMutate,
}: {
  item: SendQueueItem
  mobile: boolean
  dense: boolean
  pending: boolean
  onRetry: () => void
  onCancel: () => void
  onAudit: () => void
  canMutate: boolean
}) {
  useUiLanguage()

  const recipients = item.recipients?.length ? item.recipients.join(", ") : "未记录收件人"
  const failure = item.lastError || item.error || item.failureReason || ""
  const canRetry = item.status === "failed"
  const canCancel = item.status === "queued" || item.status === "failed"
  return (
    <div
      className={cn(
        "border-b transition-colors hover:bg-accent/30",
        mobile ? "px-4 py-4" : dense ? "px-5 py-2.5" : "px-5 py-3.5"
      )}
    >
      <div
        className={cn(
          "gap-4 space-y-3 xl:grid xl:grid-cols-[120px_minmax(260px,1.5fr)_minmax(180px,0.75fr)_190px_104px] xl:items-center xl:space-y-0"
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <SendQueueStatusBadge status={item.status} />
          <span className="text-xs text-muted-foreground xl:hidden">
            {formatDateTime(item.updatedAt || item.createdAt)}
          </span>
        </div>
        <div className="min-w-0">
          <div
            className="truncate text-sm font-semibold"
            title={item.subject || uiText("(无主题)")}
          >
            {item.subject || uiText("(无主题)")}
          </div>
          <div className="mt-1 truncate text-xs text-muted-foreground" title={recipients}>
            {uiText("发给 {0}", [recipients])}
          </div>
          {failure && (
            <div
              className="mt-2 line-clamp-2 rounded bg-destructive/[0.08] px-2 py-1 text-xs text-destructive"
              title={uiText(errorMessage(failure))}
            >
              {uiText(errorMessage(failure))}
            </div>
          )}
        </div>
        <div className="min-w-0 text-xs">
          <div className="truncate font-medium" title={uiText(sendQueueSourceLabel(item.source))}>
            {uiText(sendQueueSourceLabel(item.source))}
          </div>
          <div className="mt-1 text-muted-foreground">
            {uiText("尝试 {0}/{1}", [item.attemptCount, item.maxAttempts])}
          </div>
          {item.nextAttemptAt && (
            <div
              className="mt-1 truncate text-muted-foreground"
              title={formatDateTime(item.nextAttemptAt)}
            >
              {uiText("下次 {0}", [formatDateTime(item.nextAttemptAt)])}
            </div>
          )}
        </div>
        <div className="hidden min-w-0 text-xs xl:block">
          <div className="font-medium text-foreground">
            {formatDateTime(item.updatedAt || item.createdAt)}
          </div>
          {item.deliveredAt && (
            <div className="mt-1 truncate text-muted-foreground">
              {uiText("投递于 {0}", [formatDateTime(item.deliveredAt)])}
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground"
            onClick={onAudit}
            title={uiText("查看时间线")}
            aria-label={uiText("查看时间线")}
          >
            <History className="h-4 w-4" />
          </Button>
          {canMutate && canRetry && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              disabled={pending}
              onClick={onRetry}
              title={pending ? uiText("处理中...") : uiText("重试任务")}
              aria-label={pending ? uiText("处理中...") : uiText("重试任务")}
            >
              <RotateCcw className={cn("h-4 w-4", pending && "animate-spin")} />
            </Button>
          )}
          {canMutate && canCancel && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground"
                  disabled={pending}
                  title={uiText("更多操作")}
                  aria-label={uiText("更多操作")}
                >
                  <Ellipsis className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={onCancel}
                >
                  <X className="h-4 w-4" />
                  {uiText("取消任务")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </div>
  )
}

function SendQueueStatusBadge({ status }: { status: SendQueueStatus }) {
  useUiLanguage()

  const label =
    status === "queued"
      ? "排队中"
      : status === "sending"
        ? "发送中"
        : status === "delivered"
          ? "已投递"
          : status === "failed"
            ? "发送失败"
            : "已取消"
  const styles =
    status === "queued"
      ? "border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900/60 dark:text-zinc-300"
      : status === "sending"
        ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300"
        : status === "delivered"
          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
          : status === "failed"
            ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
            : "border-zinc-200 bg-zinc-100 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
  return (
    <Badge
      variant="outline"
      className={cn("h-6 shrink-0 gap-1.5 rounded-md px-2 text-[11px] font-medium", styles)}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {uiText(label)}
    </Badge>
  )
}

function SendQueueAuditDialog({
  open,
  loading,
  events,
  onOpenChange,
}: {
  open: boolean
  loading: boolean
  events: SendQueueAuditEvent[]
  onOpenChange: (open: boolean) => void
}) {
  useUiLanguage()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(92vw,42rem)] max-w-none">
        <DialogHeader>
          <DialogTitle>{uiText("投递时间线")}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-auto pr-1">
          {loading && (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-14 w-full" />
              ))}
            </div>
          )}
          {!loading && events.length === 0 && (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              {uiText("暂无投递事件")}
            </div>
          )}
          {!loading && events.length > 0 && (
            <div className="ml-2 border-l">
              {events.map((event) => (
                <div key={event.id} className="relative pb-5 pl-5 last:pb-0">
                  <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-foreground" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      {event.status && <SendQueueStatusBadge status={event.status} />}
                      <span>
                        {event.message || event.event || event.eventType || uiText("队列事件")}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(event.createdAt)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {typeof event.attemptCount === "number" && (
                      <span>{uiText("尝试次数：{0}", [event.attemptCount])}</span>
                    )}
                    {event.error && (
                      <span className="w-full rounded bg-destructive/[0.08] px-2 py-1.5 text-destructive">
                        {uiText(errorMessage(event.error))}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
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

function sendQueueSourceLabel(source: string) {
  const normalized = source.toLowerCase()
  if (normalized === "submission") return "SMTP Submission"
  if (normalized === "webmail") return "Webmail"
  if (normalized === "open_api") return "Open API"
  if (normalized === "scheduled") return "定时发送"
  if (normalized === "forward_verification") return "转发邮箱验证"
  if (normalized.startsWith("rule_forward:")) return "收件规则自动转发"
  return source || "未知"
}

function datetimeLocalToISO(value: string) {
  if (!value) return ""
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "" : date.toISOString()
}

type BulkAction = "read" | "unread" | "star" | "unstar" | "archive" | "trash" | "spam" | "delete"

function BulkActionMenu({
  pending,
  onAction,
}: {
  pending: boolean
  onAction: (action: BulkAction) => void
}) {
  useUiLanguage()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={pending}>
          {uiText("批量操作")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onAction("read")}>{uiText("标为已读")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAction("unread")}>
          {uiText("标为未读")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAction("star")}>{uiText("添加星标")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAction("unstar")}>
          {uiText("取消星标")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAction("archive")}>{uiText("归档")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAction("trash")}>
          {uiText("移入回收站")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAction("spam")}>
          {uiText("移入垃圾邮件")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAction("delete")} className="text-destructive">
          {uiText("删除")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function SidebarContextMenu({
  state,
  canOrganize,
  pending,
  onClose,
  onOpen,
  onRefresh,
  onCreateFolder,
  onMove,
  onDelete,
}: {
  state: SidebarContextMenuState | null
  canOrganize: boolean
  pending: boolean
  onClose: () => void
  onOpen: (item: MailMenuItem) => void
  onRefresh: () => void
  onCreateFolder: () => void
  onMove: (item: MailMenuItem, action: "top" | "up" | "down" | "bottom") => void
  onDelete: (item: MailMenuItem) => void
}) {
  useUiLanguage()

  React.useEffect(() => {
    if (!state) return
    const close = () => onClose()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("pointerdown", close)
    window.addEventListener("resize", close)
    window.addEventListener("scroll", close, true)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("pointerdown", close)
      window.removeEventListener("resize", close)
      window.removeEventListener("scroll", close, true)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [state, onClose])

  if (!state) return null
  const item = state.item
  const customFolder = item.type === "folder" && item.custom
  const position = contextMenuPosition(state.x, state.y)
  const itemClass = "h-auto w-full justify-start rounded px-2 py-1.5 text-left font-normal"
  return (
    <div
      className="fixed z-[110] w-48 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
      style={{ left: position.x, top: position.y }}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
      role="menu"
    >
      <Button type="button" variant="ghost" className={itemClass} onClick={() => onOpen(item)}>
        <Inbox className="h-4 w-4" />
        {uiText("打开")}
      </Button>
      <Button type="button" variant="ghost" className={itemClass} onClick={onRefresh}>
        <RefreshCcw className="h-4 w-4" />
        {uiText("刷新")}
      </Button>
      {canOrganize && (
        <Button type="button" variant="ghost" className={itemClass} onClick={onCreateFolder}>
          <Plus className="h-4 w-4" />
          {uiText("新建文件夹")}
        </Button>
      )}
      {canOrganize && customFolder && (
        <>
          <div className="my-1 h-px bg-border" />
          <Button
            type="button"
            variant="ghost"
            className={itemClass}
            disabled={pending}
            onClick={() => onMove(item, "top")}
          >
            <ArrowLeft className="h-4 w-4 rotate-90" />
            {uiText("移到最上")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={itemClass}
            disabled={pending}
            onClick={() => onMove(item, "up")}
          >
            <ChevronDown className="h-4 w-4 rotate-180" />
            {uiText("上移一位")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={itemClass}
            disabled={pending}
            onClick={() => onMove(item, "down")}
          >
            <ChevronDown className="h-4 w-4" />
            {uiText("下移一位")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={itemClass}
            disabled={pending}
            onClick={() => onMove(item, "bottom")}
          >
            <ArrowLeft className="h-4 w-4 -rotate-90" />
            {uiText("移到最下")}
          </Button>
          <div className="my-1 h-px bg-border" />
          <Button
            type="button"
            variant="ghost"
            className={cn(
              itemClass,
              "text-destructive hover:bg-destructive/10 hover:text-destructive"
            )}
            onClick={() => onDelete(item)}
          >
            <Trash2 className="h-4 w-4" />
            {uiText("删除文件夹")}
          </Button>
        </>
      )}
    </div>
  )
}

function MessageContextMenu({
  state,
  labels,
  folders,
  canSend,
  canOrganize,
  canManageLabels,
  labelPending,
  onClose,
  onAction,
  onMoveToFolder,
  onToggleLabel,
}: {
  state: MessageContextMenuState | null
  labels: MailLabel[]
  folders: MailFolder[]
  canSend: boolean
  canOrganize: boolean
  canManageLabels: boolean
  labelPending: boolean
  onClose: () => void
  onAction: (
    action:
      "open" | "reply" | "forward" | "read" | "star" | "archive" | "trash" | "spam" | "delete",
    message: MailMessage
  ) => void
  onMoveToFolder: (message: MailMessage, folderName: string) => void
  onToggleLabel: (message: MailMessage, label: MailLabel) => void
}) {
  useUiLanguage()

  React.useEffect(() => {
    if (!state) return
    const close = () => onClose()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("pointerdown", close)
    window.addEventListener("resize", close)
    window.addEventListener("scroll", close, true)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("pointerdown", close)
      window.removeEventListener("resize", close)
      window.removeEventListener("scroll", close, true)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [state, onClose])

  if (!state) return null
  const { message } = state
  const position = contextMenuPosition(state.x, state.y)
  const draft = message.folder === "Drafts"
  const itemClass = "h-auto w-full justify-start rounded-sm px-3 py-2 text-left font-normal"

  function item(
    label: string,
    icon: React.ReactNode,
    action: Parameters<typeof onAction>[0],
    destructive = false
  ) {
    return (
      <Button
        type="button"
        variant="ghost"
        className={cn(itemClass, destructive && "text-destructive hover:text-destructive")}
        onClick={() => onAction(action, message)}
      >
        {icon}
        <span>{uiText(label)}</span>
      </Button>
    )
  }
  function toggleLabel(label: MailLabel) {
    onToggleLabel(message, label)
    onClose()
  }
  function moveToFolder(folderName: string) {
    onMoveToFolder(message, folderName)
    onClose()
  }
  const movableFolders = folders.filter(
    (folder) => folder.name !== message.folder && folder.name !== "Drafts"
  )

  return (
    <div
      className="fixed z-[110] w-52 rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
      style={{ left: position.x, top: position.y }}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => event.stopPropagation()}
      role="menu"
    >
      {item(
        draft ? uiText("编辑草稿") : uiText("打开邮件"),
        draft ? <PencilLine className="h-4 w-4" /> : <Mail className="h-4 w-4" />,
        "open"
      )}
      {!draft && canSend && (
        <>
          {item(uiText("回复"), <Reply className="h-4 w-4" />, "reply")}
          {item(uiText("转发"), <Forward className="h-4 w-4" />, "forward")}
        </>
      )}
      {!draft && canOrganize && (
        <>
          <div className="-mx-1 my-1 h-px bg-border" />
          {item(
            message.isRead ? uiText("标为未读") : uiText("标为已读"),
            <MailCheck className="h-4 w-4" />,
            "read"
          )}
          {item(
            message.isStarred ? uiText("取消星标") : uiText("添加星标"),
            <Star
              className={cn("h-4 w-4", message.isStarred && "fill-yellow-400 text-yellow-500")}
            />,
            "star"
          )}
          {item(
            message.folder === "Archive" ? uiText("取消归档") : uiText("归档"),
            <Archive className="h-4 w-4" />,
            "archive"
          )}
          {message.folder !== "Trash" &&
            item(uiText("移入回收站"), <Trash2 className="h-4 w-4" />, "trash")}
          {message.folder !== "Spam" &&
            item(uiText("移入垃圾邮件"), <Trash2 className="h-4 w-4" />, "spam")}
        </>
      )}
      {!draft && canOrganize && movableFolders.length > 0 && (
        <>
          <div className="-mx-1 my-1 h-px bg-border" />
          <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
            {uiText("移动到")}
          </div>
          <div className="max-h-44 overflow-y-auto">
            {movableFolders.map((folder) => (
              <Button
                key={folder.id}
                type="button"
                variant="ghost"
                className={itemClass}
                onClick={() => moveToFolder(folder.name)}
              >
                {folderIcons[folder.role] || <Inbox className="h-4 w-4" />}
                <span className="min-w-0 flex-1 truncate text-left">
                  {folderLabels[folder.name] ? uiText(folderLabels[folder.name]) : folder.name}
                </span>
                {folder.totalCount > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {uiText("{0}", [folder.totalCount])}
                  </span>
                )}
              </Button>
            ))}
          </div>
        </>
      )}
      {canManageLabels && labels.length > 0 && (
        <>
          <div className="-mx-1 my-1 h-px bg-border" />
          <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
            {uiText("标签")}
          </div>
          <div className="max-h-44 overflow-y-auto">
            {labels.map((label) => {
              const active = (message.labels || []).some((item) => item.id === label.id)
              const colors = generateLabelColor(label.name)
              return (
                <Button
                  key={label.id}
                  type="button"
                  variant="ghost"
                  className={itemClass}
                  disabled={labelPending}
                  onClick={() => toggleLabel(label)}
                >
                  <Check className={cn("h-4 w-4", active ? "opacity-100" : "opacity-0")} />
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: colors.backgroundColor }}
                  />
                  <span className="min-w-0 flex-1 truncate text-left">
                    {active ? uiText("移除 {0}", [label.name]) : label.name}
                  </span>
                </Button>
              )
            })}
          </div>
        </>
      )}
      {canOrganize && (
        <>
          <div className="-mx-1 my-1 h-px bg-border" />
          {item(uiText("删除"), <Trash2 className="h-4 w-4" />, "delete", true)}
        </>
      )}
    </div>
  )
}

function contextMenuPosition(x: number, y: number) {
  const width = 208
  const height = 312
  const padding = 8
  const maxX = Math.max(padding, window.innerWidth - width - padding)
  const maxY = Math.max(padding, window.innerHeight - height - padding)
  return { x: Math.min(Math.max(x, padding), maxX), y: Math.min(Math.max(y, padding), maxY) }
}

function CreateFolderDialog({
  open,
  pending,
  onOpenChange,
  onCreate,
}: {
  open: boolean
  pending: boolean
  onOpenChange: (open: boolean) => void
  onCreate: (name: string) => void
}) {
  useUiLanguage()

  const [name, setName] = React.useState("")
  React.useEffect(() => {
    if (open) setName("")
  }, [open])
  const trimmed = name.trim()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(92vw,28rem)] max-w-none">
        <DialogHeader>
          <DialogTitle>{uiText("新建文件夹")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (trimmed) onCreate(trimmed)
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="new-folder-name">{uiText("文件夹名称")}</Label>
            <Input
              id="new-folder-name"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={uiText("例如：客户、账单、项目归档")}
            />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {uiText("取消")}
            </Button>
            <Button disabled={!trimmed || pending}>
              {pending ? uiText("创建中...") : uiText("创建")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function MailPagination({
  pageIndex,
  pageSize,
  itemCount,
  totalCount,
  hasPreviousPage,
  hasNextPage,
  loading,
  onPageSizeChange,
  onPreviousPage,
  onNextPage,
}: {
  pageIndex: number
  pageSize: MailPageSize
  itemCount: number
  totalCount?: number
  hasPreviousPage: boolean
  hasNextPage: boolean
  loading: boolean
  onPageSizeChange: (size: MailPageSize) => void
  onPreviousPage: () => void
  onNextPage: () => void
}) {
  useUiLanguage()

  const pageNumber = pageIndex + 1
  const totalPages =
    typeof totalCount === "number" ? Math.max(1, Math.ceil(totalCount / pageSize)) : undefined
  const rangeStart = itemCount > 0 ? pageIndex * pageSize + 1 : 0
  const rangeEnd =
    itemCount > 0 ? Math.min(totalCount ?? Number.MAX_SAFE_INTEGER, rangeStart + itemCount - 1) : 0
  return (
    <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-t bg-background px-3 py-2 text-xs text-muted-foreground">
      <div className="min-w-0 truncate whitespace-nowrap">
        {typeof totalCount === "number"
          ? `${rangeStart}–${rangeEnd} / ${totalCount}`
          : uiText("第 {0} 页", [pageNumber])}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="hidden whitespace-nowrap min-[420px]:inline">{uiText("每页")}</span>
        <Select
          value={String(pageSize)}
          onValueChange={(value) => onPageSizeChange(Number(value) as MailPageSize)}
          disabled={loading}
        >
          <SelectTrigger
            className="h-8 w-[68px] bg-background px-2"
            aria-label={uiText("每页邮件数")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="20">20</SelectItem>
            <SelectItem value="30">30</SelectItem>
            <SelectItem value="50">50</SelectItem>
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          disabled={!hasPreviousPage || loading}
          onClick={onPreviousPage}
          title={uiText("上一页")}
          aria-label={uiText("上一页")}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="min-w-10 whitespace-nowrap text-center text-foreground">
          {uiText("{0}", [pageNumber])}
          {totalPages ? ` / ${totalPages}` : ""}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          disabled={!hasNextPage || loading}
          onClick={onNextPage}
          title={uiText("下一页")}
          aria-label={uiText("下一页")}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}

function CompactMailView({
  title,
  icon,
  messages,
  pageItemCount,
  total,
  selectedIds,
  allSelected,
  someSelected,
  loading,
  pageIndex,
  pageSize,
  hasPreviousPage,
  hasNextPage,
  pageLoading,
  emptyMessage,
  selectedId,
  selected,
  threadMessages,
  threadScope,
  detailLoading,
  labels,
  labelPending,
  onSelect,
  onSelectAll,
  onToggleSelected,
  scheduledDraftIds,
  onPageSizeChange,
  onPreviousPage,
  onNextPage,
  onCloseReader,
  restoreSpam,
  restoringSpam,
  onStar,
  onReply,
  onForward,
  onSendTimeline,
  onArchive,
  onDelete,
  onToggleRead,
  onAddLabel,
  onRemoveLabel,
  bulkPending,
  onBulkAction,
  onContextMenu,
  canSend,
  canOrganize,
  canManageLabels,
  canDownloadAttachments,
  language,
}: {
  title: string
  icon?: React.ReactNode
  messages: MailMessage[]
  pageItemCount: number
  total?: number
  selectedIds: string[]
  allSelected: boolean
  someSelected: boolean
  loading: boolean
  pageIndex: number
  pageSize: MailPageSize
  hasPreviousPage: boolean
  hasNextPage: boolean
  pageLoading: boolean
  emptyMessage: string
  selectedId: string | null
  selected?: MailMessage
  threadMessages: MailMessage[]
  threadScope: string
  detailLoading: boolean
  labels: MailLabel[]
  labelPending: boolean
  onSelect: (id: string | null) => void
  onSelectAll: (checked: boolean) => void
  onToggleSelected: (id: string, checked: boolean) => void
  scheduledDraftIds: Set<string>
  onPageSizeChange: (size: MailPageSize) => void
  onPreviousPage: () => void
  onNextPage: () => void
  onCloseReader: () => void
  restoreSpam?: () => void
  restoringSpam: boolean
  onStar: (message: MailMessage) => void
  onReply: (message: MailMessage, all?: boolean) => void
  onForward: (message: MailMessage) => void
  onSendTimeline: (message: MailMessage) => void
  onArchive: (message: MailMessage) => void
  onDelete: (message: MailMessage) => void
  onToggleRead: (message: MailMessage) => void
  onAddLabel: (message: MailMessage, label: MailLabel) => void
  onRemoveLabel: (message: MailMessage, labelId: string) => void
  bulkPending: boolean
  onBulkAction: (action: BulkAction) => void
  onContextMenu: (event: React.MouseEvent, message: MailMessage) => void
  canSend: boolean
  canOrganize: boolean
  canManageLabels: boolean
  canDownloadAttachments: boolean
  language: Language
}) {
  useUiLanguage()

  const selectedIndex = selectedId ? messages.findIndex((message) => message.id === selectedId) : -1
  const previousMessage = selectedIndex > 0 ? messages[selectedIndex - 1] : undefined
  const nextMessage =
    selectedIndex >= 0 && selectedIndex < messages.length - 1
      ? messages[selectedIndex + 1]
      : undefined

  if (selectedId) {
    return (
      <CompactMessageDetail
        selected={selected}
        threadMessages={threadMessages}
        threadScope={threadScope}
        loading={detailLoading}
        labels={labels}
        labelPending={labelPending}
        previousMessage={previousMessage}
        nextMessage={nextMessage}
        onBack={onCloseReader}
        restoreSpam={restoreSpam}
        restoringSpam={restoringSpam}
        onSelect={onSelect}
        onStar={onStar}
        onReply={onReply}
        onForward={onForward}
        onSendTimeline={onSendTimeline}
        onArchive={onArchive}
        onDelete={onDelete}
        onToggleRead={onToggleRead}
        onAddLabel={onAddLabel}
        onRemoveLabel={onRemoveLabel}
        canSend={canSend}
        canOrganize={canOrganize}
        canManageLabels={canManageLabels}
        canDownloadAttachments={canDownloadAttachments}
        language={language}
      />
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {canOrganize && (
            <Checkbox
              aria-label={uiText("选择当前页邮件")}
              checked={allSelected ? true : someSelected ? "indeterminate" : false}
              onCheckedChange={(value) => onSelectAll(value === true)}
            />
          )}
          <div className="flex min-w-0 items-center gap-2 text-base font-semibold">
            {icon}
            <span className="truncate">{title}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {selectedIds.length > 0 ? (
            <>
              <span className="hidden text-sm text-muted-foreground min-[380px]:inline">
                {uiText("已选 {0} 封", [selectedIds.length])}
              </span>
              {canOrganize && <BulkActionMenu pending={bulkPending} onAction={onBulkAction} />}
            </>
          ) : (
            <div className="text-sm text-muted-foreground">
              {typeof total === "number"
                ? uiText("{0} / {1} 封", [messages.length, total])
                : uiText("{0} 封", [messages.length])}
            </div>
          )}
        </div>
      </div>
      <ScrollArea key={`compact-mail-page-${pageIndex}`} className={mailListScrollClassName}>
        {loading && <MessageSkeleton />}
        {messages.map((message) => (
          <CompactMessageRow
            key={message.id}
            message={message}
            active={selectedId === message.id}
            checked={selectedIds.includes(message.id)}
            scheduled={scheduledDraftIds.has(message.id)}
            onCheckedChange={(checked) => onToggleSelected(message.id, checked)}
            onClick={() => onSelect(message.id)}
            onContextMenu={(event) => onContextMenu(event, message)}
            onStar={() => onStar(message)}
            canOrganize={canOrganize}
          />
        ))}
        {!loading && messages.length === 0 && (
          <div className="p-8 text-center text-sm text-muted-foreground">
            {uiText(emptyMessage)}
          </div>
        )}
      </ScrollArea>
      <MailPagination
        pageIndex={pageIndex}
        pageSize={pageSize}
        itemCount={pageItemCount}
        totalCount={total}
        hasPreviousPage={hasPreviousPage}
        hasNextPage={hasNextPage}
        loading={pageLoading}
        onPageSizeChange={onPageSizeChange}
        onPreviousPage={onPreviousPage}
        onNextPage={onNextPage}
      />
    </div>
  )
}

function CompactMessageDetail({
  restoreSpam,
  restoringSpam,
  selected,
  threadMessages,
  threadScope,
  loading,
  labels,
  labelPending,
  previousMessage,
  nextMessage,
  onBack,
  onSelect,
  onStar,
  onReply,
  onForward,
  onSendTimeline,
  onArchive,
  onDelete,
  onToggleRead,
  onAddLabel,
  onRemoveLabel,
  canSend,
  canOrganize,
  canManageLabels,
  canDownloadAttachments,
  language,
}: {
  selected?: MailMessage
  threadMessages: MailMessage[]
  threadScope: string
  loading: boolean
  labels: MailLabel[]
  labelPending: boolean
  previousMessage?: MailMessage
  nextMessage?: MailMessage
  onBack: () => void
  restoreSpam?: () => void
  restoringSpam: boolean
  onSelect: (id: string | null) => void
  onStar: (message: MailMessage) => void
  onReply: (message: MailMessage, all?: boolean) => void
  onForward: (message: MailMessage) => void
  onSendTimeline: (message: MailMessage) => void
  onArchive: (message: MailMessage) => void
  onDelete: (message: MailMessage) => void
  onToggleRead: (message: MailMessage) => void
  onAddLabel: (message: MailMessage, label: MailLabel) => void
  onRemoveLabel: (message: MailMessage, labelId: string) => void
  canSend: boolean
  canOrganize: boolean
  canManageLabels: boolean
  canDownloadAttachments: boolean
  language: Language
}) {
  useUiLanguage()

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className="shrink-0 border-b px-3 py-2 sm:px-4">
        <div className="flex min-h-10 items-center gap-2 sm:hidden">
          <Button variant="ghost" size="icon" onClick={onBack} aria-label={uiText("返回")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0 flex-1 truncate text-sm font-semibold">
            {selected?.subject || uiText("邮件详情")}
          </div>
          <Button
            variant="ghost"
            size="icon"
            disabled={!previousMessage}
            onClick={() => previousMessage && onSelect(previousMessage.id)}
            aria-label={uiText("上一封")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={!nextMessage}
            onClick={() => nextMessage && onSelect(nextMessage.id)}
            aria-label={uiText("下一封")}
          >
            <ArrowLeft className="h-4 w-4 rotate-180" />
          </Button>
          {selected && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={uiText("更多操作")}>
                  <Ellipsis className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {selected.folder === "Drafts" ? (
                  <DropdownMenuItem onSelect={() => onSelect(selected.id)}>
                    <PencilLine className="h-4 w-4" />
                    {uiText("编辑草稿")}
                  </DropdownMenuItem>
                ) : (
                  <>
                    {canSend && (
                      <DropdownMenuItem onSelect={() => onReply(selected)}>
                        <Reply className="h-4 w-4" />
                        {uiText("回复")}
                      </DropdownMenuItem>
                    )}
                    {canSend && (
                      <DropdownMenuItem onSelect={() => onForward(selected)}>
                        <Forward className="h-4 w-4" />
                        {uiText("转发")}
                      </DropdownMenuItem>
                    )}
                    {selected.sendQueueId && (
                      <DropdownMenuItem onSelect={() => onSendTimeline(selected)}>
                        <History className="h-4 w-4" />
                        {uiText("投递时间线")}
                      </DropdownMenuItem>
                    )}
                    {canOrganize && (
                      <DropdownMenuItem onSelect={() => onArchive(selected)}>
                        <Archive className="h-4 w-4" />
                        {selected.folder === "Archive" ? uiText("取消归档") : uiText("归档")}
                      </DropdownMenuItem>
                    )}
                    {canOrganize && (
                      <DropdownMenuItem onSelect={() => onToggleRead(selected)}>
                        <MailCheck className="h-4 w-4" />
                        {selected.isRead ? uiText("标为未读") : uiText("标为已读")}
                      </DropdownMenuItem>
                    )}
                    {canOrganize && (
                      <DropdownMenuItem onSelect={() => onStar(selected)}>
                        <Star
                          className={cn(
                            "h-4 w-4",
                            selected.isStarred && "fill-yellow-400 text-yellow-500"
                          )}
                        />
                        {selected.isStarred ? uiText("取消星标") : uiText("添加星标")}
                      </DropdownMenuItem>
                    )}
                  </>
                )}
                {canOrganize && (
                  <DropdownMenuItem
                    onSelect={() => onDelete(selected)}
                    className="text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                    {uiText("删除")}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        <div className="hidden min-h-10 items-center justify-between gap-3 sm:flex">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" />
              {uiText("返回")}
            </Button>
            {selected?.folder === "Drafts" ? (
              <Button variant="outline" size="sm" onClick={() => onSelect(selected.id)}>
                <PencilLine className="h-4 w-4" />
                {uiText("编辑草稿")}
              </Button>
            ) : (
              <>
                {selected && canSend && (
                  <Button variant="outline" size="sm" onClick={() => onReply(selected)}>
                    <Reply className="h-4 w-4" />
                    {uiText("回复")}
                  </Button>
                )}
                {selected && canSend && (
                  <Button variant="outline" size="sm" onClick={() => onForward(selected)}>
                    <Forward className="h-4 w-4" />
                    {uiText("转发")}
                  </Button>
                )}
                {selected?.sendQueueId && (
                  <Button variant="outline" size="sm" onClick={() => onSendTimeline(selected)}>
                    <History className="h-4 w-4" />
                    {uiText("投递时间线")}
                  </Button>
                )}
                {selected && canOrganize && (
                  <Button variant="outline" size="sm" onClick={() => onArchive(selected)}>
                    {selected.folder === "Archive" ? uiText("取消归档") : uiText("归档")}
                  </Button>
                )}
                {selected && canOrganize && (
                  <Button variant="outline" size="sm" onClick={() => onToggleRead(selected)}>
                    <MailCheck className="h-4 w-4" />
                    {selected.isRead ? uiText("标为未读") : uiText("标为已读")}
                  </Button>
                )}
                {selected && canOrganize && (
                  <Button variant="outline" size="sm" onClick={() => onStar(selected)}>
                    <Star
                      className={cn(
                        "h-4 w-4",
                        selected.isStarred && "fill-yellow-400 text-yellow-500"
                      )}
                    />
                    {selected.isStarred ? uiText("取消星标") : uiText("添加星标")}
                  </Button>
                )}
              </>
            )}
            {selected && canOrganize && (
              <Button variant="outline" size="sm" onClick={() => onDelete(selected)}>
                <Trash2 className="h-4 w-4" />
                {uiText("删除")}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={!previousMessage}
              onClick={() => previousMessage && onSelect(previousMessage.id)}
            >
              {uiText("上一封")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!nextMessage}
              onClick={() => nextMessage && onSelect(nextMessage.id)}
            >
              {uiText("下一封")}
            </Button>
          </div>
        </div>
      </div>
      {loading && (
        <div className="space-y-4 p-8">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
          <Separator />
          <Skeleton className="h-64 w-full" />
        </div>
      )}
      {!loading && !selected && (
        <div className="grid flex-1 place-items-center text-sm text-muted-foreground">
          {uiText("邮件不存在")}
        </div>
      )}
      {selected && (
        <ScrollArea className="min-h-0 flex-1">
          <div className="w-full px-4 py-4 sm:px-8 sm:py-6">
            <div className="space-y-5 border-b pb-5">
              <div className="flex items-start gap-3">
                <h1 className="min-w-0 flex-1 break-words text-xl font-semibold tracking-tight sm:text-2xl">
                  {selected.subject}
                </h1>
                {canOrganize && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={selected.isStarred ? uiText("取消星标") : uiText("添加星标")}
                    className="text-muted-foreground hover:text-yellow-500"
                    onClick={() => onStar(selected)}
                  >
                    <Star
                      className={cn(
                        "h-5 w-5",
                        selected.isStarred && "fill-yellow-400 text-yellow-500"
                      )}
                    />
                  </Button>
                )}
              </div>
              <MessageMetaPanel
                message={selected}
                {...(canManageLabels
                  ? {
                      availableLabels: labels,
                      onAddLabel: (label: MailLabel) => onAddLabel(selected, label),
                      onRemoveLabel: (labelId: string) => onRemoveLabel(selected, labelId),
                      labelPending,
                    }
                  : {})}
              />
            </div>
            <div className="py-6 sm:py-8">
              <MailRisk message={selected} onRestore={restoreSpam} restoring={restoringSpam} />
              <ConversationReading
                key={`thread-reader:${threadScope}:${selected.id}`}
                selected={selected}
                items={threadMessages}
                threadScope={threadScope}
                language={language}
                canDownloadAttachments={canDownloadAttachments}
                canSend={canSend && selected.folder !== "Drafts"}
                onReply={onReply}
                onForward={onForward}
              />
            </div>
          </div>
        </ScrollArea>
      )}
    </div>
  )
}

type ConversationActions = {
  canSend: boolean
  onReply: (message: MailMessage, all?: boolean) => void
  onForward: (message: MailMessage) => void
}

function ConversationReplyActions({
  message,
  canSend,
  onReply,
  onForward,
}: ConversationActions & { message: MailMessage }) {
  if (!canSend || message.folder === "Drafts") return null
  return (
    <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
      <Button variant="outline" size="sm" onClick={() => onReply(message)}>
        <Reply className="h-4 w-4" />
        {uiText("回复")}
      </Button>
      <Button variant="outline" size="sm" onClick={() => onReply(message, true)}>
        <Reply className="h-4 w-4" />
        {uiText("回复全部")}
      </Button>
      <Button variant="outline" size="sm" onClick={() => onForward(message)}>
        <Forward className="h-4 w-4" />
        {uiText("转发")}
      </Button>
    </div>
  )
}

function ConversationHeader({ message }: { message: MailMessage }) {
  return (
    <span className="block min-w-0 flex-1 space-y-1 text-left">
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span
          data-lanqin-i18n-ignore
          className="min-w-0 break-all font-medium"
          title={senderTitle(message)}
        >
          {senderDisplayName(message)}{" "}
          <span className="font-normal text-muted-foreground">{senderAddress(message)}</span>
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {formatDate(message.receivedAt)}
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {message.folder === "Sent" && <Badge variant="outline">{uiText("已发送")}</Badge>}
        <span data-lanqin-i18n-ignore className="min-w-0 truncate">
          {message.subject || uiText("(无主题)")}
        </span>
      </span>
      {message.snippet && (
        <span
          data-lanqin-i18n-ignore
          className="line-clamp-2 whitespace-normal break-words text-xs text-muted-foreground"
        >
          {message.snippet}
        </span>
      )}
    </span>
  )
}

function HistoricalConversationMessage({
  summary,
  threadScope,
  language,
  canDownloadAttachments,
  ...actions
}: ConversationActions & {
  summary: MailMessage
  threadScope: string
  language: Language
  canDownloadAttachments: boolean
}) {
  const [expanded, setExpanded] = React.useState(false)
  const contentId = React.useId()
  // Mount the fetch only after an explicit expand; never mark historical mail
  // read. Unmount on close and discard cached detail at the access boundary.
  return (
    <section className="rounded-md border">
      <Button
        type="button"
        variant="ghost"
        aria-expanded={expanded}
        aria-controls={contentId}
        className="h-auto w-full justify-start whitespace-normal p-3"
        onClick={() => setExpanded((value) => !value)}
      >
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 transition-transform", !expanded && "-rotate-90")}
        />
        <ConversationHeader message={summary} />
      </Button>
      <div id={contentId} hidden={!expanded}>
        {expanded && (
          <HistoricalConversationBody
            key={`${threadScope}:${summary.id}`}
            summary={summary}
            threadScope={threadScope}
            language={language}
            canDownloadAttachments={canDownloadAttachments}
            {...actions}
          />
        )}
      </div>
    </section>
  )
}

function HistoricalConversationBody({
  summary,
  threadScope,
  language,
  canDownloadAttachments,
  ...actions
}: ConversationActions & {
  summary: MailMessage
  threadScope: string
  language: Language
  canDownloadAttachments: boolean
}) {
  const message = useQuery({
    queryKey: ["message-thread-member", threadScope, summary.id],
    queryFn: () => api.message(summary.id, { markRead: false }),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    retry: false,
  })
  if (message.isFetching)
    return (
      <div className="p-4">
        <Skeleton className="h-24 w-full" />
      </div>
    )
  if (message.isError || !message.data || message.data.mailboxId !== summary.mailboxId) {
    return (
      <div className="flex flex-wrap items-center gap-2 border-t p-3 text-sm" role="status">
        {uiText("无法加载历史邮件")}
        <Button variant="outline" size="sm" onClick={() => void message.refetch()}>
          {uiText("重试")}
        </Button>
      </div>
    )
  }
  return (
    <div className="border-t p-3 sm:p-4">
      <MailRisk message={message.data} restoring={false} />
      <HostMessageDetail
        selected={message.data}
        language={language}
        canDownloadAttachments={canDownloadAttachments}
      />
      <ConversationReplyActions message={message.data} {...actions} />
    </div>
  )
}

function ConversationReading({
  selected,
  items,
  threadScope,
  language,
  canDownloadAttachments,
  ...actions
}: ConversationActions & {
  selected: MailMessage
  items: MailMessage[]
  threadScope: string
  language: Language
  canDownloadAttachments: boolean
}) {
  const members = items.filter(
    (item) => item.id !== selected.id && item.mailboxId === selected.mailboxId
  )
  const current = (
    <>
      <HostMessageDetail
        selected={selected}
        language={language}
        canDownloadAttachments={canDownloadAttachments}
      />
      <ConversationReplyActions message={selected} {...actions} />
    </>
  )
  if (!members.length) return current
  const ordered = [...members, selected].sort(
    (a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt) || a.id.localeCompare(b.id)
  )
  return (
    <section className="space-y-2">
      <h2 className="mb-2 text-sm font-medium">{uiText("同会话邮件 ({0})", [ordered.length])}</h2>
      {ordered.map((item) =>
        item.id === selected.id ? (
          <section key={item.id} className="rounded-md border">
            <div className="border-b p-3">
              <ConversationHeader message={selected} />
            </div>
            <div className="p-3 sm:p-4">{current}</div>
          </section>
        ) : (
          <HistoricalConversationMessage
            key={item.id}
            summary={item}
            threadScope={threadScope}
            language={language}
            canDownloadAttachments={canDownloadAttachments}
            {...actions}
          />
        )
      )}
    </section>
  )
}

function HostMessageDetail({
  selected,
  language,
  canDownloadAttachments,
}: {
  selected: MailMessage
  language: Language
  canDownloadAttachments: boolean
}) {
  const { id, messageDetail: Detail } = useFrontTemplate()
  const body = (
    <TranslatableMailBody
      key={`${selected.externalAccountId || ""}:${selected.id}`}
      message={selected}
      language={language}
    />
  )
  const attachments =
    selected.attachments && selected.attachments.length > 0 ? (
      <div className="mt-8 rounded-lg border p-4">
        <div className="mb-3 font-medium">{uiText("附件")}</div>
        <div className="space-y-2">
          {selected.attachments.map((a) => (
            <MailAttachment
              key={`${selected.id}-${a.id}`}
              {...a}
              href={attachmentHref(selected, a.id)}
              sizeLabel={formatBytes(a.sizeBytes)}
              allowed={canDownloadAttachments}
            />
          ))}
        </div>
      </div>
    ) : null
  const fallback = (
    <>
      {body}
      {attachments}
    </>
  )
  if (!Detail) return fallback
  return (
    <LayoutBoundary layoutId={id} fallback={fallback}>
      <Detail body={body} attachments={attachments} />
    </LayoutBoundary>
  )
}

function TranslatableMailBody({ message, language }: { message: MailMessage; language: Language }) {
  useUiLanguage()

  const [translatedText, setTranslatedText] = React.useState("")
  const [translatedHtml, setTranslatedHtml] = React.useState("")
  const [showTranslated, setShowTranslated] = React.useState(false)
  const [truncated, setTruncated] = React.useState(false)
  const { toast } = useToast()
  const targetLanguage = normalizeTranslationLanguage(language)
  const blockRemote = blockRemoteMailContent(message)
  const sourceText = React.useMemo(() => {
    if (message.bodyText) return message.bodyText.trim()
    const html = message.bodyHtml || message.snippet || ""
    return stripHtml(blockRemote ? withoutRemoteContent(html) : html).trim()
  }, [message.bodyHtml, message.bodyText, message.snippet, blockRemote])
  const shouldShow = targetLanguage && shouldOfferMessageTranslation(sourceText, language)
  const translatedMessage = React.useMemo<MailMessage>(
    () => ({ ...message, bodyText: translatedText, bodyHtml: translatedHtml }),
    [message, translatedHtml, translatedText]
  )
  const {
    mutate: translate,
    reset: resetTranslation,
    isPending: translationPending,
  } = useMutation({
    mutationFn: () =>
      message.externalAccountId
        ? api.translateExternalMessage(message.externalAccountId, message.id, targetLanguage!)
        : api.translateMessage(message.id, targetLanguage!),
    onSuccess: (result) => {
      setTranslatedText(result.translatedText)
      setTranslatedHtml(result.translatedHtml || "")
      setTruncated(result.truncated)
      setShowTranslated(true)
    },
    onError: (error) =>
      toast({
        title: "翻译失败",
        description: errorMessage(error),
      }),
  })

  React.useEffect(() => {
    setTranslatedText("")
    setTranslatedHtml("")
    setShowTranslated(false)
    setTruncated(false)
    resetTranslation()
  }, [language, message.id, resetTranslation])

  return (
    <>
      {(shouldShow || translatedText) && (
        <div className="mb-4 rounded-lg border bg-muted/30 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-muted-foreground">
              {translatedText
                ? uiText("已翻译为 {0}，当前{1}", [
                    uiText(translationTargetLabel(language)),
                    showTranslated ? "显示译文" : "显示原文",
                  ])
                : uiText("检测到邮件可能不是当前语言，可翻译为 {0}", [
                    translationTargetLabel(language),
                  ])}
              {truncated && <span className="ml-1">{uiText("（内容较长，仅翻译前半部分）")}</span>}
            </div>
            <div className="flex items-center gap-2">
              {translatedText && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowTranslated((value) => !value)}
                >
                  {showTranslated ? uiText("显示原文") : uiText("显示译文")}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={translationPending}
                onClick={() => translate()}
              >
                {translationPending
                  ? uiText("翻译中...")
                  : translatedText
                    ? uiText("重新翻译")
                    : uiText("翻译")}
              </Button>
            </div>
          </div>
        </div>
      )}
      <MailHtmlFrame
        blockRemote={blockRemote}
        imageEndpoint={
          message.externalAccountId
            ? `/api/mail/external-accounts/${encodeURIComponent(message.externalAccountId)}/messages/${encodeURIComponent(message.id)}/remote-images`
            : `/api/mail/messages/${encodeURIComponent(message.id)}/remote-images`
        }
        bodyHtml={translatedText && showTranslated ? translatedMessage.bodyHtml : message.bodyHtml}
        bodyText={translatedText && showTranslated ? translatedMessage.bodyText : message.bodyText}
      />
    </>
  )
}

function normalizeTranslationLanguage(language: Language) {
  if (language === "zh-CN") return "zh-CN"
  if (language === "zh-TW") return "zh-TW"
  if (language === "en") return "en"
  return ""
}

function translationTargetLabel(language: Language) {
  if (language === "zh-CN") return "简体中文"
  if (language === "zh-TW") return "繁體中文"
  return "English"
}

function shouldOfferMessageTranslation(text: string, language: Language) {
  if (!text.trim()) return false
  const cjkCount = (text.match(/[\u4e00-\u9fff]/g) || []).length
  const latinCount = (text.match(/[a-zA-Z]/g) || []).length
  if (language === "zh-CN" || language === "zh-TW")
    return latinCount > 80 && latinCount > cjkCount * 3
  if (language === "en") return cjkCount > 20
  return false
}

function CompactMessageRow({
  message,
  active,
  checked,
  scheduled,
  onCheckedChange,
  onClick,
  onContextMenu,
  onStar,
  canOrganize,
}: {
  message: MailMessage
  active: boolean
  checked: boolean
  scheduled?: boolean
  onCheckedChange: (checked: boolean) => void
  onClick: () => void
  onContextMenu: (event: React.MouseEvent) => void
  onStar: () => void
  canOrganize: boolean
}) {
  useUiLanguage()
  const { id: themeId, senderAvatar: SenderAvatar, messageItem: Item } = useFrontTemplate()

  const visibleLabels = (message.labels || []).slice(0, 2)
  const hiddenLabelCount = Math.max((message.labels?.length || 0) - visibleLabels.length, 0)
  const senderName = senderDisplayName(message)
  const row = (
    <div
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={cn(
        "cursor-pointer border-b px-3 py-3 text-sm transition-colors hover:bg-accent/50 sm:grid sm:items-center sm:gap-2 sm:px-4 sm:py-2",
        canOrganize
          ? "sm:grid-cols-[32px_28px_minmax(140px,220px)_minmax(0,1fr)_104px_36px]"
          : "sm:grid-cols-[28px_minmax(140px,220px)_minmax(0,1fr)_104px]",
        active && "bg-accent",
        !message.isRead && "font-semibold"
      )}
    >
      <div className="flex gap-3 sm:contents">
        {canOrganize && (
          <Checkbox
            aria-label={uiText("选择邮件")}
            checked={checked}
            onCheckedChange={(value) => onCheckedChange(value === true)}
            onClick={(event) => event.stopPropagation()}
            className="mt-0.5 shrink-0 sm:mt-0"
          />
        )}
        <MailSenderAvatar
          name={senderName}
          address={message.from}
          brand={message.senderBrand}
          icon={message.senderIcon}
          remote={message.senderIconRemote}
          unread={!message.isRead}
          size="small"
        >
          {SenderAvatar && (
            <LayoutBoundary layoutId={themeId} fallback={<Mail />}>
              <SenderAvatar name={senderName} unread={!message.isRead} />
            </LayoutBoundary>
          )}
        </MailSenderAvatar>
        <div className="min-w-0 flex-1 sm:contents">
          <div className="flex min-w-0 items-center justify-between gap-2 sm:block">
            <div className="min-w-0 truncate" title={senderTitle(message)}>
              {senderName}
            </div>
            <div className="flex shrink-0 items-center gap-1 sm:hidden">
              <span className="text-xs text-muted-foreground">
                {formatDate(message.receivedAt)}
              </span>
              {canOrganize && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={message.isStarred ? uiText("取消星标") : uiText("添加星标")}
                  className="h-7 w-7 text-muted-foreground hover:text-yellow-500"
                  onClick={(event) => {
                    event.stopPropagation()
                    onStar()
                  }}
                >
                  <Star
                    className={cn(
                      "h-4 w-4",
                      message.isStarred && "fill-yellow-400 text-yellow-500"
                    )}
                  />
                </Button>
              )}
            </div>
          </div>
          <div className="mt-1 flex min-w-0 items-center gap-2 sm:mt-0">
            <span className="truncate font-medium">{message.subject}</span>
            {(message.threadCount || 0) > 1 && (
              <Badge
                variant="outline"
                className="h-5 shrink-0 rounded-md px-1.5 text-[11px] font-normal text-muted-foreground"
                title={uiText("会话邮件数")}
              >
                {uiText("会话 {0} 封", [message.threadCount || 0])}
              </Badge>
            )}
            <span className="hidden min-w-0 truncate text-muted-foreground sm:block">
              {message.snippet}
            </span>
            {scheduled && (
              <Badge
                variant="secondary"
                className="h-5 shrink-0 rounded-md px-1.5 text-[11px] font-normal"
              >
                {uiText("已定时")}
              </Badge>
            )}
            {visibleLabels.map((label) => (
              <MailLabelBadge key={label.id} label={label} />
            ))}
            {hiddenLabelCount > 0 && (
              <Badge
                variant="outline"
                className="h-5 shrink-0 rounded-md px-1.5 text-[11px] font-normal text-muted-foreground"
              >
                +{uiText("{0}", [hiddenLabelCount])}
              </Badge>
            )}
            {message.hasAttachments && (
              <Paperclip className="h-3 w-3 shrink-0 text-muted-foreground" />
            )}
          </div>
          <div className="mt-1 line-clamp-2 break-words text-xs text-muted-foreground sm:hidden">
            {message.snippet}
          </div>
        </div>
      </div>
      <div className="hidden shrink-0 text-right text-xs text-muted-foreground sm:block">
        {formatDate(message.receivedAt)}
      </div>
      {canOrganize && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={message.isStarred ? uiText("取消星标") : uiText("添加星标")}
          className="hidden h-7 w-7 text-muted-foreground hover:text-yellow-500 sm:inline-flex"
          onClick={(event) => {
            event.stopPropagation()
            onStar()
          }}
        >
          <Star className={cn("h-4 w-4", message.isStarred && "fill-yellow-400 text-yellow-500")} />
        </Button>
      )}
    </div>
  )
  return (
    <LayoutBoundary layoutId={themeId} fallback={row}>
      <Item compact active={active} unread={!message.isRead}>
        {row}
      </Item>
    </LayoutBoundary>
  )
}

function NewLabelButton({
  collapsed,
  pending,
  onCreate,
  editing,
  onEditingChange,
}: {
  collapsed: boolean
  pending: boolean
  onCreate: (name: string) => void
  editing?: boolean
  onEditingChange?: (v: boolean) => void
}) {
  useUiLanguage()

  const [internalEditing, setInternalEditing] = React.useState(false)
  const isEditing = editing ?? internalEditing
  const setEditingState = onEditingChange ?? setInternalEditing
  const [value, setValue] = React.useState("")
  if (collapsed) {
    return (
      <SidebarMenuButton className="justify-center px-0" onClick={() => setEditingState(true)}>
        <Plus className="h-4 w-4" />
      </SidebarMenuButton>
    )
  }
  if (isEditing) {
    return (
      <form
        className="px-2 py-1"
        onSubmit={(event) => {
          event.preventDefault()
          const name = value.trim()
          if (!name) return
          onCreate(name)
          setValue("")
          setEditingState(false)
        }}
      >
        <Input
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => {
            if (!value.trim()) setEditingState(false)
          }}
          placeholder={uiText("新建标签")}
          disabled={pending}
        />
      </form>
    )
  }
  return (
    <SidebarMenuButton className="text-muted-foreground" onClick={() => setEditingState(true)}>
      <Plus className="h-4 w-4" />
      <span>{uiText("新建标签")}</span>
    </SidebarMenuButton>
  )
}

function AccountHeader({
  collapsed,
  name,
  email,
  darkMode,
  onToggleTheme,
  onSettings,
}: {
  collapsed: boolean
  name: string
  email?: string
  darkMode: boolean
  onToggleTheme: () => void
  onSettings: () => void
}) {
  useUiLanguage()

  const displayName = cleanAccountName(name, email)
  if (collapsed) {
    return (
      <div className="flex justify-center">
        <Avatar className="size-8 rounded-full">
          <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
            {accountInitial(displayName, email)}
          </AvatarFallback>
        </Avatar>
      </div>
    )
  }
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Avatar className="size-8 rounded-full">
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
          aria-label={uiText("个人中心")}
          title={uiText("个人中心")}
          onClick={onSettings}
        >
          <Settings className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}

function MailboxSwitcher({
  collapsed,
  mailboxes,
  selectedMailbox,
  onSelect,
}: {
  collapsed: boolean
  mailboxes: Mailbox[]
  selectedMailbox?: Mailbox
  onSelect: (mailboxId: string) => void
}) {
  useUiLanguage()

  const owned = mailboxes.filter((mailbox) => mailbox.access !== "read")
  const shared = mailboxes.filter((mailbox) => mailbox.access === "read")
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          className={cn(
            "h-9 min-w-0 flex-1 justify-start gap-2 rounded-md bg-background px-2 text-left font-normal",
            collapsed && "w-8 flex-none justify-center px-0"
          )}
        >
          <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {selectedMailbox?.address || uiText("当前邮箱")}
              </span>
              {selectedMailbox?.access === "read" && (
                <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                  {uiText("共享")}
                </Badge>
              )}
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" />
            </>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {mailboxes.length === 0 && (
          <DropdownMenuItem disabled>{uiText("没有可用邮箱")}</DropdownMenuItem>
        )}
        {owned.length > 0 && (
          <DropdownMenuLabel className="text-xs text-muted-foreground">
            {uiText("我的邮箱")}
          </DropdownMenuLabel>
        )}
        {owned.map((mailbox) => (
          <DropdownMenuItem
            key={mailbox.id}
            onSelect={() => onSelect(mailbox.id)}
            className="gap-2"
          >
            <Check
              className={cn(
                "h-4 w-4",
                selectedMailbox?.id === mailbox.id ? "opacity-100" : "opacity-0"
              )}
            />
            <span className="min-w-0 flex-1 truncate font-medium">{mailbox.address}</span>
          </DropdownMenuItem>
        ))}
        {owned.length > 0 && shared.length > 0 && <DropdownMenuSeparator />}
        {shared.length > 0 && (
          <DropdownMenuLabel className="text-xs text-muted-foreground">
            {uiText("共享给我")}
          </DropdownMenuLabel>
        )}
        {shared.map((mailbox) => (
          <DropdownMenuItem
            key={mailbox.id}
            onSelect={() => onSelect(mailbox.id)}
            className="gap-2 py-2"
          >
            <Check
              className={cn(
                "h-4 w-4",
                selectedMailbox?.id === mailbox.id ? "opacity-100" : "opacity-0"
              )}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{mailbox.address}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {uiText("来自 {0}", [mailbox.sharedBy])}
              </span>
            </span>
            <Badge variant="outline" className="shrink-0 text-[10px]">
              {uiText("只读")}
            </Badge>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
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

function senderDisplayName(message: MailMessage) {
  const fromName = decodeMimeHeader(message.fromName?.trim() || "")
  if (fromName) return fromName
  return displayNameFromAddress(message.from)
}

function displayNameFromAddress(value: string) {
  const text = decodeMimeHeader(value.trim())
  const namedAddress = text.match(/^"?([^"<]+?)"?\s*<[^>]+>$/)
  const name = namedAddress?.[1]?.trim()
  if (name) return name
  const address = text.match(/<([^>]+)>/)?.[1]?.trim() || text
  const localPart = address.split("@")[0]?.trim()
  return localPart || text || "未知发件人"
}

function senderTitle(message: MailMessage) {
  const name = decodeMimeHeader(message.fromName?.trim() || "")
  const from = decodeMimeHeader(message.from)
  return name ? `${name} <${from}>` : from
}

function senderAddress(message: MailMessage) {
  return (
    extractAddress(message.from) ||
    decodeMimeHeader(message.fromName?.trim() || "") ||
    "未知发件人地址"
  )
}

function extractAddress(value?: string) {
  const text = decodeMimeHeader((value || "").trim())
  if (!text) return ""
  const bracketAddress = text.match(/<([^>]+)>/)?.[1]?.trim()
  return bracketAddress || text
}

function cleanAddressList(items?: string[]) {
  return (items || []).map((item) => extractAddress(item)).filter(Boolean)
}

function sameMailTime(a?: string, b?: string) {
  if (!a || !b) return false
  const left = new Date(a).getTime()
  const right = new Date(b).getTime()
  return !Number.isNaN(left) && !Number.isNaN(right) && left === right
}

function MessageMetaPanel({
  message,
  availableLabels,
  onAddLabel,
  onRemoveLabel,
  labelPending,
}: {
  message: MailMessage
  availableLabels?: MailLabel[]
  onAddLabel?: (label: MailLabel) => void
  onRemoveLabel?: (labelId: string) => void
  labelPending?: boolean
}) {
  useUiLanguage()

  const fromName = senderDisplayName(message)
  const fromAddress = senderAddress(message)
  const to = cleanAddressList(message.to)
  const cc = cleanAddressList(message.cc)
  const bcc = cleanAddressList(message.bcc)
  const deliveredTo = extractAddress(message.recipientAddress || message.mailboxAddress || "")
  const showSentAt = Boolean(message.sentAt) && !sameMailTime(message.sentAt, message.receivedAt)
  const labels = message.labels || []

  return (
    <div className="space-y-3 rounded-xl border bg-muted/20 p-3 text-sm">
      <div className="flex min-w-0 items-start gap-3">
        <MailSenderAvatar
          name={fromName}
          address={message.from}
          brand={message.senderBrand}
          icon={message.senderIcon}
          remote={message.senderIconRemote}
          size="large"
        />
        <div className="min-w-0 flex-1 space-y-2">
          <MessageMetaRow label={uiText("发件人")}>
            <span className="break-words font-medium text-foreground" title={senderTitle(message)}>
              {fromName}
            </span>
          </MessageMetaRow>
          <MessageMetaRow label={uiText("发件人地址")}>
            <span className="break-all">{fromAddress}</span>
          </MessageMetaRow>
          <MessageMetaRow label={uiText("收件人")}>
            <AddressList values={to} empty={uiText("未填写收件人")} />
          </MessageMetaRow>
          {cc.length > 0 && (
            <MessageMetaRow label={uiText("抄送")}>
              <AddressList values={cc} />
            </MessageMetaRow>
          )}
          {bcc.length > 0 && (
            <MessageMetaRow label={uiText("密送")}>
              <AddressList values={bcc} />
            </MessageMetaRow>
          )}
          {deliveredTo && (
            <MessageMetaRow label={uiText("投递邮箱")}>
              <span className="break-all">{deliveredTo}</span>
            </MessageMetaRow>
          )}
          {showSentAt && (
            <MessageMetaRow label={uiText("发送时间")}>
              <span>{formatDateTime(message.sentAt)}</span>
            </MessageMetaRow>
          )}
          <MessageMetaRow label={uiText("接收时间")}>
            <span>{formatDateTime(message.receivedAt)}</span>
          </MessageMetaRow>
          {availableLabels && onAddLabel && onRemoveLabel && (
            <MessageMetaRow label={uiText("标签")}>
              <div className="flex flex-wrap items-center gap-1.5">
                {labels.map((label) => {
                  const colors = generateLabelColor(label.name)
                  return (
                    <Badge
                      key={label.id}
                      variant="outline"
                      className="label-badge group/badge gap-1.5 rounded-md font-normal"
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: colors.backgroundColor }}
                      />
                      <span>{label.name}</span>
                      <button
                        type="button"
                        className="label-badge-delete -mr-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full opacity-0 transition-opacity hover:bg-muted group-hover/badge:opacity-100"
                        onClick={() => onRemoveLabel(label.id)}
                        disabled={labelPending}
                        aria-label={uiText("移除标签 {0}", [label.name])}
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </Badge>
                  )
                })}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md border text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      aria-label={uiText("添加标签")}
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-48">
                    {availableLabels.length === 0 && (
                      <DropdownMenuItem disabled>{uiText("请先在侧栏新建标签")}</DropdownMenuItem>
                    )}
                    {availableLabels.map((label) => {
                      const active = labels.some((l) => l.id === label.id)
                      const colors = generateLabelColor(label.name)
                      return (
                        <DropdownMenuCheckboxItem
                          key={label.id}
                          checked={active}
                          onSelect={(event) => {
                            event.preventDefault()
                            if (active) onRemoveLabel(label.id)
                            else onAddLabel(label)
                          }}
                        >
                          <span
                            className="mr-2 h-2 w-2 rounded-full"
                            style={{ backgroundColor: colors.backgroundColor }}
                          />
                          <span>{label.name}</span>
                        </DropdownMenuCheckboxItem>
                      )
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </MessageMetaRow>
          )}
        </div>
      </div>
    </div>
  )
}

function MessageMetaRow({ label, children }: { label: string; children: React.ReactNode }) {
  useUiLanguage()

  return (
    <div className="grid gap-1 sm:grid-cols-[5rem_minmax(0,1fr)]">
      <div className="shrink-0 text-xs font-medium text-muted-foreground sm:pt-0.5">
        {uiText(label)}
      </div>
      <div className="min-w-0 text-foreground">{children}</div>
    </div>
  )
}

function AddressList({ values, empty = "无" }: { values: string[]; empty?: string }) {
  useUiLanguage()

  if (values.length === 0) return <span className="text-muted-foreground">{empty}</span>
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5">
      {values.map((value, index) => (
        <span
          key={`${value}-${index}`}
          className="inline-flex max-w-full rounded-md bg-background px-2 py-0.5 text-xs text-foreground ring-1 ring-border"
        >
          <span className="truncate" title={value}>
            {value}
          </span>
        </span>
      ))}
    </div>
  )
}

function MessageRow({
  message,
  active,
  checked,
  scheduled,
  onCheckedChange,
  onClick,
  onContextMenu,
  onStar,
  canOrganize,
}: {
  message: MailMessage
  active: boolean
  checked: boolean
  scheduled?: boolean
  onCheckedChange: (checked: boolean) => void
  onClick: () => void
  onContextMenu: (event: React.MouseEvent) => void
  onStar: () => void
  canOrganize: boolean
}) {
  useUiLanguage()
  const { id: themeId, senderAvatar: SenderAvatar, messageItem: Item } = useFrontTemplate()

  const visibleLabels = (message.labels || []).slice(0, 2)
  const hiddenLabelCount = Math.max((message.labels?.length || 0) - visibleLabels.length, 0)
  const senderName = senderDisplayName(message)
  const row = (
    <div
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={cn(
        "cursor-pointer border-b p-4 transition-colors hover:bg-accent/50",
        active && "bg-accent",
        !message.isRead && "font-semibold"
      )}
    >
      <div className="flex gap-3">
        {canOrganize && (
          <Checkbox
            aria-label={uiText("选择邮件")}
            checked={checked}
            onCheckedChange={(value) => onCheckedChange(value === true)}
            onClick={(event) => event.stopPropagation()}
            className="mt-0.5 shrink-0"
          />
        )}
        <MailSenderAvatar
          name={senderName}
          address={message.from}
          brand={message.senderBrand}
          icon={message.senderIcon}
          remote={message.senderIconRemote}
          unread={!message.isRead}
        >
          {SenderAvatar && (
            <LayoutBoundary layoutId={themeId} fallback={null}>
              <SenderAvatar name={senderName} unread={!message.isRead} />
            </LayoutBoundary>
          )}
        </MailSenderAvatar>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center justify-between gap-2">
            <div className="min-w-0 truncate text-sm" title={senderTitle(message)}>
              {senderName}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {canOrganize && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={message.isStarred ? uiText("取消星标") : uiText("添加星标")}
                  className="h-7 w-7 text-muted-foreground hover:text-yellow-500"
                  onClick={(e) => {
                    e.stopPropagation()
                    onStar()
                  }}
                >
                  <Star
                    className={cn(
                      "h-4 w-4",
                      message.isStarred && "fill-yellow-400 text-yellow-500"
                    )}
                  />
                </Button>
              )}
              <div className="text-xs text-muted-foreground">{formatDate(message.receivedAt)}</div>
            </div>
          </div>
          <div className="mb-1 flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate text-sm">{message.subject}</span>
            {(message.threadCount || 0) > 1 && (
              <Badge
                variant="outline"
                className="h-5 shrink-0 rounded-md px-1.5 text-[11px] font-normal text-muted-foreground"
                title={uiText("会话邮件数")}
              >
                {uiText("会话 {0} 封", [message.threadCount || 0])}
              </Badge>
            )}
            {scheduled && (
              <Badge
                variant="secondary"
                className="h-5 shrink-0 rounded-md px-1.5 text-[11px] font-normal"
              >
                {uiText("已定时")}
              </Badge>
            )}
            {visibleLabels.map((label) => (
              <MailLabelBadge key={label.id} label={label} />
            ))}
            {hiddenLabelCount > 0 && (
              <Badge
                variant="outline"
                className="h-5 shrink-0 rounded-md px-1.5 text-[11px] font-normal text-muted-foreground"
              >
                +{uiText("{0}", [hiddenLabelCount])}
              </Badge>
            )}
            {message.hasAttachments && (
              <Paperclip className="h-3 w-3 shrink-0 text-muted-foreground" />
            )}
          </div>
          <div className="line-clamp-2 break-words text-xs text-muted-foreground">
            {message.snippet}
          </div>
        </div>
      </div>
    </div>
  )
  return (
    <LayoutBoundary layoutId={themeId} fallback={row}>
      <Item compact={false} active={active} unread={!message.isRead}>
        {row}
      </Item>
    </LayoutBoundary>
  )
}

function MailLabelBadge({ label }: { label: MailLabel }) {
  useUiLanguage()

  const colors = generateLabelColor(label.name)
  return (
    <Badge variant="outline" className="min-w-0 gap-1.5 rounded-md font-normal" title={label.name}>
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: colors.backgroundColor }}
      />
      <span className="truncate">{label.name}</span>
    </Badge>
  )
}

function ComposeDialog({
  mailbox,
  open,
  draft,
  limits,
  canSend,
  canManageDrafts,
  canSchedule,
  canManageSignatures,
  onOpenChange,
  onSent,
}: {
  mailbox?: Mailbox
  open: boolean
  draft?: ComposeDraft
  limits?: PermissionLimits
  canSend: boolean
  canManageDrafts: boolean
  canSchedule: boolean
  canManageSignatures: boolean
  onOpenChange: (v: boolean) => void
  onSent: () => void
}) {
  useUiLanguage()

  const { toast } = useToast()
  const qc = useQueryClient()
  const [files, setFiles] = React.useState<File[]>([])
  const [attachmentsTouched, setAttachmentsTouched] = React.useState(false)
  const [attachmentRevision, setAttachmentRevision] = React.useState(0)
  const [draftId, setDraftId] = React.useState(draft?.id || "")
  const [toValue, setToValue] = React.useState(draft?.to || "")
  const [ccValue, setCcValue] = React.useState(draft?.cc || "")
  const [bccValue, setBccValue] = React.useState(draft?.bcc || "")
  const [subjectValue, setSubjectValue] = React.useState(draft?.subject || "")
  const [draftStatus, setDraftStatus] = React.useState<"idle" | "saving" | "saved" | "error">(
    "idle"
  )
  const [lastSavedAt, setLastSavedAt] = React.useState<Date | null>(null)
  const [scheduleDialogOpen, setScheduleDialogOpen] = React.useState(false)
  const [sendIntent, setSendIntent] = React.useState<ComposeSendIntent | null>(null)
  const sendStartedRef = React.useRef(false)
  const sessionRef = React.useRef<ComposeDraftSession | null>(null)
  const sessionSequence = React.useRef(0)
  const [saveRevision, setSaveRevision] = React.useState(0)
  const [preparing, setPreparing] = React.useState(false)
  const [showCc, setShowCc] = React.useState(Boolean(draft?.cc))
  const [showBcc, setShowBcc] = React.useState(Boolean(draft?.bcc))
  const [sendSeparately, setSendSeparately] = React.useState(false)
  const defaultSignature = useQuery({
    queryKey: ["signature", "default", mailbox?.id],
    queryFn: () => api.defaultSignature(mailbox?.id),
    enabled: open && !!mailbox?.id && canManageSignatures,
  })
  const signatureText = defaultSignature.data?.signature?.content || ""
  const composerText =
    draft?.html ||
    (draft?.text !== undefined ? draft.text : signatureText ? `\n\n-- \n${signatureText}` : "")
  const [body, setBody] = React.useState<ComposerValue>(() =>
    draft?.html !== undefined ? htmlComposerValue(draft.html) : plainTextComposerValue(composerText)
  )
  // A late default-signature fetch must not reset a composer that already
  // contains files or recipient/body edits. The editor handles default changes.
  const composerTextRef = React.useRef(composerText)
  React.useLayoutEffect(() => {
    composerTextRef.current = composerText
  }, [composerText])
  const activeMailboxId = draft?.mailboxId || mailbox?.id || ""
  const maxAttachmentBytes = attachmentLimitBytes(limits)
  const maxAttachmentText = maxAttachmentBytes > 0 ? formatBytes(maxAttachmentBytes) : "不限"
  const composePayload = React.useMemo<ComposeFields>(
    () => ({
      mailboxId: activeMailboxId,
      replyToMessageId: draft?.replyToMessageId,
      to: splitEmails(toValue),
      cc: showCc ? splitEmails(ccValue) : [],
      bcc: showBcc ? splitEmails(bccValue) : [],
      subject: subjectValue,
      text: body.text,
      html: body.html || plainTextToHtml(body.text),
    }),
    [
      activeMailboxId,
      draft?.replyToMessageId,
      toValue,
      showCc,
      ccValue,
      showBcc,
      bccValue,
      subjectValue,
      body,
    ]
  )
  // Never compare a JSON string containing complete attachment bodies. File
  // identity tracks the attachment version independently of the small fields.
  const fieldsKey = React.useMemo(() => JSON.stringify(composePayload), [composePayload])
  const snapshot = React.useMemo<ComposeSnapshot>(
    () => ({ fields: composePayload, fieldsKey, files, attachmentsTouched, attachmentRevision }),
    [composePayload, fieldsKey, files, attachmentsTouched, attachmentRevision]
  )
  const snapshotRef = React.useRef(snapshot)
  React.useLayoutEffect(() => {
    snapshotRef.current = snapshot
    sessionRef.current?.attachments.retain(snapshot.files)
  }, [snapshot])
  const hasDraftContent =
    open &&
    !!activeMailboxId &&
    (toValue.trim() ||
      ccValue.trim() ||
      bccValue.trim() ||
      subjectValue.trim() ||
      (signatureText &&
      draft?.html === undefined &&
      draft?.text === undefined &&
      body.text.trim() === composerText.trim()
        ? ""
        : body.text.trim() || body.html.trim()) ||
      files.length > 0 ||
      draftId)
  const send = useMutation({
    gcTime: 0,
    mutationFn: async ({
      payloads,
    }: {
      payloads: SendPayload[]
      draftId: string
      sessionId: number
    }) => {
      const sent: MailMessage[] = []
      for (const payload of payloads) sent.push(await api.send(payload))
      return sent
    },
    onSuccess: async (_, { payloads, draftId: sentDraftId, sessionId }) => {
      if (sentDraftId) {
        try {
          await api.deleteDraft(sentDraftId)
        } catch {
          // The draft may already have been removed by another client.
        }
      }
      toast({
        title:
          payloads.length > 1 ? uiMessage("已分别发送 {0} 封邮件", [payloads.length]) : "发送成功",
      })
      if (sessionRef.current?.id === sessionId) {
        setFiles([])
        setDraftId("")
        onSent()
      } else {
        void qc.invalidateQueries({ queryKey: ["messages"] })
        void qc.invalidateQueries({ queryKey: ["folders"] })
        void qc.invalidateQueries({ queryKey: ["mail-stats"] })
      }
    },
    onError: (e, { sessionId }) => {
      if (sessionRef.current?.id === sessionId) {
        sendStartedRef.current = false
        setSaveRevision((revision) => revision + 1)
      }
      toast({ title: "发送失败", description: errorMessage(e) })
    },
  })
  const scheduleSend = useMutation({
    gcTime: 0,
    mutationFn: ({
      payload,
    }: {
      payload: SendPayload & { draftId?: string; sendAt: string }
      sessionId: number
    }) => api.scheduleSend(payload),
    onSuccess: (scheduled, { sessionId }) => {
      toast({ title: uiMessage("已定时发送 {0}", [{ date: scheduled.sendAt }]) })
      void Promise.all([
        qc.invalidateQueries({ queryKey: ["messages"] }),
        qc.invalidateQueries({ queryKey: ["folders"] }),
        qc.invalidateQueries({ queryKey: ["mail-stats"] }),
        qc.invalidateQueries({ queryKey: ["scheduled-sends"] }),
      ])
      if (sessionRef.current?.id === sessionId) {
        sendStartedRef.current = true
        setScheduleDialogOpen(false)
        setFiles([])
        onSent()
      }
    },
    onError: (e, { sessionId }) => {
      if (sessionRef.current?.id === sessionId) {
        sendStartedRef.current = false
        setSaveRevision((revision) => revision + 1)
      }
      toast({ title: "定时发送失败", description: errorMessage(e) })
    },
  })

  const resetSend = send.reset
  const resetScheduleSend = scheduleSend.reset
  React.useEffect(() => {
    if (!open) {
      setFiles([])
      setSendIntent(null)
      setScheduleDialogOpen(false)
      setPreparing(false)
      resetSend()
      resetScheduleSend()
      return
    }
    sendStartedRef.current = false
    const nextShowCc = Boolean(draft?.cc)
    const nextShowBcc = Boolean(draft?.bcc)
    const nextBody =
      draft?.html !== undefined
        ? htmlComposerValue(draft.html)
        : plainTextComposerValue(composerTextRef.current)
    const initialFiles = draft?.files || []
    const initialKey = JSON.stringify({
      mailboxId: draft?.mailboxId || mailbox?.id || "",
      replyToMessageId: draft?.replyToMessageId,
      to: splitEmails(draft?.to || ""),
      cc: nextShowCc ? splitEmails(draft?.cc || "") : [],
      bcc: nextShowBcc ? splitEmails(draft?.bcc || "") : [],
      subject: draft?.subject || "",
      text: nextBody.text,
      html: nextBody.html || plainTextToHtml(nextBody.text),
    })
    const session = new ComposeDraftSession(
      ++sessionSequence.current,
      draft?.id || "",
      initialKey,
      draft?.id ? 0 : -1
    )
    sessionRef.current = session
    setPreparing(false)
    setSendIntent(null)
    setScheduleDialogOpen(false)
    setDraftId(draft?.id || "")
    setToValue(draft?.to || "")
    setCcValue(draft?.cc || "")
    setBccValue(draft?.bcc || "")
    setSubjectValue(draft?.subject || "")
    setBody(nextBody)
    setDraftStatus("idle")
    setLastSavedAt(null)
    setShowCc(nextShowCc)
    setShowBcc(nextShowBcc)
    setSendSeparately(false)
    setFiles(initialFiles)
    setAttachmentRevision(0)
    setAttachmentsTouched(!draft?.id && initialFiles.length > 0)
    return () => {
      session.attachments.close()
      if (sessionRef.current === session) sessionRef.current = null
    }
  }, [
    open,
    draft?.key,
    draft?.id,
    draft?.mailboxId,
    draft?.replyToMessageId,
    draft?.to,
    draft?.cc,
    draft?.bcc,
    draft?.subject,
    draft?.html,
    draft?.files,
    mailbox?.id,
    resetSend,
    resetScheduleSend,
  ])

  React.useEffect(() => {
    const session = sessionRef.current
    if (
      !session ||
      !open ||
      sendStartedRef.current ||
      !hasDraftContent ||
      !canManageDrafts ||
      session.pending ||
      !session.needsSave(snapshot)
    )
      return
    const current = () => sessionRef.current === session
    const latest = () => current() && snapshotRef.current === snapshot && !sendStartedRef.current
    const timer = window.setTimeout(() => {
      if (!latest() || session.pending) return
      let retry = false
      const save = async () => {
        try {
          setDraftStatus("saving")
          const payload = await session.savePayload(snapshot)
          if (!latest()) {
            if (current()) setDraftStatus("idle")
            return
          }
          const saved = await trackDraftWrite(session.draftId, () => {
            if (!latest()) throw new DOMException("Draft save cancelled", "AbortError")
            return api.saveDraft(payload, session.draftId || undefined)
          })
          session.markSaved(snapshot, saved.id)
          if (current()) {
            setDraftId(saved.id)
            setLastSavedAt(new Date())
            setDraftStatus("saved")
          }
          void Promise.all([
            qc.invalidateQueries({ queryKey: ["messages"] }),
            qc.invalidateQueries({ queryKey: ["folders"] }),
            qc.invalidateQueries({ queryKey: ["mail-stats"] }),
          ])
        } catch {
          if (current()) {
            setDraftStatus("error")
            // Retrying an existing draft is idempotent. Never automatically
            // repeat an ambiguous POST that might already have created a draft.
            const retryKey = snapshot.fieldsKey + ":" + snapshot.attachmentRevision
            if (latest() && session.draftId && session.retryKey !== retryKey) {
              session.retryKey = retryKey
              retry = true
            }
          }
        } finally {
          session.pending = null
          if (current() && (retry || snapshotRef.current !== snapshot)) {
            setSaveRevision((revision) => revision + 1)
          }
        }
      }
      session.pending = save()
    }, 5000)
    return () => window.clearTimeout(timer)
  }, [open, hasDraftContent, snapshot, saveRevision, qc, canManageDrafts])

  // Wait for an in-flight draft write before starting a send, including a
  // first POST whose newly created ID must be used by send/delete/schedule.
  async function beginSend(
    session: ComposeDraftSession,
    prepared: ComposeSnapshot,
    run: (savedDraftId: string) => void
  ) {
    if (
      sessionRef.current !== session ||
      snapshotRef.current !== prepared ||
      sendStartedRef.current
    )
      return
    sendStartedRef.current = true
    setSendIntent(null)
    setPreparing(true)
    await session.pending
    if (sessionRef.current !== session) return
    if (snapshotRef.current !== prepared) {
      sendStartedRef.current = false
      setPreparing(false)
      setSaveRevision((revision) => revision + 1)
      return
    }
    setPreparing(false)
    run(session.draftId)
  }

  function buildSendWarnings(attachmentsCount: number) {
    const warnings: string[] = []
    const normalizedBody = `${body.text}\n${stripHtml(body.html)}`.toLowerCase()
    if (!subjectValue.trim()) warnings.push("这封邮件还没有主题。")
    if (!body.text.trim() && !htmlContainsMeaningfulContent(body.html))
      warnings.push("正文还是空的。")
    if (/(附件|附上|见附件|attached|attachment)/i.test(normalizedBody) && attachmentsCount === 0)
      warnings.push("正文提到了附件，但还没有添加附件。")
    return warnings
  }

  function confirmOrRun(
    intent: Omit<ComposeSendIntent, "description"> & {
      warnings: string[]
      defaultDescription?: UiText
    }
  ) {
    if (intent.warnings.length === 0) {
      intent.onConfirm()
      return
    }
    setSendIntent({
      title: intent.title,
      description: {
        key: "",
        lines: [
          ...(intent.defaultDescription ? [intent.defaultDescription] : []),
          ...intent.warnings,
        ],
      },
      confirmText: intent.confirmText,
      onConfirm: intent.onConfirm,
    })
  }

  function addFiles(nextFiles: File[]) {
    if (nextFiles.length === 0) return
    const allowed =
      maxAttachmentBytes > 0
        ? nextFiles.filter((file) => file.size <= maxAttachmentBytes)
        : nextFiles
    const blockedCount = nextFiles.length - allowed.length
    if (blockedCount > 0) {
      toast({
        title: "附件超过权限组上限",
        description: uiMessage("当前单个附件上限 {0}", [maxAttachmentText]),
      })
    }
    if (allowed.length > 0) {
      setAttachmentsTouched(true)
      setAttachmentRevision((revision) => revision + 1)
      setFiles((current) => [...current, ...allowed])
    }
  }

  function attachmentsWithinLimit() {
    if (maxAttachmentBytes <= 0) return true
    if (files.every((file) => file.size <= maxAttachmentBytes)) return true
    toast({
      title: "附件超过权限组上限",
      description: uiMessage("当前单个附件上限 {0}", [maxAttachmentText]),
    })
    return false
  }

  async function prepareAttachments(
    session: ComposeDraftSession,
    prepared: ComposeSnapshot,
    errorTitle: string
  ) {
    session.preparing = true
    setPreparing(true)
    try {
      const attachments = await session.attachments.get(prepared.files)
      if (sessionRef.current !== session || snapshotRef.current !== prepared) return null
      return attachments
    } catch {
      if (sessionRef.current === session && snapshotRef.current === prepared) {
        toast({ title: errorTitle })
      }
      return null
    } finally {
      session.preparing = false
      if (sessionRef.current === session) setPreparing(false)
    }
  }

  async function prepareSend() {
    if (!canSend) return
    if (!mailbox) return
    if (!attachmentsWithinLimit()) return
    const session = sessionRef.current
    if (!session || session.preparing || sendStartedRef.current) return
    const prepared = snapshot
    const attachments = await prepareAttachments(session, prepared, "发送失败")
    if (!attachments) return
    const to = splitEmails(toValue)
    const cc = showCc ? splitEmails(ccValue) : []
    const bcc = showBcc ? splitEmails(bccValue) : []
    const text = body.text
    const html = body.html || plainTextToHtml(text)
    const payload: SendPayload = {
      mailboxId: mailbox.id,
      replyToMessageId: draft?.replyToMessageId,
      to,
      cc,
      bcc,
      subject: subjectValue,
      text,
      html,
      attachments,
    }
    const separateRecipients = Array.from(new Set([...to, ...cc, ...bcc]))
    const payloads =
      sendSeparately && separateRecipients.length > 0
        ? separateRecipients.map((recipient): SendPayload => ({
            ...payload,
            to: [recipient],
            cc: [],
            bcc: [],
          }))
        : [payload]
    confirmOrRun({
      title: "确认发送这封邮件？",
      confirmText: sendSeparately && payloads.length > 1 ? "继续分别发送" : "继续发送",
      warnings: buildSendWarnings(attachments.length),
      onConfirm: () => {
        void beginSend(session, prepared, (savedDraftId) =>
          send.mutate({ payloads, draftId: savedDraftId, sessionId: session.id })
        )
      },
    })
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!mailbox) {
      toast({ title: "请选择发件邮箱" })
      return
    }
    await prepareSend()
  }
  async function scheduleAt(sendAt: string) {
    if (!canSchedule) return
    if (!mailbox) {
      toast({ title: "请选择发件邮箱" })
      return
    }
    if (!attachmentsWithinLimit()) return
    const session = sessionRef.current
    if (!session || session.preparing || sendStartedRef.current) return
    const prepared = snapshot
    const attachments = await prepareAttachments(session, prepared, "定时发送失败")
    if (!attachments) return
    const payload: SendPayload & { draftId?: string; sendAt: string } = {
      mailboxId: mailbox.id,
      replyToMessageId: draft?.replyToMessageId,
      to: splitEmails(toValue),
      cc: showCc ? splitEmails(ccValue) : [],
      bcc: showBcc ? splitEmails(bccValue) : [],
      subject: subjectValue,
      text: body.text,
      html: body.html || plainTextToHtml(body.text),
      attachments,
      sendAt,
    }
    confirmOrRun({
      title: "确认定时发送？",
      confirmText: "继续定时发送",
      defaultDescription: uiMessage("发送时间：{0}", [{ date: sendAt }]),
      warnings: buildSendWarnings(attachments.length),
      onConfirm: () => {
        void beginSend(session, prepared, (savedDraftId) =>
          scheduleSend.mutate({
            payload: { ...payload, draftId: savedDraftId || undefined },
            sessionId: session.id,
          })
        )
      },
    })
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-dvh w-screen max-w-none overflow-hidden p-0 sm:h-auto sm:max-h-[92dvh] sm:w-[min(96vw,82rem)]"
        aria-describedby={undefined}
        onInteractOutside={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <form
          key={draft?.key || "new"}
          className="flex min-h-0 min-w-0 flex-1 flex-col sm:max-h-[90dvh]"
          onSubmit={submit}
        >
          <DialogHeader className="shrink-0 border-b px-4 py-3 text-left sm:px-6 sm:py-4">
            <DialogTitle className="flex min-w-0 flex-col gap-1 pr-8 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:pr-6">
              <span>{draftId ? uiText("编辑草稿") : uiText("写信")}</span>
              <span
                className={cn(
                  "text-xs font-normal",
                  draftStatus === "error" ? "text-destructive" : "text-muted-foreground"
                )}
              >
                {draftStatus === "saving"
                  ? uiText("正在保存草稿...")
                  : draftStatus === "saved" && lastSavedAt
                    ? uiText("草稿已保存 {0}", [
                        lastSavedAt.toLocaleTimeString(getInitialLanguage(), {
                          hour: "2-digit",
                          minute: "2-digit",
                        }),
                      ])
                    : draftStatus === "error"
                      ? uiText("草稿保存失败")
                      : ""}
              </span>
            </DialogTitle>
          </DialogHeader>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
            <ComposeField label={uiText("发件邮箱")}>
              <Input
                value={mailbox?.address || uiText("未选择")}
                readOnly
                className="h-10 min-w-0 flex-none rounded-none border-0 px-0 shadow-none focus-visible:ring-0 sm:flex-1"
              />
            </ComposeField>
            <ComposeField
              label={uiText("收件人")}
              action={
                <div className="flex shrink-0 flex-wrap items-center justify-start gap-1 text-sm sm:justify-end sm:gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2 font-normal"
                    onClick={() => setShowCc((value) => !value)}
                  >
                    {uiText("抄送")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2 font-normal"
                    onClick={() => setShowBcc((value) => !value)}
                  >
                    {uiText("密送")}
                  </Button>
                  <div className="flex items-center gap-2 rounded-md px-2 py-1">
                    <Checkbox
                      id="compose-send-separately"
                      checked={sendSeparately}
                      onCheckedChange={(value) => setSendSeparately(value === true)}
                    />
                    <Label
                      htmlFor="compose-send-separately"
                      className="cursor-pointer text-sm font-normal"
                    >
                      {uiText("分别发送")}
                    </Label>
                  </div>
                </div>
              }
            >
              <Input
                name="to"
                placeholder={uiText("name@example.com，多个地址用逗号或空格分隔")}
                value={toValue}
                onChange={(event) => setToValue(event.target.value)}
                required
                className="h-10 min-w-0 flex-none rounded-none border-0 px-0 shadow-none focus-visible:ring-0 sm:flex-1"
              />
            </ComposeField>
            {showCc && (
              <ComposeField label={uiText("抄送")}>
                <Input
                  name="cc"
                  placeholder="cc@example.com"
                  value={ccValue}
                  onChange={(event) => setCcValue(event.target.value)}
                  className="h-10 min-w-0 flex-none rounded-none border-0 px-0 shadow-none focus-visible:ring-0 sm:flex-1"
                />
              </ComposeField>
            )}
            {showBcc && (
              <ComposeField label={uiText("密送")}>
                <Input
                  name="bcc"
                  placeholder="bcc@example.com"
                  value={bccValue}
                  onChange={(event) => setBccValue(event.target.value)}
                  className="h-10 min-w-0 flex-none rounded-none border-0 px-0 shadow-none focus-visible:ring-0 sm:flex-1"
                />
              </ComposeField>
            )}
            <ComposeField label={uiText("主　题")}>
              <Input
                name="subject"
                placeholder={uiText("输入主题")}
                value={subjectValue}
                onChange={(event) => setSubjectValue(event.target.value)}
                className="h-10 min-w-0 flex-none rounded-none border-0 px-0 shadow-none focus-visible:ring-0 sm:flex-1"
              />
            </ComposeField>
            <MailBodyComposer
              defaultValue={composerText}
              defaultHtml={draft?.html}
              files={files}
              signatureText={signatureText}
              maxAttachmentText={maxAttachmentText}
              onChange={setBody}
              onPickFiles={addFiles}
              onRemoveFile={(index) => {
                setAttachmentsTouched(true)
                setAttachmentRevision((revision) => revision + 1)
                setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))
              }}
            />
          </div>
          <DialogFooter className="flex shrink-0 flex-row flex-wrap justify-end gap-2 border-t bg-background px-4 py-3 sm:space-x-0 sm:px-6 sm:py-4">
            <Button
              type="button"
              variant="outline"
              className="min-h-10 px-3"
              onClick={() => onOpenChange(false)}
            >
              {uiText("取消")}
            </Button>
            {canSchedule && (
              <Button
                type="button"
                variant="outline"
                className="min-h-10 px-3"
                disabled={preparing || send.isPending || scheduleSend.isPending || !mailbox}
                onClick={() => setScheduleDialogOpen(true)}
              >
                <Calendar className="h-4 w-4" />
                {uiText("定时")}
              </Button>
            )}
            {canSend && (
              <Button className="min-h-10 px-4" disabled={preparing || send.isPending || !mailbox}>
                <Send className="h-4 w-4" />
                {send.isPending ? uiText("发送中...") : uiText("发送")}
              </Button>
            )}
          </DialogFooter>
        </form>
        <ScheduleSendDialog
          open={scheduleDialogOpen}
          pending={preparing || scheduleSend.isPending}
          onOpenChange={setScheduleDialogOpen}
          onConfirm={scheduleAt}
        />
        <ConfirmDialog
          open={!!sendIntent}
          title={sendIntent?.title || ""}
          description={sendIntent?.description}
          confirmText={sendIntent?.confirmText || uiText("继续")}
          pending={preparing || send.isPending || scheduleSend.isPending}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setSendIntent(null)
          }}
          onConfirm={() => sendIntent?.onConfirm()}
        />
      </DialogContent>
    </Dialog>
  )
}

function ComposeField({
  label,
  children,
  action,
}: {
  label: string
  children: React.ReactNode
  action?: React.ReactNode
}) {
  useUiLanguage()

  return (
    <div className="flex min-h-14 min-w-0 shrink-0 flex-col gap-2 border-b px-4 py-2 sm:flex-row sm:items-center sm:px-6">
      <Label className="shrink-0 text-base font-normal text-foreground sm:w-20">
        {uiText(label)}
      </Label>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-1 sm:flex-row sm:items-center">
        {children}
        {action}
      </div>
    </div>
  )
}

function ScheduleSendDialog({
  open,
  pending,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  pending: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (sendAt: string) => void
}) {
  useUiLanguage()

  const [value, setValue] = React.useState("")
  const { toast } = useToast()
  const presets = React.useMemo(() => (open ? scheduledSendPresets() : []), [open])

  React.useEffect(() => {
    if (open) setValue(defaultScheduledSendValue())
  }, [open])

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const date = new Date(value)
    if (!value || Number.isNaN(date.getTime()) || !date.getTime()) {
      toast({ title: "请选择发送时间" })
      return
    }
    if (date.getTime() <= Date.now() + 30_000) {
      toast({ title: "发送时间需要晚于当前时间" })
      return
    }
    onConfirm(date.toISOString())
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form className="grid gap-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{uiText("定时发送")}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            {presets.map((preset) => (
              <Button
                type="button"
                key={preset.label}
                variant={value === preset.value ? "secondary" : "outline"}
                className="justify-start font-normal"
                onClick={() => setValue(preset.value)}
              >
                <Clock3 className="h-4 w-4" />
                {uiText(preset.label)}
              </Button>
            ))}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="schedule-send-at">{uiText("发送时间")}</Label>
            <Input
              id="schedule-send-at"
              type="datetime-local"
              value={value}
              min={toDateTimeLocalValue(new Date(Date.now() + 60_000))}
              onChange={(event) => setValue(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
              {uiText("取消")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? uiText("正在设置...") : uiText("确认定时")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type InsertDialogState = {
  kind: "link" | "image"
  selectedText: string
  url?: string
  alt?: string
  editing?: boolean
}
type InsertDialogValue = { url: string; text: string; alt: string }
const composerFontOptions = [
  "Arial",
  "Georgia",
  "Times New Roman",
  "Courier New",
  "Microsoft YaHei",
]
const composerFontSizeOptions = [
  ["2", "小号"],
  ["3", "正文"],
  ["4", "中号"],
  ["5", "大号"],
] as const
const composerFontSizeValueByKey: Record<string, string> = {
  "2": "13px",
  "3": "16px",
  "4": "20px",
  "5": "24px",
}
const composerTextColors = [
  ["#111827", "默认"],
  ["#dc2626", "红色"],
  ["#2563eb", "蓝色"],
  ["#16a34a", "绿色"],
  ["#9333ea", "紫色"],
] as const
const composerHighlightColors = [
  ["transparent", "无高亮"],
  ["#fef3c7", "黄色"],
  ["#dcfce7", "绿色"],
  ["#dbeafe", "蓝色"],
  ["#fce7f3", "粉色"],
] as const
const composerEmojiOptions = [
  "😀",
  "😄",
  "😊",
  "🙂",
  "😉",
  "😍",
  "😘",
  "😎",
  "🤔",
  "👍",
  "👏",
  "🙏",
  "💪",
  "🎉",
  "🔥",
  "✨",
  "❤️",
  "✅",
  "📌",
  "📅",
  "☕",
  "💡",
  "🚀",
  "⭐",
]
const composerMenuItemClass =
  "min-h-9 rounded-md px-3 text-sm transition-colors data-[highlighted]:bg-primary/10 data-[highlighted]:font-semibold data-[highlighted]:text-foreground hover:bg-primary/10 hover:font-semibold hover:text-foreground"

function normalizeFontName(value: string) {
  const cleaned = value.replace(/["']/g, "").split(",")[0]?.trim() || ""
  if (!cleaned || cleaned === "默认字体") return ""
  if (/microsoft yahei/i.test(cleaned) || cleaned.includes("微软雅黑")) return "Microsoft YaHei"
  const lower = cleaned.toLowerCase()
  return (
    composerFontOptions.find((font) => {
      const option = font.toLowerCase()
      return lower === option || lower.includes(option) || option.includes(lower)
    }) || ""
  )
}

function normalizeFontSize(value: string) {
  const cleaned = value.trim().toLowerCase()
  if (!cleaned) return ""
  if (composerFontSizeOptions.some(([size]) => size === cleaned)) return cleaned
  const px = Number(cleaned.replace("px", ""))
  if (Number.isFinite(px)) {
    if (px <= 13) return "2"
    if (px <= 17) return "3"
    if (px <= 22) return "4"
    return "5"
  }
  if (cleaned.includes("small")) return "2"
  if (cleaned.includes("large") || cleaned.includes("x-large")) return "5"
  if (cleaned.includes("medium") || cleaned.includes("normal")) return "3"
  return ""
}

function fontLabel(value: string) {
  const normalized = normalizeFontName(value)
  if (!normalized) return "默认字体"
  return normalized === "Microsoft YaHei" ? "微软雅黑" : normalized
}

function fontSizeLabel(value: string) {
  const normalized = normalizeFontSize(value) || "3"
  return composerFontSizeOptions.find(([size]) => size === normalized)?.[1] || "正文"
}

function normalizeInsertUrl(value: string, kind: InsertDialogState["kind"]) {
  const trimmed = value.trim()
  if (!trimmed) return ""
  const allowed =
    kind === "image" ? /^(https?:|cid:|data:image\/|\/)/i : /^(https?:|mailto:|tel:|#|\/)/i
  return allowed.test(trimmed) ? trimmed : `https://${trimmed}`
}

const ScheduleCardNode = Node.create({
  name: "scheduleCard",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes() {
    return {
      title: { default: "" },
      time: { default: "" },
      duration: { default: "" },
      reminder: { default: "" },
      repeat: { default: "" },
      location: { default: "" },
      description: { default: "" },
    }
  },
  parseHTML() {
    return [{ tag: "div[data-schedule-card]" }]
  },
  renderHTML({ HTMLAttributes }) {
    const { title, time, duration, reminder, repeat, location, description } = HTMLAttributes
    const rows = [
      ["时间", time],
      ["持续", duration],
      ["提醒", reminder],
      ["重复", repeat],
      location ? ["位置", location] : undefined,
      description ? ["描述", description] : undefined,
    ].filter(Boolean) as string[][]
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-schedule-card": "true",
        style:
          "border:1px solid #d4d4d8;border-radius:8px;padding:14px 16px;margin:16px 0;background:#fafafa;",
      }),
      ["div", { style: "font-weight:600;font-size:16px;margin-bottom:10px;" }, title || "日程"],
      ...rows.map(([label, value]) => [
        "div",
        { style: "margin:6px 0;" },
        ["span", { style: "color:#71717a;" }, `${label}：`],
        value,
      ]),
    ]
  },
})

function composerInitialHtml(defaultValue: string, defaultHtml?: string) {
  return (
    sanitizeComposerHtml(defaultHtml !== undefined ? defaultHtml : plainTextToHtml(defaultValue)) ||
    "<p></p>"
  )
}

function composerValueFromEditor(editor: Editor): ComposerValue {
  const text = editor
    .getText({ blockSeparator: "\n" })
    .replace(/\u00a0/g, " ")
    .trimEnd()
  const html = sanitizeComposerHtml(editor.getHTML())
  if (!text.trim() && !htmlContainsMeaningfulContent(html)) return { text: "", html: "" }
  return { text, html: html || plainTextToHtml(text) }
}

function editorTextSelection(editor: Editor) {
  const { from, to, empty } = editor.state.selection
  if (empty) return ""
  return editor.state.doc.textBetween(from, to, " ").trim()
}

function selectedImageAttributes(editor: Editor) {
  const attrs = editor.getAttributes("image") as { src?: string; alt?: string }
  return attrs.src ? attrs : null
}

function scheduleToNodeAttributes(schedule: ScheduleDraft) {
  const start = parseScheduleStart(schedule)
  const end = schedule.allDay
    ? new Date(start.getTime() + 24 * 60 * 60 * 1000)
    : new Date(start.getTime() + schedule.durationMinutes * 60 * 1000)
  return {
    title: schedule.title,
    time: schedule.allDay
      ? formatDate(start.toISOString(), "zh-CN")
      : `${formatDateTime(start.toISOString(), "zh-CN")} - ${formatTimeOnly(end)}`,
    duration: schedule.allDay ? "全天" : durationLabel(schedule.durationMinutes),
    reminder: reminderLabel(schedule.reminderMinutes),
    repeat: repeatLabel(schedule.repeat),
    location: schedule.location,
    description: schedule.description,
  }
}

function MailBodyComposer({
  defaultValue,
  defaultHtml,
  files,
  signatureText,
  maxAttachmentText,
  onChange,
  onPickFiles,
  onRemoveFile,
}: {
  defaultValue: string
  defaultHtml?: string
  files: File[]
  signatureText: string
  maxAttachmentText: string
  onChange: (value: ComposerValue) => void
  onPickFiles: (files: File[]) => void
  onRemoveFile: (index: number) => void
}) {
  const [composerLanguage] = useUiLanguage()

  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const dirtyRef = React.useRef(false)
  const lastDefaultRef = React.useRef(`${defaultValue}\n${defaultHtml || ""}`)
  const isMobile = useIsMobile()
  const [formatOpen, setFormatOpen] = React.useState(() =>
    typeof window === "undefined" ? true : window.innerWidth >= 768
  )
  const [scheduleOpen, setScheduleOpen] = React.useState(false)
  const [emojiOpen, setEmojiOpen] = React.useState(false)
  const [insertDialog, setInsertDialog] = React.useState<InsertDialogState | null>(null)
  const [previewOpen, setPreviewOpen] = React.useState(false)
  const [empty, setEmpty] = React.useState(!defaultValue.trim())
  const [selectionVersion, setSelectionVersion] = React.useState(0)

  React.useEffect(() => {
    setFormatOpen(!isMobile)
  }, [isMobile])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      TextStyle,
      Color,
      BackgroundColor,
      FontFamily,
      FontSize,
      LinkExtension.configure({
        openOnClick: false,
        enableClickSelection: true,
        HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" },
      }),
      ImageExtension.configure({
        allowBase64: true,
        HTMLAttributes: { style: "max-width:100%;height:auto;border-radius:8px;margin:12px 0;" },
      }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Placeholder.configure({ placeholder: () => uiText("输入正文") }),
      ScheduleCardNode,
    ],
    content: composerInitialHtml(defaultValue, defaultHtml),
    editorProps: {
      attributes: {
        class:
          "mail-html min-h-[240px] min-w-0 flex-1 overflow-y-auto px-4 py-4 text-base leading-7 outline-none sm:min-h-[280px] sm:px-6 sm:py-5",
        "aria-label": uiText("正文"),
      },
      handlePaste(view, event) {
        const clipboard = event.clipboardData
        if (!clipboard) return false
        const html = clipboard.getData("text/html")
        const text = clipboard.getData("text/plain")
        if (!html && !text) return false
        event.preventDefault()
        const content = html ? sanitizeComposerHtml(html) : plainTextToHtml(text)
        const container = document.createElement("div")
        container.innerHTML = content || plainTextToHtml(text)
        const slice = ProseMirrorDOMParser.fromSchema(view.state.schema).parseSlice(container)
        view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView())
        return true
      },
    },
    onCreate({ editor }) {
      const next = composerValueFromEditor(editor)
      onChange(next)
      setEmpty(!next.text.trim() && !htmlContainsMeaningfulContent(next.html))
    },
    onUpdate({ editor }) {
      dirtyRef.current = true
      const next = composerValueFromEditor(editor)
      onChange(next)
      setEmpty(!next.text.trim() && !htmlContainsMeaningfulContent(next.html))
    },
    onSelectionUpdate() {
      setSelectionVersion((value) => value + 1)
    },
    onTransaction() {
      setSelectionVersion((value) => value + 1)
    },
  })

  React.useEffect(() => {
    if (!editor || editor.isDestroyed) return
    editor.setOptions({
      editorProps: {
        ...editor.options.editorProps,
        attributes: {
          ...(editor.options.editorProps.attributes as Record<string, string>),
          "aria-label": uiText("正文"),
        },
      },
    })
    editor.view.dispatch(editor.state.tr.setMeta("language", composerLanguage))
  }, [editor, composerLanguage])

  React.useEffect(() => {
    if (!editor) return
    const defaultKey = `${defaultValue}\n${defaultHtml || ""}`
    if (defaultKey === lastDefaultRef.current) return
    lastDefaultRef.current = defaultKey
    if (!dirtyRef.current || editor.isEmpty) {
      const next =
        defaultHtml !== undefined
          ? htmlComposerValue(defaultHtml)
          : plainTextComposerValue(defaultValue)
      editor.commands.setContent(next.html || "<p></p>", { emitUpdate: false })
      onChange(next)
      setEmpty(!next.text.trim() && !htmlContainsMeaningfulContent(next.html))
    }
  }, [editor, defaultValue, defaultHtml, onChange])

  const textStyleAttributes = editor?.getAttributes("textStyle") as
    { fontFamily?: string; fontSize?: string; color?: string; backgroundColor?: string } | undefined
  const activeFont = normalizeFontName(textStyleAttributes?.fontFamily || "")
  const activeFontSize = normalizeFontSize(textStyleAttributes?.fontSize || "") || "3"
  const activeColor = textStyleAttributes?.color || ""
  const activeHighlight = textStyleAttributes?.backgroundColor || ""
  void selectionVersion

  function applyFont(font: string) {
    editor?.chain().focus().setFontFamily(font).run()
  }

  function applyFontSize(size: string) {
    const value = composerFontSizeValueByKey[size]
    if (value) editor?.chain().focus().setFontSize(value).run()
  }

  function openInsertDialog(kind: InsertDialogState["kind"]) {
    if (!editor) return
    if (kind === "link") {
      const attrs = editor.getAttributes("link") as { href?: string }
      setInsertDialog({
        kind,
        selectedText: editorTextSelection(editor),
        url: attrs.href || "",
        editing: Boolean(attrs.href),
      })
      return
    }
    const imageAttrs = selectedImageAttributes(editor)
    setInsertDialog({
      kind,
      selectedText: "",
      url: imageAttrs?.src || "",
      alt: imageAttrs?.alt || "",
      editing: Boolean(imageAttrs?.src),
    })
  }

  function confirmInsert(value: InsertDialogValue) {
    if (!editor || !insertDialog) return
    const url = normalizeInsertUrl(value.url, insertDialog.kind)
    if (!url) return
    if (insertDialog.kind === "link") {
      const text = value.text.trim() || insertDialog.selectedText || value.url.trim()
      if (editor.state.selection.empty && !insertDialog.editing) {
        editor
          .chain()
          .focus()
          .insertContent(
            `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a>`
          )
          .run()
      } else {
        if (value.text.trim() && value.text.trim() !== insertDialog.selectedText)
          editor.chain().focus().insertContent(escapeHtml(text)).run()
        editor
          .chain()
          .focus()
          .extendMarkRange("link")
          .setLink({ href: url, target: "_blank", rel: "noopener noreferrer" })
          .run()
      }
      return
    }
    if (insertDialog.editing) {
      editor.chain().focus().updateAttributes("image", { src: url, alt: value.alt.trim() }).run()
      return
    }
    editor.chain().focus().setImage({ src: url, alt: value.alt.trim() }).run()
  }

  function insertSignature() {
    if (!editor || !signatureText.trim()) return
    editor
      .chain()
      .focus()
      .insertContent(`<p><br></p><p>-- <br>${plainTextToHtmlFragment(signatureText)}</p>`)
      .run()
  }

  function insertSchedule(schedule: ScheduleDraft) {
    if (!editor) return
    const normalized = normalizeSchedule(schedule)
    editor
      .chain()
      .focus()
      .insertContent({ type: "scheduleCard", attrs: scheduleToNodeAttributes(normalized) })
      .run()
    onPickFiles([scheduleToFile(normalized)])
  }

  function insertEmoji(emoji: string) {
    editor?.chain().focus().insertContent(emoji).run()
    setEmojiOpen(false)
  }

  function handlePickedFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const nextFiles = Array.from(event.currentTarget.files || [])
    if (nextFiles.length > 0) onPickFiles(nextFiles)
    event.currentTarget.value = ""
  }

  return (
    <div className="flex min-h-[330px] min-w-0 flex-auto shrink-0 flex-col bg-background sm:min-h-[420px]">
      <Input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handlePickedFiles}
      />
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-1 overflow-visible border-b px-3 py-2 sm:px-6">
        <ToolbarButton
          label={uiText("撤销")}
          disabled={!editor?.can().undo()}
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label={uiText("重做")}
          disabled={!editor?.can().redo()}
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo2 className="h-4 w-4" />
        </ToolbarButton>
        <Separator orientation="vertical" className="mx-2 h-6" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1 rounded-md px-2 font-normal hover:bg-accent hover:shadow-sm"
              onMouseDown={(event) => event.preventDefault()}
            >
              <Plus className="h-4 w-4" />
              {uiText("插入")}
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem
              className={composerMenuItemClass}
              onSelect={() => fileInputRef.current?.click()}
            >
              <Paperclip className="h-4 w-4" />
              {uiText("附件")}
            </DropdownMenuItem>
            <DropdownMenuItem
              className={composerMenuItemClass}
              onSelect={() => openInsertDialog("link")}
            >
              <Link className="h-4 w-4" />
              {uiText("链接")}
            </DropdownMenuItem>
            <DropdownMenuItem
              className={composerMenuItemClass}
              onSelect={() => openInsertDialog("image")}
            >
              <Image className="h-4 w-4" />
              {uiText("图片链接")}
            </DropdownMenuItem>
            <DropdownMenuItem
              className={composerMenuItemClass}
              onSelect={() => editor?.chain().focus().setHorizontalRule().run()}
            >
              <span className="h-4 w-4 border-t border-current" aria-hidden />
              {uiText("分隔线")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="rounded-md border px-2 py-1 text-xs text-muted-foreground">
          {uiText("附件 {0}", [maxAttachmentText])}
        </span>
        <ToolbarTextButton
          label={uiText("日程")}
          icon={<Calendar className="h-4 w-4" />}
          onClick={() => setScheduleOpen(true)}
        />
        <DropdownMenu open={emojiOpen} onOpenChange={setEmojiOpen}>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant={emojiOpen ? "secondary" : "ghost"}
              size="sm"
              className={cn(
                "h-8 gap-1.5 rounded-md px-2 font-normal hover:bg-accent hover:shadow-sm",
                emojiOpen && "border border-primary/30 bg-primary/10 text-primary"
              )}
              onMouseDown={(event) => event.preventDefault()}
            >
              <Smile className="h-4 w-4" />
              {uiText("表情")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64 p-2">
            <div className="grid grid-cols-8 gap-1">
              {composerEmojiOptions.map((emoji) => (
                <Button
                  key={emoji}
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-md text-lg"
                  onClick={() => insertEmoji(emoji)}
                >
                  {emoji}
                </Button>
              ))}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
        <ToolbarTextButton
          label={uiText("格式")}
          icon={<Type className="h-4 w-4" />}
          active={formatOpen}
          onClick={() => setFormatOpen((value) => !value)}
        />
        <div className="flex items-center gap-1">
          <ToolbarTextButton
            label={uiText("预览")}
            icon={<Eye className="h-4 w-4" />}
            active={previewOpen}
            onClick={() => setPreviewOpen(true)}
          />
          <ToolbarTextButton
            label={uiText("签名")}
            icon={<Signature className="h-4 w-4" />}
            onClick={insertSignature}
            disabled={!signatureText.trim()}
          />
        </div>
      </div>
      {formatOpen && (
        <div className="flex min-h-14 shrink-0 flex-wrap items-center gap-1 overflow-visible border-b bg-muted/40 px-3 py-2 sm:px-6">
          <ToolbarButton
            label={uiText("清除格式")}
            disabled={!editor}
            onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}
          >
            <Eraser className="h-4 w-4" />
          </ToolbarButton>
          <Separator orientation="vertical" className="mx-2 h-6" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn(
                  "h-8 min-w-[112px] justify-between rounded-md border border-transparent px-2 font-normal hover:border-border hover:bg-accent hover:shadow-sm",
                  activeFont && "border-primary/35 bg-primary/10 text-primary shadow-sm"
                )}
                onMouseDown={(event) => event.preventDefault()}
                disabled={!editor}
              >
                <span className="truncate">{uiText(fontLabel(activeFont))}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {composerFontOptions.map((font) => (
                <DropdownMenuItem
                  key={font}
                  className={composerMenuItemClass}
                  onSelect={() => applyFont(font)}
                >
                  <Check
                    className={cn("h-4 w-4", activeFont === font ? "opacity-100" : "opacity-0")}
                  />
                  <span style={{ fontFamily: font }}>{font}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn(
                  "h-8 min-w-[84px] justify-between rounded-md border border-transparent px-2 font-normal hover:border-border hover:bg-accent hover:shadow-sm",
                  activeFontSize !== "3" && "border-primary/35 bg-primary/10 text-primary shadow-sm"
                )}
                onMouseDown={(event) => event.preventDefault()}
                disabled={!editor}
              >
                {uiText(fontSizeLabel(activeFontSize))}
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {composerFontSizeOptions.map(([size, label]) => (
                <DropdownMenuItem
                  key={size}
                  className={composerMenuItemClass}
                  onSelect={() => applyFontSize(size)}
                >
                  <Check
                    className={cn("h-4 w-4", activeFontSize === size ? "opacity-100" : "opacity-0")}
                  />
                  {uiText(label)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Separator orientation="vertical" className="mx-2 h-6" />
          <ToolbarButton
            label={uiText("加粗")}
            active={editor?.isActive("bold")}
            disabled={!editor}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <Bold className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label={uiText("斜体")}
            active={editor?.isActive("italic")}
            disabled={!editor}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <Italic className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label={uiText("下划线")}
            active={editor?.isActive("underline")}
            disabled={!editor}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
          >
            <Underline className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label={uiText("删除线")}
            active={editor?.isActive("strike")}
            disabled={!editor}
            onClick={() => editor?.chain().focus().toggleStrike().run()}
          >
            <Strikethrough className="h-4 w-4" />
          </ToolbarButton>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn(
                  "h-8 w-8 rounded-md border border-transparent text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground hover:shadow-sm",
                  activeColor && "border-primary/35 bg-primary/10 text-primary shadow-sm"
                )}
                title={uiText("文字颜色")}
                aria-label={uiText("文字颜色")}
                onMouseDown={(event) => event.preventDefault()}
                disabled={!editor}
              >
                <Type className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-36">
              {composerTextColors.map(([color, label]) => (
                <DropdownMenuItem
                  key={color}
                  className={composerMenuItemClass}
                  onSelect={() =>
                    color === "#111827"
                      ? editor?.chain().focus().unsetColor().run()
                      : editor?.chain().focus().setColor(color).run()
                  }
                >
                  <Check
                    className={cn(
                      "h-4 w-4",
                      activeColor === color || (!activeColor && color === "#111827")
                        ? "opacity-100"
                        : "opacity-0"
                    )}
                  />
                  <span
                    className="h-3 w-3 rounded-full border"
                    style={{ backgroundColor: color }}
                  />
                  {uiText(label)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn(
                  "h-8 w-8 rounded-md border border-transparent text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground hover:shadow-sm",
                  activeHighlight && "border-primary/35 bg-primary/10 text-primary shadow-sm"
                )}
                title={uiText("高亮")}
                aria-label={uiText("高亮")}
                onMouseDown={(event) => event.preventDefault()}
                disabled={!editor}
              >
                <Highlighter className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {composerHighlightColors.map(([color, label]) => (
                <DropdownMenuItem
                  key={color}
                  className={composerMenuItemClass}
                  onSelect={() =>
                    color === "transparent"
                      ? editor?.chain().focus().unsetBackgroundColor().run()
                      : editor?.chain().focus().setBackgroundColor(color).run()
                  }
                >
                  <Check
                    className={cn(
                      "h-4 w-4",
                      activeHighlight === color || (!activeHighlight && color === "transparent")
                        ? "opacity-100"
                        : "opacity-0"
                    )}
                  />
                  <span className="h-3 w-3 rounded-sm border" style={{ backgroundColor: color }} />
                  {uiText(label)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Separator orientation="vertical" className="mx-2 h-6" />
          <ToolbarButton
            label={uiText("无序列表")}
            active={editor?.isActive("bulletList")}
            disabled={!editor}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            <List className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label={uiText("有序列表")}
            active={editor?.isActive("orderedList")}
            disabled={!editor}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label={uiText("减少缩进")}
            disabled={!editor?.can().liftListItem("listItem")}
            onClick={() => editor?.chain().focus().liftListItem("listItem").run()}
          >
            <IndentDecrease className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label={uiText("增加缩进")}
            disabled={!editor?.can().sinkListItem("listItem")}
            onClick={() => editor?.chain().focus().sinkListItem("listItem").run()}
          >
            <IndentIncrease className="h-4 w-4" />
          </ToolbarButton>
          <Separator orientation="vertical" className="mx-2 h-6" />
          <ToolbarButton
            label={uiText("左对齐")}
            active={editor?.isActive({ textAlign: "left" })}
            disabled={!editor}
            onClick={() => editor?.chain().focus().setTextAlign("left").run()}
          >
            <AlignLeft className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label={uiText("居中")}
            active={editor?.isActive({ textAlign: "center" })}
            disabled={!editor}
            onClick={() => editor?.chain().focus().setTextAlign("center").run()}
          >
            <AlignCenter className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label={uiText("右对齐")}
            active={editor?.isActive({ textAlign: "right" })}
            disabled={!editor}
            onClick={() => editor?.chain().focus().setTextAlign("right").run()}
          >
            <AlignRight className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label={uiText("引用")}
            active={editor?.isActive("blockquote")}
            disabled={!editor}
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
          >
            <Quote className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label={uiText("代码块")}
            active={editor?.isActive("codeBlock")}
            disabled={!editor}
            onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
          >
            <Code2 className="h-4 w-4" />
          </ToolbarButton>
        </div>
      )}
      <div
        className={cn(
          "composer-editor relative flex min-h-[240px] min-w-0 flex-1 border-b focus-within:bg-card/40 sm:min-h-[280px]",
          "[&_.ProseMirror]:min-h-[240px] [&_.ProseMirror]:w-full [&_.ProseMirror]:flex-1 [&_.ProseMirror]:overflow-y-auto [&_.ProseMirror]:px-4 [&_.ProseMirror]:py-4 [&_.ProseMirror]:text-base [&_.ProseMirror]:leading-7 [&_.ProseMirror]:outline-none sm:[&_.ProseMirror]:min-h-[280px] sm:[&_.ProseMirror]:px-6 sm:[&_.ProseMirror]:py-5",
          "[&_.ProseMirror_p.is-editor-empty:first-child::before]:pointer-events-none [&_.ProseMirror_p.is-editor-empty:first-child::before]:float-left [&_.ProseMirror_p.is-editor-empty:first-child::before]:h-0 [&_.ProseMirror_p.is-editor-empty:first-child::before]:text-muted-foreground [&_.ProseMirror_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
          "[&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ul]:pl-6 [&_.ProseMirror_ol]:pl-6 [&_.ProseMirror_blockquote]:border-l-4 [&_.ProseMirror_blockquote]:border-border [&_.ProseMirror_blockquote]:pl-4 [&_.ProseMirror_blockquote]:text-muted-foreground [&_.ProseMirror_pre]:rounded-md [&_.ProseMirror_pre]:bg-muted [&_.ProseMirror_pre]:p-3",
          empty && "bg-background"
        )}
      >
        <EditorContent editor={editor} className="flex min-h-0 min-w-0 flex-1" />
      </div>
      {files.length > 0 && (
        <div className="border-t px-4 py-3 sm:px-6">
          <div className="flex flex-wrap gap-2">
            {files.map((file, index) => (
              <Badge
                key={`${file.name}-${file.size}-${index}`}
                variant="outline"
                className="h-8 gap-2 rounded-md px-2 font-normal"
              >
                <Paperclip className="h-3.5 w-3.5" />
                <span className="max-w-48 truncate">{file.name}</span>
                <span className="text-muted-foreground">{formatBytes(file.size)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5 rounded-md"
                  onClick={() => onRemoveFile(index)}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </Badge>
            ))}
          </div>
        </div>
      )}
      <InsertContentDialog
        state={insertDialog}
        onOpenChange={(open) => {
          if (!open) setInsertDialog(null)
        }}
        onConfirm={confirmInsert}
      />
      <ScheduleDialog
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        onConfirm={(schedule) => {
          insertSchedule(schedule)
          setScheduleOpen(false)
        }}
      />
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="w-[min(92vw,44rem)] max-w-none">
          <DialogHeader>
            <DialogTitle>{uiText("邮件预览")}</DialogTitle>
          </DialogHeader>
          <div
            className="mail-html max-h-[60vh] overflow-y-auto rounded-md border bg-background p-5 text-sm leading-7"
            dangerouslySetInnerHTML={{
              __html: sanitizeComposerHtml(editor?.getHTML() || "") || "<p></p>",
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ToolbarTextButton({
  label,
  icon,
  active,
  disabled,
  onClick,
}: {
  label: string
  icon: React.ReactNode
  active?: boolean
  disabled?: boolean
  onClick?: () => void
}) {
  useUiLanguage()

  return (
    <Button
      type="button"
      variant={active ? "secondary" : "ghost"}
      size="sm"
      className={cn(
        "h-8 gap-1.5 rounded-md px-2 font-normal transition-all hover:bg-accent hover:text-foreground hover:shadow-sm",
        active && "border border-primary/30 bg-primary/10 text-primary shadow-sm"
      )}
      title={uiText(label)}
      aria-label={uiText(label)}
      aria-pressed={active || undefined}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      disabled={disabled}
    >
      {icon}
      {uiText(label)}
    </Button>
  )
}

function InsertContentDialog({
  state,
  onOpenChange,
  onConfirm,
}: {
  state: InsertDialogState | null
  onOpenChange: (open: boolean) => void
  onConfirm: (value: InsertDialogValue) => void
}) {
  useUiLanguage()

  const kind = state?.kind || "link"
  const [url, setUrl] = React.useState("")
  const [text, setText] = React.useState("")
  const [alt, setAlt] = React.useState("")

  React.useEffect(() => {
    if (!state) return
    setUrl(state.url || "")
    setText(state.kind === "link" ? state.selectedText : "")
    setAlt(state.alt || "")
  }, [state])

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!url.trim()) return
    onConfirm({ url, text, alt })
    onOpenChange(false)
  }

  return (
    <Dialog open={!!state} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form className="grid gap-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>
              {kind === "link"
                ? state?.editing
                  ? uiText("编辑链接")
                  : uiText("插入链接")
                : state?.editing
                  ? uiText("编辑图片")
                  : uiText("插入图片")}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="composer-insert-url">
              {kind === "link" ? uiText("链接地址") : uiText("图片地址")}
            </Label>
            <Input
              id="composer-insert-url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder={
                kind === "link" ? "https://example.com" : "https://example.com/image.png"
              }
              autoFocus
            />
          </div>
          {kind === "link" ? (
            <div className="grid gap-2">
              <Label htmlFor="composer-insert-text">{uiText("显示文字")}</Label>
              <Input
                id="composer-insert-text"
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder={uiText("默认使用链接地址")}
              />
            </div>
          ) : (
            <div className="grid gap-2">
              <Label htmlFor="composer-insert-alt">{uiText("替代文字")}</Label>
              <Input
                id="composer-insert-alt"
                value={alt}
                onChange={(event) => setAlt(event.target.value)}
                placeholder={uiText("图片说明")}
              />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {uiText("取消")}
            </Button>
            <Button type="submit">{state?.editing ? uiText("更新") : uiText("插入")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const durationOptions = [
  { value: "15", label: "15分钟" },
  { value: "30", label: "30分钟" },
  { value: "60", label: "1小时" },
  { value: "120", label: "2小时" },
  { value: "1440", label: "1天" },
]
const reminderOptions = [
  { value: "0", label: "准时" },
  { value: "5", label: "5分钟前" },
  { value: "15", label: "15分钟前" },
  { value: "30", label: "30分钟前" },
  { value: "60", label: "1小时前" },
  { value: "1440", label: "1天前" },
]
const repeatOptions = [
  { value: "none", label: "永不" },
  { value: "daily", label: "每天" },
  { value: "weekly", label: "每周" },
  { value: "monthly", label: "每月" },
  { value: "yearly", label: "每年" },
] as const

function ScheduleDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (schedule: ScheduleDraft) => void
}) {
  useUiLanguage()

  const [duration, setDuration] = React.useState("60")
  const [reminder, setReminder] = React.useState("15")
  const [repeat, setRepeat] = React.useState<ScheduleDraft["repeat"]>("none")
  const [allDay, setAllDay] = React.useState(false)
  const [customDuration, setCustomDuration] = React.useState(false)
  const [customReminder, setCustomReminder] = React.useState(false)
  const [lunar, setLunar] = React.useState(false)
  const defaultStart = open ? defaultScheduleStartValue() : ""
  const { toast } = useToast()

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const title = String(form.get("title") || "").trim()
    if (!title) {
      toast({ title: "请输入日程主题" })
      return
    }
    const durationMinutes = customDuration
      ? Number(form.get("customDuration") || 60)
      : Number(duration)
    const reminderMinutes = customReminder
      ? Number(form.get("customReminder") || 15)
      : Number(reminder)
    onConfirm({
      title,
      start: String(form.get("start") || defaultStart),
      durationMinutes: Math.max(1, durationMinutes || 60),
      reminderMinutes: Math.max(0, reminderMinutes || 0),
      repeat,
      allDay,
      customDuration,
      customReminder,
      lunar,
      location: String(form.get("location") || ""),
      description: String(form.get("description") || ""),
    })
    event.currentTarget.reset()
    setDuration("60")
    setReminder("15")
    setRepeat("none")
    setAllDay(false)
    setCustomDuration(false)
    setCustomReminder(false)
    setLunar(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(92vw,36rem)] max-w-none">
        <DialogHeader>
          <DialogTitle>{uiText("新建日程")}</DialogTitle>
        </DialogHeader>
        <form className="space-y-5" onSubmit={submit}>
          <Input
            name="title"
            placeholder={uiText("输入日程主题")}
            className="h-11 border-0 border-b px-0 text-lg shadow-none focus-visible:ring-0"
          />
          <div className="grid gap-4">
            <ScheduleRow label={uiText("开始")}>
              <Input
                name="start"
                type={allDay ? "date" : "datetime-local"}
                defaultValue={allDay ? defaultStart.slice(0, 10) : defaultStart}
                className="h-11"
              />
              <CheckLabel
                id="schedule-all-day"
                label={uiText("全天")}
                checked={allDay}
                onCheckedChange={setAllDay}
              />
            </ScheduleRow>
            <ScheduleRow label={uiText("持续")}>
              {customDuration ? (
                <Input
                  name="customDuration"
                  type="number"
                  min={1}
                  defaultValue="60"
                  className="h-11"
                />
              ) : (
                <Select value={duration} onValueChange={setDuration}>
                  <SelectTrigger className="h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {durationOptions.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {uiText(item.label)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <CheckLabel
                id="schedule-custom-duration"
                label={uiText("自定义")}
                checked={customDuration}
                onCheckedChange={setCustomDuration}
              />
            </ScheduleRow>
            <ScheduleRow label={uiText("提醒")}>
              {customReminder ? (
                <Input
                  name="customReminder"
                  type="number"
                  min={0}
                  defaultValue="15"
                  className="h-11"
                />
              ) : (
                <Select value={reminder} onValueChange={setReminder}>
                  <SelectTrigger className="h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {reminderOptions.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {uiText(item.label)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <CheckLabel
                id="schedule-custom-reminder"
                label={uiText("自定义")}
                checked={customReminder}
                onCheckedChange={setCustomReminder}
              />
            </ScheduleRow>
            <ScheduleRow label={uiText("重复")}>
              <Select
                value={repeat}
                onValueChange={(value) => setRepeat(value as ScheduleDraft["repeat"])}
              >
                <SelectTrigger className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {repeatOptions.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {uiText(item.label)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <CheckLabel
                id="schedule-lunar"
                label={uiText("农历")}
                checked={lunar}
                onCheckedChange={setLunar}
              />
            </ScheduleRow>
            <ScheduleRow label={uiText("位置")}>
              <Input name="location" placeholder={uiText("请输入位置")} className="h-11" />
            </ScheduleRow>
            <ScheduleRow label={uiText("描述")}>
              <Input name="description" placeholder={uiText("输入描述")} className="h-11" />
            </ScheduleRow>
          </div>
          <DialogFooter>
            <Button type="submit">{uiText("确定")}</Button>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {uiText("取消")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ScheduleRow({ label, children }: { label: string; children: React.ReactNode }) {
  useUiLanguage()

  return (
    <div className="grid gap-2 sm:grid-cols-[3rem_minmax(0,1fr)_5.5rem] sm:items-center">
      <Label className="text-base font-normal">{uiText(label)}</Label>
      {children}
    </div>
  )
}

function CheckLabel({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  useUiLanguage()

  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <Label htmlFor={id} className="cursor-pointer text-sm font-normal">
        {uiText(label)}
      </Label>
    </div>
  )
}

function ToolbarButton({
  label,
  children,
  active,
  onClick,
  disabled,
}: {
  label: string
  children: React.ReactNode
  active?: boolean
  onClick?: () => void
  disabled?: boolean
}) {
  useUiLanguage()

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        "h-8 w-8 rounded-md border border-transparent text-muted-foreground transition-all hover:border-border hover:bg-accent hover:text-foreground hover:shadow-sm",
        active &&
          "border-primary/35 bg-primary/10 text-primary shadow-sm hover:bg-primary/15 hover:text-primary"
      )}
      title={uiText(label)}
      aria-label={uiText(label)}
      aria-pressed={active || undefined}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </Button>
  )
}

function splitEmails(s: string) {
  return s
    .split(/[;,，\s]+/)
    .map((v) => v.trim())
    .filter(Boolean)
}
function playIncomingMailSound(ref: React.MutableRefObject<AudioContext | null>) {
  const AudioContextCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioContextCtor) return
  const ctx = ref.current || new AudioContextCtor()
  ref.current = ctx
  if (ctx.state === "suspended") void ctx.resume()
  const now = ctx.currentTime
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45)
  gain.connect(ctx.destination)
  for (const [index, frequency] of [880, 1175].entries()) {
    const osc = ctx.createOscillator()
    const start = now + index * 0.14
    osc.type = "sine"
    osc.frequency.setValueAtTime(frequency, start)
    osc.connect(gain)
    osc.start(start)
    osc.stop(start + 0.18)
  }
}
function quoteMessage(message: MailMessage) {
  const html = message.bodyHtml || message.snippet || ""
  const body =
    message.bodyText ||
    stripHtml(blockRemoteMailContent(message) ? withoutRemoteContent(html) : html)
  const headers = `----- 原始邮件 -----\nFrom: ${senderTitle(message)}\nTo: ${message.to.join(", ")}\nDate: ${formatDateTime(message.receivedAt, "zh-CN")}\nSubject: ${message.subject}`
  return quotedComposerValue(headers, body)
}
function attachmentLimitBytes(limits?: PermissionLimits) {
  const mb = limits?.maxAttachmentMb || 0
  return mb > 0 ? mb * 1024 * 1024 : 0
}
async function attachmentFilesFromMessage(message: MailMessage) {
  if (!message.attachments?.length) return []
  const files: File[] = []
  for (const attachment of message.attachments) {
    const response = await fetch(`/api/mail/attachments/${attachment.id}`, {
      credentials: "include",
    })
    if (!response.ok) throw new Error("Attachment download failed")
    const blob = await response.blob()
    files.push(
      new File([blob], attachment.filename, {
        type: attachment.contentType || blob.type || "application/octet-stream",
      })
    )
  }
  return files
}
