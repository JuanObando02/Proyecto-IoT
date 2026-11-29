# Dashboard

`backend/`: suscriptor MQTT, API y base de datos. `web/`: React con Vite.

Hecho: registro de gateways, usuarios, nodos, neveras, pedidos y monitoreos. Pendiente: issues #10 a #17. Ver [el plan](../docs/PLAN.md).

## Servicios del backend

| Puerto | Rutas | Quién llega |
|---|---|---|
| 3000 | `POST /api/gateways/registro`, `/api/sesion`, `/api/gateways`, `/api/usuarios`, `GET /api/salud` | Internet, a través de Traefik |
| 3001 | `POST /interno/mqtt/auth` | Solo el broker; no se publica |

## Envíos

1. Registrar el **nodo** con su MAC BLE y un código, y asignarlo a un gateway (hasta 8 activos por gateway).
2. Registrar la **nevera** y el **pedido** de un cliente.
3. **Iniciar el monitoreo** (`POST /api/monitoreos`), que asocia pedido, nevera y nodo. Finalizarlo con `POST /api/monitoreos/:id/finalizar`.

Iniciar o finalizar no envía nada al nodo: mide siempre, y cada evento se asocia por la hora en que se midió. Un nodo o una nevera no pueden estar en dos monitoreos a la vez.

## Sesión y permisos

| Ruta | Quién |
|---|---|
| `POST /api/gateways/registro`, `GET /api/salud` | Sin sesión |
| `POST`, `GET` y `DELETE /api/sesion` | Cualquiera, para entrar, consultar y salir |
| `/api/gateways`, `/api/usuarios`, `/api/nodos`, `/api/neveras` | Solo el operador |
| `GET /api/pedidos`, `GET /api/monitoreos` | Operador (todo) y cliente (solo lo suyo) |
| Crear o cambiar pedidos y monitoreos | Solo el operador |

- Hay **una cuenta de operador**, definida por variables de entorno. Cambiar allí la clave o el usuario se aplica al reiniciar.
- El operador crea las cuentas de cliente. Contraseñas de al menos 12 caracteres, guardadas con scrypt.
- La sesión va en una cookie firmada de 7 días. Desactivar una cuenta o cambiar su clave cierra sus sesiones al instante.
- Todo `POST` debe llevar `content-type: application/json` (protección contra CSRF).

| Variable | Por defecto | Uso |
|---|---|---|
| `DATABASE_URL` | obligatoria | PostgreSQL |
| `INTERNO_SECRETO` | obligatoria | El mismo que usa el broker (mínimo 16 caracteres) |
| `PUERTO` | `3000` | |
| `PUERTO_INTERNO` | `3001` | |
| `SESION_SECRETO` | obligatoria | Firma la cookie (mínimo 32 caracteres) |
| `OPERADOR_USUARIO` | `operador` | |
| `OPERADOR_CLAVE` | obligatoria | Mínimo 12 caracteres |
| `NODE_ENV` | | Con `production`, la cookie solo viaja por HTTPS |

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
