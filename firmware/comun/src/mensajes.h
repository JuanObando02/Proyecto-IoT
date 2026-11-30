// Textos que el gateway intercambia con el backend (docs/PROTOCOLO.md, sección 3),
// sin nada de la placa para poder compararlos con el contrato.
#pragma once

#include <ctype.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "protocolo.h"

namespace iot {

constexpr size_t LARGO_MAC = 18;  // «AA:BB:CC:DD:EE:FF» y el nulo
constexpr size_t MAXIMO_NODOS = 8;
constexpr size_t MAXIMO_MENSAJE = 2048;

// En mayúsculas con dos puntos, como pide el protocolo.
inline void macATexto(const uint8_t mac[6], char *salida) {
  snprintf(salida, LARGO_MAC, "%02X:%02X:%02X:%02X:%02X:%02X", mac[0], mac[1], mac[2], mac[3],
           mac[4], mac[5]);
}

// Admite mayúsculas o minúsculas.
inline bool macDesdeTexto(const char *texto, uint8_t mac[6]) {
  if (texto == nullptr || strlen(texto) != LARGO_MAC - 1) return false;
  for (int i = 0; i < 6; i++) {
    const char *par = texto + 3 * i;
    if (!isxdigit(static_cast<unsigned char>(par[0])) ||
        !isxdigit(static_cast<unsigned char>(par[1])) || (i < 5 && par[2] != ':')) {
      return false;
    }
    unsigned valor = 0;
    sscanf(par, "%2x", &valor);
    mac[i] = static_cast<uint8_t>(valor);
  }
  return true;
}

struct EstadoGateway {
  const char *firmware;  // hasta 20 caracteres, sin comillas
  uint32_t uptimeS;
  int rssiWifi;
  uint32_t cola;
  uint32_t memoriaLibre;
  const char *hora;  // «ntp», «rtc» o «ninguna»
  const uint8_t (*nodosNoVistos)[6];
  size_t cuantosNoVistos;
};

// `false` si no cabe.
inline bool estadoAJson(const EstadoGateway &e, char *salida, size_t largo) {
  int n = snprintf(salida, largo,
                   "{\"v\":1,\"enLinea\":true,\"firmware\":\"%s\",\"uptimeS\":%lu,"
                   "\"rssiWifi\":%d,\"cola\":%lu,\"memoriaLibre\":%lu,\"hora\":\"%s\","
                   "\"nodosNoVistos\":[",
                   e.firmware, static_cast<unsigned long>(e.uptimeS), e.rssiWifi,
                   static_cast<unsigned long>(e.cola),
                   static_cast<unsigned long>(e.memoriaLibre), e.hora);
  for (size_t i = 0; i < e.cuantosNoVistos && n >= 0 && static_cast<size_t>(n) < largo; i++) {
    char mac[LARGO_MAC];
    macATexto(e.nodosNoVistos[i], mac);
    n += snprintf(salida + n, largo - n, "%s\"%s\"", i ? "," : "", mac);
  }
  if (n < 0 || static_cast<size_t>(n) + 3 > largo) return false;
  strcpy(salida + n, "]}");
  return true;
}

}  // namespace iot
