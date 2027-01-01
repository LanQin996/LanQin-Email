package app

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

const defaultMaildirScanSeconds = 5

type Config struct {
	MonitoringEnabled               bool
	Addr                            string
	DBDriver                        string
	DBDSN                           string
	DBPath                          string
	DBMaxOpenConns                  int
	DBMaxIdleConns                  int
	DBConnMaxLifetimeSeconds        int
	DBConnMaxIdleTimeSeconds        int
	DBConnectTimeoutSeconds         int
	DataDir                         string
	CookieName                      string
	SessionTTLHours                 int
	AdminEmail                      string
	AdminPassword                   string
	PublicHostname                  string
	PublicBaseURL                   string
	SiteTitle                       string
	ThemePublicKeys                 string
	ThemeCatalogPublicKey           string
	ThemeMarketDisabled             bool
	SMTPHost                        string
	SMTPPort                        string
	SMTPUsername                    string
	SMTPPassword                    string
	SMTPRequireTLS                  bool
	SubmissionAddr                  string
	SubmissionTLSAddr               string
	SubmissionMaxMessageMB          int
	TLSCertFile                     string
	TLSKeyFile                      string
	MaildirRoot                     string
	LocalSpamHeaders                bool
	SpamPolicyDir                   string
	SpamLearning                    bool
	SpamLearningAuto                bool
	MaildirScanSeconds              int
	AllowInsecureHTTP               bool
	TrustedProxyCount               int
	AuthPolicySecret                string
	OpenRegistration                bool
	InviteRegistrationEnabled       bool
	TwoFactorEnabled                bool
	TurnstileEnabled                bool
	TurnstileSiteKey                string
	TurnstileSecretKey              string
	LinuxDoSSOEnabled               bool
	LinuxDoRegistrationEnabled      bool
	LinuxDoClientID                 string
	LinuxDoClientSecret             string
	LinuxDoRegistrationGroupIDs     string
	CatchAllEnabled                 bool
	MailAutoRefresh                 bool
	MailRefreshSeconds              int
	UserMailboxApplyEnabled         bool
	UserMailboxDomainIDs            string
	ReservedMailboxPrefixes         string
	ExternalIMAPEnabled             bool
	ExternalIMAPSecretKey           string
	ExternalIMAPSyncSeconds         int
	ExternalIMAPAllowPrivateHosts   bool
	ExternalIMAPGmailClientID       string
	ExternalIMAPGmailClientSecret   string
	ExternalIMAPOutlookClientID     string
	ExternalIMAPOutlookClientSecret string
	MailTranslateEnabled            bool
	MailTranslateMaxChars           int
	NotificationSecretKey           string
	BackupSecretKey                 string
	BackupArtifactDir               string
	BackupWorkspace                 string
	BackupRestoreDir                string
	BackupRecipient                 string
	BackupDriveClientID             string
	BackupDriveClientSecret         string
	BackupNetworkAllowlistJSON      string
	BackupMaintenanceSocket         string
	DeliveryWebhookSecret           string
	StatusWebhookURL                string
	StatusWebhookSecret             string
	StatusWebhookAllowPrivateHosts  bool
}

