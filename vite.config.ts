import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/build/",
  plugins: [react()],
  publicDir: false,
  build: {
    outDir: "public/build",
    emptyOutDir: true,
    sourcemap: false,
  },
});
