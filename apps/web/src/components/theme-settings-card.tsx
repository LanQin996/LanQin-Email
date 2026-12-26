import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { api, type PublicSettings } from "@/lib/api"
import { uiText, useLanguage } from "@/lib/language"
import { adminThemeKey } from "@/lib/site-theme"
import { themePackageApi, themePackagesKey } from "@/lib/theme-packages"
import { DEFAULT_THEME_ID, resolveThemeId, themes } from "@/themes/registry"
import { LayoutSettingsCard } from "./layout-settings-card"
import { LayoutPreviewDialog } from "./layout-preview-dialog"
import { resolveLayout } from "@/themes/layouts/catalog"
import { ThemePackagesCard } from "./theme-packages-card"

const publicSettingsKey = ["public-settings"] as const

export function ThemeSettingsCard({ canUpdate }: { canUpdate: boolean }) {
  const packages = useQuery({
    queryKey: themePackagesKey,
    queryFn: themePackageApi.list,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  })
  return (
    <div className="space-y-4">
      <LayoutSettingsCard canUpdate={canUpdate} packages={packages} />
      <ColorThemeSettingsCard canUpdate={canUpdate} />
      <ThemePackagesCard canUpdate={canUpdate} query={packages} />
    </div>
  )
}

function ColorThemeSettingsCard({ canUpdate }: { canUpdate: boolean }) {
  useLanguage()
  const client = useQueryClient()
  const current = useQuery({ queryKey: adminThemeKey, queryFn: api.uiTheme })
  const [selection, setSelection] = React.useState<string>()
  const [preview, setPreview] = React.useState<HTMLElement>()
  const update = useMutation({
    mutationFn: api.setUITheme,
    onSuccess: (theme) => {
      client.setQueryData(adminThemeKey, theme)
      client.setQueryData<PublicSettings>(publicSettingsKey, (settings) =>
        settings ? { ...settings, themeId: theme.themeId } : undefined
      )
      void client.invalidateQueries({ queryKey: publicSettingsKey })
      setSelection(undefined)
    },
  })

  const savedTheme = current.data?.themeId
  const active = resolveThemeId(savedTheme, themes)
  const selected = selection ?? active
  const disabled = !canUpdate || !current.isSuccess || update.isPending

  function selectTheme(id: string) {
    update.reset()
    setSelection(id)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{uiText("全站基础配色")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {current.isPending && <p role="status">{uiText("正在加载主题设置")}</p>}
        {current.isError && (
          <div className="space-y-2">
            <p role="alert">{uiText("无法加载主题设置")}</p>
            <Button type="button" variant="outline" onClick={() => void current.refetch()}>
              {uiText("重试")}
            </Button>
          </div>
        )}
        {current.isSuccess && (
          <>
            {savedTheme !== active && (
              <p role="status">{uiText("当前主题未安装，已回退到经典主题")}</p>
            )}
            <div className="space-y-2">
              <Label htmlFor="site-theme-select">{uiText("主题包未指定的颜色使用此配色")}</Label>
              <Select value={selected} onValueChange={selectTheme} disabled={disabled}>
                <SelectTrigger id="site-theme-select" className="max-w-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {themes.map((theme) => (
                    <SelectItem key={theme.id} value={theme.id}>
                      <span data-lanqin-i18n-ignore>{uiText(theme.name)}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                onClick={(event) => setPreview(event.currentTarget)}
              >
                {uiText("预览基础配色")}
              </Button>
              {preview && (
                <LayoutPreviewDialog
                  surface="front"
                  id={resolveLayout(
                    client.getQueryData<PublicSettings>(publicSettingsKey)?.frontLayoutId,
                    "front"
                  )}
                  paletteId={selected}
                  focusReturn={preview}
                  onClose={() => setPreview(undefined)}
                />
              )}
            </div>
            {canUpdate ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={disabled || selected === savedTheme}
                  onClick={() => update.mutate(selected)}
                >
                  {update.isPending ? uiText("保存中...") : uiText("保存配色")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled || savedTheme === DEFAULT_THEME_ID}
                  onClick={() => update.mutate(DEFAULT_THEME_ID)}
                >
                  {uiText("恢复经典配色")}
                </Button>
              </div>
            ) : (
              <p>{uiText("你没有修改主题的权限")}</p>
            )}
            {update.isSuccess && <p role="status">{uiText("主题设置已保存")}</p>}
          </>
        )}
        {update.isError && <p role="alert">{uiText("无法保存主题设置")}</p>}
      </CardContent>
    </Card>
  )
}
