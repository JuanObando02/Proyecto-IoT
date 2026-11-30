// El camino de un registro por el gateway: del BLE a la flash y de ahí al
// backend. Reglas: docs/PROTOCOLO.md, secciones 3.2 y 5.
#pragma once

#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "deteccion.h"
#include "mensajes.h"
#include "protocolo.h"

namespace iot {

// Calidad que solo pone el gateway: el nodo no tenía hora y esta es la de
// llegada. No viaja por BLE.
constexpr uint8_t RECEPCION_GATEWAY = 3;

constexpr size_t LARGO_ID = 31;  // `<mac>-<arranque>-<secuencia>` y el nulo

// Lo que guarda el gateway: el registro y de qué nodo vino.
struct __attribute__((packed)) Lectura {
  uint8_t mac[6];
  Registro registro;
};

enum class Recibido {
  VACIO,      // el nodo no tiene nada más
  GUARDAR,    // guardar y, ya guardado, confirmar
  DESCARTAR,  // valores imposibles: confirmar sin guardar
  ILEGIBLE,   // no se entiende: no confirmar
  SIN_HORA,   // ni el nodo ni el gateway saben la hora: que lo conserve
};

// Qué hacer con lo leído del nodo. Con GUARDAR, `salida` queda listo.
inline Recibido interpretarBle(const uint8_t *datos, size_t largo, uint32_t horaGateway,
                               Registro &salida) {
  if (largo == 1 && datos[0] == 0) return Recibido::VACIO;
  if (largo != sizeof salida) return Recibido::ILEGIBLE;
  memcpy(&salida, datos, sizeof salida);
  // Sin estos campos no se sabría ni qué confirmar.
  if (salida.version != VERSION_REGISTRO || salida.arranque == 0 || salida.secuencia == 0) {
    return Recibido::ILEGIBLE;
  }
  if (!registroValido(salida)) return Recibido::DESCARTAR;
  if (salida.calidad == SIN_HORA) {
    if (!horaValida(horaGateway)) return Recibido::SIN_HORA;
    salida.hora = horaGateway;
    salida.calidad = RECEPCION_GATEWAY;
  }
  return Recibido::GUARDAR;
}

inline void idDeLectura(const Lectura &l, char *salida) {
  idDeEvento(salida, LARGO_ID, l.mac, l.registro.arranque, l.registro.secuencia);
}

// El mensaje de `eventos`. `false` si la lectura está dañada o no cabe: no se
// publica nada que el gateway no entienda.
inline bool eventoAJson(const Lectura &l, char *salida, size_t largo) {
  static const char *const TIPOS[] = {"temperatura", "apertura", "impacto", "error_sensor"};
  static const char *const CALIDADES[] = {"sincronizado", "estimado", "recepcion_gateway"};
  Registro r = l.registro;
  if (r.calidad < SINCRONIZADO || r.calidad > RECEPCION_GATEWAY || !horaValida(r.hora) ||
      r.arranque == 0 || r.secuencia == 0 || r.version != VERSION_REGISTRO || r.saturado > 1 ||
      (r.saturado && r.tipo != IMPACTO) || !valorValido(r.tipo, r.valor)) {
    return false;
  }
  char id[LARGO_ID], mac[LARGO_MAC];
  idDeLectura(l, id);
  macATexto(l.mac, mac);
  int n = snprintf(salida, largo,
                   "{\"v\":1,\"id\":\"%s\",\"nodo\":\"%s\",\"tipo\":\"%s\",\"valor\":%.2f,"
                   "\"ts\":%lu,\"calidadReloj\":\"%s\",\"saturado\":%s}",
                   id, mac, TIPOS[r.tipo - 1], static_cast<double>(r.valor),
                   static_cast<unsigned long>(r.hora), CALIDADES[r.calidad - 1],
                   r.saturado ? "true" : "false");
  return n > 0 && static_cast<size_t>(n) < largo;
}

// Un solo evento en vuelo: se repite si no hay respuesta a tiempo.
class Turno {
 public:
  explicit Turno(uint32_t esperaMs) : espera_(esperaMs) {}

  // `true` mientras no toque publicar (ni repetir).
  bool esperando(uint32_t ms) const { return enVuelo_ && !pasaron(ms, desde_, espera_); }
  void publicado(uint32_t ms) {
    enVuelo_ = true;
    desde_ = ms;
  }
  // Llegó la respuesta, o se cayó la conexión.
  void liberar() { enVuelo_ = false; }

 private:
  uint32_t espera_;
  uint32_t desde_ = 0;
  bool enVuelo_ = false;
};

}  // namespace iot
