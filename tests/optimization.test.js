import assert from 'node:assert/strict';
import * as THREE from '../assets/libs/three.module.js';
import { AdaptiveQuality, selectQuality } from '../js/quality.js';
import { CONFIG } from '../js/config.js';
import { buildBouquetData, hydrateBouquet } from '../js/bouquet-data.js';
import { ButterflyTrail, createAmbient } from '../js/particles.js';

assert.equal(selectQuality({ cores: 8, memory: 8 }), 'high');
assert.equal(selectQuality({ cores: 4, memory: 4 }), 'medium');
assert.equal(selectQuality({ cores: 2, memory: 2 }), 'low');
assert.equal(selectQuality({ cores: 16, memory: 16, software: true }), 'low');
const fast = new AdaptiveQuality('high');
for (let i = 0; i < 3600; i++) fast.update(1 / 60, i / 60);
assert.equal(fast.activeCount, fast.count, 'No degrada una animación estable a 60 FPS');
assert(fast.count <= 250000 && new AdaptiveQuality('high', true).count <= CONFIG.particles.mobile);
const slow = new AdaptiveQuality('low');
let previous = slow.activeCount;
for (let i = 0; i < 1200; i++) {
  slow.update(1 / 12, i / 12);
  assert(slow.activeCount <= previous && slow.activeCount >= slow.minimum);
  assert(previous - slow.activeCount < slow.count * .02, 'Reducción progresiva, sin saltos grandes');
  previous = slow.activeCount;
}
assert(slow.activeCount < slow.count && slow.ratio(3) <= 1);

const originalDetail = await buildBouquetData(6000, 1366, 768, false, 1);
const reducedOcclusion = await buildBouquetData(6000, 1366, 768, false, 3);
for (const key of Object.keys(originalDetail.geometry.attributes)) {
  assert.deepEqual(originalDetail.geometry.attributes[key].array, reducedOcclusion.geometry.attributes[key].array,
    `Los datos visibles de ${key} no cambian al simplificar la malla invisible`);
}
assert.deepEqual(originalDetail.models, reducedOcclusion.models);
assert.deepEqual(originalDetail.originalBounds, reducedOcclusion.originalBounds);
assert(reducedOcclusion.occlusion.index.length < originalDetail.occlusion.index.length / 2,
  'El relleno conserva bordes curvos y reduce la teselación longitudinal');
const cooperative = await buildBouquetData(6000, 1366, 768, true, 1);
assert.deepEqual(cooperative.geometry.attributes.aTargetPosition.array, originalDetail.geometry.attributes.aTargetPosition.array,
  'La preparación cooperativa y la preparación en worker generan el mismo resultado');
const hydrated = hydrateBouquet(reducedOcclusion);
assert.equal(hydrated.baked.geometry.attributes.position, hydrated.baked.geometry.attributes.aTargetPosition,
  'Una sola copia de las posiciones');
assert(hydrated.fit.radialEnvelope.length < 400, 'Encuadre compacto');

const trail = new ButterflyTrail(80), point = new THREE.Vector3();
const buffers = Object.values(trail.geometry.attributes).map(a => a.array.buffer);
for (let i = 0; i < 120 * 60; i++) {
  point.set(Math.sin(i / 60), i / 6000, Math.cos(i / 60));
  trail.update(i / 60, 1 / 60, point, false);
  assert(trail.index >= 0 && trail.index < 80);
}
assert.deepEqual(Object.values(trail.geometry.attributes).map(a => a.array.buffer), buffers);
assert.equal(trail.geometry.attributes.position.count, 80);
trail.setLimit(60);
assert.equal(trail.geometry.drawRange.count, 60);
const index = trail.index;
trail.update(121, 1, point, true);
assert.equal(trail.index, index, 'No emite al estar posada');
const ambient = createAmbient(70);
assert.equal(ambient.points.geometry.drawRange.count, 70);
const starPositions = ambient.points.geometry.attributes.position.array;
const xs = [], ys = [];
for (let i = 0; i < 70; i++) { xs.push(starPositions[i * 3]); ys.push(starPositions[i * 3 + 1]); }
assert(Math.min(...xs) < .1 && Math.max(...xs) > .9 && Math.min(...ys) < .1 && Math.max(...ys) > .9,
  'La reducción mantiene estrellas en todos los extremos');
for (const geometry of [hydrated.baked.geometry, hydrated.baked.occlusion, trail.geometry, ambient.points.geometry]) geometry.dispose();
trail.material.dispose(); ambient.points.material.dispose();
console.log('Calidad adaptativa, datos visibles intactos, worker/fallback, encuadre compacto y pools de 120 s: correctos.');
