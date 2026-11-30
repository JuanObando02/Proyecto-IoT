# Compartido

El contrato entre el broker, el backend, la web y el simulador, escrito una sola vez en TypeScript. La versión legible es [docs/PROTOCOLO.md](../docs/PROTOCOLO.md); cualquier cambio se hace en los dos.

| Archivo | Contenido |
|---|---|
| [reglas.ts](src/reglas.ts) | Valores del proyecto: rango de temperatura de fábrica, límites por tipo, qué es alerta, plazos |
| [eventos.ts](src/eventos.ts) | Mensaje de evento, respuesta, motivos de rechazo y validación |
| [gateway.ts](src/gateway.ts) | Registro, autenticación interna, configuración y estado |
| [temas.ts](src/temas.ts) | Temas MQTT y usuarios especiales |
| [mac.ts](src/mac.ts) | Formato de las direcciones MAC |
| [usuarios.ts](src/usuarios.ts) | Cuentas, contraseñas y correo |
| [envios.ts](src/envios.ts) | Nodos, neveras, pedidos y monitoreos |
| [consultas.ts](src/consultas.ts) | Historial, estado actual, rechazados y avisos en vivo |

Las validaciones usan [Zod](https://zod.dev). El firmware repite en C++ los valores que necesita ([protocolo.h](../firmware/comun/src/protocolo.h)) y una prueba ([firmware.test.ts](test/firmware.test.ts)) comprueba que no se separen.
