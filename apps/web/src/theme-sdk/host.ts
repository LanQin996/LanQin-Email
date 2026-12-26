import type { DefaultTheme, ReactTheme } from "./contract"
import { createThemeRegistry as createRegistry } from "./registry"
import { bindView } from "./slots"

// Bind once at startup, never during render: a language change, query refresh
// or another tab saving preferences must not remount the host's forms.
export function createThemeRegistry(classic: DefaultTheme, themes: readonly ReactTheme[]) {
  const registry = createRegistry(classic, themes)
  const front = new Map(
    registry.catalog.map(({ id }) => {
      const view = registry.front(id)
      return [
        id,
        {
          ...view,
          desktop: bindView("desktop", view.desktop),
          reader: bindView("reader", view.reader),
          login: bindView("login", view.login),
          register: bindView("register", view.register),
          messageItem: bindView("messageItem", view.messageItem),
          senderAvatar: view.senderAvatar && bindView("senderAvatar", view.senderAvatar),
          messageDetail: view.messageDetail && bindView("messageDetail", view.messageDetail),
          mobileDock: view.mobileDock && bindView("mobileDock", view.mobileDock),
        },
      ] as const
    })
  )
  const admin = new Map(
    registry.catalog.map(({ id }) => {
      const view = registry.admin(id)
      return [
        id,
        {
          Shell: bindView("Shell", view.Shell),
          Overview: bindView("Overview", view.Overview),
        },
      ] as const
    })
  )
  return {
    ...registry,
    front: (id?: string) => front.get(registry.resolve(id, "front"))!,
    admin: (id?: string) => admin.get(registry.resolve(id, "admin"))!,
  }
}
