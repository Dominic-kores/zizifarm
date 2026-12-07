import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Enable React compilation and Tailwind CSS.
  plugins: [react(), tailwindcss()],

  // Keep the frontend port consistent with backend CORS.
  server: {
    port: 5173,
    strictPort: true,
  },

  // Configure the simulated browser for frontend tests.
  test: {
    environment: "jsdom",
    setupFiles: "./src/tests/setup.js",
  },
});