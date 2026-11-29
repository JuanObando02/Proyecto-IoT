#include "enlace.h"

#include <Arduino.h>
#include <mqtt_client.h>

#include "ajustes.h"
#include "identidad.h"
#include "mensajes.h"
#include "raiz.h"

namespace {

esp_mqtt_client_handle_t cliente = nullptr;
QueueHandle_t entrantes = nullptr;
bool arrancado = false;
// Los escribe la tarea de esp-mqtt y los lee el bucle principal.
volatile uint8_t suscripciones = 0;
volatile bool rechazado = false;
volatile bool recienConectado = false;

char temaConfig[64], temaRespuesta[64], temaEstado[64], temaEventos[64];
const char DESPEDIDA[] = "{\"v\":1,\"enLinea\":false}";

bool esTema(const esp_mqtt_event_handle_t ev, const char *tema) {
  return ev->topic_len == static_cast<int>(strlen(tema)) &&
         strncmp(ev->topic, tema, ev->topic_len) == 0;
}

// Copia el mensaje para que lo procese el bucle principal.
void recibir(const esp_mqtt_event_handle_t ev) {
  // El búfer es mayor que cualquier mensaje del protocolo: no llegan por partes.
  if (ev->current_data_offset != 0 || ev->data_len != ev->total_data_len ||
      ev->data_len > static_cast<int>(iot::MAXIMO_MENSAJE)) {
    Serial.println("MQTT: mensaje demasiado grande, se ignora");
    return;
  }
  bool esConfig = esTema(ev, temaConfig);
  if (!esConfig && !esTema(ev, temaRespuesta)) return;
  Entrante m = {esConfig, static_cast<size_t>(ev->data_len),
                static_cast<char *>(malloc(ev->data_len + 1))};
  if (m.datos == nullptr) return;
  memcpy(m.datos, ev->data, ev->data_len);
  m.datos[ev->data_len] = '\0';
  // Si la fila está llena se pierde: la respuesta se repite al reintentar.
  if (xQueueSend(entrantes, &m, 0) != pdTRUE) free(m.datos);
}

void alEvento(void *, esp_event_base_t, int32_t id, void *datos) {
  auto *ev = static_cast<esp_mqtt_event_handle_t>(datos);
  switch (id) {
    case MQTT_EVENT_CONNECTED:
      suscripciones = 0;
      esp_mqtt_client_subscribe(cliente, temaConfig, 1);
      esp_mqtt_client_subscribe(cliente, temaRespuesta, 1);
      break;
    case MQTT_EVENT_SUBSCRIBED:
      if (++suscripciones == 2) {
        recienConectado = true;
        Serial.println("MQTT: conectado");
      }
      break;
    case MQTT_EVENT_DISCONNECTED:
      suscripciones = 0;
      Serial.println("MQTT: desconectado");
      break;
    case MQTT_EVENT_DATA:
      recibir(ev);
      break;
    case MQTT_EVENT_ERROR: {
      auto *e = ev->error_handle;
      if (e->error_type == MQTT_ERROR_TYPE_CONNECTION_REFUSED) {
        Serial.printf("MQTT: conexión rechazada (CONNACK %d)\n", e->connect_return_code);
        if (e->connect_return_code == MQTT_CONNECTION_REFUSE_NOT_AUTHORIZED) rechazado = true;
      } else {
        Serial.printf("MQTT: error de transporte (TLS 0x%x, certificado 0x%x, errno %d)\n",
                      e->esp_tls_last_esp_err, e->esp_tls_cert_verify_flags,
                      e->esp_transport_sock_errno);
      }
      break;
    }
    default:
      break;
  }
}

}  // namespace

void enlaceIniciar() {
  entrantes = xQueueCreate(8, sizeof(Entrante));
  const char *mac = identidadMac();
  snprintf(temaConfig, sizeof temaConfig, "iot/v1/gateways/%s/config", mac);
  snprintf(temaRespuesta, sizeof temaRespuesta, "iot/v1/gateways/%s/respuesta", mac);
  snprintf(temaEstado, sizeof temaEstado, "iot/v1/gateways/%s/estado", mac);
  snprintf(temaEventos, sizeof temaEventos, "iot/v1/gateways/%s/eventos", mac);

  esp_mqtt_client_config_t config = {};
  config.uri = MQTT_URI;  // el nombre del servidor se envía por SNI
  config.cert_pem = RAIZ_LETSENCRYPT;
  config.client_id = mac;
  config.username = mac;
  config.password = identidadClave();
  config.lwt_topic = temaEstado;
  config.lwt_msg = DESPEDIDA;
  config.lwt_qos = 1;
  config.lwt_retain = 1;
  config.keepalive = 60;
  config.reconnect_timeout_ms = 15000;
  config.network_timeout_ms = 15000;
  // Con mala señal, el reenvío de fábrica (1 s) multiplica las copias.
  config.message_retransmit_timeout = 10000;
  config.buffer_size = 4096;
  cliente = esp_mqtt_client_init(&config);
  if (cliente == nullptr) {
    Serial.println("MQTT: no se pudo crear el cliente");
    return;
  }
  esp_mqtt_client_register_event(
      cliente, static_cast<esp_mqtt_event_id_t>(ESP_EVENT_ANY_ID), alEvento, nullptr);
}

void enlaceArrancar() {
  if (cliente && !arrancado) arrancado = esp_mqtt_client_start(cliente) == ESP_OK;
}

void enlaceParar() {
  if (!arrancado) return;
  esp_mqtt_client_stop(cliente);
  arrancado = false;
  suscripciones = 0;
}

bool enlaceArrancado() { return arrancado; }
bool enlaceListo() { return arrancado && suscripciones >= 2; }

bool enlaceFueRechazado() {
  if (!rechazado) return false;
  rechazado = false;
  return true;
}

bool enlaceRecienConectado() {
  if (!recienConectado) return false;
  recienConectado = false;
  return true;
}

bool enlaceRecibir(Entrante &mensaje) { return xQueueReceive(entrantes, &mensaje, 0) == pdTRUE; }

void enlaceLiberar(Entrante &mensaje) {
  free(mensaje.datos);
  mensaje.datos = nullptr;
}

bool enlacePublicarEstado(const char *json) {
  return enlaceListo() && esp_mqtt_client_publish(cliente, temaEstado, json, 0, 1, 1) >= 0;
}

bool enlacePublicarEvento(const char *json) {
  return enlaceListo() && esp_mqtt_client_publish(cliente, temaEventos, json, 0, 1, 0) >= 0;
}
