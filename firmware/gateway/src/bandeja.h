// Las lecturas pendientes de entregar al backend, en flash. La usan la tarea de
// Bluetooth (que guarda) y el bucle principal (que envía).
#pragma once

#include <stddef.h>

#include "entrega.h"

bool bandejaIniciar();
// `true` solo si quedó escrita: entonces se puede confirmar al nodo.
bool bandejaGuardar(const iot::Lectura &lectura);
// La más antigua.
bool bandejaPrimera(iot::Lectura &lectura);
// Saca la primera si tiene ese identificador.
bool bandejaEntregar(const char *id);
size_t bandejaPendientes();
