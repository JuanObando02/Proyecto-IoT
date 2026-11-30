#!/bin/sh
# Copia de seguridad de la base: una al arrancar y otra cada INTERVALO_S.
#   respaldo.sh          en bucle
#   respaldo.sh una      una sola copia
set -u

CARPETA="${CARPETA:-/respaldos}"
DIAS="${DIAS:-14}"
INTERVALO_S="${INTERVALO_S:-86400}"

copiar() {
  archivo="$CARPETA/iot-$(date -u +%Y%m%d-%H%M%S).dump"
  # Se escribe aparte: una copia a medias nunca parece completa.
  if pg_dump --format=custom --file="$archivo.parcial" && mv "$archivo.parcial" "$archivo"; then
    echo "Respaldo creado: $archivo ($(du -h "$archivo" | cut -f1))"
    # Solo se borran las antiguas cuando acaba de salir una buena.
    find "$CARPETA" -name 'iot-*.dump' -mtime +"$DIAS" -delete
  else
    rm -f "$archivo.parcial"
    echo "No se pudo crear el respaldo" >&2
    return 1
  fi
}

if [ "${1:-}" = "una" ]; then
  copiar
  exit
fi

trap 'exit 0' TERM INT
while true; do
  # Si falla, se reintenta pronto en vez de esperar al día siguiente.
  if copiar; then espera="$INTERVALO_S"; else espera=300; fi
  sleep "$espera" &
  wait $!
done
