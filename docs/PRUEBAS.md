# Matriz de pruebas

Estado a **30 de noviembre de 2026**. Lo automático se ejecuta en cada cambio (GitHub Actions); las pruebas físicas principales se hicieron el 30 de noviembre; algunas quedaron sin realizar.

| Tipo | Estado |
|---|---|
| Automáticas | 479 pruebas en TypeScript y más de 260 000 comprobaciones del firmware en C++: superadas |
| Producción con datos simulados | Superadas |
| Seguridad desde internet | Superadas (15 de 15) |
| En las placas | Principales superadas; ver lo parcial y lo no realizado |

## 1. Automáticas (superadas)

| Área | Qué se comprueba | Dónde |
|---|---|---|
| Contrato | Formato y límites de cada mensaje; el firmware genera lo que el backend acepta | `compartido/test` |
| Broker | Credenciales, aprobación, permisos por tema, claves falsas, temas ajenos, monitor de solo lectura, límites de tamaño, desconexión | `broker/test` |
| Registro | Pendiente, aprobación con huella, cambio de clave, desactivado, límites | `dashboard/backend/test` |
| Ingesta | Guardado antes de responder, repetidos, rechazos con motivo, asociación por hora de medición | `dashboard/backend/test` |
| Permisos web | Cada cliente ve solo lo suyo en consultas, CSV y avisos en vivo | `dashboard/backend/test` |
| Recorrido completo | Procesos reales: backend caído, base bloqueada, reinicio del broker, desactivación | `simulador/test` |
| Web | Acceso por rol, pantallas, actualización en vivo | `dashboard/web/test` |
| Despliegue | El Compose de producción arranca y recibe datos del simulador | trabajo `imagenes` del CI |
| Correo | A quién y cuándo se avisa, sin repetidos, fallos del servicio, formato de la petición | `dashboard/backend/test/correo.test.ts` |
| Firmware | Cola con cortes de energía, cola llena, entrega sin pérdidas con mensajes perdidos, detección | `firmware/pruebas/unitarias` |

Además, comprobadas en navegador (computador y celular) como operador y cliente: flujo completo desde una base vacía, actualización en vivo, descarga del CSV y rechazados. Respaldo, borrado y restauración de la base, y reinicio sin pérdida de datos, con el Compose de producción en un equipo local.

## Producción con datos simulados (29 de noviembre de 2026)

| ID | Prueba | Resultado | Evidencia |
|---|---|---|---|
| P1 | El simulador se registra en la web desplegada y el operador lo aprueba comparando la huella | Superada | Registro del simulador y comentario del issue #18 |
| P2 | Conexión MQTT con TLS por el 8883 y entrega de la configuración | Superada | Íd. |
| P3 | Eventos guardados con respuesta de la aplicación | 26 guardados, 0 rechazados | Íd. |
| P4 | Los datos aparecen solos en Resumen, con «En vivo» | Superada, confirmada por el operador | Íd. |
| P5 | Correo de alerta con la clave real | Superada el 30 de noviembre, confirmada por el operador | Falta guardar la captura del correo |

## 2. En las placas

### Ya observado (30 de noviembre de 2026)

| Qué | Resultado |
|---|---|
| Calibración de la tapa | Cerrada 11,5 cm y abierta unos 68 cm; umbrales 20 y 15 cm |
| Umbral de impacto | Quieto 1,0 g; manipulación suave hasta 1,6 g; golpes de 2,3 a 14,5 g; caídas de 8 a 17 g. Se eligió 5 g |
| Recorrido completo | Datos del nodo en la web por Bluetooth, gateway y MQTT con TLS |
| Cola del nodo | Acumuló más de 400 registros sin conexión con el gateway y los entregó al recuperarla |
| Alcance Bluetooth | Con la placa del nodo sin antena propia, a -80 a -100 dBm las conexiones fallan a menudo |

### Matriz formal

Preparación: [instalación](INSTALACION.md). Guardar capturas, fotos o registros serie en `docs/evidencias/` y enlazarlos.

### Sensores

| ID | Prueba | Pasos | Se espera | Resultado | Evidencia |
|---|---|---|---|---|---|
| S1 | Temperatura contra referencia | Nodo y un termómetro juntos, 15 min a temperatura ambiente y 15 min en nevera | Diferencia de hasta ±1 °C | Superada: coincide con el termómetro (no se anotaron los valores) | Observación del equipo (30 de noviembre) |
| S2 | Fuera de rango | Sacar el nodo de la nevera | Alerta en la web al superar el máximo configurado | Superada | Observación del equipo (30 de noviembre) |
| S3 | Apertura | Abrir y cerrar la tapa 20 veces | 20 aperturas, ninguna de más | Superada: las aperturas se registran bien | Observación del equipo (30 de noviembre) |
| S4 | Falsas aperturas | 15 min cerrada, moviendo la caja | Ninguna apertura | Realizada: al mover la caja no se registraron impactos ni se perdieron datos; no se anotó si hubo aperturas | Observación del equipo (30 de noviembre) |
| S5 | Impacto | Golpes y caídas cortas desde 5, 10 y 20 cm | Impactos desde 5 g, mayores al subir | Superada | Observación del equipo (30 de noviembre) |
| S6 | Manipulación normal | Cargar y descargar la caja con cuidado | Ningún impacto | Superada: sin impactos, con el sensor fijado a la caja | Observación del equipo (30 de noviembre) |
| S7 | Sensor desconectado | Quitar el cable de datos de cada sensor | Un «error de sensor» del que corresponde, y no más de uno cada 10 min | Superada: el error del sensor aparece en la web | Observación del equipo (30 de noviembre) |

