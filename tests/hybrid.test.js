import assert from 'node:assert/strict';
import * as THREE from '../assets/libs/three.module.js';
import { buildBouquetData, hydrateBouquet } from '../js/bouquet-data.js';
import { modelBouquet } from '../js/bouquet.js';

const data = await buildBouquetData(18000, 1366, 768, false, 3);
const { baked, models } = hydrateBouquet(data);
const surface = baked.occlusion;
for (const name of ['position', 'aColor', 'aNormal', 'aUV', 'aComponent', 'aOrigin', 'aDelay', 'aDuration']) {
  const attribute = surface.attributes[name];
  assert(attribute && attribute.count === surface.attributes.position.count, name);
  assert(attribute.array.every(Number.isFinite), `Atributo finito: ${name}`);
}
const components = new Set(surface.attributes.aComponent.array);
assert.deepEqual([...components].sort(), [0, 1, 2, 3, 4, 5], 'Rellena base, moño, papel, hojas, rosas y lirios');
const color = surface.attributes.aColor.array;
for (let i = 0; i < color.length; i += 3) assert(Math.max(color[i], color[i + 1], color[i + 2]) > 0);
const source = modelBouquet();
const uv = surface.attributes.aUV.array;
const starts = [];
for (let i = 0; i < uv.length; i += 2) if (uv[i] === 0 && uv[i + 1] === 0) starts.push(i / 2);
assert.equal(starts.length, source.surfaces.length, 'Un parche de relleno por superficie original');
starts.push(surface.attributes.position.count);
const domains = new Uint16Array(surface.attributes.position.count), areas = new Float64Array(starts.length - 1);
for (let patch = 0; patch < starts.length - 1; patch++) {
  const original = source.surfaces[patch], [nu, nv] = original.segments;
  for (let i = starts[patch]; i < starts[patch + 1]; i++) {
    domains[i] = patch;
    const vertex = Math.round(uv[i * 2] * nu) * (nv + 1) + Math.round(uv[i * 2 + 1] * nv);
    for (let axis = 0; axis < 3; axis++) {
      const expectedPosition = original.geometry.attributes.position.array[vertex * 3 + axis] - baked.center.getComponent(axis);
      assert(Math.abs(surface.attributes.position.array[i * 3 + axis] - expectedPosition) < 1e-6,
        'El relleno sigue las coordenadas originales, sin cambiar la forma');
    }
  }
}
const indices = surface.index.array;
for (let i = 0; i < indices.length; i += 3) {
  const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
  assert(domains[a] === domains[b] && domains[b] === domains[c], 'No une huecos naturales entre pétalos o flores');
  const abx = uv[b * 2] - uv[a * 2], aby = uv[b * 2 + 1] - uv[a * 2 + 1];
  const acx = uv[c * 2] - uv[a * 2], acy = uv[c * 2 + 1] - uv[a * 2 + 1];
  areas[domains[a]] += Math.abs(abx * acy - aby * acx) * .5;
}
assert([...areas].every(area => Math.abs(area - 1) < 1e-6), 'Cada parche cubre todo su dominio UV sin grietas');
const expected = source.models.map(m => ({ name: m.name, position: m.position.toArray(), scale: m.scale.toArray(), quaternion: m.quaternion.toArray() }));
assert.deepEqual(models.map(m => ({ name: m.name, position: m.position.toArray(), scale: m.scale.toArray(), quaternion: m.quaternion.toArray() })), expected,
  'Composición, cantidad, posiciones, tamaño y orientación originales');

// El prefijo usado por calidad adaptativa debe incluir todas las piezas.
const pointComponents = baked.geometry.attributes.aComponent.array;
const prefixCounts = new Uint32Array(6);
for (let i = 0; i < pointComponents.length / 2; i++) prefixCounts[pointComponents[i]]++;
assert([...prefixCounts].every(n => n > 100), 'Muestreo repartido incluso al reducir el rango de dibujo');
const counts = new Uint32Array(6);
for (const component of pointComponents) counts[component]++;
const shares = [.04, .055, .16, .04, .36, .345];
for (let i = 0; i < shares.length; i++) assert(Math.abs(counts[i] / pointComponents.length - shares[i]) < .012,
  `Se conserva el reparto por componente ${i}`);

// El soporte se forma una única vez y usa los mismos límites temporales.
for (let i = 0; i < surface.attributes.aDelay.count; i++) {
  assert(surface.attributes.aDelay.array[i] >= .8);
  assert(surface.attributes.aDelay.array[i] + surface.attributes.aDuration.array[i] <= 5);
}
for (const original of source.surfaces) original.geometry.dispose();
baked.geometry.dispose(); surface.dispose();
console.log('Relleno por superficie, colores, normales, tiempos, modelos y muestreo uniforme: correctos.');
