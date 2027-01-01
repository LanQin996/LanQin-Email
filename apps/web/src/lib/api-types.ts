export type Announcement = {
  id: string
  version: string
  title: string
  body: string
  public: boolean
  loginPopup: boolean
  pinned: boolean
  published: boolean
  updatedAt: string
}

export type AdminAnnouncement = Announcement & { emailCount?: number }
export type AnnouncementBoard = {
  revision: string
  items: AdminAnnouncement[]
  audience: { users: number; mailboxes: number; revision: string }
}
export type AnnouncementChange = { revision: string; id: string } & (
  | ({ action: "publish" | "draft"; notifyByEmail?: boolean; audienceRevision?: string } & Pick<
      Announcement,
      "title" | "body" | "public" | "loginPopup" | "pinned"
    >)
  | { action: "withdraw" | "delete" }
)

export type PermissionKey =
  | "mail.access"
  | "mail.messages.read"
  | "mail.messages.send"
  | "mail.messages.drafts"
  | "mail.messages.schedule"
  | "mail.messages.organize"
  | "mail.labels.manage"
  | "mail.attachments.download"
  | "mail.contacts.manage"
  | "mail.signatures.manage"
  | "mail.rules.manage"
  | "mail.blocked_senders.manage"
  | "mail.stats.view"
  | "mail.mailboxes.apply"
  | "admin.overview.view"
  | "admin.users.view"
  | "admin.users.create"
  | "admin.users.update"
  | "admin.users.delete"
  | "admin.users.reset_password"
  | "admin.permission_groups.view"
  | "admin.permission_groups.create"
  | "admin.permission_groups.update"
  | "admin.permission_groups.delete"
  | "admin.domains.view"
  | "admin.domains.create"
  | "admin.domains.update"
  | "admin.domains.delete"
  | "admin.dns.view"
  | "admin.dns.check"
  | "admin.mailboxes.view"
  | "admin.mailboxes.create"
  | "admin.mailboxes.update"
  | "admin.mailboxes.delete"
  | "admin.aliases.view"
  | "admin.aliases.create"
  | "admin.aliases.update"
  | "admin.aliases.delete"
  | "admin.messages.view"
  | "admin.messages.read"
  | "admin.messages.attachments"
  | "admin.settings.view"
  | "admin.settings.update"
  | "admin.settings.test_smtp"
  | "admin.templates.view"
  | "admin.templates.update"
  | "admin.templates.reset"
export type PermissionInfo = {
  key: PermissionKey
  label: string
  description: string
  category: string
}
export type PermissionLimits = {
  maxAttachmentMb: number
  smtpDailyLimit: number
  smtpMinuteLimit: number
  imapMinuteLimit: number
  pop3MinuteLimit: number
  maxMailboxes: number
  maxMailboxesPerDay: number
}
export type PermissionGroupSummary = { id: string; name: string }
export type PermissionGroup = {
  id: string
  name: string
  description: string
  permissions: PermissionKey[]
  limits: PermissionLimits
  system: boolean
  userCount: number
  createdAt: string
  updatedAt: string
}
export type User = {
  id: string
  email: string
  displayName: string
  role: "admin" | "user"
  disabled: boolean
  protected: boolean
  twoFactorEnabled: boolean
  permissions: PermissionKey[]
  limits: PermissionLimits
  permissionGroupIds: string[]
  permissionGroups: PermissionGroupSummary[]
  mailboxesCreatedTotal: number
  mailboxCount: number
  mailboxQuotaBonus: number
  createdAt: string
}
export type APIToken = {
  id: string
  name: string
  lastUsedAt?: string
  expiresAt?: string
  disabled: boolean
  scopes: string[]
  createdAt: string
  updatedAt: string
}
export type AdminUser = User & { mailboxes?: string[] }
export type AdminOverview = {
  users: number
  activeUsers: number
  domains: number
  mailboxes: number
  activeMailboxes: number
  aliases: number
  messages: number
  unreadMessages: number
  storageBytes: number
}
export type Domain = {
  id: string
  name: string
  status: string
  dkimSelector: string
  dkimPublicKey?: string
  dnsStatus: string
  dnsCheckedAt?: string
  createdAt: string
}
export type Mailbox = {
  id: string
  userId: string
  userEmail?: string
  domainId: string
  localPart: string
  address: string
  displayName: string
  quotaMb: number
  status: string
  createdAt: string
  access?: "owner" | "read"
  sharedBy?: string
  shareScope?: "all" | "custom"
  shareIncludesStarred?: boolean
  shareAllowsAttachments?: boolean
}
export type ShareUser = { id: string; email: string; displayName: string }
export type MailboxPushRequest = {
  id: string
  mailboxId: string
  mailboxAddress: string
  fromUserId: string
  fromEmail: string
  toUserId: string
  toEmail: string
  status: "pending" | "accepted" | "rejected" | "cancelled" | "expired"
  expiresAt: string
  createdAt: string
  version: number
}
export type MailboxShareStatus = "active" | "expiring" | "expired" | "revoked" | "left"
export type MailboxShare = {
  id: string
  mailboxId: string
  mailboxAddress: string
  ownerUserId: string
  ownerEmail: string
  ownerName: string
  sharedWithUserId: string
  sharedWithEmail: string
  sharedWithName: string
  scope: "all" | "custom"
  includeStarred: boolean
  folderIds: string[]
  folderNames: string[]
  labelIds: string[]
  labelNames: string[]
  allowAttachments: boolean
  version: number
  status: MailboxShareStatus
  expiresAt?: string
  lastAccessedAt?: string
  revokedAt?: string
  leftAt?: string
  createdAt: string
}
export type MailboxSharePayload = {
  mailboxId: string
  sharedWithUserId: string
  scope: "all" | "custom"
  includeStarred: boolean
  folderIds: string[]
  labelIds: string[]
  allowAttachments: boolean
  expiresInDays?: 0 | 7 | 30 | 90
  expiresAt?: string
}
export type MailboxShareUpdatePayload = Omit<
  MailboxSharePayload,
  "mailboxId" | "sharedWithUserId"
