// `Almacen` sobre LittleFS, para la placa.
#pragma once

#ifdef ARDUINO

#include <LittleFS.h>
#include <string.h>

#include "almacen.h"

namespace iot {

class AlmacenLittleFS : public Almacen {
 public:
  // Formatea si está sin formato o dañado: se pierde la cola, pero el equipo
  // sigue sirviendo.
  bool montar() { return LittleFS.begin(true); }

  bool crearCarpeta(const char *ruta) override {
    return LittleFS.exists(ruta) || LittleFS.mkdir(ruta);
  }

  bool existe(const char *ruta) override { return LittleFS.exists(ruta); }

  long tamano(const char *ruta) override {
    if (!LittleFS.exists(ruta)) return -1;
    File f = LittleFS.open(ruta, FILE_READ);
    if (!f) return -1;
    long bytes = f.size();
    f.close();
    return bytes;
  }

  bool leer(const char *ruta, size_t desde, void *destino, size_t largo) override {
    File f = LittleFS.open(ruta, FILE_READ);
    if (!f) return false;
    bool bien = f.seek(desde) && f.read(static_cast<uint8_t *>(destino), largo) == largo;
    f.close();
    return bien;
  }

  bool agregar(const char *ruta, const void *datos, size_t largo) override {
    return escribir(ruta, FILE_APPEND, datos, largo);
  }

  bool reemplazar(const char *ruta, const void *datos, size_t largo) override {
    char temporal[72];
    snprintf(temporal, sizeof temporal, "%s.tmp", ruta);
    return escribir(temporal, FILE_WRITE, datos, largo) && LittleFS.rename(temporal, ruta);
  }

  bool borrar(const char *ruta) override { return LittleFS.remove(ruta); }

  void listar(const char *carpeta, const std::function<void(const char *)> &cada) override {
    File dir = LittleFS.open(carpeta);
    if (!dir || !dir.isDirectory()) return;
    File f;
    while ((f = dir.openNextFile())) {
      const char *nombre = f.name();
      const char *base = strrchr(nombre, '/');
      cada(base ? base + 1 : nombre);
      f.close();
    }
    dir.close();
  }

 private:
  bool escribir(const char *ruta, const char *modo, const void *datos, size_t largo) {
    File f = LittleFS.open(ruta, modo);
    if (!f) return false;
    size_t escritos = f.write(static_cast<const uint8_t *>(datos), largo);
    f.close();
    return escritos == largo;
  }
};

}  // namespace iot

#endif
