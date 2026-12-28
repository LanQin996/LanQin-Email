import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import { useLocation } from "react-router-dom"
import { api } from "@/lib/api"
import { activeAdminLayoutKey, publicLayoutKey, TemplateLayoutContext } from "@/lib/template-layout"
import { CLASSIC_LAYOUT, resolveLayout, type LayoutSurface } from "@/themes/layouts/catalog"
import { ThemeContext } from "@lanqin/theme-sdk"
import { useLanguage } from "@/lib/language"
import { resolveFrontTemplate } from "@/themes/layouts/front/registry"
import { themeAssets } from "@/themes/native"
import {
  isBundle,
  isPersonalBuiltIn,
  loadPersonalTheme,
  loadTheme,
  personalThemeQuery,
} from "@/lib/react-themes"

type LayoutSnapshot = { id: string; personal?: Awaited<ReturnType<typeof loadPersonalTheme>> }

function watchColorMode(notify: () => void) {
  const observer = new MutationObserver(notify)
  observer.observe(document.documentElement, { attributeFilter: ["class"] })
  return () => observer.disconnect()
}
function isDark() {
  return document.documentElement.classList.contains("dark")
}
const classicSnapshot: LayoutSnapshot = { id: CLASSIC_LAYOUT }

const initialSettingsWaitMs = 1_200

export function TemplateLayoutScope({
  surface,
  userId,
  children,
}: {
  surface: LayoutSurface
  userId?: string
  children: React.ReactNode
}) {
  const { search } = useLocation()
  const forceClassic = new URLSearchParams(search).get("layout") === CLASSIC_LAYOUT
  return (
    <TemplateLayoutSession
      key={`${surface}:${forceClassic ? "recovery" : "normal"}`}
      surface={surface}
      userId={surface === "front" && !forceClassic ? userId : undefined}
      forceClassic={forceClassic}
    >
      {children}
    </TemplateLayoutSession>
  )
}

function TemplateLayoutSession({
  surface,
  userId,
  forceClassic,
  children,
}: {
  surface: LayoutSurface
  userId?: string
  forceClassic: boolean
  children: React.ReactNode
}) {
  const [snapshot, setSnapshot] = React.useState<LayoutSnapshot>()
  const [personalFailed, setPersonalFailed] = React.useState(false)
  const preference = useQuery({
    ...personalThemeQuery(userId),
    refetchOnMount: "always",
  })
  const front = useQuery({
    queryKey: publicLayoutKey,
    queryFn: api.publicSettings,
    enabled: surface === "front" && !forceClassic,
    refetchOnMount: "always",
  })
  const admin = useQuery({
    queryKey: activeAdminLayoutKey,
    queryFn: api.siteLayout,
    enabled: surface === "admin" && !forceClassic,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    retry: false,
  })
  const current = surface === "front" ? front : admin
  const frontLayoutId = front.data?.frontLayoutId
  const adminLayoutId = admin.data?.adminLayoutId
  const [language] = useLanguage()
  const dark = React.useSyncExternalStore(watchColorMode, isDark)
  const requested = surface === "front" ? frontLayoutId : adminLayoutId
  const waiting = !!userId && !preference.isFetchedAfterMount
  const personalId =
    userId && !waiting && !personalFailed && preference.isSuccess
      ? preference.data.themeId
      : undefined

  React.useLayoutEffect(() => {
    if (snapshot || !personalId) return
    if (isPersonalBuiltIn(personalId)) {
      setSnapshot({ id: personalId })
      return
    }
    let cancelled = false
    void loadPersonalTheme(personalId).then(
      (personal) => {
        if (!cancelled) setSnapshot((previous) => previous ?? { id: personalId, personal })
      },
      () => {
        if (!cancelled) setPersonalFailed(true)
      }
    )
    return () => {
      cancelled = true
    }
  }, [snapshot, personalId])

  React.useLayoutEffect(() => {
    if (forceClassic || snapshot || waiting || personalId || !current.isFetchedAfterMount) return
    if (current.isError || !requested || !isBundle(requested)) {
      setSnapshot(current.isError ? classicSnapshot : { id: resolveLayout(requested, surface) })
      return
    }
    let cancelled = false
    void loadTheme(requested, surface).then(
      () => {
        if (!cancelled)
          setSnapshot((previous) => previous ?? { id: resolveLayout(requested, surface) })
      },
      () => {
        if (!cancelled) setSnapshot((previous) => previous ?? classicSnapshot)
      }
    )
    return () => {
      cancelled = true
    }
  }, [
    requested,
    surface,
    snapshot,
    current.isError,
    current.isFetchedAfterMount,
    forceClassic,
    waiting,
    personalId,
  ])
  React.useEffect(() => {
    if (forceClassic || snapshot !== undefined) return
    // Bound the initial wait so slow preferences cannot block an entire page.
    const timer = window.setTimeout(() => {
      setSnapshot(
        (previous) =>
          previous ??
          (requested && isBundle(requested)
            ? classicSnapshot
            : { id: resolveLayout(requested, surface) })
      )
    }, initialSettingsWaitMs)
    return () => window.clearTimeout(timer)
  }, [requested, surface, forceClassic, snapshot])

  const active = forceClassic ? classicSnapshot : snapshot
  const assets = active && (active.personal ?? themeAssets(active.id))
  const themeId = assets?.themeId ?? active?.id
  const context = React.useMemo(() => {
    if (!active) return null
    return {
      surface,
      id: active.id,
      front:
        surface === "front"
          ? (active.personal?.registry.front(active.id) ?? resolveFrontTemplate(active.id))
          : undefined,
    }
  }, [active, surface])
  React.useLayoutEffect(() => {
    if (!themeId) return
    const root = document.documentElement
    root.dataset.lanqinTheme = themeId
    return () => {
      delete root.dataset.lanqinTheme
    }
  }, [themeId])

  // Preserve the mounted application tree when a later poll or settings save
  // returns a different template. Re-entry or an explicit reload adopts it.
  if (!themeId) {
    return <div className="min-h-svh bg-background" aria-hidden="true" />
  }
  return (
    <ThemeContext.Provider
      value={{
        id: themeId,
        surface,
        language,
        dark,
        preview: false,
      }}
    >
      {assets?.css && <style>{assets.css}</style>}
      <TemplateLayoutContext.Provider value={context}>{children}</TemplateLayoutContext.Provider>
    </ThemeContext.Provider>
  )
}
