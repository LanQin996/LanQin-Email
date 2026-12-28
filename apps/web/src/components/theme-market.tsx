import * as React from "react"
import { useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query"
import { ChevronDown, Eye, Github, RefreshCw, Store } from "lucide-react"
import { LayoutPreviewDialog } from "@/components/layout-preview-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { uiText, useLanguage } from "@/lib/language"
import { activeAdminLayoutKey, managedLayoutsKey, publicLayoutKey } from "@/lib/template-layout"
import {
  bundleKey,
  checkMarketUpdates,
  hasCatalogKey,
  installMarketTheme,
  loadMarketPreview,
  marketKey,
  personalThemeKey,
  remoteActionKey,
  reviewedSource,
  syncMarketCatalog,
  themeActionError,
  type MarketCatalog,
  type MarketTheme,
} from "@/lib/react-themes"
import { themeName, type LayoutSurface } from "@/themes/layouts/catalog"

const issues = "https://github.com/LanQin996/LanQin-Email-Themes/issues/new"
const filters = {
  全部: () => true,
  官方: (item: MarketTheme) => item.source !== "community",
  社区: (item: MarketTheme) => item.source === "community",
  已安装: (item: MarketTheme) => item.installed,
  可更新: (item: MarketTheme) => item.updateAvailable,
}
type Filter = keyof typeof filters

function marketAuthor(item: MarketTheme) {
  return item.author || (item.source === "community" ? undefined : "LanQin")
}

type PreviewTarget = {
  item: MarketTheme
  surface: LayoutSurface
  focusReturn: HTMLElement
}

export function ThemeMarket({
  userId,
  catalog,
  online,
  networkBusy,
  onDenied,
  canInstall,
  onManage,
}: {
  userId: string
  catalog: UseQueryResult<MarketCatalog>
  online: boolean
  networkBusy: boolean
  onDenied: (error: Error) => void
  canInstall: boolean
  onManage: (id: string) => void
}) {
  const [language] = useLanguage()
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("全部")
  const panelId = React.useId()
  const client = useQueryClient()
  const configured = catalog.isSuccess && hasCatalogKey(catalog.data)
  const onlineActions = { mutationKey: remoteActionKey, onError: onDenied, gcTime: 0 }
  const preview = useMutation({
    mutationFn: async ({ item, surface, focusReturn }: PreviewTarget) => ({
      id: item.id,
      surface,
      focusReturn,
      bundle: await loadMarketPreview(item, surface),
    }),
    gcTime: 0,
  })
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: [...bundleKey, userId] }),
      client.invalidateQueries({ queryKey: [...marketKey, userId] }),
    ])
  const check = useMutation({ ...onlineActions, mutationFn: checkMarketUpdates })
  const install = useMutation({
    ...onlineActions,
    mutationFn: installMarketTheme,
    onSuccess: refresh,
  })
  const sync = useMutation({
    ...onlineActions,
    mutationFn: syncMarketCatalog,
    onSuccess: () => {
      preview.reset()
      install.reset()
      return Promise.all([
        refresh(),
        client.invalidateQueries({ queryKey: [...personalThemeKey, userId] }),
        client.invalidateQueries({ queryKey: [...managedLayoutsKey, userId] }),
        client.invalidateQueries({ queryKey: publicLayoutKey }),
        client.invalidateQueries({ queryKey: activeAdminLayoutKey }),
      ])
    },
  })
  const { reset: resetCheck } = check
  const { reset: resetSync } = sync
  const { reset: resetInstall } = install
  const remoteInstallFailed =
    install.isError &&
    catalog.data?.items.some((item) => item.id === install.variables && item.source === "community")
  React.useEffect(() => {
    if (!online) resetCheck()
    if (!online || !configured) resetSync()
    if (!online && remoteInstallFailed) resetInstall()
  }, [online, configured, remoteInstallFailed, resetCheck, resetSync, resetInstall])
  const busy = install.isPending || sync.isPending || preview.isPending || check.isPending
  const items = catalog.isSuccess ? catalog.data.items : []
  const updates = items.filter(filters.可更新).length
  const term = search.trim().toLowerCase()
  const results = items.filter(
    (item) =>
      filters[filter](item) &&
      (!term ||
        [
          item.themeId,
          ...Object.values(item.name),
          marketAuthor(item),
          item.repo,
          item.version,
          item.tag,
        ].some((value) => value?.toLowerCase().includes(term)))
  )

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
          <span className="min-w-0 break-words">{uiText("主题市场")}</span>
          {updates > 0 && (
            <Badge variant="secondary">{uiText("可更新版本：{0}", [String(updates)])}</Badge>
          )}
          <ChevronDown aria-hidden className="group-aria-expanded:rotate-180" />
        </Button>
        {open && canInstall && catalog.isSuccess && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!online || networkBusy || busy}
            onClick={() => {
              if (sync.isError) sync.reset()
              if (install.isError) install.reset()
              check.mutate()
            }}
          >
            <RefreshCw aria-hidden className={check.isPending ? "motion-safe:animate-spin" : ""} />
            {uiText(check.isPending ? "检查更新中..." : "检查官方更新")}
          </Button>
        )}
        {open && canInstall && catalog.isSuccess && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!online || !configured || networkBusy || busy}
            onClick={() => {
              if (check.isError) check.reset()
              if (install.isError) install.reset()
              sync.mutate()
            }}
          >
            <RefreshCw aria-hidden className={sync.isPending ? "motion-safe:animate-spin" : ""} />
            {uiText(sync.isPending ? "正在同步目录…" : "同步社区目录")}
          </Button>
        )}
      </div>
      <div id={panelId} hidden={!open}>
        {open && (
          <div className="space-y-3 px-3 pb-3">
            {catalog.isPending && <p role="status">{uiText("正在加载主题市场")}</p>}
            {catalog.isError && (
              <div className="flex flex-wrap items-center gap-2">
                <p role="alert">{uiText(themeActionError(catalog.error, "无法加载主题市场"))}</p>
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
            {catalog.isSuccess && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                <CatalogStatus catalog={catalog.data} />
                <Button asChild variant="link" size="sm" className="px-0">
                  <a
                    href={issues + "?template=submit-theme.yml"}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Github aria-hidden />
                    {uiText("投稿主题")}
                  </a>
                </Button>
              </div>
            )}
            {canInstall && online && configured && sync.isError && (
              <p role="alert">
                {uiText(themeActionError(sync.error, "同步失败，请检查市场公钥和网络后重试"))}
              </p>
            )}
            {canInstall &&
              online &&
              configured &&
              sync.isSuccess &&
              catalog.isSuccess &&
              sync.data.sequence === catalog.data.catalogSequence && (
                <p role="status">{uiText("社区目录已同步")}</p>
              )}
            {canInstall && online && check.isError && (
              <p role="alert">
                {uiText(themeActionError(check.error, "无法检查主题更新，请稍后重试"))}
              </p>
            )}
            {canInstall && online && check.data && (
              <div role="status" className="break-words rounded-md bg-muted px-3 py-2">
                <strong>{check.data.tag}</strong> ·{" "}
                {check.data.updates.length ? (
                  <>
                    {check.data.updates
                      .map(({ themeId, version }) => {
                        const theme = items.find(
                          (item) => item.source !== "community" && item.themeId === themeId
                        )
                        return (theme ? themeName(theme.name, language) : themeId) + " " + version
                      })
                      .join(" · ")}
                    <div>{uiText("升级邮箱服务端后，可离线安装新版官方主题。")}</div>
                  </>
                ) : check.data.catalogAvailable !== true ? (
                  uiText("该发行版的官方主题资源不完整，无法确认是否有更新")
                ) : (
                  uiText("未发现更新的官方主题")
                )}
              </div>
            )}
            {catalog.isSuccess && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="search"
                    className="min-w-0 flex-1 basis-56"
                    aria-label={uiText("搜索主题、作者或版本")}
                    placeholder={uiText("搜索主题、作者或版本")}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <div
                    role="group"
                    aria-label={uiText("筛选主题")}
                    className="flex flex-wrap gap-1"
                  >
                    {(Object.keys(filters) as Filter[]).map((key) => (
                      <Button
                        key={key}
                        type="button"
                        size="sm"
                        variant={filter === key ? "secondary" : "ghost"}
                        aria-pressed={filter === key}
                        onClick={() => setFilter(key)}
                      >
                        {uiText(key)}
                      </Button>
                    ))}
                  </div>
                </div>
                {!results.length && (
                  <p role="status">
                    {uiText(
                      filter === "可更新" && !term ? "当前目录中没有可安装的更新" : "没有匹配的主题"
                    )}
                  </p>
                )}
                {canInstall &&
                  install.isSuccess &&
                  items.some((item) => item.id === install.variables && item.installed) && (
                    <p role="status">{uiText("已安装。默认主题和用户可选范围未改变。")}</p>
                  )}
                <div className="space-y-2">
                  {results.map((item) => {
                    const { id, installed, updateAvailable } = item
                    const community = item.source === "community"
                    const author = marketAuthor(item)
                    const installTarget = install.variables === id
                    const previewTarget = preview.variables?.item.id === id
                    return (
                      <article
                        key={id}
                        aria-label={themeName(item.name, language) + " · " + item.version}
                        className="flex min-w-0 flex-col overflow-hidden rounded-md border bg-card md:flex-row md:items-center"
                      >
                        {!community && (
                          <div className="md:w-44 md:shrink-0">
                            <MarketThumbnail themeId={item.themeId} />
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-2 p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={community ? "outline" : "secondary"}>
                              {uiText(community ? "社区" : "官方")}
                            </Badge>
                            <strong className="break-all">
                              <bdi>{themeName(item.name, language)}</bdi>
                            </strong>
                            <span>{item.version}</span>
                            {author && (
                              <bdi className="break-all text-muted-foreground">
                                {uiText("作者：{0}", [author])}
                              </bdi>
                            )}
                            <Badge
                              className="ml-auto"
                              variant={installed ? "secondary" : "outline"}
                            >
                              {uiText(
                                installed ? "已安装" : updateAvailable ? "有新版本" : "未安装"
                              )}
                            </Badge>
                          </div>
                          <MarketDetails item={item} />
                          <div className="flex flex-wrap items-center gap-2">
                            {community && !installed ? (
                              <span className="text-muted-foreground">
                                {item.surfaces
                                  .map((surface) =>
                                    uiText(surface === "front" ? "用户前台" : "管理后台")
                                  )
                                  .join(" · ")}
                                {" · "}
                                {uiText("验签安装后可预览")}
                              </span>
                            ) : (
                              item.surfaces.map((surface) => (
                                <Button
                                  key={surface}
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="gap-1 px-2"
                                  disabled={busy}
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
                              ))
                            )}
                            {canInstall && (
                              <Button
                                type="button"
                                size="sm"
                                className="ml-auto"
                                variant={installed ? "secondary" : "default"}
                                disabled={
                                  busy || (!installed && community && (!online || networkBusy))
                                }
                                onClick={() => {
                                  if (installed) return onManage(id)
                                  if (check.isError) check.reset()
                                  if (sync.isError) sync.reset()
                                  install.mutate(id)
                                }}
                              >
                                {uiText(
                                  installed
                                    ? "管理"
                                    : community && !online
                                      ? "需要联网"
                                      : updateAvailable
                                        ? "并存安装"
                                        : community
                                          ? "下载并安装"
                                          : "离线安装"
                                )}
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
                            <p role="alert">
                              {uiText(themeActionError(install.error, "主题安装失败"))}
                            </p>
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
            {preview.data &&
              items.some(
                (item) =>
                  item.id === preview.data.id && (item.source !== "community" || item.installed)
              ) && <LayoutPreviewDialog {...preview.data} onClose={preview.reset} />}
          </div>
        )}
      </div>
    </section>
  )
}

function CatalogStatus({ catalog }: { catalog: MarketCatalog }) {
  const { catalogKeySource, catalogFingerprint, catalogSequence } = catalog
  if (!hasCatalogKey(catalog)) {
    return (
      <span role="status">
        {uiText(
          catalogKeySource === "disabled"
            ? "社区目录及已安装的社区主题已禁用"
            : catalogKeySource === "invalid"
              ? "市场公钥无效，社区主题不可用"
              : "无法确认市场公钥，社区目录不可用"
        )}
      </span>
    )
  }
  return (
    <div className="flex min-w-0 flex-1 basis-48 flex-wrap items-baseline gap-x-3 gap-y-1">
      <span role="status">
        {catalogSequence
          ? uiText("已缓存社区目录 #{0}", [String(catalogSequence)])
          : uiText("暂无有效社区目录缓存")}
      </span>
      <details className="min-w-0">
        <summary className="cursor-pointer">
          {uiText(catalogKeySource === "custom" ? "自定义市场公钥" : "内置官方市场公钥")}
        </summary>
        <div className="mt-1 break-all">
          {"SHA-256 · "}
          <code>{catalogFingerprint}</code>
        </div>
        {catalogKeySource === "custom" && <div>{uiText("自定义公钥不改变官方目录地址。")}</div>}
      </details>
    </div>
  )
}

function MarketDetails({ item }: { item: MarketTheme }) {
  const source = reviewedSource(item)
  const report =
    issues +
    "?template=report-theme.yml&title=" +
    encodeURIComponent("[Report] " + item.themeId + " " + item.version + " (" + item.id + ")")
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <code className="break-all">{item.themeId}</code>
        {item.license && <bdi className="break-all">{item.license}</bdi>}
        {item.minSdk && <span>{uiText("最低 SDK：{0}", [item.minSdk])}</span>}
        {source && (
          <a
            href={source}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all underline underline-offset-2"
          >
            {uiText("已审核源码")} · {item.repo}@{item.sourceCommit?.slice(0, 7)}
          </a>
        )}
        <a
          href={report}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          {uiText("举报主题")}
        </a>
      </div>
      {item.changelog && (
        <details>
          <summary className="cursor-pointer">{uiText("更新日志")}</summary>
          <div className="whitespace-pre-wrap break-words py-1 text-sm text-foreground">
            {item.changelog}
          </div>
        </details>
      )}
    </div>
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
