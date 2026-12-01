# Protocolo (versión 1)

Contrato entre el nodo, el gateway, el broker, el backend y la web. Cualquier cambio aquí se hace también en `compartido/` y, si toca BLE, en `firmware/comun/`.

## 1. Nombres y formatos

| Término | Significado |
|---|---|
| Gateway | ESP32 del vehículo. Se identifica por la MAC de su interfaz WiFi. |
| Nodo | ESP32 de una nevera. Se identifica por su MAC BLE. |
| Evento | Una medición o un suceso generado por un nodo. |

- MAC: mayúsculas con dos puntos, `AA:BB:CC:DD:EE:FF`.
- Mensajes: JSON en UTF-8, nombres en `camelCase`, máximo **2048 bytes**.
- Fechas en los eventos (`ts`): segundos Unix en UTC.
- El campo `v` es la versión del protocolo: `1`.

## 2. Registro del gateway (HTTPS)

El gateway genera en su primer arranque una clave de 32 bytes con `esp_random()`, la guarda en NVS y la representa con 64 caracteres hexadecimales en minúsculas. El backend solo guarda su SHA-256.

`POST /api/gateways/registro`

```json
{ "mac": "AA:BB:CC:DD:EE:FF", "clave": "<64 hex>", "firmware": "1.0.0" }
```

`firmware` es opcional (1 a 20 caracteres). Se llama al arrancar y cada 60 s hasta recibir `aprobado`.

**Huella:** los primeros 8 caracteres del SHA-256 (en hexadecimal) del texto de la clave. El gateway la muestra por el monitor serie y la pantalla de gestión junto a cada solicitud. Como el registro no tiene autenticación, el operador **compara ambas antes de aprobar**, y la aprobación falla si la clave cambió desde que se mostró.

| Situación en el backend | Respuesta | Efecto |
|---|---|---|
| MAC desconocida | `202 {"estado":"pendiente"}` | Crea el gateway como pendiente. |
| Pendiente, misma clave | `202 {"estado":"pendiente"}` | Espera aprobación. |
| Pendiente, clave distinta | `202 {"estado":"pendiente"}` | Reemplaza la clave. |
| Aprobado, misma clave | `200 {"estado":"aprobado"}` | El gateway se conecta por MQTT. Descarta un cambio de clave pendiente. |
| Aprobado, clave distinta | `202 {"estado":"cambio_pendiente"}` | La clave anterior sigue activa hasta aprobar el cambio. |
| Desactivado | `403 {"estado":"desactivado"}` | Deja de reintentar hasta reiniciar. |
| Cuerpo inválido | `400 {"error":"..."}` | |
| Demasiados intentos (30 por minuto y por IP) | `429 {"error":"..."}` | Reintenta más tarde. |
| Ya hay 50 gateways pendientes | `429 {"error":"..."}` | Solo afecta a MAC nuevas. |

## 3. MQTT

MQTT 3.1.1. Los gateways entran por `mqtts://<dominio>:8883`; el TLS termina en Traefik. El backend entra por la red interna al puerto 1884.

### Identidades

| Quién | Usuario | Client ID | Entrada | Puede publicar | Puede suscribirse |
|---|---|---|---|---|---|
| Gateway aprobado | su MAC | su MAC | 1883 (vía 8883) | sus temas `eventos` y `estado` | sus temas `respuesta` y `config` |
| Backend | `plataforma` | `plataforma` | solo 1884 | `respuesta` y `config` de cualquier gateway; `desconectar` | `eventos` y `estado` de todos |
| Monitor | `monitor` | cualquiera que no sea una MAC ni `plataforma` | 1883 (vía 8883) | nada | todo, salvo `$SYS` |

Un gateway pendiente o desactivado recibe `CONNACK` 5 (no autorizado); si el broker no puede consultar al backend, `CONNACK` 3 (no disponible) y el gateway reintenta. No hay conexiones anónimas. Todos los clientes deben usar **sesión limpia**, para que el broker no acumule mensajes de quien está desconectado. El broker corta cualquier conexión que envíe un paquete de más de 4096 bytes. La restricción del client ID del monitor evita que desconecte a otro cliente al usar su identificador.

### Temas