> & { version: number }
export type MailboxShareAuditEvent = {
  id: string
  shareId: string
  actorEmail: string
  event: "created" | "updated" | "renewed" | "revoked" | "left" | "accessed"
  details: Record<string, unknown>
  createdAt: string
}
export type UserNotification = {
  id: string
  type: string
  title: string
  body: string
  data: Record<string, unknown>
  readAt?: string
  createdAt: string
}
export type Alias = {
  id: string
  domainId: string
  source: string
  destination: string
  enabled: boolean
  createdAt: string
}
export type MailFolder = {
  id: string
  name: string
  role: string
  sortOrder: number
  unreadCount: number
  totalCount: number
  uidValidity: number
  uidNext: number
  highestModseq: number
}
export type Attachment = {
  id: string
  messageId: string
  filename: string
  contentType: string
  sizeBytes: number
  createdAt: string
}
export type MailLabel = {
  id: string
  mailboxId?: string
  name: string
  color: string
  messageCount?: number
}
export type MailMessage = {
  id: string
  mailboxId?: string
  mailboxAddress?: string
  ownerEmail?: string
  recipientAddress?: string
  folderId: string
  folder: string
  spamFolder?: boolean
  spamScore?: number
  messageUid: string
  imapUid: number
  imapModseq: number
  messageId: string
  threadId?: string
  replyToMessageId?: string
  threadCount?: number
  subject: string
  from: string
  fromName?: string
  senderBrand?: string
  senderIcon?: string
  senderIconRemote?: boolean
  to: string[]
  cc: string[]
  bcc?: string[]
  sentAt: string
  receivedAt: string
  snippet: string
  bodyText?: string
  bodyHtml?: string
  isRead: boolean
  isStarred: boolean
  hasAttachments: boolean
  sizeBytes: number
  attachments?: Attachment[]
  labels?: MailLabel[]
  sendQueueId?: string
  sendQueueStatus?: SendQueueStatus
  externalAccountId?: string
}
export type DNSRecord = { type: string; name: string; value: string; ttl: number }
export type DNSCheckResult = {
  domain: string
  status: string
  checks: Record<string, { ok: boolean; message: string; found?: string[] }>
}
export type ListResponse<T> = { items: T[]; nextCursor?: string; totalCount?: number }
export type MailTranslation = {
  translatedText: string
  translatedHtml?: string
  sourceLanguage?: string
  targetLanguage: string
  truncated: boolean
}
export type SendPayload = {
  replyToMessageId?: string
  mailboxId?: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  text: string
  html: string
  attachments: { filename: string; contentType: string; contentBase64: string }[]
}
export type DraftPayload = Omit<SendPayload, "attachments"> & {
  attachments?: SendPayload["attachments"]
}
export type ScheduleSendPayload = SendPayload & { draftId?: string; sendAt: string }
export type ScheduledSend = {
  id: string
  mailboxId: string
  draftId?: string
  subject: string
  to: string[]
  snippet: string
  sendAt: string
  status: "pending" | "sending" | "sent" | "failed" | "cancelled"
  error?: string
  createdAt: string
  updatedAt: string
  sentAt?: string
}
export type SendQueueStatus = "queued" | "sending" | "delivered" | "failed" | "canceled"
export type SendQueueItem = {
  id: string
  mailboxId: string
  sentMessageId?: string
  messageId?: string
  mailFrom?: string
  headerFrom?: string
  subject: string
  recipients: string[]
  source: string
  status: SendQueueStatus
  attemptCount: number
  maxAttempts: number
  nextAttemptAt?: string
  lastError?: string
  error?: string
  failureReason?: string
  createdAt: string
  updatedAt: string
  deliveredAt?: string
}
export type SendQueueAuditEvent = {
  id: string
  queueId?: string
  mailboxId?: string
  mailboxAddress?: string
  sentMessageId?: string
  messageId?: string
  source?: string
  status?: SendQueueStatus
  event?: string
  eventType?: string
  mailFrom?: string
  headerFrom?: string
  recipients?: string[]
  message?: string
  error?: string
  attemptCount?: number
  createdAt: string
}
export type AdminDeliveryQueueItem = {
  id: string
  queueType: "send" | "webhook" | "telegram"
  status: "pending" | "failed" | "delivered" | "canceled"
  attemptCount: number
  maxAttempts: number
  nextAttemptAt?: string
  lastError?: string
  createdAt: string
  updatedAt: string
  deliveredAt?: string
}
export type Contact = { id: string; name: string; email: string; note: string; createdAt: string }
export type MailSignature = {
  id: string
  mailboxId: string
  name: string
  content: string
  isDefault: boolean
  createdAt: string
  updatedAt: string
}
export type MailRuleConditionField =
  "all" | "from" | "to" | "cc" | "subject" | "body" | "attachment" | "size" | "date"
