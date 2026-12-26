import type { ThemePackageAppearance } from "../lib/api-types"
import { readThemeTokens } from "./contract"
import { readFrontVariants } from "./front-variants"

export function normalizeThemePackage(
  value: unknown,
  surface: "front" | "admin"
): ThemePackageAppearance | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined
  const { layout, light, dark, variants } = value as Partial<ThemePackageAppearance>
  if (surface !== "front" && variants !== undefined) return undefined
  if (
    layout !== "classic" &&
    layout !== "workbench" &&
    !(surface === "front" && layout === "minimal")
  )
    return undefined
  try {
    return {
      layout,
      light: readThemeTokens(light, "light"),
      dark: readThemeTokens(dark, "dark"),
      ...(variants === undefined ? {} : { variants: readFrontVariants(variants) }),
    }
  } catch {
    return undefined
  }
}

export function themePackageVariables(
  appearance: ThemePackageAppearance,
  mode: "light" | "dark"
): Record<`--${string}`, string> {
  try {
    return Object.fromEntries(
      Object.entries(readThemeTokens(appearance[mode], mode)).map(([key, value]) => [
        `--${key}`,
        value,
      ])
    )
  } catch {
    return {}
  }
}

export function runtimeThemeCSS(appearance: ThemePackageAppearance): string {
  const rule = (selector: string, mode: "light" | "dark") =>
    `${selector} {${Object.entries(themePackageVariables(appearance, mode))
      .map(([property, value]) => `${property}: ${value};`)
      .join("")}}`
  // The theme applies to the active surface, including dialogs portaled into
  // the body. Specificity makes runtime tokens override the bundled palette.
  return (
    rule("html:root[data-lanqin-theme]:not(.dark)", "light") +
    rule("html:root[data-lanqin-theme].dark", "dark")
  )
}
