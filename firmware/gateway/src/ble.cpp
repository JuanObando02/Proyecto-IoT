#include "ble.h"

#include <Arduino.h>
#include <NimBLEDevice.h>

#include "ajustes.h"
#include "bandeja.h"
#include "entrega.h"
#include "hora.h"
#include "nodos.h"
#include "seguridad_ble.h"

namespace {

portMUX_TYPE candado = portMUX_INITIALIZER_UNLOCKED;
uint8_t vistos[iot::MAXIMO_NODOS][6];
size_t cuantosVistos = 0;

void marcarVisto(const uint8_t mac[6]) {
  portENTER_CRITICAL(&candado);
  bool esta = false;
  for (size_t i = 0; i < cuantosVistos; i++) esta = esta || memcmp(vistos[i], mac, 6) == 0;
  if (!esta && cuantosVistos < iot::MAXIMO_NODOS) memcpy(vistos[cuantosVistos++], mac, 6);
  portEXIT_CRITICAL(&candado);
}

bool confirmar(NimBLERemoteCharacteristic *canal, const iot::Registro &r) {
  iot::Confirmacion c = {r.arranque, r.secuencia};
  return canal->writeValue(reinterpret_cast<const uint8_t *>(&c), sizeof c, true);
}

#ifdef CLAVE_BLE
class EntregarClave : public NimBLEClientCallbacks {
  void onPassKeyEntry(NimBLEConnInfo &conexion) override {
    NimBLEDevice::injectPassKey(conexion, CLAVE_BLE);
  }
} entregarClave;
#endif

// Lee del nodo hasta que no quede nada o se llene el cupo de la visita.
void vaciar(NimBLERemoteService *servicio, const Nodo &nodo) {
  auto *datos = servicio->getCharacteristic(iot::UUID_DATOS);
  auto *confirmacion = servicio->getCharacteristic(iot::UUID_CONFIRMACION);
  auto *reloj = servicio->getCharacteristic(iot::UUID_RELOJ);
  if (!datos || !confirmacion || !reloj) {
    Serial.printf("%s: no tiene el servicio completo\n", nodo.codigo);
    return;
  }
  uint32_t hora = horaActual();
  if (hora) reloj->writeValue(reinterpret_cast<const uint8_t *>(&hora), sizeof hora, true);

  unsigned recibidos = 0;
  while (recibidos < MAXIMO_POR_VISITA) {
    NimBLEAttValue valor = datos->readValue();
    iot::Lectura lectura;
    memcpy(lectura.mac, nodo.mac, 6);
    iot::Registro registro;
    iot::Recibido que =
        iot::interpretarBle(valor.data(), valor.size(), horaActual(), registro);
    if (que == iot::Recibido::VACIO) break;
    if (que == iot::Recibido::ILEGIBLE) {
      Serial.printf("%s: registro ilegible (%u bytes)\n", nodo.codigo,
                    static_cast<unsigned>(valor.size()));
      break;
    }
    if (que == iot::Recibido::SIN_HORA) {
      Serial.printf("%s: sin hora todavía; el nodo conserva sus registros\n", nodo.codigo);
      break;
    }
    if (que == iot::Recibido::GUARDAR) {
      lectura.registro = registro;
      // Primero a la flash; solo entonces se le dice al nodo que lo borre.
      if (!bandejaGuardar(lectura)) {
        Serial.printf("%s: no se pudo guardar; el nodo lo conserva\n", nodo.codigo);
        break;
      }
    } else {
      Serial.printf("%s: registro con valores imposibles, se descarta\n", nodo.codigo);
    }
    if (!confirmar(confirmacion, registro)) break;
    recibidos++;
  }
  if (recibidos) {
    Serial.printf("%s: %u registros (pendientes de envío: %u)\n", nodo.codigo, recibidos,
                  static_cast<unsigned>(bandejaPendientes()));
  }
}

void atender(NimBLEClient *cliente, const NimBLEAdvertisedDevice *equipo, const Nodo &nodo) {
  if (!cliente->connect(equipo)) {
    // La señal y el código ayudan a distinguir lejanía de interferencia.
    Serial.printf("%s: no se pudo conectar (señal %d dBm, error %d)\n", nodo.codigo,
                  equipo->getRSSI(), cliente->getLastError());
    return;
  }
#ifdef CLAVE_BLE
  if (!cliente->secureConnection()) {
    Serial.printf("%s: no se pudo cifrar la conexión (¿misma clave?)\n", nodo.codigo);
    // Un vínculo viejo (nodo reprogramado) impediría volver a emparejar.
    NimBLEDevice::deleteBond(equipo->getAddress());
    cliente->disconnect();
    for (int i = 0; i < 50 && cliente->isConnected(); i++) vTaskDelay(pdMS_TO_TICKS(20));
    return;
  }
#endif
  NimBLERemoteService *servicio = cliente->getService(iot::UUID_SERVICIO);
  if (servicio) {
    marcarVisto(nodo.mac);
    vaciar(servicio, nodo);
  }
  cliente->disconnect();
  // La desconexión tarda un instante en completarse.
  for (int i = 0; i < 50 && cliente->isConnected(); i++) vTaskDelay(pdMS_TO_TICKS(20));
}

// El nodo de la lista que corresponde a ese anuncio, si alguno.
const Nodo *asignado(const ListaDeNodos &lista, const NimBLEAdvertisedDevice *equipo) {
  if (!equipo->isAdvertisingService(NimBLEUUID(iot::UUID_SERVICIO))) return nullptr;
  uint8_t mac[6];
  if (!iot::macDesdeTexto(equipo->getAddress().toString().c_str(), mac)) return nullptr;
  for (size_t i = 0; i < lista.cuantos; i++) {
    if (memcmp(lista.nodos[i].mac, mac, 6) == 0) return &lista.nodos[i];
  }
  return nullptr;
}

void tarea(void *) {
  NimBLEScan *escaneo = NimBLEDevice::getScan();
  // Con búsqueda activa también llega la respuesta de exploración del nodo.
  escaneo->setActiveScan(true);
  NimBLEClient *cliente = NimBLEDevice::createClient();
  cliente->setConnectTimeout(5000);
#ifdef CLAVE_BLE
  cliente->setClientCallbacks(&entregarClave, false);
#endif
  for (;;) {
    static ListaDeNodos lista;
    lista = nodosActuales();
    if (lista.cuantos == 0) {
      vTaskDelay(pdMS_TO_TICKS(2000));
      continue;
    }
    NimBLEScanResults encontrados = escaneo->getResults(ESCANEO_MS, false);
    for (int i = 0; i < encontrados.getCount(); i++) {
      const NimBLEAdvertisedDevice *equipo = encontrados.getDevice(i);
      const Nodo *nodo = asignado(lista, equipo);
      if (nodo) atender(cliente, equipo, *nodo);
    }
    escaneo->clearResults();
    // Deja radio libre al WiFi.
    vTaskDelay(pdMS_TO_TICKS(PAUSA_ENTRE_ESCANEOS_MS));
  }
}

}  // namespace

void bleIniciar() {
  NimBLEDevice::init("");
  NimBLEDevice::setMTU(iot::MTU_BLE);
#ifdef CLAVE_BLE
  NimBLEDevice::setSecurityAuth(true, true, true);
  NimBLEDevice::setSecurityIOCap(BLE_HS_IO_KEYBOARD_ONLY);
  Serial.println("Bluetooth: cifrado con clave");
#endif
  // La pila incluye las escrituras en flash.
  xTaskCreate(tarea, "ble", 8192, nullptr, 1, nullptr);
}

size_t bleNoVistos(uint8_t macs[iot::MAXIMO_NODOS][6]) {
  static ListaDeNodos lista;
  lista = nodosActuales();
  size_t cuantos = 0;
  portENTER_CRITICAL(&candado);
  for (size_t i = 0; i < lista.cuantos; i++) {
    bool visto = false;
    for (size_t j = 0; j < cuantosVistos; j++) {
      visto = visto || memcmp(vistos[j], lista.nodos[i].mac, 6) == 0;
    }
    if (!visto) memcpy(macs[cuantos++], lista.nodos[i].mac, 6);
  }
  cuantosVistos = 0;
  portEXIT_CRITICAL(&candado);
  return cuantos;
}
