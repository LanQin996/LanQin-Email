# React theme development for LanQin Email

[简体中文](themes.md) · [SDK types](../apps/web/src/theme-sdk/contract.ts) · [Component exports](../apps/web/src/theme-sdk/ui.ts) · [Ink example](../apps/web/src/themes/ink/)

Build **My Desk**: a split reader with a 36% message list, a bottom bar on phones and a custom admin overview. Everything else inherits Classic. LanQin still handles authentication, authorization, mail operations and isolated message rendering.

Ship reviewed React source in the Web build or produce a signed ZIP (unreleased). Select themes under **System settings → Appearance → Theme center**.

## 1. Start the studio

Use Node.js 24 LTS, pnpm 10.34.10 and a system `tar` command for source archives. The studio requires no API, database or mail server. Generate the project from the revision you plan to deploy.

Run from the repository root. The destination must not exist, and its parent directory must already exist.

```sh
pnpm --dir apps/web run create:theme ../../../my-lanqin-theme
cd ../my-lanqin-theme
pnpm install
pnpm dev
```

The generator resolves its argument from `apps/web`, so the new project is a sibling of the repository. You can pass a quoted absolute path instead. If you already have a starter ZIP, extract it, enter the directory with `package.json` and run only the last two commands.

Open the local URL Vite prints. The studio starts with **Ink**. Use **Component library** to browse each view and copy TSX examples. Compare against Classic and switch language, viewport and color mode. Only the areas declared by your theme appear.

![Component library, reader example and synthetic inbox in the standalone studio](screenshots/theme-studio-en.png)

| File in the generated project | Purpose |
| --- | --- |
| `src/themes/ink/index.tsx` | Entry point. Default-export the result of `defineTheme`. |
| `src/themes/ink/views.tsx` | React views. You may split these into more local TS and TSX files. |
| `src/themes/ink/ink.css` | Styles imported by the entry point. |
| `src/theme-sdk/` | Host types, hooks and UI exports. These are not part of the theme archive. |
| `src/studio.tsx`, `src/component-library.tsx` | Preview and snippet browser, not production mail pages. |

Keep the **folder** named `ink` in the starter: the studio and packaging script use that path. The **ID** identifies your theme in the web app. Give the theme its own folder when integrating it into the main repository.

## 2. Build My Desk

Replace these three files **in the generated project**, not the original Ink example in the repository. For a reader-only theme, keep just `front.reader`, remove the unused imports and omit `admin` entirely.

### `src/themes/ink/index.tsx`

```tsx
import { defineTheme } from "@lanqin/theme-sdk"
import { DeskDock, DeskOverview, DeskReader } from "./views"
import "./ink.css"

const desk = defineTheme({
  id: "my-desk",
  name: "My Desk",
  version: "1.0.0",
  front: { reader: DeskReader, mobileDock: DeskDock },
  admin: { Overview: DeskOverview },
})

export default desk
```

### `src/themes/ink/views.tsx`

```tsx
import { useTheme, useThemeText } from "@lanqin/theme-sdk"
import {
  AdminDomains,
  AdminMetrics,
  AdminRuntime,
  AdminSetup,
  AdminStatus,
  Badge,
  MessageList,
  MessageReader,
  MobileCompose,
  MobileFolders,
  MobileMenu,
} from "@lanqin/theme-ui"

export function DeskReader() {
  const { dark } = useTheme()
  return (
    <section
      className="grid min-h-0 flex-1 grid-cols-[36%_minmax(0,1fr)] gap-3 p-3"
      data-desk-mode={dark ? "dark" : "light"}
    >
      <MessageList className="min-h-0 overflow-hidden rounded-lg border" />
      <MessageReader className="min-h-0 overflow-hidden rounded-lg border bg-card text-card-foreground" />
    </section>
  )
}

export function DeskDock() {
  return (
    <footer className="flex shrink-0 items-center gap-2 border-t px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <MobileMenu />
      <MobileFolders />
      <MobileCompose />
    </footer>
  )
}

export function DeskOverview() {
  const title = useThemeText("运行概览")
  return (
    <div className="space-y-4">
      <Badge data-lanqin-i18n-ignore>{title}</Badge>
      <AdminMetrics className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" />
      <AdminStatus />
      <AdminSetup />
      <AdminDomains />
      <AdminRuntime />
    </div>
  )
}
```

