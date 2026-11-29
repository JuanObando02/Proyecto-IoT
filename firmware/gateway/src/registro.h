// Registro por HTTPS (docs/PROTOCOLO.md, sección 2).
#pragma once

enum class Registro { SIN_RESPUESTA, PENDIENTE, CAMBIO_PENDIENTE, APROBADO, DESACTIVADO };

// Llamar en cada vuelta: pide el registro cada minuto hasta que lo aprueben.
void registroAtender();
Registro registroEstado();
// El broker rechazó la conexión: hay que volver a preguntar.
void registroRevisar();
