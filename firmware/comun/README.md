# Firmware común

Lo que comparten el nodo y el gateway. Los proyectos lo incluyen con `symlink://../comun`.

| Archivo | Contenido |
|---|---|
| [protocolo.h](src/protocolo.h) | Registro BLE, UUID y límites; debe coincidir con `compartido/` (hay una prueba) |
| [cola.h](src/cola.h) | Cola persistente de registros de tamaño fijo |
| [cola_prioridad.h](src/cola_prioridad.h) | Dos colas en una: las alertas no las desplaza lo demás |
| [almacen.h](src/almacen.h), [almacen_littlefs.h](src/almacen_littlefs.h) | Acceso a la flash, sustituible en las pruebas |
| [deteccion.h](src/deteccion.h) | Aperturas, golpes, fallos de sensor y hora |
| [mensajes.h](src/mensajes.h) | MAC y mensaje de estado del gateway |
| [entrega.h](src/entrega.h) | Qué hacer con cada registro BLE, el mensaje de evento y el turno de envío |

## Arquitectura del código

```mermaid
flowchart TD
  NOD(["nodo"])
  GAT(["gateway"])
  PRO["protocolo.h<br/>registro BLE y reglas"]
  DET["deteccion.h<br/>tapa, golpes, fallos y reloj"]
  MEN["mensajes.h<br/>MAC y estado"]
  ENT["entrega.h<br/>qué hacer con cada registro"]
  PRI["cola_prioridad.h<br/>alertas aparte"]
  COL["cola.h · cola.cpp<br/>cola persistente"]
  ALM["almacen.h<br/>interfaz de la memoria"]
  LFS["almacen_littlefs.h<br/>flash real"]
  SEG["seguridad_ble.h<br/>clave opcional"]

  NOD --> DET
  NOD --> PRI
  NOD --> LFS
  NOD --> SEG
  GAT --> ENT
  GAT --> PRI
  GAT --> LFS
  GAT --> SEG
  DET --> PRO
  MEN --> PRO
  ENT --> DET
  ENT --> MEN
  ENT --> PRO
  PRI --> COL
  COL --> ALM
  LFS --> ALM
```

La lógica no depende de Arduino: las pruebas del computador sustituyen `almacen_littlefs.h` por una memoria simulada. Una flecha continua indica que un módulo usa a otro; una punteada, un aviso o una dependencia compartida.

## Cifrar el enlace Bluetooth (opcional)

> **Sin probar en placa.** Por eso viene desactivado: activarlo cuando lo básico ya funcione.

1. Crear `firmware/comun/src/clave_ble.h` (no se sube a git):

   ```cpp
   #define CLAVE_BLE 482915   // elige 6 dígitos propios
   ```

2. Compilar y cargar **el gateway y todos los nodos**. Al arrancar dicen «Bluetooth: cifrado con clave».

Con la clave activada, un equipo sin ella no puede leer, confirmar ni cambiar la hora de un nodo. Si un nodo y el gateway no coinciden, el gateway lo avisa por serie.

**Limitaciones:** la clave es fija y la misma en todos los equipos. Protege de terceros sin medios, pero quien capture por radio un emparejamiento puede llegar a deducirla; y está grabada en el firmware de cada equipo.

## Pruebas

Se ejecutan en el computador, sin placa, e incluyen cortes de energía simulados a mitad de escritura. El CI las corre en cada cambio.

```bash
sh firmware/pruebas/unitarias/correr.sh     # necesita g++
```

En Windows sin g++, con Docker desde la raíz (en PowerShell):

```powershell
docker run --rm -v "${PWD}/firmware:/f" alpine sh -c "apk add -q g++ && sh /f/pruebas/unitarias/correr.sh"
```
