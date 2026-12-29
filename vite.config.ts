import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const BACKEND_TARGET = process.env.VITE_DEV_PROXY_TARGET || "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              test: /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
            },
            {
              name: "vendor-motion",
              test: /[\\/]node_modules[\\/]framer-motion[\\/]/,
            },
            {
              name: "vendor-icons",
              test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
            },
            {
              name: "vendor-leaflet",
              test: /[\\/]node_modules[\\/](leaflet|react-leaflet)[\\/]/,
            },
          ],
        },
      },
    },
  },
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
      "/nm": {
        target: BACKEND_TARGET,
        changeOrigin: true,
        rewrite: (path) => path,
      },
    },
  },
});