import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // `generate` no necesita base de datos; las migraciones sí.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
