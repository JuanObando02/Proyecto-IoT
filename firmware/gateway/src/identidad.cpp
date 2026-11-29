#include "identidad.h"

#include <Arduino.h>
#include <Preferences.h>
#include <esp_mac.h>
#include <esp_random.h>
#include <mbedtls/sha256.h>

#include "ajustes.h"
#include "mensajes.h"

namespace {

constexpr size_t BYTES_CLAVE = 32;
char mac[iot::LARGO_MAC] = "";
char clave[BYTES_CLAVE * 2 + 1] = "";
char huella[9] = "";

void aHex(const uint8_t *bytes, size_t cuantos, char *salida) {
  for (size_t i = 0; i < cuantos; i++) snprintf(salida + 2 * i, 3, "%02x", bytes[i]);
}

}  // namespace

void identidadIniciar() {
  uint8_t base[6];
  esp_read_mac(base, ESP_MAC_WIFI_STA);
  iot::macATexto(base, mac);

  uint8_t bytes[BYTES_CLAVE];
  Preferences nvs;
  nvs.begin("gateway", false);
  // Preguntar primero evita un error confuso en el registro del primer arranque.
  bool guardada = nvs.isKey("clave") && nvs.getBytes("clave", bytes, sizeof bytes) == sizeof bytes;
  if (!guardada) {
    esp_fill_random(bytes, sizeof bytes);
    if (nvs.putBytes("clave", bytes, sizeof bytes) != sizeof bytes) {
      Serial.println("ERROR: no se pudo guardar la clave en NVS");
    }
  }
  nvs.end();
  aHex(bytes, sizeof bytes, clave);

  // La huella es el comienzo del SHA-256 del texto de la clave, como en la web.
  uint8_t resumen[32];
  mbedtls_sha256_ret(reinterpret_cast<const uint8_t *>(clave), strlen(clave), resumen, 0);
  aHex(resumen, 4, huella);

  Serial.println("======================================");
  Serial.printf("Gateway %s, firmware %s\n", mac, VERSION_FIRMWARE);
  Serial.printf("Clave %s. Huella: %s\n", guardada ? "leída de NVS" : "nueva", huella);
  Serial.println("======================================");
}

const char *identidadMac() { return mac; }
const char *identidadClave() { return clave; }
const char *identidadHuella() { return huella; }
