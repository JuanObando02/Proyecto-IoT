# Instalación

De cero a un envío monitoreado. Cada paso enlaza a su guía detallada.

```mermaid
flowchart LR
  A[1 Servidor] --> B[2 Herramientas] --> C[3 Gateway] --> D[4 Sensores] --> E[5 Nodo] --> F[6 Envío]
```

## 1. Servidor

Seguir [deploy/README.md](../deploy/README.md). Al terminar:

- la web abre en `https://<dominio-web>` y entra el operador;
- el broker responde en `<dominio-mqtt>:8883` con certificado válido.

Sin servidor se puede probar todo el software en un computador con `npm run local` ([simulador](../simulador/README.md)).

En la instalación actual la web es `https://iot-dashboard.juanobando.dev` y el broker `mqtt.juanobando.dev:8883`.

## 2. Herramientas en el computador

| Para | Instalar |
|---|---|
| Programar las placas | VS Code con la extensión **PlatformIO** (incluye `pio`) |
| Software (opcional) | Node 22.12 o superior y Docker |

Para programar basta abrir en VS Code la carpeta del proyecto de la placa (`firmware/gateway`, `firmware/nodo` o la prueba) y usar los botones de PlatformIO, o los comandos de abajo en su terminal.

En Windows, si la placa no aparece como puerto COM, instalar el controlador de su chip USB (CP210x o CH340).

## 3. Gateway

Cableado del reloj en [CABLEADO.md](CABLEADO.md).

1. Copiar `firmware/gateway/include/secrets.h.example` a `secrets.h` y completar:

   ```cpp
   #define WIFI_SSID "mi-red"
   #define WIFI_CLAVE "mi-clave"
   #define URL_REGISTRO "https://<dominio-web>/api/gateways/registro"
   #define MQTT_URI "mqtts://<dominio-mqtt>:8883"
   ```

2. Cargar y abrir el monitor:

   ```bash
   cd firmware/gateway
   pio run -t upload
   pio device monitor
   ```

3. Anotar la **huella** que muestra. En la web, **Gateways**: comprobar que coincide y **Aprobar**.
4. En menos de un minuto debe aparecer **En línea**.

## 4. Comprobar los sensores

Con el nodo cableado, cargar la [prueba de sensores](../firmware/pruebas/sensores/README.md), revisar las tres medidas y **calibrar la tapa**.

## 5. Nodo

1. Ajustar los umbrales de la tapa en `firmware/nodo/include/ajustes.h`.
2. Cargar:

   ```bash
   cd firmware/nodo
   pio run -t upload
   pio device monitor
   ```

3. Anotar la **MAC BLE** que muestra al arrancar.
4. En la web, **Nodos y neveras**: registrar el nodo con esa MAC, un código y el gateway.
5. El gateway muestra la lista por serie y empieza a visitarlo.

## 6. Primer envío

En la web ([manual](MANUAL.md)):

1. **Nodos y neveras:** registrar la nevera.
2. **Clientes:** crear la cuenta del cliente.
3. **Envíos:** registrar el pedido e **iniciar el monitoreo**.
4. **Resumen:** en unos minutos llega la primera temperatura.

Para recibir las alertas por correo, poner un correo en la cuenta del cliente y activar el envío en el servidor ([despliegue](../deploy/README.md#avisos-por-correo-resend)).

## Si algo no funciona

| Síntoma | Revisar |
|---|---|
| El gateway no se registra | `secrets.h`; que la red sea de 2,4 GHz; que tenga hora (internet o DS3231) |
| Se registra pero no queda «En línea» | Aprobado en la web; `MQTT_URI`; puerto 8883 abierto. El monitor muestra el código de rechazo |
| El nodo no aparece | Registrado, activo y asignado a ese gateway; MAC BLE correcta; cercanía |
| Llegan datos pero no salen en el envío | Web, **Sin procesar**: motivo del rechazo, o eventos sin monitoreo |
| «Sin datos recientes» | Más de 6 minutos sin temperatura: alimentación y distancia entre nodo y gateway |
| Error de sensor repetido | Cableado de ese sensor; usar la prueba de sensores |
| No llega el correo | Cuenta del cliente con correo; ver la [tabla de la guía de despliegue](../deploy/README.md#avisos-por-correo-resend) |