func LoadConfig() Config {
	dataDir := getenv("LANQIN_DATA_DIR", "./data")
	databaseDSN := getenv("LANQIN_DATABASE_URL", getenv("LANQIN_DB_DSN", ""))
	return Config{
		MonitoringEnabled:               getenvBool("LANQIN_MONITORING_ENABLED", true),
		Addr:                            getenv("LANQIN_ADDR", ":8080"),
		DBDriver:                        strings.ToLower(getenv("LANQIN_DB_DRIVER", databaseDriverSQLite)),
		DBDSN:                           databaseDSN,
		DBPath:                          getenv("LANQIN_DB_PATH", filepath.Join(dataDir, "lanqin.db")),
		DBMaxOpenConns:                  getenvInt("LANQIN_DB_MAX_OPEN_CONNS", 20),
		DBMaxIdleConns:                  getenvInt("LANQIN_DB_MAX_IDLE_CONNS", 10),
		DBConnMaxLifetimeSeconds:        getenvInt("LANQIN_DB_CONN_MAX_LIFETIME_SECONDS", 1800),
		DBConnMaxIdleTimeSeconds:        getenvInt("LANQIN_DB_CONN_MAX_IDLE_TIME_SECONDS", 300),
		DBConnectTimeoutSeconds:         getenvInt("LANQIN_DB_CONNECT_TIMEOUT_SECONDS", 10),
		DataDir:                         dataDir,
		CookieName:                      getenv("LANQIN_COOKIE_NAME", "lanqin_session"),
		SessionTTLHours:                 getenvInt("LANQIN_SESSION_TTL_HOURS", 24*7),
		AdminEmail:                      strings.ToLower(getenv("LANQIN_ADMIN_EMAIL", "admin@lanqin.local")),
		AdminPassword:                   getenv("LANQIN_ADMIN_PASSWORD", ""),
		PublicHostname:                  getenv("LANQIN_PUBLIC_HOSTNAME", "mail.lanqin.local"),
		PublicBaseURL:                   getenv("LANQIN_PUBLIC_BASE_URL", "http://localhost:5173"),
		SiteTitle:                       getenv("LANQIN_SITE_TITLE", "LanQin Email"),
		ThemePublicKeys:                 getenv("LANQIN_THEME_PUBLIC_KEYS", ""),
		ThemeCatalogPublicKey:           getenv("LANQIN_THEME_CATALOG_PUBLIC_KEY", ""),
		ThemeMarketDisabled:             !getenvBool("LANQIN_THEME_MARKET_ENABLED", true),
		SMTPHost:                        getenv("LANQIN_SMTP_HOST", ""),
		SMTPPort:                        getenv("LANQIN_SMTP_PORT", "25"),
		SMTPUsername:                    getenv("LANQIN_SMTP_USERNAME", ""),
		SMTPPassword:                    getenv("LANQIN_SMTP_PASSWORD", ""),
		SMTPRequireTLS:                  getenvBool("LANQIN_SMTP_REQUIRE_TLS", false),
		SubmissionAddr:                  getenv("LANQIN_SUBMISSION_ADDR", ""),
		SubmissionTLSAddr:               getenv("LANQIN_SUBMISSION_TLS_ADDR", ""),
		SubmissionMaxMessageMB:          getenvInt("LANQIN_SUBMISSION_MAX_MESSAGE_MB", 35),
		TLSCertFile:                     getenv("LANQIN_TLS_CERT_FILE", ""),
		TLSKeyFile:                      getenv("LANQIN_TLS_KEY_FILE", ""),
		MaildirRoot:                     getenv("LANQIN_MAILDIR_ROOT", ""),
		LocalSpamHeaders:                getenvBool("LANQIN_LOCAL_SPAM_HEADERS", false),
		SpamPolicyDir:                   getenv("LANQIN_SPAM_POLICY_DIR", ""),
		SpamLearning:                    getenvBool("LANQIN_SPAM_LEARNING", false),
		SpamLearningAuto:                strings.EqualFold(getenv("LANQIN_SPAM_LEARNING", ""), "auto"),
		MaildirScanSeconds:              getenvInt("LANQIN_MAILDIR_SCAN_SECONDS", defaultMaildirScanSeconds),
		AllowInsecureHTTP:               getenvBool("LANQIN_ALLOW_INSECURE_HTTP", false),
		TrustedProxyCount:               getenvInt("LANQIN_TRUSTED_PROXY_COUNT", 0),
		AuthPolicySecret:                getenv("LANQIN_AUTH_POLICY_SECRET", ""),
		OpenRegistration:                getenvBool("LANQIN_OPEN_REGISTRATION", false),
		InviteRegistrationEnabled:       false,
		TwoFactorEnabled:                getenvBool("LANQIN_TWO_FACTOR_ENABLED", false),
		TurnstileEnabled:                getenvBool("LANQIN_TURNSTILE_ENABLED", false),
		TurnstileSiteKey:                getenv("LANQIN_TURNSTILE_SITE_KEY", ""),
		TurnstileSecretKey:              getenv("LANQIN_TURNSTILE_SECRET_KEY", ""),
		LinuxDoSSOEnabled:               false,
		LinuxDoRegistrationEnabled:      false,
		LinuxDoClientID:                 "",
		LinuxDoClientSecret:             "",
		LinuxDoRegistrationGroupIDs:     getenv("LANQIN_LINUXDO_REGISTRATION_GROUP_IDS", ""),
		CatchAllEnabled:                 getenvBool("LANQIN_CATCH_ALL_ENABLED", false),
		MailAutoRefresh:                 getenvBool("LANQIN_MAIL_AUTO_REFRESH", true),
		MailRefreshSeconds:              getenvInt("LANQIN_MAIL_REFRESH_SECONDS", 30),
		UserMailboxApplyEnabled:         getenvBool("LANQIN_USER_MAILBOX_APPLY_ENABLED", false),
		UserMailboxDomainIDs:            getenv("LANQIN_USER_MAILBOX_DOMAIN_IDS", ""),
		ReservedMailboxPrefixes:         getenv("LANQIN_RESERVED_MAILBOX_PREFIXES", "admin,postmaster,abuse,hostmaster,webmaster,root,security,noreply,no-reply,mailer-daemon"),
		ExternalIMAPEnabled:             getenvBool("LANQIN_EXTERNAL_IMAP_ENABLED", false),
		ExternalIMAPSecretKey:           getenv("LANQIN_EXTERNAL_IMAP_SECRET_KEY", ""),
		ExternalIMAPSyncSeconds:         getenvInt("LANQIN_EXTERNAL_IMAP_SYNC_SECONDS", 300),
		ExternalIMAPAllowPrivateHosts:   getenvBool("LANQIN_EXTERNAL_IMAP_ALLOW_PRIVATE_HOSTS", false),
		ExternalIMAPGmailClientID:       getenv("LANQIN_EXTERNAL_IMAP_GMAIL_CLIENT_ID", ""),
		ExternalIMAPGmailClientSecret:   getenv("LANQIN_EXTERNAL_IMAP_GMAIL_CLIENT_SECRET", ""),
		ExternalIMAPOutlookClientID:     getenv("LANQIN_EXTERNAL_IMAP_OUTLOOK_CLIENT_ID", ""),
		ExternalIMAPOutlookClientSecret: getenv("LANQIN_EXTERNAL_IMAP_OUTLOOK_CLIENT_SECRET", ""),
		MailTranslateEnabled:            getenvBool("LANQIN_MAIL_TRANSLATE_ENABLED", true),
		MailTranslateMaxChars:           getenvInt("LANQIN_MAIL_TRANSLATE_MAX_CHARS", 8000),
		NotificationSecretKey:           getenv("LANQIN_NOTIFICATION_SECRET_KEY", ""),
		BackupSecretKey:                 getenv("LANQIN_BACKUP_SECRET_KEY", ""),
		BackupArtifactDir:               getenv("LANQIN_BACKUP_ARTIFACT_DIR", ""),
		BackupWorkspace:                 getenv("LANQIN_BACKUP_WORKSPACE", ""),
		BackupRestoreDir:                getenv("LANQIN_BACKUP_RESTORE_DIR", ""),
		BackupRecipient:                 getenv("LANQIN_BACKUP_RECIPIENT", ""),
		BackupDriveClientID:             getenv("LANQIN_BACKUP_DRIVE_CLIENT_ID", ""),
		BackupDriveClientSecret:         getenv("LANQIN_BACKUP_DRIVE_CLIENT_SECRET", ""),
		BackupNetworkAllowlistJSON:      getenv("LANQIN_BACKUP_NETWORK_ALLOWLIST_JSON", ""),
		BackupMaintenanceSocket:         getenv("LANQIN_BACKUP_MAINTENANCE_SOCKET", ""),
		DeliveryWebhookSecret:           getenv("LANQIN_DELIVERY_WEBHOOK_SECRET", ""),
		StatusWebhookURL:                getenv("LANQIN_STATUS_WEBHOOK_URL", ""),
		StatusWebhookSecret:             getenv("LANQIN_STATUS_WEBHOOK_SECRET", ""),
		StatusWebhookAllowPrivateHosts:  getenvBool("LANQIN_STATUS_WEBHOOK_ALLOW_PRIVATE_HOSTS", false),
	}
}

func getenv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getenvBool(key string, fallback bool) bool {
	v := strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	if v == "" {
		return fallback
	}
	return v == "1" || v == "true" || v == "yes" || v == "on"
}

func getenvInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	var n int
	_, err := fmt.Sscanf(v, "%d", &n)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}