export type MailRuleConditionOperator =
  | "contains"
  | "not-contains"
  | "equals"
  | "not-equals"
  | "starts-with"
  | "ends-with"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "before"
  | "after"
  | "on"
export type MailRuleCondition = {
  field?: MailRuleConditionField
  operator?: MailRuleConditionOperator
  value?: string
  matchMode?: "all" | "any"
  conditions?: MailRuleCondition[]
}
export type MailRuleAction = {
  type: "archive" | "trash" | "star" | "mark-read" | "label" | "move" | "forward" | "telegram"
  value?: string
  labelId?: string
}
export type MailRule = {
  id: string
  mailboxId: string
  name: string
  matchMode: "all" | "any"
  conditions: MailRuleCondition[]
  actions: MailRuleAction[]
  applyToExisting: boolean
  stopProcessing: boolean
  fromContains: string
  subjectContains: string
  action: MailRuleAction["type"]
  enabled: boolean
  createdAt: string
  appliedExistingCount?: number
}
export type TelegramSettings = {
  available: boolean
  configured: boolean
  tokenSet: boolean
  botUsername: string
  chatId: string
  enabled: boolean
  lastDeliveredAt?: string
  lastError?: string
}
export type ForwardAddress = {
  id: string
  email: string
  verified: boolean
  expiresAt?: string
  verifiedAt?: string
  createdAt: string
}
export type BlockedSender = {
  id: string
  mailboxId: string
  email: string
  reason: string
  createdAt: string
}
export type MailStats = {
  totalMessages: number
  unreadMessages: number
  starredMessages: number
  attachmentCount: number
  attachmentBytes: number
  storageBytes: number
  quotaBytes: number
  quotaUsedPct: number
  byFolder: { folder: string; role: string; count: number; unread: number; bytes: number }[]
}
export type ExternalImapStorageMode = "local" | "remote"
export type ExternalImapTlsMode = "tls" | "starttls" | "plain"
export type ExternalImapAuthMode = "password" | "oauth2"
export type ExternalImapAccount = {
  id: string
  mailboxId: string
  name: string
  host: string
  port: number
  tlsMode: ExternalImapTlsMode
  username: string
  authMode: ExternalImapAuthMode
  oauthProvider?: ExternalImapOAuthProvider
  oauthEmail?: string
  oauthConfigured?: boolean
  storageMode: ExternalImapStorageMode
  syncReadState: boolean
  enabled: boolean
  lastSyncAt?: string
  lastStatus: string
  lastError?: string
  createdAt: string
  updatedAt: string
}
export type ExternalImapAccountPayload = {
  mailboxId: string
  name: string
  host: string
  port: number
  tlsMode: ExternalImapTlsMode
  username: string
  password?: string
  storageMode: ExternalImapStorageMode
  syncReadState: boolean
  enabled: boolean
}
export type ExternalImapOAuthProvider = "gmail" | "outlook"
export type ExternalImapOAuthStartPayload = {
  mailboxId: string
  name?: string
  email?: string
  storageMode: ExternalImapStorageMode
  syncReadState: boolean
  enabled: boolean
}
export type ExternalImapFolder = {
  name: string
  role: string
  unreadCount: number
  totalCount: number
}
export type ExternalImapSyncRun = {
  id: string
  accountId: string
  folder?: string
  status: string
  imported: number
  skipped: number
  failed: number
  error?: string
  startedAt: string
  finishedAt?: string
}
export type MailTemplate = {
  key: string
  name: string
  subject: string
  bodyText: string
  bodyHtml: string
  updatedAt: string
}
export type MailboxApplyOptions = {
  enabled: boolean
  domains: Domain[]
  reservedPrefixes?: string[]
}
export type MaildirSyncCounts = {
  directoriesChecked: number
  directoriesScanned: number
  filesScanned: number
  imported: number
  backfilled: number
  cleaned: number
  fileErrors: number
}
export type MaildirSyncRun = {
  startedAt: string
  finishedAt?: string
  durationMs: number
  status: "running" | "success" | "partial" | "error"
  error?: string
  counts: MaildirSyncCounts
}
export type MaildirSyncHealth = {
  configured: boolean
  enabled: boolean
  root: string
  scanSeconds: number
  workerStarted: boolean
  running: boolean
  currentRun?: MaildirSyncRun
  lastRun?: MaildirSyncRun
  lastError?: string
  nextRunAt?: string
  recentErrors: string[]
  summary: MaildirSyncCounts
}
export type SystemSettings = {
  publicHostname: string
  publicBaseUrl: string
  siteTitle: string
  smtpHost: string
  smtpPort: string
  smtpUsername: string
  smtpPasswordSet: boolean
  smtpRequireTls: boolean
  maildirRoot: string
  maildirScanSeconds: number
  sessionTtlHours: number
  allowInsecureHttp: boolean
  openRegistration: boolean
  inviteRegistrationEnabled: boolean
  twoFactorEnabled: boolean
  turnstileEnabled: boolean
  turnstileSiteKey: string
  turnstileSecretSet: boolean
  linuxDoSSOEnabled: boolean
  linuxDoRegistrationEnabled: boolean
  linuxDoClientId: string
  linuxDoClientSecretSet: boolean
  linuxDoCallbackUrl: string
  linuxDoRegistrationGroupIds: string[]
  catchAllEnabled: boolean
  mailAutoRefresh: boolean
  mailRefreshSeconds: number
  userMailboxApplyEnabled: boolean
  userMailboxDomainIds: string[]
  reservedMailboxPrefixes: string
  externalImapEnabled: boolean
  externalImapSecretSet: boolean
  externalImapSyncSeconds: number
  externalImapAllowPrivateHosts: boolean
  externalImapGmailClientId: string
  externalImapGmailClientSecretSet: boolean
  externalImapOutlookClientId: string
  externalImapOutlookClientSecretSet: boolean
}
export type SystemSettingsPayload = Omit<
  SystemSettings,
  | "siteTitle"
  | "smtpPasswordSet"
  | "turnstileSecretSet"
  | "linuxDoClientSecretSet"
  | "linuxDoCallbackUrl"
  | "externalImapSecretSet"
  | "externalImapGmailClientSecretSet"
  | "externalImapOutlookClientSecretSet"
