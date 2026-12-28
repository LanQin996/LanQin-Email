import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Columns2, LayoutPanelTop, PanelLeft, Palette } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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
  themeName,
  type LayoutSurface,
} from "@/themes/layouts/catalog"
import { LayoutPreviewDialog } from "./layout-preview-dialog"
import { bundleKey, isBundle, listThemes, loadInstalledPreview } from "@/lib/react-themes"
import { ThemeInstaller } from "./theme-installer"
import { ThemeMarket } from "./theme-market"

const labels = {
  front: { key: "frontLayoutId", label: "用户前台" },
  admin: { key: "adminLayoutId", label: "管理后台" },
} as const

export function LayoutSettingsCard({
  userId,
  canUpdate,
  canInstall,
}: {
  userId: string
  canUpdate: boolean
  canInstall: boolean
}) {
  const [language] = useLanguage()
  const layoutsKey = [...managedLayoutsKey, userId]
  const displayedAdminLayout = useTemplateLayout("admin")
  const client = useQueryClient()
  const bundles = useQuery({
    queryKey: [...bundleKey, userId],
    queryFn: listThemes,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  })
  const catalog = [
    ...layoutCatalog.filter((item) => !isBundle(item.id)),
    ...(bundles.isSuccess ? bundles.data.items : []),
  ]
  const supportsLayout = (id: string | undefined, surface: LayoutSurface) =>
    catalog.some((item) => item.id === id && item.surfaces.includes(surface))
  const resolveLayout = (id: string | undefined, surface: LayoutSurface) =>
    id && supportsLayout(id, surface) ? id : CLASSIC_LAYOUT
  const current = useQuery({
    queryKey: layoutsKey,
    queryFn: api.uiLayouts,
    gcTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  })
  const [selection, setSelection] = React.useState<Partial<UILayoutSettings>>({})
  const [installer, setInstaller] = React.useState<{ id?: string }>()
  const update = useMutation({
    mutationFn: api.setUILayouts,
    onSuccess: async (saved, submitted) => {
      await Promise.all([
        client.cancelQueries({ queryKey: layoutsKey }),
        client.cancelQueries({ queryKey: publicLayoutKey }),
        client.cancelQueries({ queryKey: activeAdminLayoutKey }),
      ])
      client.setQueryData(layoutsKey, saved)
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

  const openPreview = useMutation({
    gcTime: 0,
    mutationFn: async (target: {
      surface: LayoutSurface
      id: string
      focusReturn: HTMLElement
    }) => {
      if (!isBundle(target.id)) return { ...target, bundle: undefined }
      const item = bundles.data?.items.find((item) => item.id === target.id)
      if (!item) throw new Error("Theme not installed")
      return { ...target, bundle: await loadInstalledPreview(item, target.surface) }
    },
  })
  const chosen = (surface: LayoutSurface) => {
    const key = labels[surface].key
    return resolveLayout(selection[key] ?? current.data?.[key], surface)
  }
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
        <ThemeMarket
          userId={userId}
          canInstall={canInstall}
          onManage={(id) => setInstaller({ id })}
        />
        {bundles.isError && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert">{uiText("无法加载已安装主题")}</p>
            <Button type="button" variant="outline" onClick={() => void bundles.refetch()}>
              {uiText("重试")}
            </Button>
          </div>
        )}
        {canInstall && bundles.isSuccess && current.isSuccess && (
          <ThemeInstaller
            data={bundles.data}
            active={current.data}
            panel={installer}
            onToggle={() => setInstaller(installer ? undefined : {})}
          />
        )}
        {(current.isPending || bundles.isPending) && (
          <p role="status">{uiText("正在加载主题设置")}</p>
        )}
        {current.isError && (
          <div className="space-y-2">
            <p role="alert">{uiText("无法加载主题设置")}</p>
            <Button type="button" variant="outline" onClick={() => void current.refetch()}>
              {uiText("重试")}
            </Button>
          </div>
        )}
        {current.isSuccess && bundles.isSuccess && (
          <>
            <div className="grid gap-4 xl:grid-cols-2">
              {(["front", "admin"] as const).map((surface) => {
                const { key, label } = labels[surface]
                const saved = current.data?.[key]
                const fallback = resolveLayout(saved, surface)
                const options = catalog.filter((item) => item.surfaces.includes(surface))
                const currentTheme = options.find((item) => item.id === fallback)!
                const id = chosen(surface)
                return (
                  <section className="min-w-0 space-y-3 rounded-md border p-4" key={surface}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong id={key}>{uiText(label)}</strong>
                      <Badge
                        variant="secondary"
                        className="break-all"
                        aria-live="polite"
                        data-surface-status={surface}
                        data-lanqin-i18n-ignore
                      >
                        {themeName(currentTheme.name, language)} · {currentTheme.version}
                      </Badge>
                    </div>
                    {!bundles.isPending && saved !== fallback && (
                      <p role="status">{uiText("当前主题未安装，已回退到经典主题")}</p>
                    )}
                    <div
                      role="group"
                      aria-labelledby={key}
                      className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] gap-2"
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
                          ) : item.id === "workbench" ? (
                            <LayoutPanelTop aria-hidden />
                          ) : (
                            <Palette aria-hidden />
                          )}
                          <span data-lanqin-i18n-ignore>{themeName(item.name, language)}</span>
                          {isBundle(item.id) && (
                            <span data-lanqin-i18n-ignore>
                              {"community" in item && item.community
                                ? uiText("社区")
                                : "official" in item && item.official
                                  ? uiText("官方")
                                  : "ZIP"}{" "}
                              · {item.version} · {item.id.slice(4, 10)}
                            </span>
                          )}
                        </Button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={openPreview.isPending}
                        onClick={(event) =>
                          openPreview.mutate({ surface, id, focusReturn: event.currentTarget })
                        }
                      >
                        {uiText("预览主题")}
                      </Button>
                      {canUpdate && (
                        <>
                          <Button
                            type="button"
                            disabled={update.isPending || id === saved}
                            onClick={() => update.mutate({ [key]: id })}
                          >
                            {uiText("应用主题")}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={update.isPending || saved === CLASSIC_LAYOUT}
                            onClick={() => update.mutate({ [key]: CLASSIC_LAYOUT })}
                          >
                            {uiText("恢复经典主题")}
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
                {uiText("同时应用到前后台")}
              </Button>
            ) : (
              <p>{uiText("你没有修改主题的权限")}</p>
            )}
            {update.isPending && <p role="status">{uiText("保存中...")}</p>}
            {update.isSuccess && <p role="status">{uiText("主题设置已保存")}</p>}
            {displayedAdminLayout !== resolveLayout(current.data.adminLayoutId, "admin") && (
              <div className="space-y-2">
                <p role="status">{uiText("新打开的管理页面将使用已保存的主题")}</p>
                <Button type="button" variant="outline" asChild>
                  <a href="/admin?section=settings&tab=appearance" target="_blank" rel="noopener">
                    {uiText("在新标签页查看主题")}
                  </a>
                </Button>
              </div>
            )}
          </>
        )}
        {update.isError && <p role="alert">{uiText("无法保存主题设置")}</p>}
        {openPreview.isPending && <p role="status">{uiText("正在加载主题设置")}</p>}
        {openPreview.isError && <p role="alert">{uiText("主题预览失败")}</p>}
        <Button asChild variant="link" className="flex h-auto w-fit whitespace-normal px-0">
          <a href="/admin?section=settings&tab=appearance&layout=classic">
            {uiText("以经典主题打开设置")}
          </a>
        </Button>
        {openPreview.data && supportsLayout(openPreview.data.id, openPreview.data.surface) && (
          <LayoutPreviewDialog {...openPreview.data} onClose={openPreview.reset} />
        )}
      </CardContent>
    </Card>
  )
}
