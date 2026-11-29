// Cifrado opcional del enlace entre nodo y gateway. Se activa creando
// «clave_ble.h» junto a este archivo (no se sube a git) y compilando los dos:
//
//   #define CLAVE_BLE 482915   // 6 dígitos, la misma en todos
//
// Ver README.md de esta carpeta, con sus limitaciones.
#pragma once

#if __has_include("clave_ble.h")
#include "clave_ble.h"
#endif

#ifdef CLAVE_BLE
static_assert(CLAVE_BLE >= 0 && CLAVE_BLE <= 999999, "CLAVE_BLE debe tener hasta 6 dígitos");
#endif
