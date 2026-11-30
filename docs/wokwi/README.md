# Diagramas en Wokwi

Los montajes se definen en [generar.mjs](generar.mjs), que produce las imágenes (con las piezas oficiales de [Wokwi](https://wokwi.com)) y los archivos para abrirlos allí.

| Montaje | Imagen | Para Wokwi |
|---|---|---|
| Nodo | [wokwi-nodo.png](../img/diagramas/wokwi-nodo.png) | [nodo.diagram.json](nodo.diagram.json) |
| Gateway | [wokwi-gateway.png](../img/diagramas/wokwi-gateway.png) | [gateway.diagram.json](gateway.diagram.json) |

**Abrir en Wokwi:** en [wokwi.com](https://wokwi.com), crear un proyecto ESP32, abrir la pestaña `diagram.json` y pegar el contenido del archivo. Wokwi no tiene el reloj DS3231: allí aparece un DS1307, que se conecta con los mismos cuatro pines (en la imagen se dibuja el DS3231).

**Regenerar** tras un cambio (desde esta carpeta; usa Microsoft Edge, o `NAVEGADOR=chrome`):

```bash
npm install
npm run generar
```

Son diagramas de conexión: no se ha simulado el firmware en Wokwi.
