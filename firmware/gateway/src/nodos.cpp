#include "nodos.h"

#include <Arduino.h>
#include <ArduinoJson.h>
#include <Preferences.h>

namespace {

ListaDeNodos lista = {};
SemaphoreHandle_t candado = nullptr;

bool interpretar(const char *json, ListaDeNodos &salida) {
  salida = {};
  if (json[0] == '\0') return true;
  JsonDocument doc;
  if (deserializeJson(doc, json) || doc["v"] != 1 || !doc["nodos"].is<JsonArray>()) return false;
  for (JsonObject n : doc["nodos"].as<JsonArray>()) {
    if (salida.cuantos >= iot::MAXIMO_NODOS) return false;
    Nodo &nodo = salida.nodos[salida.cuantos];
    const char *codigo = n["codigo"] | "";
    if (!iot::macDesdeTexto(n["mac"] | "", nodo.mac) || codigo[0] == '\0' ||
        strlcpy(nodo.codigo, codigo, sizeof nodo.codigo) >= sizeof nodo.codigo) {
      return false;
    }
    salida.cuantos++;
  }
  return true;
}

void imprimir() {
  Serial.printf("Nodos asignados: %u\n", static_cast<unsigned>(lista.cuantos));
  for (size_t i = 0; i < lista.cuantos; i++) {
    char mac[iot::LARGO_MAC];
    iot::macATexto(lista.nodos[i].mac, mac);
    Serial.printf("  %s  %s\n", mac, lista.nodos[i].codigo);
  }
}

}  // namespace

void nodosIniciar() {
  candado = xSemaphoreCreateMutex();
  Preferences nvs;
  nvs.begin("gateway", true);
  String guardada = nvs.isKey("config") ? nvs.getString("config") : String();
  nvs.end();
  if (!interpretar(guardada.c_str(), lista)) lista = {};
  imprimir();
}

bool nodosAplicar(const char *json) {
  ListaDeNodos nueva;
  if (!interpretar(json, nueva)) {
    Serial.println("Configuración no válida; se conserva la anterior");
    return false;
  }
  xSemaphoreTake(candado, portMAX_DELAY);
  lista = nueva;
  xSemaphoreGive(candado);

  Preferences nvs;
  nvs.begin("gateway", false);
  // La misma configuración llega en cada conexión: no se reescribe la flash.
  if (!nvs.isKey("config") || nvs.getString("config") != json) nvs.putString("config", json);
  nvs.end();
  imprimir();
  return true;
}

ListaDeNodos nodosActuales() {
  xSemaphoreTake(candado, portMAX_DELAY);
  ListaDeNodos copia = lista;
  xSemaphoreGive(candado);
  return copia;
}
