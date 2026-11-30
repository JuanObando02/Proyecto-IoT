-- AlterTable
ALTER TABLE "usuarios" ADD COLUMN     "correo" VARCHAR(254);

-- CreateTable
CREATE TABLE "avisos_correo" (
    "sesion_id" INTEGER NOT NULL,
    "tipo" "TipoEvento" NOT NULL,
    "evento_id" VARCHAR(30) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "avisos_correo_pkey" PRIMARY KEY ("sesion_id","tipo")
);

-- AddForeignKey
ALTER TABLE "avisos_correo" ADD CONSTRAINT "avisos_correo_sesion_id_fkey" FOREIGN KEY ("sesion_id") REFERENCES "sesiones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

