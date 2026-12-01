# Firmware

Dos programas para ESP32 en C++ (Arduino sobre PlatformIO).

> **Estado:** su lógica tiene pruebas en el computador y se ejecuta en las placas desde el 30 de noviembre de 2026; **falta completar la [matriz de pruebas](../docs/PRUEBAS.md)**.

| Carpeta | Contenido | Issue |
|---|---|---|
| [`nodo/`](nodo/README.md) | ESP32 de la nevera: sensores, cola en flash y servidor BLE | #19 |
| [`gateway/`](gateway/README.md) | ESP32 del vehículo: BLE, cola, registro, MQTT con TLS | #20, #21 |
| [`comun/`](comun/README.md) | Lo que comparten: protocolo, cola, detección; cifrado BLE opcional | #19, #24 |
| [`pruebas/sensores/`](pruebas/sensores/README.md) | Muestra en vivo cada sensor, para el cableado y la calibración | |
| `pruebas/unitarias/` | Pruebas en el computador de lo compartido ([cómo](comun/README.md#pruebas)) | |
| [`pruebas/mqtt-tls/`](pruebas/mqtt-tls/README.md) | Boceto que comprueba MQTT con TLS contra el servidor | #5 |

## Al montar las placas

1. [Prueba de sensores](pruebas/sensores/README.md) y calibración de la tapa.
2. [Gateway](gateway/README.md): cargar y aprobar en la web.
3. [Nodo](nodo/README.md): cargar y registrar su MAC en la web.
4. [Matriz de pruebas](../docs/PRUEBAS.md).

## Tamaño

| Programa | RAM estática | Flash |
|---|---|---|
| Nodo | 36 KB (11 %) | 659 KB de 1,3 MB (50 %) |
| Gateway | 59 KB (18 %) | 1,30 MB de 2 MB (62 %) |

La memoria libre durante el funcionamiento del gateway, con WiFi, TLS y Bluetooth, solo se puede medir en la placa.
