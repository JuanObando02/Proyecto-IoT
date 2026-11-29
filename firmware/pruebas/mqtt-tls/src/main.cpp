// Prueba del issue #5: un ESP32 se conecta por MQTT con TLS (puerto 8883)
// validando el certificado. Usa el usuario monitor, que solo puede leer.
#include <Arduino.h>
#include <WiFi.h>
#include <mqtt_client.h>
#include <time.h>

#include "raiz.h"
#if __has_include("secrets.h")
#include "secrets.h"
#else
#include "secrets.h.example"
#endif

static void alEvento(void*, esp_event_base_t, int32_t id, void* datos) {
  auto* evento = static_cast<esp_mqtt_event_handle_t>(datos);
  switch (id) {
    case MQTT_EVENT_CONNECTED:
      Serial.println("PRUEBA SUPERADA: conectado con TLS y certificado validado.");
      esp_mqtt_client_subscribe(evento->client, "#", 1);
      break;
    case MQTT_EVENT_SUBSCRIBED:
      Serial.println("Suscrito a #");
      break;
    case MQTT_EVENT_DATA:
      Serial.printf("Mensaje en %.*s: %.*s\n", evento->topic_len, evento->topic,
                    evento->data_len, evento->data);
      break;
    case MQTT_EVENT_DISCONNECTED:
      Serial.println("Desconectado");
      break;
    case MQTT_EVENT_ERROR: {
      auto* error = evento->error_handle;
      Serial.printf("Error: tipo %d, CONNACK %d, TLS 0x%x, certificado 0x%x\n",
                    error->error_type, error->connect_return_code,
                    error->esp_tls_last_esp_err, error->esp_tls_cert_verify_flags);
      break;
    }
    default:
      break;
  }
}

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_CLAVE);
  Serial.print("Conectando al WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print('.');
  }
  Serial.println(" listo");

  // Sin la hora correcta no se puede validar el certificado.
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  Serial.print("Esperando la hora");
  while (time(nullptr) < 1577836800) {
    delay(500);
    Serial.print('.');
  }
  Serial.println(" lista");

  esp_mqtt_client_config_t config = {};
  config.uri = MQTT_URI;
  config.cert_pem = RAIZ_LETSENCRYPT;
  config.username = "monitor";
  config.password = MQTT_CLAVE_MONITOR;
  config.client_id = "prueba-esp32";
  esp_mqtt_client_handle_t cliente = esp_mqtt_client_init(&config);
  esp_mqtt_client_register_event(cliente, static_cast<esp_mqtt_event_id_t>(ESP_EVENT_ANY_ID),
                                 alEvento, nullptr);
  esp_mqtt_client_start(cliente);
}

void loop() {
  delay(10000);
  Serial.printf("RAM libre: %u bytes\n", ESP.getFreeHeap());
}
