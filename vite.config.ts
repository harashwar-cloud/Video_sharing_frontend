import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const BACKEND_TARGET = process.env.VITE_DEV_PROXY_TARGET || "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    proxy: {
      "/api": {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
      "/health": {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
      "/ws-sync": {
        target: BACKEND_TARGET,
        ws: true,
        changeOrigin: true,
      },
      "/ws-browser": {
        target: BACKEND_TARGET,
        ws: true,
        changeOrigin: true,
      },
    },
  },
});