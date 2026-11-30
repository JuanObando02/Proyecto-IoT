// Hora del gateway: DS3231 al arrancar y NTP cuando haya red, que a su vez
// ajusta el DS3231. Tomado del receptor del proyecto anterior.
#pragma once

#include <stdint.h>

// Carga la hora del DS3231 y deja NTP pidiéndose en segundo plano.
void horaIniciar();
// Llamar en cada vuelta: escribe el DS3231 cuando NTP acaba de sincronizar.
void horaAtender();
// Unix UTC, o 0 si no se conoce.
uint32_t horaActual();
// «ntp», «rtc» o «ninguna».
const char *horaFuente();
