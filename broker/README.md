# Broker MQTT

Aedes en TypeScript. El contrato está en [PROTOCOLO.md](../docs/PROTOCOLO.md).

| Puerto | Quién entra |
|---|---|
| 1883 | Gateways. En producción llegan por el 8883 y Traefik termina el TLS. |
| 1884 | Backend. No se publica fuera de la red interna. |

Cada conexión de un gateway se confirma con el backend. Si el backend no responde, el broker rechaza la conexión y el gateway reintenta. Los mensajes retenidos viven en memoria y se pierden al reiniciar; el backend vuelve a publicar la configuración al reconectarse.

## Variables de entorno

| Variable | Por defecto | Uso |
|---|---|---|
| `INTERNO_SECRETO` | obligatoria | Secreto compartido con el backend (mínimo 16 caracteres). |
| `MQTT_PLATAFORMA_CLAVE` | obligatoria | Clave del usuario `plataforma` (mínimo 16 caracteres). |
| `BACKEND_URL` | `http://dashboard:3001` | Puerto interno del backend. |
| `MQTT_PUERTO_DISPOSITIVOS` | `1883` | |
| `MQTT_PUERTO_PLATAFORMA` | `1884` | |

## Ejecutar

```bash
npm run build                              # desde la raíz
npm start -w @iot/broker
docker build -f broker/Dockerfile -t broker .
```
