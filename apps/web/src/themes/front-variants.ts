// Mirrors validFrontVariant in the API. No manifest string is used as CSS,
// a module name, or a component lookup outside this fixed set.
export const choices = {
  navigation: ["sidebar", "top", "rail"],
  messageList: ["divided", "cards"],
  avatars: ["initials", "none"],
  density: ["comfortable", "compact"],
  mobileNavigation: ["header", "dock"],
} as const

export type FrontVariants = {
  [K in keyof typeof choices]?: (typeof choices)[K][number]
}

export function readFrontVariants(value: unknown): FrontVariants {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected front variants")
  }
  const entries = Object.entries(value)
  for (const [key, option] of entries) {
    if (
      !Object.prototype.hasOwnProperty.call(choices, key) ||
      !(choices[key as keyof FrontVariants] as readonly unknown[]).includes(option)
    ) {
      throw new Error("Unsupported front variant")
    }
  }
  return Object.fromEntries(entries)
}

const desktopLayouts = { sidebar: "classic", top: "workbench", rail: "minimal" } as const

export function frontManifest(
  layout: string,
  variants: FrontVariants,
  colors?: { light: Record<string, string>; dark: Record<string, string> }
) {
  // Only export the front draft: no admin appearance, source URL or install metadata.
  return {
    id: `my-${layout}`,
    name: `My ${layout}`,
    apiVersion: 2,
    version: "1.0.0",
    surfaces: {
      front: {
        layout,
        variants: readFrontVariants(variants),
        light: colors?.light ?? {},
        dark: colors?.dark ?? {},
      },
    },
  }
}

// Keep the reader and auth frame of the base layout. Navigation only switches
// the outer desktop shell; mobile controls and row styles remain independent.
export function resolveFrontVariants(id: string, variants: FrontVariants = {}) {
  const minimal = id === "minimal"
  const desktopId = variants.navigation ? desktopLayouts[variants.navigation] : id
  return {
    desktopId,
    iconNavigation: desktopId === "minimal",
    dock: variants.mobileNavigation ? variants.mobileNavigation === "dock" : minimal,
    senderAvatars: variants.avatars ? variants.avatars === "initials" : minimal,
    messageList: variants.messageList,
    density: variants.density,
    minimal,
  }
}

export type FrontStyle = ReturnType<typeof resolveFrontVariants>

// The compact view is also used on phones. Density does not change the user's
// choice of one-pane vs. split reading, or hide checkboxes and actions.
export function messageRowStyles(style: FrontStyle, compactView: boolean) {
  const cards = style.messageList === "cards"
  const inset = style.messageList === undefined && style.minimal && !compactView
  return [
    cards && "mx-2 my-2 rounded-lg border bg-card px-3 text-card-foreground",
    inset && "mx-2 my-1 rounded-lg border-b-0 px-3 py-3",
    style.density === "compact" && "py-1.5",
    style.density === "comfortable" && "py-4",
    compactView && style.density === "compact" && "sm:py-1",
    compactView && style.density === "comfortable" && "sm:py-3",
  ]
}
