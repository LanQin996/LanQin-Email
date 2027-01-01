import * as React from "react"
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RefreshCcw } from "lucide-react"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { api, type SpamClass, type SpamLearningSettings, type SpamSettings } from "@/lib/api"
import { uiText, useLanguage } from "@/lib/language"
import { parseSpamDraft, spamDraft } from "@/lib/spam-policy"
import { ApiError, errorMessage } from "@/lib/ui-errors"

const spamKey = (userId: string) => ["admin", "spam-settings", userId] as const
const learningCacheMs = 60_000

function learningAvailable(data: SpamLearningSettings) {
  return data.learningAvailable === true && typeof data.learningEnabled === "boolean"
}

function useSpamSettings(userId: string, view: "panel" | "learning") {
  const forLearning = view === "learning"
  return useQuery({
    queryKey: spamKey(userId),
    // Details share the inventory request even when the previous dialog closes mid-flight.
    queryFn: (context) => api.spamSettings(forLearning ? undefined : context.signal),
    retry: false,
    staleTime: forLearning ? learningCacheMs : 0,
    gcTime: learningCacheMs,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

function policyError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 400) return "反垃圾策略无效，请检查评分阈值和名单。"
    if (error.status === 503) return "反垃圾策略尚未接入，当前为只读模式。"
  }
  return errorMessage(error)
}

