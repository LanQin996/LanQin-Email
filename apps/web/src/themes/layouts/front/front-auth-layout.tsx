import { LayoutBoundary } from "@/components/layout-boundary"
import type { FrontAuthSlots } from "@lanqin/theme-sdk"
import { FrontAuthFrame } from "./front-layout"
import { resolveFrontTemplate } from "./registry"

export function FrontAuthLayout({
  layoutId,
  page,
  template = resolveFrontTemplate(layoutId),
  ...slots
}: FrontAuthSlots & {
  layoutId: string
  page: "login" | "register"
  template?: ReturnType<typeof resolveFrontTemplate>
}) {
  const Auth = template[page]
  return (
    <LayoutBoundary
      layoutId={template.id}
      fallback={<FrontAuthFrame layoutId="classic" {...slots} />}
    >
      <Auth layoutId={template.id} {...slots} />
    </LayoutBoundary>
  )
}
