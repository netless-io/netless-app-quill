import { resolve } from "node:path";
import { defineConfig } from "vite";
import pkg from "../package.json";

export default defineConfig({
  root: resolve(__dirname),
  envDir: resolve(__dirname, ".."),
  define: { __VERSION__: JSON.stringify(pkg.version) },
  resolve: { dedupe: ["white-web-sdk", "@netless/window-manager", "yjs", "quill"] },
  server: { fs: { allow: [resolve(__dirname, "..")] }, proxy: { "/demo-api": { target: "https://oss-token-server.netless.link", changeOrigin: true, headers: { Origin: "http://localhost:3000", Referer: "http://localhost:3000/" }, rewrite: path => path.replace(/^\/demo-api/, "") } } },
  build: { outDir: resolve(__dirname, "dist"), emptyOutDir: true },
});
