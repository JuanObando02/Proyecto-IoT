// Muestra en vivo lo que mide cada sensor del nodo, para revisar el cableado y
// calibrar la tapa antes de cargar el firmware definitivo.
#include <Arduino.h>
#include <DHT.h>
#include <Wire.h>

#include "acelerometro.h"
#include "ajustes.h"

namespace {

DHT dht(PIN_DHT, DHT22);
bool hayAcelerometro = false;
float maximoG = 0;
float minimaCm = NAN;
float maximaCm = NAN;

void buscarEnI2c() {
  Serial.print("Dispositivos I2C:");
  int cuantos = 0;
  for (uint8_t direccion = 8; direccion < 120; direccion++) {
    Wire.beginTransmission(direccion);
    if (Wire.endTransmission() == 0) {
      Serial.printf(" 0x%02X", direccion);
      cuantos++;
    }
  }
  Serial.println(cuantos ? "" : " ninguno (revisar SDA, SCL, alimentación y masa)");
}

float distancia() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  unsigned long eco = pulseIn(PIN_ECHO, HIGH, 25000);
  return eco ? eco * 0.0343f / 2.0f : NAN;
}

}  // namespace

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\nPrueba de sensores del nodo");
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  Wire.begin(PIN_SDA, PIN_SCL);
  Wire.setClock(400000);
  dht.begin();
  buscarEnI2c();
  hayAcelerometro = acelerometroIniciar();
  Serial.println(hayAcelerometro ? "MPU6050: responde"
                                 : "MPU6050: NO responde (se espera en 0x68, con AD0 a GND)");
}

void loop() {
  static uint32_t ultimaLinea = 0;
  if (!hayAcelerometro) hayAcelerometro = acelerometroIniciar();
  if (hayAcelerometro) {
    hayAcelerometro = acelerometroLeer([](float g, bool, uint32_t) {
      if (g > maximoG) maximoG = g;
    });
  }

  float cm = distancia();
  if (!isnan(cm)) {
    if (isnan(minimaCm) || cm < minimaCm) minimaCm = cm;
    if (isnan(maximaCm) || cm > maximaCm) maximaCm = cm;
  }

  // El DHT22 solo admite una lectura cada dos segundos.
  if (millis() - ultimaLinea >= 2000) {
    ultimaLinea = millis();
    float temperatura = dht.readTemperature();
    float humedad = dht.readHumidity();
    if (isnan(temperatura)) {
      Serial.print("DHT22: sin respuesta");
    } else {
      Serial.printf("DHT22: %.1f °C %.0f %%", temperatura, humedad);
    }
    if (isnan(cm)) {
      Serial.print(" | HC-SR04: sin eco");
    } else {
      Serial.printf(" | HC-SR04: %.1f cm (entre %.1f y %.1f)", cm, minimaCm, maximaCm);
    }
    if (hayAcelerometro) {
      // En reposo debe marcar cerca de 1 g.
      Serial.printf(" | aceleración máxima: %.2f g\n", maximoG);
    } else {
      Serial.println(" | MPU6050: sin respuesta");
    }
    maximoG = 0;
  }
  delay(60);
}
