# Firmware del gateway

ESP32 en el vehículo, con reloj DS3231.

> **Estado:** compila; **sin probar en placa**. La parte Bluetooth y la entrega de eventos son el issue #21.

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
3. En menos de un minuto se conecta por MQTT y aparece **En línea**. Al asignarle nodos, muestra la lista por serie.

## Comportamiento

- No envía la clave ni se conecta hasta tener hora (DS3231 o internet): sin hora no puede validar el certificado del servidor.
- Guarda la lista de nodos para arrancar sin red.
- Si el broker lo rechaza (desactivado o cambio de clave), vuelve a registrarse. Desactivado, deja de intentarlo hasta reiniciar.
- Borrar la memoria (`pio run -t erase`) le crea una clave nueva, que habrá que aprobar.

## Por comprobar en placa

- [ ] Se registra, se aprueba en la web y aparece en línea (TLS con SNI y certificado de Let's Encrypt).
- [ ] El DS3231 conserva la hora al apagar y sin internet.
- [ ] Recibe la lista de nodos y la conserva al reiniciar.
- [ ] Al cortar la energía, la web lo muestra sin conexión (*last will*).
