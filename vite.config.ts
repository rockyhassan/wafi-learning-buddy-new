import { defineConfig } from "vite";
import viteReact from "@vitejs/plugin-react";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { nitro } from "nitro/vite";

export default defineConfig({
  plugins: [
    TanStackRouterVite(),
    viteReact(),
    tailwindcss(),
    tsConfigPaths(),
    nitro(),
  ],
  build: {
    target: "esnext",
  },
  server: {
    middlewareMode: false,
  },
  resolve: {
    alias: {
      "@": "/src",
    },
  },
});
