// Gateway del vehículo: se registra, se conecta por MQTT con TLS, recibe su
// lista de nodos y publica su estado. Uso: README.md.
#include <Arduino.h>
#include <WiFi.h>

#include "ajustes.h"
#include "deteccion.h"
#include "enlace.h"
#include "hora.h"
#include "identidad.h"
#include "mensajes.h"
#include "nodos.h"
#include "registro.h"

namespace {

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
  iot::EstadoGateway estado = {VERSION_FIRMWARE,
                               static_cast<uint32_t>(millis() / 1000),
                               WiFi.RSSI(),
                               0,
                               ESP.getFreeHeap(),
                               horaFuente(),
                               nullptr,
                               0};
  char json[512];
  if (iot::estadoAJson(estado, json, sizeof json)) enlacePublicarEstado(json);
}

void atenderMensajes() {
  Entrante mensaje;
  while (enlaceRecibir(mensaje)) {
    if (mensaje.esConfig) nodosAplicar(mensaje.datos);
    enlaceLiberar(mensaje);
  }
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
  enlaceIniciar();
}

void loop() {
  atenderWifi();
  horaAtender();
  registroAtender();
  atenderEnlace();
  atenderMensajes();

  static uint32_t ultimoEstado = 0;
  if (enlaceRecienConectado() ||
      (enlaceListo() && iot::pasaron(millis(), ultimoEstado, CADA_ESTADO_MS))) {
    ultimoEstado = millis();
    publicarEstado();
  }
  delay(20);
}
