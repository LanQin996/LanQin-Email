import { createContext, useContext, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { Globe } from "lucide-react"
import { api } from "@/lib/api"
import { uiText, useLanguage } from "@/lib/language"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"

// Never construct a network URL from mail headers.
const logos = new Map(
  Object.entries(
    import.meta.glob<string>("../assets/senders/*.svg", {
      eager: true,
      query: "?url",
      import: "default",
    })
  ).map(([path, url]) => [path.split("/").pop()!.slice(0, -4), url])
)

const tones = [
  "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
  "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200",
  "bg-cyan-100 text-cyan-900 dark:bg-cyan-950 dark:text-cyan-200",
  "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
  "bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200",
  "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200",
]

function toneFor(address: string) {
  let hash = 0
  for (const c of address.trim().toLowerCase()) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
  return tones[hash % tones.length]
}

const sizes = { small: "size-7 text-xs", medium: "size-8 text-sm", large: "size-10 text-base" }

const AvatarColors = createContext(true)

export function SenderAvatarProvider({ children }: { children: ReactNode }) {
  const settings = useQuery({ queryKey: ["public-settings"], queryFn: api.publicSettings })
  return (
    <AvatarColors.Provider value={settings.data?.senderAvatarColors !== false}>
      {children}
    </AvatarColors.Provider>
  )
}

function WebsiteMark() {
  useLanguage()
  const label = uiText("网站图标，不代表官方认证")
  return (
    <span
      title={label}
      className="absolute -bottom-0.5 -right-0.5 rounded-full bg-background p-0.5 text-muted-foreground"
    >
      <Globe className="size-3" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  )
}

export function MailSenderAvatar({
  name,
  address,
  brand,
  icon,
  remote,
  unread = false,
  size = "medium",
  children,
}: {
  name: string
  address: string
  brand?: string
  icon?: string
  remote?: boolean
  unread?: boolean
  size?: keyof typeof sizes
  children?: ReactNode
}) {
  const colors = useContext(AvatarColors)
  const logo = icon?.startsWith("iVBORw0KGgo")
    ? "data:image/png;base64," + icon
    : brand && logos.get(brand)
  if (!logo && children) return <>{children}</>
  const initial = (name || address).match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() || "?"
  return (
    <span
      aria-hidden={!remote}
      data-lanqin-i18n-ignore
      className={cn("relative inline-flex shrink-0 self-start", sizes[size])}
    >
      <Avatar aria-hidden className={cn(sizes[size], "ring-1 ring-inset ring-foreground/10")}>
        {logo && (
          <AvatarImage
            src={logo}
            alt=""
            className={cn(
              "bg-white object-contain",
              icon || brand === "cloudflare" ? "p-[10%]" : "p-[17%]"
            )}
          />
        )}
        <AvatarFallback
          className={cn(
            "font-semibold",
            colors ? toneFor(address || name) : "bg-muted text-muted-foreground"
          )}
        >
          {initial}
        </AvatarFallback>
      </Avatar>
      {remote && logo && <WebsiteMark />}
      {unread && (
        <span className="absolute -right-0.5 top-0 size-2.5 rounded-full border-2 border-background bg-primary" />
      )}
    </span>
  )
}
