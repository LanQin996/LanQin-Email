import * as React from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { LayoutBoundary } from "./layout-boundary"
import { ThemePreviewFrame } from "./theme-preview-frame"
import { ThemePreviewSample } from "./theme-preview-sample"
import { uiText, useLanguage } from "@/lib/language"
import { layoutCatalog, themeName, type LayoutSurface } from "@/themes/layouts/catalog"
import type { createBundle } from "@/themes/native"

type Props = {
  surface: LayoutSurface
  id: string
  bundle?: ReturnType<typeof createBundle>
  focusReturn?: HTMLElement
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

export function LayoutPreviewDialog({ surface, id, bundle, focusReturn, onClose }: Props) {
  const [language] = useLanguage()
  const [mobile, setMobile] = React.useState(false)
  const [dark, setDark] = React.useState(false)
  const [page, setPage] = React.useState<string>(pages[surface][0].id)
  const catalog = bundle?.registry.catalog ?? layoutCatalog
  const name = catalog.find((item) => item.id === id)?.name ?? "经典主题"

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          const target = focusReturn
          if (!target?.isConnected) return
          event.preventDefault()
          target.focus()
        }}
        className="max-h-[92dvh] max-w-[min(96vw,68rem)] overflow-auto p-4 sm:p-6"
      >
        <DialogHeader>
          <DialogTitle data-lanqin-i18n-ignore>
            {uiText("预览主题")} · {themeName(name, language)}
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
        </div>
        <p className="text-sm text-muted-foreground">{uiText("预览使用示例数据，不会应用主题")}</p>
        <div className="min-w-0" data-layout-preview={id} data-lanqin-i18n-ignore>
          <LayoutBoundary layoutId={id} fallback={<p role="alert">{uiText("主题预览失败")}</p>}>
            <ThemePreviewFrame
              id={id}
              surface={surface}
              mobile={mobile}
              dark={dark}
              assets={bundle}
            >
              <ThemePreviewSample
                id={id}
                surface={surface}
                page={page}
                mobile={mobile}
                registry={bundle?.registry}
              />
            </ThemePreviewFrame>
          </LayoutBoundary>
        </div>
      </DialogContent>
    </Dialog>
  )
}
