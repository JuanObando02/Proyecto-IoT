// Conexiones, tiempos y umbrales del nodo. El rango de temperatura y el umbral
// de impacto son del protocolo (firmware/comun).
#pragma once

#include <stdint.h>

// --- Conexiones ---
constexpr int PIN_DHT = 4;
constexpr int PIN_SDA = 21;
constexpr int PIN_SCL = 22;
constexpr int PIN_TRIG = 26;
constexpr int PIN_ECHO = 27;  // directo con el sensor a 3,3 V; a 5 V necesita divisor
constexpr uint8_t DIRECCION_MPU = 0x68;

// --- Tapa (por calibrar con la nevera real) ---
constexpr float ABRE_CM = 15.0f;
constexpr float CIERRA_CM = 10.0f;

// --- Tiempos ---
constexpr uint32_t CADA_TEMPERATURA_MS = 120000;
constexpr uint32_t PRIMERA_TEMPERATURA_MS = 2500;  // el DHT22 tarda en arrancar
constexpr uint32_t CADA_DISTANCIA_MS = 150;
constexpr uint32_t CADA_ACELEROMETRO_MS = 20;
// Un sensor averiado se avisa al detectarlo y luego como mucho cada tanto.
constexpr uint32_t REPETIR_ERROR_MS = 10UL * 60 * 1000;

// --- Cola en flash: segmentos de 64 registros ---
constexpr uint32_t REGISTROS_POR_SEGMENTO = 64;
// 6400 lecturas normales: unos 8 días sin gateway.
constexpr uint32_t SEGMENTOS_NORMALES = 100;
// 1280 alertas, que las lecturas normales nunca desplazan.
constexpr uint32_t SEGMENTOS_ALERTAS = 20;
