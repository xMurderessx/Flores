Ejecuta `node tests/browser.cjs` con Node.js 22 o superior y Edge instalado.
`BROWSER_PATH` permite indicar otra instalación de Chromium. No se requieren paquetes npm.

El navegador de prueba sólo abre el servidor local. Utiliza SwiftShader para probar WebGL2 en este entorno sin GPU disponible; su FPS no representa el de un dispositivo físico. El sandbox del navegador se desactiva únicamente en este proceso de pruebas restringido.

La prueba completa espera más de 60 segundos de animación. Comprueba estados, volumen, distribución posterior, pétalos, límites de encuadre, zoom real de cámara, clic, doble clic, pinch, recarga y cantidad estable de geometrías. Guarda capturas y `report.json` en `verification/`.

`node tests/flight.test.js` simula 120 segundos a 60 pasos por segundo, sin WebGL: verifica continuidad de posición, aproximación, posado de más de un segundo, seguimiento del pétalo durante la rotación, despegue y permanencia del estado COMPLETE.

`node tests/review.test.js` comprueba las cantidades configurables de flores, la conservación del zoom durante un resize, el encuadre completo en 24 ángulos y las seis resoluciones solicitadas, y los once hitos temporales de la entrada de la mariposa.

`node tests/optimization.test.js` verifica selección de calidad por capacidad, reducción progresiva sin aumentos, identidad de los atributos visibles al cambiar la oclusión, preparación cooperativa, buffers compartidos, pool durante 120 segundos y estrellas repartidas en toda la pantalla. `npm test` ejecuta las cuatro pruebas.

`node tests/performance.cjs` mide dos casos de al menos 60 segundos cada uno: escritorio y móvil con CPU limitada a 4×. Registra intervalos RAF, perfiles CPU de carga y animación, heap antes/después de GC, muestras de buffers, partículas, draw calls y memoria. La salida queda en `verification/performance/`. Para seleccionar un caso en PowerShell: `$env:PERF_CASE='mobile-cpu4'; node tests/performance.cjs`. La medición de la referencia anterior usa `--before` y requiere la instantánea local `verification/performance-before/`, excluida de Git. `node tests/performance-report.cjs` genera [PERFORMANCE.md](../PERFORMANCE.md) desde los datos reales.

`node tests/browser.cjs --smoke` omite la espera de 60 segundos.

`node tests/hybrid.test.js` comprueba el relleno por superficie, la identidad de sus coordenadas con el modelo original, la cobertura íntegra de cada dominio UV sin puentes entre pétalos, y el reparto de puntos al reducir el LOD. Está incluido en `npm test`.

`npm run test:hybrid` inspecciona el resultado en 84 vistas: siete resoluciones, cuatro ángulos y zoom 1×/2×/3×. Una máscara de las propias superficies permite contar los píxeles negros interiores; también comprueba el soporte sin dibujar puntos y la pantalla inicial negra. No añade controles a la aplicación. Si existe `verification/hybrid-before/`, compara además ocho vistas de referencia. Las capturas y el informe quedan en `verification/hybrid/`.

`tests/performance.cjs` permite `PERF_BASELINE` y `PERF_OUTPUT` para comparar otra instantánea sin sobrescribir la medición original de optimización. Los resultados medidos de esta revisión y su metodología están en [DENSITY.md](../DENSITY.md); `node tests/hybrid-report.cjs` regenera ese documento.
