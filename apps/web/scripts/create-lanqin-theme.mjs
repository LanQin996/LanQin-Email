import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const source = fileURLToPath(new URL("../", import.meta.url))
const target = resolve(process.argv[2] || "lanqin-theme-starter")
const manifest = JSON.parse(readFileSync(join(source, "package.json"), "utf8"))
const select = (group, names) =>
  Object.fromEntries(
    names.split(" ").map((name) => {
      const version = manifest[group][name]
      if (!version) throw new Error("Unknown dependency: " + name)
      return [name, version]
    })
  )

// Use a fixed source allowlist. Never copy API clients, .env, data or local modules.
const files = [
  "tailwind.config.cjs",
  "postcss.config.cjs",
  "tsconfig.json",
  "SHADCN_RULES.md",
  "scripts/check-shadcn.mjs",
  "src/index.css",
  "src/assets/lanqin.svg",
  "src/components/site-brand.tsx",
  "src/vite-env.d.ts",
  "src/themes/classic/styles.css",
  "src/themes/ink/index.tsx",
  "src/themes/ink/views.tsx",
  "src/themes/ink/ink.css",
  "src/themes/native.ts",
  "src/lib/language.tsx",
  "src/lib/ui-translations.json",
  "src/lib/utils.ts",
  "src/hooks/use-mobile.tsx",
  "src/theme-sdk/contract.ts",
  "src/theme-sdk/components.tsx",
  "src/theme-sdk/host.ts",
  "src/theme-sdk/slots.ts",
  "src/theme-sdk/index.ts",
  "src/theme-sdk/registry.ts",
  "src/theme-sdk/ui.ts",
  "src/themes/layouts/catalog.ts",
  ...[
    "admin/classic.tsx",
    "admin/contract.ts",
    "admin/registry.ts",
    "admin/workbench.tsx",
    "front/front-auth-layout.tsx",
    "front/front-layout.tsx",
    "front/minimal.tsx",
    "front/registry.ts",
  ].map((name) => "src/themes/layouts/" + name),
  ...["layout-boundary", "language-selector", "theme-preview-frame", "theme-preview-sample"].map(
    (name) => "src/components/" + name + ".tsx"
  ),
  ...[
    "avatar",
    "badge",
    "button",
    "card",
    "checkbox",
    "dropdown-menu",
    "input",
    "label",
    "resizable",
    "scroll-area",
    "select",
    "separator",
    "sheet",
    "sidebar",
    "skeleton",
    "switch",
    "textarea",
    "tooltip",
  ].map((name) => "src/components/ui/" + name + ".tsx"),
]

const pkg = {
  name: "lanqin-theme-starter",
  version: "1.0.0",
  private: true,
  type: "module",
  packageManager: manifest.packageManager,
  scripts: {
    dev: "vite --host 127.0.0.1",
    check: "node scripts/check-shadcn.mjs && tsc --noEmit",
    build: "pnpm run check && vite build && node scripts/package-theme.mjs",
    "theme:keygen": "node scripts/release-theme.mjs keygen",
    "theme:zip": "pnpm run check && node scripts/release-theme.mjs pack",
    preview: "vite preview --host 127.0.0.1",
  },
  dependencies: select(
    "dependencies",
    "react react-dom react-resizable-panels react-router-dom lucide-react class-variance-authority clsx tailwind-merge @radix-ui/react-avatar @radix-ui/react-checkbox @radix-ui/react-dialog @radix-ui/react-dropdown-menu @radix-ui/react-label @radix-ui/react-scroll-area @radix-ui/react-select @radix-ui/react-separator @radix-ui/react-slot @radix-ui/react-switch @radix-ui/react-tooltip"
  ),
  devDependencies: {
    fflate: "0.8.4",
    ...select(
      "devDependencies",
      "typescript vite @vitejs/plugin-react @types/node @types/react @types/react-dom tailwindcss tailwindcss-animate postcss autoprefixer"
    ),
  },
}

function copy(from, to) {
  mkdirSync(dirname(join(target, to)), { recursive: true })
  copyFileSync(join(source, from), join(target, to))
}

mkdirSync(target) // Fail if the destination already exists, even if it looks empty.
copy("../../LICENSE", "LICENSE")
for (const file of files) copy(file, file)
for (const file of [
  "index.html",
  "vite.config.ts",
  "pnpm-lock.yaml",
  "README.md",
  "COMPONENTS.md",
  "src/studio.tsx",
  "src/component-library.tsx",
  "scripts/package-theme.mjs",
  "scripts/release-theme.mjs",
]) {
  copy("scripts/theme-starter/" + file, file)
}
writeFileSync(join(target, "package.json"), JSON.stringify(pkg, null, 2) + "\n")
console.log(
  "Created " + target + "\nRun pnpm install, then pnpm dev. Edit src/themes/ink/index.tsx."
)
