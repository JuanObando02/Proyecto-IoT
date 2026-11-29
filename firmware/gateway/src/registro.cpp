#include "registro.h"

#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>

#include "ajustes.h"
#include "deteccion.h"
#include "hora.h"
#include "identidad.h"
#include "raiz.h"

namespace {

Registro estado = Registro::SIN_RESPUESTA;
bool intentado = false;
uint32_t ultimoIntento = 0;

void pedir() {
  WiFiClientSecure tls;
  tls.setCACert(RAIZ_LETSENCRYPT);
  tls.setHandshakeTimeout(15);
  HTTPClient http;
  http.setConnectTimeout(10000);
  http.setTimeout(15000);
  if (!http.begin(tls, URL_REGISTRO)) {
    Serial.println("Registro: URL_REGISTRO no es válida");
    return;
  }
  http.addHeader("Content-Type", "application/json");

  JsonDocument pedido;
  pedido["mac"] = identidadMac();
  pedido["clave"] = identidadClave();
  pedido["firmware"] = VERSION_FIRMWARE;
  String cuerpo;
  serializeJson(pedido, cuerpo);

  int codigo = http.POST(cuerpo);
  if (codigo <= 0) {
    Serial.printf("Registro: sin conexión (%s)\n", HTTPClient::errorToString(codigo).c_str());
    http.end();
    return;
  }
  JsonDocument respuesta;
  deserializeJson(respuesta, http.getString());
  http.end();
  const char *texto = respuesta["estado"] | "";

  if (codigo == 200 && strcmp(texto, "aprobado") == 0) {
    estado = Registro::APROBADO;
    Serial.println("Registro: aprobado");
  } else if (codigo == 202 && strcmp(texto, "cambio_pendiente") == 0) {
    estado = Registro::CAMBIO_PENDIENTE;
    Serial.printf("Registro: la clave cambió; apruébala en la web (huella %s)\n",
                  identidadHuella());
  } else if (codigo == 202) {
    estado = Registro::PENDIENTE;
    Serial.printf("Registro: pendiente. Apruébalo en la web: %s, huella %s\n", identidadMac(),
                  identidadHuella());
  } else if (codigo == 403) {
    estado = Registro::DESACTIVADO;
    Serial.println("Registro: desactivado en la web. Reinicia cuando lo reactiven.");
  } else {
    Serial.printf("Registro: respuesta %d %s\n", codigo, respuesta["error"] | "");
  }
}

}  // namespace

void registroAtender() {
  if (estado == Registro::APROBADO || estado == Registro::DESACTIVADO) return;
  // Sin hora no se puede validar el certificado, y la clave no se envía a ciegas.
  if (WiFi.status() != WL_CONNECTED || horaActual() == 0) return;
  if (intentado && !iot::pasaron(millis(), ultimoIntento, REINTENTO_REGISTRO_MS)) return;
  intentado = true;
  ultimoIntento = millis();
  pedir();
}

Registro registroEstado() { return estado; }

void registroRevisar() {
  if (estado == Registro::APROBADO) estado = Registro::SIN_RESPUESTA;
}
