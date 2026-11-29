# Dashboard

`backend/`: suscriptor MQTT, API y base de datos. `web/`: React con Vite.

Pendiente: issues #7 a #17. Ver [el plan](../docs/PLAN.md).

## Base de datos

PostgreSQL con Prisma. El modelo está en [schema.prisma](backend/prisma/schema.prisma).

```bash
npm run bd:local                                   # desde la raíz
cp dashboard/backend/.env.example dashboard/backend/.env
```

Prisma no lee el `.env` por sí solo; define `DATABASE_URL` en la terminal antes de migrar:

```bash
export DATABASE_URL=postgresql://iot:iot-local@127.0.0.1:55432/iot
npm run migrar -w @iot/backend                     # aplica las migraciones
npm run migracion -w @iot/backend -- --name algo   # crea una nueva tras editar el modelo
npm run generar -w @iot/backend                    # regenera el cliente
```

Las restricciones de sesiones sin solape están escritas en SQL dentro de la migración inicial. Si Prisma genera una migración que las toque, hay que revisarla a mano.
