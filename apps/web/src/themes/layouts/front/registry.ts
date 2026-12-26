import type { ComponentType } from "react"
import { MinimalDesktop, MinimalReader, MinimalDock, MinimalAuth } from "./minimal"
import { resolveFrontVariants, type FrontVariants } from "@/themes/front-variants"
import {
  ClassicFrontDesktop,
  ClassicFrontReader,
  FrontAuthFrame,
  WorkbenchFrontDesktop,
  WorkbenchFrontReader,
  type FrontAuthSlots,
  type FrontDesktopSlots,
  type FrontReaderSlots,
} from "./front-layout"

export type FrontLayoutTemplate = {
  id: string
  desktop: ComponentType<FrontDesktopSlots>
  reader: ComponentType<FrontReaderSlots>
  auth?: ComponentType<FrontAuthSlots & { layoutId: string }>
}

export const frontTemplateLayouts = {
  minimal: {
    id: "minimal",
    desktop: MinimalDesktop,
    reader: MinimalReader,
    auth: MinimalAuth,
  },
  classic: {
    id: "classic",
    desktop: ClassicFrontDesktop,
    reader: ClassicFrontReader,
    auth: FrontAuthFrame,
  },
  workbench: {
    id: "workbench",
    desktop: WorkbenchFrontDesktop,
    reader: WorkbenchFrontReader,
    auth: FrontAuthFrame,
  },
} satisfies Record<string, FrontLayoutTemplate>

export function getFrontLayoutTemplate(id: string): FrontLayoutTemplate {
  const registry: Readonly<Record<string, FrontLayoutTemplate>> = frontTemplateLayouts
  return Object.prototype.hasOwnProperty.call(registry, id)
    ? registry[id]
    : frontTemplateLayouts.classic
}

export function resolveFrontTemplate(id: string, variants?: FrontVariants) {
  const base = getFrontLayoutTemplate(id)
  const style = resolveFrontVariants(base.id, variants)
  return {
    ...base,
    ...style,
    desktop: getFrontLayoutTemplate(style.desktopId).desktop,
    mobileDock: style.dock ? MinimalDock : undefined,
  }
}
