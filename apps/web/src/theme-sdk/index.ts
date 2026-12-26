import { createContext, useContext } from "react"
import { translateUiText } from "@/lib/language"
import type { Surface, ThemeLanguage, ThemeText } from "./contract"
export type * from "./contract"
export { defineTheme, createThemeRegistry } from "./registry"

export type ThemeEnvironment = Readonly<{
  id: string
  language: ThemeLanguage
  surface: Surface
  dark: boolean
  preview: boolean
}>

export const ThemeContext = createContext<ThemeEnvironment | null>(null)

export function useTheme(): ThemeEnvironment {
  const theme = useContext(ThemeContext)
  if (!theme) throw new Error("useTheme requires the LanQin theme host")
  return theme
}

export function useThemeText(text: string | ThemeText) {
  const { language } = useTheme()
  return typeof text === "string" ? translateUiText(text, language) : text[language]
}
