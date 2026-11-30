# Manual de uso

Hay dos tipos de cuenta:

| Cuenta | Ve | Puede |
|---|---|---|
| **Operador** | Todos los envíos y equipos | Gestionar todo |
| **Cliente** | Solo sus envíos | Consultar y descargar |

Las fechas se muestran en hora de Colombia. La web funciona en computador y celular, y se actualiza sola: arriba a la derecha dice **En vivo** (o **Reconectando…** si se perdió la conexión).

## Para el operador y el cliente

### Resumen

![Resumen](img/resumen.png)

- Arriba: monitoreos activos, cuántos están en rango, fuera de rango o sin datos.
- Cada tarjeta es una nevera en transporte. Pulsarla abre su detalle.

| Estado | Significa |
|---|---|
| ✓ En rango | La última temperatura está entre 2 y 8 °C |
| ⚠ Fuera de rango | Está por debajo de 2 o por encima de 8 °C |
| Sin datos recientes | Más de 6 minutos sin temperatura |
| Esperando lectura | Recién iniciado |

El operador ve además si el gateway del vehículo está en línea.

### Detalle de un envío

![Detalle de un envío](img/monitoreo.png)

- **Gráfica:** la franja verde es el rango de 2 a 8 °C; los puntos rojos, lecturas fuera de rango. Al pasar el cursor (o con las flechas del teclado) se ve cada lectura. La línea se corta donde faltan datos.
- **Periodo:** 1 hora, 6 horas, 24 horas o todo.
- **Descargar CSV:** abre en Excel con la configuración de Colombia.

### Alertas e historial

![Alertas](img/alertas.png)

Se filtran por envío, tipo y fechas. La descarga en CSV respeta los filtros.

| Evento | Cuándo se registra |
|---|---|
| Temperatura | Cada 2 minutos; es alerta si está fuera de rango |
| Apertura | Cada vez que se abre la tapa |
| Impacto | Desde 3 g, con la intensidad máxima |
| Error de sensor | Cuando un sensor deja de responder |

«Hora estimada» u «hora de llegada» indican que el nodo no tenía la hora exacta al medir.

### En el celular

<img src="img/celular.png" alt="La web en un celular" width="300">

## Solo para el operador

### Preparar un envío

1. **Nodos y neveras:** registrar el nodo (con su MAC Bluetooth, asignado a un gateway) y la nevera.
2. **Clientes:** crear la cuenta. Con **Generar** se obtiene una contraseña; entregarla en ese momento, porque no se vuelve a mostrar.
3. **Envíos:** registrar el pedido y **Iniciar monitoreo** eligiendo nevera y nodo libres.
4. Al entregar, **Finalizar**. El historial queda disponible.

Iniciar o finalizar no envía nada al nodo: mide siempre, y cada dato se asigna al envío según la hora en que se midió. Por eso los datos que lleguen tarde (por falta de señal) se asignan igualmente al envío correcto.

![Envíos](img/envios.png)

### Gateways

![Gateways](img/gateways.png)

- Un gateway nuevo aparece como **pendiente**. Antes de aprobar, comparar la **huella** con la que muestra por el monitor serie: es lo que garantiza que es el equipo propio.
- **Cambio de clave:** ocurre si se borró la memoria del equipo. Se aprueba comparando la huella nueva.
- **Desactivar:** lo desconecta y deja de aceptar sus datos. Al reactivarlo hay que reiniciar el equipo.

### Sin procesar

![Sin procesar](img/sin-procesar.png)

Cuando un dato no aparece donde se esperaba:

- **Mensajes rechazados:** con el motivo y el mensaje original. El más habitual es un nodo sin registrar; el enlace lleva a registrarlo. Lo rechazado no se recupera: hay que corregir la causa.
- **Eventos sin monitoreo:** se guardaron, pero no había un envío abierto para ese nodo a esa hora.

### Cuentas

- La contraseña del operador se cambia en la configuración del servidor (`OPERADOR_CLAVE`) y se aplica al reiniciar.
- **Alertas por correo:** si la cuenta tiene un correo (al crearla o en **Editar datos**), recibe un aviso la primera vez que aparece cada tipo de alerta en cada monitoreo. Requiere que el servidor tenga configurado el envío ([despliegue](../deploy/README.md)).
- Desactivar un cliente o cambiar su contraseña cierra sus sesiones al instante.
- La web no borra registros: se desactivan.