export function SpamSettingsPanel({ userId }: { userId: string }) {
  const [language] = useLanguage()
  const query = useSpamSettings(userId, "panel")
  const qc = useQueryClient()
  const key = spamKey(userId)
  const learningKey = [...key, "learning"]
  const switching = useIsMutating({ mutationKey: learningKey }) > 0
  // Keep the revision from the first edit, even if a stats refresh returns newer settings.
  const [edits, setEdits] = React.useState<ReturnType<typeof spamDraft>>()
  const save = useMutation({
    mutationKey: [...key, "policy"],
    mutationFn: api.updateSpamSettings,
    retry: false,
    onSuccess(data) {
      qc.setQueryData(key, data)
      setEdits(undefined)
    },
  })

  async function updateLearningCache({ learningAvailable, learningEnabled }: SpamLearningSettings) {
    // A panel reopened during the POST may still be fetching the old state.
    await qc.cancelQueries({ queryKey: key })
    qc.setQueryData<SpamSettings>(key, (current) =>
      current ? { ...current, learningAvailable, learningEnabled } : current
    )
  }

  const toggle = useMutation({
    mutationKey: learningKey,
    mutationFn: api.updateSpamLearning,
    retry: false,
    onSuccess: updateLearningCache,
    onError(error, requested) {
      // A failed disable (e.g. read-only storage) must never look successful.
      if (requested && error instanceof ApiError && error.status === 503)
        return updateLearningCache({ learningAvailable: false, learningEnabled: false })
    },
  })

  async function refresh(discard = false) {
    const result = await query.refetch()
    if (result.isSuccess) {
      toggle.reset()
      if (discard) setEdits(undefined)
      if (discard || !edits || (save.error instanceof ApiError && save.error.status === 503))
        save.reset()
    }
  }

  const data = query.data
  if (!data) {
    return query.isError ? (
      <div role="alert" className="flex flex-wrap items-center gap-3">
        {uiText(policyError(query.error))}
        <Button variant="outline" onClick={() => void refresh()}>
          {uiText("重试")}
        </Button>
      </div>
    ) : (
      <p role="status">{uiText("加载中...")}</p>
    )
  }

  const draft = edits ?? spamDraft(data.policy)
  const { policy, errors, valid } = parseSpamDraft(draft)
  const conflict =
    draft.revision !== data.policy.revision ||
    (save.error instanceof ApiError && save.error.status === 409)
  const readOnly =
    !data.policyEnabled || (save.error instanceof ApiError && save.error.status === 503)
  const busy = query.isFetching || save.isPending
  const disabled = busy || readOnly || conflict || query.isError
  const available = learningAvailable(data)
  const enabled = available && data.learningEnabled
  const learningStatus = !available ? "不可用" : enabled ? "已启用" : "未启用"
  const switchDisabled = !available || switching || busy || query.isError
  const stats = [
    ["收件箱", data.stats.inbox],
    ["垃圾邮件", data.stats.spam],
    ["未读垃圾邮件", data.stats.unreadSpam],
  ] as const

  function edit(field: "threshold" | "allow" | "block", value: string) {
    save.reset()
    setEdits({ ...draft, [field]: value })
  }

  return (
    <div className="space-y-4" data-lanqin-i18n-ignore>
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle>{uiText("本地邮箱存量")}</CardTitle>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || switching}
            onClick={() => void refresh()}
          >
            <RefreshCcw aria-hidden className={query.isFetching ? "animate-spin" : ""} />
            {query.isFetching ? uiText("刷新中...") : uiText("刷新")}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-3 sm:grid-cols-3" aria-live="polite">
            {stats.map(([label, count]) => (
              <div
                key={label}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-4 sm:block"
              >
                <dt className="text-sm text-muted-foreground">{uiText(label)}</dt>
                <dd className="text-2xl font-semibold tabular-nums sm:mt-2">
                  {count.toLocaleString(language)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-sm">
            {uiText("仅统计已注册本地邮箱的当前邮件，不含外部 IMAP，不代表历史命中次数。")}
          </p>
          {query.isError && (
            <p role="alert" className="text-sm text-destructive">
              {uiText(policyError(query.error))}
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle>{uiText("反垃圾策略")}</CardTitle>
          <Badge variant="secondary">{uiText(readOnly ? "只读" : "仅对新入站邮件生效")}</Badge>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault()
              if (edits && valid && !disabled && !qc.isMutating({ mutationKey: key }))
                save.mutate(policy)
            }}
          >
            {readOnly && (
              <p role="status" className="rounded-md border p-3 text-sm">
                {uiText("反垃圾策略尚未接入，当前为只读模式。")}
              </p>
            )}
            <div className="space-y-2">
              <Label htmlFor="spam-threshold">
                {uiText("垃圾邮件评分阈值（1–100，最多两位小数）")}
              </Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id="spam-threshold"
                  className="w-32"
                  type="number"
                  inputMode="decimal"
                  min={1}
                  max={100}
                  step={0.01}
                  readOnly={disabled}
                  value={draft.threshold}
                  aria-invalid={!!errors.threshold}
                  aria-describedby={errors.threshold ? "spam-threshold-error" : undefined}
                  onChange={(event) => edit("threshold", event.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled || draft.threshold === "6"}
                  onClick={() => edit("threshold", "6")}
                >
                  {uiText("恢复默认值 6")}
                </Button>
              </div>
              {errors.threshold && (
                <p role="alert" id="spam-threshold-error" className="text-sm text-destructive">
                  {uiText(errors.threshold)}
                </p>
              )}
            </div>
            <div className="space-y-3">
              <p id="spam-list-format" className="text-sm">
                {uiText(
                  "每行一个完整邮箱或域名，每份名单最多 200 条。域名不加 @，不支持通配符。保存时自动去重。"
                )}
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                {(["allow", "block"] as const).map((key) => (
                  <div key={key} className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label htmlFor={`spam-${key}`}>
                        {uiText(key === "allow" ? "白名单（须通过 DMARC）" : "黑名单（优先匹配）")}
                      </Label>
                      <span className="text-sm tabular-nums text-muted-foreground">
                        {policy[key].length} / 200
                      </span>
                    </div>
                    <Textarea
                      id={`spam-${key}`}
                      rows={7}
                      className="font-mono"
                      readOnly={disabled}
                      value={draft[key]}
                      spellCheck={false}
                      autoCapitalize="none"
                      autoComplete="off"
                      placeholder={"user@example.com\nexample.org"}
                      aria-invalid={!!errors[key] || !!errors.conflict}
                      aria-describedby={`spam-list-format spam-${key}-error spam-conflict`}
                      onChange={(event) => edit(key, event.target.value)}
                    />
                    <div id={`spam-${key}-error`} role="alert" className="text-sm text-destructive">
                      {errors[key] && uiText(errors[key])}
                    </div>
                  </div>
                ))}
              </div>
              <div id="spam-conflict" role="alert" className="text-sm text-destructive">
                {errors.conflict && uiText(errors.conflict)}
              </div>
            </div>
            {conflict ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
                {uiText("策略已被其他管理员修改。本页更改尚未保存，请先复制需要保留的内容。")}
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || switching}
                  onClick={() => void refresh(true)}
                >
                  {uiText("放弃更改并重新加载")}
                </Button>
              </div>
            ) : (
              !readOnly && (
                <div className="flex flex-wrap items-center justify-end gap-3">
                  {save.isError && (
                    <p role="alert" className="text-sm text-destructive">
                      {uiText(policyError(save.error))}
                    </p>
                  )}
                  {save.isSuccess && (
                    <p role="status" className="text-sm">
                      {uiText("反垃圾策略已保存。")}
                    </p>
                  )}
                  <Button type="submit" disabled={disabled || switching || !valid || !edits}>
                    {uiText(save.isPending ? "保存中..." : "保存更改")}
                  </Button>
                </div>
              )
            )}
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle>{uiText("贝叶斯学习")}</CardTitle>
          <Badge variant="secondary" role="status">
            {uiText(switching ? "保存中..." : learningStatus)}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-3 break-words text-sm">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="spam-learning">{uiText("手动贝叶斯学习")}</Label>
            <Switch
              id="spam-learning"
              checked={enabled}
              disabled={switchDisabled}
              aria-busy={switching}
              aria-describedby="spam-learning-info"
              onCheckedChange={(next) => {
                if (!switchDisabled && next !== enabled && !qc.isMutating({ mutationKey: key }))
                  toggle.mutate(next)
              }}
            />
          </div>
          <p id="spam-learning-info">
            {uiText(
              available
                ? "切换后立即保存。关闭仅暂停手动学习，不会清空模型或更改已有评分。"
                : "手动学习不可用。Debian 单容器默认使用 LANQIN_SPAM_LEARNING=auto，初始关闭，可在此开启。设为 false 时强制禁用。分离部署暂不支持。"
            )}
          </p>
          {enabled && (
            <p>
              {uiText(
                "在「全部邮件」中打开已注册本地邮箱收件箱或垃圾箱中的邮件，即可手动学习。学习不会移动邮件。"
              )}
            </p>
          )}
          {toggle.isError && (
            <p role="alert" className="text-destructive">
              {uiText(learningError(toggle.error))}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function learningError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 422) return "此邮件不适用于贝叶斯学习，或已经学习过。"
    if (error.status === 503) return "贝叶斯学习服务暂不可用。"
  }
  return errorMessage(error)
}

export function SpamLearning({ userId, messageId }: { userId: string; messageId: string }) {
  useLanguage()
  const settings = useSpamSettings(userId, "learning")
  const [choice, setChoice] = React.useState<SpamClass>()
  const learn = useMutation({
    mutationFn: (classification: SpamClass) => api.learnSpam(messageId, classification),
    retry: false,
    onSuccess: () => setChoice(undefined),
  })
  if (
    settings.isFetching ||
    !settings.isSuccess ||
    !learningAvailable(settings.data) ||
    !settings.data.learningEnabled
  )
    return null

  return (
    <div className="flex flex-wrap items-center gap-2" data-lanqin-i18n-ignore>
      {(["spam", "ham"] as const).map((classification) => (
        <Button
          type="button"
          size="sm"
          variant="outline"
          key={classification}
          disabled={learn.isPending}
          onClick={() => {
            learn.reset()
            setChoice(classification)
          }}
        >
          {uiText(classification === "spam" ? "学习为垃圾邮件" : "学习为正常邮件")}
        </Button>
      ))}
      {learn.isSuccess && (
        <p role="status" className="text-sm">
          {uiText(learn.variables === "spam" ? "已学习为垃圾邮件。" : "已学习为正常邮件。")}
        </p>
      )}
      <ConfirmDialog
        open={!!choice}
        title={choice === "spam" ? "确认学习为垃圾邮件？" : "确认学习为正常邮件？"}
        description="这会训练贝叶斯分类器，不会移动这封邮件。"
        confirmText={choice === "spam" ? "学习为垃圾邮件" : "学习为正常邮件"}
        pending={learn.isPending}
        error={learn.isError ? learningError(learn.error) : undefined}
        onOpenChange={(open) => {
          if (!open && !learn.isPending) setChoice(undefined)
        }}
        onConfirm={() => {
          if (choice && !learn.isPending) learn.mutate(choice)
        }}
      />
    </div>
  )
}
