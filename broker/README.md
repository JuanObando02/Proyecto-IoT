# Broker MQTT

Aedes en TypeScript. El contrato está en [PROTOCOLO.md](../docs/PROTOCOLO.md).

| Puerto | Quién entra |
|---|---|
| 1883 | Gateways. En producción llegan por el 8883 y Traefik termina el TLS. |
| 1884 | Backend. No se publica fuera de la red interna. |

Cada conexión de un gateway se confirma con el backend. Si el backend no responde, el broker rechaza la conexión y el gateway reintenta. Los mensajes retenidos viven en memoria y se pierden al reiniciar; el backend vuelve a publicar la configuración al reconectarse.

## Arquitectura del código

```mermaid
flowchart TD
  GW(["Gateways · MQTT :1883"])
  PL(["Backend · MQTT :1884"])
  IDX["index.ts<br/>arranque y apagado"]
  CFG["config.ts<br/>variables de entorno"]
  BRO["broker.ts<br/>servidor Aedes y sus dos entradas"]
  LIM["limite.ts<br/>corta paquetes demasiado grandes"]
  IDE["identidad.ts<br/>quién es y si su clave es correcta"]
  PER["permisos.ts<br/>qué publica, escucha y recibe cada uno"]
  VER["backend.ts<br/>pregunta si el gateway está aprobado"]
  API(["Backend · HTTP :3001"])
  COM["@iot/compartido<br/>temas y formatos"]

  GW --> BRO
  PL --> BRO
  IDX --> CFG
  IDX --> VER
  IDX --> BRO
  BRO --> LIM
  BRO --> IDE
  BRO --> PER
  IDE --> VER
  VER --> API
  BRO -.-> COM
  IDE -.-> COM
  PER -.-> COM
  VER -.-> COM
```

**Una conexión:** `limite.ts` vigila el tamaño → `identidad.ts` autentica (para un gateway, consulta al backend) → `permisos.ts` decide cada publicación, suscripción y entrega.

Una flecha continua indica que un módulo usa a otro; una punteada, un aviso o una dependencia compartida.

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
