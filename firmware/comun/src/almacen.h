// Lo que la cola necesita de un sistema de archivos. En la placa es LittleFS; en
// las pruebas, memoria con cortes de energía simulados.
#pragma once

#include <stddef.h>

#include <functional>

namespace iot {

class Almacen {
 public:
  virtual ~Almacen() = default;
  virtual bool crearCarpeta(const char *ruta) = 0;
  virtual bool existe(const char *ruta) = 0;
  // -1 si no existe.
  virtual long tamano(const char *ruta) = 0;
  virtual bool leer(const char *ruta, size_t desde, void *destino, size_t largo) = 0;
  // Añade al final, creando el archivo. Si falla puede quedar escrito a medias.
  virtual bool agregar(const char *ruta, const void *datos, size_t largo) = 0;
  // Reemplaza el contenido: o queda el nuevo o se conserva el anterior.
  virtual bool reemplazar(const char *ruta, const void *datos, size_t largo) = 0;
  virtual bool borrar(const char *ruta) = 0;
  // Entrega el nombre (sin carpeta) de cada archivo.
  virtual void listar(const char *carpeta, const std::function<void(const char *)> &cada) = 0;
};

}  // namespace iot