### Comunicación y pérdida de señal

| ID | Prueba | Pasos | Se espera | Resultado | Evidencia |
|---|---|---|---|---|---|
| C1 | Alta del gateway | Primer arranque | Pendiente con huella igual a la del monitor; al aprobar, en línea | Superada (30 de noviembre) | Registro serie y web |
| C2 | De la medida a la web | Monitoreo en curso | Una temperatura cada 30 s en el envío correcto | Superada: varias horas de monitoreo | Observación del equipo (30 de noviembre) |
| C3 | Sin internet | Apagar el WiFi 20 min con aperturas y golpes, y encenderlo | Todo llega, una sola vez y con su hora original | Superada | Observación del equipo (30 de noviembre) |
| C4 | Sin gateway | Apagar el gateway 20 min | El nodo conserva y entrega todo al volver | Superada | Observación del equipo (30 de noviembre) |
| C5 | Reinicio del nodo | Cortar su energía con registros pendientes | Llegan en orden, sin pérdidas | Superada: los registros se conservan en flash | Observación del equipo (30 de noviembre) |
| C6 | Reinicio del gateway | Cortar su energía con registros en cola | Igual | Superada: los registros se conservan en flash | Observación del equipo (30 de noviembre) |
| C7 | Servidor caído | Detener el dashboard 10 min | El gateway reintenta y no se pierde nada | Superada: lo guardado queda en la base y lo demás espera en el gateway | Observación del equipo (30 de noviembre) |
| C8 | Sin internet desde el arranque | Encender el gateway sin WiFi, con el DS3231 ya ajustado | Recoge registros con hora válida | Superada: con el DS3231 conectado, la hora se conserva y se guarda bien | Observación del equipo (30 de noviembre) |
| C9 | Caída detectada | Desenchufar el gateway | La web lo muestra sin conexión en pocos minutos | Superada: la web tarda un poco en reflejarlo | Observación del equipo (30 de noviembre) |
| C10 | Memoria | Gateway funcionando 12 h | La memoria mínima libre no disminuye de forma continua; sin reinicios | Parcial: varias horas sin pérdidas; no se completaron las 12 h ni se anotó la memoria | Observación del equipo (30 de noviembre) |
| C11 | Cola llena | Sin gateway, con `SEGMENTOS_NORMALES` = 2 y `CADA_TEMPERATURA_MS` = 2000 en `ajustes.h` del nodo, 10 min | Se descarta lo más viejo; las alertas se conservan. Restaurar los valores | Omitida: no se llenó la cola (la lógica está probada en computador) |  |
| C12 | Dos nodos | Dos nodos en el mismo gateway | Ambos entregan | No realizada: haría falta una tercera placa |  |

### Cifrado Bluetooth (opcional)

| ID | Prueba | Pasos | Se espera | Resultado | Evidencia |
|---|---|---|---|---|---|
| B1 | Emparejamiento | Activar `CLAVE_BLE` en nodo y gateway ([cómo](../firmware/comun/README.md)) | Entregan como antes, también tras reiniciar | No realizada |  |
| B2 | Intruso | Con la aplicación nRF Connect, leer la característica de datos | Pide emparejar; sin la clave no se lee ni se confirma | No realizada |  |
| B3 | Estabilidad | 2 h con cifrado | Sin desconexiones repetidas | No realizada |  |

## 3. Seguridad del servidor

### Comprobaciones desde fuera

```bash
npm ci
node deploy/seguridad.mjs --mqtt <dominio-mqtt> --web <dominio-web>
```

Comprueba certificado y TLS, rechazo de conexiones anónimas y claves falsas, puertos internos cerrados, cabeceras, que los datos exijan sesión y la protección CSRF. No necesita contraseñas ni crea datos. Con `MQTT_MONITOR_CLAVE` definida prueba además que el monitor no pueda publicar.

| ID | Prueba | Resultado | Evidencia |
|---|---|---|---|
| G1 | `seguridad.mjs` completo contra producción | 15 de 15 superadas (29 y 30 de noviembre) | Salida del script |

Comprobado: TLS 1.3 con certificado de Let's Encrypt; sin TLS no hay MQTT en el 8883; conexiones anónimas y claves falsas rechazadas; nadie entra como plataforma; puertos 1883, 1884, 3000, 3001 y 5432 cerrados; web por HTTPS con redirección; cabeceras de seguridad; datos solo con sesión; autenticación interna no publicada; contraseña falsa rechazada; protección CSRF; registro mal formado rechazado.

### Gateways no autorizados

| ID | Prueba | Se espera | Resultado | Evidencia |
|---|---|---|---|---|
| G2 | Clave distinta en el gateway (borrar su memoria genera otra) | No entra; queda como cambio de clave pendiente | No realizada |  |
| G3 | Gateway desactivado en la web | Se desconecta y no puede volver | No realizada |  |

Los intentos de publicar o leer temas ajenos están cubiertos por las pruebas automáticas del broker. La captura de tráfico con Wireshark **se descartó** del alcance.
