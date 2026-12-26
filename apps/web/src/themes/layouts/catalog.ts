import type { Surface, ThemeLanguage, ThemeText } from "@lanqin/theme-sdk"
import { uiText } from "@/lib/language"
import { nativeThemes } from "../native"

export type LayoutSurface = Surface
export const CLASSIC_LAYOUT = "classic"
export const layoutCatalog = nativeThemes.catalog
export const resolveLayout = nativeThemes.resolve

export function themeName(name: string | ThemeText, language: ThemeLanguage) {
  return typeof name === "string" ? uiText(name, undefined, language) : name[language]
}

export function supportsLayout(id: string | undefined, surface: Surface) {
  return id !== undefined && resolveLayout(id, surface) === id
}
