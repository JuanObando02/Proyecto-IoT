# Arquitectura

Supervisión de neveras de reactivos de diagnóstico durante el transporte terrestre: temperatura, aperturas e impactos. Las decisiones y su porqué están en [PLAN.md](PLAN.md); los mensajes exactos, en [PROTOCOLO.md](PROTOCOLO.md).

## Vista general

Imagen para presentaciones: [arquitectura.png](img/diagramas/arquitectura.png).

```mermaid
flowchart LR
  subgraph Nevera
    S["DHT22 · MPU6050 · HC-SR04"] --> N["Nodo ESP32<br/>cola en flash"]
  end
  subgraph Vehículo
    G["Gateway ESP32<br/>cola en flash"] --- R["RTC DS3231"]
  end
  subgraph Servidor["Servidor (Docker Compose en Coolify)"]
    T["Traefik<br/>TLS"]
    B["Broker MQTT<br/>Aedes"]
    D["Dashboard<br/>API · ingesta · web"]
    P[("PostgreSQL")]
    C["Respaldos"]
  end
  U["Operador y clientes<br/>navegador"]
  E["Resend<br/>correo"]

  N <-- "BLE" --> G
  G -- "MQTT + TLS :8883" --> T
  G -- "HTTPS :443 (registro)" --> T
  U -- "HTTPS :443" --> T
  T --> B
  T --> D
  B <-- "red interna :1884" --> D
  B -- "¿gateway aprobado? :3001" --> D
  D --> P
  C --> P
  D -- "alerta nueva" --> E
  E -. "correo al cliente" .-> U
```

## Capas

| Capa | Componentes |
|---|---|
| Percepción | DHT22, MPU6050 y HC-SR04 en el ESP32 nodo |
| Red | Bluetooth Low Energy (nodo ↔ gateway), WiFi, MQTT sobre TLS |
| Procesamiento y almacenamiento | Gateway con RTC y cola en flash, broker MQTT, backend, PostgreSQL |
| Aplicación | Web con resumen, gráficas, alertas, historial, CSV y gestión |

## Tecnologías

| Parte | Tecnología | Carpeta |
|---|---|---|
| Nodo y gateway | C++, Arduino sobre PlatformIO, NimBLE, esp-mqtt, LittleFS | [firmware/](../firmware/README.md) |
| Broker | Node.js, TypeScript, Aedes | [broker/](../broker/README.md) |
| Backend | Node.js, Express, Prisma | [dashboard/](../dashboard/README.md) |
| Base de datos | PostgreSQL | `dashboard/backend/prisma` |
| Correo | API de Resend | `dashboard/backend/src/correo` |
| Web | React, Vite | [dashboard/web](../dashboard/README.md) |
| Contrato compartido | TypeScript y Zod; cabeceras C++ comprobadas contra él | `compartido/` |
| Pruebas sin placas | Gateway simulado e integración | [simulador/](../simulador/README.md) |
| Despliegue | Docker Compose, Traefik, Let's Encrypt | [deploy/](../deploy/README.md) |

## Recorrido de un dato

```mermaid
sequenceDiagram
  participant N as Nodo
  participant G as Gateway
  participant B as Broker
  participant D as Backend
  participant W as Web

  N->>N: mide y guarda en flash
  G->>N: lee por BLE el registro más antiguo
  G->>G: guarda en flash
  G->>N: confirma
  N->>N: borra
  G->>B: publica el evento (uno a la vez)
  B->>D: entrega
  D->>D: valida y guarda en la base
  D->>B: responde «guardado» o «rechazado»
  B->>G: entrega la respuesta
  G->>G: borra
  D-->>W: aviso en vivo
  Note over D: si es la primera alerta de ese tipo,<br/>envía un correo al cliente
```

Cada eslabón borra su copia **solo cuando el siguiente confirma que la tiene**. Si algo se corta, se reintenta; los repetidos se reconocen por el identificador del evento y se guardan una sola vez.

