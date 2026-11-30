#include "cola.h"

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <vector>

namespace iot {

Cola::Cola(Almacen &almacen, const char *carpeta, size_t tamRegistro, uint32_t porSegmento,
           uint32_t maxSegmentos)
    : almacen_(almacen), tam_(tamRegistro), porSegmento_(porSegmento), maxSegmentos_(maxSegmentos) {
  snprintf(carpeta_, sizeof carpeta_, "%s", carpeta);
}

void Cola::ruta(uint32_t numero, char *destino, size_t largo) const {
  snprintf(destino, largo, "%s/%08lu.bin", carpeta_, static_cast<unsigned long>(numero));
}

// Solo cuentan los registros completos.
uint32_t Cola::registrosDe(uint32_t numero) const {
  char archivo[48];
  ruta(numero, archivo, sizeof archivo);
  long bytes = almacen_.tamano(archivo);
  return bytes > 0 ? static_cast<uint32_t>(bytes / tam_) : 0;
}

// Incluye el tamaño del registro: si cambia el formato, la cola vieja no sirve.
uint32_t Cola::magia() const { return 0xC01A0000u | static_cast<uint32_t>(tam_); }

void Cola::rutaIndice(char *destino, size_t largo) const {
  snprintf(destino, largo, "%s/indice", carpeta_);
}

void Cola::borrarIndice() {
  char archivo[48];
  rutaIndice(archivo, sizeof archivo);
  if (almacen_.existe(archivo)) almacen_.borrar(archivo);
}

void Cola::guardarIndice() {
  char archivo[48];
  rutaIndice(archivo, sizeof archivo);
  Indice indice = {magia(), primero_, consumidos_};
  almacen_.reemplazar(archivo, &indice, sizeof indice);
}

void Cola::quitarPrimero() {
  char archivo[48];
  ruta(primero_, archivo, sizeof archivo);
  almacen_.borrar(archivo);
  consumidos_ = 0;
  if (primero_ == ultimoSegmento_) {
    primero_ = ultimoSegmento_ = 0;
    enUltimo_ = 0;
    return;
  }
  do {
    primero_++;
    ruta(primero_, archivo, sizeof archivo);
  } while (primero_ < ultimoSegmento_ && !almacen_.existe(archivo));
}

// Quita los segmentos del principio que ya no tengan nada que entregar.
void Cola::descartarAgotados() {
  while (primero_ != 0 && consumidos_ >= registrosDe(primero_)) {
    // El último segmento todavía puede recibir registros.
    if (primero_ == ultimoSegmento_ && consumidos_ == 0 && enUltimo_ == 0) return;
    quitarPrimero();
  }
}

void Cola::vaciar() {
  std::vector<std::vector<char>> nombres;
  almacen_.listar(carpeta_, [&](const char *nombre) {
    nombres.emplace_back(nombre, nombre + strlen(nombre) + 1);
  });
  // Se borra después de recorrer: hacerlo durante el recorrido no es seguro.
  for (const auto &nombre : nombres) {
    char archivo[64];
    snprintf(archivo, sizeof archivo, "%s/%s", carpeta_, nombre.data());
    almacen_.borrar(archivo);
  }
}

bool Cola::abrir() {
  primero_ = ultimoSegmento_ = consumidos_ = enUltimo_ = 0;
  total_ = 0;
  if (!almacen_.crearCarpeta(carpeta_)) return false;

  char archivo[48];
  rutaIndice(archivo, sizeof archivo);
  Indice indice{};
  bool hayIndice = almacen_.tamano(archivo) == static_cast<long>(sizeof indice) &&
                   almacen_.leer(archivo, 0, &indice, sizeof indice);
  if (hayIndice && indice.magia != magia()) {
    vaciar();
    hayIndice = false;
  }

  almacen_.listar(carpeta_, [&](const char *nombre) {
    // «00000123.bin»
    if (strlen(nombre) != 12 || strcmp(nombre + 8, ".bin") != 0 ||
        !isdigit(static_cast<unsigned char>(nombre[0]))) {
      return;
    }
    uint32_t numero = strtoul(nombre, nullptr, 10);
    if (numero == 0) return;
    if (primero_ == 0 || numero < primero_) primero_ = numero;
    if (numero > ultimoSegmento_) ultimoSegmento_ = numero;
  });
  if (primero_ == 0) return true;

  for (uint32_t n = primero_; n <= ultimoSegmento_; n++) total_ += registrosDe(n);

  ruta(ultimoSegmento_, archivo, sizeof archivo);
  long bytes = almacen_.tamano(archivo);
  // Detrás de un registro a medias no se puede escribir: quedarían corridos.
  enUltimo_ = bytes % static_cast<long>(tam_) ? porSegmento_ : registrosDe(ultimoSegmento_);

  if (hayIndice && indice.segmento == primero_) {
    consumidos_ = indice.consumidos;
    uint32_t hay = registrosDe(primero_);
    if (consumidos_ > hay) consumidos_ = hay;
    total_ -= consumidos_;
  }
  // Un reinicio justo antes de borrar un segmento ya entregado.
  while (primero_ != 0 && consumidos_ >= registrosDe(primero_)) quitarPrimero();
  guardarIndice();
  return true;
}

bool Cola::agregar(const void *registro) {
  if (ultimoSegmento_ == 0 || enUltimo_ >= porSegmento_) {
    if (ultimoSegmento_ != 0 && ultimoSegmento_ - primero_ + 1 >= maxSegmentos_) {
      uint32_t perdidos = registrosDe(primero_) - consumidos_;
      descartados_ += perdidos;
      total_ -= perdidos;
      quitarPrimero();
      guardarIndice();
    }
    ultimoSegmento_ = ultimoSegmento_ == 0 ? 1 : ultimoSegmento_ + 1;
    enUltimo_ = 0;
    if (primero_ == 0) {
      primero_ = ultimoSegmento_;
      consumidos_ = 0;
      // La numeración puede repetirse tras vaciarse: un índice viejo que no se
      // lograra sobrescribir haría saltar registros nuevos.
      borrarIndice();
      guardarIndice();
    }
  }

  char archivo[48];
  ruta(ultimoSegmento_, archivo, sizeof archivo);
  if (!almacen_.agregar(archivo, registro, tam_)) {
    // Puede haber quedado a medias: el siguiente va en un segmento nuevo.
    enUltimo_ = porSegmento_;
    return false;
  }
  enUltimo_++;
  total_++;
  return true;
}

bool Cola::primero(void *registro) {
  if (total_ == 0) return false;
  descartarAgotados();
  char archivo[48];
  ruta(primero_, archivo, sizeof archivo);
  return almacen_.leer(archivo, consumidos_ * tam_, registro, tam_);
}

bool Cola::ultimo(void *registro) {
  if (total_ == 0) return false;
  // El último segmento puede estar vacío si se cortó la energía al estrenarlo.
  for (uint32_t n = ultimoSegmento_; n >= primero_ && n != 0; n--) {
    uint32_t hay = registrosDe(n);
    if (hay == 0) continue;
    char archivo[48];
    ruta(n, archivo, sizeof archivo);
    return almacen_.leer(archivo, (hay - 1) * tam_, registro, tam_);
  }
  return false;
}

bool Cola::sacar() {
  if (total_ == 0) return false;
  descartarAgotados();
  consumidos_++;
  total_--;
  if (consumidos_ >= registrosDe(primero_)) quitarPrimero();
  guardarIndice();
  return true;
}

}  // namespace iot
