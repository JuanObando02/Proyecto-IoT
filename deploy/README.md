# Despliegue

Un recurso **Docker Compose** en Coolify con cuatro servicios.

```
internet ─┬─ 443  (HTTPS) ─► Traefik de Coolify ─► dashboard :3000   web, API y registro de gateways
          └─ 8883 (TLS)   ─►         │          ─► broker    :1883   gateways
                          certificados de Let's Encrypt

red interna:  dashboard ─► broker :1884      broker ─► dashboard :3001
              dashboard ─► postgres :5432    respaldo ─► postgres
```

| Servicio | Qué hace | Volumen |
|---|---|---|
| `broker` | MQTT | |
| `dashboard` | Web, API e ingesta. Aplica las migraciones al arrancar | |
| `postgres` | Base de datos | `datos` |
| `respaldo` | Una copia de la base al arrancar y otra cada día; conserva 14 | `respaldos` |

Ningún servicio publica puertos: a internet solo se llega por Traefik.

## Pasar del broker solo al sistema completo

Sirve si ya está desplegado el broker (sección «Primera vez» más abajo). **El orden importa**: las variables van antes que el código.

### 1. Variables

En el recurso de Coolify, **Environment Variables**, añade las nuevas (todas en [.env.example](.env.example)). Genera cada secreto por separado en el servidor:

```bash
openssl rand -hex 32
```

| Variable | Notas |
|---|---|
| `SESION_SECRETO` | Mínimo 32 caracteres |
| `POSTGRES_PASSWORD` | Solo letras y números. Queda fijada en el primer arranque |
| `OPERADOR_CLAVE` | Tu contraseña de la web, mínimo 12 caracteres |
| `OPERADOR_USUARIO` | Opcional; por defecto `operador` |

`INTERNO_SECRETO`, `MQTT_PLATAFORMA_CLAVE` y `MQTT_MONITOR_CLAVE` ya estaban. Si falta alguna obligatoria, Coolify no despliega y sigue corriendo lo anterior.

### 2. Dominio web en el DNS

Registro `A` del dominio de la web hacia la IP del servidor. En Cloudflare, **solo DNS** (sin proxy).

```bash
nslookup <dominio-web> 8.8.8.8
```

### 3. Desplegar

Une el cambio a la rama que sigue el recurso y pulsa **Redeploy** (si no se despliega solo). La primera construcción tarda unos minutos.

### 4. Asignar el dominio web

En la configuración del recurso, en los dominios del servicio **dashboard**: `https://<dominio-web>:3000`. El `:3000` indica a qué puerto del contenedor enviar; la web sigue entrando por el 443. **No asignes dominio** a `broker`, `postgres` ni `respaldo`. Vuelve a desplegar.

### 5. Comprobar

1. `https://<dominio-web>` abre el acceso con certificado válido y entras como operador.
2. En los registros de `dashboard` aparecen `Backend listo` y `MQTT: conectado al broker`.
3. El simulador, desde tu equipo, publica contra producción:

   ```bash
   npm run build
   npm run simular -- --api https://<dominio-web> --mqtt mqtts://<dominio-mqtt>:8883 --intervalo 15 --identidad .simulador-produccion.json
   ```

   En la web: **Gateways** → comprobar la huella y aprobar → registrar un nodo, una nevera, un cliente y un pedido → iniciar el monitoreo.
4. En **Resumen** los datos llegan solos y arriba dice **En vivo**. Esto comprueba las conexiones en vivo a través de Traefik.
5. Estos puertos **no** deben responder desde internet (PowerShell); los cuatro deben dar `False`:

   ```powershell
   1883, 1884, 3001, 5432 | ForEach-Object { Test-NetConnection <dominio-web> -Port $_ -InformationLevel Quiet }
   ```

   Si alguno da `True`, comprueba si lo publica otro servicio del servidor.

6. Comprobaciones de seguridad desde tu equipo (certificados, claves falsas, puertos, sesión):

   ```bash
   node deploy/seguridad.mjs --mqtt <dominio-mqtt> --web <dominio-web>
   ```

Los datos de la prueba quedan guardados: la web no borra registros, solo los desactiva.

## Avisos por correo (Resend)

1. En [Resend](https://resend.com), tener un dominio **Verified** y crear una clave API con permiso **Sending access**.
2. En Coolify, añadir `RESEND_API_KEY`. Si el remitente o la dirección de la web no son los de [compose.yaml](compose.yaml), definir `CORREO_REMITENTE` y `URL_WEB`.
3. Redesplegar. En los registros de `dashboard` debe decir `Avisos por correo activados`.
4. En la web, poner un correo a un cliente. Con la siguiente alerta de un monitoreo suyo llega el aviso; si algo falla, el registro dice el motivo.

El plan gratuito de Resend admite 100 correos al día.

## Copias de seguridad

Quedan en el volumen `respaldos`, **en el mismo servidor**: protegen de un error o un borrado, no de perder el servidor. Descarga una de vez en cuando.

En el servidor (`docker ps` muestra los nombres de los contenedores):

```bash
docker exec <respaldo> respaldo.sh una                     # copia ahora
docker exec <respaldo> ls -lh /respaldos                   # ver las que hay
docker cp <respaldo>:/respaldos/<archivo>.dump .           # sacarla del contenedor
```

### Restaurar

Reemplaza **todo** el contenido de la base por el de la copia.

```bash
docker stop <dashboard>
docker exec <respaldo> pg_restore --clean --if-exists --no-owner --single-transaction --dbname=iot /respaldos/<archivo>.dump
docker start <dashboard>
```

## Primera vez: MQTT con TLS por el 8883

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
4. Variables de entorno de [.env.example](.env.example).
5. En el servicio `broker`, **no asignar dominio**: eso crea rutas web (HTTP) y MQTT usa las etiquetas del Compose.
6. Desplegar y revisar que el registro del broker diga `Broker listo`. Seguir con los pasos de la web de arriba.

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

## Probar el despliegue en este equipo

```bash
docker compose -f deploy/compose.yaml -f deploy/compose.prueba.yaml up -d --build --wait
```

Con las variables de `.env.example` definidas. Publica la web en `127.0.0.1:13000` y el broker en `127.0.0.1:18883`; [prueba.mjs](prueba.mjs) la recorre. El CI hace esto en cada cambio.
