// Cómo se convierten las medidas del nodo en eventos. Sin nada de la placa, para
// poder probarlo en el computador.
#pragma once

#include <math.h>
#include <stdint.h>

#include "protocolo.h"

namespace iot {

// Ha pasado `ms` desde `antes`, aunque el contador de milisegundos dé la vuelta.
inline bool pasaron(uint32_t ahora, uint32_t antes, uint32_t ms) {
  return static_cast<uint32_t>(ahora - antes) >= ms;
}

// Apertura de la tapa por distancia, con histéresis: hacen falta varias lecturas
// seguidas para abrir, y volver por debajo del cierre para contar otra.
class DetectorTapa {
 public:
  DetectorTapa(float abreCm, float cierraCm, uint8_t seguidas = 3)
      : abre_(abreCm), cierra_(cierraCm), necesarias_(seguidas) {}

  // `true` justo cuando se detecta una apertura.
  bool muestra(float cm) {
    bool cambia = isfinite(cm) && cm > 0 && (abierta_ ? cm <= cierra_ : cm >= abre_);
    if (!cambia) {
      cuenta_ = 0;
      return false;
    }
    if (++cuenta_ < necesarias_) return false;
    cuenta_ = 0;
    abierta_ = !abierta_;
    return abierta_;
  }

 private:
  float abre_, cierra_;
  uint8_t necesarias_;
  uint8_t cuenta_ = 0;
  bool abierta_ = false;
};

struct Golpe {
  float g;
  bool saturado;
};

// Un golpe empieza al llegar al umbral; se informa su pico, medido durante una
// ventana corta, y no se cuenta otro hasta que vuelva la calma.
class DetectorGolpe {
 public:
  bool muestra(float g, bool saturado, uint32_t ms, Golpe &golpe) {
    if (estado_ == ESPERANDO && g < CALMA_G && pasaron(ms, inicio_, DESCANSO_MS)) {
      estado_ = ARMADO;
    }
    if (estado_ == ARMADO && g >= IMPACTO_UMBRAL_G) {
      estado_ = MIDIENDO;
      inicio_ = ms;
      pico_ = {g, saturado};
    }
    if (estado_ != MIDIENDO) return false;
    if (g > pico_.g) pico_.g = g;
    pico_.saturado = pico_.saturado || saturado;
    if (!pasaron(ms, inicio_, VENTANA_MS)) return false;
    estado_ = ESPERANDO;
    golpe = pico_;
    // El protocolo admite hasta 28 g (los tres ejes al límite dan 27,7).
    if (golpe.g > 28) golpe.g = 28;
    return true;
  }

 private:
  static constexpr float CALMA_G = 2.0f;
  static constexpr uint32_t VENTANA_MS = 100;
  static constexpr uint32_t DESCANSO_MS = 400;

  enum { ARMADO, MIDIENDO, ESPERANDO } estado_ = ARMADO;
  uint32_t inicio_ = 0;
  Golpe pico_{};
};

// Un sensor se da por averiado tras varios fallos seguidos, y se avisa como
// mucho una vez cada cierto tiempo para no llenar la cola.
class DetectorFalla {
 public:
  DetectorFalla(uint8_t seguidos, uint32_t repetirMs) : necesarios_(seguidos), repetir_(repetirMs) {}

  // `true` cuando hay que emitir el evento de error.
  bool fallo(uint32_t ms) {
    if (cuenta_ < necesarios_) cuenta_++;
    if (cuenta_ < necesarios_ || (avisado_ && !pasaron(ms, ultimo_, repetir_))) return false;
    avisado_ = true;
    ultimo_ = ms;
    return true;
  }

  void correcto() { cuenta_ = 0; }

 private:
  uint8_t necesarios_;
  uint32_t repetir_;
  uint8_t cuenta_ = 0;
  bool avisado_ = false;
  uint32_t ultimo_ = 0;
};

// El nodo no tiene reloj propio: usa el que le escribe el gateway.
class Reloj {
 public:
  bool ajustar(uint32_t hora, uint32_t ms) {
    if (!horaValida(hora)) return false;
    hora_ = hora;
    ms_ = ms;
    return true;
  }

  bool sincronizado() const { return hora_ != 0; }

  uint32_t ahora(uint32_t ms) const {
    return sincronizado() ? hora_ + static_cast<uint32_t>(ms - ms_) / 1000 : 0;
  }

  // Pone la hora a un registro medido sin ella en este mismo arranque, restando
  // su antigüedad. De arranques anteriores no se puede saber.
  void estimar(Registro &r, uint32_t arranqueActual, uint32_t ms) const {
    if (r.calidad != SIN_HORA || r.arranque != arranqueActual || !sincronizado()) return;
    uint32_t antiguedad = static_cast<uint32_t>(ms - r.ms) / 1000;
    uint32_t hora = ahora(ms);
    if (hora <= antiguedad || !horaValida(hora - antiguedad)) return;
    r.hora = hora - antiguedad;
    r.calidad = ESTIMADO;
  }

 private:
  uint32_t hora_ = 0;
  uint32_t ms_ = 0;
};

}  // namespace iot
