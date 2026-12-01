# Firmware del nodo

ESP32 en la nevera: DHT22, MPU6050 y HC-SR04, cola en flash y servidor BLE ([protocolo](../../docs/PROTOCOLO.md), sección 5).

> **Estado:** en marcha en la placa desde el 30 de noviembre de 2026; faltan las pruebas formales.

## Arquitectura del código

```mermaid
flowchart TD
  subgraph bucle["main.cpp · bucle principal"]
    TEM["leerTemperatura<br/>cada 30 s"]
    DIS["leerDistancia<br/>cada 150 ms"]
    ACE["leerAcelerometro<br/>cada 20 ms"]
  end
  MPU["acelerometro.cpp<br/>MPU6050 por I²C"]
  DET["comun · deteccion.h<br/>decide qué es un evento"]
  BAN["bandeja.cpp<br/>cola en flash y reloj"]
  BLE["main.cpp · servidor BLE<br/>leer, confirmar y poner hora"]
  COL["comun · cola_prioridad.h"]
  GAT(["Gateway"])
  AJU["include/ajustes.h<br/>pines, tiempos y umbrales"]

  ACE --> MPU
  ACE --> DET
  DIS --> DET
  TEM -->|"emitir"| BAN
  DIS -->|"emitir"| BAN
  ACE -->|"emitir"| BAN
  BAN --> COL
  BLE --> BAN
  GAT -->|"Bluetooth"| BLE
  AJU -.-> bucle
```

Los sensores escriben en la bandeja desde el bucle principal y Bluetooth la lee desde su propia tarea; un candado evita que choquen. Una flecha continua indica que un módulo usa a otro; una punteada, un aviso o una dependencia compartida.

## Cableado (ESP32 DevKitC V4, 38 pines)

Todo en el lado izquierdo de la placa, el del pin 3V3. Comparar la serigrafía antes de conectar (la placa del gateway puede ser distinta); orden de los pines y diagramas en [CABLEADO.md](../../docs/CABLEADO.md#nodo).

| Sensor | Pin del sensor | ESP32 | Notas |
|---|---|---|---|
| DHT22 | DATA | GPIO 25 | A 3,3 V. Sensor suelto: resistencia de 10 kΩ entre DATA y 3V3 |
| MPU6050 | SDA / SCL | GPIO 32 / 33 | A 3,3 V. AD0 a GND (dirección `0x68`) |
| HC-SR04 | TRIG | GPIO 26 | Sensor alimentado a 3,3 V |
| HC-SR04 | ECHO | GPIO 27 | Directo. Si se alimenta a 5 V, [necesita divisor](../../docs/CABLEADO.md#alimentación-del-hc-sr04) |

VCC de los tres sensores a 3V3 y todas las masas a GND, en ese mismo lado. Nunca 5 V directos a un GPIO.

Montaje: el HC-SR04 fijo, apuntando a una superficie que se aleje al abrir la tapa; el MPU6050 sujeto al cuerpo de la nevera; el DHT22 protegido de la condensación sin tapar la entrada de aire.

## Compilar y cargar

```bash
cd firmware/nodo
pio run                        # compilar
pio run -t upload              # cargar (con --upload-port COMx si hace falta)
pio device monitor
```

La primera vez, la memoria de datos se formatea sola. Al arrancar muestra la **MAC BLE**: es la que se registra en la web (Nodos y neveras).

## Ajustes

Pines, tiempos, tamaño de la cola y umbrales de la tapa en [ajustes.h](include/ajustes.h). Los umbrales de apertura (abre a 20 cm, cierra a 15 cm) están calibrados para la caja de prueba (cerrada 11,5 cm, abierta unos 68 cm); con otra caja **hay que repetir la calibración**.

## Cómo se comporta

| Medida | Cada cuánto | Evento |
|---|---|---|
| Temperatura | 30 s | Siempre |
| Distancia | 150 ms | Una apertura al superar el umbral en 3 lecturas seguidas |
| Aceleración | 200 muestras/s | Un impacto desde 5 g, con su pico |

- Un sensor que falla se avisa al detectarlo y luego como mucho cada 10 minutos.
- El nodo no tiene reloj: usa la hora que le escribe el gateway. Lo medido antes en el mismo arranque se estima; lo de arranques anteriores sin hora llega marcado como tal.
- Cada evento se guarda en flash y solo se borra cuando el gateway confirma. Se entregan en el orden en que se midieron, también tras reiniciar.

### Si la cola se llena

Hay sitio para unas 6400 lecturas normales (unos 2 días sin gateway) y, aparte, 1280 alertas. Al llenarse se descarta **lo más viejo**, por bloques de 64, y las lecturas normales **nunca desplazan a las alertas**.

## Limitaciones

- Sin la clave opcional, el enlace BLE no va cifrado: cualquiera cerca podría leer o borrar registros. Para activarla, ver [comun](../comun/README.md).
- Los golpes de menos de unos milisegundos pueden quedar atenuados por el filtro del sensor.

## Por comprobar en placa

- [ ] Las tres medidas, y la calibración de la tapa.
- [ ] Un golpe se registra con un valor razonable.
- [ ] Los eventos se conservan al cortar la energía y salen en orden.
- [ ] Un gateway (o una aplicación BLE) lee, confirma y pone la hora.
