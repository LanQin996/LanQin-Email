import * as React from "react"
import * as jsx from "react/jsx-runtime"
import * as sdk from "@lanqin/theme-sdk"
import * as ui from "@lanqin/theme-ui"
import { createBundle, registerBundle, themeAssets } from "@/themes/native"
import { request } from "@/lib/api"
import { ApiError } from "@/lib/ui-errors"

export const bundleKey = ["admin", "react-themes"] as const
export const marketKey = ["admin", "theme-market"] as const
export const remoteActionKey = [...marketKey, "remote-action"] as const
const marketPath = "/api/admin/theme-market"
export const themePath = "/api/admin/react-themes"

export function themeActionError(error: Error, fallback: string) {
  if (error instanceof ApiError) {
    if (error.status === 429) return "GitHub 请求已达上限，请稍后再试"
    if (error.status === 403) return "无权执行此操作"
  }
  return fallback
}

export const isBundle = (id: string) => typeof id === "string" && /^zip-[0-9a-f]{40}$/.test(id)
export const isPersonalBuiltIn = (id: string) =>
  ["classic", "workbench", "minimal", "ink"].includes(id)

export type InstalledTheme = {
  id: string
  official?: boolean
  community?: boolean
  themeId: string
  version: string
  name: string | sdk.ThemeText
  surfaces: sdk.Surface[]
}
type RemoteState = {
  remoteEnabled?: boolean
  remoteLocked?: boolean
}

export type InstalledThemes = RemoteState & {
  items: InstalledTheme[]
  disabled: string[]
  configured: boolean
  allowedIds: string[]
}
export const listThemes = ({ signal }: { signal: AbortSignal }) =>
  request<InstalledThemes>(themePath, { signal, cache: "no-store" })

export type MarketTheme = {
  id: string
  themeId: string
  name: sdk.ThemeText
  version: string
  surfaces: sdk.Surface[]
  installed: boolean
  updateAvailable: boolean
  source?: "community" | "official"
  author?: string
  repo?: string
  tag?: string
  sourceCommit?: string
  changelog?: string
  license?: string
  minSdk?: string
}

export type MarketCatalog = RemoteState & {
  items: MarketTheme[]
  catalogConfigured: boolean
  catalogSequence: number
  catalogKeySource?: "official" | "custom" | "disabled" | "invalid"
  catalogFingerprint?: string
}

// Both views must explicitly agree. Older servers and partial responses stay offline.
export function themeNetwork(market?: RemoteState, bundles?: RemoteState) {
  if (market?.remoteLocked === true || bundles?.remoteLocked === true) return "locked"
  if (
    market?.remoteLocked !== false ||
    bundles?.remoteLocked !== false ||
    typeof market.remoteEnabled !== "boolean" ||
    market.remoteEnabled !== bundles.remoteEnabled
  )
    return "unknown"
  return market.remoteEnabled ? "online" : "offline"
}

export async function setThemeNetwork(enabled: boolean) {
  const state = await request<RemoteState>(marketPath + "/remote", {
    method: "POST",
    body: JSON.stringify({ enabled }),
  })
  if (
    state.remoteEnabled !== enabled ||
    typeof state.remoteLocked !== "boolean" ||
    (enabled && state.remoteLocked)
  )
    throw new Error("Unexpected theme network state")
  return { remoteEnabled: state.remoteEnabled, remoteLocked: state.remoteLocked }
}

export function hasCatalogKey(catalog: MarketCatalog) {
  return (
    catalog.catalogConfigured === true &&
    (catalog.catalogKeySource === "official" || catalog.catalogKeySource === "custom") &&
    /^[a-f0-9]{64}$/.test(catalog.catalogFingerprint ?? "")
  )
}

export function reviewedSource({ repo, sourceCommit }: MarketTheme) {
  if (
    !repo ||
    !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?\/[a-zA-Z0-9_.-]{1,100}$/.test(repo) ||
    /\/\.{1,2}$/.test(repo) ||
    !sourceCommit ||
    !/^[a-f0-9]{40}$/.test(sourceCommit)
  )
    return
  return "https://github.com/" + repo + "/tree/" + sourceCommit
}

function marketItemPath(id: string) {
  if (!isBundle(id)) throw new Error("Invalid theme id")
  return marketPath + "/" + id
}

export async function listMarketThemes({ signal }: { signal: AbortSignal }) {
  const catalog = await request<MarketCatalog>(marketPath, {
    signal,
    cache: "no-store",
  })
  if (
    catalog.items.some(
      ({ id, source }) =>
        !isBundle(id) || (source !== undefined && source !== "official" && source !== "community")
    )
  )
    throw new Error("Invalid market catalog")
  // Never present stale community entries as installable after a key change or cache failure.
  if (
    !hasCatalogKey(catalog) ||
    !Number.isSafeInteger(catalog.catalogSequence) ||
    catalog.catalogSequence < 1
  )
    return {
      ...catalog,
      catalogSequence: 0,
      items: catalog.items.filter((item) => item.source !== "community"),
    }
  return catalog
}

export const syncMarketCatalog = () =>
  request<{ sequence: number }>(marketPath + "/sync", {
    method: "POST",
    body: JSON.stringify({}),
    timeoutMs: 30000,
  })

export const installMarketTheme = (id: string) =>
  request<InstalledTheme>(marketItemPath(id) + "/install", {
    method: "POST",
    body: JSON.stringify({}),
    timeoutMs: 30000,
  })

export const checkMarketUpdates = () =>
  request<{
    tag: string
    catalogAvailable: boolean
    updates: { themeId: string; version: string }[]
  }>(marketPath + "/check", {
    method: "POST",
    body: JSON.stringify({}),
    timeoutMs: 20000,
  })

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
let previewImport = 0
export function loadMarketPreview(item: MarketTheme, surface: sdk.Surface) {
  const path = marketItemPath(item.id)
  if (item.source === "community") {
    if (item.installed !== true) throw new Error("Theme not installed")
    return loadInstalledPreview(item, surface)
  }
  return previewBundle(item, surface, path + "/module")
}

type PreviewItem = Pick<InstalledTheme, "id" | "themeId" | "version">

export function loadInstalledPreview(item: PreviewItem, surface: sdk.Surface) {
  if (!isBundle(item.id)) throw new Error("Invalid theme id")
  return previewBundle(item, surface, themePath + "/" + item.id)
}

// Recheck access on every preview, without populating the global site registry
// or reusing another session's import from the browser's ES module map.
async function previewBundle(item: PreviewItem, surface: sdk.Surface, path: string) {
  const url = path + "#preview-" + ++previewImport
  const module = await import(/* @vite-ignore */ url)
  if (typeof module.default !== "function" || typeof module.css !== "string")
    throw new Error("Invalid React theme")
  const theme = module.default(React, jsx, sdk, ui)
  const bundle = createBundle(item.id, theme, module.css)
  if (
    theme.id !== item.themeId ||
    theme.version !== item.version ||
    bundle.registry.resolve(item.id, surface) !== item.id
  )
    throw new Error("Unexpected market theme")
  return bundle
}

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

export async function loadTheme(id: string, surface: sdk.Surface) {
  if (!isBundle(id) || themeAssets(id)) return
  const scope = surface === "front" ? "public" : "me"
  const url = "/api/" + scope + "/react-themes/" + id
  const module = await import(/* @vite-ignore */ url)
  if (typeof module.default !== "function" || typeof module.css !== "string")
    throw new Error("Invalid React theme")
  if (!themeAssets(id)) registerBundle(id, module.default(React, jsx, sdk, ui), module.css)
}
