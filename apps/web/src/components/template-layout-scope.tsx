import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import { useLocation } from "react-router-dom"
import { api } from "@/lib/api"
import { activeAdminLayoutKey, publicLayoutKey, TemplateLayoutContext } from "@/lib/template-layout"
import { CLASSIC_LAYOUT, resolveLayout, type LayoutSurface } from "@/themes/layouts/catalog"
import { ThemeContext } from "@lanqin/theme-sdk"
import { useLanguage } from "@/lib/language"
import { resolveFrontTemplate } from "@/themes/layouts/front/registry"

type LayoutSnapshot = { id: string }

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
  children,
}: {
  surface: LayoutSurface
  children: React.ReactNode
}) {
  const { search } = useLocation()
  const forceClassic = new URLSearchParams(search).get("layout") === CLASSIC_LAYOUT
  return (
    <TemplateLayoutSession
      key={`${surface}:${forceClassic ? "recovery" : "normal"}`}
      surface={surface}
      forceClassic={forceClassic}
    >
      {children}
    </TemplateLayoutSession>
  )
}

function TemplateLayoutSession({
  surface,
  forceClassic,
  children,
}: {
  surface: LayoutSurface
  forceClassic: boolean
  children: React.ReactNode
}) {
  const [snapshot, setSnapshot] = React.useState<LayoutSnapshot>()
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
  const availableLayout = React.useMemo(
    () => ({
      id: resolveLayout(surface === "front" ? frontLayoutId : adminLayoutId, surface),
    }),
    [adminLayoutId, frontLayoutId, surface]
  )

  React.useLayoutEffect(() => {
    if (!forceClassic && current.isFetchedAfterMount) {
      setSnapshot((previous) => previous ?? (current.isError ? classicSnapshot : availableLayout))
    }
  }, [availableLayout, current.isError, current.isFetchedAfterMount, forceClassic])
  React.useEffect(() => {
    if (forceClassic || snapshot !== undefined) return
    // Bound the initial wait so slow preferences cannot block an entire page.
    const timer = window.setTimeout(() => {
      setSnapshot((previous) => previous ?? availableLayout)
    }, initialSettingsWaitMs)
    return () => window.clearTimeout(timer)
  }, [availableLayout, forceClassic, snapshot])

  const active = forceClassic ? classicSnapshot : snapshot
  const context = React.useMemo(() => {
    if (!active) return null
    return {
      surface,
      id: active.id,
      front: surface === "front" ? resolveFrontTemplate(active.id) : undefined,
    }
  }, [active, surface])
  React.useLayoutEffect(() => {
    if (!active) return
    const root = document.documentElement
    root.dataset.lanqinTheme = active.id
    return () => {
      delete root.dataset.lanqinTheme
    }
  }, [active])

  // Preserve the mounted application tree when a later poll or settings save
  // returns a different template. Re-entry or an explicit reload adopts it.
  if (active === undefined) {
    return <div className="min-h-svh bg-background" aria-hidden="true" />
  }
  return (
    <ThemeContext.Provider value={{ id: active.id, surface, language, dark, preview: false }}>
      <TemplateLayoutContext.Provider value={context}>{children}</TemplateLayoutContext.Provider>
    </ThemeContext.Provider>
  )
}
