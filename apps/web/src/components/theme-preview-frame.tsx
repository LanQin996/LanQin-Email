import * as React from "react"
import { createPortal } from "react-dom"
import { useQuery } from "@tanstack/react-query"
import { api, type ThemePackageAppearance } from "@/lib/api"
import { uiText, useLanguage } from "@/lib/language"
import { publicLayoutKey } from "@/lib/template-layout"
import { runtimeThemeCSS } from "@/themes/runtime-package"
import { resolveThemeId, themes } from "@/themes/registry"

type Props = {
  mobile: boolean
  dark: boolean
  paletteId?: string
  appearance?: ThemePackageAppearance
  children: React.ReactNode
}

// Use a separate viewport for real media queries. Only bundled styles and
// validated tokens enter the document, never the current admin package.
export function ThemePreviewFrame({ mobile, dark, paletteId, appearance, children }: Props) {
  const [language] = useLanguage()
  const [doc, setDoc] = React.useState<Document>()
  const host = React.useRef<HTMLDivElement>(null)
  const [available, setAvailable] = React.useState(0)
  const width = mobile ? 390 : 1366
  const height = mobile ? 844 : 850
  const scale = Math.min(1, available / width)
  // SiteTitleSync owns the public settings request.
  const site = useQuery({ queryKey: publicLayoutKey, queryFn: api.publicSettings, enabled: false })
  const palette = resolveThemeId(paletteId ?? site.data?.themeId, themes)

  React.useLayoutEffect(() => {
    const container = host.current
    if (!container) return
    const resize = new ResizeObserver(() => setAvailable(container.clientWidth))
    resize.observe(container)
    return () => resize.disconnect()
  }, [])

  React.useLayoutEffect(() => {
    if (!doc) return
    const root = doc.documentElement
    root.lang = language
    root.classList.toggle("dark", dark)
    root.dataset.lanqinTheme = palette
    if (!appearance) return
    const style = doc.createElement("style")
    style.textContent = runtimeThemeCSS(appearance)
    doc.head.append(style)
    return () => style.remove()
  }, [doc, language, dark, palette, appearance])

  return (
    <div
      ref={host}
      className="mx-auto w-full overflow-hidden rounded-md border"
      style={{ maxWidth: width + 2, height: height * scale + 2 }}
    >
      <iframe
        sandbox="allow-same-origin"
        title={uiText("预览模板")}
        tabIndex={-1}
        className="pointer-events-none block origin-top-left border-0"
        style={{ width, height, transform: `scale(${scale})` }}
        srcDoc="<!doctype html><html><head></head><body inert></body></html>"
        onLoad={(event) => {
          const frame = event.currentTarget.contentDocument
          if (!frame) return
          for (const link of document.head.querySelectorAll<HTMLLinkElement>(
            'link[rel="stylesheet"]'
          )) {
            if (new URL(link.href).origin === location.origin)
              frame.head.append(link.cloneNode(true))
          }
          if (import.meta.env.DEV) {
            for (const style of document.head.querySelectorAll("style[data-vite-dev-id]")) {
              frame.head.append(style.cloneNode(true))
            }
          }
          setDoc(frame)
        }}
      />
      {doc && createPortal(children, doc.body)}
    </div>
  )
}
