import * as React from "react"
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query"
import { Columns2, LayoutPanelTop, PanelLeft } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { ThemePackageCatalog } from "@/lib/theme-packages"
import { api, type PublicSettings, type UILayoutSettings } from "@/lib/api"
import { uiText, useLanguage } from "@/lib/language"
import {
  activeAdminLayoutKey,
  managedLayoutsKey,
  publicLayoutKey,
  useTemplateLayout,
} from "@/lib/template-layout"
import {
  CLASSIC_LAYOUT,
  layoutCatalog,
  resolveLayout,
  supportsLayout,
  type LayoutSurface,
} from "@/themes/layouts/catalog"
import { LayoutPreviewDialog } from "./layout-preview-dialog"

const labels = {
  front: { key: "frontLayoutId", label: "用户前台" },
  admin: { key: "adminLayoutId", label: "管理后台" },
} as const

export function LayoutSettingsCard({
  canUpdate,
  packages,
}: {
  canUpdate: boolean
  packages: UseQueryResult<ThemePackageCatalog>
}) {
  useLanguage()
  const displayedAdminLayout = useTemplateLayout("admin")
  const client = useQueryClient()
  const current = useQuery({
    queryKey: managedLayoutsKey,
    queryFn: api.uiLayouts,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  })
  const [selection, setSelection] = React.useState<Partial<UILayoutSettings>>({})
  const [preview, setPreview] = React.useState<{
    surface: LayoutSurface
    id: string
    focusReturn: HTMLElement
  }>()
  const update = useMutation({
    mutationFn: api.setUILayouts,
    onSuccess: async (saved, submitted) => {
      await Promise.all([
        client.cancelQueries({ queryKey: managedLayoutsKey }),
        client.cancelQueries({ queryKey: publicLayoutKey }),
        client.cancelQueries({ queryKey: activeAdminLayoutKey }),
      ])
      client.setQueryData(managedLayoutsKey, saved)
      client.setQueryData<PublicSettings>(publicLayoutKey, (settings) =>
        settings ? { ...settings, frontLayoutId: saved.frontLayoutId } : undefined
      )
      client.setQueryData<Awaited<ReturnType<typeof api.siteLayout>>>(
        activeAdminLayoutKey,
        (settings) => (settings ? { ...settings, adminLayoutId: saved.adminLayoutId } : undefined)
      )
      setSelection((previous) => ({
        frontLayoutId: submitted.frontLayoutId ? undefined : previous.frontLayoutId,
        adminLayoutId: submitted.adminLayoutId ? undefined : previous.adminLayoutId,
      }))
      void client.invalidateQueries({ queryKey: publicLayoutKey })
      void client.invalidateQueries({ queryKey: activeAdminLayoutKey })
    },
  })

  const chosen = (surface: LayoutSurface) =>
    selection[labels[surface].key] ?? resolveLayout(current.data?.[labels[surface].key], surface)
  const pair = chosen("front")
  const canApplyPair =
    pair === chosen("admin") &&
    supportsLayout(pair, "front") &&
    supportsLayout(pair, "admin") &&
    (current.data?.frontLayoutId !== pair || current.data.adminLayoutId !== pair)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{uiText("主题中心")}</CardTitle>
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
        {current.data && (
          <>
            <div className="grid gap-4 xl:grid-cols-2">
              {(["front", "admin"] as const).map((surface) => {
                const { key, label } = labels[surface]
                const saved = current.data?.[key]
                const fallback = resolveLayout(saved, surface)
                const catalog = packages.isSuccess ? packages.data : undefined
                // The catalog uses "classic" for an inactive package, even when
                // the saved default layout is not Classic.
                const packageId =
                  catalog?.active[surface] === CLASSIC_LAYOUT ? undefined : catalog?.active[surface]
                const pack = catalog?.packages.find((item) => item.id === packageId)
                const version = catalog?.activeVersions?.[surface]
                const options = layoutCatalog.filter((item) => item.surfaces.includes(surface))
                const fallbackName = uiText(options.find((item) => item.id === fallback)!.name)
                const id = chosen(surface)
                return (
                  <section className="min-w-0 space-y-3 rounded-md border p-4" key={surface}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>{uiText(label)}</strong>
                      <Badge
                        variant="secondary"
                        className="break-all"
                        aria-live="polite"
                        data-surface-status={surface}
                        data-lanqin-i18n-ignore
                      >
                        {packages.isError
                          ? uiText("无法读取主题包")
                          : !catalog
                            ? uiText("正在读取主题包")
                            : packageId
                              ? [pack?.name || packageId, version].filter(Boolean).join(" · ")
                              : fallbackName}
                      </Badge>
                    </div>
                    <div className="text-sm text-muted-foreground" id={key} data-lanqin-i18n-ignore>
                      {uiText(packageId ? "停用主题包后使用：{0}" : "默认模板：{0}", [
                        fallbackName,
                      ])}
                    </div>
                    {saved !== fallback && (
                      <p role="status">{uiText("当前主题未安装，已回退到经典主题")}</p>
                    )}
                    <div
                      role="group"
                      aria-labelledby={key}
                      className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-2"
                    >
                      {options.map((item) => (
                        <Button
                          key={item.id}
                          type="button"
                          variant="outline"
                          disabled={update.isPending}
                          className="h-auto flex-col whitespace-normal p-3 aria-pressed:border-foreground aria-pressed:bg-muted [&_svg]:size-6"
                          aria-pressed={id === item.id}
                          onClick={() => {
                            update.reset()
                            setSelection((previous) => ({ ...previous, [key]: item.id }))
                          }}
                        >
                          {item.id === CLASSIC_LAYOUT ? (
                            <PanelLeft aria-hidden />
                          ) : item.id === "minimal" ? (
                            <Columns2 aria-hidden />
                          ) : (
                            <LayoutPanelTop aria-hidden />
                          )}
                          <span data-lanqin-i18n-ignore>{uiText(item.name)}</span>
                        </Button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={(event) =>
                          setPreview({ surface, id, focusReturn: event.currentTarget })
                        }
                      >
                        {uiText("预览模板")}
                      </Button>
                      {canUpdate && (
                        <>
                          <Button
                            type="button"
                            disabled={update.isPending || id === saved}
                            onClick={() => update.mutate({ [key]: id })}
                          >
                            {uiText("保存默认模板")}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={update.isPending || saved === CLASSIC_LAYOUT}
                            onClick={() => update.mutate({ [key]: CLASSIC_LAYOUT })}
                          >
                            {uiText("恢复经典模板")}
                          </Button>
                        </>
                      )}
                    </div>
                  </section>
                )
              })}
            </div>
            {canUpdate ? (
              <Button
                type="button"
                variant="outline"
                disabled={update.isPending || !canApplyPair}
                onClick={() => update.mutate({ frontLayoutId: pair, adminLayoutId: pair })}
              >
                {uiText("设为前后台默认模板")}
              </Button>
            ) : (
              <p>{uiText("你没有修改主题的权限")}</p>
            )}
            {update.isPending && <p role="status">{uiText("保存中...")}</p>}
            {update.isSuccess && <p role="status">{uiText("主题设置已保存")}</p>}
            {packages.isSuccess &&
              packages.data.active.admin === CLASSIC_LAYOUT &&
              displayedAdminLayout !== resolveLayout(current.data.adminLayoutId, "admin") && (
                <div className="space-y-2">
                  <p role="status">{uiText("后台模板已保存，新开的管理页面会使用它")}</p>
                  <Button type="button" variant="outline" asChild>
                    <a href="/admin?section=settings&tab=appearance" target="_blank" rel="noopener">
                      {uiText("在新标签页打开已保存的布局")}
                    </a>
                  </Button>
                </div>
              )}
          </>
        )}
        {update.isError && <p role="alert">{uiText("无法保存主题设置")}</p>}
        <Button asChild variant="link" className="flex h-auto w-fit whitespace-normal px-0">
          <a href="/admin?section=settings&tab=appearance&layout=classic">
            {uiText("以经典布局打开模板设置")}
          </a>
        </Button>
        {preview && <LayoutPreviewDialog {...preview} onClose={() => setPreview(undefined)} />}
      </CardContent>
    </Card>
  )
}
