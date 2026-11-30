# Despliegue

Un recurso **Docker Compose** en Coolify con cuatro servicios.

```
internet ─┬─ 443  (HTTPS) ─► Traefik de Coolify ─► dashboard :3000   web, API y registro de gateways
          └─ 8883 (TLS)   ─►         │          ─► broker    :1883   gateways
                          certificados de Let's Encrypt

red interna:  dashboard ─► broker :1884      broker ─► dashboard :3001
              dashboard ─► postgres :5432    respaldo ─► postgres

salida:       dashboard ─► api.resend.com    (avisos por correo, opcional)
```

| Servicio | Qué hace | Volumen |
|---|---|---|
| `broker` | MQTT | |
| `dashboard` | Web, API, ingesta y correos. Aplica las migraciones al arrancar | |
| `postgres` | Base de datos | `datos` |
| `respaldo` | Una copia de la base al arrancar y otra cada día; conserva 14 días | `respaldos` |

Ningún servicio publica puertos: a internet solo se llega por Traefik.

## Instalación actual

| Dato | Valor |
|---|---|
| Web | `https://iot-dashboard.juanobando.dev` |
| Broker | `mqtt.juanobando.dev`, puerto `8883` con TLS |
| Rama desplegada | `main`; Coolify despliega solo cuando cambia |
| Remitente de los correos | `friotrack@juanobando.dev` |

## Publicar un cambio

1. Unir el cambio a `develop` (pull request, con el CI en verde).
2. Abrir un pull request de `develop` a `main` y unirlo con *merge* normal.
3. Coolify construye y reinicia. Tarda unos minutos; la web se corta unos segundos.
4. Comprobar:

   ```bash
   node deploy/seguridad.mjs --mqtt mqtt.juanobando.dev --web iot-dashboard.juanobando.dev
   ```