> & {
  smtpPassword: string
  turnstileSecretKey: string
  linuxDoClientSecret: string
  externalImapSecretKey: string
  externalImapGmailClientSecret: string
  externalImapOutlookClientSecret: string
}
export type PublicDomain = { id: string; name: string }
export type UILayoutSettings = { frontLayoutId: string; adminLayoutId: string }
export type SiteLayout = Pick<UILayoutSettings, "adminLayoutId">
export type SpamPolicy = {
  threshold: number
  allow: string[]
  block: string[]
  revision: string
}
export type SpamLearningSettings = {
  learningAvailable: boolean
  learningEnabled: boolean
}
export type SpamSettings = SpamLearningSettings & {
  policy: SpamPolicy
  stats: { inbox: number; spam: number; unreadSpam: number }
  policyEnabled: boolean
}
export type SpamClass = "spam" | "ham"
export type SenderIconPolicy = {
  enabled: boolean
  builtin: boolean
  auto: boolean
  colors: boolean
  days: number
  retryHours: number
}
export type SenderIconSettings = {
  policy: SenderIconPolicy
  revision: string
  custom: Record<string, { name: string; png: string }>
  cache: { domain: string; found: boolean; expires: string }[]
}
export type SenderIconChange =
  | { action: "settings"; policy: SenderIconPolicy }
  | { action: "save"; domain: string; name: string; image?: string }
  | { action: "delete"; domain: string }
  | { action: "clear" }