### `src/themes/ink/ink.css`

```css
html[data-lanqin-theme="my-desk"]:not(.dark) {
  --primary: 152 26% 22%;
  --primary-foreground: 0 0% 100%;
  --radius: 0.75rem;
}

html[data-lanqin-theme="my-desk"].dark {
  --primary: 145 24% 78%;
  --primary-foreground: 150 10% 12%;
  --radius: 0.75rem;
}
```

**Check the result:** the heading should read `My Desk · 1.0.0`. Look for the split reader on desktop and a bottom bar on the phone. Overview should show the metrics and status panels. Switch language and color mode. Login and registration still use the Classic structure. The studio uses synthetic, non-interactive content. It cannot verify real authentication, authorization, downloads or delivery.

## 3. SDK and component reference

`@lanqin/theme-sdk` and `@lanqin/theme-ui` are **local Vite and TypeScript aliases**. Do not install similarly named npm packages or ship another copy of React. The SDK provides registration, hooks and types. The UI module provides host controls, reusable primitives and the `cn` class helper.

| Field | Contract |
| --- | --- |
| `id` | Unique, at most 48 characters, matching `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`. Built-ins use `classic`, `workbench`, `minimal` and `ink`. |
| `name` | Non-empty string or an object with non-empty `zh-CN`, `zh-TW` and `en` names. A stable brand name can be a string. |
| `version` | Non-empty string. Use semantic versions for releases. Settings reference the selected ID, not the version string. |
| `front`, `admin` | Declare at least one non-empty area. Keys are case-sensitive. Pass component references, not JSX instances. The one boolean option is `front.iconNavigation`. |

`defineTheme` validates metadata and slots. The host calls `createThemeRegistry` at startup or when loading a signed package. It merges overrides with Classic for each supported area. Omitted areas have no selection card. Optional slots such as avatars and bottom bars are not automatically added.

### Choose the right view

Host components consume slots from the **nearest registered view**. Put `MailboxContent` in `desktop`. The host chooses what to render there based on the page, authorization and reading mode. Put `MessageList` and `MessageReader` in `reader`, not in `desktop`. Accessing the wrong scope raises an error. You can use slot props directly instead of the UI components; never render both copies of a slot.

| Registration key | Props | Host components and responsibilities |
| --- | --- | --- |
| `front.desktop` | `FrontDesktopSlots` | Shared by mail and personal settings. Use `MailSidebar`, `MailToolbar`, `SearchBar` and `MailboxContent`. Personal settings may omit mail-only controls. |
| `front.reader` | `FrontReaderSlots` | `MessageList` and `MessageReader` in desktop split mode. Compact mode and phones bypass this view. |
| `front.messageItem` | `MessageItemProps` | Style using `active`, `unread`, `compact`; preserve `MessageItemContent` for selection, stars and context actions. |
| `front.messageDetail` | `MessageDetailSlots` | `MessageBody` and `AttachmentList` in split, compact and phone views. Never construct download URLs or render raw message HTML. |
| `front.senderAvatar` | `SenderAvatarProps` | Render locally from `name` and `unread`; do not send sender data to an avatar service. |
| `front.mobileDock` | `DockSlots` | `MobileMenu`, `MobileFolders`, `MobileCompose`. The host hides the dock when reading. Compose can be absent. |
| `front.login` | `AuthProps` | Keep `LoginBrand`, `LoginForm` and `LoginFooter`. Never intercept credentials or submit events. |
| `front.register` | `AuthProps` | Keep `RegisterBrand`, `RegisterForm` and `RegisterFooter`, including the registration-closed state. |
| `admin.Shell` | `AdminShellSlots` | Keep `AdminBrand`, `AdminAccount`, `AdminLanguage`, `AdminSignOut`, `AdminNavigation` and `AdminContent`. Use only filtered links. |
| `admin.Overview` | `AdminOverviewSlots` | `AdminMetrics`, `AdminStatus`, `AdminSetup`, `AdminDomains` and `AdminRuntime` can be empty according to permissions. |

