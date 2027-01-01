package app

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

type contextKey string

const userContextKey contextKey = "user"
const apiTokenScopesContextKey contextKey = "api_token_scopes"

func (a *App) Router() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(a.clientIPMiddleware())
	r.Use(backupOAuthSafeLogger)
	r.Use(a.monitorRequests)
	r.Use(middleware.Recoverer)
	r.Use(a.corsMiddleware)

	r.Post("/auth-policy", a.handleAuthPolicy)
	r.Get("/livez", a.handleLiveness)
	r.Get("/readyz", a.handleReadiness)
	// Keep the historical endpoint as a readiness alias for existing deployments.
	r.Get("/healthz", a.handleReadiness)

	r.Route("/api", func(r chi.Router) {
		r.Get("/favicon.ico", a.handleGetFavicon)
		r.Get("/public/settings", a.handlePublicSettings)
		r.Get("/public/announcements", a.listAnnouncements(true))
		r.Get("/public/react-themes/{id}", a.handlePublicThemeModule)
		r.Post("/auth/register", a.handleRegister)
		r.Post("/auth/login", a.handleLogin)
		r.Post("/auth/logout", a.handleLogout)
		r.Get("/auth/linuxdo/start", a.handleLinuxDoLoginStart)
		r.Get("/auth/linuxdo/callback", a.handleLinuxDoCallback)
		r.Get("/auth/linuxdo/pending-registration", a.handleLinuxDoPendingRegistration)
		r.Post("/auth/linuxdo/register", a.handleLinuxDoRegister)
		r.Post("/auth/linuxdo/2fa", a.handleLinuxDoTwoFactor)
		r.With(a.requireAuth).Get("/me", a.handleMe)
		r.With(a.requireAuth).Get("/me/announcements", a.listAnnouncements(false))
		r.With(a.requireAuth).Get("/me/theme", a.handleGetPersonalTheme)
		r.With(a.requireAuth).Post("/me/theme", a.handleSetPersonalTheme)
		r.With(a.requireAuth).Get("/me/themes", a.handleListPersonalThemes)
		r.With(a.requireAuth).Get("/me/themes/{id}", a.handlePersonalThemeModule)
		r.With(a.requireAuth, a.requireAdminAccess).Get("/me/site-layout", a.handleGetAdminUILayout)
		r.With(a.requireAuth, a.requireAdminAccess).Get("/me/react-themes/{id}", a.handleAdminThemeModule)
		r.With(a.requireAuth).Get("/me/auth/linuxdo", a.handleLinuxDoIdentity)
		r.With(a.requireAuth).Post("/me/auth/linuxdo/link", a.handleLinuxDoLinkStart)
		r.With(a.requireAuth).Delete("/me/auth/linuxdo", a.handleLinuxDoUnlink)
		r.With(a.requireAuth).Post("/me/profile", a.handleUpdateProfile)
		r.With(a.requireAuth).Post("/me/password", a.handleChangePassword)
		r.With(a.requireAuth).Get("/me/api-tokens", a.handleListAPITokens)
		r.With(a.requireAuth).Post("/me/api-tokens", a.handleCreateAPIToken)
		r.With(a.requireAuth).Post("/me/api-tokens/{id}", a.handleUpdateAPIToken)
		r.With(a.requireAuth).Delete("/me/api-tokens/{id}", a.handleDeleteAPIToken)
		r.With(a.requireAuth, a.requirePermission(PermissionMailboxApply)).Get("/me/mailbox-apply-options", a.handleMailboxApplyOptions)
		r.With(a.requireAuth, a.requirePermission(PermissionMailboxApply)).Post("/me/mailboxes/apply", a.handleApplyMailbox)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requirePermission(PermissionMailRead)).Get("/me/share-users", a.handleSearchShareUsers)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requirePermission(PermissionMailRead)).Get("/me/mailbox-shares", a.handleListMailboxShares)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requirePermission(PermissionMailRead)).Get("/me/mailbox-shares/received", a.handleListReceivedMailboxShares)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requirePermission(PermissionMailRead)).Post("/me/mailbox-shares", a.handleCreateMailboxShare)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requirePermission(PermissionMailRead)).Post("/me/mailbox-shares/{id}", a.handleUpdateMailboxShare)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requirePermission(PermissionMailRead)).Delete("/me/mailbox-shares/{id}", a.handleDeleteMailboxShare)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requirePermission(PermissionMailRead)).Delete("/me/mailbox-shares/{id}/leave", a.handleLeaveMailboxShare)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requirePermission(PermissionMailRead)).Get("/me/mailbox-shares/{id}/audit", a.handleMailboxShareAudit)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess)).Post("/me/mailboxes/{id}/push-requests", a.handleCreateMailboxPush)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess)).Get("/me/mailbox-push-requests", a.handleListMailboxPush)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess)).Post("/me/mailbox-push-requests/{id}/accept", func(w http.ResponseWriter, r *http.Request) { a.resolveMailboxPush(w, r, "accept") })
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess)).Post("/me/mailbox-push-requests/{id}/reject", func(w http.ResponseWriter, r *http.Request) { a.resolveMailboxPush(w, r, "rejected") })
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess)).Post("/me/mailbox-push-requests/{id}/cancel", func(w http.ResponseWriter, r *http.Request) { a.resolveMailboxPush(w, r, "cancelled") })
		r.With(a.requireAuth).Get("/me/notifications", a.handleListNotifications)
		r.With(a.requireAuth).Post("/me/notifications/{id}/read", a.handleReadNotification)
		r.With(a.requireAuth).Post("/me/2fa/setup", a.handleTwoFactorSetup)
		r.With(a.requireAuth).Post("/me/2fa/enable", a.handleTwoFactorEnable)
		r.With(a.requireAuth).Post("/me/2fa/disable", a.handleTwoFactorDisable)
		r.With(a.requireAuth, a.requirePermission(PermissionMailContacts)).Get("/me/contacts", a.handleListContacts)
		r.With(a.requireAuth, a.requirePermission(PermissionMailContacts)).Post("/me/contacts", a.handleCreateContact)
		r.With(a.requireAuth, a.requirePermission(PermissionMailContacts)).Delete("/me/contacts/{id}", a.handleDeleteContact)
		r.With(a.requireAuth, a.requirePermission(PermissionMailSignatures)).Get("/me/signatures", a.handleListSignatures)
		r.With(a.requireAuth, a.requirePermission(PermissionMailSignatures)).Post("/me/signatures", a.handleCreateSignature)
		r.With(a.requireAuth, a.requirePermission(PermissionMailSignatures)).Post("/me/signatures/{id}", a.handleUpdateSignature)
		r.With(a.requireAuth, a.requirePermission(PermissionMailSignatures)).Post("/me/signatures/{id}/default", a.handleSetDefaultSignature)
		r.With(a.requireAuth, a.requirePermission(PermissionMailSignatures)).Delete("/me/signatures/{id}", a.handleDeleteSignature)
		r.With(a.requireAuth, a.requirePermission(PermissionMailSignatures)).Get("/me/signatures/default", a.handleDefaultSignature)
		r.With(a.requireAuth, a.requirePermission(PermissionMailRules)).Get("/me/rules", a.handleListRules)
		r.With(a.requireAuth, a.requirePermission(PermissionMailRules)).Post("/me/rules", a.handleCreateRule)
		r.With(a.requireAuth, a.requirePermission(PermissionMailRules)).Delete("/me/rules/{id}", a.handleDeleteRule)
		r.With(a.requireAuth, a.requirePermission(PermissionMailRules)).Get("/me/telegram", a.handleGetTelegramSettings)
		r.With(a.requireAuth, a.requirePermission(PermissionMailRules)).Post("/me/telegram", a.handleSaveTelegramSettings)
		r.With(a.requireAuth, a.requirePermission(PermissionMailRules)).Delete("/me/telegram", a.handleDeleteTelegramSettings)
		r.With(a.requireAuth, a.requirePermission(PermissionMailRules)).Post("/me/telegram/test", a.handleTestTelegramSettings)
		r.With(a.requireAuth, a.requirePermission(PermissionMailRules)).Get("/me/forward-addresses", a.handleListForwardAddresses)
		r.With(a.requireAuth, a.requirePermission(PermissionMailRules)).Post("/me/forward-addresses/request", a.handleRequestForwardAddressVerification)
		r.With(a.requireAuth, a.requirePermission(PermissionMailRules)).Post("/me/forward-addresses/{id}/verify", a.handleVerifyForwardAddress)
		r.With(a.requireAuth, a.requirePermission(PermissionMailRules)).Delete("/me/forward-addresses/{id}", a.handleDeleteForwardAddress)
		r.With(a.requireAuth, a.requirePermission(PermissionMailBlocked)).Get("/me/blocked-senders", a.handleListBlockedSenders)
		r.With(a.requireAuth, a.requirePermission(PermissionMailBlocked)).Post("/me/blocked-senders", a.handleCreateBlockedSender)
		r.With(a.requireAuth, a.requirePermission(PermissionMailBlocked)).Delete("/me/blocked-senders/{id}", a.handleDeleteBlockedSender)
		r.With(a.requireAuth, a.requirePermission(PermissionMailStats)).Get("/me/stats", a.handleMailStats)
		r.With(a.requireAuth, a.requirePermission(PermissionMailOrganize)).Post("/me/cleanup", a.handleMailCleanup)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requireExternalIMAPEnabled).Get("/me/external-imap-accounts", a.handleListExternalIMAPAccounts)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requireExternalIMAPEnabled).Post("/me/external-imap-accounts", a.handleCreateExternalIMAPAccount)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requireExternalIMAPEnabled).Post("/me/external-imap-accounts/{id}", a.handleUpdateExternalIMAPAccount)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requireExternalIMAPEnabled).Delete("/me/external-imap-accounts/{id}", a.handleDeleteExternalIMAPAccount)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requireExternalIMAPEnabled).Post("/me/external-imap-accounts/{id}/test", a.handleTestExternalIMAPAccount)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requireExternalIMAPEnabled).Get("/me/external-imap-accounts/{id}/runs", a.handleExternalIMAPSyncRuns)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requireExternalIMAPEnabled).Post("/me/external-imap-accounts/{id}/sync", a.handleSyncExternalIMAPAccount)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requireExternalIMAPEnabled).Post("/me/external-imap-accounts/{id}/sync-folder", a.handleSyncExternalIMAPFolder)
		r.With(a.requireAuth, a.requirePermission(PermissionMailAccess), a.requireExternalIMAPEnabled).Post("/me/external-imap-oauth/{provider}/start", a.handleStartExternalIMAPOAuth)
		r.With(a.requireExternalIMAPEnabled).Get("/external-imap-oauth/{provider}/callback", a.handleExternalIMAPOAuthCallback)
		r.With(a.requireAuth).Get("/events", a.handleEvents)

		r.Post("/open/v1/delivery-events", a.handleOpenAPIDeliveryWebhook)
		r.Route("/open", func(r chi.Router) { a.registerOpenAPIRoutes(r) })
		r.Route("/open/v1", func(r chi.Router) { a.registerOpenAPIRoutes(r) })

		r.Group(func(r chi.Router) {
			r.Use(a.requireAuth)
			r.With(a.requirePermission(PermissionMailAccess)).Get("/mail/mailboxes", a.handleMyMailboxes)
			r.With(a.requirePermission(PermissionMailRead)).Get("/mail/folders", a.handleMailFolders)
			r.With(a.requirePermission(PermissionMailOrganize)).Post("/mail/folders", a.handleCreateMailFolder)
			r.With(a.requirePermission(PermissionMailOrganize)).Post("/mail/folders/reorder", a.handleReorderMailFolders)
			r.With(a.requirePermission(PermissionMailOrganize)).Delete("/mail/folders/{id}", a.handleDeleteMailFolder)
			r.With(a.requireAnyPermission(PermissionMailRead, PermissionMailLabels)).Get("/mail/labels", a.handleMailLabels)
			r.With(a.requirePermission(PermissionMailLabels)).Post("/mail/labels", a.handleCreateMailLabel)
			r.With(a.requirePermission(PermissionMailLabels)).Delete("/mail/labels/{id}", a.handleDeleteMailLabel)
			r.With(a.requirePermission(PermissionMailRead)).Get("/mail/messages", a.handleMailMessages)
			r.With(a.requirePermission(PermissionMailRead)).Get("/mail/threads", a.handleMailThreads)
			r.With(a.requirePermission(PermissionMailRead)).Get("/mail/starred", a.handleStarredMessages)
			r.With(a.requirePermission(PermissionMailRead)).Get("/mail/messages/{id}", a.handleMailMessage)
			r.With(a.requirePermission(PermissionMailRead)).Get("/mail/messages/{id}/thread", a.handleMailMessageThread)
			r.With(a.requirePermission(PermissionMailRead)).Post("/mail/messages/{id}/translate", a.handleTranslateMailMessage)
			r.With(a.requirePermission(PermissionMailRead)).Post("/mail/messages/{id}/remote-images", a.mailImages(a.localImageBody))
			r.With(a.requirePermission(PermissionMailRead), a.requireExternalIMAPEnabled).Get("/mail/external-accounts", a.handleMailExternalAccounts)
			r.With(a.requirePermission(PermissionMailRead), a.requireExternalIMAPEnabled).Get("/mail/external-accounts/{id}/folders", a.handleExternalIMAPFolders)
			r.With(a.requirePermission(PermissionMailRead), a.requireExternalIMAPEnabled).Get("/mail/external-accounts/{id}/messages", a.handleExternalIMAPMessages)
			r.With(a.requirePermission(PermissionMailRead), a.requireExternalIMAPEnabled).Get("/mail/external-accounts/{id}/messages/{remoteId}", a.handleExternalIMAPMessage)
			r.With(a.requirePermission(PermissionMailRead), a.requireExternalIMAPEnabled).Post("/mail/external-accounts/{id}/messages/{remoteId}/translate", a.handleTranslateExternalIMAPMessage)
			r.With(a.requirePermission(PermissionMailRead), a.requireExternalIMAPEnabled).Post("/mail/external-accounts/{id}/messages/{remoteId}/remote-images", a.mailImages(a.externalImageBody))
			r.With(a.requirePermission(PermissionMailAttachments), a.requireExternalIMAPEnabled).Get("/mail/external-accounts/{id}/attachments/{remoteId}/{partId}", a.handleExternalIMAPAttachment)
			r.With(a.requirePermission(PermissionMailOrganize), a.requireExternalIMAPEnabled).Post("/mail/external-accounts/{id}/messages/{remoteId}/mark-read", a.handleExternalIMAPMarkRead)
			r.With(a.requirePermission(PermissionMailSend)).Post("/mail/send", a.handleMailSend)
			r.With(a.requirePermission(PermissionMailRead)).Get("/mail/send-queue", a.handleSendQueue)
			r.With(a.requirePermission(PermissionMailRead)).Get("/mail/send-queue/{id}/audit", a.handleSendQueueAudit)
			r.With(a.requirePermission(PermissionMailSend)).Post("/mail/send-queue/{id}/retry", a.handleRetrySendQueue)
			r.With(a.requirePermission(PermissionMailSend)).Delete("/mail/send-queue/{id}", a.handleCancelSendQueue)
			r.With(a.requirePermission(PermissionMailSchedule)).Get("/mail/scheduled-sends", a.handleScheduledSends)
			r.With(a.requirePermission(PermissionMailSchedule), a.requirePermission(PermissionMailSend)).Post("/mail/schedule-send", a.handleScheduleSend)
			r.With(a.requirePermission(PermissionMailSchedule)).Delete("/mail/schedule-send/{id}", a.handleCancelScheduledSend)
			r.With(a.requirePermission(PermissionMailDrafts)).Post("/mail/drafts", a.handleSaveDraft)
			r.With(a.requirePermission(PermissionMailDrafts)).Post("/mail/drafts/{id}", a.handleSaveDraft)
			r.With(a.requirePermission(PermissionMailDrafts)).Delete("/mail/drafts/{id}", a.handleDeleteDraft)
			r.With(a.requirePermission(PermissionMailOrganize)).Post("/mail/messages/{id}/mark-read", a.handleMarkRead)
			r.With(a.requirePermission(PermissionMailOrganize)).Post("/mail/messages/{id}/star", a.handleStar)
			r.With(a.requirePermission(PermissionMailLabels)).Post("/mail/messages/{id}/labels", a.handleAddMessageLabel)
			r.With(a.requirePermission(PermissionMailLabels)).Delete("/mail/messages/{id}/labels/{labelID}", a.handleRemoveMessageLabel)
			r.With(a.requirePermission(PermissionMailOrganize)).Post("/mail/messages/{id}/move", a.handleMove)
			r.With(a.requirePermission(PermissionMailOrganize)).Delete("/mail/messages/{id}", a.handleDeleteMessage)
			r.With(a.requirePermission(PermissionMailAttachments)).Get("/mail/attachments/{id}", a.handleAttachment)
		})

		r.Group(func(r chi.Router) {
			r.Use(a.requireAuth)
			r.Use(a.requireAdminAccess)
			r.With(a.requirePermission(PermissionAdminOverview)).Get("/admin/overview", a.handleAdminOverview)
			r.With(a.requireSuperAdmin).Get("/admin/monitoring", a.handleResourceMonitor)
			r.With(a.requireSuperAdmin).Get("/admin/announcements", a.handleAdminAnnouncements)
			r.With(a.requireSuperAdmin).Post("/admin/announcements", a.handleAdminAnnouncements)
			r.With(a.requireAnyPermission(PermissionUsersView, PermissionMailboxesView)).Get("/admin/users", a.handleListUsers)
			r.With(a.requirePermission(PermissionUsersCreate)).Post("/admin/users", a.handleCreateUser)
			r.With(a.requirePermission(PermissionUsersUpdate), a.collectionMutationLock).Post("/admin/users/{id}", a.handleUpdateUser)
			r.With(a.requirePermission(PermissionUsersResetPassword)).Post("/admin/users/{id}/password", a.handleResetUserPassword)
			r.With(a.requirePermission(PermissionUsersResetPassword)).Post("/admin/users/{id}/two-factor/reset", a.handleAdminResetTwoFactor)
			r.With(a.requirePermission(PermissionUsersDelete), a.collectionMutationLock).Delete("/admin/users/{id}", a.handleDeleteUser)
			r.With(a.requireAnyPermission(PermissionGroupsView, PermissionUsersView)).Get("/admin/permission-limits/defaults", a.handleDefaultPermissionLimits)
			r.With(a.requireAnyPermission(PermissionGroupsView, PermissionUsersView)).Get("/admin/permissions", a.handlePermissionCatalog)
			r.With(a.requireAnyPermission(PermissionGroupsView, PermissionUsersView)).Get("/admin/permission-groups", a.handleListPermissionGroups)
			r.With(a.requirePermission(PermissionGroupsCreate)).Post("/admin/permission-groups", a.handleCreatePermissionGroup)
			r.With(a.requirePermission(PermissionGroupsUpdate)).Post("/admin/permission-groups/{id}", a.handleUpdatePermissionGroup)
			r.With(a.requirePermission(PermissionGroupsDelete)).Delete("/admin/permission-groups/{id}", a.handleDeletePermissionGroup)
			r.With(a.requireAnyPermission(PermissionDomainsView, PermissionDNSView, PermissionMailboxesView, PermissionAliasesView, PermissionSettingsView, PermissionTemplatesView)).Get("/admin/domains", a.handleListDomains)
			r.With(a.requireSuperAdmin, a.requirePermission(PermissionDomainsView)).Get("/admin/domain-collection-targets", a.handleCollectionTargets)
			r.With(a.requireSuperAdmin, a.requirePermission(PermissionDomainsView)).Get("/admin/domains/{id}/collection", a.handleGetDomainCollection)
			r.With(a.requireSuperAdmin, a.requirePermission(PermissionDomainsUpdate), a.collectionMutationLock).Post("/admin/domains/{id}/collection", a.handleSetDomainCollection)
			r.With(a.requireSuperAdmin, a.requirePermission(PermissionDomainsView)).Get("/admin/local-delivery-jobs", a.handleLocalDeliveryJobs)
			r.With(a.requirePermission(PermissionDomainsCreate)).Post("/admin/domains", a.handleCreateDomain)
			r.With(a.requirePermission(PermissionDomainsUpdate), a.collectionMutationLock).Post("/admin/domains/{id}", a.handleUpdateDomain)
			r.With(a.requirePermission(PermissionDomainsDelete), a.collectionMutationLock).Delete("/admin/domains/{id}", a.handleDeleteDomain)
			r.With(a.requireAnyPermission(PermissionMailboxesView, PermissionMessagesView)).Get("/admin/mailboxes", a.handleListMailboxes)
			r.With(a.requirePermission(PermissionMailboxesCreate)).Post("/admin/mailboxes", a.handleCreateMailbox)
			r.With(a.requirePermission(PermissionMailboxesUpdate), a.collectionMutationLock).Post("/admin/mailboxes/{id}", a.handleUpdateMailbox)
			r.With(a.requirePermission(PermissionMailboxesDelete), a.collectionMutationLock).Delete("/admin/mailboxes/{id}", a.handleDeleteMailbox)
			r.With(a.requirePermission(PermissionAliasesView)).Get("/admin/aliases", a.handleListAliases)
			r.With(a.requirePermission(PermissionAliasesCreate), a.collectionMutationLock).Post("/admin/aliases", a.handleCreateAlias)
			r.With(a.requirePermission(PermissionAliasesUpdate), a.collectionMutationLock).Post("/admin/aliases/{id}", a.handleUpdateAlias)
			r.With(a.requirePermission(PermissionAliasesDelete)).Delete("/admin/aliases/{id}", a.handleDeleteAlias)
			r.With(a.requirePermission(PermissionMessagesView)).Get("/admin/messages", a.handleAdminMessages)
			r.With(a.requirePermission(PermissionMessagesView)).Get("/admin/send-audit", a.handleAdminSendAudit)
			r.With(a.requirePermission(PermissionMessagesRead)).Get("/admin/messages/{id}", a.handleAdminMessage)
			r.With(a.requirePermission(PermissionMessagesRead)).Post("/admin/messages/{id}/remote-images", a.mailImages(a.adminImageBody))
			r.With(a.requirePermission(PermissionMessagesAttachment)).Get("/admin/attachments/{id}", a.handleAdminAttachment)
			r.With(a.requirePermission(PermissionSettingsView)).Get("/admin/settings", a.handleGetSystemSettings)
			r.With(a.requirePermission(PermissionSettingsView)).Get("/admin/settings/layouts", a.handleGetUILayouts)
			r.With(a.requireSuperAdmin).Get("/admin/settings/sender-icons", a.handleSenderIcons)
			r.With(a.requireSuperAdmin).Post("/admin/settings/sender-icons", a.handleSenderIcons)
			r.With(a.requireSuperAdmin).Get("/admin/settings/sender-icons/backfill", a.handleSenderBrandBackfill)
			r.With(a.requireSuperAdmin).Post("/admin/settings/sender-icons/backfill", a.handleSenderBrandBackfill)
			r.With(a.requireSuperAdmin).Get("/admin/settings/spam", a.handleSpamSettings)
			r.With(a.requireSuperAdmin).Post("/admin/settings/spam", a.handleSpamSettings)
			r.With(a.requireSuperAdmin).Post("/admin/settings/spam/learning", a.handleSpamLearning)
			r.With(a.requireSuperAdmin, a.requirePermission(PermissionMessagesRead)).Post("/admin/messages/{id}/spam-learn", a.handleSpamLearn)
			r.With(a.requirePermission(PermissionSettingsView)).Get("/admin/theme-market", a.handleThemeMarket)
			r.With(a.requirePermission(PermissionSettingsView)).Get("/admin/theme-market/{id}/module", a.handleMarketPreview)
			r.With(a.requireSuperAdmin).Post("/admin/theme-market/{id}/install", a.handleMarketInstall)
			r.With(a.requireSuperAdmin).Post("/admin/theme-market/check", a.handleMarketUpdates)
			r.With(a.requireSuperAdmin).Post("/admin/theme-market/sync", a.handleCatalogSync)
			r.With(a.requireSuperAdmin).Post("/admin/theme-market/remote", a.handleSetThemeRemote)
			r.With(a.requirePermission(PermissionSettingsView)).Get("/admin/react-themes", a.handleListReactThemes)
			r.With(a.requirePermission(PermissionSettingsView)).Get("/admin/react-themes/{id}", a.handlePreviewThemeModule)
			r.With(a.requireSuperAdmin).Post("/admin/react-themes", a.handleUploadReactTheme)
			r.With(a.requireSuperAdmin).Post("/admin/react-themes/releases", a.handleThemeRelease)
			r.With(a.requireSuperAdmin).Post("/admin/react-themes/github", a.handleInstallGitHubTheme)
			r.With(a.requireSuperAdmin).Post("/admin/react-themes/{id}/availability", a.handleSetThemeAvailability)
			r.With(a.requireSuperAdmin).Delete("/admin/react-themes/{id}", a.handleDeleteReactTheme)
			// Invite codes can grant permission groups, which makes creating one an
			// authorization decision rather than a settings tweak. They are therefore
			// restricted to actual super administrators: leaving them on
			// admin.settings.update would let a settings operator mint a code bound to
			// a high-privilege group and register into it.
			r.With(a.requireSuperAdmin).Get("/admin/registration-invites", a.handleListRegistrationInvites)
			r.With(a.requireSuperAdmin).Post("/admin/registration-invites", a.handleCreateRegistrationInvite)
			r.With(a.requireSuperAdmin).Delete("/admin/registration-invites/{id}", a.handleDeleteRegistrationInvite)
			r.With(a.requireSuperAdmin).Get("/admin/backups/destinations", a.handleBackupDestinations)
			r.With(a.requireSuperAdmin).Get("/admin/backups/schedules", a.handleBackupSchedules)
			r.With(a.requireSuperAdmin).Post("/admin/backups/destinations/{id}/schedule", a.handleSaveBackupSchedule)
			r.With(a.requireSuperAdmin).Post("/admin/backups/destinations/{id}/retention", a.handleSaveBackupRetention)
			r.With(a.requireSuperAdmin).Post("/admin/backups/destinations/{id}/drive/authorize", a.handleBackupDriveAuthorize)
			r.With(a.requireSuperAdmin).Get("/admin/backups/drive/client", a.handleBackupDriveClient)
			r.With(a.requireSuperAdmin).Post("/admin/backups/drive/client", a.handleBackupDriveClient)
			r.With(a.requireSuperAdmin).Get("/admin/backups/drive/oauth/callback", a.handleBackupDriveCallback)
			r.With(a.requireSuperAdmin).Post("/admin/backups/destinations", a.handleCreateBackupDestination)
			r.With(a.requireSuperAdmin).Post("/admin/backups/destinations/{id}", a.handleUpdateBackupDestination)
			r.With(a.requireSuperAdmin).Delete("/admin/backups/destinations/{id}", a.handleDeleteBackupDestination)
			r.With(a.requireSuperAdmin).Get("/admin/backups/artifacts", a.handleBackupArtifacts)
			r.With(a.requireSuperAdmin).Get("/admin/backups/capabilities", a.handleBackupCapabilities)
			r.With(a.requireSuperAdmin).Get("/admin/backups/encryption", a.handleBackupEncryption)
			r.With(a.requireSuperAdmin).Post("/admin/backups/encryption", a.handleBackupEncryption)
			r.With(a.requireSuperAdmin).Post("/admin/backups/snapshots", a.handleCreateBackupSnapshot)
			r.With(a.requireSuperAdmin).Post("/admin/backups/restores", a.handleCreateBackupRestore)
			r.With(a.requireSuperAdmin).Get("/admin/backups/maintenance/plans", a.handleBackupMaintenancePlans)
			r.With(a.requireSuperAdmin).Post("/admin/backups/maintenance/requests", a.handleCreateBackupMaintenanceRequest)
			r.With(a.requireSuperAdmin).Get("/admin/backups/maintenance/requests/{id}", a.handleBackupMaintenanceStatus)
			r.With(a.requireSuperAdmin).Post("/admin/backups/discoveries", a.handleCreateBackupDiscovery)
			r.With(a.requireSuperAdmin).Get("/admin/backups/jobs", a.handleListBackupUploads)
			r.With(a.requireSuperAdmin).Post("/admin/backups/jobs", a.handleCreateBackupUpload)
			r.With(a.requireSuperAdmin).Get("/admin/backups/jobs/{id}", a.handleGetBackupUpload)
			r.With(a.requireSuperAdmin).Get("/admin/backups/jobs/{id}/discovery", a.handleBackupDiscoveryResults)
			r.With(a.requireSuperAdmin).Post("/admin/backups/jobs/{id}/cancel", a.handleCancelBackupUpload)
			r.With(a.requireSuperAdmin).Post("/admin/backups/jobs/{id}/resume", a.handleResumeBackupUpload)
			r.With(a.requirePermission(PermissionSettingsView)).Get("/admin/maildir-sync/health", a.handleMaildirSyncHealth)
			r.With(a.requirePermission(PermissionSettingsView)).Get("/admin/delivery-queue", a.handleAdminDeliveryQueue)
			r.With(a.requirePermission(PermissionSettingsUpdate)).Post("/admin/delivery-queue/{queueType}/{id}/retry", a.handleAdminDeliveryQueueRetry)
			r.With(a.requirePermission(PermissionSettingsUpdate)).Delete("/admin/delivery-queue/{queueType}/{id}", a.handleAdminDeliveryQueueCancel)
			r.With(a.requirePermission(PermissionSettingsUpdate)).Post("/admin/settings", a.handleUpdateSystemSettings)
			r.With(a.requirePermission(PermissionSettingsUpdate)).Post("/admin/settings/branding", a.handleUpdateSiteBranding)
			r.With(a.requirePermission(PermissionSettingsUpdate)).Post("/admin/settings/layouts", a.handleUpdateUILayouts)
			r.With(a.requirePermission(PermissionSettingsUpdate)).Post("/admin/settings/favicon", a.handleUploadFavicon)
			r.With(a.requirePermission(PermissionSettingsUpdate)).Delete("/admin/settings/favicon", a.handleDeleteFavicon)
			r.With(a.requirePermission(PermissionSettingsTestSMTP)).Post("/admin/settings/test-smtp", a.handleTestSMTP)
			r.With(a.requirePermission(PermissionTemplatesView)).Get("/admin/mail-templates", a.handleListMailTemplates)
			r.With(a.requirePermission(PermissionTemplatesUpdate)).Post("/admin/mail-templates/{key}", a.handleUpdateMailTemplate)
			r.With(a.requirePermission(PermissionTemplatesReset)).Post("/admin/mail-templates/{key}/reset", a.handleResetMailTemplate)
			r.With(a.requirePermission(PermissionDNSView)).Get("/admin/domains/{id}/dns-records", a.handleDNSRecords)
			r.With(a.requirePermission(PermissionDNSCheck)).Post("/admin/domains/{id}/check-dns", a.handleDNSCheck)
		})
	})

	return r
}

