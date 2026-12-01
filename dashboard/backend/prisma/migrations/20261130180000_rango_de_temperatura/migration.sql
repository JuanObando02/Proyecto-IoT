-- CreateTable
CREATE TABLE "ajustes" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "temperatura_minima" DOUBLE PRECISION NOT NULL,
    "temperatura_maxima" DOUBLE PRECISION NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ajustes_pkey" PRIMARY KEY ("id")
);