Las migraciones de la base se aplican solas al arrancar. Antes de un cambio que modifique tablas existentes, hacer una [copia](#copias-de-seguridad).

## Primera instalación

El orden importa: DNS, firewall, proxy y variables van antes del primer despliegue.

### 1. DNS

Dos registros `A` hacia la IP pública del servidor: uno para la web y otro para MQTT. En Cloudflare, **solo DNS** (sin proxy). Comprobar antes que el nombre elegido no esté en uso por otro proyecto.

```bash
nslookup <dominio> 8.8.8.8
```

### 2. Firewall

Abrir el 80, el 443 y el **8883/TCP** en el servidor y, si lo tiene, en el firewall del proveedor.

```bash
sudo ufw status            # si está activo:
sudo ufw allow 8883/tcp
```

### 3. Entrada 8883 en el proxy

⚠️ Cambia el proxy compartido: si queda mal configurado, **se caen todas las webs del servidor**. Guarda antes una copia de la configuración.

En Coolify: **Servers → tu servidor → Proxy → Configuration**. Añade una línea en cada lista, sin quitar las existentes:

```yaml
services:
  traefik:
    ports:
      - '8883:8883'
    command:
      - '--entrypoints.mqtts.address=:8883'
```

Editar el archivo directamente en el servidor no sirve: Coolify lo sobrescribe. Reinicia el proxy desde la misma pantalla y comprueba que las webs siguen respondiendo; si no, restaura la copia.

### 4. Crear el recurso

El dominio MQTT está escrito en la regla `HostSNI` de [compose.yaml](compose.yaml), porque Coolify no sustituye variables en las etiquetas. Para usar otro dominio se edita esa línea.

1. Nuevo recurso desde el repositorio privado (la aplicación de GitHub de Coolify debe tener acceso), con build pack **Docker Compose**.
2. Rama: `main`.
3. Base directory `/deploy`, Docker Compose location `/compose.yaml`. Coolify resuelve las rutas desde la base, y el Compose usa `..` para construir desde la raíz.

### 5. Variables

En **Environment Variables** (lista en [.env.example](.env.example)). Genera cada secreto por separado en el servidor con `openssl rand -hex 32`.

| Variable | Obligatoria | Notas |
|---|---|---|
| `INTERNO_SECRETO` | sí | Entre broker y backend |
| `MQTT_PLATAFORMA_CLAVE` | sí | Con la que el backend entra al broker |
| `SESION_SECRETO` | sí | Firma las sesiones web (mínimo 32 caracteres) |
| `POSTGRES_PASSWORD` | sí | Solo letras y números. Queda fijada en el primer arranque |
| `OPERADOR_CLAVE` | sí | Contraseña del operador en la web (mínimo 12) |
| `OPERADOR_USUARIO` | no | Por defecto `operador` |
| `MQTT_MONITOR_CLAVE` | no | Activa el usuario de solo lectura para MQTT Explorer |
| `RESEND_API_KEY` | no | Activa los [avisos por correo](#avisos-por-correo-resend) |
| `CORREO_REMITENTE`, `URL_WEB` | no | Si no sirven los valores de `compose.yaml` |
| `NOMBRE_APP` | no | Nombre visible; por defecto FríoTrack |
| `RESPALDO_DIAS` | no | Días que se conservan las copias (14) |

Si falta una obligatoria, Coolify no despliega y sigue corriendo lo anterior.

### 6. Desplegar y asignar el dominio web

1. **Deploy**. La primera construcción tarda unos minutos.
2. En los dominios del servicio **dashboard** (si no aparece, **Reload Compose File**): `https://<dominio-web>:3000`. El `:3000` indica a qué puerto del contenedor enviar; la web entra por el 443.
3. **No asignar dominio** a `broker`, `postgres` ni `respaldo`.
4. Volver a desplegar.

### 7. Comprobar

1. En los registros: `Broker listo`, `Backend listo`, `MQTT: conectado al broker` y `Respaldo creado`.
2. La web abre con certificado válido y entra el operador.
3. Comprobaciones desde tu equipo (certificados, claves falsas, puertos, sesión):

   ```bash
   npm ci
   node deploy/seguridad.mjs --mqtt <dominio-mqtt> --web <dominio-web>
   ```

   Si algún puerto interno responde, comprueba si lo publica otro servicio del servidor.
4. Datos de principio a fin con el [simulador](../simulador/README.md):

   ```bash
   npm run build
   npm run simular -- --api https://<dominio-web> --mqtt mqtts://<dominio-mqtt>:8883 --intervalo 15 --identidad .simulador-produccion.json
   ```

   En la web: **Gateways** → comprobar la huella y aprobar → registrar un nodo, una nevera, un cliente y un pedido → iniciar el monitoreo. En **Resumen** los datos llegan solos y arriba dice **En vivo**.

Esos datos quedan guardados: la web no borra registros, solo los desactiva.

### Si el certificado MQTT falla

```bash
openssl s_client -connect <dominio-mqtt>:8883 -servername <dominio-mqtt> </dev/null
```

Debe mostrar `CN=<dominio-mqtt>` y `Verify return code: 0 (ok)`. La primera emisión puede tardar un minuto. Si aparece `TRAEFIK DEFAULT CERT`:

- revisar en los registros del proxy errores de ACME o de la regla (`docker logs coolify-proxy`);
- comprobar las etiquetas con `docker inspect <contenedor> --format '{{json .Config.Labels}}'`.

MQTT Explorer: protocolo `mqtt://`, puerto `8883`, TLS y validación activados, usuario `monitor` ([más detalles](../broker/README.md)).

## Avisos por correo (Resend)

1. En [Resend](https://resend.com), tener un dominio **Verified** y crear una clave API con permiso **Sending access**.
2. En Coolify, añadir `RESEND_API_KEY`. El remitente debe ser de ese dominio.
3. Redesplegar. En los registros de `dashboard` debe decir `Avisos por correo activados`.
4. En la web, **Clientes → Editar datos**: poner un correo. Con la siguiente alerta de un tipo aún no avisado en un monitoreo suyo llega el aviso (revisar *spam*).

| Si no llega | Revisar |
|---|---|
| El registro dice `Avisos por correo desactivados` | Falta `RESEND_API_KEY` |
| `Resend respondió 401` o `403` | Clave incorrecta, sin permiso o remitente de un dominio no verificado |
| `Resend respondió 429` | Se agotó el cupo (plan gratuito: 100 al día) |
| No hay ningún mensaje en el registro | El cliente no tiene correo, o ese tipo de alerta ya se avisó en ese monitoreo (iniciar otro) |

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

## Probar el despliegue en este equipo

```bash
docker compose -f deploy/compose.yaml -f deploy/compose.prueba.yaml up -d --build --wait
```

Con las variables de `.env.example` definidas. Publica la web en `127.0.0.1:13000` y el broker en `127.0.0.1:18883`; [prueba.mjs](prueba.mjs) la recorre. El CI hace esto en cada cambio.
