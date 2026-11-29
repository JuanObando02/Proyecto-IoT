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

## Pruebas

Se ejecutan en el computador, sin placa, e incluyen cortes de energía simulados a mitad de escritura. El CI las corre en cada cambio.

```bash
sh firmware/pruebas/unitarias/correr.sh     # necesita g++
```

En Windows sin g++, con Docker desde la raíz (en PowerShell):

```powershell
docker run --rm -v "${PWD}/firmware:/f" alpine sh -c "apk add -q g++ && sh /f/pruebas/unitarias/correr.sh"
```
