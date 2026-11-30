# Prueba: ESP32 por MQTT con TLS

Comprueba que un ESP32 llega al broker por el 8883, envía el nombre del dominio (SNI) y valida el certificado de Let's Encrypt.

1. Copiar `include/secrets.h.example` a `include/secrets.h` y completarlo.
2. Subir y abrir el monitor serie:

```bash
pio run -t upload
pio device monitor
```

Resultado esperado: `PRUEBA SUPERADA: conectado con TLS y certificado validado.`

Usa la clave del `monitor` solo para esta prueba. Al terminar, cámbiala en Coolify.
