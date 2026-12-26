import path from "node:path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@lanqin/theme-sdk": path.resolve(__dirname, "./src/theme-sdk/index.ts"),
      "@lanqin/theme-ui": path.resolve(__dirname, "./src/theme-sdk/ui.ts"),
      "@": path.resolve(__dirname, "./src"),
    },
  },
})
