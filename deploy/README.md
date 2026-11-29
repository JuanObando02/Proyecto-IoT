# Despliegue

Un recurso **Docker Compose** en Coolify. Por ahora contiene solo el broker; el dashboard y PostgreSQL llegan en el issue #18.

```
internet ── 8883 (TLS) ──► Traefik de Coolify ── red interna ──► broker :1883
                           certificado de Let's Encrypt          broker :1884 (sin ruta)
```

## MQTT con TLS por el 8883

Los pasos 3 y 4 cambian el proxy compartido: si queda mal configurado, **se caen todas las webs del servidor**. Guarda antes una copia de la configuración.

### 1. DNS

Registro `A` del dominio MQTT hacia la IP pública del servidor. Si el DNS está en Cloudflare, en modo **solo DNS** (sin proxy).

```bash
nslookup <dominio-mqtt> 8.8.8.8
```

### 2. Firewall

Abrir el 8883/TCP en el servidor y, si lo tiene, en el firewall del proveedor.

```bash
sudo ufw status            # si está activo:
sudo ufw allow 8883/tcp
```

### 3. Entrada 8883 en el proxy

En Coolify: **Servers → tu servidor → Proxy → Configuration**. Copia la configuración actual a un archivo y agrega una línea en cada lista, sin quitar las existentes:

```yaml
services:
  traefik:
    ports:
      - '8883:8883'
    command:
      - '--entrypoints.mqtts.address=:8883'
```

Editar el archivo directamente en el servidor no sirve: Coolify lo sobrescribe.

### 4. Reiniciar el proxy

Desde la misma pantalla. Las webs se interrumpen unos segundos. Comprueba que siguen respondiendo; si no, restaura la copia y reinicia.

### 5. Crear el recurso

El dominio MQTT está escrito en la regla `HostSNI` de [compose.yaml](compose.yaml), porque Coolify no sustituye variables en las etiquetas. Para cambiar de dominio se edita esa línea.

1. Nuevo recurso desde el repositorio privado (la aplicación de GitHub de Coolify debe tener acceso a `Proyecto-IoT`), con build pack **Docker Compose**.
2. Rama: la que se vaya a probar; en producción, `main`.
3. Base directory `/deploy`, Docker Compose location `/compose.yaml`. Coolify resuelve las rutas relativas desde la base, y el Compose usa `..` para construir desde la raíz del repositorio.
4. Variables de entorno de [.env.example](.env.example). Los secretos se generan con `openssl rand -hex 24`.
5. **No asignar dominio** en la pantalla del servicio: eso crea rutas web (HTTP) y MQTT usa las etiquetas del Compose.
6. Desplegar y revisar que el registro diga `Broker listo`.

### 6. Comprobar

Certificado y nombre:

```bash
openssl s_client -connect <dominio-mqtt>:8883 -servername <dominio-mqtt> </dev/null
```

Debe mostrar `CN=<dominio-mqtt>` y `Verify return code: 0 (ok)`. La primera emisión puede tardar un minuto. Si aparece `TRAEFIK DEFAULT CERT`, la ruta o el certificado no están funcionando:

- revisar en los registros del proxy errores de ACME o de la regla (`docker logs coolify-proxy`);
- comprobar las etiquetas con `docker inspect <contenedor> --format '{{json .Config.Labels}}'`.

MQTT Explorer: protocolo `mqtt://`, puerto `8883`, TLS y validación activados, usuario `monitor`. Más detalles en [broker/README.md](../broker/README.md).

ESP32: [firmware/pruebas/mqtt-tls](../firmware/pruebas/mqtt-tls/README.md).

Puertos que **no** deben responder desde internet (en PowerShell):

```powershell
1883, 1884, 3001, 5432 | ForEach-Object { Test-NetConnection <dominio-mqtt> -Port $_ -InformationLevel Quiet }
```

Los cuatro deben dar `False`. Si alguno da `True`, comprueba si lo publica otro servicio del servidor.
