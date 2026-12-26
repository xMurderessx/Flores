const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const directory = path.join(root, 'verification', 'performance');
const read = (version, name) => JSON.parse(fs.readFileSync(path.join(directory, `${version}-${name}.json`), 'utf8'));
const mib = n => (n / 1048576).toFixed(2);
const fixed = n => n.toFixed(2);
const names = ['desktop', 'mobile-cpu4'];
const rows = names.map(name => ({ name, before: read('before', name), after: read('after', name) }));
const lines = [
  '# Rendimiento: diagnóstico y mediciones reales',
  '',
  'Comparación obtenida con `tests/performance.cjs`, usando la versión anterior conservada localmente y la versión optimizada. Cada caso se midió durante más de 60 segundos, en primer plano y con el mismo navegador, viewport, DPR solicitado, perfil de CPU y secuencia de zoom: acercar aproximadamente a los 20 segundos y alejar a los 30.',
  '',
  '**Entorno:** Edge/Chromium headless sobre Windows, WebGL2 con ANGLE/SwiftShader (renderizado por software, sin una GPU física disponible para esta prueba). El perfil escritorio utiliza 1366×768, DPR 1, 8 hilos y 8 GB declarados, sin limitación adicional de CPU. El perfil móvil utiliza 390×844, DPR 2, emulación táctil, 2 hilos/2 GB declarados y CPU limitada a 4× mediante CDP. Estas señales declaradas prueban la selección automática; no convierten el equipo en un teléfono físico.',
  '',
  'Como el renderizador real es SwiftShader, el selector optimizado identifica capacidad gráfica baja en ambos casos. No deben interpretarse estas filas como mediciones físicas de una computadora de gama alta o de un celular real.',
  '',
  '| Caso | Segundos antes / después | FPS antes / después | ms por fotograma antes / después | p95 ms antes / después |',
  '|---|---:|---:|---:|---:|',
  ...rows.map(({ name, before: b, after: a }) => `| ${name === 'desktop' ? 'Escritorio, software' : 'Móvil emulado, CPU 4×'} | ${fixed(b.wallSeconds)} / ${fixed(a.wallSeconds)} | ${fixed(b.fps)} / ${fixed(a.fps)} | ${fixed(b.frameMs)} / ${fixed(a.frameMs)} | ${fixed(b.p95FrameMs)} / ${fixed(a.p95FrameMs)} |`),
  '',
  '| Caso | Heap JS tras GC, MiB antes / después | Arrays de escena, MiB antes / después | Inicio, ms antes / después |',
  '|---|---:|---:|---:|',
  ...rows.map(({ name, before: b, after: a }) => `| ${name} | ${mib(b.heapEnd.usedSize)} / ${mib(a.heapEnd.usedSize)} | ${mib(b.samples.at(-1).typedArrayBytes)} / ${mib(a.samples.at(-1).typedArrayBytes)} | ${b.startupMs} / ${a.startupMs} |`),
  '',
  '| Caso | Puntos del ramo al final, antes / después | Estrellas finales, antes / después | Capacidad del pool de estela, antes / después | Triángulos enviados, antes / después | Draw calls finales, antes / después |',
  '|---|---:|---:|---:|---:|---:|',
  ...rows.map(({ name, before: b, after: a }) => {
    const old = b.samples.at(-1), now = a.samples.at(-1);
    return `| ${name} | ${old.quality.activeCount} / ${now.quality.activeCount} | ${old.stars} / ${now.stars} | ${old.trailCapacity} / ${now.trailCapacity} | ${old.triangles} / ${now.triangles} | ${old.calls} / ${now.calls} |`;
  }),
  '',
  '## Qué significan las métricas',
  '',
  '- FPS y tiempo por fotograma proceden de intervalos reales de `requestAnimationFrame`, instrumentados de la misma forma en ambas versiones. El promedio es 1000 dividido por la media de los intervalos; p95 corresponde al percentil 95. No se usa el contador aproximado de FPS de la aplicación como fuente.',
  '- El heap se mide mediante `Runtime.getHeapUsage` después de una recolección explícita de basura. Los arrays de escena se contabilizan recorriendo los buffers únicos de las geometrías y evitando contar dos veces los compartidos. Estas cifras son parciales de memoria del proceso: no equivalen a toda la RAM de Edge ni a VRAM.',
  '- No se midió utilización porcentual ni tiempo exclusivo de una GPU física. La duración de la función de render incluye envío de órdenes y posibles esperas del controlador; no se presenta como tiempo puro de CPU o GPU.',
  '- Los perfiles `.cpuprofile`, métricas CDP, muestras de memoria cada cinco segundos, duración de callbacks, recuentos de recursos y errores se guardan en `verification/performance/`. Las capturas de las pruebas funcionales están en `verification/`.',
  '- Es una ejecución por caso y versión; no es un estudio estadístico. Los tiempos de inicio también dependen de cachés y compilación de shaders.',
  '',
  '## Causas encontradas',
  '',
  '1. La versión anterior arrancaba con 480.000 puntos en escritorio y conservaba al menos 250.000 incluso cuando los FPS eran muy bajos. La selección inicial dependía de móvil/escritorio, no de la capacidad gráfica real.',
  '2. El vertex shader seguía leyendo doce atributos y calculando interpolaciones, senos, cosenos y remolinos para todos los puntos después de completar el ramo. También se conservaban sus posiciones iniciales, velocidades y tiempos en memoria.',
  '3. La pasada invisible de profundidad enviaba cerca de 281.000 triángulos contando la escena completa, aun en dispositivos limitados. Tras la primera optimización, esta pasada seguía siendo un límite importante del renderizado por software.',
  '4. El encuadre retenía un objeto `Vector3` por vértice y recorría todos esos objetos al cambiar el viewport o la calidad. La preparación de superficies, muestreo y buffers también bloqueaba el hilo principal durante la carga.',
  '5. La estela ya tenía un pool fijo y las estrellas ya se agrupaban en una geometría con parpadeo GPU. No se encontraron bucles RAF duplicados, una acumulación indefinida de partículas ni sombras o postprocesado costosos. Estos dos efectos no eran el coste dominante.',
  '',
  'Los perfiles iniciales detectaron costes de arranque en `bake`, búsquedas de muestreo, compilación de shaders, creación de buffers y `CameraRig.resize`. Durante la animación, el muestreador de CPU mostró gran parte del tiempo principal inactivo, coherente con un límite de renderizado/controlador y no con cientos de miles de actualizaciones JavaScript por fotograma.',
  '',
  '## Cambios implementados',
  '',
  '- Preparación en un worker de módulo con transferencia de ArrayBuffers sin copiarlos. Si el alojamiento impide workers, el muestreo alternativo cede el hilo cada 2048 puntos.',
  '- Un único buffer de posiciones. Se evita crear arrays temporales por punto al calcular colores, velocidades y tiempos; los buffers de oclusión se reservan con tamaño exacto.',
  '- Shader de construcción sólo durante la introducción, con índices temporales que evitan procesar todos los puntos todavía invisibles. Al completar, se cambia a un shader estático precompilado y se liberan los atributos y materiales de construcción en CPU/GPU.',
  '- Envolvente convexa de radio y altura para calcular el mismo encuadre de revolución, sin conservar un vector por vértice. La cámara deja de recalcular su orientación cuando el zoom está asentado.',
  '- Perfiles alto, medio y bajo con límites de 250.000, 120.000 y 50.000 puntos iniciales; nunca se supera el límite previo si era menor. La estela tiene como máximo 180, 180 u 80 ranuras (sin aumentar las 180 anteriores); el fondo, 200, 120 o 70 estrellas.',
  '- Reducción progresiva según ventanas sostenidas de FPS, sin reconstruir flores. Se mantienen muestras distribuidas entre todas las piezas. El DPR respeta 1,75 / 1,25 / 1 como máximos de perfil y los límites previos más estrictos; bajo carga sostenida puede bajar hasta 0,8. Los mínimos adaptativos del ramo son 80.000, 40.000 y 25.000 según perfil.',
  '- Malla invisible de oclusión con detalle original en gama alta y teselación menor en media/baja, sin cambiar las superficies, colores o posiciones de los puntos visibles. En niveles reducidos se aplica un margen de profundidad pequeño para evitar recortar puntos en las superficies curvas.',
  '- Estela reutilizable, con emisión condicionada por tiempo y distancia, sin emisión al estar posada y con subidas parciales de buffers. Las estrellas siguen en una geometría y su movimiento/parpadeo continúan en GPU, independientes del zoom.',
  '- En gama baja, detectada por memoria, hilos o renderizado por software, se evita MSAA; el contorno suave de las partículas se conserva en su fragment shader. Una consulta gráfica de 1×1, liberada de inmediato, permite elegir esa opción antes de crear el contexto definitivo. Los perfiles medio/alto mantienen antialias del renderizador.',
  '- Se conserva un único bucle RAF, deltaTime, pausa al ocultar la pestaña, limpieza al salir, cámara y controles, secuencia de formación, rotación, paleta, modelos florales y recorrido/aleteo de la mariposa.',
  '',
  '## Verificación y límites',
  '',
  'La referencia anterior y la actual produjeron 12.000 muestras idénticas en todos los atributos de partículas, y la oclusión de máximo detalle también resultó idéntica. Las pruebas comparan además que cambiar el detalle de la malla invisible no cambie ningún atributo de las partículas visibles. Las formas y paletas originales se conservan; la densidad de puntos, el DPR y el detalle de oclusión sí varían automáticamente como parte de la calidad solicitada.',
  '',
  'Las simulaciones verifican 120 segundos de vuelo y pool sin crecimiento, cantidades de flores, estados, encuadre en 24 ángulos y calidad adaptativa. Las pruebas de navegador revisan todas las resoluciones solicitadas, zoom, pinch, clic/doble clic sin reinicio, recarga y permanencia después de 60 segundos.',
  '',
  'Durante las mediciones no hubo errores de consola. Tras completar la formación, los recuentos de geometrías y el tamaño de arrays de escena se mantuvieron estables. El heap fluctúa con GC y JIT: una prueba de un minuto no demuestra por sí sola ausencia universal de fugas.',
  '',
  rows.every(r => r.after.fps >= 30)
    ? '**Se superaron los 30 FPS de promedio en ambos casos con SwiftShader; no se certifican 60 FPS estables.** No se midieron teléfonos o GPU físicas. La limitación CDP de CPU y la emulación de viewport no equivalen a reducir uniformemente la potencia física de CPU, GPU y workers, ni sustituyen pruebas en hardware real.'
    : '**No se alcanzaron todos los objetivos de 30–60 FPS en SwiftShader.** Hay una mejora real y medible, pero no se certifica rendimiento de teléfonos o GPU físicas que no estuvieron disponibles. La limitación CDP de CPU y la emulación de viewport no equivalen a reducir uniformemente CPU, GPU y workers, ni sustituyen pruebas en hardware real.',
  '',
  '## Repetir las pruebas',
  '',
  'Ejecuta `npm test` para las pruebas funcionales y `npm run test:performance` para medir la versión actual durante al menos 60 segundos por caso. En PowerShell con scripts bloqueados puedes usar `npm.cmd`. `PERF_CASE=desktop` o `mobile-cpu4` permite seleccionar un caso mediante una variable de entorno; `BROWSER_PATH` permite otro ejecutable Chromium.',
  '',
  '`node tests/performance.cjs --before` utiliza la instantánea local de `verification/performance-before/`, que está excluida de Git. En una copia nueva del repositorio hay que preparar esa referencia antes de comparar. `node tests/performance-report.cjs` genera este documento desde los JSON medidos.',
  '',
  'Referencias técnicas: [Three.js BufferAttribute](https://threejs.org/docs/pages/BufferAttribute.html), [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html), [Web Workers en MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers).',
  ''
];
fs.writeFileSync(path.join(root, 'PERFORMANCE.md'), lines.join('\n'));
console.log('PERFORMANCE.md generado con las métricas medidas.');