| Tema | Publica | QoS | Retenido |
|---|---|---|---|
| `iot/v1/gateways/<mac>/eventos` | gateway | 1 | No |
| `iot/v1/gateways/<mac>/respuesta` | backend | 1 | No |
| `iot/v1/gateways/<mac>/config` | backend | 1 | Sí |
| `iot/v1/gateways/<mac>/estado` | gateway | 1 | Sí |
| `iot/v1/interno/desconectar` | backend | 1 | No |

Solo `config` y `estado` pueden ser retenidos.

### 3.1 `eventos`

Un evento por mensaje.

```json
{
  "v": 1,
  "id": "a1b2c3d4e5f6-1a2b3c4d-00000001",
  "nodo": "A1:B2:C3:D4:E5:F6",
  "tipo": "temperatura",
  "valor": 5.4,
  "ts": 1795960000,
  "calidadReloj": "sincronizado",
  "saturado": false
}
```

- `id`: `<MAC del nodo en minúsculas sin dos puntos>-<arranque>-<secuencia>`, los dos últimos en 8 dígitos hexadecimales. `arranque` es aleatorio en cada arranque del nodo. El `id` no indica orden.

| `tipo` | `valor` | Rango válido | ¿Es alerta? |
|---|---|---|---|
| `temperatura` | °C | -40 a 80 | Si queda fuera del rango vigente en el servidor al guardarla (de fábrica, 2 a 8) |
| `apertura` | distancia en cm | 0 a 500 | Siempre |
| `impacto` | g | 3 a 28 | Siempre |
| `error_sensor` | 1 DHT22, 2 MPU6050, 3 HC-SR04 | 1, 2 o 3 | Siempre |

- `saturado`: solo puede ser `true` en `impacto` (algún eje llegó al límite del sensor).
- `calidadReloj`:
  - `sincronizado`: el nodo tenía hora al medir.
  - `estimado`: hora calculada después, dentro del mismo arranque.
  - `recepcion_gateway`: no había hora; es la de llegada al gateway. No se asocia a ninguna sesión.
- `ts`: no puede ser anterior a 2020-01-01 ni estar más de 300 s en el futuro.

### 3.2 `respuesta`

```json
{ "v": 1, "id": "a1b2c3d4e5f6-1a2b3c4d-00000001", "resultado": "guardado" }
```

```json
{ "v": 1, "id": "a1b2c3d4e5f6-1a2b3c4d-00000001", "resultado": "rechazado", "motivo": "nodo_desconocido" }
```

Se envía **después** de confirmar en la base de datos.

| `motivo` | Causa |
|---|---|
| `formato` | No es JSON válido, faltan campos o tienen otro tipo. |
| `version` | `v` distinto de 1. |
| `identificador` | `id` mal formado o que no corresponde al nodo. |
| `fuera_de_rango` | `valor` fuera del rango de su tipo. |
| `reloj` | `ts` fuera de los límites. |
| `nodo_desconocido` | El nodo no está dado de alta o está desactivado. |
| `nodo_no_asignado` | El nodo está asignado a otro gateway o a ninguno. |
| `colision` | Ya existe ese `id` con otro contenido. |

Reglas:

1. El gateway tiene **un solo evento en vuelo**. Lo borra al recibir una respuesta con su `id`, sea `guardado` o `rechazado`, y pasa al siguiente.
2. Sin respuesta en **10 s**, vuelve a publicar el mismo evento.
3. Un `id` repetido con el mismo `nodo`, `tipo`, `valor` y `saturado` responde `guardado` sin crear otra fila. Se conservan el `ts` y la `calidadReloj` de la primera vez.
4. Todo rechazo se guarda con el mensaje original y su motivo.
5. Ante un fallo temporal (por ejemplo, la base caída) el backend **no responde**.
6. El backend solo procesa eventos de gateways aprobados; a los demás no les responde.
7. Si un mensaje no tiene un `id` de texto, el backend lo guarda como rechazado pero no puede responder. Por eso el gateway solo publica registros que haya podido leer y convertir correctamente, y descarta (avisando por serie) los ilegibles.

### 3.3 `config`

```json
{ "v": 1, "nodos": [{ "mac": "A1:B2:C3:D4:E5:F6", "codigo": "NEV-01" }] }
```

