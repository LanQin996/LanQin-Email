import type { ComponentType } from "react"
import { MinimalDesktop, MinimalReader, MinimalDock, MinimalAuth, type DockSlots } from "./minimal"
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
  mobileDock?: ComponentType<DockSlots>
  iconNavigation?: boolean
  senderAvatars?: boolean
  auth?: ComponentType<FrontAuthSlots & { layoutId: string }>
}

export const frontTemplateLayouts = {
  minimal: {
    id: "minimal",
    desktop: MinimalDesktop,
    reader: MinimalReader,
    mobileDock: MinimalDock,
    iconNavigation: true,
    senderAvatars: true,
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
