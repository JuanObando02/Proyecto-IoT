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

## Arquitectura del código

```mermaid
flowchart TD
  BRO(["broker"])
  BAC(["dashboard/backend"])
  WEB(["dashboard/web"])
  SIM(["simulador"])
  IDX["index.ts<br/>lo que se exporta"]
  VER["version.ts"]
  MAC["mac.ts"]
  REG["reglas.ts"]
  TEM["temas.ts"]
  EVE["eventos.ts"]
  GAT["gateway.ts"]
  USU["usuarios.ts"]
  ENV["envios.ts"]
  CON["consultas.ts"]
  FIR["firmware · protocolo.h<br/>los mismos valores en C++"]

  BRO --> IDX
  BAC --> IDX
  WEB --> IDX
  SIM --> IDX
  IDX --> TEM
  IDX --> USU
  IDX --> CON
  TEM --> MAC
  EVE --> MAC
  EVE --> REG
  EVE --> VER
  GAT --> MAC
  GAT --> VER
  ENV --> GAT
  ENV --> MAC
  CON --> ENV
  CON --> EVE
  CON --> REG
  FIR -. "una prueba compara" .-> REG
```

`index.ts` exporta todos los archivos; el diagrama muestra las dependencias entre ellos. Una flecha continua indica que un módulo usa a otro; una punteada, un aviso o una dependencia compartida.
