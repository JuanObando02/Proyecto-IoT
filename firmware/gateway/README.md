# Firmware del gateway

ESP32 en el vehículo, con reloj DS3231: recoge por Bluetooth los registros de sus nodos, los guarda en flash y los entrega al backend por MQTT con TLS.

> **Estado:** en marcha en la placa desde el 30 de noviembre de 2026; faltan las pruebas formales.

## Arquitectura del código

```mermaid
flowchart TD
  subgraph tareaBle["Tarea de Bluetooth"]
    BLE["ble.cpp<br/>visita los nodos"]
  end
  subgraph bucle["Bucle principal"]
    MAI["main.cpp<br/>coordina y entrega de uno en uno"]
    REG["registro.cpp<br/>alta por HTTPS"]
    ENL["enlace.cpp<br/>MQTT con TLS"]
  end
  BAN["bandeja.cpp<br/>cola en flash"]
  NOD["nodos.cpp<br/>lista asignada, en NVS"]
  HOR["hora.cpp<br/>DS3231 y NTP"]
  IDE["identidad.cpp<br/>MAC y clave"]
  NODO(["Nodos"])
  SRV(["Backend y broker"])

  BLE -->|"Bluetooth"| NODO
  BLE -->|"guardar"| BAN
  BLE --> NOD
  BLE --> HOR
  MAI --> REG
  MAI --> ENL
  MAI -->|"primera y entregada"| BAN
  MAI -->|"aplicar configuración"| NOD
  MAI --> HOR
  MAI -. "nodos no vistos" .-> BLE
  REG --> IDE
  REG --> HOR
  ENL --> IDE
  REG --> SRV
  ENL --> SRV
```

Un registro se borra del nodo cuando ya está en la bandeja, y de la bandeja cuando el backend responde. Una flecha continua indica que un módulo usa a otro; una punteada, un aviso o una dependencia compartida.

## Preparar

1. Copiar `include/secrets.h.example` a `include/secrets.h` (no se sube a git) y completar la red WiFi, la dirección de registro y la del broker.
2. Conectar el DS3231 (con su pila):

| DS3231 | ESP32 |
|---|---|
| VCC | 3V3 |
| GND | GND |
| SDA | GPIO 21 |
| SCL | GPIO 22 |

3. Compilar y cargar:

```bash
cd firmware/gateway
pio run -t upload
pio device monitor
```

## Primer arranque

1. Genera su clave, la guarda y muestra por serie su **MAC** y su **huella**.
2. Se registra. En la web, **Gateways**: comprobar que la huella coincide y aprobar.
3. En menos de un minuto se conecta y aparece **En línea**.
4. En la web, **Nodos y neveras**: registrar cada nodo con su MAC BLE y asignarlo a este gateway. La lista aparece por serie y empieza a visitarlos.

## Cómo entrega sin perder nada

| Paso | Cuándo se borra el original |
|---|---|
| Nodo → gateway | El nodo borra cuando el gateway confirma que **ya está en su flash** |
| Gateway → backend | El gateway borra cuando el backend responde que **ya lo guardó** (o lo rechazó) |

- Un solo evento en vuelo; sin respuesta en 10 s se repite. Los repetidos los descarta el backend por su identificador.
- Un registro medido sin hora toma la del gateway y se marca así: no se asocia solo a un monitoreo. Si el gateway tampoco tiene hora, se queda en el nodo.
- Cola para unas 17 900 lecturas normales (unas 18 horas con 8 nodos) y 6400 alertas. Llena, descarta lo más viejo; las lecturas normales nunca desplazan a las alertas.

## Comportamiento

- No envía la clave ni se conecta hasta tener hora (DS3231 o internet): sin hora no puede validar el certificado del servidor.
- Guarda la lista de nodos para trabajar sin red: sigue recogiendo registros.
- Si el broker lo rechaza (desactivado o cambio de clave), vuelve a registrarse. Desactivado, deja de intentarlo hasta reiniciar.
- Cada minuto muestra la memoria libre y la cola.
- Borrar la memoria (`pio run -t erase`) le crea una clave nueva, que habrá que aprobar, y vacía la cola.

## Por comprobar en placa

- [ ] Se registra, se aprueba en la web y aparece en línea (TLS con SNI y certificado de Let's Encrypt).
- [ ] El DS3231 conserva la hora al apagar y sin internet.
- [ ] Recibe la lista de nodos y la conserva al reiniciar.
- [ ] Al cortar la energía, la web lo muestra sin conexión (*last will*).
- [ ] Recoge los registros de uno y de varios nodos, y llegan **una sola vez** a la web.
- [ ] Sin WiFi sigue recogiendo, y al volver entrega en orden.
- [ ] La memoria mínima se mantiene estable durante horas con WiFi, TLS y Bluetooth.
