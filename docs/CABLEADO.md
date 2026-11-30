# Cableado

Placas: dos **ESP32 DevKit (WROOM-32)**. Antes de conectar, comparar la serigrafía de la placa: algunas variantes cambian la posición de los pines.

## Materiales

| Cantidad | Elemento | Para |
|---|---|---|
| 2 | ESP32 DevKit WROOM-32 | Nodo y gateway |
| 1 | Sensor DHT22 | Temperatura |
| 1 | Módulo MPU6050 | Impactos |
| 1 | Sensor HC-SR04 | Apertura de la tapa |
| 1 | Módulo RTC DS3231 con pila CR2032 | Hora del gateway |
| 1 | Resistencia 10 kΩ | Solo si el DHT22 no trae módulo |
| 1 + 1 | Resistencias 1 kΩ y 1,8 kΩ | Divisor del HC-SR04 |
| 2 | Protoboard y cables | Montaje |
| 2 | Cable USB de datos y fuente | Alimentación y carga |
| 1 | Caja (representa la nevera) | Demostración |

## Nodo

```mermaid
flowchart LR
  subgraph ESP32
    P33["3V3"]
    P5["5V / VIN"]
    GND["GND"]
    G4["GPIO 4"]
    G21["GPIO 21 (SDA)"]
    G22["GPIO 22 (SCL)"]
    G26["GPIO 26"]
    G27["GPIO 27"]
  end
  P33 --> DHT["DHT22"]
  G4 --- DHT
  P33 --> MPU["MPU6050"]
  G21 --- MPU
  G22 --- MPU
  P5 --> US["HC-SR04"]
  G26 -->|TRIG| US
  US -->|"ECHO por divisor"| G27
```

| Sensor | Pin del sensor | ESP32 |
|---|---|---|
| DHT22 | VCC / DATA / GND | 3V3 / GPIO 4 / GND |
| MPU6050 | VCC / SDA / SCL / GND | 3V3 / GPIO 21 / GPIO 22 / GND |
| MPU6050 | AD0 | GND (dirección `0x68`) |
| HC-SR04 | VCC / GND | 5V (VIN) / GND |
| HC-SR04 | TRIG | GPIO 26 |
| HC-SR04 | ECHO | GPIO 27 **a través del divisor** |

### Divisor del ECHO

El HC-SR04 entrega 5 V y el ESP32 solo admite 3,3 V.

```
ECHO ──[ 1 kΩ ]──┬── GPIO 27
                 │
              [ 1,8 kΩ ]
                 │
                GND
```

En el punto central quedan unos 3,2 V.

## Gateway

| DS3231 | ESP32 |
|---|---|
| VCC | 3V3 |
| GND | GND |
| SDA | GPIO 21 |
| SCL | GPIO 22 |

El gateway usa el WiFi del propio ESP32. En el vehículo, la conexión móvil se obtiene compartiendo datos desde un teléfono o un router móvil (red de **2,4 GHz**).

## Reglas

- Nunca conectar 5 V directamente a un GPIO.
- Unir todas las masas.
- Si la placa no está preparada para ello, no alimentar a la vez por USB y por 5V/VIN.
- Cablear con la placa desconectada.

## Montaje en la caja

- HC-SR04 fijo, apuntando a una superficie que se **aleje** al abrir la tapa.
- MPU6050 sujeto con firmeza al cuerpo de la caja: suelto, mide sus propias vibraciones.
- DHT22 dentro, protegido de la condensación pero con aire libre alrededor.

Antes de cargar el firmware definitivo, comprobar cada sensor con la [prueba de sensores](../firmware/pruebas/sensores/README.md).
