import { useState } from "react"
import type * as UI from "@lanqin/theme-ui"
import { Badge, Button } from "@lanqin/theme-ui"
import { uiText, useLanguage } from "@/lib/language"

// These are snippets for a source editor. Never evaluate user code in the inspector.
type Recipe = { parts: (keyof typeof UI)[]; body: string }
const examples = {
  "front.reader": {
    parts: ["MessageList", "MessageReader"],
    body: '<section className="grid min-h-0 flex-1 grid-cols-[36%_minmax(0,1fr)] gap-3">\n  <MessageList className="min-h-0 overflow-hidden" />\n  <MessageReader className="min-h-0 overflow-hidden" />\n</section>',
  },
  "front.desktop": {
    parts: [
      "MailSidebar",
      "MailIdentity",
      "UserMenu",
      "MailboxSwitcher",
      "ComposeButton",
      "ThemeToggle",
      "MailNavigation",
      "NavigationMenu",
      "PrimaryFolders",
      "FolderList",
      "ExternalAccounts",
      "LabelList",
      "MailToolbar",
      "SearchBar",
      "MailboxContent",
    ],
    body: '<div className="flex h-full w-full">\n  <MailSidebar className="w-56 shrink-0" />\n  <section className="flex min-w-0 flex-1 flex-col">\n    <header className="flex flex-wrap gap-2 p-3"><MailToolbar /><SearchBar /></header>\n    <MailboxContent />\n  </section>\n</div>',
  },
  "front.messageItem": {
    parts: ["MessageItemContent"],
    body: '<MessageItemContent className="my-1 overflow-hidden rounded-lg" />',
  },
  "front.messageDetail": {
    parts: ["MessageBody", "AttachmentList"],
    body: '<section>\n  <MessageBody />\n  <AttachmentList className="mt-3" />\n</section>',
  },
  "front.login": {
    parts: ["LoginBrand", "LoginForm", "LoginFooter"],
    body: '<main className="mx-auto max-w-md space-y-6 p-6">\n  <LoginBrand />\n  <LoginForm />\n  <LoginFooter />\n</main>',
  },
  "front.register": {
    parts: ["RegisterBrand", "RegisterForm", "RegisterFooter"],
    body: '<main className="mx-auto max-w-md space-y-6 p-6">\n  <RegisterBrand />\n  <RegisterForm />\n  <RegisterFooter />\n</main>',
  },
  "front.mobileDock": {
    parts: ["MobileMenu", "MobileFolders", "MobileCompose"],
    body: '<footer className="flex shrink-0 items-center gap-2 border-t p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">\n  <MobileMenu /><MobileFolders /><MobileCompose />\n</footer>',
  },
  "admin.Shell": {
    parts: [
      "AdminBrand",
      "AdminAccount",
      "AdminLanguage",
      "AdminSignOut",
      "AdminNavigation",
      "AdminContent",
    ],
    body: '<div className="flex h-svh flex-col">\n  <header className="flex flex-wrap items-center gap-3 p-3">\n    <AdminBrand /><AdminAccount /><AdminLanguage /><AdminSignOut className="w-fit" />\n  </header>\n  <AdminNavigation className="flex overflow-x-auto" />\n  <AdminContent className="min-h-0 flex-1 overflow-auto" />\n</div>',
  },
  "admin.Overview": {
    parts: ["AdminMetrics", "AdminStatus", "AdminDomains", "AdminSetup", "AdminRuntime"],
    body: '<div className="space-y-4">\n  <AdminMetrics className="grid gap-3 md:grid-cols-4" />\n  <AdminStatus />\n  <AdminSetup />\n  <AdminDomains />\n  <AdminRuntime />\n</div>',
  },
  ui: {
    parts: [
      "Button",
      "Badge",
      "Card",
      "CardContent",
      "CardHeader",
      "CardTitle",
      "CardFooter",
      "Avatar",
      "AvatarFallback",
      "Input",
      "Label",
      "Checkbox",
      "Switch",
      "Textarea",
      "Separator",
      "ScrollArea",
      "Skeleton",
      "Tooltip",
      "TooltipContent",
      "TooltipProvider",
      "TooltipTrigger",
      "Select",
      "SelectContent",
      "SelectItem",
      "SelectTrigger",
      "SelectValue",
      "DropdownMenu",
      "DropdownMenuContent",
      "DropdownMenuItem",
      "DropdownMenuSeparator",
      "DropdownMenuTrigger",
      "LanguageSelector",
    ],
    body: '<Card>\n  <CardContent className="flex items-center gap-3 p-4">\n    <Badge>LanQin Email</Badge>\n    <LanguageSelector />\n  </CardContent>\n</Card>',
  },
} satisfies Record<string, Recipe>

type Group = keyof typeof examples
function exampleCode(group: Group) {
  const { parts, body } = examples[group]
  const imports = parts.filter(
    (name) => body.includes("<" + name + " ") || body.includes("<" + name + ">")
  )
  const lines = [
    "import { " + imports.join(", ") + ' } from "@lanqin/theme-ui"',
    "",
    "export function MyView() {",
    "  return (",
    ...body.split("\n").map((line) => "    " + line),
    "  )",
    "}",
  ]
  if (group !== "ui") {
    const [area, key] = group.split(".")
    lines.unshift('import { defineTheme } from "@lanqin/theme-sdk"')
    lines.push(
      "",
      "export default defineTheme({",
      '  id: "my-desk", name: "My Desk", version: "1.0.0",',
      "  " + area + ": { " + key + ": MyView },",
      "})"
    )
  }
  return lines.join("\n")
}

function CopyExample({ code }: { code: string }) {
  const [status, setStatus] = useState<string>()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span role="status" className="text-sm">
        {status && uiText(status)}
      </span>
      <Button
        size="sm"
        variant="outline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code)
            setStatus("已复制")
          } catch {
            setStatus("复制失败，请手动复制")
          }
        }}
      >
        {uiText("复制示例")}
      </Button>
    </div>
  )
}

export function ComponentLibrary() {
  useLanguage()
  const [group, choose] = useState<Group>("front.reader")
  const code = exampleCode(group)
  return (
    <section
      aria-label={uiText("官方组件库")}
      className="grid min-w-0 gap-4 rounded-xl border bg-card p-4 md:grid-cols-[13rem_minmax(0,1fr)]"
    >
      <nav className="flex gap-1 overflow-x-auto md:flex-col" aria-label={uiText("官方组件库")}>
        {(Object.keys(examples) as Group[]).map((key) => (
          <Button
            key={key}
            size="sm"
            className="shrink-0 justify-start font-mono"
            variant={group === key ? "secondary" : "ghost"}
            aria-pressed={key === group}
            onClick={() => choose(key)}
          >
            {key === "ui" ? uiText("基础控件") : key}
          </Button>
        ))}
      </nav>
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="font-mono text-sm">{"@lanqin/theme-ui"}</strong>
          <CopyExample key={group} code={code} />
        </div>
        <div className="flex flex-wrap gap-2">
          {examples[group].parts.map((name) => (
            <Badge key={name} variant="outline" className="font-mono">
              {name}
            </Badge>
          ))}
        </div>
        <pre
          className="max-h-72 overflow-auto rounded-md bg-muted p-4 text-xs leading-5"
          tabIndex={0}
        >
          <code>{code}</code>
        </pre>
      </div>
    </section>
  )
}
