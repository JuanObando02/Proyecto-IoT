// Nodo de la nevera: mide temperatura, aperturas e impactos, guarda cada evento
// en flash y lo entrega al gateway por BLE. Cableado y uso: README.md.
#include <Arduino.h>
#include <DHT.h>
#include <NimBLEDevice.h>
#include <Wire.h>

#include "acelerometro.h"
#include "ajustes.h"
#include "bandeja.h"
#include "deteccion.h"
#include "seguridad_ble.h"

namespace {

DHT dht(PIN_DHT, DHT22);
iot::DetectorTapa tapa(ABRE_CM, CIERRA_CM);
iot::DetectorGolpe golpe;
// El DHT22 se lee cada 30 segundos: dos fallos seguidos ya cuentan.
iot::DetectorFalla fallaDht(2, REPETIR_ERROR_MS);
iot::DetectorFalla fallaDistancia(20, REPETIR_ERROR_MS);
iot::DetectorFalla fallaAcelerometro(10, REPETIR_ERROR_MS);
bool hayAcelerometro = false;

class AlLeerDatos : public NimBLECharacteristicCallbacks {
  void onRead(NimBLECharacteristic *c, NimBLEConnInfo &) override {
    iot::Registro r;
    if (pendiente(r)) {
      c->setValue(reinterpret_cast<const uint8_t *>(&r), sizeof r);
    } else {
      const uint8_t vacio = 0;
      c->setValue(&vacio, 1);
    }
  }
};

class AlConfirmar : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic *c, NimBLEConnInfo &) override {
    NimBLEAttValue valor = c->getValue();
    iot::Confirmacion confirmacion;
    if (valor.size() != sizeof confirmacion) return;
    memcpy(&confirmacion, valor.data(), sizeof confirmacion);
    confirmar(confirmacion);
  }
};

class AlPonerHora : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic *c, NimBLEConnInfo &) override {
    NimBLEAttValue valor = c->getValue();
    uint32_t hora;
    if (valor.size() != sizeof hora) return;
    memcpy(&hora, valor.data(), sizeof hora);
    ajustarReloj(hora);
  }
};

AlLeerDatos alLeerDatos;
AlConfirmar alConfirmar;
AlPonerHora alPonerHora;

void iniciarBle() {
  NimBLEDevice::init("Nodo");
  NimBLEDevice::setMTU(iot::MTU_BLE);
#ifdef CLAVE_BLE
  // Solo quien conozca la clave puede leer, confirmar o poner la hora.
  NimBLEDevice::setSecurityAuth(true, true, true);  // vínculo, clave, conexión segura
  NimBLEDevice::setSecurityPasskey(CLAVE_BLE);
  NimBLEDevice::setSecurityIOCap(BLE_HS_IO_DISPLAY_ONLY);
  constexpr uint32_t LEER =
      NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::READ_ENC | NIMBLE_PROPERTY::READ_AUTHEN;
  constexpr uint32_t ESCRIBIR =
      NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_ENC | NIMBLE_PROPERTY::WRITE_AUTHEN;
  Serial.println("Bluetooth: cifrado con clave");
#else
  constexpr uint32_t LEER = NIMBLE_PROPERTY::READ;
  constexpr uint32_t ESCRIBIR = NIMBLE_PROPERTY::WRITE;
  Serial.println("Bluetooth: SIN cifrar");
#endif
  NimBLEServer *servidor = NimBLEDevice::createServer();
  servidor->advertiseOnDisconnect(true);
  NimBLEService *servicio = servidor->createService(iot::UUID_SERVICIO);
  servicio->createCharacteristic(iot::UUID_DATOS, LEER)->setCallbacks(&alLeerDatos);
  servicio->createCharacteristic(iot::UUID_CONFIRMACION, ESCRIBIR)->setCallbacks(&alConfirmar);
  servicio->createCharacteristic(iot::UUID_RELOJ, ESCRIBIR)->setCallbacks(&alPonerHora);
  servidor->start();

  NimBLEAdvertising *anuncio = NimBLEDevice::getAdvertising();
  anuncio->addServiceUUID(iot::UUID_SERVICIO);
  anuncio->enableScanResponse(true);
  anuncio->setName("Nodo");
  anuncio->start();

  // Es la que se registra en la web.
  String mac = NimBLEDevice::getAddress().toString().c_str();
  mac.toUpperCase();
  Serial.println("======================================");
  Serial.printf("MAC BLE del nodo: %s\n", mac.c_str());
  Serial.println("======================================");
}

