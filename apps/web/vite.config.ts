import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// BASE_PATH is set by the GitHub Pages workflow ("/<repo>/"); "/" for local dev.
export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1500 }, // the Australian dataset chunk is ~1.3 MB raw, ~100 kB gzipped
});
