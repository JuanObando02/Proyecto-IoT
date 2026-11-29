#include "acelerometro.h"

#include <Arduino.h>
#include <Wire.h>

#include "ajustes.h"

namespace {

constexpr uint8_t REG_DIVISOR = 0x19;
constexpr uint8_t REG_FILTRO = 0x1A;
constexpr uint8_t REG_RANGO = 0x1C;
constexpr uint8_t REG_FIFO_QUE = 0x23;
constexpr uint8_t REG_ESTADO = 0x3A;
constexpr uint8_t REG_CONTROL = 0x6A;
constexpr uint8_t REG_ENERGIA = 0x6B;
constexpr uint8_t REG_FIFO_CUANTO = 0x72;
constexpr uint8_t REG_FIFO_DATOS = 0x74;

constexpr uint8_t BYTES_POR_MUESTRA = 6;
constexpr float CUENTAS_POR_G = 2048.0f;  // en ±16 g
constexpr uint16_t CAPACIDAD_FIFO = 1024;
// Lo que cabe en el búfer de Wire, en muestras completas.
constexpr uint16_t POR_LECTURA = 20 * BYTES_POR_MUESTRA;

bool escribir(uint8_t registro, uint8_t valor) {
  Wire.beginTransmission(DIRECCION_MPU);
  Wire.write(registro);
  Wire.write(valor);
  return Wire.endTransmission() == 0;
}

bool leer(uint8_t registro, uint8_t *destino, uint8_t largo) {
  Wire.beginTransmission(DIRECCION_MPU);
  Wire.write(registro);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(DIRECCION_MPU, largo) != largo) return false;
  for (uint8_t i = 0; i < largo; i++) destino[i] = Wire.read();
  return true;
}

// Vacía la FIFO y vuelve a llenarla desde cero.
bool reiniciarFifo() { return escribir(REG_CONTROL, 0x04) && escribir(REG_CONTROL, 0x40); }

}  // namespace

bool acelerometroIniciar() {
  if (!escribir(REG_ENERGIA, 0x80)) return false;  // reinicio
  delay(100);
  return escribir(REG_ENERGIA, 0x00) &&   // despierto
         escribir(REG_RANGO, 0x18) &&     // ±16 g
         escribir(REG_FILTRO, 0x02) &&    // filtro de 94 Hz
         escribir(REG_DIVISOR, 4) &&      // 1 kHz / 5 = 200 Hz
         escribir(REG_FIFO_QUE, 0x08) &&  // solo el acelerómetro
         reiniciarFifo();
}

bool acelerometroLeer(const std::function<void(float, bool, uint32_t)> &cada) {
  uint8_t estado = 0;
  uint8_t cuanto[2];
  if (!leer(REG_ESTADO, &estado, 1) || !leer(REG_FIFO_CUANTO, cuanto, 2)) return false;
  uint16_t bytes = static_cast<uint16_t>(cuanto[0] << 8 | cuanto[1]);
  if ((estado & 0x10) || bytes >= CAPACIDAD_FIFO) {
    // Se desbordó: las muestras ya no están alineadas.
    Serial.println("Acelerómetro: se llenó su memoria y se perdieron muestras");
    return reiniciarFifo();
  }

  uint16_t muestras = bytes / BYTES_POR_MUESTRA;
  uint16_t indice = 0;
  while (indice < muestras) {
    uint16_t tanda = min<uint16_t>((muestras - indice) * BYTES_POR_MUESTRA, POR_LECTURA);
    uint8_t datos[POR_LECTURA];
    if (!leer(REG_FIFO_DATOS, datos, tanda)) return false;
    for (uint16_t i = 0; i < tanda; i += BYTES_POR_MUESTRA, indice++) {
      float suma = 0;
      bool saturado = false;
      for (int eje = 0; eje < 3; eje++) {
        int16_t crudo = static_cast<int16_t>(datos[i + 2 * eje] << 8 | datos[i + 2 * eje + 1]);
        saturado = saturado || abs(static_cast<int>(crudo)) >= 32760;
        float g = crudo / CUENTAS_POR_G;
        suma += g * g;
      }
      cada(sqrtf(suma), saturado, (muestras - 1 - indice) * MS_ENTRE_MUESTRAS);
    }
  }
  return true;
}
