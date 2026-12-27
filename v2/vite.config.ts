import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const skySource = path.resolve(__dirname, "../public/assets/sky");

function skyResolve(): Plugin {
  const anchor = path.resolve(__dirname, "src/main.tsx");
  const skyDir = `${path.resolve(__dirname, "../src/sky")}${path.sep}`;
  return {
    name: "sky-resolve",
    async resolveId(source, importer, options) {
      if (!importer || !importer.startsWith(skyDir)) return null;
      if (source.startsWith(".") || source.startsWith("\0")) return null;
      return this.resolve(source, anchor, { ...options, skipSelf: true });
    },
  };
}

function skyAssets(): Plugin {
  const serve = (url: string | undefined, res: import("node:http").ServerResponse, next: () => void) => {
    const clean = url?.split("?")[0] ?? "";
    if (!clean.startsWith("/assets/sky/")) return next();
    const file = path.join(skySource, decodeURIComponent(clean.slice("/assets/sky/".length)));
    if (!file.startsWith(skySource) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next();
    const types: Record<string, string> = { ".json": "application/json", ".bin": "application/octet-stream", ".webp": "image/webp" };
    res.setHeader("Content-Type", types[path.extname(file)] || "application/octet-stream");
    fs.createReadStream(file).pipe(res);
  };
  return {
    name: "sky-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => serve(req.url, res, next));
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => serve(req.url, res, next));
    },
    closeBundle() {
      if (!fs.existsSync(skySource)) return;
      fs.cpSync(skySource, path.resolve(__dirname, "dist/assets/sky"), { recursive: true });
    },
  };
}

export default defineConfig({
  plugins: [skyResolve(), react(), skyAssets()],
  resolve: {
    alias: {
      "portfolio-sky": path.resolve(__dirname, "../src/sky/game.ts"),
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three")) return "three";
          if (id.includes("node_modules/gsap") || id.includes("node_modules/lenis")) return "motion";
        },
      },
    },
  },
});
