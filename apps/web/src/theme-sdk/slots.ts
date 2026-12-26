import { createContext, createElement, useContext, type ComponentType, type ReactNode } from "react"
import type {
  AdminOverviewSlots,
  AdminShellSlots,
  AuthProps,
  DockSlots,
  FrontDesktopSlots,
  FrontReaderSlots,
  MessageDetailSlots,
  MessageItemProps,
  SenderAvatarProps,
} from "./contract"

// Only the nearest view may supply content. For example, a reader cannot
// recursively render the desktop's MailboxContent, or a login form in a mail row.
type ViewSlots = {
  desktop: FrontDesktopSlots
  reader: FrontReaderSlots
  messageItem: MessageItemProps
  senderAvatar: SenderAvatarProps
  messageDetail: MessageDetailSlots
  mobileDock: DockSlots
  login: AuthProps
  register: AuthProps
  Shell: AdminShellSlots
  Overview: AdminOverviewSlots
}
type Scope = keyof ViewSlots
type Value = { scope: Scope; slots: ViewSlots[Scope] }
const Context = createContext<Value | null>(null)

export function bindView<K extends Scope>(scope: K, View: ComponentType<ViewSlots[K]>) {
  function HostView(props: ViewSlots[K]) {
    return createElement(
      Context.Provider,
      { value: { scope, slots: props } },
      createElement(View, props)
    )
  }
  HostView.displayName = "LanQin." + scope
  return HostView
}

export function useViewSlots<K extends Scope>(scope: K): ViewSlots[K] {
  const context = useContext(Context)
  if (context?.scope !== scope)
    throw new Error("This LanQin component requires the " + scope + " view")
  return context.slots as ViewSlots[K]
}

export type PartProps = Readonly<{ className?: string }>
export function part<K extends Scope>(
  name: string,
  scope: K,
  select: (slots: ViewSlots[K]) => ReactNode
) {
  function HostPart({ className }: PartProps) {
    const content = select(useViewSlots(scope))
    if (content == null || typeof content === "boolean") return null
    return className ? createElement("div", { className }, content) : content
  }
  HostPart.displayName = name
  return HostPart
}
