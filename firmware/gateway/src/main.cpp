// Gateway del vehículo: recoge los registros de sus nodos por Bluetooth, los
// guarda en flash y los entrega al backend por MQTT con TLS. Uso: README.md.
#include <Arduino.h>
#include <ArduinoJson.h>
#include <WiFi.h>

#include "ajustes.h"
#include "bandeja.h"
#include "ble.h"
#include "deteccion.h"
#include "enlace.h"
#include "entrega.h"
#include "hora.h"
#include "identidad.h"
#include "mensajes.h"
#include "nodos.h"
#include "registro.h"

// El bucle hace el saludo TLS del registro y escribe en flash.
SET_LOOP_TASK_STACK_SIZE(12 * 1024);

namespace {

iot::Turno turno(ESPERA_RESPUESTA_MS);

void atenderWifi() {
  static uint32_t ultimo = 0;
  static bool conectado = false;
  bool ahora = WiFi.status() == WL_CONNECTED;
  if (ahora != conectado) {
    conectado = ahora;
    if (ahora) {
      Serial.printf("WiFi: conectado, IP %s, %d dBm\n", WiFi.localIP().toString().c_str(),
                    WiFi.RSSI());
    } else {
      Serial.println("WiFi: sin conexión");
    }
  }
  if (!ahora && iot::pasaron(millis(), ultimo, REINTENTO_WIFI_MS)) {
    ultimo = millis();
    WiFi.reconnect();
  }
}

// El broker solo admite gateways aprobados: primero el registro.
void atenderEnlace() {
  if (enlaceFueRechazado()) {
    enlaceParar();
    registroRevisar();
  }
  if (registroEstado() == Registro::APROBADO && WiFi.status() == WL_CONNECTED && horaActual()) {
    enlaceArrancar();
  }
}

void publicarEstado() {
  uint8_t noVistos[iot::MAXIMO_NODOS][6];
  size_t cuantos = bleNoVistos(noVistos);
  iot::EstadoGateway estado = {VERSION_FIRMWARE,
                               static_cast<uint32_t>(millis() / 1000),
                               WiFi.RSSI(),
                               static_cast<uint32_t>(bandejaPendientes()),
                               ESP.getFreeHeap(),
                               horaFuente(),
                               noVistos,
                               cuantos};
  char json[512];
  if (iot::estadoAJson(estado, json, sizeof json)) enlacePublicarEstado(json);
}

// El backend responde cuando ya lo guardó (o rechazó): solo entonces se borra.
void atenderRespuesta(const char *json) {
  JsonDocument doc;
  if (deserializeJson(doc, json) || doc["v"] != 1) return;
  const char *id = doc["id"] | "";
  const char *resultado = doc["resultado"] | "";
  bool rechazado = strcmp(resultado, "rechazado") == 0;
  if (!rechazado && strcmp(resultado, "guardado") != 0) return;
  if (!bandejaEntregar(id)) return;
  turno.liberar();
  if (rechazado) {
    Serial.printf("Rechazado %s: %s (queda en la web, en «Sin procesar»)\n", id,
                  doc["motivo"] | "?");
  }
}

void atenderMensajes() {
  Entrante mensaje;
  while (enlaceRecibir(mensaje)) {
    if (mensaje.esConfig) {
      nodosAplicar(mensaje.datos);
    } else {
      atenderRespuesta(mensaje.datos);
    }
    enlaceLiberar(mensaje);
  }
}

// Publica la lectura más antigua, de una en una.
void enviar() {
  if (!enlaceListo()) {
    turno.liberar();
    return;
  }
  if (turno.esperando(millis())) return;
  iot::Lectura lectura;
  if (!bandejaPrimera(lectura)) return;
  char json[256];
  if (!iot::eventoAJson(lectura, json, sizeof json)) {
    char id[iot::LARGO_ID];
    iot::idDeLectura(lectura, id);
    Serial.printf("Lectura ilegible en la cola, se descarta: %s\n", id);
    bandejaEntregar(id);
    return;
  }
  if (enlacePublicarEvento(json)) turno.publicado(millis());
}

// La memoria es lo más justo con WiFi, TLS y Bluetooth a la vez.
void diagnostico() {
  Serial.printf("Memoria libre %u (mínima %u, bloque mayor %u) · cola %u · hora %s · %s\n",
                ESP.getFreeHeap(), ESP.getMinFreeHeap(), ESP.getMaxAllocHeap(),
                static_cast<unsigned>(bandejaPendientes()), horaFuente(),
                enlaceListo() ? "en línea" : "sin conexión");
}

}  // namespace

void setup() {
  Serial.begin(115200);
  Serial.println("\nGateway de cadena de frío");
#ifdef SIN_SECRETOS
  Serial.println("FALTA include/secrets.h: copia secrets.h.example y complétalo.");
#endif
  horaIniciar();
  // El modo de ahorro del WiFi se deja activo: el Bluetooth lo necesita.
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_CLAVE);
  identidadIniciar();
  nodosIniciar();
  while (!bandejaIniciar()) {
    Serial.println("ERROR: no se pudo preparar la flash; se reintenta");
    delay(5000);
  }
  enlaceIniciar();
  bleIniciar();
}

void loop() {
  atenderWifi();
  horaAtender();
  registroAtender();
  atenderEnlace();
  atenderMensajes();
  enviar();

  static uint32_t ultimoDiagnostico = 0;
  if (iot::pasaron(millis(), ultimoDiagnostico, CADA_DIAGNOSTICO_MS)) {
    ultimoDiagnostico = millis();
    diagnostico();
  }

  static uint32_t ultimoEstado = 0;
  if (enlaceRecienConectado() ||
      (enlaceListo() && iot::pasaron(millis(), ultimoEstado, CADA_ESTADO_MS))) {
    ultimoEstado = millis();
    publicarEstado();
  }
  delay(20);
}
