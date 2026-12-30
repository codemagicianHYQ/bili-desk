import { resolve } from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import {
  biliProxyPlugin,
  mainInWebView,
  patchAiService,
} from "./vite.bili-proxy";

const projectRoot = resolve(".");
const runtime = resolve("src/mobile-runtime");

export default defineConfig({
  base: "./",
  root: resolve("src/renderer"),
  plugins: [patchAiService(), mainInWebView(), biliProxyPlugin(), react()],
  optimizeDeps: {
    exclude: ["electron", "electron-store"],
    entries: ["web.html"],
  },
  cacheDir: resolve(projectRoot, "node_modules/.vite-web"),
  resolve: {
    alias: {
      "@": resolve("src/renderer/src"),
      "@shared": resolve("src/shared"),
      "@mobile-runtime": resolve(runtime, "index.ts"),
    },
  },
  css: {
    postcss: {
      plugins: [
        tailwindcss({ config: resolve(projectRoot, "tailwind.config.js") }),
        autoprefixer(),
      ],
    },
  },
  server: {
    host: "127.0.0.1",
    port: 15175,
    strictPort: true,
    fs: { allow: [projectRoot] },
    open: "/web.html",
  },
  preview: {
    host: "127.0.0.1",
    port: 15176,
    strictPort: true,
  },
  build: {
    target: ["chrome87"],
    outDir: resolve(projectRoot, "dist/web"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 6000,
    rollupOptions: { input: { index: resolve("src/renderer/web.html") } },
  },
});
