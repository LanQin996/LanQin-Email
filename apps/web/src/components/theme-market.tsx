import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronDown, Eye, RefreshCw, Store } from "lucide-react"
import { LayoutPreviewDialog } from "@/components/layout-preview-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { uiText, useLanguage } from "@/lib/language"
import {
  bundleKey,
  checkMarketUpdates,
  installMarketTheme,
  listMarketThemes,
  loadMarketPreview,
  marketKey,
  type MarketTheme,
} from "@/lib/react-themes"
import { themeName, type LayoutSurface } from "@/themes/layouts/catalog"

type PreviewTarget = {
  item: MarketTheme
  surface: LayoutSurface
  focusReturn: HTMLElement
}

export function ThemeMarket({
  userId,
  canInstall,
  onManage,
}: {
  userId: string
  canInstall: boolean
  onManage: (id: string) => void
}) {
  const [language] = useLanguage()
  const [open, setOpen] = React.useState(false)
  const panelId = React.useId()
  const client = useQueryClient()
  const catalog = useQuery({
    queryKey: [...marketKey, userId],
    queryFn: listMarketThemes,
    enabled: open,
    retry: false,
    gcTime: 0,
  })
  const check = useMutation({ mutationFn: checkMarketUpdates })
  const install = useMutation({
    mutationFn: installMarketTheme,
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: bundleKey }),
        client.invalidateQueries({ queryKey: marketKey }),
      ]),
  })
  const preview = useMutation({
    mutationFn: async ({ item, surface, focusReturn }: PreviewTarget) => ({
      id: item.id,
      surface,
      focusReturn,
      bundle: await loadMarketPreview(item, surface),
    }),
    gcTime: 0,
  })
  const items = catalog.data ?? []

  return (
    <section className="min-w-0 rounded-lg border text-sm" data-lanqin-i18n-ignore>
      <div className="flex flex-wrap items-center gap-2 p-2">
        <Button
          type="button"
          variant="ghost"
          className="group h-auto min-h-9 min-w-0 flex-auto justify-start whitespace-normal px-2 text-left font-semibold"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            preview.reset()
            setOpen(!open)
          }}
        >
          <Store aria-hidden />
          <span className="min-w-0 break-words">{uiText("官方主题市场")}</span>
          <ChevronDown aria-hidden className="group-aria-expanded:rotate-180" />
        </Button>
        {open && canInstall && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={check.isPending}
            onClick={() => check.mutate()}
          >
            <RefreshCw aria-hidden className={check.isPending ? "motion-safe:animate-spin" : ""} />
            {uiText(check.isPending ? "检查更新中..." : "检查更新")}
          </Button>
        )}
      </div>
      <div id={panelId} hidden={!open}>
        {open && (
          <div className="space-y-3 px-3 pb-3">
            {catalog.isPending && <p role="status">{uiText("正在加载官方主题")}</p>}
            {catalog.isError && (
              <div className="flex flex-wrap items-center gap-2">
                <p role="alert">{uiText("无法加载官方主题")}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void catalog.refetch()}
                >
                  {uiText("重试")}
                </Button>
              </div>
            )}
            {catalog.isSuccess && !items.length && <p role="status">{uiText("暂无官方主题")}</p>}
            {canInstall && check.isError && (
              <p role="alert">{uiText("无法检查主题更新，请稍后重试")}</p>
            )}
            {canInstall && check.data && (
              <div role="status" className="break-words rounded-md bg-muted px-3 py-2">
                <strong>{check.data.tag}</strong> ·{" "}
                {check.data.updates.length ? (
                  <>
                    {check.data.updates
                      .map(({ themeId, version }) => {
                        const theme = items.find((item) => item.themeId === themeId)
                        return (theme ? themeName(theme.name, language) : themeId) + " " + version
                      })
                      .join(" · ")}
                    <div>{uiText("请先升级服务端以获取新的可信主题目录。")}</div>
                  </>
                ) : check.data.catalogAvailable === false ? (
                  uiText("该发行版未提供可比较的市场主题")
                ) : (
                  uiText("官方主题目录已是最新")
                )}
              </div>
            )}
            {items.length > 0 && (
              <>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] gap-3">
                  {items.map((item) => {
                    const { id, installed, updateAvailable } = item
                    const installTarget = install.variables === id
                    const previewTarget = preview.variables?.item.id === id
                    return (
                      <article
                        key={id}
                        aria-label={themeName(item.name, language)}
                        className="min-w-0 overflow-hidden rounded-md border bg-card"
                      >
                        <MarketThumbnail themeId={item.themeId} />
                        <div className="space-y-2 p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong>{themeName(item.name, language)}</strong>
                            <span className="text-xs text-muted-foreground">
                              {uiText("作者：{0}", ["LanQin"])} · {item.version}
                            </span>
                            <Badge
                              className="ml-auto"
                              variant={installed ? "secondary" : "outline"}
                            >
                              {uiText(
                                installed ? "已安装" : updateAvailable ? "有新版本" : "未安装"
                              )}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {item.surfaces.map((surface) => (
                              <Button
                                key={surface}
                                type="button"
                                size="sm"
                                variant="outline"
                                className="gap-1 px-2"
                                disabled={preview.isPending}
                                onClick={(event) =>
                                  preview.mutate({
                                    item,
                                    surface,
                                    focusReturn: event.currentTarget,
                                  })
                                }
                              >
                                <Eye aria-hidden />
                                {uiText(surface === "front" ? "前台预览" : "后台预览")}
                              </Button>
                            ))}
                            {canInstall && (
                              <Button
                                type="button"
                                size="sm"
                                className="ml-auto"
                                variant={installed ? "secondary" : "default"}
                                disabled={install.isPending || catalog.isError}
                                onClick={() => (installed ? onManage(id) : install.mutate(id))}
                              >
                                {uiText(installed ? "管理" : updateAvailable ? "并存安装" : "安装")}
                              </Button>
                            )}
                          </div>
                          {previewTarget && preview.isPending && (
                            <p role="status">{uiText("正在加载主题预览")}</p>
                          )}
                          {previewTarget && preview.isError && (
                            <p role="alert">{uiText("主题预览失败")}</p>
                          )}
                          {canInstall && installTarget && install.isPending && (
                            <p role="status">{uiText("正在验证并安装主题")}</p>
                          )}
                          {canInstall && installTarget && install.isError && (
                            <p role="alert">{uiText("主题安装失败")}</p>
                          )}
                          {canInstall && installTarget && install.isSuccess && installed && (
                            <p role="status">{uiText("已安装。默认主题和用户可选范围未改变。")}</p>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
                <div className="text-xs text-muted-foreground">
                  {uiText("官方主题无需配置公钥。安装不会替换旧版、切换默认主题或自动开放给用户。")}
                </div>
              </>
            )}
            {preview.data && <LayoutPreviewDialog {...preview.data} onClose={preview.reset} />}
          </div>
        )}
      </div>
    </section>
  )
}

// Static illustrations only. Opening the catalog never executes theme code.
function MarketThumbnail({ themeId }: { themeId: string }) {
  if (themeId === "grove") {
    return (
      <svg aria-hidden viewBox="0 0 240 96" className="h-24 w-full bg-[#e5eee4]">
        <rect x="12" y="10" width="216" height="76" rx="9" fill="#f4f8f2" />
        <g fill="#315b47">
          <circle cx="24" cy="21" r="5" />
          <rect x="36" y="19" width="26" height="4" rx="2" />
          <rect x="78" y="16" width="30" height="10" rx="5" />
          <rect x="185" y="16" width="36" height="10" rx="5" opacity=".22" />
        </g>
        <rect x="18" y="32" width="78" height="49" rx="6" fill="white" />
        <rect x="21" y="35" width="72" height="14" rx="5" fill="#d3e7d8" />
        {[42, 56, 70].map((y) => (
          <g key={y} transform={`translate(30 ${y})`}>
            <circle r="4" fill="#80a88a" />
            <path d="M9 -2h26M9 2h43" stroke="#56725f" strokeWidth="2" opacity=".6" />
          </g>
        ))}
        <rect x="101" y="32" width="120" height="49" rx="6" fill="white" />
        <path d="M112 43h53" stroke="#315b47" strokeWidth="4" />
        <path d="M112 54h95M112 60h86M112 66h63" stroke="#b9cebe" strokeWidth="2" />
        <path d="M204 47q-9 0-9-8 9 0 9 8m1 0q0-11 10-11 0 11-10 11" fill="#579578" />
      </svg>
    )
  }
  return (
    <svg aria-hidden viewBox="0 0 240 96" className="h-24 w-full bg-[#ebe4d6]">
      <path fill="#fbf8ef" d="M12 9h216v78H12z" />
      <path fill="#eee8dc" d="M12 9h43v78H12z" />
      <path d="M55 9v78M55 24h173M121 24v63M61 44h54M61 64h54" stroke="#d4c8b5" />
      <path d="M20 18h26M20 31h20M20 39h24M20 47h18M20 55h22" stroke="#8a806d" strokeWidth="3" />
      <path d="M60 16h32M133 37h57" stroke="#463a30" strokeWidth="4" />
      <path d="M133 44h82m-82 3h82" stroke="#776953" />
      <path d="M133 56h80M133 62h75M133 68h50" stroke="#baae99" strokeWidth="2" />
      {[32, 52, 72].map((y) => (
        <path key={y} d={`M65 ${y}h29m-29 6h46`} stroke="#948775" strokeWidth="2.5" />
      ))}
      <path d="M59 28v13M213 14h8v5h-8zM206 68h9v9h-9z" stroke="#9b432e" fill="#9b432e" />
    </svg>
  )
}
