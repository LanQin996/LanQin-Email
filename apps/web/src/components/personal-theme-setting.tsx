import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { uiText, useLanguage } from "@/lib/language"
import {
  isBundle,
  isPersonalBuiltIn,
  personalThemeQuery,
  savePersonalTheme,
  selectableThemesQuery,
} from "@/lib/react-themes"
import { layoutCatalog, themeName } from "@/themes/layouts/catalog"

const followSite = "site"

export function PersonalThemeSetting({ userId }: { userId: string }) {
  const [language] = useLanguage()
  const client = useQueryClient()
  const preference = useQuery(personalThemeQuery(userId))
  const themes = useQuery(selectableThemesQuery(userId))
  const [draft, setDraft] = useState<string>()
  const save = useMutation({
    mutationFn: savePersonalTheme,
    onSuccess: async (saved) => {
      const { queryKey } = personalThemeQuery(userId)
      await client.cancelQueries({ queryKey })
      client.setQueryData(queryKey, saved)
      setDraft(undefined)
    },
    onError: () => {
      void themes.refetch()
      void preference.refetch()
    },
  })
  const choices = [
    ...layoutCatalog.filter((item) => isPersonalBuiltIn(item.id)),
    ...(themes.isSuccess ? themes.data.items : []).filter(
      (item) => isBundle(item.id) && item.surfaces.includes("front")
    ),
  ]
  const saved = preference.data?.themeId || followSite
  const value = draft ?? saved
  const unavailable = value !== followSite && !choices.some((item) => item.id === value)
  const loading = preference.isPending || themes.isPending

  return (
    <div className="min-w-0 space-y-2" data-lanqin-i18n-ignore>
      <Label htmlFor="personal-theme">{uiText("邮箱主题")}</Label>
      <div className="flex flex-wrap gap-2">
        <Select
          value={value}
          disabled={!preference.isSuccess || save.isPending}
          onValueChange={(id) => {
            save.reset()
            setDraft(id)
          }}
        >
          <SelectTrigger id="personal-theme" className="min-w-0 flex-[1_1_12rem]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent data-lanqin-i18n-ignore className="max-w-[calc(100vw-2rem)]">
            <SelectItem value={followSite}>{uiText("跟随站点默认")}</SelectItem>
            {choices.map((item) => (
              <SelectItem key={item.id} value={item.id} className="break-all">
                {themeName(item.name, language)}
                {isBundle(item.id) && ` · ${item.version} · ${item.id.slice(4, 10)}`}
              </SelectItem>
            ))}
            {unavailable && (
              <SelectItem value={value} disabled>
                {loading ? uiText("正在加载主题设置") : uiText("主题不可用")}
              </SelectItem>
            )}
          </SelectContent>
        </Select>
        <Button
          type="button"
          disabled={!preference.isSuccess || unavailable || value === saved || save.isPending}
          onClick={() => save.mutate(value === followSite ? "" : value)}
        >
          {save.isPending ? uiText("保存中...") : uiText("保存主题")}
        </Button>
      </div>
      {loading && <p role="status">{uiText("正在加载主题设置")}</p>}
      {(preference.isError || themes.isError) && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert">{uiText("无法加载主题设置")}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={save.isPending}
            onClick={() => {
              void preference.refetch()
              void themes.refetch()
            }}
          >
            {uiText("重试")}
          </Button>
        </div>
      )}
      {save.isError && <p role="alert">{uiText("无法保存主题设置")}</p>}
      {save.isSuccess && <p role="status">{uiText("主题已保存，重新加载页面后生效")}</p>}
    </div>
  )
}
