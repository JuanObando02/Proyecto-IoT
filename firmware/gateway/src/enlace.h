// MQTT con TLS contra el broker (docs/PROTOCOLO.md, sección 3).
#pragma once

#include <stddef.h>

// Lo que llega por los temas suscritos.
struct Entrante {
  bool esConfig;  // si no, es una respuesta a un evento
  size_t largo;
  char *datos;  // terminado en nulo; se libera con enlaceLiberar
};

void enlaceIniciar();
void enlaceArrancar();
void enlaceParar();
bool enlaceArrancado();
// Conectado y con las dos suscripciones hechas.
bool enlaceListo();
// `true` una sola vez tras cada rechazo por no autorizado (CONNACK 5).
bool enlaceFueRechazado();
// `true` una sola vez tras cada conexión.
bool enlaceRecienConectado();
bool enlaceRecibir(Entrante &mensaje);
void enlaceLiberar(Entrante &mensaje);
bool enlacePublicarEstado(const char *json);
bool enlacePublicarEvento(const char *json);