export type SenderBrandBackfillStatus = {
  state: "idle" | "queued" | "running" | "paused" | "done" | "disabled"
  pending: number
  scanned: number
  verified: number
  skipped: number
  failed: number
}

export type PublicSettings = {
  senderAvatarColors?: boolean
  frontLayoutId?: string
  openRegistration: boolean
  inviteRegistrationEnabled: boolean
  turnstileEnabled: boolean
  turnstileSiteKey: string
  publicHostname: string
  siteTitle: string
  mailAutoRefresh: boolean
  mailRefreshMs: number
  externalImapEnabled: boolean
  linuxDoSSOEnabled: boolean
  linuxDoRegistrationEnabled: boolean
  mailboxDomains?: PublicDomain[]
}
export type LoginPayload = {
  email?: string
  password?: string
  turnstileToken?: string
  challengeToken?: string
  twoFactorCode?: string
}
export type LoginResponse = { user?: User; twoFactorRequired?: boolean; challengeToken?: string }
export type RegisterPayload = {
  email: string
  displayName: string
  password: string
  turnstileToken?: string
  domainId?: string
  localPart?: string
  inviteCode?: string
}
export type RegistrationInvite = {
  id: string
  code: string
  maxUses: number
  usedCount: number
  remainingUses: number
  permissionGroupIds: string[]
  permissionGroups: PermissionGroupSummary[]
  createdByEmail?: string
  createdAt: string
}
export type LinuxDoIdentity = { linked: boolean; username?: string }
export type BackupS3Settings = {
  endpoint: string
  region: string
  bucket: string
  prefix: string
  pathStyle: boolean
}
export type BackupDestination = {
  id: string
  name: string
  type: "s3" | "webdav" | "drive"
  disabled: boolean
  credentialsSet: boolean
  sessionTokenSet: boolean
  lastSuccessAt?: string
  keepLast: number
  s3?: BackupS3Settings
  webdav?: { url: string }
  drive?: { folderId: string }
}
export type BackupSchedulePeriod = "daily" | "hourly" | "weekly" | "monthly" | "interval"
export type BackupScheduleUnit = "minutes" | "hours" | "days"
export type BackupSchedule = {
  destinationId: string
  enabled: boolean
  time: string
  timezone: string
  period?: BackupSchedulePeriod
  minute?: number
  weekdays?: number[]
  dayOfMonth?: number
  interval?: number
  unit?: BackupScheduleUnit
  nextRunAt?: string
  lastJobId?: string
  lastErrorCode?: string
}
export type BackupScheduleList = { revision: string; items: BackupSchedule[] }
export type BackupSchedulePayload = {
  revision: string
  destinationsRevision: string
  expectedRecipient: string
  enabled: boolean
  time?: string
  timezone: string
  period?: BackupSchedulePeriod
  minute?: number
  weekdays?: number[]
  dayOfMonth?: number
  interval?: number
  unit?: BackupScheduleUnit
}

export type BackupEncryptionConfiguration = {
  mode: "password" | "key"
  configured: boolean
  passwordSet: boolean
  recipient: string
  revision: string
  environmentKeyConfigured: boolean
}

