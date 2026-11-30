#include "bandeja.h"

#include <Arduino.h>

#include "ajustes.h"
#include "almacen_littlefs.h"
#include "cola_prioridad.h"

namespace {

iot::AlmacenLittleFS almacen;
iot::ColaConPrioridad<iot::Lectura> cola(almacen, "/normales", "/alertas",
                                         REGISTROS_POR_SEGMENTO, SEGMENTOS_NORMALES,
                                         SEGMENTOS_ALERTAS);
SemaphoreHandle_t candado = nullptr;
bool lista = false;

struct Reservado {
  Reservado() { xSemaphoreTake(candado, portMAX_DELAY); }
  ~Reservado() { xSemaphoreGive(candado); }
};

}  // namespace

bool bandejaIniciar() {
  if (candado == nullptr) candado = xSemaphoreCreateMutex();
  lista = almacen.montar() && cola.abrir();
  if (lista) Serial.printf("Cola: %u lecturas pendientes\n", static_cast<unsigned>(cola.tamano()));
  return lista;
}

bool bandejaGuardar(const iot::Lectura &lectura) {
  if (!lista) return false;
  Reservado reservado;
  uint32_t antes = cola.descartados();
  bool guardada =
      cola.agregar(lectura, iot::esAlerta(lectura.registro.tipo, lectura.registro.valor));
  if (cola.descartados() != antes) {
    Serial.printf("Cola llena: se descartaron las más viejas (%lu desde el arranque)\n",
                  static_cast<unsigned long>(cola.descartados()));
  }
  return guardada;
}

bool bandejaPrimera(iot::Lectura &lectura) {
  if (!lista) return false;
  Reservado reservado;
  return cola.primero(lectura);
}

bool bandejaEntregar(const char *id) {
  if (!lista) return false;
  Reservado reservado;
  return cola.sacarSi([id](const iot::Lectura &l) {
    char propio[iot::LARGO_ID];
    iot::idDeLectura(l, propio);
    return strcmp(propio, id) == 0;
  });
}

size_t bandejaPendientes() {
  if (!lista) return 0;
  Reservado reservado;
  return cola.tamano();
}
