# Prueba de sensores

Primer paso al montar el nodo: comprobar cada sensor antes de cargar el firmware definitivo. Cableado en [nodo/README.md](../../nodo/README.md).

```bash
cd firmware/pruebas/sensores
pio run -t upload
pio device monitor
```

Debe mostrar `Dispositivos I2C: 0x68` y `MPU6050: responde`, y luego una línea cada 2 s:

```
DHT22: 24.1 °C 55 % | HC-SR04: 12.3 cm (entre 4.8 y 22.0) | aceleración máxima: 1.02 g
```

| Comprobar | Se espera |
|---|---|
| Temperatura | Parecida a la ambiente; sube al sujetar el sensor |
| Distancia | Cambia al acercar y alejar la mano |
| Aceleración en reposo | Cerca de 1,00 g |
| Un golpe suave en la mesa | La máxima de esa línea sube |

Si la distancia sale `sin eco` o salta sin motivo, revisar los cables y después la [alimentación del HC-SR04](../../../docs/CABLEADO.md#alimentación-del-hc-sr04).

## Calibrar la tapa

Con el HC-SR04 montado en la nevera, anotar la distancia con la tapa **cerrada** y **abierta**. Poner en [ajustes.h](../../nodo/include/ajustes.h):

- `CIERRA_CM`: algo por encima de la distancia cerrada;
- `ABRE_CM`: algo por debajo de la distancia abierta, y siempre mayor que `CIERRA_CM`.
