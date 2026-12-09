import { defineConfig, mergeConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default mergeConfig(
  defineConfig({
    plugins: [react()],
    resolve: { alias: { "@": path.resolve(__dirname, ".") } },
  }),
  defineConfig({
    build: {
      outDir: "dist-local",
      rollupOptions: { input: path.resolve(__dirname, "local.html") },
    },
  }),
);
