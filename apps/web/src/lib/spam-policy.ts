import type { MailMessage, SpamPolicy, User } from "@/lib/api-types"
import { uiMessage } from "@/lib/language"
import { hasPermission } from "@/lib/permissions"

export function canLearnSpam(user: User | undefined, message: MailMessage): user is User {
  return (
    user?.role === "admin" &&
    hasPermission(user, "admin.messages.read") &&
    !!message.id &&
    !!message.mailboxId &&
    !message.externalAccountId &&
    (message.folder === "Inbox" || message.folder === "Spam")
  )
}

export function spamDraft(policy: SpamPolicy) {
  return {
    threshold: String(policy.threshold),
    allow: policy.allow.join("\n"),
    block: policy.block.join("\n"),
    revision: policy.revision,
  }
}

function validEntry(entry: string) {
  const parts = entry.split("@")
  if (parts.length > 2) return false
  if (parts.length === 2) {
    const local = parts[0]
    if (local.length > 64 || !local.split(".").every((part) => /^[a-z0-9_%+-]+$/.test(part)))
      return false
  }
  const domain = parts[parts.length - 1]
  const labels = domain.split(".")
  const isIPv4 =
    labels.length === 4 &&
    labels.every((label) => /^(0|[1-9]\d{0,2})$/.test(label) && Number(label) <= 255)
  return (
    domain.length <= 253 &&
    labels.length > 1 &&
    !isIPv4 &&
    labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  )
}

function parseList(text: string) {
  const entries = new Set<string>()
  const lines = text.split("\n")
  let error
  for (const [index, line] of lines.entries()) {
    const entry = line.trim().toLowerCase()
    if (!entry) continue
    if (!validEntry(entry)) {
      error ??= uiMessage("第 {0} 行不是有效的邮箱或域名。", [index + 1])
    }
    entries.add(entry)
  }
  if (entries.size > 200) error = uiMessage("每份名单最多 200 条。")
  return { entries, error }
}

export function parseSpamDraft(draft: ReturnType<typeof spamDraft>) {
  const threshold = Number(draft.threshold)
  const allow = parseList(draft.allow)
  const block = parseList(draft.block)
  const overlap = [...allow.entries].some((value) => block.entries.has(value))
  const errors = {
    threshold:
      !/^\d+(?:\.\d{1,2})?$/.test(draft.threshold) || threshold < 1 || threshold > 100
        ? uiMessage("阈值须在 1 至 100 之间，最多两位小数。")
        : undefined,
    allow: allow.error,
    block: block.error,
    conflict: overlap ? uiMessage("同一邮箱或域名不能同时出现在两份名单中。") : undefined,
  }
  const policy: SpamPolicy = {
    threshold,
    allow: [...allow.entries],
    block: [...block.entries],
    revision: draft.revision,
  }
  return { policy, errors, valid: !Object.values(errors).some(Boolean) }
}
