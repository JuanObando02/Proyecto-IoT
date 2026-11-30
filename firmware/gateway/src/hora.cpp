#include "hora.h"

#include <Arduino.h>
#include <Wire.h>
#include <esp_sntp.h>
#include <sys/time.h>
#include <time.h>

#include "ajustes.h"
#include "protocolo.h"

namespace {

constexpr uint8_t DS3231 = 0x68;
constexpr uint8_t REG_SEGUNDOS = 0x00;  // ss mm hh día fecha mes año, en BCD
constexpr uint8_t REG_ESTADO = 0x0F;
constexpr uint8_t BIT_PARADO = 0x80;  // el oscilador se detuvo: la hora no vale

bool hayReloj = false;
bool relojDioHora = false;
volatile bool ntpSincronizado = false;
volatile bool faltaEscribir = false;

uint8_t aDecimal(uint8_t v) { return (v >> 4) * 10 + (v & 0x0F); }
uint8_t aBcd(uint8_t v) { return ((v / 10) << 4) | (v % 10); }

bool leer(uint8_t registro, uint8_t *datos, uint8_t cuantos) {
  Wire.beginTransmission(DS3231);
  Wire.write(registro);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(DS3231, cuantos) != cuantos) return false;
  for (uint8_t i = 0; i < cuantos; i++) datos[i] = Wire.read();
  return true;
}

bool escribir(uint8_t registro, const uint8_t *datos, size_t cuantos) {
  Wire.beginTransmission(DS3231);
  Wire.write(registro);
  Wire.write(datos, cuantos);
  return Wire.endTransmission() == 0;
}

bool relojLeer(time_t &salida) {
  uint8_t estado, r[7];
  if (!leer(REG_ESTADO, &estado, 1) || (estado & BIT_PARADO) || !leer(REG_SEGUNDOS, r, 7)) {
    return false;
  }
  struct tm t = {};
  t.tm_sec = aDecimal(r[0] & 0x7F);
  t.tm_min = aDecimal(r[1] & 0x7F);
  t.tm_hour = aDecimal(r[2] & 0x3F);
  t.tm_mday = aDecimal(r[4] & 0x3F);
  t.tm_mon = aDecimal(r[5] & 0x1F) - 1;
  t.tm_year = 100 + aDecimal(r[6]);
  // Un reloj nunca ajustado arranca en el año 2000.
  if (t.tm_year < 124 || t.tm_mon < 0 || t.tm_mon > 11 || t.tm_mday < 1) return false;
  salida = mktime(&t);  // sin zona configurada, interpreta UTC
  return salida > 0;
}

bool relojEscribir(time_t momento) {
  struct tm t;
  gmtime_r(&momento, &t);
  uint8_t r[7] = {aBcd(t.tm_sec),      aBcd(t.tm_min),      aBcd(t.tm_hour),
                  aBcd(t.tm_wday + 1), aBcd(t.tm_mday),     aBcd(t.tm_mon + 1),
                  aBcd(t.tm_year - 100)};
  uint8_t estado;
  if (!escribir(REG_SEGUNDOS, r, 7) || !leer(REG_ESTADO, &estado, 1)) return false;
  estado &= ~BIT_PARADO;
  return escribir(REG_ESTADO, &estado, 1);
}

// Se llama desde la tarea de NTP: el I2C se deja para el bucle.
void alSincronizar(struct timeval *) {
  ntpSincronizado = true;
  faltaEscribir = true;
}

}  // namespace

void horaIniciar() {
  Wire.begin(PIN_SDA, PIN_SCL);
  Wire.beginTransmission(DS3231);
  hayReloj = Wire.endTransmission() == 0;
  time_t momento;
  if (!hayReloj) {
    Serial.println("DS3231: no responde. Solo habrá hora con internet.");
  } else if (relojLeer(momento)) {
    struct timeval tv = {momento, 0};
    settimeofday(&tv, nullptr);
    relojDioHora = true;
    Serial.println("DS3231: hora cargada");
  } else {
    Serial.println("DS3231: sin hora válida (pila o nunca ajustado)");
  }
  sntp_set_time_sync_notification_cb(alSincronizar);
  configTime(0, 0, "pool.ntp.org", "time.google.com", "time.cloudflare.com");
}

void horaAtender() {
  if (!faltaEscribir) return;
  faltaEscribir = false;
  if (!hayReloj) return;
  Serial.println(relojEscribir(time(nullptr)) ? "DS3231: ajustado con NTP"
                                              : "DS3231: error al escribir la hora");
}

uint32_t horaActual() {
  time_t ahora = time(nullptr);
  return ahora > 0 && iot::horaValida(static_cast<uint32_t>(ahora)) ? ahora : 0;
}

const char *horaFuente() {
  if (ntpSincronizado) return "ntp";
  if (relojDioHora) return "rtc";
  return "ninguna";
}
