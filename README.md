# Ramo de lirios · escultura de partículas 3D

Experiencia procedural con Three.js 0.180.0 y WebGL2. La mariposa crea un ramo rosado de partículas en cinco segundos; después el ramo gira permanentemente y la cámara admite zoom manual. No hay imágenes, videos, música ni controles visibles en la escena.

## Ejecutar

Abre `index.html` con **Live Server** de Visual Studio Code. También puedes ejecutar `npm start` o `node tests/server.cjs` y abrir http://127.0.0.1:4173. Este servidor opcional requiere Node.js; la página funciona sin Node en cualquier alojamiento estático.

No hay que ejecutar `npm install` ni compilar. Las importaciones, shaders y dependencias usan rutas relativas. Three.js está incluido localmente en `assets/libs/`, con versión fija y licencia MIT: no se necesita conexión con un CDN al abrir la página.

Para **GitHub Pages**, publica la raíz de la rama elegida. Se requiere servir la página por HTTP/HTTPS, como hace Live Server; abrir el HTML con `file://` no permite cargar correctamente módulos y shaders.

## Interacción

- Rueda hacia arriba: acercarse; hacia abajo: recuperar el encuadre completo.
- Dos dedos: acercar o alejar mediante pinch.
- Un clic, doble clic o toque individual no realiza ninguna acción.
- El zoom mueve una `PerspectiveCamera` y eleva suavemente su objetivo hacia las flores. No escala el canvas ni el ramo.
- Sólo una recarga inicia otra vez la construcción. El tamaño de ventana, el zoom y cambiar de pestaña conservan el estado. Al ocultar la pestaña se pausa el reloj para evitar saltos al regresar.

## Estructura

```text
index.html
css/style.css
js/
  main.js             Inicialización, único bucle RAF, calidad y limpieza
  config.js           Paleta y parámetros editables
  quality.js          Perfiles por capacidad y ajustes progresivos por FPS
  scene.js            WebGL e iluminación
  camera.js           Encuadre tridimensional y zoom amortiguado
  controls.js         Rueda y dos dedos
  animation.js        INTRO → BUILDING → COMPLETE
  bouquet.js          Composición de la cúpula floral
  bouquet-data.js     Preparación, transferencia e hidratación de buffers
  bouquet.worker.js   Generación fuera del hilo principal
  geometry.js         Teselación, normales y muestreo por área de superficie
  lilies.js           Seis pétalos UV, manchas, filamentos y anteras
  roses.js            Pétalos curvos distribuidos en espiral áurea
  leaves.js           Vegetación procedural
  wrapping.js         Papel plegado y base inferior
  ribbon.js           Cinta, nudo, lazadas y extremos tridimensionales
  particles.js        Nube de superficies, oclusión, ambiente y estela reutilizable
  butterfly.js        Morpho con cuatro alas articuladas e iridiscencia
  butterflyFlight.js  Curvas Catmull-Rom, vuelo libre y posado
shaders/
  particlesVertex.glsl
  particlesFragment.glsl
  particlesSteadyVertex.glsl
  surfaceVertex.glsl
  surfaceFragment.glsl
assets/libs/          Three.js 0.180.0 y su licencia
assets/original/      Respaldo del JPG anterior; no se carga en la escena
tests/                Servidor y pruebas de navegador
```

## Modelado y renderizado

La escultura tiene nueve lirios con seis pétalos y siete órganos interiores, diecinueve rosas de entre diecinueve y veintisiete pétalos, veintiocho hojas, cinco capas de papel y un moño completo. Los modelos florales tienen transformaciones independientes y se distribuyen en una cúpula de Fibonacci que incluye la parte posterior.

Las superficies UV se teselan una vez. Se muestrean sus triángulos proporcionalmente al área, con secuencias de baja discrepancia independientes por superficie que evitan acumulaciones aleatorias. Se priorizan labios de rosas, centros de lirios y bordes blancos sin aumentar el presupuesto de partículas. El resultado se agrupa en una única `BufferGeometry` y un `THREE.Points` dentro de `bouquetGroup`. Los modelos independientes se conservan como descriptores en `bouquetGroup.userData.models`; modificar posiciones o formas requiere regenerar los buffers al cargar.

Durante la formación, cada punto tiene posición inicial y final, color, tamaño, retraso, duración, normal, origen floral, velocidad, variación aleatoria, componente y opacidad. El vertex shader anima desplazamientos y remolinos desde la trayectoria de la mariposa y desde el espacio próximo a la superficie. Los pétalos se despliegan desde su centro. Al completar, se utiliza un shader estático y se liberan los atributos de construcción; sólo quedan posición, color, normal, tamaño y opacidad. Los shaders se precalientan antes de iniciar el reloj.

La segunda geometría, que antes escribía sólo profundidad, ahora es un soporte opaco coloreado de cada pétalo, hoja, pliegue y cinta. Se reutiliza esa misma pasada, sin añadir una esfera, silueta ni una copia completa del ramo. El soporte usa los colores y normales originales, ligeramente más oscuros que los puntos, con un grano fino anclado a la superficie y un revelado progresivo sincronizado con la llegada de las partículas. Los puntos siguen siendo circulares, reciben iluminación por normales y se limitan a 2,3 píxeles CSS de diámetro incluso al acercar la cámara. No se utiliza una fotografía, textura del ramo ni una nube plana.

