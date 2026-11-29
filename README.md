# Proyecto IoT · FríoTrack (nombre provisional)

Monitoreo de temperatura, aperturas e impactos de neveras de reactivos de diagnóstico durante el transporte terrestre. Proyecto de Internet de las Cosas, Universidad Santiago de Cali, Grupo 8.

**Estado:** en construcción. El avance está en los [issues](https://github.com/JuanObando02/Proyecto-IoT/issues).

| Carpeta | Contenido |
|---|---|
| `firmware/` | ESP32: nodo (sensores), gateway y código común |
| `broker/` | Broker MQTT (Aedes) |
| `dashboard/` | Backend suscriptor con API y base de datos, y web en React |
| `compartido/` | Tipos y contrato compartidos |
| `simulador/` | Gateway simulado y prueba de integración |
| `deploy/` | Docker Compose |
| `docs/` | Plan, protocolo y documentación |

Empezar por [docs/PLAN.md](docs/PLAN.md).

## Desarrollo

Requiere Node 22.12 o superior y Docker (para PostgreSQL).

```bash
npm install
npm run bd:local                # PostgreSQL local en el puerto 55432
npm run verificar               # formato, compilación, tipos de las pruebas y pruebas
npm run local                   # todo en este equipo, con un gateway simulado
npm run dev -w @iot/web         # web en local
npm run formato                 # aplica el formato
```

## Equipo

Juan Sebastian Obando · Catalina Estrada Rivas · David Steven Muñoz
