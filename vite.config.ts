import { cloudflare } from "@cloudflare/vite-plugin";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const stateDir = process.env.DIALIN_STATE_DIR;

export default defineConfig({
  resolve: { tsconfigPaths: true },
  publicDir: "apps/web/public",
  server: { forwardConsole: true },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    // The browser tests keep their own database, so they never touch the one you develop on.
    cloudflare({ persistState: stateDir ? { path: stateDir } : true }),
  ],
});
