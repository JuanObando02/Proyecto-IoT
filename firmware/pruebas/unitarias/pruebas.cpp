// Pruebas en el computador de lo que no depende de la placa: protocolo, cola en
// flash y detección. Se ejecutan con ./correr.sh
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <deque>
#include <fstream>
#include <map>
#include <set>
#include <string>

#include "cola.h"
#include "cola_prioridad.h"
#include "deteccion.h"
#include "entrega.h"
#include "mensajes.h"
#include "protocolo.h"

using namespace iot;

static int fallos = 0;
static int comprobaciones = 0;
#define COMPROBAR(condicion)                                            \
  do {                                                                  \
    comprobaciones++;                                                   \
    if (!(condicion)) {                                                 \
      fallos++;                                                         \
      printf("FALLA %s:%d  %s\n", __FILE__, __LINE__, #condicion);      \
    }                                                                   \
  } while (0)

// Un sistema de archivos en memoria que puede quedarse sin energía a mitad de
// una escritura.
class Memoria : public Almacen {
 public:
  std::map<std::string, std::string> archivos;
  // Bytes que se alcanzan a escribir antes del corte; -1 = sin cortes.
  long autonomia = -1;
  bool apagado = false;
  // Como con la flash llena: se puede añadir, pero no reescribir.
  bool sinReemplazo = false;

  void encender() {
    apagado = false;
    autonomia = -1;
  }

  bool crearCarpeta(const char *) override { return !apagado; }
  bool existe(const char *ruta) override { return archivos.count(ruta) > 0; }
  long tamano(const char *ruta) override {
    auto it = archivos.find(ruta);
    return it == archivos.end() ? -1 : static_cast<long>(it->second.size());
  }
  bool leer(const char *ruta, size_t desde, void *destino, size_t largo) override {
    auto it = archivos.find(ruta);
    if (it == archivos.end() || desde + largo > it->second.size()) return false;
    memcpy(destino, it->second.data() + desde, largo);
    return true;
  }
  bool agregar(const char *ruta, const void *datos, size_t largo) override {
    if (apagado) return false;
    size_t cabe = gastar(largo);
    archivos[ruta].append(static_cast<const char *>(datos), cabe);
    return cabe == largo;
  }
  bool reemplazar(const char *ruta, const void *datos, size_t largo) override {
    if (apagado || sinReemplazo || gastar(largo) != largo) return false;
    archivos[ruta].assign(static_cast<const char *>(datos), largo);
    return true;
  }
  bool borrar(const char *ruta) override { return !apagado && archivos.erase(ruta) > 0; }
  void listar(const char *carpeta, const std::function<void(const char *)> &cada) override {
    std::string prefijo = std::string(carpeta) + "/";
    for (const auto &par : archivos) {
      if (par.first.rfind(prefijo, 0) == 0) cada(par.first.c_str() + prefijo.size());
    }
  }

 private:
  size_t gastar(size_t largo) {
    if (autonomia < 0) return largo;
    size_t cabe = static_cast<size_t>(autonomia) < largo ? autonomia : largo;
    autonomia -= cabe;
    if (cabe < largo) apagado = true;
    return cabe;
  }
};

static Cola nuevaCola(Memoria &m, uint32_t porSegmento = 4, uint32_t segmentos = 3) {
  Cola cola(m, "/c", sizeof(uint32_t), porSegmento, segmentos);
  COMPROBAR(cola.abrir());
  return cola;
}

static uint32_t cabeza(Cola &cola) {
  uint32_t v = 0;
  return cola.primero(&v) ? v : 0;
}

static void agregar(Cola &cola, uint32_t desde, uint32_t hasta) {
  for (uint32_t v = desde; v <= hasta; v++) COMPROBAR(cola.agregar(&v));
}

static void colaEnOrden() {
  Memoria m;
  Cola cola = nuevaCola(m);
  uint32_t v = 0;
  COMPROBAR(!cola.primero(&v) && !cola.sacar() && cola.tamano() == 0);
  agregar(cola, 1, 10);
  COMPROBAR(cola.tamano() == 10 && cabeza(cola) == 1);
  COMPROBAR(cola.ultimo(&v) && v == 10);
  for (uint32_t esperado = 1; esperado <= 10; esperado++) {
    COMPROBAR(cabeza(cola) == esperado);
    COMPROBAR(cola.sacar());
  }
  COMPROBAR(cola.tamano() == 0);
  // Vacía, se puede volver a usar.
  agregar(cola, 11, 12);
  COMPROBAR(cabeza(cola) == 11 && cola.tamano() == 2);
}

static void colaTrasReiniciar() {
  Memoria m;
  {
    Cola cola = nuevaCola(m);
    agregar(cola, 1, 9);
    for (int i = 0; i < 5; i++) cola.sacar();
  }
  Cola cola = nuevaCola(m);
  COMPROBAR(cola.tamano() == 4);
  agregar(cola, 10, 11);
  for (uint32_t esperado = 6; esperado <= 11; esperado++) {
    COMPROBAR(cabeza(cola) == esperado);
    cola.sacar();
  }
  COMPROBAR(cola.tamano() == 0);
}

static void colaLlena() {
  Memoria m;
  Cola cola = nuevaCola(m);  // 3 segmentos de 4
  COMPROBAR(cola.capacidad() == 12);
  agregar(cola, 1, 12);
  COMPROBAR(cola.descartados() == 0);
  agregar(cola, 13, 13);
  // Sale el segmento más viejo.
  COMPROBAR(cola.descartados() == 4 && cola.tamano() == 9 && cabeza(cola) == 5);
  // Lo ya entregado de ese segmento no cuenta como perdido.
  agregar(cola, 14, 16);
  cola.sacar();
  agregar(cola, 17, 17);
  COMPROBAR(cola.descartados() == 7 && cabeza(cola) == 9);
}

static void colaSinIndice() {
  Memoria m;
  {
    Cola cola = nuevaCola(m);
    agregar(cola, 1, 6);
    cola.sacar();
    cola.sacar();
  }
  m.archivos.erase("/c/indice");
  Cola cola = nuevaCola(m);
  // Se repiten los ya entregados de ese segmento, pero no se pierde ninguno.
  COMPROBAR(cola.tamano() == 6 && cabeza(cola) == 1);
}

static void colaConIndiceAtrasado() {
  Memoria m;
  {
    Cola cola = nuevaCola(m);
    agregar(cola, 1, 3);
    cola.sacar();
    cola.sacar();  // el índice recuerda dos entregados
    m.sinReemplazo = true;
    cola.sacar();  // vacía, sin poder anotarlo
    agregar(cola, 4, 6);
  }
  m.sinReemplazo = false;
  Cola cola = nuevaCola(m);
  // El índice viejo no puede saltarse los registros nuevos.
  COMPROBAR(cola.tamano() == 3 && cabeza(cola) == 4);
}

static void colaDeOtroFormato() {
  Memoria m;
  {
    Cola cola = nuevaCola(m);
    agregar(cola, 1, 3);
  }
  Cola distinta(m, "/c", 8, 4, 3);
  COMPROBAR(distinta.abrir() && distinta.tamano() == 0);
}

static void colaConEscrituraFallida() {
  Memoria m;
  Cola cola = nuevaCola(m);
  agregar(cola, 1, 2);
  m.autonomia = 2;  // medio registro
  uint32_t v = 99;
  COMPROBAR(!cola.agregar(&v));
  m.encender();
  agregar(cola, 3, 4);
  COMPROBAR(cola.tamano() == 4);
  for (uint32_t esperado = 1; esperado <= 4; esperado++) {
    COMPROBAR(cabeza(cola) == esperado);
    cola.sacar();
  }
}

// Operaciones al azar con cortes de energía, contra un modelo en memoria: lo
// confirmado como guardado sale, en orden, salvo lo descartado por espacio.
static void colaConCortes(unsigned semilla) {
  srand(semilla);
  Memoria m;
  std::deque<uint32_t> guardados;
  uint32_t siguiente = 1;
  Cola *cola = new Cola(m, "/c", sizeof(uint32_t), 4, 50);
  cola->abrir();

  for (int paso = 0; paso < 600; paso++) {
    if (rand() % 25 == 0) m.autonomia = rand() % 20;
    if (rand() % 100 < 55 && guardados.size() < 150) {
      uint32_t v = siguiente++;
      if (cola->agregar(&v)) guardados.push_back(v);
    } else {
      uint32_t v = 0;
      if (cola->primero(&v)) {
        // Nunca se salta un registro guardado; como mucho se repite uno.
        COMPROBAR(guardados.empty() || v <= guardados.front());
        COMPROBAR(v >= 1 && v < siguiente);
        cola->sacar();
        if (!guardados.empty() && v == guardados.front()) guardados.pop_front();
      } else if (!m.apagado) {
        COMPROBAR(guardados.empty());
      }
    }
    if (m.apagado || rand() % 60 == 0) {
      m.encender();
      delete cola;
      cola = new Cola(m, "/c", sizeof(uint32_t), 4, 50);
      COMPROBAR(cola->abrir());
    }
  }
  // Al final salen todos los pendientes.
  uint32_t v = 0;
  while (cola->primero(&v)) {
    COMPROBAR(guardados.empty() || v <= guardados.front());
    if (!guardados.empty() && v == guardados.front()) guardados.pop_front();
    cola->sacar();
  }
  COMPROBAR(guardados.empty());
  delete cola;
}

struct __attribute__((packed)) Dato {
  uint32_t n;
};

static void prioridad() {
  Memoria m;
  auto nueva = [&] {
    ColaConPrioridad<Dato> c(m, "/n", "/a", 4, 2, 2);  // 8 normales y 8 alertas
    COMPROBAR(c.abrir());
    return c;
  };
  auto sacar = [](ColaConPrioridad<Dato> &c) {
    Dato d{0};
    if (!c.primero(d)) return 0u;
    uint32_t n = d.n;
    COMPROBAR(c.sacarSi([n](const Dato &x) { return x.n == n; }));
    return n;
  };
  {
    auto c = nueva();
    c.agregar({1}, false);
    c.agregar({2}, true);
    c.agregar({3}, false);
    c.agregar({4}, true);
    for (uint32_t esperado = 1; esperado <= 4; esperado++) COMPROBAR(sacar(c) == esperado);
    COMPROBAR(c.tamano() == 0);
  }
  {
    auto c = nueva();
    c.agregar({10}, true);
    for (uint32_t i = 11; i <= 40; i++) c.agregar({i}, false);
    // Las lecturas de rutina se descartan entre sí; la alerta sigue ahí.
    COMPROBAR(c.descartados() > 0);
    COMPROBAR(sacar(c) == 10);
    while (c.tamano()) sacar(c);
  }
  {
    auto c = nueva();
    c.agregar({50}, false);
    c.agregar({51}, true);
  }
  {
    // Tras reiniciar, lo nuevo va detrás de lo que ya estaba.
    auto c = nueva();
    c.agregar({52}, false);
    c.agregar({53}, true);
    for (uint32_t esperado = 50; esperado <= 53; esperado++) COMPROBAR(sacar(c) == esperado);
  }
  {
    auto c = nueva();
    c.agregar({60}, false);
    c.agregar({61}, false);
    // Solo se confirma el principio.
    COMPROBAR(!c.sacarSi([](const Dato &x) { return x.n == 61; }));
    COMPROBAR(!c.sacarSi([](const Dato &x) { return x.n == 99; }));
    COMPROBAR(c.tamano() == 2);
  }
}

static void protocolo() {
  Registro r{1, IMPACTO, SINCRONIZADO, 1, 0x1a2b3c4d, 1, 1795960000u, 5000, 12.5f};
  COMPROBAR(registroValido(r));
  // Posiciones de la tabla del protocolo.
  uint8_t bytes[24];
  memcpy(bytes, &r, sizeof r);
  COMPROBAR(bytes[0] == 1 && bytes[1] == 3 && bytes[2] == 1 && bytes[3] == 1);
  COMPROBAR(bytes[4] == 0x4d && bytes[7] == 0x1a && bytes[8] == 1);
  float valor;
  memcpy(&valor, bytes + 20, 4);
  COMPROBAR(valor == 12.5f);

  auto invalido = [&](std::function<void(Registro &)> cambio) {
    Registro otro = r;
    cambio(otro);
    return !registroValido(otro);
  };
  COMPROBAR(invalido([](Registro &x) { x.version = 2; }));
  COMPROBAR(invalido([](Registro &x) { x.arranque = 0; }));
  COMPROBAR(invalido([](Registro &x) { x.secuencia = 0; }));
  COMPROBAR(invalido([](Registro &x) { x.calidad = 3; }));
  COMPROBAR(invalido([](Registro &x) { x.hora = 100; }));
  COMPROBAR(invalido([](Registro &x) { x.valor = 2.9f; }));
  COMPROBAR(invalido([](Registro &x) { x.valor = NAN; }));
  COMPROBAR(invalido([](Registro &x) { x.tipo = TEMPERATURA; }));  // saturado
  COMPROBAR(invalido([](Registro &x) {
    x.tipo = ERROR_SENSOR;
    x.saturado = 0;
    x.valor = 1.5f;
  }));
  Registro sinHora = r;
  sinHora.calidad = SIN_HORA;
  sinHora.hora = 0;
  COMPROBAR(registroValido(sinHora));

  COMPROBAR(!esAlerta(TEMPERATURA, 2) && !esAlerta(TEMPERATURA, 8));
  COMPROBAR(esAlerta(TEMPERATURA, 1.9f) && esAlerta(TEMPERATURA, 8.1f));
  COMPROBAR(esAlerta(APERTURA, 20) && esAlerta(ERROR_SENSOR, 1));

  const uint8_t mac[6] = {0xA1, 0xB2, 0xC3, 0xD4, 0xE5, 0xF6};
  char id[31];
  idDeEvento(id, sizeof id, mac, 0x1a2b3c4d, 1);
  COMPROBAR(strcmp(id, "a1b2c3d4e5f6-1a2b3c4d-00000001") == 0);
}

static void tapa() {
  DetectorTapa d(15, 10);
  COMPROBAR(!d.muestra(20) && !d.muestra(20));
  COMPROBAR(!d.muestra(5));  // se interrumpe la racha
  COMPROBAR(!d.muestra(20) && !d.muestra(16) && d.muestra(15));
  // Abierta: no cuenta otra hasta cerrarse.
  for (int i = 0; i < 10; i++) COMPROBAR(!d.muestra(30));
  // Entre los dos umbrales no cambia.
  for (int i = 0; i < 5; i++) COMPROBAR(!d.muestra(12));
  COMPROBAR(!d.muestra(10) && !d.muestra(9) && !d.muestra(8));
  COMPROBAR(!d.muestra(20) && !d.muestra(20) && d.muestra(20));
  // Una lectura sin eco no sirve.
  DetectorTapa otra(15, 10);
  COMPROBAR(!otra.muestra(20) && !otra.muestra(20) && !otra.muestra(NAN) && !otra.muestra(20));
}

static void golpes() {
  DetectorGolpe d;
  Golpe g{};
  COMPROBAR(!d.muestra(1, false, 0, g) && !d.muestra(4.9f, false, 5, g));
  int avisos = 0;
  const float serie[] = {5.5f, 9, 16, 4, 1};
  uint32_t ms = 10;
  for (float v : serie) {
    avisos += d.muestra(v, v == 16, ms, g);
    ms += 5;
  }
  COMPROBAR(avisos == 0);  // la ventana sigue abierta
  COMPROBAR(d.muestra(1, false, 110, g));
  COMPROBAR(g.g == 16 && g.saturado);
  // Rebotes sin calma de por medio no cuentan.
  COMPROBAR(!d.muestra(8, false, 200, g) && !d.muestra(8, false, 700, g));
  COMPROBAR(!d.muestra(1, false, 800, g));
  COMPROBAR(!d.muestra(6, false, 810, g));
  COMPROBAR(d.muestra(1, false, 910, g));
  COMPROBAR(g.g == 6 && !g.saturado);
  // Nunca por encima de lo que admite el protocolo.
  DetectorGolpe fuerte;
  fuerte.muestra(40, true, 0, g);
  COMPROBAR(fuerte.muestra(1, false, 100, g) && g.g == 28);
}

static void fallas() {
  DetectorFalla d(3, 1000);
  COMPROBAR(!d.fallo(0) && !d.fallo(10) && d.fallo(20));
  COMPROBAR(!d.fallo(500));
  COMPROBAR(d.fallo(1020));
  d.correcto();
  // Un sensor que va y viene tampoco avisa más seguido.
  COMPROBAR(!d.fallo(1100) && !d.fallo(1110) && !d.fallo(1120));
  d.correcto();
  COMPROBAR(!d.fallo(3000) && !d.fallo(3010) && d.fallo(3020));
}

static void reloj() {
  Reloj r;
  COMPROBAR(!r.sincronizado() && r.ahora(5000) == 0);
  COMPROBAR(!r.ajustar(100, 0) && !r.sincronizado());
  const uint32_t hora = 1795960000u;
  COMPROBAR(r.ajustar(hora, 60000));
  COMPROBAR(r.ahora(70999) == hora + 10);

  Registro medido{1, TEMPERATURA, SIN_HORA, 0, 7, 1, 0, 20000, 5};
  Registro estimado = medido;
  r.estimar(estimado, 7, 70000);
  COMPROBAR(estimado.calidad == ESTIMADO && estimado.hora == hora + 10 - 50);
  Registro deAntes = medido;
  r.estimar(deAntes, 8, 70000);
  COMPROBAR(deAntes.calidad == SIN_HORA && deAntes.hora == 0);
  Registro conHora = medido;
  conHora.calidad = SINCRONIZADO;
  conHora.hora = 5;
  r.estimar(conHora, 7, 70000);
  COMPROBAR(conHora.hora == 5);

  // El contador de milisegundos da la vuelta cada 49 días.
  Reloj vuelta;
  vuelta.ajustar(hora, 0xFFFFF000u);
  COMPROBAR(vuelta.ahora(0x00000388u) == hora + 5);
  COMPROBAR(pasaron(0x10, 0xFFFFFFF0u, 32) && !pasaron(0x10, 0xFFFFFFF0u, 33));
}

// Los mensajes de ejemplo se validan también contra `compartido/`.
static std::string ejemplo(const char *archivo) {
  std::ifstream f(std::string(EJEMPLOS) + "/" + archivo);
  std::string linea;
  std::getline(f, linea);
  return linea;
}

static void mensajes() {
  uint8_t mac[6];
  char texto[LARGO_MAC];
  COMPROBAR(macDesdeTexto("aa:bb:cc:00:00:11", mac));
  macATexto(mac, texto);
  COMPROBAR(strcmp(texto, "AA:BB:CC:00:00:11") == 0);
  for (const char *mala : {"", "AA:BB:CC:00:00", "AA-BB-CC-00-00-11", "AA:BB:CC:00:00:1G",
                           "AA:BB:CC:00:00:111"}) {
    COMPROBAR(!macDesdeTexto(mala, mac));
  }
  COMPROBAR(!macDesdeTexto(nullptr, mac));

  const uint8_t noVistos[2][6] = {{0xAA, 0xBB, 0xCC, 0, 0, 0x11}, {2, 0, 0, 0, 0, 0x0F}};
  EstadoGateway estado = {"1.0.0", 86400, -61, 3, 120000, "ntp", noVistos, 2};
  char json[512];
  COMPROBAR(estadoAJson(estado, json, sizeof json));
  COMPROBAR(ejemplo("estado.json") == json);
  // Sin sitio no se entrega un mensaje cortado.
  for (size_t largo = 1; largo <= strlen(json); largo++) {
    char corto[512];
    COMPROBAR(!estadoAJson(estado, corto, largo));
  }
  COMPROBAR(estadoAJson(estado, json, strlen(ejemplo("estado.json").c_str()) + 1));
}

static const uint8_t NODO[6] = {0xA1, 0xB2, 0xC3, 0xD4, 0xE5, 0xF6};

static Registro registroDe(uint32_t secuencia, uint8_t tipo, float valor, uint8_t calidad,
                           uint8_t saturado = 0) {
  uint32_t hora = calidad == SIN_HORA ? 0 : 1795960000u + 10 * (secuencia - 1);
  return {1, tipo, calidad, saturado, 0x1a2b3c4d, secuencia, hora, 1000, valor};
}

static void recepcionBle() {
  const uint32_t ahora = 1795960030u;
  Registro salida{};
  auto interpretar = [&](const Registro &r, uint32_t hora) {
    return interpretarBle(reinterpret_cast<const uint8_t *>(&r), sizeof r, hora, salida);
  };
  const uint8_t vacio = 0;
  COMPROBAR(interpretarBle(&vacio, 1, ahora, salida) == Recibido::VACIO);
  const uint8_t basura[24] = {9};
  COMPROBAR(interpretarBle(basura, 1, ahora, salida) == Recibido::ILEGIBLE);
  COMPROBAR(interpretarBle(basura, 23, ahora, salida) == Recibido::ILEGIBLE);
  COMPROBAR(interpretarBle(basura, 24, ahora, salida) == Recibido::ILEGIBLE);

  Registro bueno = registroDe(1, TEMPERATURA, 5, SINCRONIZADO);
  COMPROBAR(interpretar(bueno, 0) == Recibido::GUARDAR && salida.hora == bueno.hora);
  Registro imposible = registroDe(2, TEMPERATURA, 500, SINCRONIZADO);
  COMPROBAR(interpretar(imposible, ahora) == Recibido::DESCARTAR && salida.secuencia == 2);

  Registro sinHora = registroDe(4, ERROR_SENSOR, 2, SIN_HORA);
  COMPROBAR(interpretar(sinHora, 0) == Recibido::SIN_HORA);
  COMPROBAR(interpretar(sinHora, ahora) == Recibido::GUARDAR);
  COMPROBAR(salida.calidad == RECEPCION_GATEWAY && salida.hora == ahora);
}

static void mensajesDeEvento() {
  Registro registros[] = {
      registroDe(1, TEMPERATURA, -3.5f, SINCRONIZADO),
      registroDe(2, APERTURA, 23.8f, ESTIMADO),
      registroDe(3, IMPACTO, 27.71f, SINCRONIZADO, 1),
      registroDe(4, ERROR_SENSOR, 2, RECEPCION_GATEWAY),
  };
  std::ifstream f(std::string(EJEMPLOS) + "/eventos.jsonl");
  char json[256];
  for (const Registro &r : registros) {
    Lectura l;
    memcpy(l.mac, NODO, 6);
    l.registro = r;
    std::string esperado;
    std::getline(f, esperado);
    COMPROBAR(eventoAJson(l, json, sizeof json));
    COMPROBAR(esperado == json);
    COMPROBAR(!eventoAJson(l, json, esperado.size()));  // sin sitio para el final
  }
  // Una lectura dañada no se publica.
  Lectura mala;
  memcpy(mala.mac, NODO, 6);
  for (auto cambio : {+[](Registro &r) { r.calidad = SIN_HORA; },
                      +[](Registro &r) { r.calidad = 4; },
                      +[](Registro &r) { r.tipo = 0; },
                      +[](Registro &r) { r.tipo = 5; },
                      +[](Registro &r) { r.hora = 0; },
                      +[](Registro &r) { r.arranque = 0; },
                      +[](Registro &r) { r.valor = 999; },
                      +[](Registro &r) { r.saturado = 1; }}) {
    mala.registro = registroDe(1, TEMPERATURA, 5, SINCRONIZADO);
    cambio(mala.registro);
    COMPROBAR(!eventoAJson(mala, json, sizeof json));
  }
}

static void turnos() {
  Turno t(10000);
  COMPROBAR(!t.esperando(0));
  t.publicado(5000);
  COMPROBAR(t.esperando(5001) && t.esperando(14999) && !t.esperando(15000));
  t.publicado(15000);
  t.liberar();
  COMPROBAR(!t.esperando(15001));
}

// Del nodo al backend con cortes de energía en ambos, confirmaciones y
// respuestas perdidas: todo lo que el nodo guardó llega, y el backend, que
// descarta repetidos por `id`, lo cuenta una sola vez.
static void recorridoCompleto(unsigned semilla) {
  srand(semilla);
  Memoria discoNodo, discoGateway;
  using ColaNodo = ColaConPrioridad<Registro>;
  using ColaGateway = ColaConPrioridad<Lectura>;
  auto abrirNodo = [&] {
    auto *c = new ColaNodo(discoNodo, "/n", "/a", 4, 100, 100);
    c->abrir();
    return c;
  };
  auto abrirGateway = [&] {
    auto *c = new ColaGateway(discoGateway, "/n", "/a", 4, 100, 100);
    c->abrir();
    return c;
  };
  ColaNodo *nodo = abrirNodo();
  ColaGateway *gateway = abrirGateway();
  std::set<std::string> medidos, enBackend;
  uint32_t secuencia = 0;
  const uint32_t hora = 1795960000u;

  auto paso = [&](bool medir, bool conFallos) {
    if (medir) {
      Registro r = registroDe(++secuencia, rand() % 3 ? TEMPERATURA : APERTURA,
                              5, SINCRONIZADO);
      if (nodo->agregar(r, r.tipo != TEMPERATURA)) {
        char id[LARGO_ID];
        idDeEvento(id, sizeof id, NODO, r.arranque, r.secuencia);
        medidos.insert(id);
      }
    }
    // BLE: leer, guardar y confirmar.
    Registro leido;
    if (nodo->primero(leido)) {
      Registro salida{};
      if (interpretarBle(reinterpret_cast<uint8_t *>(&leido), sizeof leido, hora, salida) ==
          Recibido::GUARDAR) {
        Lectura l;
        memcpy(l.mac, NODO, 6);
        l.registro = salida;
        bool guardada = gateway->agregar(l, salida.tipo != TEMPERATURA);
        if (guardada && !(conFallos && rand() % 5 == 0)) {  // confirmación perdida
          uint32_t s = salida.secuencia;
          nodo->sacarSi([s](const Registro &r) { return r.secuencia == s; });
        }
      }
    }
    // MQTT: publicar, guardar en el backend y recibir la respuesta.
    Lectura primera;
    if (gateway->primero(primera)) {
      char json[256], id[LARGO_ID];
      COMPROBAR(eventoAJson(primera, json, sizeof json));
      idDeLectura(primera, id);
      enBackend.insert(id);
      if (!(conFallos && rand() % 5 == 0)) {  // respuesta perdida
        std::string respondido = id;
        gateway->sacarSi([&](const Lectura &l) {
          char propio[LARGO_ID];
          idDeLectura(l, propio);
          return respondido == propio;
        });
      }
    }
  };

  for (int i = 0; i < 300; i++) {
    if (rand() % 30 == 0) discoNodo.autonomia = rand() % 60;
    if (rand() % 30 == 0) discoGateway.autonomia = rand() % 60;
    paso(rand() % 2, true);
    if (discoNodo.apagado) {
      discoNodo.encender();
      delete nodo;
      nodo = abrirNodo();
    }
    if (discoGateway.apagado) {
      discoGateway.encender();
      delete gateway;
      gateway = abrirGateway();
    }
  }
  discoNodo.encender();
  discoGateway.encender();
  for (int i = 0; i < 2000 && (nodo->tamano() || gateway->tamano()); i++) paso(false, false);
  COMPROBAR(nodo->tamano() == 0 && gateway->tamano() == 0);
  for (const auto &id : medidos) COMPROBAR(enBackend.count(id) == 1);
  delete nodo;
  delete gateway;
}

int main() {
  colaEnOrden();
  colaTrasReiniciar();
  colaLlena();
  colaSinIndice();
  colaConIndiceAtrasado();
  colaDeOtroFormato();
  colaConEscrituraFallida();
  for (unsigned semilla = 1; semilla <= 300; semilla++) colaConCortes(semilla);
  prioridad();
  protocolo();
  tapa();
  golpes();
  fallas();
  reloj();
  mensajes();
  recepcionBle();
  mensajesDeEvento();
  turnos();
  for (unsigned semilla = 1; semilla <= 200; semilla++) recorridoCompleto(semilla);
  printf("%d comprobaciones, %d fallos\n", comprobaciones, fallos);
  return fallos ? 1 : 0;
}
