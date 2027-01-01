package app

import (
	"bytes"
	"context"
	"errors"
	"net"
	"net/mail"
	"net/textproto"
	"regexp"
	"strings"
	"time"

	"github.com/emersion/go-msgauth/dkim"
)

// No suffix matching: a shared mailbox provider, a tenant subdomain or a
// lookalike domain must not acquire the corporate mark.
func senderBrandForDomain(domain string) string {
	switch domain {
	case "github.com", "notifications.github.com":
		return "github"
	case "google.com", "accounts.google.com", "mail.google.com", "googleplay.com":
		return "google"
	case "apple.com", "id.apple.com", "email.apple.com", "appleid.apple.com", "itunes.apple.com":
		return "apple"
	case "microsoft.com", "accountprotection.microsoft.com", "email.microsoft.com", "microsoftonline.com":
		return "microsoft"
	case "cloudflare.com", "notify.cloudflare.com", "email.cloudflare.com":
		return "cloudflare"
	case "openai.com", "mail.openai.com", "email.openai.com", "tm.openai.com", "chatgpt.com":
		return "openai"
	case "steampowered.com", "store.steampowered.com", "steamcommunity.com":
		return "steam"
	case "paypal.com", "mail.paypal.com", "paypal.com.cn":
		return "paypal"
	case "gitlab.com":
		return "gitlab"
	case "discord.com", "mail.discord.com":
		return "discord"
	case "adobe.com", "mail.adobe.com", "adobemail.com":
		return "adobe"
	case "figma.com", "mail.figma.com":
		return "figma"
	case "notion.so", "notion.com", "mail.notion.so":
		return "notion"
	case "aliyun-inc.com", "alibabacloud.com", "service.aliyun.com", "notice.aliyun.com":
		return "alibabacloud"
	case "alipay.com", "mail.alipay.com":
		return "alipay"
	case "baidu.com", "passport.baidu.com":
		return "baidu"
	case "bilibili.com", "account.bilibili.com", "mail.bilibili.com":
		return "bilibili"
	case "huawei.com", "huaweiid.com", "mail.huawei.com":
		return "huawei"
	case "weibo.com", "mail.weibo.com":
		return "sinaweibo"
	case "taobao.com", "mail.taobao.com":
		return "taobao"
	case "wechat.com", "weixin.qq.com":
		return "wechat"
	case "xiaomi.com", "account.xiaomi.com", "account.mi.com":
		return "xiaomi"
	case "zhihu.com", "mail.zhihu.com":
		return "zhihu"
	}
	return ""
}

func senderBrandForAddress(address string) string {
	local, domain, ok := strings.Cut(address, "@")
	if !ok || local == "" || len(address) > 254 || strings.ContainsAny(local, " <>\t\r\n") {
		return ""
	}
	return senderBrandForDomain(strings.ToLower(domain))
}

// auth_dkim is also populated from untrusted headers. This reserved status
// cannot come from firstAuthStatus or normalizeAuthStatus. Keep the public
// authentication.dkim vocabulary unchanged and expose only an icon key.
const verifiedBrandPrefix = "pass:aligned:"

// Keep the proof bound to this exact domain, within the existing VARCHAR(32).
// The internal key is never used as an icon URL or sent to the browser.
func domainBrandKey(domain string) string {
	return "d-" + hashToken(domain)[:17]
}

func verifiedSenderBrand(from, result string) string {
	brand, ok := strings.CutPrefix(result, verifiedBrandPrefix)
	if !ok || brand == "" {
		return ""
	}
	if brand == senderBrandForAddress(from) {
		return brand
	}
	if domain := iconSenderDomain(from); domain != "" && brand == domainBrandKey(domain) {
		return brand
	}
	return ""
}

func (msg *MailMessage) setVerifiedSender(key string) {
	if key == "" {
		return
	}
	msg.verifiedDomain = iconSenderDomain(msg.From)
	if !strings.HasPrefix(key, "d-") {
		msg.SenderBrand = key
	}
}