| Si falla | Qué pasa |
|---|---|
| El enlace BLE | El nodo conserva los registros (unos 2 días de lecturas) |
| La red del vehículo | El gateway sigue recogiendo y guarda en flash |
| El broker | El gateway reconecta; el backend vuelve a publicar la configuración |
| El backend o la base | No se responde, así que el gateway repite hasta que se guarde |
| La energía en nodo o gateway | La cola está en flash y conserva el orden |

## Datos

```mermaid
erDiagram
  USUARIO ||--o{ PEDIDO : "es cliente de"
  PEDIDO ||--o{ SESION : "se monitorea en"
  NEVERA ||--o{ SESION : "viaja en"
  NODO ||--o{ SESION : "mide en"
  GATEWAY ||--o{ NODO : "atiende"
  NODO ||--o{ EVENTO : "mide"
  SESION |o--o{ EVENTO : "agrupa"
  GATEWAY ||--o{ EVENTO : "entrega"
  GATEWAY ||--o{ RECHAZADO : "envió"
  SESION ||--o{ AVISO_CORREO : "ya avisó"
```

Una **sesión** (en la web, «monitoreo») asocia un pedido, una nevera y un nodo durante un intervalo. Cada evento pertenece a la sesión abierta en la hora en que se **midió**, aunque llegue después. La base impide que un nodo o una nevera estén en dos sesiones a la vez. Aparte, la tabla de ajustes guarda en una sola fila el rango de temperatura que elige el operador; sin ella rige el de fábrica.

## Seguridad

| Qué se protege | Cómo |
|---|---|
| Comunicación del gateway | MQTT sobre TLS (8883) y registro por HTTPS, validando el certificado |
| Alta de un gateway | Se registra como pendiente; el operador compara su huella y lo aprueba |
| Identidad del dispositivo | Clave propia de 32 bytes generada en el equipo; el servidor guarda solo su SHA-256 |
| Permisos por tema | Cada gateway publica y lee únicamente en sus temas |
| Red interna | La entrada del backend al broker, la autenticación y la base no se publican |
| Acceso web | Contraseñas con scrypt, sesión en cookie segura, roles de operador y cliente, límite de intentos |
| Datos de cada cliente | La API, las descargas y los avisos en vivo filtran por cliente |
| Web | Política de contenido que solo admite archivos propios; protección contra CSRF |
| Enlace nodo ↔ gateway | Cifrado opcional con clave ([ver limitaciones](LIMITACIONES.md)) |
| Secretos | Solo en variables de entorno del servidor y en archivos fuera de git |
| Correo | La dirección solo la ve el operador; no se escribe en los registros |

## Casos de uso

| Caso de uso | Dónde está | Cómo se ha comprobado |
|---|---|---|
| CU-01 Registrar neveras | Web: Nodos y neveras | Pruebas y recorrido en navegador |
| CU-02 Iniciar monitoreo | Web: Envíos | Pruebas y recorrido en navegador |
| CU-03 Monitorear temperatura | Nodo, cada 30 s | Con simulador; falta placa |
| CU-04 Temperatura fuera de rango | Backend (fuera del rango vigente; de fábrica, 2 a 8 °C) | Pruebas |
| CU-05 Aperturas | Nodo (HC-SR04) | Lógica probada; falta placa |
| CU-06 Golpes e impactos | Nodo (MPU6050, desde 5 g) | Lógica probada; falta placa |
| CU-07 Alertas | Web: Resumen y Alertas; correo al cliente | Con simulador; correo con pruebas automáticas |
| CU-08 Estado de las neveras | Web: Resumen y detalle | Con simulador |
| CU-09 Historial | Web: Historial y CSV | Pruebas y navegador |
| CU-10 Finalizar monitoreo | Web: Envíos | Pruebas y navegador |

El detalle y los resultados están en la [matriz de pruebas](PRUEBAS.md).