For a custom desktop, replace the full sidebar with `MailIdentity`, `PrimaryFolders` and `MailNavigation`, or use `UserMenu`, `MailboxSwitcher`, `ComposeButton`, `ThemeToggle`, `NavigationMenu`, `FolderList`, `ExternalAccounts` and `LabelList` individually. Avoid duplicate controls. The `iconNavigation` flag changes the navigation controls, not the shell. Preserve access to secondary folders, settings, external accounts and labels at narrow widths. See [Minimal](../apps/web/src/themes/layouts/front/minimal.tsx).

Most host components render the supplied node directly. Passing `className` adds a wrapping div. Missing content produces no wrapper. `AdminNavigation` and `ThemeToggle` apply the class to their nav or button instead. For all primitives, see [UI exports](../apps/web/src/theme-sdk/ui.ts) or the studio's **Primitives** tab.

## 4. Styling, translation and trust

- `useTheme()` returns `id`, `surface` (front/admin), `language`, `dark` and `preview`. Prefer these values and CSS media queries to inspecting the parent window. Avoid writes, analytics and requests in previews.
- `useThemeText()` accepts an existing key or a three-language object. The example reuses a host dictionary key. Coordinate new entries in the [host dictionary](../apps/web/src/lib/ui-translations.json) and the studio copy; the archive does not contain this file. The repository also scans Chinese string literals in TSX. Use `data-lanqin-i18n-ignore` where appropriate to avoid translating content twice. Never translate filenames, addresses, subjects or bodies as UI text.
- Stylesheets are shared. Scope selectors to the theme ID, use [Classic tokens](../apps/web/src/themes/classic/styles.css) and semantic Tailwind colors. Color variables contain HSL channels without `hsl()`. Use complete class strings. Test focus, long subjects, overflow and both color modes. Nested grid and flex layouts often need `min-h-0` and `min-w-0`.
- Use the provided [shadcn controls](../apps/web/SHADCN_RULES.md) with accessible labels and keyboard support. Preserve host authorization, login forms, sandboxed message bodies and attachment controls. Do not inspect credentials or sessions, send mail data to third parties or load external scripts.
- **Review before running.** Themes have application privileges. Even inactive, statically imported modules can execute top-level code. Types, error boundaries and preview iframes do not sandbox untrusted React. Do not run arbitrary install or build scripts.

## 5. Package and hand off

### Signed ZIP (unreleased)

Run these commands in the standalone project. Generate the Ed25519 key once; repeat only the second command for updates. Keep the private key outside the project. Never commit it or send it to the site.

```sh
pnpm run theme:keygen ../publisher.pem
pnpm run theme:zip ../publisher.pem
```

Give `dist/<id>.zip` (1 MiB maximum) to a super admin or attach it to a public GitHub Release. GitHub’s automatic source ZIP is not installable. Verify the public key separately, set the printed `LANQIN_THEME_PUBLIC_KEYS` in the API environment (comma-separated Base64 SPKI keys), then restart the API or recreate its container. An empty value disables ZIP themes.

In Theme center, a super admin can upload the ZIP or enter `owner/repo` and a tag (blank for the latest stable release), list assets and install one. **Even preview runs theme code with app privileges.** Review it first. Installation does not activate it. Settings viewers can preview; applying per area requires `admin.settings.update`. To roll back, select the previous package or Classic. A super admin can uninstall a package only after both areas stop using it.

### Source handoff

From the standalone project:

