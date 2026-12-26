import path from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
export default defineConfig({
  plugins: [react()],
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
      "/api": "http://localhost:8080",
      "/healthz": "http://localhost:8080",
    },
  },
})
