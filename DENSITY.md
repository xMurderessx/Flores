# Relleno híbrido y densidad visual

Esta revisión corrige exclusivamente la continuidad de las superficies y la finura/distribución de sus partículas. Se mantienen los modelos originales, sus posiciones, cantidad, tamaño, orientación y paletas; el fondo, los controles, el vuelo, el aleteo, la estela, las estrellas y el sistema de calidad adaptativa conservan su código.

## Dos capas con las mismas llamadas de dibujo

La malla que antes escribía únicamente profundidad ahora aporta un relleno opaco ligeramente más oscuro. Se genera un parche por cada superficie paramétrica original de pétalo, hoja, filamento, papel y cinta, combinados en un solo BufferGeometry. Sus vértices proceden de las coordenadas originales, con sus colores, normales y UV. No hay una esfera ni una silueta de fondo y ningún triángulo conecta parches diferentes.

El material opaco conserva las luces por normales, sombras relativas, bordes blancos y gradientes originales. El grano procedural permanece anclado a las UV, con detalle fino limitado por la resolución. Los puntos reales forman la capa superior, con pequeñas variaciones de brillo y bordes circulares suaves. La conversión de color del soporte se calcula por vértice para evitar repetir potencias en cada píxel.

Los contornos de rosas y pliegues conservan más muestras que sus zonas interiores ocultas. Las filas de distinta densidad se cosen sin grietas. La baja complejidad longitudinal, worker, transferencias de buffers, shaders de estado final y presupuestos adaptativos se mantienen. El soporte permanece completo aunque se reduzcan los puntos visibles.

El muestreo de puntos sigue siendo proporcional al área, con importancia moderada para centros de lirios y bordes blancos, menos peso en las bases ocultas de rosas y secuencias de baja discrepancia por superficie. Esto evita acumulaciones aleatorias y mantiene muestras repartidas al reducir el rango de dibujo. No se realiza un descarte permanente de la parte posterior, ya que el ramo sigue girando 360°.

El tamaño sigue la distancia de cámara, resolución y densidad, con un máximo de 2,3 píxeles CSS. Se retiró la compensación agresiva que agrandaba los puntos para intentar cubrir agujeros: ahora esa continuidad la aporta la superficie base.

## Construcción sincronizada

El soporte utiliza los mismos tiempos por componente que los puntos. Durante el tramo final de llegada de cada región se revela con cobertura granular progresiva; los pétalos también siguen el despliegue desde su centro. El soporte no aparece completo antes de tiempo. Tras cinco segundos pasa a un shader estático y se liberan sus atributos de formación. PolygonOffset y el pequeño margen de profundidad existente mantienen los puntos por encima sin parpadeo de superficies coincidentes.

## Comprobación de continuidad

La prueba en navegador revisó 84 vistas de la versión final: siete resoluciones, cuatro ángulos de giro y tres niveles de zoom. Incluye las seis resoluciones solicitadas y 844×390. También comprueba una pantalla inicial negra y captura pasos de formación.

| Medición sobre interiores geométricos | Resultado |
|---|---:|
| Antes, ocho vistas de referencia | 42.245% |
| Después, las mismas ocho vistas | >99,99% |
| Mínimo entre todas las vistas nuevas | >99,99% |
| Soporte sin dibujar los puntos | >99,99% |

El porcentaje es la proporción de píxeles con color dentro de una máscara de las propias superficies, no una opacidad de material ni un porcentaje de toda la pantalla. Los huecos naturales entre parches están fuera de la máscara y se conservan. La referencia y la versión final usan sus propias mallas optimizadas de soporte. No es una medición de reconocimiento botánico ni de similitud con una fotografía.

Las pruebas de datos verifican que todos los parches cubren su dominio UV completo, no enlazan superficies diferentes y conservan sus coordenadas originales. También revisan colores y normales finitos, tiempos de construcción, reparto por componente y presencia de todas las piezas al reducir el LOD.

## Rendimiento antes y después

Mediciones nuevas de al menos 60 segundos por caso, usando como referencia la versión optimizada inmediatamente anterior a este relleno. Se mantuvo el mismo protocolo: Edge/Chromium headless, WebGL2 por software ANGLE/SwiftShader, zoom hacia dentro alrededor de los 20 segundos y hacia fuera a los 30. Escritorio: 1366×768 y DPR solicitado 1. Móvil emulado: 390×844, DPR solicitado 2, dos hilos/2 GB declarados y CPU limitada a 4×. El mismo adaptador automático de calidad funciona en ambas versiones.

| Caso | Segundos antes / después | FPS antes / después | ms/fotograma antes / después | Draw calls finales antes / después |
|---|---:|---:|---:|---:|
| desktop | 60.32 / 60.31 | 29.04 / 31.61 | 34.44 / 31.64 | 12 / 12 |
| mobile-cpu4 | 60.37 / 60.34 | 32.40 / 35.22 | 30.87 / 28.40 | 12 / 12 |

| Caso | Heap JS tras GC, MiB antes / después | Arrays referenciados, MiB antes / después | Puntos finales antes / después | Triángulos finales antes / después |
|---|---:|---:|---:|---:|
| desktop | 3.85 / 3.84 | 3.08 / 4.53 | 26385 / 38720 | 47140 / 62762 |
| mobile-cpu4 | 3.86 / 3.86 | 3.08 / 4.53 | 50000 / 50000 | 47140 / 62762 |

Los presupuestos máximos de puntos no subieron: el adaptador puede conservar un número diferente de puntos según los FPS. El relleno añade los atributos necesarios de color/normal/UV a la malla existente y algo de teselación en sus contornos; no duplica toda la escultura ni añade draw calls. El tamaño menor de los puntos y la conversión de color por vértice compensan ese coste. Los bytes de arrays son memoria referenciada por geometrías, no toda la RAM ni VRAM del navegador.

Estas ejecuciones no mostraron pérdida de FPS promedio frente a la referencia y no registraron errores de consola. Son mediciones de una ejecución por caso en software, sujetas a variación del equipo; no garantizan cifras idénticas en todo hardware físico. La emulación de CPU/viewport no equivale a un teléfono real.

## Archivos y reproducción

- `js/geometry.js`: colores y normales del soporte, muestreo uniforme y teselación de contornos.
- `js/particles.js`: reemplazo del antiguo material de profundidad por los dos estados del material de relleno.
- `js/main.js` y los dos vertex shaders de puntos: ajuste exclusivo de tamaño de las partículas del ramo.
- `shaders/surfaceVertex.glsl` y `surfaceFragment.glsl`: relleno, iluminación, grano y revelado.
- `tests/hybrid.test.js` y `hybrid-browser.cjs`: integridad geométrica, cobertura y capturas. `npm run test:hybrid` funciona también sin instantánea anterior; en ese caso sólo verifica la versión actual.

Los datos originales de esta revisión están en `verification/hybrid-performance/` y las capturas/máscaras medidas en `verification/hybrid/`, excluidos de Git. La instantánea anterior está en `verification/hybrid-before/`. Para repetir el antes/después en PowerShell: establece `$env:PERF_BASELINE="verification/hybrid-before"` y `$env:PERF_OUTPUT="verification/hybrid-performance"`; ejecuta `node tests/performance.cjs --before` y después `node tests/performance.cjs`. No ejecutes ambos benchmarks simultáneamente.

`npm test` ejecuta las pruebas funcionales y de optimización. `node tests/hybrid-report.cjs` regenera este informe desde los resultados medidos. La página sigue abriéndose mediante Live Server, con rutas relativas y sin dependencias nuevas.
