// Contrato BLE entre nodo y gateway (docs/PROTOCOLO.md, sección 5). Los valores
// deben coincidir con los de compartido/; una prueba lo comprueba.
#pragma once

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

namespace iot {

constexpr char UUID_SERVICIO[] = "b23f1a10-12c4-4d98-bf14-16bc0f100001";
constexpr char UUID_DATOS[] = "b23f1a10-12c4-4d98-bf14-16bc0f100002";
constexpr char UUID_CONFIRMACION[] = "b23f1a10-12c4-4d98-bf14-16bc0f100003";
constexpr char UUID_RELOJ[] = "b23f1a10-12c4-4d98-bf14-16bc0f100004";
constexpr uint16_t MTU_BLE = 100;

constexpr uint8_t VERSION_REGISTRO = 1;

enum Tipo : uint8_t {
  TEMPERATURA = 1,
  APERTURA = 2,
  IMPACTO = 3,
  ERROR_SENSOR = 4,
};

enum Calidad : uint8_t {
  SIN_HORA = 0,
  SINCRONIZADO = 1,
  ESTIMADO = 2,
};

// Código que acompaña a un ERROR_SENSOR.
enum Sensor : uint8_t { SENSOR_DHT22 = 1, SENSOR_MPU6050 = 2, SENSOR_HCSR04 = 3 };

constexpr float TEMPERATURA_MINIMA = 2.0f;
constexpr float TEMPERATURA_MAXIMA = 8.0f;
constexpr float IMPACTO_UMBRAL_G = 3.0f;

// 2020-01-01: una hora anterior indica un reloj sin ajustar.
constexpr uint32_t HORA_MINIMA = 1577836800UL;

// Lo que viaja por BLE y se guarda en el nodo. El ESP32 es little-endian, como
// pide el protocolo, así que se envía tal como está en memoria.
struct __attribute__((packed)) Registro {
  uint8_t version;
  uint8_t tipo;
  uint8_t calidad;
  uint8_t saturado;
  uint32_t arranque;  // aleatorio en cada arranque; distinto de 0
  uint32_t secuencia; // desde 1
  uint32_t hora;      // Unix UTC; 0 si no hay
  uint32_t ms;        // milisegundos desde el arranque
  float valor;
};

struct __attribute__((packed)) Confirmacion {
  uint32_t arranque;
  uint32_t secuencia;
};

static_assert(sizeof(Registro) == 24, "el registro BLE mide 24 bytes");
static_assert(sizeof(Confirmacion) == 8, "la confirmación mide 8 bytes");
static_assert(__BYTE_ORDER__ == __ORDER_LITTLE_ENDIAN__, "se asume little-endian");

inline bool horaValida(uint32_t hora) { return hora >= HORA_MINIMA; }

inline bool valorValido(uint8_t tipo, float valor) {
  if (!isfinite(valor)) return false;
  switch (tipo) {
    case TEMPERATURA: return valor >= -40 && valor <= 80;
    case APERTURA: return valor >= 0 && valor <= 500;
    case IMPACTO: return valor >= 3 && valor <= 28;
    case ERROR_SENSOR: return valor == 1 || valor == 2 || valor == 3;
    default: return false;
  }
}

inline bool registroValido(const Registro &r) {
  return r.version == VERSION_REGISTRO && r.arranque != 0 && r.secuencia != 0 &&
         r.calidad <= ESTIMADO && r.saturado <= 1 && (!r.saturado || r.tipo == IMPACTO) &&
         (r.calidad == SIN_HORA || horaValida(r.hora)) && valorValido(r.tipo, r.valor);
}

inline bool esAlerta(uint8_t tipo, float valor) {
  if (tipo != TEMPERATURA) return true;
  return valor < TEMPERATURA_MINIMA || valor > TEMPERATURA_MAXIMA;
}

// `<mac sin dos puntos, en minúsculas>-<arranque>-<secuencia>`.
// `salida` necesita 31 bytes.
inline void idDeEvento(char *salida, size_t largo, const uint8_t mac[6], uint32_t arranque,
                       uint32_t secuencia) {
  snprintf(salida, largo, "%02x%02x%02x%02x%02x%02x-%08lx-%08lx", mac[0], mac[1], mac[2], mac[3],
           mac[4], mac[5], static_cast<unsigned long>(arranque),
           static_cast<unsigned long>(secuencia));
}

}  // namespace iot