var selectorPattern = regexp.MustCompile(`^[a-z0-9_-]{1,63}(\.[a-z0-9_-]{1,63}){0,2}$`)
var brandVerificationSlots = make(chan struct{}, 4)

type brandBudgetKey struct{}

// Imports are sequential. Bound the cumulative time spent on this optional
// feature, even if every message in a large batch triggers a DNS timeout.
func withBrandBudget(ctx context.Context) context.Context {
	remaining := 2 * time.Second
	return context.WithValue(ctx, brandBudgetKey{}, &remaining)
}

// Never fetch logos or keys while listing mail. Only verify bounded messages
// when the original bytes are already available. Failures never reject mail.
func (a *App) verifySenderBrand(ctx context.Context, raw []byte, from string) string {
	if remaining, ok := ctx.Value(brandBudgetKey{}).(*time.Duration); ok {
		if *remaining <= 0 {
			return ""
		}
		start := time.Now()
		defer func() { *remaining -= time.Since(start) }()
	}
	domain := iconSenderDomain(from)
	if domain == "" || len(raw) > 8<<20 {
		return ""
	}
	var cfg senderIconSettings
	if senderBrandForDomain(domain) == "" {
		if !bytes.Contains(bytes.ToLower(raw[:min(len(raw), 65536)]), []byte("dkim-signature:")) {
			return ""
		}
		var err error
		cfg, err = a.readSenderIcons(ctx)
		if err != nil || !cfg.Policy.Enabled || (!cfg.canFetch(domain) && cfg.Custom[domain].Name == "") {
			return ""
		}
	}
	key := verifySenderBrandWithLookup(ctx, raw, from, net.DefaultResolver.LookupTXT)
	if key != "" && cfg.canFetch(domain) {
		a.senderIcons.icon(domain, cfg, a.now())
	}
	return key
}

func verifySenderBrandWithLookup(ctx context.Context, raw []byte, from string, lookup func(context.Context, string) ([]string, error)) string {
	domain := iconSenderDomain(from)
	if domain == "" || len(raw) > 8<<20 || ctx.Err() != nil {
		return ""
	}
	brand := senderBrandForDomain(domain)
	if brand == "" {
		brand = domainBrandKey(domain)
	}
	select {
	case brandVerificationSlots <- struct{}{}:
		defer func() { <-brandVerificationSlots }()
	default:
		return ""
	}
	msg, err := mail.ReadMessage(bytes.NewReader(raw))
	if err != nil {
		return ""
	}
	headers := textproto.MIMEHeader(msg.Header)
	if len(headers.Values("From")) != 1 || len(headers.Values("Subject")) != 1 || headers.Get("DKIM-Signature") == "" {
		return ""
	}
	addr, err := mail.ParseAddress(msg.Header.Get("From"))
	if err != nil || !strings.EqualFold(addr.Address, from) {
		return ""
	}
	// Accept the exact sender domain or its explicitly listed corporate parent.
	aligned := func(signer string) bool {
		return domain == signer || (senderBrandForDomain(signer) == brand && strings.HasSuffix(domain, "."+signer))
	}
	ctx, cancel := context.WithTimeout(ctx, 800*time.Millisecond)
	defer cancel()
	results, err := dkim.VerifyWithOptions(bytes.NewReader(raw), &dkim.VerifyOptions{
		MaxVerifications: 3,
		LookupTXT: func(name string) ([]string, error) {
			selector, signer, ok := strings.Cut(strings.ToLower(name), "._domainkey.")
			if !ok || !aligned(signer) || !selectorPattern.MatchString(selector) {
				return nil, errors.New("not a brand signing domain")
			}
			return lookup(ctx, strings.ToLower(name)+".")
		},
	})
	if err != nil || ctx.Err() != nil {
		return ""
	}
	for _, result := range results {
		if result.Err == nil && aligned(strings.ToLower(result.Domain)) {
			for _, key := range result.HeaderKeys {
				if strings.EqualFold(key, "Subject") {
					return brand
				}
			}
		}
	}
	return ""
}
