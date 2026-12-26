import { useState } from "react"
import { createRoot } from "react-dom/client"
import { MemoryRouter } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { LanguageSelector } from "@/components/language-selector"
import { LayoutBoundary } from "@/components/layout-boundary"
import { ThemePreviewFrame } from "@/components/theme-preview-frame"
import { ThemePreviewSample } from "@/components/theme-preview-sample"
import { uiText, useLanguage } from "@/lib/language"
import { layoutCatalog, themeName, type LayoutSurface } from "@/themes/layouts/catalog"
import theme from "@/themes/ink"
import { ComponentLibrary } from "./component-library"
import "./index.css"
import "./themes/classic/styles.css"

const pages = [
  ["front", "mail", "邮箱"],
  ["front", "login", "登录"],
  ["front", "register", "注册"],
  ["front", "profile", "个人中心"],
  ["admin", "overview", "概览"],
  ["admin", "settings", "系统设置"],
] as const

export function Studio() {
  const [language] = useLanguage()
  const [page, setPage] = useState<string>("mail")
  const [mobile, setMobile] = useState(false)
  const [dark, setDark] = useState(false)
  const [compare, setCompare] = useState(false)
  const [library, setLibrary] = useState(false)
  const selected = layoutCatalog.find((item) => item.id === theme.id)!
  const available = pages.filter(([area]) => selected.surfaces.includes(area))
  const [surface, current]: readonly [LayoutSurface, string, string] =
    available.find(([, value]) => page === value) ?? available[0]
  const id = compare ? "classic" : selected.id

  return (
    <main className="mx-auto max-w-screen-2xl space-y-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">
          {themeName(selected.name, language)} · {selected.version}
        </h1>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={library ? "secondary" : "outline"}
            aria-expanded={library}
            onClick={() => setLibrary(!library)}
          >
            {uiText("官方组件库")}
          </Button>
          <LanguageSelector />
        </div>
      </header>
      {library && <ComponentLibrary />}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
        {available.map(([, value, label]) => (
          <Button
            type="button"
            key={value}
            size="sm"
            variant={current === value ? "default" : "ghost"}
            aria-pressed={current === value}
            onClick={() => setPage(value)}
          >
            {uiText(label)}
          </Button>
        ))}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            variant={compare ? "secondary" : "outline"}
            size="sm"
            aria-pressed={compare}
            onClick={() => setCompare(!compare)}
          >
            {uiText("经典主题")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-pressed={mobile}
            onClick={() => setMobile(!mobile)}
          >
            {uiText(mobile ? "桌面尺寸" : "手机尺寸")}
          </Button>
          <Button variant="outline" size="sm" aria-pressed={dark} onClick={() => setDark(!dark)}>
            {uiText(dark ? "浅色预览" : "深色预览")}
          </Button>
        </div>
      </div>
      <LayoutBoundary
        key={current}
        layoutId={id}
        fallback={<p role="alert">{uiText("主题预览失败")}</p>}
      >
        <ThemePreviewFrame id={id} surface={surface} mobile={mobile} dark={dark}>
          <ThemePreviewSample id={id} surface={surface} page={current} mobile={mobile} />
        </ThemePreviewFrame>
      </LayoutBoundary>
    </main>
  )
}

createRoot(document.getElementById("root")!).render(
  <MemoryRouter>
    <Studio />
  </MemoryRouter>
)
