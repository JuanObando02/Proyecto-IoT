# Dashboard

`backend/`: suscriptor MQTT, API y base de datos. `web/`: React con Vite.

Hecho: gateways, usuarios, envíos, ingesta y configuración remota. Pendiente: issues #12 a #17. Ver [el plan](../docs/PLAN.md).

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

## Ingesta

El backend se conecta al broker como `plataforma` y escucha los `eventos` y el `estado` de todos los gateways. Si el broker no está disponible, la web sigue funcionando y se reintenta.

- Responde `guardado` o `rechazado` solo después de confirmar en la base; ante un fallo temporal no responde y el gateway reintenta.
- Los rechazados se guardan con el mensaje original y el motivo.
- Cada evento se asocia al monitoreo que estaba abierto en su hora de medición.
- Un `estado` entregado como retenido se guarda, pero no cuenta como conexión reciente: «en línea» debe juzgarse también por la última conexión.

## Configuración de los gateways

Cada gateway aprobado tiene en el broker un mensaje retenido con sus nodos activos. Se actualiza al aprobarlo y al cambiar sus nodos; al desactivarlo se borra y se ordena desconectarlo.

Al conectarse o reconectarse con el broker, el backend vuelve a publicar todo y corta a los desactivados. Si la conexión está caída, la gestión sigue respondiendo y los avisos se aplican al volver.

Limitación: si se aprueba un cambio de clave sin conexión con el broker **y** el backend se reinicia antes de recuperarla, esa orden de desconexión se pierde. El gateway seguiría conectado con la clave anterior hasta su siguiente reconexión.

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
| `MQTT_URL` | `mqtt://broker:1884` | Entrada interna del broker |
| `MQTT_PLATAFORMA_CLAVE` | obligatoria | La misma que en el broker |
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
