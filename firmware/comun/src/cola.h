// Cola persistente de registros de tamaño fijo.
//
// Los registros se agregan al final de archivos «segmento» numerados; se lee del
// principio del primero y un índice guarda cuántos de ese ya salieron. Así
// nunca se reescribe en medio de un archivo y el orden se conserva tras
// reiniciar. Tomada del receptor del proyecto anterior.
//
// Ante un corte de energía se puede repetir un registro ya sacado, pero no se
// pierde ninguno que se haya confirmado como guardado.
#pragma once

#include <stddef.h>
#include <stdint.h>

#include "almacen.h"

namespace iot {

class Cola {
 public:
  // Cabe `porSegmento * maxSegmentos` registros. Al llenarse se descarta el
  // segmento más viejo.
  Cola(Almacen &almacen, const char *carpeta, size_t tamRegistro, uint32_t porSegmento,
       uint32_t maxSegmentos);

  // Reconstruye el estado a partir de los archivos.
  bool abrir();
  bool agregar(const void *registro);
  // Copia el más viejo sin sacarlo.
  bool primero(void *registro);
  // Copia el más reciente.
  bool ultimo(void *registro);
  // Saca el más viejo.
  bool sacar();

  size_t tamano() const { return total_; }
  size_t capacidad() const { return static_cast<size_t>(porSegmento_) * maxSegmentos_; }
  // Registros perdidos por falta de espacio desde que se abrió.
  uint32_t descartados() const { return descartados_; }

 private:
  struct Indice {
    uint32_t magia;
    uint32_t segmento;
    uint32_t consumidos;
  };

  void ruta(uint32_t numero, char *destino, size_t largo) const;
  uint32_t registrosDe(uint32_t numero) const;
  uint32_t magia() const;
  void rutaIndice(char *destino, size_t largo) const;
  void guardarIndice();
  void borrarIndice();
  void quitarPrimero();
  void descartarAgotados();
  void vaciar();

  Almacen &almacen_;
  char carpeta_[24];
  size_t tam_;
  uint32_t porSegmento_;
  uint32_t maxSegmentos_;
  uint32_t primero_ = 0;  // 0 = no hay segmentos
  uint32_t ultimoSegmento_ = 0;
  uint32_t consumidos_ = 0;
  uint32_t enUltimo_ = 0;
  size_t total_ = 0;
  uint32_t descartados_ = 0;
};

}  // namespace iot
