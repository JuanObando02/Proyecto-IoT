// Conexiones y tiempos del gateway. Las claves y direcciones van en secrets.h.
#pragma once

#include <stdint.h>

#if __has_include("secrets.h")
#include "secrets.h"
#else
// Sin secrets.h compila (para el CI), pero no se conectará a nada.
#include "secrets.h.example"
#define SIN_SECRETOS 1
#endif

#define VERSION_FIRMWARE "1.0.0"

// Reloj DS3231.
constexpr int PIN_SDA = 21;
constexpr int PIN_SCL = 22;

constexpr uint32_t REINTENTO_WIFI_MS = 15000;
constexpr uint32_t REINTENTO_REGISTRO_MS = 60000;
constexpr uint32_t CADA_ESTADO_MS = 60000;
constexpr uint32_t CADA_DIAGNOSTICO_MS = 60000;