func (a *App) registerOpenAPIRoutes(r chi.Router) {
	r.Use(a.requireAPIToken)
	r.With(a.requireAPITokenScope("domains:read"), a.requireAdminAccess, a.requireAnyPermission(PermissionDomainsView, PermissionDNSView, PermissionMailboxesView, PermissionAliasesView, PermissionSettingsView, PermissionTemplatesView)).Get("/domains", a.handleOpenAPIListDomains)
	r.With(a.requireAPITokenScope("domains:read"), a.requireSuperAdmin, a.requirePermission(PermissionDomainsView)).Get("/domain-collection-targets", a.handleCollectionTargets)
	r.With(a.requireAPITokenScope("domains:read"), a.requireSuperAdmin, a.requirePermission(PermissionDomainsView)).Get("/domains/{id}/collection", a.handleGetDomainCollection)
	r.With(a.requireAPITokenScope("domains:write"), a.requireSuperAdmin, a.requirePermission(PermissionDomainsUpdate), a.collectionMutationLock).Post("/domains/{id}/collection", a.handleSetDomainCollection)
	r.With(a.requireAPITokenScope("domains:read"), a.requireSuperAdmin, a.requirePermission(PermissionDomainsView)).Get("/local-delivery-jobs", a.handleLocalDeliveryJobs)
	r.With(a.requireAPITokenScope("domains:write"), a.requireAdminAccess, a.requirePermission(PermissionDomainsCreate)).Post("/domains", a.handleOpenAPICreateDomain)
	r.With(a.requireAPITokenScope("domains:read"), a.requireAdminAccess, a.requireAnyPermission(PermissionDomainsView, PermissionDNSView, PermissionMailboxesView, PermissionAliasesView, PermissionSettingsView, PermissionTemplatesView)).Get("/domains/{id}", a.handleOpenAPIGetDomain)
	r.With(a.requireAPITokenScope("domains:write"), a.requireAdminAccess, a.requirePermission(PermissionDomainsUpdate), a.collectionMutationLock).Post("/domains/{id}", a.handleOpenAPIUpdateDomain)
	r.With(a.requireAPITokenScope("domains:write"), a.requireAdminAccess, a.requirePermission(PermissionDomainsDelete), a.collectionMutationLock).Delete("/domains/{id}", a.handleOpenAPIDeleteDomain)
	r.With(a.requireAPITokenScope("dns:read"), a.requireAdminAccess, a.requirePermission(PermissionDNSView)).Get("/domains/{id}/dns-records", a.handleDNSRecords)
	r.With(a.requireAPITokenScope("dns:check"), a.requireAdminAccess, a.requirePermission(PermissionDNSCheck)).Post("/domains/{id}/dns-check", a.handleDNSCheck)
	r.With(a.requireAPITokenScope("mailboxes:read"), a.requireAdminAccess, a.requireAnyPermission(PermissionMailboxesView, PermissionMessagesView)).Get("/mailboxes", a.handleOpenAPIListMailboxes)
	r.With(a.requireAPITokenScope("mailboxes:write"), a.requireAdminAccess, a.requirePermission(PermissionMailboxesCreate)).Post("/mailboxes", a.handleOpenAPICreateMailbox)
	r.With(a.requireAPITokenScope("mailboxes:read"), a.requireAdminAccess, a.requireAnyPermission(PermissionMailboxesView, PermissionMessagesView)).Get("/mailboxes/{id}", a.handleOpenAPIGetMailbox)
	r.With(a.requireAPITokenScope("mailboxes:write"), a.requireAdminAccess, a.requirePermission(PermissionMailboxesUpdate), a.collectionMutationLock).Post("/mailboxes/{id}", a.handleOpenAPIUpdateMailbox)
	r.With(a.requireAPITokenScope("mailboxes:write"), a.requireAdminAccess, a.requirePermission(PermissionUsersResetPassword)).Post("/mailboxes/{id}/password", a.handleOpenAPIResetMailboxPassword)
	r.With(a.requireAPITokenScope("mailboxes:write"), a.requireAdminAccess, a.requirePermission(PermissionMailboxesDelete), a.collectionMutationLock).Delete("/mailboxes/{id}", a.handleOpenAPIDeleteMailbox)
	r.With(a.requireAPITokenScope("messages:send"), a.requirePermission(PermissionMailSend)).Post("/send", a.handleOpenAPISendMail)
	r.With(a.requireAPITokenScope("messages:read"), a.requirePermission(PermissionMailRead)).Get("/send", a.handleOpenAPIListSends)
	r.With(a.requireAPITokenScope("messages:read"), a.requirePermission(PermissionMailRead)).Get("/send/{id}", a.handleOpenAPISendStatus)
	r.With(a.requireAPITokenScope("messages:read"), a.requirePermission(PermissionMailRead)).Get("/send/{id}/events", a.handleOpenAPISendEvents)
	r.With(a.requireAPITokenScope("messages:manage"), a.requirePermission(PermissionMailSend)).Post("/send/{id}/retry", a.handleOpenAPIRetrySend)
	r.With(a.requireAPITokenScope("messages:manage"), a.requirePermission(PermissionMailSend)).Post("/send/{id}/cancel", a.handleOpenAPICancelSend)
	r.With(a.requireAPITokenScope("messages:read"), a.requirePermission(PermissionMailRead)).Get("/mailboxes/{id}/messages", a.handleOpenAPIMailboxMessages)
	r.With(a.requireAPITokenScope("messages:read"), a.requirePermission(PermissionMailRead)).Get("/messages/{id}", a.handleOpenAPIMessage)
	r.With(a.requireAPITokenScope("messages:read"), a.requirePermission(PermissionMailAttachments)).Get("/attachments/{id}", a.handleAttachment)
	r.With(a.requireAPITokenScope("aliases:read"), a.requireAdminAccess, a.requirePermission(PermissionAliasesView)).Get("/aliases", a.handleOpenAPIListAliases)
	r.With(a.requireAPITokenScope("aliases:write"), a.requireAdminAccess, a.requirePermission(PermissionAliasesCreate), a.collectionMutationLock).Post("/aliases", a.handleCreateAlias)
	r.With(a.requireAPITokenScope("aliases:read"), a.requireAdminAccess, a.requirePermission(PermissionAliasesView)).Get("/aliases/{id}", a.handleOpenAPIGetAlias)
	r.With(a.requireAPITokenScope("aliases:write"), a.requireAdminAccess, a.requirePermission(PermissionAliasesUpdate), a.collectionMutationLock).Post("/aliases/{id}", a.handleUpdateAlias)
	r.With(a.requireAPITokenScope("aliases:write"), a.requireAdminAccess, a.requirePermission(PermissionAliasesDelete)).Delete("/aliases/{id}", a.handleDeleteAlias)
}

