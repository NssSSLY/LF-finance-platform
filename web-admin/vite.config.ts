import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  server: {
    watch: {
      ignored: [
        "**/test-results/**",
        "**/test-results-backend/**",
        "**/playwright-report/**",
        "**/playwright-backend-report/**",
        "**/dist-backend/**",
      ],
    },
    proxy: {
      "/api": {
        target:
          process.env.VITE_BACKEND_PROXY_TARGET || "http://127.0.0.1:8080",
        changeOrigin: false,
      },
    },
  },
  build: { chunkSizeWarningLimit: 1200 },
});
