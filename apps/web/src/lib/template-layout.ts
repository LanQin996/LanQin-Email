import { createContext, useContext } from "react"
import { CLASSIC_LAYOUT, type LayoutSurface } from "@/themes/layouts/catalog"
import { resolveFrontTemplate } from "@/themes/layouts/front/registry"

export const publicLayoutKey = ["public-settings"] as const
export const activeAdminLayoutKey = ["site-layout", "admin"] as const
export const managedLayoutsKey = ["admin", "settings", "layouts"] as const

const classicFront = resolveFrontTemplate(CLASSIC_LAYOUT)
export const TemplateLayoutContext = createContext<{
  surface: LayoutSurface
  id: string
  front?: ReturnType<typeof resolveFrontTemplate>
} | null>(null)

export function useFrontTemplate() {
  return useContext(TemplateLayoutContext)?.front ?? classicFront
}

export function useTemplateLayout(surface: LayoutSurface) {
  const active = useContext(TemplateLayoutContext)
  return active?.surface === surface ? active.id : CLASSIC_LAYOUT
}
