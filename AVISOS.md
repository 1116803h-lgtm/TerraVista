# Componentes de terceros

| Componente | Uso | Licencia |
|---|---|---|
| [DeepForest](https://github.com/weecology/DeepForest) (Weecology, pesos NEON 1.0.0) | Modelo de árboles, convertido a ONNX con `herramientas/convertir_retinanet.py` | MIT |
| [DeepForest Livestock](https://huggingface.co/weecology/deepforest-livestock) (Weecology) | Modelo de ganado, convertido a ONNX con el mismo programa | La página del modelo no indica licencia; el proyecto DeepForest es MIT |
| [DeepForest Alive/Dead](https://huggingface.co/weecology/cropmodel-deadtrees) (Weecology) | Clasificador de copas vivas o secas, convertido con `herramientas/convertir_vivos.py`. Entrenado con NEON y [deadtrees.earth](https://deadtrees.earth) (CC BY 4.0; Sharma et al., 2026) | MIT |
| [DINOv2 small](https://huggingface.co/facebook/dinov2-small) (Meta) | Rasgos generales para entrenar modelos propios, convertido con `herramientas/convertir_general.py` | Apache 2.0 |
| [Aerial Cars Detection](https://huggingface.co/datasets/UAV4GEO/GeoDeep-Models) (Deepness, publicado por GeoDeep) | Modelo de vehículos. No se incluye aquí: el navegador lo descarga de su sitio | El repositorio indica Apache 2.0; entrenado con ITCVD |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | Ejecuta los modelos | MIT |
| [geotiff.js](https://github.com/geotiffjs/geotiff.js) | Lee GeoTIFF | MIT |
| [exifr](https://github.com/MikeKovarik/exifr) | Lee metadatos | MIT |
| [proj4js](https://github.com/proj4js/proj4js) | Convierte coordenadas | MIT |
| [Awesome Spectral Indices](https://github.com/awesome-spectral-indices/awesome-spectral-indices) | Referencia de fórmulas | MIT |

`ejemplos/bosque.jpg` proviene de los datos de prueba de DeepForest (imagen aérea de NEON). `ejemplos/potrero.jpg` es de *Annotated Cows in Aerial Images* ([Zenodo 14219057](https://zenodo.org/records/14219057), original de G.J. Franke y S. Mucher), licencia CC BY 4.0. `ejemplos/parcela_simulada.tif` es una imagen sintética.

DeepForest: Weinstein et al. (2020), *DeepForest: A Python package for RGB deep learning tree crown delineation*, Methods in Ecology and Evolution.
