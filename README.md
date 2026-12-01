# Proyecto IoT · FríoTrack (nombre provisional)

Monitoreo de temperatura, aperturas e impactos de neveras de reactivos de diagnóstico durante el transporte terrestre. Proyecto de Internet de las Cosas, Universidad Santiago de Cali, Grupo 8.

![Resumen de monitoreo](docs/img/resumen.png)

| Parte | Estado |
|---|---|
| Broker, backend, web y correo | En producción, con datos de las placas |
| Firmware del nodo y del gateway | En marcha en las placas; **falta completar la [matriz de pruebas](docs/PRUEBAS.md)** |

El avance está en los [issues](https://github.com/JuanObando02/Proyecto-IoT/issues).

## Documentación

| Documento | Para |
|---|---|
| [**Material para informe y diapositivas**](docs/INFORME.md) | Todo en un solo lugar: problema, solución, resultados, guion y preguntas |
| [Arquitectura](docs/ARQUITECTURA.md) | Entender cómo funciona, la seguridad y los casos de uso |
| [Instalación](docs/INSTALACION.md) | Pasar de cero a un envío monitoreado |
| [Cableado](docs/CABLEADO.md) | Montar el nodo y el gateway |
| [Manual de uso](docs/MANUAL.md) | Operadores y clientes |
| [Matriz de pruebas](docs/PRUEBAS.md) | Qué está comprobado y qué falta |
| [Limitaciones](docs/LIMITACIONES.md) | Lo que no hace |
| [Despliegue](deploy/README.md) | Poner y mantener el servidor |
| [Protocolo](docs/PROTOCOLO.md) | El contrato entre las partes |
| [Plan](docs/PLAN.md) | Decisiones del proyecto |

## Código

| Carpeta | Contenido |
|---|---|
| [`firmware/`](firmware/README.md) | ESP32: nodo (sensores), gateway y código común |
| [`broker/`](broker/README.md) | Broker MQTT (Aedes) |
| [`dashboard/`](dashboard/README.md) | Backend suscriptor con API y base de datos, y web en React |
| `compartido/` | Tipos y contrato compartidos |
| [`simulador/`](simulador/README.md) | Gateway simulado y prueba de integración |
| [`deploy/`](deploy/README.md) | Docker Compose |

## Probarlo en un computador

Requiere Node 22.12 o superior y Docker.

```bash
npm install
npm run local                   # todo en marcha, con un gateway simulado; web en http://127.0.0.1:3000
```

Al arrancar muestra las claves de acceso.

## Desarrollo

```bash
npm run bd:local                # PostgreSQL local en el puerto 55432
npm run verificar               # formato, compilación, tipos de las pruebas y pruebas
npm run dev -w @iot/web         # web con recarga al editar
npm run formato                 # aplica el formato
```

## Equipo

| Integrante | GitHub |
|---|---|
| Juan Sebastian Obando | [JuanObando02](https://github.com/JuanObando02) |
| Catalina Estrada Rivas | [Cata-Estrada](https://github.com/Cata-Estrada) |
| David Steven Muñoz | [Darksteven30](https://github.com/Darksteven30) |
