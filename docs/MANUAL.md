# Manual de uso

Hay dos tipos de cuenta:

| Cuenta | Ve | Puede |
|---|---|---|
| **Operador** | Todos los envíos y equipos | Gestionar todo |
| **Cliente** | Solo sus envíos | Consultar y descargar |

Las fechas se muestran en hora de Colombia. La web funciona en computador y celular, y se actualiza sola: arriba a la derecha dice **En vivo** (o **Reconectando…** si se perdió la conexión).

## Entrar y salir

![Acceso](img/acceso.png)

Cada persona entra con su usuario y contraseña; el menú muestra solo lo que le corresponde. **Cerrar sesión** está al final del menú (en el celular, tras el botón ☰). Después de varios intentos fallidos hay que esperar unos minutos.

## Para el operador y el cliente

### Resumen

![Resumen](img/resumen.png)

- Arriba: monitoreos activos, cuántos están en rango, fuera de rango o sin datos.
- Cada tarjeta es una nevera en transporte. Pulsarla abre su detalle.

| Estado | Significa |
|---|---|
| ✓ En rango | La última temperatura está dentro del rango |
| ⚠ Fuera de rango | Está por debajo del mínimo o por encima del máximo |
| Sin datos recientes | Más de 6 minutos sin temperatura |
| Esperando lectura | Recién iniciado |

El operador ve además si el gateway del vehículo está en línea.

### Detalle de un envío

![Detalle de un envío](img/monitoreo.png)

- **Gráfica:** la franja verde es el rango vigente (de fábrica, 2 a 8 °C); los puntos rojos, lecturas fuera de rango. Al pasar el cursor (o con las flechas del teclado) se ve cada lectura. La línea se corta donde faltan datos.
- **Impacto o apertura recientes:** junto a la temperatura sale una nota en rojo durante 5 minutos desde que ocurrió (solo en monitoreos abiertos). El nodo avisa cuando la nevera **se abre**, no cuando se cierra.
- **Periodo:** 1 hora, 6 horas, 24 horas o todo.
- **Eventos:** de 10 en 10, del más reciente al más antiguo, con **Más recientes** y **Más antiguos**. Se filtran por Todos, Alertas, Temperatura, Aperturas, Impactos o Errores.
- **Descargar CSV:** abre en Excel con la configuración de Colombia; el de los eventos respeta el filtro elegido.

### Alertas e historial

![Alertas](img/alertas.png)

Se filtran por envío, tipo y fechas, y van de 15 en 15 con **Más recientes** y **Más antiguos**. La descarga en CSV respeta los filtros (incluye todas las páginas).

| Evento | Cuándo se registra |
|---|---|
| Temperatura | Cada 30 segundos; es alerta si está fuera de rango |
| Apertura | Cada vez que se abre la tapa |
| Impacto | Desde 5 g, con la intensidad máxima |
| Error de sensor | Cuando un sensor deja de responder |

«Hora estimada» u «hora de llegada» indican que el nodo no tenía la hora exacta al medir.

![Historial](img/historial.png)

### Alertas por correo

Si la cuenta del cliente tiene un correo, recibe un aviso la **primera vez** que aparece cada tipo de alerta en cada monitoreo (como mucho cuatro por monitoreo), con el dato, la hora, el pedido, la nevera y un enlace al envío. Las siguientes alertas se consultan en la web. El correo lo pone el operador al crear o editar la cuenta.

### En el celular

<img src="img/celular.png" alt="La web en un celular" width="300">

## Solo para el operador

### Preparar un envío

1. **Nodos y neveras:** registrar el nodo (con su MAC Bluetooth, asignado a un gateway) y la nevera.
2. **Clientes:** crear la cuenta, con su correo si debe recibir alertas. Con **Generar** se obtiene una contraseña; entregarla en ese momento, porque no se vuelve a mostrar.
3. **Envíos:** registrar el pedido y **Iniciar monitoreo** eligiendo nevera y nodo libres.
4. Al entregar, **Finalizar**. El historial queda disponible.

Iniciar o finalizar no envía nada al nodo: mide siempre, y cada dato se asigna al envío según la hora en que se midió. Por eso los datos que lleguen tarde (por falta de señal) se asignan igualmente al envío correcto.

![Envíos](img/envios.png)

### Nodos y neveras

![Nodos y neveras](img/equipos.png)

- El **nodo** es el aparato con sensores; la **nevera**, donde viaja. Se eligen juntos al iniciar el monitoreo, así un nodo puede pasar de una nevera a otra.
- Cada gateway atiende hasta **8 nodos** activos. Al cambiar la asignación, el gateway recibe la lista nueva solo.
- Un nodo en monitoreo no se puede desactivar: primero hay que finalizar.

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

### Clientes

![Clientes](img/clientes.png)

- **Editar datos:** nombre y correo para alertas (dejarlo vacío para que no reciba).
- **Nueva contraseña** y **Desactivar** cierran sus sesiones al instante.

### Ajustes: rango de temperatura

En **Ajustes** se escribe el mínimo y el máximo, y se guarda. Es el mismo rango para todos los envíos; de fábrica es de **2 a 8 °C**. El valor vigente se ve siempre en el menú.

- Se aplica a las lecturas que lleguen **desde ese momento**; las anteriores conservan su resultado, así que el estado de una nevera cambia con su siguiente lectura.
- No hay que recargar los equipos.

### Cuentas y datos

- La contraseña del operador se cambia en la configuración del servidor (`OPERADOR_CLAVE`) y se aplica al reiniciar.
- La web no borra registros: se desactivan.
- Los correos requieren que el servidor tenga configurado el envío ([despliegue](../deploy/README.md#avisos-por-correo-resend)).
