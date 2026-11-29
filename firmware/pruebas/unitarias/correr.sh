#!/bin/sh
# Compila y ejecuta las pruebas en el computador. Necesita g++.
# Sin g++ en Windows, desde la raíz del repositorio:
#   docker run --rm -v "$PWD/firmware:/f" alpine sh -c "apk add -q g++ && sh /f/pruebas/unitarias/correr.sh"
set -eu
aqui="$(cd "$(dirname "$0")" && pwd)"
comun="$aqui/../../comun/src"
salida="$(mktemp -d)"
trap 'rm -rf "$salida"' EXIT
# shellcheck disable=SC2086
g++ -std=c++17 -Wall -Wextra -Werror -g ${CXXFLAGS:-} -I "$comun" \
  -DEJEMPLOS="\"$aqui/ejemplos\"" \
  "$aqui/pruebas.cpp" "$comun/cola.cpp" -o "$salida/pruebas"
"$salida/pruebas"
