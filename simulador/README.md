# Simulador de gateway

Un gateway sin placa que cumple [el protocolo](../docs/PROTOCOLO.md): se registra, espera la aprobación, se conecta por MQTT, recibe su lista de nodos, publica su estado y entrega eventos de uno en uno hasta que la aplicación responde.

## Arquitectura del código

```mermaid
flowchart TD
  IDX["index.ts<br/>opciones, identidad y bucle principal"]
  DEM["demo.ts<br/>crea datos de demostración"]
  GAT["gateway.ts<br/>registro, MQTT y entrega"]
  SEN["sensores.ts<br/>inventa lecturas"]
  API(["Backend · API web"])
  BRO(["Broker MQTT"])
  COM["@iot/compartido<br/>contrato"]

  IDX --> DEM
  IDX --> GAT
  IDX --> SEN
  SEN -. "tipo de medida" .-> GAT
  DEM -->|"como operador"| API
  GAT -->|"registro"| API
  GAT -->|"eventos y estado"| BRO
  GAT -.-> COM
  SEN -.-> COM
```

Una flecha continua indica que un módulo usa a otro; una punteada, un aviso o una dependencia compartida.

## Todo en local

Desde la raíz, con Docker en marcha:

```bash
npm run local
```

Levanta PostgreSQL, el broker, el backend y un simulador con datos de demostración, y muestra la dirección de la web y las claves (se generan la primera vez en `.local.json`, que no se sube).

Para practicar el flujo completo desde cero (aprobar el gateway, registrar nodos, neveras, clientes y pedidos), usa una base vacía y sin datos de prueba:

```bash
BASE_LOCAL=postgresql://iot:iot-local@127.0.0.1:55432/iot_cero SIN_DEMO=1 npm run local
```

En PowerShell, define antes las variables: `$env:SIN_DEMO=1; $env:BASE_LOCAL="…"`. Los nodos se registran con las MAC que quieras: el simulador publica datos de los que tenga asignados.

## Contra un servidor ya en marcha

```bash
npm run build
npm run simular -- --api https://<dominio-web> --mqtt mqtts://<dominio-mqtt>:8883 --intervalo 15
```

La primera vez muestra la huella: hay que aprobar ese gateway en la web y asignarle nodos.

| Opción | Por defecto | Uso |
|---|---|---|
| `--api` | `http://127.0.0.1:3000` | Dirección de la web y el registro |
| `--mqtt` | `mqtt://127.0.0.1:1883` | Entrada de gateways del broker |
| `--intervalo` | `120` | Segundos entre lecturas |
| `--alertas` | no | Provoca alertas a menudo |
| `--demo` | no | Aprueba el gateway y crea nodos, neveras, pedidos y monitoreos de prueba |
| `--identidad` | `.simulador.json` | Archivo con la MAC y la clave; con otro, es otro gateway |

`--demo` entra como operador: necesita las variables `OPERADOR_CLAVE` y `CLIENTE_CLAVE` (la del cliente `demo` que crea) y, si no es `operador`, `OPERADOR_USUARIO`. **Crea datos reales en ese servidor.**

El archivo de identidad contiene la clave del gateway: no compartirlo.

## Pruebas

[`test/integracion.test.ts`](test/integracion.test.ts) arranca el broker y el backend compilados como procesos, con una base propia, y recorre registro, aprobación, entrega, reinicios y desactivación. Requiere `npm run build` antes (`npm run verificar` ya lo hace).
