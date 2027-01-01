import { ShieldAlert } from "lucide-react"
import { blockRemoteMailContent } from "@/components/mail-content"
import { Button } from "@/components/ui/button"
import { uiText, useLanguage } from "@/lib/language"
import type { MailMessage } from "@/lib/api-types"

export function MailRisk({
  message,
  onRestore,
  restoring,
}: {
  message: MailMessage
  onRestore?: () => void
  restoring?: boolean
}) {
  const [language] = useLanguage()
  const spam = message.spamFolder || message.folder === "Spam"
  const score = message.spamScore
  if (!blockRemoteMailContent(message)) return null
  const label = score !== undefined && score >= 15 ? "高风险邮件" : spam ? "垃圾邮件" : "可疑邮件"
  return (
    <div
      role="status"
      data-lanqin-i18n-ignore
      className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 p-3 text-sm"
    >
      <ShieldAlert aria-hidden className="size-5 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <strong>{uiText(label, undefined, language)}</strong>
          {score !== undefined && (
            <span className="text-muted-foreground tabular-nums">
              {uiText("垃圾邮件评分：{0}", [score.toFixed(2)], language)}
            </span>
          )}
        </div>
        <div>{uiText("默认阻止远程图片，请谨慎打开链接和附件。", undefined, language)}</div>
      </div>
      {spam && message.folder === "Spam" && !message.externalAccountId && onRestore && (
        <Button variant="outline" size="sm" type="button" disabled={restoring} onClick={onRestore}>
          {uiText("不是垃圾邮件", undefined, language)}
        </Button>
      )}
    </div>
  )
}
