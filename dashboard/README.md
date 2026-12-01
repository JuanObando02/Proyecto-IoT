# Dashboard

El suscriptor MQTT, la API, la base de datos y la web. Se despliega como un solo servicio ([deploy/](../deploy/README.md)).

| Carpeta | Contenido |
|---|---|
| `backend/src/mqtt` | Conexión con el broker, configuración y desconexiones |
| `backend/src/ingesta` | Eventos y estados que llegan |
| `backend/src/gateways`, `usuarios`, `envios` | Gestión |
| `backend/src/consultas`, `envivo` | Historial, estado actual, CSV y avisos en vivo |
| `backend/src/correo` | Avisos por correo |
| `backend/src/http` | Rutas, sesión y entrega de la web |
| `backend/prisma` | Modelo y migraciones |
| `web/src/paginas` | Una pantalla por archivo |

## Arquitectura del código

Una flecha continua indica que un módulo usa a otro; una punteada, un aviso o una dependencia compartida.

### Backend

```mermaid
flowchart TD
  subgraph entradas["Entradas"]
    PUB["http/publica.ts<br/>API y web · :3000"]
    INT["http/interna.ts<br/>autorización para el broker · :3001"]
    PLA["mqtt/plataforma.ts<br/>suscriptor MQTT"]
  end
  RUT["http/ · rutas<br/>sesion · usuarios · gateways · envios<br/>consultas · rango · envivo · web"]
  subgraph logica["Lógica"]
    ING["ingesta/<br/>eventos y estado que llegan"]
    GES["gateways/ · usuarios/ · envios/<br/>gestión"]
    CON["consultas/<br/>resumen · historial · CSV · rechazados"]
    AJU["ajustes/rango.ts<br/>rango vigente"]
    VIV["envivo/novedades.ts<br/>avisos a la web"]
    COR["correo/<br/>avisos y envío"]
  end
  MEN["mqtt/mensajeria.ts<br/>configuración y desconexiones"]
  DB[("db.ts · Prisma<br/>PostgreSQL")]
  RES(["Resend"])

  PUB --> RUT
  RUT --> GES
  RUT --> CON
  RUT --> AJU
  RUT --> VIV
  PLA --> ING
  PLA --> MEN
  PLA -.-> VIV
  PLA -.-> COR
  ING --> AJU
  GES --> MEN
  GES -.-> VIV
  COR --> AJU
  COR --> RES
  logica --> DB
  INT --> DB
  MEN --> DB
```

`index.ts` lee la configuración y arranca las tres entradas. Las flechas punteadas son avisos: tras guardar un evento se avisa a la web y al correo. Todo usa los formatos de [`@iot/compartido`](../compartido/README.md).

### Web

```mermaid
flowchart TD
  MAI["main.tsx"] --> APP["App.tsx<br/>proveedores y rutas"]
  APP --> SES["sesion.tsx<br/>acceso y rol"]
  APP --> VIV["enVivo.tsx<br/>conexión de avisos"]
  APP --> MAR["componentes/Marco<br/>menú y rango vigente"]
  APP --> SEC["secciones.tsx<br/>pantallas según el rol"]
  SEC --> PAG["paginas/<br/>Resumen · Monitoreo · Eventos · Envios · Equipos<br/>Gateways · Clientes · SinProcesar · Ajustes"]
  PAG --> UI["componentes/ · grafica/<br/>piezas visuales"]
  PAG --> UTI["estado.ts · formato.ts · reloj.ts<br/>cálculos y textos"]
  PAG --> DAT["datos.ts · gestion.ts · rango.ts<br/>consultas que se actualizan solas"]
  MAR --> DAT
  DAT --> API["api.ts<br/>peticiones"]
  SES --> API
  DAT -. "escucha avisos" .-> VIV
  API --> BAC(["Backend · /api"])
  VIV --> BAC
```

## Servicios del backend

| Puerto | Rutas | Quién llega |
|---|---|---|
| 3000 | Toda la API (`/api/…`), incluido el registro de gateways | Internet, a través de Traefik |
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

## Consultas

| Ruta | Devuelve |
|---|---|
| `GET /api/resumen` | Estado de cada monitoreo abierto |
| `GET /api/monitoreos/:id/resumen` | Estado de uno, abierto o finalizado |
| `GET /api/eventos` | Historial paginado, del más reciente al más antiguo |
| `GET /api/eventos/csv` | Los mismos eventos en un archivo, del más antiguo al más reciente |
| `GET /api/en-vivo` | Avisos a medida que ocurren (*Server-Sent Events*) |
| `GET /api/rechazados` | Mensajes que no se pudieron guardar (solo operador), por páginas |

El **estado** incluye la última temperatura, las alertas por tipo y si está «sin datos recientes» (más de 6 minutos sin temperatura). Al operador le dice además si el gateway está en línea: no anunció que se caía y dio noticias en los últimos 3 minutos.

