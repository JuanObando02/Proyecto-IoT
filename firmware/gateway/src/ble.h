// Cliente BLE: visita los nodos asignados, les da la hora y recoge sus registros.
#pragma once

#include <stddef.h>
#include <stdint.h>

#include "mensajes.h"

// Arranca la tarea de Bluetooth, aparte de la red para que no se estorben.
void bleIniciar();

// Nodos asignados que no se pudieron atender desde la llamada anterior.
size_t bleNoVistos(uint8_t macs[iot::MAXIMO_NODOS][6]);
