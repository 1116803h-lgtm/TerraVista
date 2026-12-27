# TerraVista

Análisis de fotos de drone, ortofotos y levantamientos multiespectrales desde el navegador. No hay servidor: las imágenes se procesan en tu equipo y no se suben a ningún lado.

**Abrir el programa:** https://1116803h-lgtm.github.io/TerraVista/

## Qué hace

| Función | Cómo | Estado |
|---|---|---|
| Contar árboles | Red neuronal DeepForest | Medido con imágenes anotadas |
| Contar ganado | Red neuronal DeepForest Livestock | Medido con fotos de drone anotadas |
| Contar vehículos | Red neuronal YOLOv7 del proyecto Deepness, se descarga de su sitio | Medido con fotos de estacionamientos |
| Entrenar modelos propios | Aprende de un conteo corregido, en el navegador | Medido con autos, vacas y árboles |
| Contar plantas de cultivo | Umbral automático de verdor (NDVI, o ExG con cámara normal) y separación de plantas que se tocan | Probado con una parcela simulada |
| Contar otra cosa | Marcas 3 o más ejemplos y busca objetos de color y tamaño parecidos | Preliminar: conviene revisar el resultado |
| Separar por especie o tipo | Etiquetas algunos objetos y clasifica el resto por color, textura y tamaño | Preliminar: sin validar con especies reales |
| Separar árboles vivos y secos | Red neuronal DeepForest Alive/Dead sobre cada árbol contado | Revisado a ojo en 2 fotos de drone a 1.4 cm por píxel: acertó en 32 de 33 copas claras |
| Área de copa | Traza el contorno de cada planta o árbol contado y calcula su superficie y la cobertura | Medido con una parcela simulada |
| Índices | 20 índices según las bandas disponibles, con áreas por clase | Fórmulas comparadas con Awesome Spectral Indices |
| Calculadora de bandas | Fórmulas propias con capas e índices de una o varias imágenes, con condiciones y fórmulas guardadas | Resultado comparado con NumPy; alineación probada con tomas simuladas |
| Grietas en pavimento | Líneas delgadas más oscuras que su entorno | Medido con CrackForest |

Todo conteo se puede limitar a una o varias zonas dibujadas (toca *Zona* otra vez para agregar más) y corregir a mano (agregar y quitar). Con varias zonas se ve el conteo de cada una y el total; se les puede poner nombre, y ese nombre sale en el CSV y el GeoJSON. Un objeto que cae en dos zonas encimadas se cuenta una sola vez, en la primera.

**Vivos y secos.** Cuenta los árboles y toca *Separar vivos y secos*. Solo revisa los árboles que ya están contados: donde los secos están muy juntos, el conteo de árboles se salta muchos, así que agrégalos a mano o entrena un modelo con ellos. *Seco* significa que se ve sin hojas, gris o café: un árbol en reposo o con follaje de otoño también puede salir así. Los dudosos se avisan, y la probabilidad de cada uno sale en el CSV.

## Qué abre

- **Fotos** JPG o PNG. Si traen altura y focal en sus metadatos, el tamaño de píxel se calcula solo. La altura es respecto al punto de despegue, y en fotos recortadas el cálculo no es válido: corrígelo a mano.
- **Ortofotos GeoTIFF**, también grandes: se leen por partes. Reconoce UTM en WGS84, NAD83, Mexico ITRF92 e ITRF2008.
- **Foto RGB y bandas sueltas** (Mavic 3M, Phantom 4 Multispectral, MicaSense): selecciona juntos el JPG y los TIFF de una sola toma. También puedes combinar ortofotos del mismo lugar y sistema de coordenadas con *Agregar capas de otro archivo*. El programa los alinea, y en cámaras DJI corrige ganancia, exposición e irradiancia con los metadatos.

## Entrenar un modelo propio

En la pestaña **Entrenar**. No hace falta contar antes.

1. Marca cada elemento con *Recuadro*, *Polígono* o *Mano alzada*. Para objetos inclinados, irregulares o pegados usa polígono o mano alzada. También puedes traer los objetos de un conteo ya corregido.
2. Indica si marcaste todos los de la imagen (o de las zonas dibujadas) o solo algunos. Si fueron solo algunos, encierra con *Fondo* partes donde no haya ninguno; mientras más variadas, menos errores.
3. Ponle nombre y entrena. Hacen falta 5 elementos; con 20 o más se aparta una parte de la imagen para medir el acierto.
4. El modelo aparece en *Contar*. Para mejorarlo, marca otra imagen y en *Más opciones > Partir de* elige *Seguir entrenando*: conserva lo aprendido de las anteriores.

Para distinguir tipos o especies, escribe en *Más opciones* el tipo de lo que vas a marcar y cámbialo entre un grupo y otro.

El programa elige cómo aprender según la forma: los objetos compactos (autos, copas, animales) por su centro, y los alargados o irregulares (macrotúneles, techos, hileras) por su contorno, que también entrega su superficie.

### Guardar modelos en el repositorio

