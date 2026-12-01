# Material para el informe y las diapositivas

Todo lo necesario en un solo lugar. El detalle técnico está en los documentos enlazados. Las figuras para las diapositivas están en [img/diagramas/](img/diagramas/) y las capturas en [img/](img/).

> **Antes de usarlo:** las pruebas en las placas se hicieron el 30 de noviembre de 2026 y son observaciones del equipo, sin mediciones anotadas ni capturas guardadas. Lo que quedó parcial o sin realizar está en la [matriz de pruebas](PRUEBAS.md); no presentarlo como comprobado.

**Índice:** [1. Ficha](#1-ficha) · [2. Resumen](#2-resumen) · [3. Problema](#3-el-problema) · [4. Objetivos](#4-objetivos) · [5. Alcance](#5-usuarios-y-alcance) · [6. Requisitos](#6-requisitos-y-cumplimiento) · [7. Arquitectura](#7-arquitectura) · [8. Hardware y firmware](#8-hardware-y-firmware) · [9. Comunicación](#9-comunicación) · [10. Plataforma](#10-plataforma) · [11. Seguridad](#11-seguridad) · [12. Casos de uso](#12-casos-de-uso) · [13. Pruebas](#13-pruebas-y-resultados) · [14. Despliegue](#14-despliegue) · [15. Decisiones](#15-decisiones-de-diseño) · [16. Problemas resueltos](#16-problemas-encontrados-y-cómo-se-resolvieron) · [17. Cambios frente a la propuesta](#17-cambios-frente-a-la-propuesta-inicial) · [18. Limitaciones y futuro](#18-limitaciones-y-trabajo-futuro) · [19. Diapositivas](#19-guion-de-diapositivas) · [20. Demostración](#20-cómo-hacer-la-demostración) · [21. Preguntas probables](#21-preguntas-probables) · [22. Glosario](#22-glosario)

## 1. Ficha

| Dato | Valor |
|---|---|
| Proyecto | Monitoreo IoT de la cadena de frío en el transporte de reactivos de diagnóstico |
| Nombre de la aplicación | FríoTrack (provisional) |
| Curso | Internet de las Cosas |
| Universidad | Universidad Santiago de Cali, Facultad de Ingeniería |
| Grupo | 8 |
| Integrantes | Catalina Estrada Rivas · David Steven Muñoz · Juan Sebastian Obando |
| Docente | Jonathan Hernández |
| Web en producción | `https://iot-dashboard.juanobando.dev` |
| Broker en producción | `mqtt.juanobando.dev:8883` (MQTT con TLS) |

## 2. Resumen

Sistema IoT que supervisa, durante el transporte terrestre, la **temperatura**, las **aperturas** y los **golpes** de cada nevera de reactivos. Un **nodo** ESP32 en la nevera mide y guarda; un **gateway** ESP32 en el vehículo recoge los datos por Bluetooth de baja energía y los envía por **MQTT sobre TLS** a un servidor propio; una **web** muestra el estado en vivo, las alertas y el historial a la empresa y a cada cliente. Ningún dato se pierde si falla la señal: cada eslabón conserva su copia hasta que el siguiente confirma que la tiene.

**La idea en una frase:** de un registro manual al recoger y entregar, a una supervisión continua y trazable de cada envío.

### En cifras

| | |
|---|---|
| Dispositivos | 2 ESP32 y 4 módulos (DHT22, MPU6050, HC-SR04, DS3231) |
| Código | Unas 8 200 líneas en TypeScript (con estilos de la web aparte) y 2 400 en C++, más 6 300 de pruebas |
| Pruebas automáticas | 479 en TypeScript y más de 260 000 comprobaciones del firmware |
| Servidor | 4 servicios en contenedores; unos 130 MB de memoria en reposo |
| Seguridad desde internet | 15 de 15 comprobaciones superadas |

## 3. El problema

**Contexto.** Una empresa transporta reactivos de diagnóstico *in vitro* desde fabricantes y proveedores hacia laboratorios clínicos y distribuidores, entre ciudades (Cali a Pasto, Bogotá o Buga) y en recorridos urbanos con varias paradas. Los camiones llevan carga mixta; los reactivos refrigerados viajan en neveras de icopor con geles.

**Situación actual.** La temperatura se anota al recoger y al entregar (y al cambiar geles en envíos largos), a veces de forma parcial. No hay supervisión continua de cada nevera.

**Consecuencias.** Deterioro de reactivos, pérdidas económicas, reclamos, y sin manera de demostrar que se cumplieron las condiciones, ni de saber cuándo ocurrió una anomalía.

**Pregunta.** ¿Cómo supervisar las condiciones de conservación de los reactivos durante su transporte terrestre, de manera que se puedan detectar oportunamente variaciones de temperatura, golpes y aperturas, proporcionando información trazable sobre el estado de cada envío?

**Por qué es un buen problema de IoT.** Reúne medición de variables de distinta naturaleza, comunicación entre dispositivos con conectividad intermitente y consulta por usuarios con necesidades distintas, con criterios verificables: un rango, un umbral de impacto y una condición de apertura.

## 4. Objetivos

**General.** Desarrollar un sistema IoT para la supervisión de las condiciones de conservación de reactivos de diagnóstico *in vitro* durante su transporte terrestre, mediante el monitoreo de temperatura y la detección complementaria de golpes y aperturas, con el propósito de facilitar el seguimiento de los envíos y la identificación oportuna de posibles anomalías.

| Objetivo específico | Cómo se cumple | Estado |
|---|---|---|
| Identificar los requerimientos técnicos y operativos | Requisitos de la sección 6 y [PLAN.md](PLAN.md) | Cumplido |
| Diseñar la arquitectura de adquisición, transmisión y almacenamiento | [ARQUITECTURA.md](ARQUITECTURA.md) y [PROTOCOLO.md](PROTOCOLO.md) | Cumplido |
| Elaborar una plataforma de consulta en tiempo real e historial por pedido y nevera | Web desplegada | Cumplido, con datos de las placas |
| Construir un prototipo IoT de temperatura, golpes y aperturas | Firmware de nodo y gateway | Cumplido: probado en las placas |

## 5. Usuarios y alcance

| Actor | Rol | Qué hace en el sistema |
|---|---|---|
| Operador | Personal de la empresa | Registra equipos, inicia y finaliza monitoreos, consulta todo |
| Cliente | Laboratorio o distribuidor | Consulta el estado y el historial de **sus** envíos; recibe alertas por correo |

**Incluye:** temperatura cada 30 segundos, cada apertura, impactos desde 5 g, fecha y hora, almacenamiento local sin conexión, alertas en la web y por correo, historial y exportación.

**No incluye:** localización GPS, control de la refrigeración, modificación automática de la temperatura ni validación de la estabilidad química de los reactivos.

**Prototipo:** una caja de zapatos representa la nevera; un nodo y un gateway. El diseño admite hasta 8 nodos por gateway.

## 6. Requisitos y cumplimiento

| Requisito | Implementación | Estado |
|---|---|---|
| Rango de 2 a 8 °C, que el operador puede cambiar | Alerta si queda fuera del rango vigente (apartado «Ajustes» de la web) | Probado con simulador |
| Temperatura cada 30 segundos | DHT22 cada 30 s | Probado en placa |
| Registrar cada apertura | HC-SR04 con histéresis (abre ≥ 20 cm, cierra ≤ 15 cm, 3 lecturas) | Probado en placa, calibrado en la caja de prueba |
| Impactos entre 3 y 16 g | MPU6050 en ±16 g, 200 muestras/s; se informa el pico | Probado en placa (se alerta desde 5 g) |
| Fecha y hora | RTC DS3231 y NTP en el gateway, que se la da al nodo | NTP probado en placa; DS3231 por confirmar |
| Sin conexión no se pierde | Colas en flash en nodo y gateway | Probado en computador con cortes de energía |
| Alertas visibles | Web (y correo) | Web y correo probados en producción |
| Historial por envío | Filtros, gráfica y CSV | Probado |
| Cifrado con MQTT en 8883 | TLS con certificado de Let's Encrypt | Probado en producción |
| Autenticación de dispositivos | Clave propia por gateway y aprobación manual | Probado |
| Permisos por tópico | El broker limita cada gateway a sus temas | Probado |
| Roles operador y cliente | Inicio de sesión y filtro por cliente | Probado |

## 7. Arquitectura

![Arquitectura general](img/diagramas/arquitectura.png)

### Por capas

| Capa | Componentes |
|---|---|
| Percepción | DHT22, MPU6050, HC-SR04 en el ESP32 nodo |
| Red | Bluetooth Low Energy, WiFi (datos móviles compartidos), MQTT sobre TLS |
| Procesamiento y almacenamiento | Gateway con RTC y cola en flash, broker MQTT, backend, PostgreSQL |
| Aplicación | Web: resumen, gráficas, alertas, historial, gestión; correo |

### Recorrido de un dato

![Secuencia de un dato](img/diagramas/secuencia.png)

**La regla clave:** cada eslabón borra su copia solo cuando el siguiente confirma que la tiene.

| Si falla… | Qué pasa |
|---|---|
| Bluetooth | El nodo guarda (unos 2 días de lecturas) |
| La red del vehículo | El gateway sigue recogiendo y guarda en flash |
| El broker | El gateway reconecta y recibe de nuevo su configuración |
| El backend o la base | No se responde, así que el gateway repite |
| La energía | Las colas están en flash y conservan el orden |
| Se repite un envío | Se reconoce por el identificador y se guarda una sola vez |

### Modelo de datos

![Modelo de datos](img/diagramas/datos.png)

Un **monitoreo** asocia un pedido, una nevera y un nodo durante un intervalo. Cada evento pertenece al monitoreo abierto a la hora en que se **midió**, aunque llegue horas después. La base de datos impide que un nodo o una nevera estén en dos monitoreos a la vez.

## 8. Hardware y firmware

Materiales y conexiones: [CABLEADO.md](CABLEADO.md).

| Componente | Función | Conexión |
|---|---|---|
| ESP32 (nodo) | Mide, guarda y sirve los datos por BLE | DevKitC V4 de 38 pines; sensores en el lado del 3V3 |
| DHT22 | Temperatura (precisión nominal ±0,5 °C) | GPIO 25 |
| MPU6050 | Aceleración en tres ejes, ±16 g | I²C: GPIO 32 y 33 |
| HC-SR04 | Distancia a la tapa | Alimentado a 3,3 V; TRIG 26, ECHO 27 |
| ESP32 (gateway) | Recoge, guarda y transmite | |
| DS3231 | Hora sin internet | I²C: GPIO 21 y 22 |

![Montaje del nodo](img/diagramas/wokwi-nodo.png)

![Montaje del gateway](img/diagramas/wokwi-gateway.png)

Versión por etiquetas, útil al cablear: [nodo](img/diagramas/cableado.png) y [gateway](img/diagramas/cableado-gateway.png). Archivos para Wokwi: [wokwi/](wokwi/README.md).

### Nodo

- Temperatura cada 30 s; distancia cada 150 ms; aceleración a 200 muestras/s leídas de la memoria interna del sensor, para no perder golpes mientras atiende lo demás.
- Un golpe se informa con su **pico** dentro de una ventana de 100 ms; no se cuenta otro hasta que vuelve la calma.
- Un sensor averiado avisa una vez y luego como mucho cada 10 minutos.
- Sin reloj propio: usa la hora que le escribe el gateway y estima la de lo medido antes en el mismo arranque.

### Gateway

- Genera su clave, se registra por HTTPS y espera aprobación.
- Visita los nodos asignados, les da la hora y recoge sus registros; confirma **solo** cuando ya están en su flash.
- Envía de uno en uno y borra cuando el servidor responde.
- Publica su estado cada minuto; si desaparece, el broker avisa por él (*last will*).

### Colas en flash

| | Lecturas normales | Alertas |
|---|---|---|
| Nodo | 6 400 (unos 2 días) | 1 280 |
| Gateway | 17 920 (unas 18 horas con 8 nodos) | 6 400 |

Llenas, se descarta lo más viejo; las lecturas normales **nunca desplazan a las alertas**.

## 9. Comunicación

### Bluetooth Low Energy (nodo ↔ gateway)

El nodo es servidor GATT con tres características: **datos** (registro de 24 bytes), **confirmación** (8 bytes) y **reloj** (4 bytes). Cifrado opcional con clave de 6 dígitos.

### MQTT (gateway ↔ servidor)

| Tema | Sentido | Contenido |
|---|---|---|
| `iot/v1/gateways/<mac>/eventos` | gateway → servidor | Un evento |
| `iot/v1/gateways/<mac>/respuesta` | servidor → gateway | `guardado` o `rechazado` con motivo |
| `iot/v1/gateways/<mac>/config` | servidor → gateway (retenido) | Nodos asignados |
| `iot/v1/gateways/<mac>/estado` | gateway → servidor (retenido) | Salud del gateway y *last will* |

Todo con **QoS 1**. Ejemplo de evento:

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

**Por qué no basta el QoS 1:** el acuse de MQTT solo dice que el broker recibió el mensaje, no que se guardó. Por eso la aplicación responde después de escribir en la base de datos.

## 10. Plataforma

| Parte | Tecnología | Qué hace |
|---|---|---|
| Broker | Aedes (Node.js) | Autentica, limita temas, consulta al backend si un gateway está aprobado |
| Backend | Express y Prisma | Recibe eventos, gestiona, consulta, avisa en vivo y por correo |
| Base de datos | PostgreSQL | 9 tablas |
| Web | React y Vite | Se actualiza sola con *Server-Sent Events* |
| Correo | Resend | Primera alerta de cada tipo por monitoreo |
| Pruebas sin placas | Gateway simulado | Recorre todo el sistema |

### Pantallas

| | |
|---|---|
| ![Acceso](img/acceso.png) Acceso | ![Resumen](img/resumen.png) Resumen |
| ![Monitoreo](img/monitoreo.png) Detalle con gráfica | ![Alertas](img/alertas.png) Alertas |
| ![Historial](img/historial.png) Historial | ![Envíos](img/envios.png) Envíos |
| ![Gateways](img/gateways.png) Gateways | ![Nodos y neveras](img/equipos.png) Nodos y neveras |
| ![Clientes](img/clientes.png) Clientes | ![Sin procesar](img/sin-procesar.png) Sin procesar |

Las capturas usan datos simulados. Uso de cada pantalla: [MANUAL.md](MANUAL.md).

## 11. Seguridad

| Amenaza | Medida | Evidencia |
|---|---|---|
| Escuchar la comunicación | TLS 1.3 en el 8883 y HTTPS | Comprobado en producción con el script de seguridad |
| Un equipo falso | Aprobación manual comparando la huella; clave de 32 bytes por equipo | Pruebas y producción |
| Robo de la base de datos | De las claves de los equipos solo se guarda el SHA-256; contraseñas con scrypt | Pruebas |
| Un equipo publica por otro | Permisos por tema en el broker | Pruebas |
| Acceso a servicios internos | A internet solo se abre la web (80 y 443) y MQTT con TLS (8883) | Puertos internos comprobados cerrados |
| Un cliente ve datos de otro | Filtro por cliente en consultas, descargas y avisos en vivo | Pruebas |
| Adivinar contraseñas | Mínimo 12 caracteres y límite de intentos | Pruebas |
| Peticiones desde otras páginas (CSRF) y código inyectado | Cookie estricta, tipo de contenido obligatorio, política de contenido | Comprobado en producción |
| Saturar el servidor | Límites de tamaño, de registros y de conexiones por IP | Pruebas |
| Escuchar el Bluetooth | Cifrado opcional | **Sin probar en placa** |

Riesgos que quedan: [LIMITACIONES.md](LIMITACIONES.md#seguridad).

## 12. Casos de uso

| ID | Caso de uso | Dónde | Estado |
|---|---|---|---|
| CU-01 | Registrar neveras | Web: Nodos y neveras | Probado |
| CU-02 | Iniciar monitoreo | Web: Envíos | Probado en producción |
| CU-03 | Monitorear temperatura | Nodo, cada 30 s | Probado en placa |
| CU-04 | Detectar fuera de rango | Backend | Probado |
| CU-05 | Detectar apertura | Nodo | Probado en placa |
| CU-06 | Detectar golpes | Nodo | Probado en placa |
| CU-07 | Generar alertas | Web y correo | Web y correo probados en producción |
| CU-08 | Consultar estado | Web: Resumen | Probado en producción |
| CU-09 | Consultar historial | Web: Historial y CSV | Probado |
| CU-10 | Finalizar monitoreo | Web: Envíos | Probado |

## 13. Pruebas y resultados

Detalle: [PRUEBAS.md](PRUEBAS.md).

| Nivel | Qué se probó | Resultado |
|---|---|---|
| Unitarias e integración (TypeScript) | Contrato, broker, backend, web, correo, recorrido completo con procesos reales | 479 superadas |
| Firmware en computador (C++) | Colas con cortes de energía, entrega con mensajes perdidos, detección | Más de 260 000 comprobaciones, 0 fallos |
| Despliegue | El conjunto de producción arranca, recibe datos, respalda y restaura | Superado |
| Navegador | Flujo completo desde cero, computador y celular | Superado |
| Producción | Simulador → TLS → servidor → web | 26 eventos guardados, 0 rechazados |
| Seguridad externa | Certificados, claves falsas, puertos, sesión | 15 de 15 |
| Placas | Temperatura, aperturas, impactos, errores de sensor, cortes de internet, de energía y del servidor | Superadas; memoria durante 12 h parcial |

El CI (GitHub Actions) ejecuta en cada cambio: las pruebas, la construcción de las imágenes con el despliegue completo y la compilación del firmware.

## 14. Despliegue

Un recurso **Docker Compose** en **Coolify** (servidor propio) con cuatro servicios: broker, dashboard, PostgreSQL y respaldos diarios. **Traefik** recibe todo desde internet y termina el TLS con certificados de **Let's Encrypt**. Coolify despliega automáticamente la rama `main`. Guía: [deploy/README.md](../deploy/README.md).

**Concepto para explicar:** el puerto 443 y el 8883 pasan por el mismo *proxy*, que según el **nombre de dominio** que pide el cliente (SNI) entrega la conexión a la web o al broker. El broker y la base de datos no están expuestos.

## 15. Decisiones de diseño

| Decisión | Alternativa | Por qué |
|---|---|---|
| Nodo y gateway separados, unidos por BLE | Un solo ESP32 con WiFi por nevera | La nevera no depende de una red; BLE consume menos; una sola conexión a internet por vehículo |
| MQTT | HTTP periódico | Ligero, publicación y suscripción, avisos del servidor al equipo |
| Respuesta de la aplicación | Confiar en el QoS 1 | El QoS 1 no garantiza que se guardó |
| Broker propio separado | Broker público o dentro del backend | Control de permisos y despliegue independiente |
| 8883 con TLS | MQTT sin cifrar o por WebSocket | Es el puerto estándar de MQTT seguro |
| PostgreSQL | InfluxDB | Los datos son relacionales (pedidos, clientes, monitoreos) y el volumen es pequeño |
| Aprobación manual de equipos | Alta automática | Un equipo desconocido no puede enviar datos |
| Asociar por hora de medición | Por hora de llegada | Los datos atrasados caen en el envío correcto |
| Cola con alertas aparte | Una sola cola | Con la cola llena se conservan las anomalías |
| Un correo por tipo y monitoreo | Un correo por alerta | Evita inundar el buzón y agotar el cupo |
| TypeScript en todo el servidor | Varios lenguajes | El contrato se escribe una vez y lo comparten todas las partes |

## 16. Problemas encontrados y cómo se resolvieron

Útil para «lecciones aprendidas».

| Problema | Causa | Solución |
|---|---|---|
| El TLS por el 8883 no funcionaba al principio | Coolify no sustituye variables en las etiquetas de Traefik | Dominio escrito en la configuración |
| Dos monitoreos iniciados a la vez bloqueaban la base | Bloqueo mutuo entre las restricciones | Reservar nodo y nevera en orden fijo |
| No se podía reiniciar un monitoreo en el mismo segundo | El inicio redondeado se solapaba con el anterior | Empezar donde terminó el anterior |
| La cola del nodo podía saltarse registros | Un índice antiguo sin sobrescribir | Borrarlo antes de empezar de nuevo (hallado por una prueba) |
| Riesgo de reinicio del nodo | La tarea de Bluetooth tenía poca pila para escribir en flash | Ampliarla (hallado revisando las bibliotecas) |
| El prototipo ordenaba mal la cola al reiniciar | Nombres de archivo aleatorios | Segmentos numerados |
| La web daba errores de política de contenido | Una biblioteca generaba código en el navegador | Desactivar esa optimización |
| El nodo se reiniciaba sin parar y el DHT22 se calentaba | Caída de voltaje, probablemente por una conexión mal puesta del sensor | Revisar el cableado |
| La tapa no volvía a contarse como cerrada | Los umbrales de partida no servían para la caja | Medir cerrada y abierta y ajustar a 20 y 15 cm |
| Impactos con simples palmadas | Umbral de 3 g demasiado sensible | Medir golpes y manipulación, y subir a 5 g |
| El gateway veía el nodo pero no se conectaba | Señal muy débil: la placa del nodo no tiene antena propia | Acercar las placas y poner una antena improvisada |

## 17. Cambios frente a la propuesta inicial

| Propuesta | Implementación |
|---|---|
| Conectividad móvil en el gateway | WiFi del ESP32; los datos móviles se comparten desde un teléfono o router |
| Base de datos por definir (InfluxDB o PostgreSQL) | PostgreSQL |
| Alertas visuales | Además, correo al cliente |
| Un nodo y un gateway | Igual para el prototipo; admite 8 nodos por gateway |
| — | Aprobación de equipos, simulador, respaldos y despliegue automático |

## 18. Limitaciones y trabajo futuro

Principales: alcance Bluetooth limitado por la antena del nodo; pruebas en placa sin mediciones anotadas; sin GPS; DHT22 con ±0,5 °C y una lectura cada 30 segundos; un solo servidor; clave de Bluetooth fija. Lista completa: [LIMITACIONES.md](LIMITACIONES.md).

**Trabajo futuro posible:** sensor de temperatura más preciso y calibrado; módem celular en el gateway; GPS; claves de Bluetooth por equipo; actualización del firmware a distancia; avisos por mensajería; un rango distinto por producto o envío; copias de seguridad fuera del servidor.

## 19. Guion de diapositivas

| # | Título | Contenido | Figura |
|---|---|---|---|
| 1 | Portada | Ficha | — |
| 2 | El problema | Situación actual y consecuencias (§3) | Foto de una nevera |
| 3 | Pregunta y objetivos | Pregunta y objetivo general (§3, §4) | — |
| 4 | Alcance y usuarios | Qué incluye y qué no (§5) | — |
| 5 | La solución en una imagen | Arquitectura (§7) | `diagramas/arquitectura.png` |
| 6 | Hardware | Componentes y conexiones (§8) | `diagramas/wokwi-nodo.png`, foto del montaje |
| 7 | Del sensor a la web | Recorrido de un dato (§7) | `diagramas/secuencia.png` |
| 8 | Sin señal no se pierde nada | Tabla «Si falla…» | — |
| 9 | Comunicación | BLE y temas MQTT (§9) | Ejemplo de evento |
| 10 | La plataforma | Resumen y detalle (§10) | `resumen.png`, `monitoreo.png` |
| 11 | Gestión y alertas | Gateways, clientes, correo | `gateways.png`, foto del correo recibido |
| 12 | Seguridad | Tabla resumida (§11) | Salida de `seguridad.mjs` |
| 13 | Pruebas y resultados | Tabla (§13) con lo físico ya hecho | — |
| 14 | Demostración | En vivo (§20) | — |
| 15 | Limitaciones y futuro | §18 | — |
| 16 | Conclusiones | Objetivos cumplidos | — |

Para el informe, una estructura posible: introducción (§2 y §3) · objetivos y alcance (§4 a §6) · diseño (§7 a §10) · seguridad (§11) · pruebas y resultados (§12 y §13) · despliegue (§14) · discusión (§15 a §18) · conclusiones · anexos (protocolo, cableado, manual).

## 20. Cómo hacer la demostración

### Con las placas

1. Web abierta en **Resumen** (proyectada) y el correo del cliente a la vista.
2. Iniciar un monitoreo.
3. Mostrar una temperatura normal.
4. Calentar el sensor → alerta y correo.
5. Abrir la tapa → apertura. Dar un golpe suave → impacto.
6. Apagar el WiFi, abrir la tapa, encenderlo → el dato llega con su hora original.
7. Entrar como cliente en el celular: ve solo su envío.
8. Descargar el CSV.

### Plan B, sin placas

En el computador, con Docker: `npm run local` (web en `http://127.0.0.1:3000`, claves en pantalla). O contra producción con el simulador:

```bash
npm run build
npm run simular -- --api https://iot-dashboard.juanobando.dev --mqtt mqtts://mqtt.juanobando.dev:8883 --intervalo 15 --alertas --identidad .simulador-produccion.json
```

El gateway simulado debe estar aprobado, con un nodo asignado y un monitoreo abierto. Para que salga el correo, usar un monitoreo **nuevo**.

## 21. Preguntas probables

**¿Qué pasa si no hay señal?** El gateway sigue recogiendo y guarda en flash; al volver, envía en orden. Cada dato conserva la hora en que se midió.

**¿Cómo saben que no se pierde ni se duplica nada?** Cada eslabón borra solo tras la confirmación del siguiente; los reenvíos se reconocen por un identificador único. Está probado en computador simulando cortes de energía y mensajes perdidos.

**¿Qué es el TLS y qué cifra?** El protocolo que cifra la conexión: usuario, clave y mensajes. Además, el certificado demuestra que el servidor es quien dice ser. Desde fuera solo se ve a qué dominio se conecta.

**¿Por qué el 8883?** Es el puerto asignado a MQTT sobre TLS. El 1883 es MQTT sin cifrar y aquí solo existe dentro de la red del servidor.

**¿Qué pasa si alguien registra un gateway falso?** Queda pendiente y no puede enviar nada hasta que el operador lo apruebe comparando la huella.

**¿Y si roban un gateway?** Se desactiva en la web: se desconecta y no puede volver.

**¿Por qué BLE y no WiFi en la nevera?** El alcance corto basta, no depende de una red en el vehículo y BLE es de bajo consumo. En este prototipo no se ha optimizado ni medido el consumo.

**¿Qué precisión tiene?** El DHT22, ±0,5 °C nominales; es una limitación para un uso real, donde se usaría un sensor calibrado.

**¿Por qué solo llega un correo?** Se avisa la primera vez de cada tipo en cada envío, para no saturar; todo lo demás está en la web.

**¿Se puede escalar?** El gateway admite 8 nodos y el servidor varios gateways. No se han hecho pruebas de carga.

**¿Es un producto listo para usar?** No: es un prototipo académico. Faltan pruebas largas con mediciones, sensores calibrados, una antena adecuada y redundancia del servidor.

## 22. Glosario

| Término | Significado |
|---|---|
| Nodo | El equipo con sensores dentro de la nevera |
| Gateway | El equipo del vehículo que une los nodos con internet |
| BLE | Bluetooth de baja energía |
| GATT | La forma en que BLE ofrece datos: servicios y características |
| MQTT | Protocolo ligero de mensajes por publicación y suscripción |
| Broker | El servidor que reparte los mensajes MQTT |
| Tema (*topic*) | El «canal» de un mensaje MQTT |
| QoS 1 | El mensaje llega al menos una vez |
| Retenido | El broker guarda el último mensaje de un tema para quien se suscriba |
| *Last will* | Mensaje que el broker publica si un equipo desaparece |
| TLS | Cifrado y autenticación de la conexión |
| SNI | El nombre de dominio que el cliente anuncia al iniciar TLS |
| NVS y LittleFS | Memoria no volátil del ESP32 para ajustes y archivos |
| RTC | Reloj con pila |
| SSE | Avisos del servidor al navegador sin recargar |
| CI | Pruebas automáticas en cada cambio |