- Hasta **8 nodos** por gateway. `codigo`: 1 a 50 caracteres.
- El gateway guarda la última configuración en NVS para arrancar sin red, y solo se conecta a los nodos de la lista.
- El backend la publica al aprobar el gateway, al cambiar sus nodos y en cada conexión con el broker.
- Para borrarla (gateway desactivado) publica un mensaje retenido vacío.

### 3.4 `estado`

Al conectar y cada 60 s:

```json
{
  "v": 1,
  "enLinea": true,
  "firmware": "1.0.0",
  "uptimeS": 86400,
  "rssiWifi": -61,
  "cola": 0,
  "memoriaLibre": 120000,
  "hora": "ntp",
  "nodosNoVistos": []
}
```

- `hora`: `ntp`, `rtc` o `ninguna`.
- `nodosNoVistos`: nodos de la configuración que no respondieron desde el estado anterior.

*Last will* retenido: `{ "v": 1, "enLinea": false }`.

### 3.5 `desconectar`

```json
{ "mac": "AA:BB:CC:DD:EE:FF" }
```

El broker cierra la conexión de ese gateway, también si se estaba autenticando en ese momento. Se usa al desactivarlo o al aprobar un cambio de clave, **después** de guardar el cambio en la base.

## 4. Autenticación entre broker y backend

`POST /interno/mqtt/auth` en el puerto **3001** del dashboard, que no se publica. Cabecera `x-secreto-interno` con el secreto compartido.

```json
{ "mac": "AA:BB:CC:DD:EE:FF", "clave": "<64 hex>" }
```

| Respuesta | Significado |
|---|---|
| `200 {"aprobado":true}` | Gateway aprobado y clave correcta. |
| `200 {"aprobado":false}` | No autorizado. |
| `401` | Secreto interno incorrecto. |
| `400` | Cuerpo no válido. |

Si el backend no responde, el broker rechaza la conexión con `CONNACK` 3 y el gateway reintenta.

## 5. BLE entre nodo y gateway

El nodo es servidor GATT y el gateway es cliente. MTU solicitado: 100. Números en *little-endian*.

| Elemento | UUID | Acceso |
|---|---|---|
| Servicio (anunciado por el nodo) | `b23f1a10-12c4-4d98-bf14-16bc0f100001` | |
| Datos | `b23f1a10-12c4-4d98-bf14-16bc0f100002` | Lectura |
| Confirmación | `b23f1a10-12c4-4d98-bf14-16bc0f100003` | Escritura |
| Reloj | `b23f1a10-12c4-4d98-bf14-16bc0f100004` | Escritura |

**Datos** (24 bytes): el registro más antiguo sin confirmar. Si no hay ninguno, un solo byte `0`.

| Byte | Campo | Tipo |
|---|---|---|
| 0 | versión (1) | u8 |
| 1 | tipo: 1 temperatura, 2 apertura, 3 impacto, 4 error de sensor | u8 |
| 2 | calidad: 0 sin hora, 1 sincronizado, 2 estimado | u8 |
| 3 | saturado: 0 o 1 | u8 |
| 4 a 7 | arranque (distinto de 0) | u32 |
| 8 a 11 | secuencia (desde 1) | u32 |
| 12 a 15 | hora Unix UTC, 0 si no hay | u32 |
| 16 a 19 | milisegundos desde el arranque | u32 |
| 20 a 23 | valor | float32 |

**Confirmación** (8 bytes): `arranque` u32 y `secuencia` u32. El gateway la escribe **solo después de guardar el registro en su flash**; entonces el nodo lo borra.

**Reloj** (4 bytes): hora Unix UTC u32. El gateway la escribe al conectarse.

Si el registro llega sin hora válida (calidad 0), el gateway pone la suya y marca `recepcion_gateway`. Si tampoco la tiene, no lo confirma y el nodo lo conserva.

Un registro de 24 bytes con versión, arranque y secuencia correctos pero valores imposibles se confirma y se descarta, para que no bloquee a los siguientes. Uno que no se entiende (otro tamaño o versión) no se confirma.

El cifrado es **opcional** y se elige al compilar: con una clave de 6 dígitos, las tres características exigen un enlace cifrado y emparejado con esa clave (LE Secure Connections, entrada de clave; el nodo la «muestra» y el gateway la introduce). Sin clave, el enlace va sin cifrar. Ver [firmware/comun](../firmware/comun/README.md).
