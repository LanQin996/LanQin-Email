import * as React from "react"
import { createPortal } from "react-dom"
import { ThemeContext, type Surface } from "@lanqin/theme-sdk"
import { uiText, useLanguage } from "@/lib/language"
import { themeAssets } from "@/themes/native"

type Props = {
  mobile: boolean
  dark: boolean
  id: string
  assets?: { themeId: string; css: string }
  surface: Surface
  children: React.ReactNode
}

// A separate viewport for media queries. React components run in the host,
// so the preview uses reviewed code and synthetic slots only.
export function ThemePreviewFrame({
  mobile,
  dark,
  id,
  surface,
  children,
  assets = themeAssets(id),
}: Props) {
  const themeId = assets?.themeId ?? id
  const [language] = useLanguage()
  const [doc, setDoc] = React.useState<Document>()
  const host = React.useRef<HTMLDivElement>(null)
  const [available, setAvailable] = React.useState(0)
  const width = mobile ? 390 : 1366
  const height = mobile ? 844 : 850
  const scale = Math.min(1, available / width)

  React.useLayoutEffect(() => {
    const container = host.current
    if (!container) return
    const resize = new ResizeObserver(() => setAvailable(container.clientWidth))
    resize.observe(container)
    return () => resize.disconnect()
  }, [])

  React.useLayoutEffect(() => {
    if (!doc || !import.meta.env.DEV) return
    const sync = () => {
      const selector = "style[data-vite-dev-id]"
      doc.head.querySelectorAll(selector).forEach((style) => style.remove())
      document.head
        .querySelectorAll(selector)
        .forEach((style) => doc.head.append(style.cloneNode(true)))
    }
    sync()
    const watcher = new MutationObserver(sync)
    watcher.observe(document.head, { childList: true, subtree: true, characterData: true })
    return () => watcher.disconnect()
  }, [doc])

  React.useLayoutEffect(() => {
    if (!doc) return
    const root = doc.documentElement
    root.lang = language
    root.classList.toggle("dark", dark)
    root.dataset.lanqinTheme = themeId
  }, [doc, language, dark, themeId])

  return (
    <div
      ref={host}
      className="mx-auto w-full overflow-hidden rounded-md border"
      style={{ maxWidth: width + 2, height: height * scale + 2 }}
    >
      <iframe
        sandbox="allow-same-origin"
        title={uiText("预览主题")}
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
          setDoc(frame)
        }}
      />
      {doc &&
        createPortal(
          <ThemeContext.Provider value={{ id: themeId, surface, language, dark, preview: true }}>
            {assets?.css && <style>{assets.css}</style>}
            {children}
          </ThemeContext.Provider>,
          doc.body
        )}
    </div>
  )
}