// clientIPMiddleware records the client IP and rewrites RemoteAddr to match.
//
// middleware.RealIP is deprecated precisely because it trusts True-Client-IP,
// X-Real-IP and X-Forwarded-For unconditionally, so any client could dictate the
// address used for rate limiting and audit logs. Here the source is chosen from
// configuration instead:
//
//   - TrustedProxyCount > 0: take the Nth-from-right X-Forwarded-For entry, which
//     is the value the closest trusted proxy appended and a client cannot forge.
//   - otherwise: use the TCP peer address and ignore headers entirely.
//
// RemoteAddr is overwritten so existing callers keep working; new code may also
// read middleware.GetClientIP(ctx).
func (a *App) clientIPMiddleware() func(http.Handler) http.Handler {
	source := middleware.ClientIPFromRemoteAddr
	if a.cfg.TrustedProxyCount > 0 {
		source = middleware.ClientIPFromXFFTrustedProxies(a.cfg.TrustedProxyCount)
	}
	return func(next http.Handler) http.Handler {
		return source(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if ip := middleware.GetClientIP(r.Context()); ip != "" {
				r.RemoteAddr = ip
			}
			next.ServeHTTP(w, r)
		}))
	}
}

func (a *App) corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		// The localhost allowance is a development affordance: a page on the user's
		// own machine would otherwise be unable to talk to the API. In production it
		// only widens the attack surface, so it is tied to insecure-HTTP mode.
		allowed := origin != "" && origin == a.cfg.PublicBaseURL
		if !allowed && origin != "" && a.cfg.AllowInsecureHTTP {
			allowed = strings.HasPrefix(origin, "http://localhost:") || strings.HasPrefix(origin, "http://127.0.0.1:")
		}
		if allowed {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, Idempotency-Key")
			w.Header().Set("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (a *App) requireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, err := a.authenticateRequest(r)
		if err != nil {
			respondError(w, http.StatusUnauthorized, "authentication required")
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userContextKey, user)))
	})
}

