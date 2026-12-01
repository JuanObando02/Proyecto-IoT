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
// Sin respuesta del backend en este tiempo, el evento se vuelve a publicar.
constexpr uint32_t ESPERA_RESPUESTA_MS = 10000;

// --- Bluetooth ---
constexpr uint32_t ESCANEO_MS = 3000;
constexpr uint32_t PAUSA_ENTRE_ESCANEOS_MS = 2000;
// Registros que se recogen de un nodo antes de pasar al siguiente.
constexpr unsigned MAXIMO_POR_VISITA = 64;

// --- Cola en flash: segmentos de 64 lecturas ---
constexpr uint32_t REGISTROS_POR_SEGMENTO = 64;
// 17 920 lecturas normales: unas 18 horas con 8 nodos sin conexión.
constexpr uint32_t SEGMENTOS_NORMALES = 280;
// 6400 alertas, que las lecturas normales nunca desplazan.
constexpr uint32_t SEGMENTOS_ALERTAS = 100;
