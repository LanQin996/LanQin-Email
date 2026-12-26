import type { DefaultTheme, ReactTheme, Surface } from "./contract"

const locales = ["zh-CN", "zh-TW", "en"] as const
const slots = {
  front: [
    "desktop",
    "reader",
    "login",
    "register",
    "messageItem",
    "messageDetail",
    "mobileDock",
    "senderAvatar",
    "iconNavigation",
  ],
  admin: ["Shell", "Overview"],
} as const

// A developer contract, not a sandbox. Only reviewed modules are imported.
export function defineTheme<T extends ReactTheme>(theme: T): T {
  if (
    typeof theme.id !== "string" ||
    theme.id.length > 48 ||
    !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(theme.id) ||
    theme.id.trim() !== theme.id
  ) {
    throw new Error("Invalid theme id")
  }
  if (typeof theme.version !== "string" || !theme.version.trim())
    throw new Error("Missing theme version")
  for (const language of locales) {
    const label = typeof theme.name === "string" ? theme.name : theme.name?.[language]
    if (typeof label !== "string" || !label.trim())
      throw new Error("Missing theme name: " + language)
  }
  if (!theme.front && !theme.admin) throw new Error("Theme has no surfaces")
  for (const surface of ["front", "admin"] as const) {
    const components = theme[surface]
    if (components === undefined) continue
    if (!components || !Object.keys(components).length)
      throw new Error("Empty theme surface: " + surface)
    const allowed: readonly string[] = slots[surface]
    for (const [key, value] of Object.entries(components)) {
      if (
        !allowed.includes(key) ||
        (key === "iconNavigation"
          ? typeof value !== "boolean"
          : typeof value !== "function" &&
            !(value && typeof value === "object" && "$$typeof" in value))
      ) {
        throw new Error("Invalid theme slot: " + surface + "." + key)
      }
    }
  }
  return theme
}

export function createThemeRegistry(classic: DefaultTheme, themes: readonly ReactTheme[]) {
  if (classic.id !== "classic") throw new Error("Missing classic theme")
  const registry = new Map<string, ReactTheme>()
  const catalog = [classic, ...themes].map((theme) => {
    defineTheme(theme)
    if (registry.has(theme.id)) throw new Error("Duplicate theme id: " + theme.id)
    registry.set(theme.id, theme)
    const surfaces = (["front", "admin"] as const).filter((area) => !!theme[area])
    return { id: theme.id, name: theme.name, version: theme.version, surfaces }
  })

  function resolve(id: string | undefined, surface: Surface) {
    return id && registry.get(id)?.[surface] ? id : classic.id
  }

  function front(requested?: string) {
    const id = resolve(requested, "front")
    const components = { ...classic.front, ...registry.get(id)?.front }
    // A partial override must not change behavior of the inherited, resizable sidebar.
    const desktopId = components.desktop === classic.front.desktop ? classic.id : id
    return { ...components, id, desktopId }
  }

  function admin(requested?: string) {
    const id = resolve(requested, "admin")
    return { ...classic.admin, ...registry.get(id)?.admin }
  }
  return { catalog, resolve, front, admin }
}
