import {
  createThemeRegistry,
  defineTheme,
  type DefaultTheme,
  type ReactTheme,
  type Surface,
  type MessageItemProps,
} from "@lanqin/theme-sdk"
import {
  ClassicFrontDesktop,
  ClassicFrontReader,
  FrontAuthFrame,
  WorkbenchFrontDesktop,
  WorkbenchFrontReader,
} from "./layouts/front/front-layout"
import {
  MinimalDesktop,
  MinimalReader,
  MinimalAuth,
  MinimalDock,
  SenderAvatar,
} from "./layouts/front/minimal"
import { ClassicShell, ClassicOverview } from "./layouts/admin/classic"
import { WorkbenchShell, WorkbenchOverview } from "./layouts/admin/workbench"
import ink from "./ink"

const classic = defineTheme({
  id: "classic",
  name: "经典主题",
  version: "1.0.0",
  front: {
    desktop: ClassicFrontDesktop,
    reader: ClassicFrontReader,
    login: FrontAuthFrame,
    register: FrontAuthFrame,
    messageItem: ({ children }: MessageItemProps) => children,
  },
  admin: { Shell: ClassicShell, Overview: ClassicOverview },
} satisfies DefaultTheme)

const workbench = defineTheme({
  id: "workbench",
  name: "工作台主题",
  version: "1.0.0",
  front: {
    desktop: WorkbenchFrontDesktop,
    reader: WorkbenchFrontReader,
    login: FrontAuthFrame,
    register: FrontAuthFrame,
  },
  admin: { Shell: WorkbenchShell, Overview: WorkbenchOverview },
})

const minimal = defineTheme({
  id: "minimal",
  name: "极简收件箱",
  version: "1.0.0",
  front: {
    desktop: MinimalDesktop,
    reader: MinimalReader,
    login: MinimalAuth,
    register: MinimalAuth,
    mobileDock: MinimalDock,
    senderAvatar: SenderAvatar,
    iconNavigation: true,
  },
})

const builtIn = createThemeRegistry(classic, [workbench, minimal, ink])
const installed = new Map<string, { registry: typeof builtIn; themeId: string; css: string }>()
const registry = (id?: string) => (id && installed.get(id)?.registry) || builtIn
export const nativeThemes = {
  catalog: [...builtIn.catalog],
  resolve: (id: string | undefined, surface: Surface) => registry(id).resolve(id, surface),
  front: (id?: string) => registry(id).front(id),
  admin: (id?: string) => registry(id).admin(id),
}

export const themeAssets = (id: string) => installed.get(id)

export function createBundle(id: string, theme: ReactTheme, css: string) {
  defineTheme(theme)
  const registry = createThemeRegistry(classic, [{ ...theme, id }])
  return { registry, themeId: theme.id, css }
}

// Each content ID owns a stable registry; never replace mounted components on refresh.
export function registerBundle(id: string, theme: ReactTheme, css: string) {
  if (installed.has(id)) return
  const bundle = createBundle(id, theme, css)
  installed.set(id, bundle)
  nativeThemes.catalog.push(bundle.registry.catalog[1])
}
