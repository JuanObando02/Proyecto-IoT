// Dos colas que se entregan como una sola, en orden de llegada: las alertas van
// aparte para que las lecturas de rutina nunca las desplacen al llenarse.
#pragma once

#include <stdint.h>

#include <functional>

#include "cola.h"

namespace iot {

template <class T>
class ColaConPrioridad {
 public:
  ColaConPrioridad(Almacen &almacen, const char *carpetaNormales, const char *carpetaAlertas,
                   uint32_t porSegmento, uint32_t segmentosNormales, uint32_t segmentosAlertas)
      : normales_(almacen, carpetaNormales, sizeof(Entrada), porSegmento, segmentosNormales),
        alertas_(almacen, carpetaAlertas, sizeof(Entrada), porSegmento, segmentosAlertas) {}

  bool abrir() {
    if (!normales_.abrir() || !alertas_.abrir()) return false;
    // El número de orden sigue desde el mayor que quede guardado.
    siguiente_ = 1;
    for (Cola *cola : {&normales_, &alertas_}) {
      Entrada e;
      if (cola->ultimo(&e) && e.orden >= siguiente_) siguiente_ = e.orden + 1;
    }
    return true;
  }

  bool agregar(const T &dato, bool alerta) {
    Entrada e;
    e.orden = siguiente_;
    e.dato = dato;
    if (!(alerta ? alertas_ : normales_).agregar(&e)) return false;
    siguiente_++;
    return true;
  }

  // El más antiguo de los dos principios.
  bool primero(T &dato) {
    Entrada e;
    if (!elegir(e)) return false;
    dato = e.dato;
    return true;
  }

  // Saca el principio que cumpla la condición. Se usa al confirmar: si mientras
  // tanto se descartó ese registro, no se saca otro en su lugar.
  bool sacarSi(const std::function<bool(const T &)> &es) {
    for (Cola *cola : {&normales_, &alertas_}) {
      Entrada e;
      if (!cola->primero(&e)) continue;
      T dato = e.dato;
      if (es(dato)) return cola->sacar();
    }
    return false;
  }

  size_t tamano() const { return normales_.tamano() + alertas_.tamano(); }
  uint32_t descartados() const { return normales_.descartados() + alertas_.descartados(); }

 private:
  struct __attribute__((packed)) Entrada {
    uint32_t orden;
    T dato;
  };

  Cola *elegir(Entrada &salida) {
    Entrada normal, alerta;
    bool hayNormal = normales_.primero(&normal);
    bool hayAlerta = alertas_.primero(&alerta);
    if (!hayNormal && !hayAlerta) return nullptr;
    bool vaAlerta = hayAlerta && (!hayNormal || alerta.orden < normal.orden);
    salida = vaAlerta ? alerta : normal;
    return vaAlerta ? &alertas_ : &normales_;
  }

  Cola normales_;
  Cola alertas_;
  uint32_t siguiente_ = 1;
};

}  // namespace iot
