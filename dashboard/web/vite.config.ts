import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // En desarrollo, la API es la del backend local.
  server: { proxy: { "/api": "http://127.0.0.1:3000" } },
});
