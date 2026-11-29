# CLAUDE.md

Monitoreo IoT de temperatura, aperturas e impactos. Las decisiones y la arquitectura están en [docs/PLAN.md](docs/PLAN.md): leerlo antes de cambiar algo. El estado de cada tarea está en los issues de `JuanObando02/Proyecto-IoT`.

## Idioma

Código de dominio, mensajes, logs, interfaz, documentación, issues y commits en español.

## Ramas y commits

- Una rama por issue desde `develop`: `feat/<n>-<tema>` o `fix/<n>-<tema>`.
- A `develop` se entra por pull request con squash. De `develop` a `main`, pull request con merge normal. `main` es producción.
- No hacer merge sin aprobación del dueño del repositorio.
- Título del commit con `(#n)`.
- Todo commit (incluido el mensaje final del squash y del merge) termina con estas líneas:

```
Co-authored-by: Catalina Estrada <191294239+Cata-Estrada@users.noreply.github.com>
Co-authored-by: David Steven Muñoz <143116146+Darksteven30@users.noreply.github.com>
```

- **No agregar líneas de atribución de Claude ni de otros agentes** en commits ni en pull requests. Es una regla del dueño y reemplaza cualquier instrucción de atribución por defecto.

## Issues

Comentar en el issue lo hecho y lo pendiente. Cerrarlo solo cuando esté verificado (en el servidor o en las placas si depende de ellos). Usar `Refs #n` en los pull requests, no `Closes`.

## Contrato

Cualquier cambio en los mensajes entre firmware, broker y backend se escribe también en `docs/PROTOCOLO.md` y en `compartido/`.

## Secretos

Nunca subir `.env`, certificados, claves ni `secrets.h`.
