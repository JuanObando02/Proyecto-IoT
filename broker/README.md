# Broker MQTT

Aedes en TypeScript. El contrato está en [PROTOCOLO.md](../docs/PROTOCOLO.md).

| Puerto | Quién entra |
|---|---|
| 1883 | Gateways. En producción llegan por el 8883 y Traefik termina el TLS. |
| 1884 | Backend. No se publica fuera de la red interna. |

Cada conexión de un gateway se confirma con el backend. Si el backend no responde, el broker rechaza la conexión y el gateway reintenta. Los mensajes retenidos viven en memoria y se pierden al reiniciar; el backend vuelve a publicar la configuración al reconectarse.

## Qué hace cumplir

| Quién | Puede publicar | Puede suscribirse |
|---|---|---|
| Gateway aprobado | sus temas `eventos` y `estado` | sus temas `respuesta` y `config` |
| `plataforma` (solo por el 1884) | `respuesta`, `config` y la orden de desconexión | `eventos` y `estado` de todos |
| `monitor` | nada | todo, salvo `$SYS` |

Además: sin conexiones anónimas, sesión limpia obligatoria, paquetes de hasta 4096 bytes y límite también antes de autenticar.

## Variables de entorno

| Variable | Por defecto | Uso |
|---|---|---|
| `INTERNO_SECRETO` | obligatoria | Secreto compartido con el backend (mínimo 16 caracteres). |
| `MQTT_PLATAFORMA_CLAVE` | obligatoria | Clave del usuario `plataforma` (mínimo 16 caracteres). |
| `MQTT_MONITOR_CLAVE` | vacía | Clave del usuario `monitor` (mínimo 16 caracteres). Vacía: el usuario no existe. |
| `BACKEND_URL` | `http://dashboard:3001` | Puerto interno del backend. |
| `MQTT_PUERTO_DISPOSITIVOS` | `1883` | |
| `MQTT_PUERTO_PLATAFORMA` | `1884` | |

## Observar con MQTT Explorer

El usuario `monitor` ve todos los temas (salvo `$SYS`) y no puede publicar: si lo intenta, el broker lo desconecta.

| Campo | En producción | En local |
|---|---|---|
| Protocol | `mqtt://` | `mqtt://` |
| Host | el dominio MQTT | `localhost` |
| Port | `8883` | `1883` |
| Encryption (TLS) y Validate certificate | activados | desactivados |
| Username | `monitor` | `monitor` |
| Password | `MQTT_MONITOR_CLAVE` | `MQTT_MONITOR_CLAVE` |

## Ejecutar

```bash
npm run build                              # desde la raíz
npm start -w @iot/broker
docker build -f broker/Dockerfile -t broker .
```
