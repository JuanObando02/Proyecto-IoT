// La MAC WiFi identifica al gateway; una clave guardada en NVS lo autentica.
#pragma once

// Lee la clave o, en el primer arranque, la genera. Llamar con el WiFi ya
// encendido: así el generador aleatorio del ESP32 es de verdad aleatorio.
void identidadIniciar();

const char *identidadMac();    // «AA:BB:CC:DD:EE:FF»
const char *identidadClave();  // 64 caracteres hexadecimales
const char *identidadHuella(); // la que se compara en la web antes de aprobar
