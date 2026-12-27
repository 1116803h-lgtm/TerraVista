# Componentes de terceros

| Componente | Uso | Licencia |
|---|---|---|
| [DeepForest](https://github.com/weecology/DeepForest) (Weecology, pesos NEON 1.0.0) | Modelo de árboles, convertido a ONNX con `herramientas/convertir_retinanet.py` | MIT |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | Ejecuta los modelos | MIT |
| [geotiff.js](https://github.com/geotiffjs/geotiff.js) | Lee GeoTIFF | MIT |
| [exifr](https://github.com/MikeKovarik/exifr) | Lee metadatos | MIT |
| [proj4js](https://github.com/proj4js/proj4js) | Convierte coordenadas | MIT |
| [Awesome Spectral Indices](https://github.com/awesome-spectral-indices/awesome-spectral-indices) | Referencia de fórmulas | MIT |

`ejemplos/bosque.jpg` proviene de los datos de prueba de DeepForest (imagen aérea de NEON). `ejemplos/parcela_simulada.tif` es una imagen sintética.

DeepForest: Weinstein et al. (2020), *DeepForest: A Python package for RGB deep learning tree crown delineation*, Methods in Ecology and Evolution.
