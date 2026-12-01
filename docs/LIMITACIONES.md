# Limitaciones conocidas

Es un prototipo académico. Esto es lo que **no** hace o no está comprobado.

## Pruebas en las placas

Las pruebas principales se hicieron el 30 de noviembre de 2026 ([matriz](PRUEBAS.md)). Son observaciones del equipo, sin mediciones anotadas. Falta:

- la memoria del gateway durante 12 horas, con WiFi, TLS y Bluetooth a la vez;
- llenar las colas en las placas, usar dos nodos y activar el cifrado Bluetooth;
- confirmar el funcionamiento sin internet con el reloj DS3231.

**Alcance Bluetooth:** la placa usada como nodo no tiene antena propia. Con la antena improvisada, la señal es débil y las conexiones fallan a ratos; nada se pierde, pero los datos pueden llegar con retraso. Se resolvería con una antena de 2,4 GHz adecuada.

## Alcance

- No hay localización GPS.
- No controla la refrigeración ni valida el estado químico de los reactivos.
- Además de verse en la web, las alertas pueden llegar por correo al cliente, pero solo la primera de cada tipo en cada monitoreo, sin verificar la dirección ni reenviar si el servicio falla y no hay más alertas.
- El operador no recibe correos; solo los clientes. El envío depende de un servicio externo (Resend), con un cupo de 100 correos al día en el plan gratuito.
- El rango de temperatura (de fábrica 2 a 8 °C) se cambia en la web, pero es **uno solo para todos los envíos**. Al cambiarlo, las lecturas anteriores conservan su resultado. Las placas siguen usando 2 a 8 °C para decidir qué conservar primero si se llena la memoria.
- El umbral de impacto (5 g) es fijo en el firmware.
- La web no borra registros: solo los desactiva.
- El gateway se conecta por WiFi; la red móvil se aporta con un teléfono o un router.

## Energía

- No se ha optimizado ni medido el consumo: el nodo está pensado para alimentarse por USB o fuente. Un uso con batería requeriría modos de reposo.

## Mediciones

| Sensor | Limitación |
|---|---|
| DHT22 | Precisión nominal de ±0,5 °C: cerca de 2 y 8 °C puede marcar o no la alerta. Una lectura cada 30 segundos puede no ver cambios muy breves |
| HC-SR04 | Necesita una superficie que refleje bien; la condensación y la inclinación lo afectan. Se alimenta a 3,3 V: el modelo clásico declara 5 V, así que su alcance y estabilidad pueden bajar (por verificar en las pruebas) |
| MPU6050 | El umbral es sobre la aceleración total, incluida la gravedad. Un filtro de 94 Hz atenúa golpes muy cortos |

## Datos

- Con la cola llena se **descarta lo más viejo**; las alertas se guardan aparte. Capacidad aproximada: nodo, 6400 lecturas (unos 2 días) y 1280 alertas; gateway, 17 900 lecturas (unas 18 horas con 8 nodos) y 6400 alertas. *(Criterio aplicado como propuesta; por confirmar.)*
- Los eventos sin hora propia llevan la de llegada al gateway y no se asignan solos a un envío.
- Un mensaje rechazado no se puede reprocesar.
- Al reiniciar el nodo, lo medido sin hora en el arranque anterior no se puede fechar.

## Seguridad

- **Bluetooth:** sin la clave opcional, el enlace no va cifrado y cualquiera cerca podría leer o borrar los registros de un nodo, o ponerle una hora falsa. Con la clave activada (sin probar en placa), la clave es fija y común: quien capture un emparejamiento puede llegar a deducirla.
- **Claves en los equipos:** la clave del gateway y la red WiFi están en la flash sin cifrar; quien tenga la placa puede extraerlas. Si se pierde un gateway, desactivarlo en la web.
- El registro de gateways es público (limitado en frecuencia y en cantidad de pendientes): la protección es la aprobación comparando la huella.
- Hay una sola cuenta de operador, sin segundo factor.
- La raíz de certificados está fija en el firmware (ISRG Root X1, vence en 2035).

## Operación

- Un solo servidor: las copias de seguridad quedan en la misma máquina y hay que sacarlas a mano.
- El broker guarda los mensajes retenidos en memoria; el backend los vuelve a publicar.
- Si se aprueba un cambio de clave sin conexión entre backend y broker y el backend se reinicia antes de recuperarla, el gateway sigue conectado con la clave anterior hasta su siguiente reconexión.
- Probado con un gateway simulado y uno o dos nodos; no se han hecho pruebas de carga con muchos gateways.
- El backend es una sola instancia: los avisos en vivo y el reparto de correos viven en su memoria.