**Filtros** del historial y del CSV: `monitoreoId`, `tipo`, `alertas=1`, `sinMonitoreo=1`, `desde` y `hasta` (fecha ISO con zona; `desde` entra y `hasta` no). El historial admite además `limite` (50 por defecto, hasta 1000) y `cursor`, que es el `siguiente` de la página anterior.

El **CSV** está pensado para Excel en español de Colombia: separado por `;`, decimales con coma y fechas en hora de Colombia.

**En vivo** envía `listo` al conectar, `evento` por cada dato nuevo, `monitoreo` cuando uno empieza o termina y, solo al operador, `gateway` cuando llega su estado. Los avisos perdidos no se repiten: tras cada `listo` la web debe volver a consultar. Los tipos están en [consultas.ts](../compartido/src/consultas.ts).

Un cliente solo recibe, por cualquiera de estas vías, lo de sus propios monitoreos. Los eventos sin monitoreo solo los ve el operador.

## Configuración de los gateways

Cada gateway aprobado tiene en el broker un mensaje retenido con sus nodos activos. Se actualiza al aprobarlo y al cambiar sus nodos; al desactivarlo se borra y se ordena desconectarlo.

Al conectarse o reconectarse con el broker, el backend vuelve a publicar todo y corta a los desactivados. Si la conexión está caída, la gestión sigue respondiendo y los avisos se aplican al volver.

Limitación: si se aprueba un cambio de clave sin conexión con el broker **y** el backend se reinicia antes de recuperarla, esa orden de desconexión se pierde. El gateway seguiría conectado con la clave anterior hasta su siguiente reconexión.

## Avisos por correo

Con `RESEND_API_KEY` definida, al aparecer una alerta en un monitoreo se envía un correo al **cliente** de ese pedido, si su cuenta tiene correo (se pone al crearla o editarla en **Clientes**).

- Solo el **primer aviso de cada tipo** (temperatura, apertura, impacto, error de sensor) en cada monitoreo: como mucho cuatro correos por monitoreo.
- No se avisa de eventos sin monitoreo ni a cuentas desactivadas. La dirección no se verifica.
- Si el envío falla, se registra, se espera un minuto y la siguiente alerta de ese tipo lo reintenta.

| Variable | Uso |
|---|---|
| `RESEND_API_KEY` | Clave de Resend. Vacía: sin correos |
| `CORREO_REMITENTE` | Obligatoria con la clave; de un dominio verificado en Resend |
| `URL_WEB` | Para el enlace al envío |
| `NOMBRE_APP` | Nombre en el asunto; por defecto, FríoTrack |

## Sesión y permisos

| Ruta | Quién |
|---|---|
| `POST /api/gateways/registro`, `GET /api/salud` | Sin sesión |
| `POST`, `GET` y `DELETE /api/sesion` | Cualquiera, para entrar, consultar y salir |
| `/api/gateways`, `/api/usuarios`, `/api/nodos`, `/api/neveras`, `/api/rechazados` | Solo el operador |
| `GET /api/pedidos`, `GET /api/monitoreos`, `/api/resumen`, `/api/eventos`, `/api/en-vivo` | Operador (todo) y cliente (solo lo suyo) |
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
| `WEB_DIR` | `dashboard/web/dist` | Carpeta de la web compilada |

## Web

React con Vite. El backend sirve la versión compilada en el mismo puerto que la API, con una política de contenido que solo admite archivos propios.

```bash
npm run local                 # todo en marcha, web en http://127.0.0.1:3000
npm run dev -w @iot/web       # recarga al editar, en :5173; usa el backend del :3000
```

El nombre de la aplicación se cambia con `VITE_NOMBRE_APP` al compilar (en el despliegue, `NOMBRE_APP`).

| Pantalla | Contenido |
|---|---|
| Resumen | Indicadores, estado de cada nevera en transporte y alertas recientes |
| Monitoreo (al abrir una nevera) | Última lectura, gráfica con la banda del rango vigente, eventos y CSV |
| Alertas e historial | Listas filtrables por monitoreo, tipo y fechas, con descarga en CSV |
| Gateways (operador) | Aprobar con la huella, cambios de clave, estado en línea, desactivar |
| Envíos (operador) | Pedidos, iniciar y finalizar monitoreos |
| Nodos y neveras (operador) | Alta, edición, asignación a gateway |
| Clientes (operador) | Cuentas, contraseñas, correo para alertas, desactivar |
| Sin procesar (operador) | Mensajes rechazados con motivo y contenido, y eventos sin monitoreo |

Las pantallas se actualizan solas con los avisos en vivo y, además, cada minuto. La gráfica parte la línea donde faltan lecturas.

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
