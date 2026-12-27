import * as React from "react"
import * as jsx from "react/jsx-runtime"
import * as sdk from "@lanqin/theme-sdk"
import * as ui from "@lanqin/theme-ui"
import { registerBundle, themeAssets } from "@/themes/native"
import { request } from "@/lib/api"

export const bundleKey = ["admin", "react-themes"] as const
export const themePath = "/api/admin/react-themes"
export const isBundle = (id: string) => /^zip-[0-9a-f]{40}$/.test(id)

export type InstalledTheme = {
  id: string
  themeId: string
  version: string
  name: string | sdk.ThemeText
  surfaces: sdk.Surface[]
}
export type InstalledThemes = { items: InstalledTheme[]; disabled: string[]; configured: boolean }
export const listThemes = () => request<InstalledThemes>(themePath)

// The API serves only signature-verified, content-addressed native modules.
// Never pass a filename, repository, manifest URL or user-supplied path to import().
export async function loadTheme(id: string, surface: sdk.Surface | "preview") {
  if (!isBundle(id) || themeAssets(id)) return
  const scope = surface === "front" ? "public" : surface === "admin" ? "me" : "admin"
  const url = "/api/" + scope + "/react-themes/" + id
  const module = await import(/* @vite-ignore */ url)
  if (typeof module.default !== "function" || typeof module.css !== "string")
    throw new Error("Invalid React theme")
  if (!themeAssets(id)) registerBundle(id, module.default(React, jsx, sdk, ui), module.css)
}
