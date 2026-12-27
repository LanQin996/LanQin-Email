import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
} from "node:crypto"
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { relative, resolve, isAbsolute } from "node:path"

const keyPath = process.argv[3]
if (!keyPath) throw new Error("Pass a private key path outside this project")
const keyFile = resolve(keyPath)
const rel = relative(
  realpathSync("."),
  resolve(realpathSync(resolve(keyFile, "..")), keyFile.split(/[\\/]/).pop())
)
if (!isAbsolute(rel) && !/^\.\.[\\/]/.test(rel))
  throw new Error("Keep the key outside this project")
const publicKey = (key) =>
  createPublicKey(key).export({ type: "spki", format: "der" }).toString("base64")

if (process.argv[2] === "keygen") {
  const { privateKey } = generateKeyPairSync("ed25519")
  writeFileSync(keyFile, privateKey.export({ type: "pkcs8", format: "pem" }), {
    flag: "wx",
    mode: 0o600,
  })
  console.log("LANQIN_THEME_PUBLIC_KEYS=" + publicKey(privateKey))
} else if (process.argv[2] === "pack") {
  await pack()
} else throw new Error("Expected keygen or pack")

async function pack() {
  process.env.NODE_ENV = "production"
  const { build, createServer } = await import("vite")
  const { zipSync } = await import("fflate")
  const postcss = (await import("postcss")).default
  const tailwind = (await import("tailwindcss")).default
  const config = (await import("../tailwind.config.cjs")).default
  const entry = "src/themes/ink/index.tsx"
  // Developer machine only; never run the publisher's project on the mail server.
  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true },
  })
  let meta
  try {
    const { default: theme } = await server.ssrLoadModule("/" + entry)
    meta = {
      format: "lanqin-react",
      themeId: theme.id,
      name: theme.name,
      version: theme.version,
      surfaces: ["front", "admin"].filter((s) => theme[s]),
    }
  } finally {
    await server.close()
  }
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(meta.themeId) || meta.themeId.length > 48)
    throw new Error("Invalid theme ID")
  const globals = {
    react: "React",
    "react/jsx-runtime": "jsxRuntime",
    "@lanqin/theme-sdk": "sdk",
    "@lanqin/theme-ui": "ui",
  }
  const result = await build({
    configFile: false,
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      write: false,
      lib: { entry, name: "LanQinExport", formats: ["iife"] },
      rolldownOptions: { external: Object.keys(globals), output: { globals, exports: "default" } },
    },
  })
  const output = (Array.isArray(result) ? result[0] : result).output
  const chunk = output.find((o) => o.type === "chunk" && o.isEntry)
  if (
    !chunk ||
    chunk.code.includes("jsxDEV") ||
    output.some((o) => o !== chunk && !o.fileName.endsWith(".css"))
  )
    throw new Error("Expected one production JS bundle and optional CSS")
  const styles = output
    .filter((o) => o.type === "asset")
    .map((o) => o.source)
    .join("\n")
  const utilities = await postcss([
    tailwind({
      ...config,
      content: ["./src/themes/ink/**/*.{ts,tsx}"],
      important: 'html[data-lanqin-theme="' + meta.themeId + '"]',
    }),
  ]).process("@tailwind utilities;", { from: undefined })
  const code = Buffer.from(
    "export const css = " +
      JSON.stringify(utilities.css + "\n" + styles) +
      ";\nexport default function (React, jsxRuntime, sdk, ui) {\n" +
      chunk.code +
      "\nreturn LanQinExport;\n}\n"
  )
  const manifest = Buffer.from(JSON.stringify(meta))
  const message = Buffer.concat([
    Buffer.from("lanqin-react-theme\n" + createHash("sha256").update(code).digest("hex") + "\n"),
    manifest,
  ])
  const key = createPrivateKey(readFileSync(keyFile))
  if (key.asymmetricKeyType !== "ed25519") throw new Error("Expected an Ed25519 key")
  const zip = zipSync({
    "theme.json": manifest,
    "theme.mjs": code,
    "theme.sig": sign(null, message, key),
  })
  if (code.length > 2 * 1024 * 1024 || manifest.length > 4096 || zip.length > 1024 * 1024)
    throw new Error("Theme exceeds size limits")
  mkdirSync("dist", { recursive: true })
  const file = "dist/" + meta.themeId + ".zip"
  writeFileSync(file, zip)
  console.log(file, publicKey(key))
}
