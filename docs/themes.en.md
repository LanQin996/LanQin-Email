# React theme development for LanQin Email

[简体中文](themes.md) · [SDK types](../apps/web/src/theme-sdk/contract.ts) · [Component exports](../apps/web/src/theme-sdk/ui.ts) · [Ink example](../apps/web/src/themes/ink/)

Build **My Desk**: a split reader with a 36% message list, a bottom bar on phones and a custom admin overview. Everything else inherits Classic. LanQin still handles authentication, authorization, mail operations and isolated message rendering.

Ship reviewed React source in the Web build or produce a signed ZIP. Manage site defaults under **System settings → Appearance & themes → Theme center**. Users can choose their own mailbox theme in Personal settings.

## 1. Start the studio

**For community submissions, [use the GitHub template](https://github.com/LanQin996/LanQin-Email-Theme-Starter/generate).** Edit `src/theme/` and `release.json` in your own repository, then follow the [template release instructions](https://github.com/LanQin996/LanQin-Email-Theme-Starter) to configure your publisher key. Submit the signed ZIP, public key and final `manifest.json` via a [market Issue](https://github.com/LanQin996/LanQin-Email-Themes/issues/new?template=submit-theme.yml) or PR. Each version needs a new review. A merge is not publication. Do not submit simulated artifacts. This guide below uses the host generator's `src/themes/ink/` instead, with different packaging commands.

Use Node.js 24 LTS, pnpm 10.34.10 and a system `tar` command for source archives. The studio requires no API, database or mail server. Match the project version to the site you plan to deploy.

**From a Release:** Extract `LanQin-React-Theme-Starter-<tag>.zip` (for example, `LanQin-React-Theme-Starter-v1.5.0.zip`). Enter the directory containing `package.json` and `pnpm-lock.yaml`. Keep the supplied lockfile and run only the last two commands below. This development project is not an installable theme.

**From source:** Run all four commands from the repository root. The destination must not exist, and its parent directory must already exist.

```sh
pnpm --dir apps/web run create:theme ../../../my-lanqin-theme
cd ../my-lanqin-theme
pnpm install --frozen-lockfile
pnpm dev
```

The generator resolves its argument from `apps/web`, so the new project is a sibling of the repository. You can pass a quoted absolute path instead.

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

### Theme marketplace

Open **System settings → Appearance & themes → Theme center → Theme marketplace** for Folio (纸序, `folio`, webmail and admin) and Grove (青屿, `grove`, webmail only), both at 1.0.0. The API bundles and verifies both. Settings viewers can preview them offline and super admins can install them offline. Versions coexist. Apply upgrades and rollbacks manually and allow personal selection separately for each version.

**Check official updates** compares asset filenames in the latest stable host release without running remote code. Upgrade the API before installing a newer bundled package. This check does not fetch the community catalog.

**Community releases:** [Submit each version](https://github.com/LanQin996/LanQin-Email-Themes/issues/new?template=submit-theme.yml) for review. The signed catalog has its own releases, starting with [market-1798461019](https://github.com/LanQin996/LanQin-Email-Themes/releases/tag/market-1798461019). Only a super admin clicking **Sync community catalog** fetches the index and signature. Review the pinned commit and version before installing. Community packages require online installation and verification before preview. Preview is not a sandbox.

**API trust configuration:**

- Unset or blank `LANQIN_THEME_CATALOG_PUBLIC_KEY` selects the built-in official Ed25519 key. Its SPKI DER SHA-256 fingerprint is `41dc6bab8c5eda94d7324b9ad043613a10743da4c94c5ea1d424dd882da2d3f6`. To override it, supply exactly one independently verified Ed25519 public key (base64 SPKI DER). This does not change the official repository. Invalid input never falls back to the built-in key.
- Set `LANQIN_THEME_CATALOG_PUBLIC_KEY=off` to disable the community catalog and already installed community modules. Manual ZIP and GitHub installation use the separate `LANQIN_THEME_PUBLIC_KEYS` publisher list. Restart the API or recreate its container after an environment change.
- `LANQIN_THEME_MARKET_ENABLED` defaults to `true`, so super admins can toggle **Allow marketplace and GitHub connections** in Theme center. False or invalid values force it off. There is no background sync. Disabling network access does **not** revoke themes: new pages can still use the verified cache and installed packages. Official previews, offline official installation, manual ZIP uploads and management remain available. Sync after reconnecting to receive revocations; close old tabs to stop running previously loaded code.

### Signed ZIP

Run these commands in the standalone project. Generate the Ed25519 key once; repeat only the second command for updates. Keep the private key outside the project. Never commit it or send it to the site.

```sh
pnpm run theme:keygen ../publisher.pem
pnpm run theme:zip ../publisher.pem
```

Give `dist/<id>.zip` (1 MiB maximum) to a super admin or attach it to a public GitHub Release. GitHub’s automatic source ZIP is not installable. Verify the public key separately, set the printed `LANQIN_THEME_PUBLIC_KEYS` in the API environment (comma-separated Base64 SPKI keys), then restart the API or recreate its container. An empty value disables third-party ZIPs, not the official market.

In Theme center, a super admin can upload the ZIP or enter `owner/repo` and a tag (blank for the latest stable release), list assets and install one. **A signature authenticates the publisher and content, not the safety of the code.** Even preview runs theme code with app privileges. Review it first.

### Try the Ink example from a GitHub Release

1. Use an isolated instance. `LanQin-Theme-Ink-<tag>.zip` is a signed installation example that looks like built-in Ink. If you just want the design, select built-in Ink instead.
2. The matching `LanQin-Theme-Ink-<tag>.pub` contains an Ed25519 public key (Base64 SPKI) for that release’s example only. It is neither automatically trusted nor a permanent official key. Verify it through an independent trusted channel. Hosting both files in the same Release is not proof of authenticity. If verification is unavailable, do not install.
3. Append the verified key contents to `LANQIN_THEME_PUBLIC_KEYS` and restart the API or recreate its container. Query this project’s GitHub repository with the exact tag and install the Ink ZIP. Enable **Allow users to select** for that package. In the mailbox theme list, choose the entry with a version and short ID, not built-in Ink.
4. After testing, restore the site default for the test account, withdraw the package from personal selection and make sure neither site area uses it. Uninstall it, remove only the temporary key and restart the API or recreate its container.

### Site defaults and personal choices

Installation neither applies a package nor makes it selectable. Settings viewers can preview; setting a site default per area requires `admin.settings.update`. Only super admins can allow or withdraw individual signed packages that support webmail. Admin-only packages are ineligible. Uninstalling clears the package’s availability.

In **Personal settings → Account profile → Appearance → Mailbox theme**, follow the site default or select any built-in theme or allowed package. Click **Save theme** and reload to apply it to your signed-in mailbox and profile only. Sign-in, registration, administration and other users are unaffected. Unavailable choices fall back to the site default.

These browser endpoints belong to the host, not the theme SDK:

- `GET /api/me/theme` returns `{themeId:string}`. An empty string means follow the site, including when a selection is unavailable. `POST /api/me/theme` accepts and returns the same shape. Send `{"themeId":""}` to reset.
- `GET /api/me/themes` returns `{items:InstalledTheme[]}` containing only explicitly allowed, verified front-end packages. Use the installation `id`, not the manifest’s `themeId`. The client lists `classic`, `workbench`, `minimal` and `ink` separately; all four are always available.
- `GET /api/me/themes/{id}` serves only an allowed, verified front-end module. `GET /api/me/react-themes/{id}` serves the admin module instead.
- `GET /api/admin/react-themes` also returns `allowedIds:string[]`. Only a super admin can send `{allowed:boolean}` to `POST /api/admin/react-themes/{id}/availability`; success returns `{"ok":true}`.

**Market endpoints:** GET requires `admin.settings.view`. POST requires a super admin, `Content-Type: application/json` and body `{}` except for `/remote`. Use the installation `id` (`zip-` plus 40 lowercase hex digits), not `themeId`.

- `GET /api/admin/theme-market` returns bundled and cached community `items`. `catalogConfigured` means a valid catalog key is available, not that sync has run. `catalogSequence` is the cached sequence. `catalogKeySource` is `official`, `custom`, `disabled` or `invalid`. `catalogFingerprint` is the lowercase hex SHA-256 of the DER public key, or an empty string.
- Both this endpoint and `GET /api/admin/react-themes` report `remoteEnabled` (effective state) and `remoteLocked` (forced off by deployment). The latter endpoint's `configured` still refers to third-party publishers only.
- `GET /api/admin/theme-market/{id}/module` previews bundled official themes. Use `GET /api/admin/react-themes/{id}` for installed community themes.
- `POST /api/admin/theme-market/{id}/install` returns `InstalledTheme`. The installed list can include `official` or `community` flags.
- `POST /api/admin/theme-market/check` returns `{tag:string,catalogAvailable:boolean,updates:[{themeId:string,version:string}]}`. A missing comparable set of release assets does not mean the catalog is current.
- `POST /api/admin/theme-market/sync` returns `{sequence:number}` on success.
- `POST /api/admin/theme-market/remote` accepts only `{"enabled":true}` or `{"enabled":false}` and returns `{remoteEnabled,remoteLocked}`. Enabling while locked returns 403. While offline, the server returns 403 for sync, official update checks, community downloads and third-party GitHub queries and installs.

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

5. Deploy the new **Web build** to a test instance with a matching API. Under **System settings → Appearance & themes → Theme center**, preview My Desk and apply it to one or both areas. Reopen the area or reload after saving drafts. The server does not scan theme folders.

| Test | Expected behavior |
| --- | --- |
| Login, registration, personal settings | Save a personal choice, reload, open `/profile` from the mailbox gear and switch tabs. Sign-in and registration should keep the site theme. Withdraw the package and check fallback on reload. |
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

- Open `/profile?layout=classic` or `/admin?section=settings&tab=appearance&layout=classic` for temporary recovery. This neither writes settings nor bypasses access checks. Before removing a built-in theme, restore compatible defaults, remove its import, registry entry and source, then rebuild.
- v1.5.0 imports Profile statically to fix failures fetching a separate `profile-*.js` after a theme switch. Save drafts before reloading older tabs. Configure proxies to revalidate `index.html`, return 404 for missing `/assets/` files and retain SPA fallback for page routes such as `/profile`.
- Back up the database and configuration before upgrading. Before downgrading, switch both site defaults to supported built-ins and withdraw personal ZIP choices. Roll back Web, API and proxy configuration together and preserve data volumes.