```sh
pnpm run check
pnpm build
tar -tzf dist/react-theme-source.tar.gz
pnpm preview
```

The starter check runs the component rules and TypeScript. The build repeats these checks, builds the studio and packages the source. `pnpm preview` serves the built studio locally. Stop with Ctrl+C. Do not deploy this preview site as webmail.

The archive should contain `index.tsx`, `views.tsx` and `ink.css` at its root. The packager includes **all** files under `src/themes/ink/` and only accepts `.ts`, `.tsx` and `.css`. Names must start with an ASCII letter, digit or underscore; subsequent characters can also include periods or hyphens. No symlinks, dotfiles, images, fonts or JSON files. Inspect the archive before sharing.

Send maintainers the source or **`dist/react-theme-source.tar.gz`**, ID and version, supported areas, target repository revision, translation changes, screenshots with synthetic data and test results. Do not include dependencies, credentials or real mail.

## 6. Integrate and verify a built-in theme

1. Inspect the archive listing and review paths, imports, side effects, network access and CSS scope in isolation. Reject unsafe paths and unexpected files. Copy only reviewed sources.
2. In the **mail repository**, create `apps/web/src/themes/my-desk/`. Place the three files directly inside. Keep the original Ink theme intact and preserve the relative imports.
3. In [native.ts](../apps/web/src/themes/native.ts), add the import with the other imports and update the existing registry call:

```diff
+import desk from "./my-desk"

-const builtIn = createThemeRegistry(classic, [workbench, minimal, ink])
+const builtIn = createThemeRegistry(classic, [workbench, minimal, ink, desk])
```

4. From the repository root:

```sh
pnpm install --frozen-lockfile --filter lanqin-email-web...
pnpm --dir apps/web run check
```

The full check covers shadcn rules, translations, ESLint, formatting, theme tests, TypeScript and Vite. `pnpm --dir apps/web run check:themes` alone is not enough.

5. Deploy the new **Web build** to a test instance with a matching API. Under **System settings → Appearance → Theme center**, preview My Desk and apply it to one or both areas. Reopen the area or reload after saving drafts. The server does not scan theme folders.

| Test | Expected behavior |
| --- | --- |
| Login, registration, personal settings | Unchanged views inherit Classic. Forms, language and return navigation still work. |
| Local, external and shared mailboxes | Folder switching, search, compose and stars work as authorized. Read-only shares gain no send or organize actions. |
| Split, compact and phone layouts | Test long subjects, opening and closing messages, dock, keyboard focus, all languages and both color modes. |
| Bodies and attachments | HTML remains isolated. Check actual preview content, downloaded bytes, denied access, failure and cleanup separately. |
| Admin and recovery | View-only administrators cannot save. Navigation reflects permissions. Live edits survive a change in another tab. |

### Troubleshooting

| Symptom | Check |
| --- | --- |
| `EEXIST` or `ENOENT` when scaffolding | Pick a new destination with an existing parent. Resolve it from apps/web. |
| Cannot resolve `@lanqin/theme-ui` | Use the generated Vite and TypeScript aliases and the correct working directory; do not install a lookalike package. |
| Studio passes but repository checks fail | Check translations, ESLint and Prettier. Separate view components from registration code. |
| Missing selection card | Check the declared area, key casing, static import and deployed build. |
| Wrong view error or fallback | Match the nearest view. Body components belong inside messageDetail, not reader. Avoid duplicate rendering. |
| No effect or styles leaking | Check the ID, CSS scope, reading mode and deployed bundle. Save drafts before reloading. |
| Packaging fails | Check `tar --version`, file extensions, directory names, symlinks and the required index.tsx. |

Open `/admin?section=settings&tab=appearance&layout=classic` for temporary recovery. This neither writes settings nor bypasses access checks. Before removal, restore Classic wherever the theme was selected, remove the import, registry entry and source, then rebuild. If the app fails to start because of a module error, roll back to a known-good Web build.
