# Plan del proyecto

Sistema IoT para supervisar temperatura, aperturas e impactos de neveras de reactivos de diagnóstico durante el transporte terrestre. «FríoTrack» es un nombre provisional.

El seguimiento se hace con los [issues del repositorio](https://github.com/JuanObando02/Proyecto-IoT/issues). Este documento recoge las decisiones; el estado de cada tarea vive en su issue. Para el informe y la presentación: [INFORME.md](INFORME.md).

## 1. Fuentes

| Fuente | Qué aporta |
|---|---|
| Documento «Proyecto Final IoT» (Grupo 8, USC) | Requisitos y casos de uso. Su plan semanal y su reparto por integrante no se siguen. |
| [Backend-control-temperatura](https://github.com/JuanObando02/Backend-control-temperatura) | Registro y aprobación de dispositivos, claves, configuración remota, estado en línea, pantallas de gestión. |
| [firmware-control-temperatura](https://github.com/JuanObando02/firmware-control-temperatura) | Identidad, registro, cola en flash, hora con DS3231, NimBLE, MQTT. |
| Prototipo «FríoTrack» (zip, no se sube) | Nodo con tres sensores, GATT, confirmación tras guardar, envíos y sesiones, roles, diseño web. |

Los repositorios anteriores no se modifican; solo se copia código.

### Comprobado el 2026-11-29

- Backend anterior: 62 de 62 pruebas pasan.
- FríoTrack: ambos firmwares compilan y la prueba de integración en Docker pasa (4 eventos únicos con un duplicado, 3 alertas, permisos y cierre de sesión).
- FríoTrack: `npm audit` de la plataforma reporta 9 vulnerabilidades (4 moderadas, 5 altas).
- Sin probar: placas físicas y web de FríoTrack contra la API real.

## 2. Requisitos fijos

| Tema | Valor |
|---|---|
| Temperatura | DHT22, una lectura cada 30 s (antes 120 s; cambiado para la exposición), rango de fábrica 2 a 8 °C (alerta fuera del rango vigente) |
| Impacto | MPU6050 en ±16 g, alerta desde 5 g (antes 3 g; ajustado en las pruebas con la caja) |
| Apertura | HC-SR04, se registra cada apertura; abre en 20 cm y cierra en 15 cm (calibrado en la caja de prueba) |
| Hora | RTC DS3231 en el gateway, sincronizado por NTP |
| Sin conexión | Los registros se guardan en flash y se envían al volver la señal |
| Usuarios | Operador (todo) y cliente (solo sus envíos) |
| Seguridad | MQTT con TLS en el 8883, credenciales por dispositivo, permisos por tema, acceso web con roles |
| Fuera de alcance | GPS, control de refrigeración, validación química |

Casos de uso: registrar neveras, iniciar y finalizar monitoreo, medir temperatura, detectar fuera de rango, aperturas e impactos, alertas visuales, consultar estado e historial.

## 3. Arquitectura

```
 Nevera                 Vehículo                         Servidor (Coolify, un Docker Compose)
┌────────┐   BLE    ┌───────────┐  MQTT+TLS 8883   ┌─────────┐   ┌────────────────────────────┐
│  Nodo  │◄────────►│  Gateway  │◄────────────────►│ Traefik │──►│ broker :1883 (dispositivos)│
│ ESP32  │          │  ESP32    │                  │         │   │ broker :1884 (plataforma)  │
└────────┘          │  + DS3231 │──HTTPS registro─►│  :443   │──►│ dashboard :3000 (web, API) │
 DHT22              └───────────┘                  └─────────┘   │ dashboard :3001 (interno)  │
 MPU6050                                                         │ postgres · respaldo        │
 HC-SR04                                                         └──────────────┬─────────────┘
                                                                                └──► Resend (correo)
```

- Internet solo llega a Traefik: 443 (web y registro) y 8883 (MQTT).
- Los puertos 1884, 3001 y el de PostgreSQL no se publican.
- El dashboard se conecta al broker por la red interna (`:1884`). La dirección va en `MQTT_URL`, así que separar los servidores es un cambio de configuración (más una entrada TLS para la plataforma).
- Detalle y diagramas: [ARQUITECTURA.md](ARQUITECTURA.md).

## 4. Decisiones

| Tema | Decisión |
|---|---|
| Lenguaje | TypeScript en broker, backend y web; C++ en firmware |
| Estructura | Monorepo con npm workspaces; tipos del contrato en `compartido/` |
| Backend | Express, Prisma, PostgreSQL (también en local, con Docker) |
| Web | React con Vite; actualización en vivo; usuarios cliente creados desde la web |
| Broker | Aedes, servicio separado; pregunta al backend si un gateway está aprobado |
| TLS | Termina en Traefik con certificado de Let's Encrypt |
| Monitoreo | Usuario `monitor` de solo lectura para MQTT Explorer; solo existe si se define su clave |
| Entrega | El backend responde `guardado` o `rechazado`; los rechazados se conservan y se ven en la web |
| Alta de nodos | Manual en la web; la lista llega al gateway por configuración retenida |
| BLE | Cifrado opcional con clave de 6 dígitos, elegido al compilar; desactivado hasta probarlo en placa |
| Despliegue | Un Docker Compose con broker, dashboard, PostgreSQL y respaldos; un Dockerfile en `broker/` y otro en `dashboard/`. Coolify despliega `main` |
| Dominios | Web `iot-dashboard.juanobando.dev`; MQTT `mqtt.juanobando.dev`; remitente `friotrack@juanobando.dev` |
| Estado en línea | Un gateway está en línea si no anunció su caída y dio noticias en los últimos 3 minutos |
| CSV | Separado por `;`, coma decimal y hora de Colombia, para abrirlo en Excel |
| Cola llena (por confirmar) | Se descarta lo más viejo; las alertas van aparte y las lecturas normales no las desplazan |
| Alertas externas | Visuales en la web y correo con Resend al cliente: el primero de cada tipo en cada monitoreo |
| Rangos y umbrales | Rango de temperatura general, que el operador cambia en la web (antes fijo); impacto fijo en el firmware |

## 5. Contrato (resumen)

La versión completa y vigente está en [PROTOCOLO.md](PROTOCOLO.md). Lo que sigue es un resumen.

### Identidad y registro del gateway

- Se identifica por su MAC WiFi. Genera una clave de 32 bytes y la guarda en NVS; el backend solo guarda el SHA-256.
- Se registra por HTTPS (`POST /api/gateways/registro`) y queda `pendiente` hasta que el operador lo aprueba.
- Estados: `pendiente`, `aprobado`, `desactivado`. Un cambio de clave de un gateway aprobado espera aprobación.
- Conexión MQTT: usuario y client ID son la MAC; la contraseña es la clave.

### Temas

| Tema | Sentido | Retenido | Contenido |
|---|---|---|---|
| `iot/v1/gateways/<mac>/eventos` | gateway → backend | No | Un evento por mensaje |
| `iot/v1/gateways/<mac>/respuesta` | backend → gateway | No | `{id, resultado, motivo?}` |
| `iot/v1/gateways/<mac>/config` | backend → gateway | Sí | Nodos asignados |
| `iot/v1/gateways/<mac>/estado` | gateway → backend | Sí | Salud del gateway; *last will* `{"v":1,"enLinea":false}` |

El prefijo `iot` es neutro porque el nombre del producto está pendiente. Además hay un tema interno para que el backend ordene al broker desconectar un gateway.

### Evento

```json
{"v":1,"id":"a1b2c3d4e5f6-1a2b3c4d-00000001","nodo":"A1:B2:C3:D4:E5:F6",
 "tipo":"temperatura","valor":5.4,"ts":1795960000,"calidadReloj":"sincronizado","saturado":false}
```

- `tipo`: `temperatura`, `apertura`, `impacto`, `error_sensor`.
- `calidadReloj`: `sincronizado`, `estimado`, `recepcion_gateway` (este último no se asocia solo a una sesión).
- `id` es único: reenviar un evento ya guardado responde `guardado` sin duplicarlo.

### Reglas de entrega

1. El nodo borra un registro cuando el gateway confirma que lo guardó en flash.
2. El gateway borra un evento cuando llega la respuesta de la aplicación, no con el `PUBACK`.
3. El backend responde `guardado` o `rechazado` **después** de confirmar en la base.
4. Ante un fallo temporal no responde, y el gateway reintenta.
5. Al conectar o reconectar con el broker, el backend vuelve a publicar la configuración de todos los gateways aprobados, porque los retenidos viven en memoria del broker.

## 6. Modelo de datos

`Usuario` (rol, activo, correo) · `Gateway` (MAC, vehículo, claves, estado) · `Nodo` (MAC BLE, código, gateway) · `Nevera` · `Pedido` (cliente, origen, destino) · `Sesion` (pedido, nevera, nodo, inicio, fin) · `Evento` · `MensajeRechazado` · `AvisoCorreo` (monitoreo y tipo ya avisados).

Dos sesiones no pueden solaparse sobre el mismo nodo ni la misma nevera (restricción de exclusión de PostgreSQL, agregada con SQL en la migración).

## 7. Fases e issues

| Fase | Issues |
|---|---|
| 1. Base y contrato | #1 estructura y CI · #2 protocolo y tipos |
| 2. Broker | #3 broker · #4 monitor y desconexión · #5 prueba temprana del 8883 |
| 3. Backend | #6 Prisma · #7 registro de gateways · #8 usuarios · #9 envíos y sesiones · #10 ingesta · #11 configuración · #12 consultas y en vivo · #13 simulador e integración |
| 4. Web | #14 base y login · #15 monitoreo · #16 gestión · #17 rechazados |
| 5. Despliegue | #18 despliegue completo |
| 6. Firmware | #19 nodo · #20 gateway: red · #21 gateway: BLE y cola |
| 7. Pruebas y documentación | #22 pruebas físicas · #23 documentación final |
| 8. Extras | #24 emparejamiento BLE · #25 correo con Resend |
| Pendiente | #26 nombre y dominios |

## 8. Flujo de trabajo

```
feat/<issue>-<tema> ──PR, squash──► develop ──PR, merge──► main (producción)
```

- Rama por issue desde `develop`: `feat/12-consultas`, `fix/21-cola-llena`.
- Commits en español con `(#n)` en el título y los coautores del equipo (ver `CLAUDE.md`).
- GitHub Actions ejecuta pruebas y compila firmware en cada pull request.
- Ningún pull request se une sin aprobación de Juan Sebastian Obando.
- Un issue se cierra cuando está **verificado** (en el servidor o en las placas, si depende de ellos).

## 9. Riesgos y puntos abiertos

| Punto | Estado | Issue |
|---|---|---|
| Entrada TCP 8883 en el Traefik de Coolify | Verificada en producción | #5 |
| El ESP32 debe enviar SNI y validar la cadena de Let's Encrypt | Comprobado en placa el 30 de noviembre | #20 |
| Memoria del gateway con WiFi, TLS y Bluetooth a la vez | Unos 55 KB libres (mínimo 41 KB) en minutos; falta la prueba de 12 horas | #20, #21 |
| El prototipo ordenaba mal la cola entre reinicios | Resuelto: cola por segmentos numerados, probada en el computador | #19 |
| Política de cola llena | Aplicada la propuesta; **por confirmar** | #19, #21 |
| El emparejamiento BLE puede dar problemas | Programado y desactivado; si no es estable queda como limitación | #24 |
| Umbrales de apertura e impacto | **Por calibrar** con el montaje | #22 |
| Prueba de los correos con la clave real | Comprobar tras definir `RESEND_API_KEY` | #25 |
| Nombre definitivo de la aplicación | Provisional: FríoTrack | #26 |
