import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

// The UI is a plain SPA. In dev it talks to a `diffroom serve` process on 3719
// (see `pnpm run dev`); in production the diffroom server serves `dist/ui` itself.
export default defineConfig({
  root: "src/ui",
  plugins: [solid()],
  build: {
    outDir: "../../dist/ui",
    emptyOutDir: true,
  },
  server: {
    proxy: {
      "/api": "http://localhost:3719",
    },
  },
});
