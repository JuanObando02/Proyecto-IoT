// MPU6050 a 200 muestras por segundo en ±16 g, leyendo su memoria interna
// (FIFO): así no se pierden golpes mientras se espera a otro sensor o a la flash.
#pragma once

#include <stdint.h>

#include <functional>

constexpr uint32_t MS_ENTRE_MUESTRAS = 5;

bool acelerometroIniciar();

// Entrega las muestras acumuladas, de la más antigua a la más nueva, con su
// aceleración total en g y cuántos milisegundos hace que se tomó. Devuelve
// false si el sensor no responde.
bool acelerometroLeer(const std::function<void(float g, bool saturado, uint32_t hace)> &cada);
