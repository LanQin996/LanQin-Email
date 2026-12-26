import * as React from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { ThemePackageAppearance } from "@/lib/api-types"
import { ThemePreviewFrame } from "./theme-preview-frame"
import { ThemePreviewSample } from "./theme-preview-sample"
import { uiText, useLanguage } from "@/lib/language"
import { layoutCatalog, type LayoutSurface } from "@/themes/layouts/catalog"
import { themes } from "@/themes/registry"
import { normalizeThemePackage } from "@/themes/runtime-package"
import type { FrontVariants } from "@/themes/front-variants"
import { ThemeVariantControls } from "./theme-variant-controls"

type Props = {
  surface: LayoutSurface
  id: string
  paletteId?: string
  focusReturn?: HTMLElement
  packagePreview?: {
    id: string
    name: string
    appearance: ThemePackageAppearance
    focusReturn?: HTMLElement
  }
  onClose: () => void
}
const pages = {
  front: [
    { id: "mail", name: "邮箱" },
    { id: "login", name: "登录" },
    { id: "register", name: "注册" },
    { id: "profile", name: "个人中心" },
  ],
  admin: [
    { id: "overview", name: "概览" },
    { id: "settings", name: "系统设置" },
  ],
} as const

export function LayoutPreviewDialog({
  surface,
  id,
  paletteId,
  focusReturn,
  packagePreview,
  onClose,
}: Props) {
  useLanguage()
  const [mobile, setMobile] = React.useState(false)
  const [dark, setDark] = React.useState(false)
  const [draft, setDraft] = React.useState<FrontVariants>()
  const [page, setPage] = React.useState<string>(pages[surface][0].id)
  const appearance = React.useMemo(
    () => normalizeThemePackage(packagePreview?.appearance, surface),
    [packagePreview?.appearance, surface]
  )
  const name =
    (paletteId ? themes : layoutCatalog).find((item) => item.id === (paletteId ?? id))?.name ??
    "经典主题"

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          const target = packagePreview?.focusReturn ?? focusReturn
          if (!target?.isConnected) return
          event.preventDefault()
          target.focus()
        }}
        className="max-h-[92dvh] max-w-[min(96vw,68rem)] overflow-auto p-4 sm:p-6"
      >
        <DialogHeader>
          <DialogTitle data-lanqin-i18n-ignore>
            {uiText(paletteId ? "预览基础配色" : "预览模板")} ·{" "}
            {packagePreview?.name ?? uiText(name)}
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {pages[surface].map((item) => (
            <Button
              type="button"
              size="sm"
              variant={page === item.id ? "secondary" : "ghost"}
              aria-pressed={page === item.id}
              onClick={() => setPage(item.id)}
              key={item.id}
            >
              {uiText(item.name)}
            </Button>
          ))}
          <Button
            size="sm"
            type="button"
            variant="outline"
            aria-pressed={mobile}
            onClick={() => setMobile(!mobile)}
          >
            {uiText(mobile ? "桌面尺寸" : "手机尺寸")}
          </Button>
          <Button
            size="sm"
            type="button"
            variant="outline"
            aria-pressed={dark}
            onClick={() => setDark(!dark)}
          >
            {uiText(dark ? "浅色预览" : "深色预览")}
          </Button>
          {surface === "front" && !paletteId && (!packagePreview || appearance) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-expanded={!!draft}
              onClick={() => {
                setDraft(draft ? undefined : (appearance?.variants ?? {}))
                setPage("mail")
              }}
            >
              {uiText(draft ? "结束试配" : "组件试配")}
            </Button>
          )}
        </div>
        {draft ? (
          <ThemeVariantControls
            layout={id}
            appearance={appearance}
            value={draft}
            onChange={(next, key) => {
              setDraft(next)
              setPage("mail")
              if (key === "mobileNavigation") setMobile(true)
              if (key === "navigation") setMobile(false)
            }}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {uiText("预览使用示例数据，不会应用模板")}
          </p>
        )}
        <div
          className="min-w-0"
          data-package-preview={packagePreview?.id}
          data-layout-preview={id}
          data-lanqin-i18n-ignore
        >
          <ThemePreviewFrame
            mobile={mobile}
            dark={dark}
            paletteId={paletteId}
            appearance={appearance}
          >
            <ThemePreviewSample
              id={id}
              surface={surface}
              page={page}
              mobile={mobile}
              variants={draft ?? appearance?.variants}
            />
          </ThemePreviewFrame>
        </div>
      </DialogContent>
    </Dialog>
  )
}
