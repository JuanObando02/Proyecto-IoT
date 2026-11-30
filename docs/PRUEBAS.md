# Matriz de pruebas

Estado a **30 de noviembre de 2026**. Lo automático se ejecuta en cada cambio (GitHub Actions); lo físico está **pendiente** hasta tener el montaje.

| Tipo | Estado |
|---|---|
| Automáticas | 458 pruebas en TypeScript y más de 190 000 comprobaciones del firmware en C++: superadas |
| Producción con datos simulados | Superadas |
| Seguridad desde internet | Superadas (15 de 15) |
| En las placas | Pendientes |
| Wireshark | Pendiente |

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
| P5 | Correo de alerta con la clave real | Pendiente | |

## 2. En las placas (pendientes)

Preparación: [instalación](INSTALACION.md). Guardar capturas, fotos o registros serie en `docs/evidencias/` y enlazarlos.

### Sensores

| ID | Prueba | Pasos | Se espera | Resultado | Evidencia |
|---|---|---|---|---|---|
| S1 | Temperatura contra referencia | Nodo y un termómetro juntos, 15 min a temperatura ambiente y 15 min en nevera | Diferencia de hasta ±1 °C | | |
| S2 | Fuera de rango | Sacar el nodo de la nevera | Alerta en la web al superar el máximo configurado | | |
| S3 | Apertura | Abrir y cerrar la tapa 20 veces | 20 aperturas, ninguna de más | | |
| S4 | Falsas aperturas | 15 min cerrada, moviendo la caja | Ninguna apertura | | |
| S5 | Impacto | Golpes y caídas cortas desde 5, 10 y 20 cm | Impactos desde 5 g, mayores al subir | | |
| S6 | Manipulación normal | Cargar y descargar la caja con cuidado | Ningún impacto | | |
| S7 | Sensor desconectado | Quitar el cable de datos de cada sensor | Un «error de sensor» del que corresponde, y no más de uno cada 10 min | | |

### Comunicación y pérdida de señal

| ID | Prueba | Pasos | Se espera | Resultado | Evidencia |
|---|---|---|---|---|---|
| C1 | Alta del gateway | Primer arranque | Pendiente con huella igual a la del monitor; al aprobar, en línea | | |
| C2 | De la medida a la web | Monitoreo en curso | Una temperatura cada 30 s en el envío correcto | | |
| C3 | Sin internet | Apagar el WiFi 20 min con aperturas y golpes, y encenderlo | Todo llega, una sola vez y con su hora original | | |
| C4 | Sin gateway | Apagar el gateway 20 min | El nodo conserva y entrega todo al volver | | |
| C5 | Reinicio del nodo | Cortar su energía con registros pendientes | Llegan en orden, sin pérdidas | | |
| C6 | Reinicio del gateway | Cortar su energía con registros en cola | Igual | | |
| C7 | Servidor caído | Detener el dashboard 10 min | El gateway reintenta y no se pierde nada | | |
| C8 | Sin internet desde el arranque | Encender el gateway sin WiFi, con el DS3231 ya ajustado | Recoge registros con hora válida | | |
| C9 | Caída detectada | Desenchufar el gateway | La web lo muestra sin conexión en pocos minutos | | |
| C10 | Memoria | Gateway funcionando 12 h | La memoria mínima libre no disminuye de forma continua; sin reinicios | | |
| C11 | Cola llena | Sin gateway, con `SEGMENTOS_NORMALES` = 2 y `CADA_TEMPERATURA_MS` = 2000 en `ajustes.h` del nodo, 10 min | Se descarta lo más viejo; las alertas se conservan. Restaurar los valores | | |
| C12 | Dos nodos | Dos nodos en el mismo gateway | Ambos entregan | | |

### Cifrado Bluetooth (opcional)

| ID | Prueba | Pasos | Se espera | Resultado | Evidencia |
|---|---|---|---|---|---|
| B1 | Emparejamiento | Activar `CLAVE_BLE` en nodo y gateway ([cómo](../firmware/comun/README.md)) | Entregan como antes, también tras reiniciar | | |
| B2 | Intruso | Con la aplicación nRF Connect, leer la característica de datos | Pide emparejar; sin la clave no se lee ni se confirma | | |
| B3 | Estabilidad | 2 h con cifrado | Sin desconexiones repetidas | | |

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

### Wireshark

1. Capturar en la interfaz de red del computador con el filtro `tcp.port == 8883`.
2. Conectar MQTT Explorer a producción (usuario `monitor`, TLS activado) o el gateway a través de un computador que comparta internet.
3. Se debe ver el saludo TLS (con el nombre del dominio) y después solo *Application Data*: ni usuario, ni clave, ni mensajes legibles.
4. Contraste, **solo en local**: con `npm run local` y el filtro `tcp.port == 1883` en la interfaz de bucle, el mismo tráfico sin TLS se lee entero. Es lo que el TLS evita.

| ID | Prueba | Se espera | Resultado | Evidencia |
|---|---|---|---|---|
| W1 | Captura en el 8883 | Nada legible | | |
| W2 | Contraste en local sin TLS | Credenciales y mensajes visibles | | |
| W3 | Clave incorrecta en el gateway (cambiar la NVS borrando la placa) | No entra; queda como cambio de clave pendiente | | |
| W4 | Gateway desactivado en la web | Se desconecta y no puede volver | | |

Los intentos de publicar o leer temas ajenos están cubiertos por las pruebas automáticas del broker.
