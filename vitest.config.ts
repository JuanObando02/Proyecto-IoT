import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["{compartido,broker,dashboard/backend,dashboard/web}/test/**/*.test.{ts,tsx}"],
  },
});
