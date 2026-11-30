#include "bandeja.h"

#include <Arduino.h>
#include <esp_system.h>

#include "ajustes.h"
#include "almacen_littlefs.h"
#include "cola_prioridad.h"
#include "deteccion.h"

namespace {

iot::AlmacenLittleFS almacen;
iot::ColaConPrioridad<iot::Registro> cola(almacen, "/normales", "/alertas",
                                          REGISTROS_POR_SEGMENTO, SEGMENTOS_NORMALES,
                                          SEGMENTOS_ALERTAS);
iot::Reloj reloj;
SemaphoreHandle_t candado;
uint32_t arranque = 0;
uint32_t secuencia = 0;

struct Reservado {
  Reservado() { xSemaphoreTake(candado, portMAX_DELAY); }
  ~Reservado() { xSemaphoreGive(candado); }
};

const char *const NOMBRES[] = {"?", "temperatura", "apertura", "impacto", "error de sensor"};

}  // namespace

bool bandejaIniciar() {
  candado = xSemaphoreCreateMutex();
  do {
    arranque = esp_random();
  } while (arranque == 0);
  if (!almacen.montar() || !cola.abrir()) return false;
  Serial.printf("Cola: %u registros pendientes\n", static_cast<unsigned>(cola.tamano()));
  return true;
}

void emitir(iot::Tipo tipo, float valor, bool saturado, uint32_t haceMs) {
  Reservado reservado;
  uint32_t ms = millis() - haceMs;
  uint32_t hora = reloj.sincronizado() ? reloj.ahora(millis()) - haceMs / 1000 : 0;
  iot::Registro r = {iot::VERSION_REGISTRO,
                     static_cast<uint8_t>(tipo),
                     static_cast<uint8_t>(hora ? iot::SINCRONIZADO : iot::SIN_HORA),
                     static_cast<uint8_t>(saturado),
                     arranque,
                     secuencia + 1,
                     hora,
                     ms,
                     valor};
  if (!iot::registroValido(r)) {
    Serial.printf("Medida fuera de límites, no se guarda: %s %.2f\n", NOMBRES[tipo], valor);
    return;
  }
  uint32_t antes = cola.descartados();
  if (!cola.agregar(r, iot::esAlerta(r.tipo, r.valor))) {
    Serial.println("ERROR: no se pudo guardar en flash; se pierde la medida");
    return;
  }
  secuencia++;
  Serial.printf("%s %.2f%s (pendientes: %u)\n", NOMBRES[tipo], valor, saturado ? " saturado" : "",
                static_cast<unsigned>(cola.tamano()));
  if (cola.descartados() != antes) {
    Serial.printf("Cola llena: se descartaron los más viejos (%lu desde el arranque)\n",
                  static_cast<unsigned long>(cola.descartados()));
  }
}

bool pendiente(iot::Registro &r) {
  Reservado reservado;
  // Un registro ilegible bloquearía a los demás: se descarta.
  while (cola.primero(r)) {
    reloj.estimar(r, arranque, millis());
    if (iot::registroValido(r)) return true;
    Serial.println("Registro ilegible en la cola; se descarta");
    if (!cola.sacarSi([](const iot::Registro &) { return true; })) return false;
  }
  return false;
}

void confirmar(const iot::Confirmacion &c) {
  Reservado reservado;
  const uint32_t a = c.arranque, s = c.secuencia;
  if (cola.sacarSi([a, s](const iot::Registro &r) { return r.arranque == a && r.secuencia == s; })) {
    Serial.printf("Entregado %08lx-%08lx (pendientes: %u)\n", static_cast<unsigned long>(a),
                  static_cast<unsigned long>(s), static_cast<unsigned>(cola.tamano()));
  }
}

void ajustarReloj(uint32_t hora) {
  Reservado reservado;
  reloj.ajustar(hora, millis());
}