En *Contar*, cada modelo propio tiene *Subir al repositorio*: descarga el archivo y abre la página de GitHub para subirlo a [`modelos/propios/`](modelos/propios). Al terminar la publicación aparece en *Modelos del repositorio* para cualquiera que abra TerraVista.

Es un entrenamiento ligero: una red pequeña aprende sobre los rasgos de una red grande que no cambia. Tarda de medio minuto a unos minutos sin tarjeta gráfica. Los modelos se guardan en el navegador; *Descargar* los respalda en un archivo `.tvmodelo` que se puede cargar en otro equipo.

También puedes cargar un detector entrenado fuera (por ejemplo YOLO en Google Colab) exportado a **ONNX**, con entrada cuadrada fija y salida de cajas. Las clases y la resolución se leen del archivo; si no trae resolución, escribe cuántos cm por píxel usaste al entrenar.

## Calculadora de bandas

Está en la pestaña Índices. Las capas multiespectrales se llaman `R`, `G`, `B`, `RE`, `NIR`; las de la foto normal, `RGB_R`, `RGB_G`, `RGB_B`. También puedes usar índices dentro de la fórmula:

```
nd(NIR, RE)
NDVI - GNDVI
si(NDVI > 0.4, NDRE, 0)
RGB_G / (RGB_R + RGB_G + RGB_B)
```

La foto RGB no está calibrada como las bandas multiespectrales. Al mezclarlas, compara zonas entre sí y no valores absolutos.

## Qué exporta

CSV y GeoJSON con coordenadas, el valor del índice y el área de copa de cada objeto (con su contorno en el GeoJSON), GeoTIFF del índice, CSV de áreas por clase e imagen PNG.

## Precisión medida

| Prueba | Precisión | Exhaustividad |
|---|---|---|
| Árboles, bosque de coníferas a 10 cm/px (279 copas anotadas, IoU 0.4) | 73 % | 83 % |
| Ganado, 5 fotos de drone entre 13 y 80 m de altura (58 vacas anotadas, IoU 0.4) | 89 % | 83 % |
| Grietas, 118 fotos de CrackForest (tolerancia de 4 px) | 93 % | 74 % |

Entrenamiento propio, en imágenes que no se usaron para entrenar. Aquí un acierto es un centro marcado dentro del objeto real, y F1 combina precisión y exhaustividad:

| Entrenado con | Probado en | Original | Entrenado |
|---|---|---|---|
| Una foto con 110 autos, sin modelo previo | 199 autos en 3 fotos | — | F1 0.89 |
| La misma y otra foto más, 218 autos | Las mismas 3 fotos | — | F1 0.90 |
| Una foto con 19 vacas, desde Ganado | 14 vacas en 2 fotos | F1 0.92 | F1 0.96 |
| Parte de un bosque, desde Árboles | 163 copas del resto | F1 0.83 | F1 0.79 |

Macrotúneles, por contorno: con 9 marcados en una captura de pantalla de 1,005 px de ancho encontró 15 de los 16 completos de esa misma imagen, sin marcar nada de más. Falta probarlo en imágenes distintas.

Entrenar sirve sobre todo para objetos nuevos o para imágenes distintas a las del modelo original. Donde el original ya funciona bien, puede no mejorar: el programa compara ambos y lo dice. En una prueba con autos claros y oscuros acertó el tipo en 86 de 93. El modelo de vehículos ya incluido obtuvo F1 0.90 en esas mismas fotos de autos.

Precisión: de lo que marcó, cuánto era correcto. Exhaustividad: de lo que había, cuánto encontró. La prueba de ganado usa pocas fotos, todas de vacas en potreros de Países Bajos o Polonia, y parte de ese conjunto se usó para entrenar el modelo. No distingue razas ni especies. El modelo de árboles se entrenó con bosques de Estados Unidos y estas imágenes vienen de ese mismo proyecto, así que en huertas o selva en México puede rendir distinto. Las fotos de CrackForest se tomaron cerca del suelo, no desde drone.

En la parcela simulada, el área de copa sumó 686 m² y la real era 684 m².

## Límites que conviene conocer

- El área de copa es la superficie vista desde arriba, no el índice de área foliar (LAI). Con pasto verde alrededor o copas en sombra el contorno se equivoca: revísalo en la imagen.
- NDVI y NDRE señalan plantas con problemas, pero no dicen cuál es la enfermedad: eso se confirma en campo.
- La humedad del suelo no se mide con cámaras multiespectrales comunes. NDMI necesita SWIR, y el estrés hídrico se ve mejor con cámara térmica.
- Para ver grietas finas hacen falta unos 3 mm por píxel o menos.

## Usarlo en tu equipo

```
python -m http.server 8000
```

y abre http://localhost:8000. Sin compilación ni dependencias que instalar. Cada modelo (de 24 a 66 MB) se descarga la primera vez y queda guardado en el navegador. Con WebGPU el conteo es más rápido; sin él, unos 2 segundos por cada cuadro de 40 × 40 m.

Los programas y modelos de terceros están en [AVISOS.md](AVISOS.md).