func (a *App) requireAPIToken(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, scopes, err := a.authenticateAPIToken(r)
		if err != nil {
			respondError(w, http.StatusUnauthorized, "api token required")
			return
		}
		ctx := context.WithValue(r.Context(), userContextKey, user)
		ctx = context.WithValue(ctx, apiTokenScopesContextKey, scopes)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (a *App) requireAPITokenScope(scope string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			scopes, _ := r.Context().Value(apiTokenScopesContextKey).(map[string]bool)
			if !scopes["*"] && !scopes[scope] {
				respondError(w, http.StatusForbidden, "api token scope required: "+scope)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func currentUser(r *http.Request) *User {
	user, _ := r.Context().Value(userContextKey).(*User)
	return user
}

func (a *App) authenticateRequest(r *http.Request) (*User, error) {
	cookie, err := r.Cookie(a.cfg.CookieName)
	if err != nil || cookie.Value == "" {
		return nil, errors.New("no session")
	}
	row := a.db.QueryRowContext(r.Context(), `SELECT u.id,u.email,u.display_name,u.role,u.disabled,u.two_factor_enabled,u.created_at
		FROM sessions s JOIN users u ON u.id=s.user_id
		WHERE s.token_hash=? AND s.expires_at > ?`, hashToken(cookie.Value), a.now().UTC().Format(time.RFC3339Nano))
	var u User
	var disabled, twoFactorEnabled int
	var created string
	if err := row.Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role, &disabled, &twoFactorEnabled, &created); err != nil {
		return nil, err
	}
	u.Disabled = intBool(disabled)
	u.TwoFactorEnabled = intBool(twoFactorEnabled)
	u.CreatedAt = parseTime(created)
	if u.Disabled {
		return nil, errors.New("disabled")
	}
	if err := a.attachUserAuthorization(r.Context(), &u); err != nil {
		return nil, err
	}
	return &u, nil
}

func (a *App) authenticateAPIToken(r *http.Request) (*User, map[string]bool, error) {
	token := bearerToken(r)
	if token == "" {
		return nil, nil, errors.New("no api token")
	}
	nowTime := a.now().UTC()
	now := nowTime.Format(time.RFC3339Nano)
	row := a.db.QueryRowContext(r.Context(), `SELECT at.id,at.scopes_json,at.last_used_at,u.id,u.email,u.display_name,u.role,u.disabled,u.two_factor_enabled,u.created_at
		FROM api_tokens at JOIN users u ON u.id=at.user_id
		WHERE at.token_hash=? AND at.disabled=0 AND at.expires_at > ?`, hashToken(token), now)
	var tokenID, scopesJSON string
	var lastUsedAt sql.NullString
	var u User
	var disabled, twoFactorEnabled int
	var created string
	if err := row.Scan(&tokenID, &scopesJSON, &lastUsedAt, &u.ID, &u.Email, &u.DisplayName, &u.Role, &disabled, &twoFactorEnabled, &created); err != nil {
		return nil, nil, err
	}
	u.Disabled = intBool(disabled)
	u.TwoFactorEnabled = intBool(twoFactorEnabled)
	u.CreatedAt = parseTime(created)
	if u.Disabled {
		return nil, nil, errors.New("disabled")
	}
	if err := a.attachUserAuthorization(r.Context(), &u); err != nil {
		return nil, nil, err
	}
	lastUsed, lastUsedErr := time.Parse(time.RFC3339Nano, lastUsedAt.String)
	cutoff := nowTime.Add(-time.Minute)
	if !lastUsedAt.Valid || lastUsedErr != nil || lastUsed.Before(cutoff) {
		_, _ = a.db.ExecContext(r.Context(), apiTokenLastUsedUpdateSQL(a.cfg.DBDriver), now, tokenID, cutoff.Format(time.RFC3339Nano))
	}
	scopes := map[string]bool{}
	for _, scope := range jsonDecodeSlice(scopesJSON) {
		scopes[scope] = true
	}
	return &u, scopes, nil
}

func bearerToken(r *http.Request) string {
	fields := strings.Fields(strings.TrimSpace(r.Header.Get("Authorization")))
	if len(fields) != 2 || !strings.EqualFold(fields[0], "Bearer") {
		return ""
	}
	return fields[1]
}

func (a *App) userByEmail(ctx context.Context, email string) (*User, string, error) {
	row := a.db.QueryRowContext(ctx, `SELECT id,email,display_name,role,password_hash,disabled,two_factor_enabled,created_at FROM users WHERE email=?`, email)
	var u User
	var passwordHash string
	var disabled, twoFactorEnabled int
	var created string
	if err := row.Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role, &passwordHash, &disabled, &twoFactorEnabled, &created); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, "", errNotFound
		}
		return nil, "", err
	}
	u.Disabled = intBool(disabled)
	u.TwoFactorEnabled = intBool(twoFactorEnabled)
	u.CreatedAt = parseTime(created)
	if err := a.attachUserAuthorization(ctx, &u); err != nil {
		return nil, "", err
	}
	return &u, passwordHash, nil
}

func (a *App) userByID(ctx context.Context, id string) (*User, error) {
	row := a.db.QueryRowContext(ctx, `SELECT id,email,display_name,role,disabled,two_factor_enabled,created_at FROM users WHERE id=?`, id)
	var u User
	var disabled, twoFactorEnabled int
	var created string
	if err := row.Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role, &disabled, &twoFactorEnabled, &created); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errNotFound
		}
		return nil, err
	}
	u.Disabled = intBool(disabled)
	u.TwoFactorEnabled = intBool(twoFactorEnabled)
	u.CreatedAt = parseTime(created)
	if err := a.attachUserAuthorization(ctx, &u); err != nil {
		return nil, err
	}
	return &u, nil
}
