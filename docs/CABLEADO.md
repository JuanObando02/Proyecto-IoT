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
| 2 | Protoboard y cables | Montaje |
| 2 | Cable USB de datos y fuente | Alimentación y carga |
| 1 | Caja (representa la nevera) | Demostración |

## Nodo

![Montaje del nodo](img/diagramas/wokwi-nodo.png)

![Cableado del nodo](img/diagramas/cableado.png)

| Sensor | Pin del sensor | ESP32 |
|---|---|---|
| DHT22 | VCC / DATA / GND | 3V3 / GPIO 4 / GND |
| MPU6050 | VCC / SDA / SCL / GND | 3V3 / GPIO 21 / GPIO 22 / GND |
| MPU6050 | AD0 | GND (dirección `0x68`) |
| HC-SR04 | VCC / GND | **3V3** / GND |
| HC-SR04 | TRIG | GPIO 26 |
| HC-SR04 | ECHO | GPIO 27, directo |

### Alimentación del HC-SR04

Se alimenta a **3,3 V**: así ECHO nunca supera lo que admite el ESP32 y no hacen falta resistencias. El equipo ya había usado el sensor de esta forma en una actividad anterior.

El modelo clásico declara 5 V; las variantes **HC-SR04P** o **HC-SR04+** admiten 3,3 V. Si en la [prueba de sensores](../firmware/pruebas/sensores/README.md) las lecturas fallan, se puede alimentar a 5V (VIN), pero entonces ECHO entrega 5 V y es **obligatorio** un divisor:

```
ECHO ──[ 1 kΩ ]──┬── GPIO 27   (≈ 3,2 V)
                 │
              [ 1,8 kΩ ]
                 │
                GND
```

## Gateway

![Montaje del gateway](img/diagramas/wokwi-gateway.png)

![Cableado del gateway](img/diagramas/cableado-gateway.png)

Para abrirlos en Wokwi o regenerarlos: [wokwi/](wokwi/README.md).

| DS3231 | ESP32 |
|---|---|
| VCC | 3V3 |
| GND | GND |
| SDA | GPIO 21 |
| SCL | GPIO 22 |

El gateway usa el WiFi del propio ESP32. En el vehículo, la conexión móvil se obtiene compartiendo datos desde un teléfono o un router móvil (red de **2,4 GHz**).

## Reglas

- Nunca conectar 5 V directamente a un GPIO (tampoco el ECHO de un HC-SR04 alimentado a 5 V).
- Unir todas las masas.
- Si la placa no está preparada para ello, no alimentar a la vez por USB y por 5V/VIN.
- Cablear con la placa desconectada.

## Montaje en la caja

- HC-SR04 fijo, apuntando a una superficie que se **aleje** al abrir la tapa.
- MPU6050 sujeto con firmeza al cuerpo de la caja: suelto, mide sus propias vibraciones.
- DHT22 dentro, protegido de la condensación pero con aire libre alrededor.

Antes de cargar el firmware definitivo, comprobar cada sensor con la [prueba de sensores](../firmware/pruebas/sensores/README.md).
