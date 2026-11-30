-- CreateEnum
CREATE TYPE "Rol" AS ENUM ('operador', 'cliente');

-- CreateEnum
CREATE TYPE "EstadoGateway" AS ENUM ('pendiente', 'aprobado', 'desactivado');

-- CreateEnum
CREATE TYPE "TipoEvento" AS ENUM ('temperatura', 'apertura', 'impacto', 'error_sensor');

-- CreateEnum
CREATE TYPE "CalidadReloj" AS ENUM ('sincronizado', 'estimado', 'recepcion_gateway');

-- CreateTable
CREATE TABLE "usuarios" (
    "id" SERIAL NOT NULL,
    "usuario" VARCHAR(50) NOT NULL,
    "nombre" VARCHAR(100),
    "clave_hash" TEXT NOT NULL,
    "rol" "Rol" NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gateways" (
    "id" SERIAL NOT NULL,
    "mac" VARCHAR(17) NOT NULL,
    "nombre" VARCHAR(50),
    "estado" "EstadoGateway" NOT NULL DEFAULT 'pendiente',
    "clave_hash" VARCHAR(64) NOT NULL,
    "clave_pendiente_hash" VARCHAR(64),
    "firmware" VARCHAR(20),
    "ultima_conexion" TIMESTAMPTZ(3),
    "ultimo_estado" JSONB,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gateways_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nodos" (
    "id" SERIAL NOT NULL,
    "mac" VARCHAR(17) NOT NULL,
    "codigo" VARCHAR(50) NOT NULL,
    "gateway_id" INTEGER,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nodos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "neveras" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(50) NOT NULL,
    "etiqueta" VARCHAR(100) NOT NULL,
    "creada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "neveras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pedidos" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(50) NOT NULL,
    "cliente_id" INTEGER NOT NULL,
    "origen" VARCHAR(100) NOT NULL,
    "destino" VARCHAR(100) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pedidos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sesiones" (
    "id" SERIAL NOT NULL,
    "pedido_id" INTEGER NOT NULL,
    "nevera_id" INTEGER NOT NULL,
    "nodo_id" INTEGER NOT NULL,
    "inicio" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fin" TIMESTAMPTZ(3),

    CONSTRAINT "sesiones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eventos" (
    "id" VARCHAR(30) NOT NULL,
    "nodo_id" INTEGER NOT NULL,
    "gateway_id" INTEGER NOT NULL,
    "sesion_id" INTEGER,
    "tipo" "TipoEvento" NOT NULL,
    "valor" DOUBLE PRECISION NOT NULL,
    "medido_en" TIMESTAMPTZ(3) NOT NULL,
    "recibido_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calidad_reloj" "CalidadReloj" NOT NULL,
    "alerta" BOOLEAN NOT NULL,
    "saturado" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "eventos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mensajes_rechazados" (
    "id" SERIAL NOT NULL,
    "gateway_id" INTEGER NOT NULL,
    "evento_id" VARCHAR(100),
    "carga" TEXT NOT NULL,
    "motivo" VARCHAR(20) NOT NULL,
    "recibido_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mensajes_rechazados_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_usuario_key" ON "usuarios"("usuario");

-- CreateIndex
CREATE UNIQUE INDEX "gateways_mac_key" ON "gateways"("mac");

-- CreateIndex
CREATE UNIQUE INDEX "nodos_mac_key" ON "nodos"("mac");

-- CreateIndex
CREATE UNIQUE INDEX "nodos_codigo_key" ON "nodos"("codigo");

-- CreateIndex
CREATE INDEX "nodos_gateway_id_idx" ON "nodos"("gateway_id");

-- CreateIndex
CREATE UNIQUE INDEX "neveras_codigo_key" ON "neveras"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "pedidos_codigo_key" ON "pedidos"("codigo");

-- CreateIndex
CREATE INDEX "pedidos_cliente_id_idx" ON "pedidos"("cliente_id");

-- CreateIndex
CREATE INDEX "sesiones_pedido_id_idx" ON "sesiones"("pedido_id");

-- CreateIndex
CREATE INDEX "eventos_sesion_id_medido_en_idx" ON "eventos"("sesion_id", "medido_en" DESC);

-- CreateIndex
CREATE INDEX "eventos_nodo_id_medido_en_idx" ON "eventos"("nodo_id", "medido_en" DESC);

-- CreateIndex
CREATE INDEX "eventos_alerta_medido_en_idx" ON "eventos"("alerta", "medido_en" DESC);

-- CreateIndex
CREATE INDEX "mensajes_rechazados_recibido_en_idx" ON "mensajes_rechazados"("recibido_en" DESC);

-- AddForeignKey
ALTER TABLE "nodos" ADD CONSTRAINT "nodos_gateway_id_fkey" FOREIGN KEY ("gateway_id") REFERENCES "gateways"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_nevera_id_fkey" FOREIGN KEY ("nevera_id") REFERENCES "neveras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_nodo_id_fkey" FOREIGN KEY ("nodo_id") REFERENCES "nodos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eventos" ADD CONSTRAINT "eventos_nodo_id_fkey" FOREIGN KEY ("nodo_id") REFERENCES "nodos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eventos" ADD CONSTRAINT "eventos_gateway_id_fkey" FOREIGN KEY ("gateway_id") REFERENCES "gateways"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eventos" ADD CONSTRAINT "eventos_sesion_id_fkey" FOREIGN KEY ("sesion_id") REFERENCES "sesiones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensajes_rechazados" ADD CONSTRAINT "mensajes_rechazados_gateway_id_fkey" FOREIGN KEY ("gateway_id") REFERENCES "gateways"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Lo que sigue está escrito a mano: Prisma no sabe expresarlo.

-- Permite combinar igualdad de enteros y solape de rangos en un mismo índice.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "sesiones"
  ADD CONSTRAINT "sesiones_fin_posterior" CHECK ("fin" IS NULL OR "fin" > "inicio");

-- Un nodo o una nevera no pueden estar en dos sesiones a la vez. El rango
-- incluye el inicio y excluye el fin; sin fin, queda abierto.
ALTER TABLE "sesiones"
  ADD CONSTRAINT "sesiones_nodo_sin_solape"
  EXCLUDE USING gist ("nodo_id" WITH =, tstzrange("inicio", "fin", '[)') WITH &&);

ALTER TABLE "sesiones"
  ADD CONSTRAINT "sesiones_nevera_sin_solape"
  EXCLUDE USING gist ("nevera_id" WITH =, tstzrange("inicio", "fin", '[)') WITH &&);
