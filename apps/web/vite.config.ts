import fs from "node:fs"
import path from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
export default defineConfig({
  plugins: [
    react(),
    {
      name: "local-pdf-resources",
      apply: "build",
      buildStart() {
        const root = path.resolve(__dirname, "node_modules/pdfjs-dist")
        const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"))
        const emit = (source: string, name = source) => {
          this.emitFile({
            type: "asset",
            fileName: `assets/pdf/${version}/${name}`,
            source: fs.readFileSync(path.join(root, source)),
          })
        }
        // Serve the module with a .js suffix even on Nginx without a .mjs MIME mapping.
        emit("legacy/build/pdf.worker.min.mjs", "worker.js")
        emit("LICENSE")
        for (const dir of ["cmaps", "standard_fonts", "iccs", "wasm"]) {
          for (const name of fs.readdirSync(path.join(root, dir))) {
            if (
              dir !== "wasm" ||
              name.endsWith("_nowasm_fallback.js") ||
              name.startsWith("LICENSE")
            ) {
              emit(dir + "/" + name)
            }
          }
        }
      },
    },
  ],
  resolve: {
    alias: {
      "@lanqin/theme-sdk": path.resolve(__dirname, "./src/theme-sdk/index.ts"),
      "@lanqin/theme-ui": path.resolve(__dirname, "./src/theme-sdk/ui.ts"),
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "^/favicon\\.ico(?:\\?|$)": {
        target: "http://localhost:8080",
        rewrite: (url) => `/api${url}`,
      },
      "/api": "http://localhost:8080",
      "/healthz": "http://localhost:8080",
    },
  },
})
