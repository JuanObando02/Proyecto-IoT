// Los registros del nodo: se guardan en flash al medirlos y salen cuando el
// gateway confirma. La usan a la vez el bucle principal y el BLE.
#pragma once

#include "protocolo.h"

bool bandejaIniciar();

// Crea y guarda un registro con la hora que se conozca.
void emitir(iot::Tipo tipo, float valor, bool saturado = false, uint32_t haceMs = 0);

// El más antiguo sin confirmar, con la hora estimada si hace falta.
bool pendiente(iot::Registro &r);

void confirmar(const iot::Confirmacion &c);

// Hora que escribe el gateway al conectarse.
void ajustarReloj(uint32_t hora);
