// La lista de nodos que atiende este gateway. Llega por MQTT y se guarda en NVS
// para arrancar sin red con la última conocida.
#pragma once

#include <stddef.h>
#include <stdint.h>

#include "mensajes.h"

struct Nodo {
  uint8_t mac[6];
  char codigo[51];
};

struct ListaDeNodos {
  size_t cuantos;
  Nodo nodos[iot::MAXIMO_NODOS];
};

void nodosIniciar();
// Aplica un mensaje de `config`; uno vacío borra la lista. Si no es válido no
// cambia nada.
bool nodosAplicar(const char *json);
// Copia de la lista actual (la consultan dos tareas).
ListaDeNodos nodosActuales();
