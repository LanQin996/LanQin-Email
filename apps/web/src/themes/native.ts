import {
  createThemeRegistry,
  defineTheme,
  type DefaultTheme,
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

// Only reviewed source imports belong here. IDs received over HTTP never load modules.
export const nativeThemes = createThemeRegistry(classic, [workbench, minimal, ink])