void leerTemperatura() {
  float temperatura = dht.readTemperature();
  if (isnan(temperatura)) {
    Serial.println("El DHT22 no responde");
    if (fallaDht.fallo(millis())) emitir(iot::ERROR_SENSOR, iot::SENSOR_DHT22);
    return;
  }
  fallaDht.correcto();
  emitir(iot::TEMPERATURA, temperatura);
}

void leerDistancia() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  unsigned long eco = pulseIn(PIN_ECHO, HIGH, 25000);
  // Sin eco no se sabe nada: ni abierta ni cerrada.
  float cm = eco ? eco * 0.0343f / 2.0f : NAN;
  if (eco == 0) {
    if (fallaDistancia.fallo(millis())) emitir(iot::ERROR_SENSOR, iot::SENSOR_HCSR04);
  } else {
    fallaDistancia.correcto();
  }
  if (tapa.muestra(cm)) emitir(iot::APERTURA, cm);
}

void leerAcelerometro() {
  if (!hayAcelerometro) hayAcelerometro = acelerometroIniciar();
  iot::Golpe detectado{};
  bool hubo = false;
  uint32_t hace = 0;
  const uint32_t ahora = millis();
  bool responde =
      hayAcelerometro && acelerometroLeer([&](float g, bool saturado, uint32_t antiguedad) {
        iot::Golpe actual;
        if (golpe.muestra(g, saturado, ahora - antiguedad, actual)) {
          // Si en una tanda hubiera dos, se conserva el más fuerte.
          if (!hubo || actual.g > detectado.g) {
            detectado = actual;
            hace = antiguedad;
          }
          hubo = true;
        }
      });
  if (hubo) emitir(iot::IMPACTO, detectado.g, detectado.saturado, hace);
  if (responde) {
    fallaAcelerometro.correcto();
    return;
  }
  hayAcelerometro = false;  // se vuelve a configurar en el siguiente intento
  if (fallaAcelerometro.fallo(millis())) emitir(iot::ERROR_SENSOR, iot::SENSOR_MPU6050);
}

}  // namespace

void setup() {
  Serial.begin(115200);
  Serial.println("\nNodo de cadena de frío");
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  Wire.begin(PIN_SDA, PIN_SCL);
  Wire.setClock(400000);
  dht.begin();
  while (!bandejaIniciar()) {
    Serial.println("ERROR: no se pudo preparar la flash; se reintenta");
    delay(5000);
  }
  hayAcelerometro = acelerometroIniciar();
  if (!hayAcelerometro) Serial.println("El MPU6050 no responde");
  iniciarBle();
}

void loop() {
  static uint32_t acelerometro = 0, distancia = 0, temperatura = 0;
  static bool primeraTemperatura = true;
  uint32_t ahora = millis();

  if (iot::pasaron(ahora, acelerometro, CADA_ACELEROMETRO_MS)) {
    acelerometro = ahora;
    leerAcelerometro();
  }
  if (iot::pasaron(ahora, distancia, CADA_DISTANCIA_MS)) {
    distancia = ahora;
    leerDistancia();
  }
  if (iot::pasaron(ahora, temperatura,
                   primeraTemperatura ? PRIMERA_TEMPERATURA_MS : CADA_TEMPERATURA_MS)) {
    temperatura = ahora;
    primeraTemperatura = false;
    leerTemperatura();
  }
  delay(1);
}