La cámara utiliza `Box3`, una esfera envolvente y una envolvente convexa compacta de radio/altura para calcular el mismo encuadre de revolución de los vértices, sin retener un objeto por cada vértice. El límite próximo mantiene la cámara fuera del volumen floral. El punto de enfoque sube al hacer zoom.

El recorrido inicial interpola los once hitos temporales de la especificación sobre la curva tridimensional. El posado alterna entre tres lirios superiores, sin repetir inmediatamente el mismo. Al redimensionar se conservan tanto el zoom actual como su destino de amortiguación; también se actualiza la densidad de píxeles si cambia de monitor.

## Editar la experiencia

Modifica `js/config.js` para cambiar colores, cantidades, densidad, tamaño de puntos, iluminación, duración, velocidad de rotación, aleteo y sensibilidad del zoom. Las coordenadas y funciones de cada modelo están comentadas en español en sus módulos.

Los límites generales de `config.js` son 250.000 puntos en escritorio y 140.000 en móvil. `quality.js` selecciona un perfil alto, medio o bajo usando memoria, hilos, renderizador gráfico y FPS reales: hasta 250.000, 120.000 o 50.000 puntos iniciales, respetando siempre límites previos menores. Las reducciones sostenidas de FPS disminuyen gradualmente el rango de dibujo y el DPR sin reconstruir el ramo. Los mínimos de cada perfil son 80.000, 40.000 y 25.000 puntos. La densidad baja cambia la granularidad de la escultura; se conservan las superficies, la distribución floral y la paleta.

El DPR máximo de los perfiles es 1,75 / 1,25 / 1, sin superar los límites anteriores de escritorio/móvil; bajo carga mantenida puede bajar hasta 0,8. El perfil bajo utiliza teselación reducida en el soporte, conservando los contornos curvos con más muestras en los bordes, y evita MSAA. El soporte nunca se retira al reducir los puntos. La capacidad gráfica se consulta con un contexto de 1×1 que se libera inmediatamente antes de crear el renderizador definitivo.

La estela conserva un pool de hasta 180 ranuras, reducido a 80 en gama baja. Hay hasta 200, 120 o 70 estrellas según perfil; si la carga persiste, su rango visible también se reduce moderadamente. El parpadeo permanece en GPU y el fondo es independiente del zoom. Nunca se crean nuevas partículas indefinidamente.

La preparación se ejecuta en un worker y transfiere los buffers sin copiarlos. Como alternativa para alojamientos que bloquean workers, el muestreo se divide en bloques de 2048 puntos. La experiencia conserva un único bucle RAF y se pausa al ocultar la pestaña.

## Pruebas

Ejecuta `npm test` o `node tests/browser.cjs`. Requiere Node.js 22+ y Edge; `BROWSER_PATH` permite usar otro ejecutable Chromium. No necesita librerías de pruebas adicionales. Consulta `tests/README.md`.

La prueba comprueba resoluciones de 1920×1080, 1366×768, 1280×720, 768×1024, 390×844, 360×800 y 844×390; profundidad real, flores posteriores, seis pétalos por lirio, zoom real de cámara, clic y doble clic sin reinicio, pinch, recarga, persistencia después de 60 segundos, límites de encuadre, geometrías estables y ausencia de errores de consola. Guarda capturas y un informe en `verification/`, excluidos del repositorio.

Las pruebas sin GPU revisan además el vuelo y los pools durante 120 segundos, los perfiles de calidad, la equivalencia de datos visibles entre niveles de oclusión, las cantidades editables de flores, los once hitos de entrada y el encuadre en 24 ángulos para cada una de las seis resoluciones principales.

El diagnóstico original de optimización está en [PERFORMANCE.md](PERFORMANCE.md). La comparación de rendimiento y cobertura antes/después del relleno híbrido está en [DENSITY.md](DENSITY.md). `npm run test:performance` ejecuta mediciones de 60 segundos por caso, incluyendo CPU limitada a 4×. `npm run test:hybrid` comprueba el relleno en cuatro ángulos, tres niveles de zoom y siete resoluciones. Los resultados corresponden al renderizado por software disponible en el entorno de pruebas; no certifican el FPS de una GPU o teléfono físico.

## Aproximaciones y límites

Esta es una composición artística procedural basada en la descripción; no reproduce una grabación específica. El sombreado utiliza normales, iluminación de estudio y profundidad real, con oscuridad interior calculada en las rosas; no utiliza trazado de rayos ni sombras físicas entre todas las partículas. El vuelo usa envolventes conservadoras de colisión y una aproximación controlada al pétalo de posado; no es una simulación aerodinámica o de colisiones exactas entre alas y cada pétalo. La estela y parte de las partículas de formación comparten la trayectoria inicial, sin simular fuerzas físicas entre sí.

Se requiere WebGL2. El rendimiento depende de la GPU y del dispositivo: la prueba automatizada utiliza renderizado por software y emulación táctil, por lo que no certifica 60 FPS ni sustituye una revisión en teléfonos físicos. No hay un panel de error o compatibilidad visible; los fallos de inicialización se registran en la consola.

Documentación técnica: [Three.js](https://threejs.org/docs/), [ShaderMaterial](https://threejs.org/docs/pages/ShaderMaterial.html), [Points](https://threejs.org/docs/pages/Points.html).
