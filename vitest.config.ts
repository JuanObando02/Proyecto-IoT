import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Crear y borrar las bases de prueba es lento en un servidor cargado.
    hookTimeout: 60_000,
    testTimeout: 20_000,
    include: [
      "{compartido,broker,dashboard/backend,dashboard/web,simulador}/test/**/*.test.{ts,tsx}",
    ],
  },
});