export type BackupArtifact = {
  version: number
  id: string
  sha256: string
  bytes: number
  publishedAt: string
}
export type BackupUploadJob = {
  id: string
  kind?: "upload" | "snapshot" | "restore" | "discover"
  phase?:
    | "queued"
    | "collecting"
    | "encrypting"
    | "uploading"
    | "retaining"
    | "downloading"
    | "decrypting"
    | "discovering"
    | "completed"
  recipient?: string
  summary?: {
    snapshotStarted: string
    snapshotFinished: string
    attempts: number
    messages: number
    drafts: number
    attachments: number
    unindexed: number
    dkimKeys: number
    externalCachedMessagesOnly: number
    bytesBeforeReport: number
  }
  artifact: BackupArtifact
  status: "queued" | "running" | "succeeded" | "partial" | "failed" | "cancelled" | "interrupted"
  createdAt: string
  startedAt?: string
  completedAt?: string
  destinationNames: string[]
  locations: {
    id: string
    name: string
    type: string
    endpoint: string
    bucket?: string
    prefix?: string
    region?: string
    folderId?: string
  }[]
  results: {
    destination_id: string
    state: string
    attempts: number
    object_key?: string
    error_code?: string
    completed_at?: string
    index_state?: "succeeded" | "failed"
    index_error_code?: string
  }[]
  cancelRequested: boolean
  canResume?: boolean
  resumeCount?: number
  transfers?: Record<string, { phase: string; bytes: number; total: number; cleanupError?: string }>
  resumeAudit?: {
    at: string
    actorId: string
    previousStatus: string
    previousErrorCode?: string
  }[]
  retention?: { destinationId: string; deleted: number; errorCode?: string }[]
  pruned?: Record<string, { state: "pending" | "deleted" | "missing"; at: string; jobId: string }>
  restore?: {
    sourceJobId: string
    destinationId: string
    ready: boolean
    manifest?: { version: number; scope: string; driver: string; created: string }
  }
  discovery?: { count: number; ready: boolean; sourceFolderId?: string }
  errorCode?: string
}
export type BackupDiscoveryEntry = {
  id: string
  originalDestinationId: string
  objectKey: string
  sha256: string
  bytes: number
  completedAt: string
}
export type BackupMaintenancePlan = {
  id: string
  templateSHA256: string
  driver: string
  queueQuarantine: boolean
}
export type BackupMaintenancePlans = { available: boolean; items: BackupMaintenancePlan[] }
export type BackupMaintenanceStatus = {
  version: number
  id: string
  planId: string
  webJob: string
  state: "queued" | "preparing" | "maintaining" | "succeeded" | "failed" | "needsRecovery"
  phase: "queued" | "preparing" | "importing" | "maintenance" | "completed" | "interrupted"
  errorCode?: string
  createdAt: string
  updatedAt: string
  progress?: {
    step:
      | "queued"
      | "checking-source"
      | "copying"
      | "checking-copy"
      | "importing"
      | "preflight"
      | "stopping"
      | "installing"
      | "validating"
      | "committing"
      | "starting"
      | "health-check"
      | "rolling-back"
      | "recovering-original"
      | "completed"
    startedAt: string
  }
}
export type BackupDriveClientConfiguration = {
  source: "environment" | "database" | "none"
  configured: boolean
  editable: boolean
  clientId: string
  clientSecretSet: boolean
  revision: string
  redirectUri: string
}
export type BackupDriveClientPayload = {
  revision: string
  clientId: string
  clientSecret: string
}
export type BackupDiscoveryPage = {
  items: BackupDiscoveryEntry[]
  nextCursor?: string
}
export type BackupDestinationList = {
  encryptionConfigured: boolean
  revision: string
  items: BackupDestination[]
}
export type BackupDestinationPayload = {
  revision: string
  name: string
  type: "s3" | "webdav" | "drive"
  disabled: boolean
  s3?: BackupS3Settings & {
    accessKeyId?: string
    secretAccessKey?: string
    sessionToken?: string
    clearSessionToken?: boolean
  }
  webdav?: { url: string; username?: string; password?: string }
  drive?: Record<string, never>
}
export type LinuxDoPendingRegistration = {
  username: string
  displayName: string
  domains: PublicDomain[]
}
export type LinuxDoRegistrationPayload = {
  domainId: string
  localPart: string
  displayName: string
  password: string
  turnstileToken?: string
}
