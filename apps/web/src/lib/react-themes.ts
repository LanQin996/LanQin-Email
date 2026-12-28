import * as React from "react"
import * as jsx from "react/jsx-runtime"
import * as sdk from "@lanqin/theme-sdk"
import * as ui from "@lanqin/theme-ui"
import { createBundle, registerBundle, themeAssets } from "@/themes/native"
import { request } from "@/lib/api"

export const bundleKey = ["admin", "react-themes"] as const
export const themePath = "/api/admin/react-themes"
export const isBundle = (id: string) => /^zip-[0-9a-f]{40}$/.test(id)
export const isPersonalBuiltIn = (id: string) =>
  ["classic", "workbench", "minimal", "ink"].includes(id)

export type InstalledTheme = {
  id: string
  themeId: string
  version: string
  name: string | sdk.ThemeText
  surfaces: sdk.Surface[]
}
export type InstalledThemes = {
  items: InstalledTheme[]
  disabled: string[]
  configured: boolean
  allowedIds: string[]
}
export const listThemes = () => request<InstalledThemes>(themePath)

type ThemePreference = { themeId: string }
export const personalThemeKey = ["personal-theme"] as const
export const personalThemeQuery = (userId?: string) => ({
  queryKey: [...personalThemeKey, userId, "preference"] as const,
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    request<ThemePreference>("/api/me/theme", { signal, cache: "no-store" }),
  enabled: !!userId,
  retry: false,
  gcTime: 0,
})
export const selectableThemesQuery = (userId: string) => ({
  queryKey: [...personalThemeKey, userId, "options"] as const,
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    request<{ items: InstalledTheme[] }>("/api/me/themes", { signal, cache: "no-store" }),
  retry: false,
  gcTime: 0,
})
export const savePersonalTheme = (themeId: string) =>
  request<ThemePreference>("/api/me/theme", {
    method: "POST",
    body: JSON.stringify({ themeId }),
  })

// The API serves only signature-verified, content-addressed native modules.
// Never pass a filename, repository, manifest URL or user-supplied path to import().
let personalImport = 0
export async function loadPersonalTheme(id: string) {
  if (!isBundle(id)) throw new Error("Invalid theme id")
  // A fragment isolates the browser's ES module map without sending user IDs.
  // Keep the registry in this layout session, never in the shared site catalog.
  const url = "/api/me/themes/" + id + "#session-" + ++personalImport
  const module = await import(/* @vite-ignore */ url)
  if (typeof module.default !== "function" || typeof module.css !== "string")
    throw new Error("Invalid React theme")
  const bundle = createBundle(id, module.default(React, jsx, sdk, ui), module.css)
  if (bundle.registry.resolve(id, "front") !== id) throw new Error("Invalid front theme")
  return bundle
}

export async function loadTheme(id: string, surface: sdk.Surface | "preview") {
  if (!isBundle(id) || themeAssets(id)) return
  const scope = surface === "front" ? "public" : surface === "admin" ? "me" : "admin"
  const url = "/api/" + scope + "/react-themes/" + id
  const module = await import(/* @vite-ignore */ url)
  if (typeof module.default !== "function" || typeof module.css !== "string")
    throw new Error("Invalid React theme")
  if (!themeAssets(id)) registerBundle(id, module.default(React, jsx, sdk, ui), module.css)
}
