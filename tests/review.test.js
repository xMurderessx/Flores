import assert from 'node:assert/strict';
import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from '../js/config.js';
import { modelBouquet } from '../js/bouquet.js';
import { CameraRig } from '../js/camera.js';
import { createIntro } from '../js/butterflyFlight.js';

const original = { lilies: CONFIG.lilies, roses: CONFIG.roses };
let model;
try {
  for (const [lilies, roses] of [[7, 22], [10, 15], [9, 19]]) {
    Object.assign(CONFIG, { lilies, roses });
    const generated = modelBouquet();
    assert.equal(generated.models.filter(f => f.name.startsWith('Lirio')).length, lilies);
    assert.equal(generated.models.filter(f => f.name.startsWith('Rosa')).length, roses);
    if (lilies === original.lilies && roses === original.roses) model = generated;
    else for (const surface of generated.surfaces) surface.geometry.dispose();
  }
} finally { Object.assign(CONFIG, original); }

const bounds = new THREE.Box3(), points = [];
for (const surface of model.surfaces) {
  surface.geometry.computeBoundingBox();
  bounds.union(surface.geometry.boundingBox);
  const positions = surface.geometry.attributes.position;
  for (let i = 0; i < positions.count; i += 4) points.push(new THREE.Vector3().fromBufferAttribute(positions, i));
}
globalThis.innerWidth = 1280;
globalThis.innerHeight = 720;
const rig = new CameraRig(bounds, points);
rig.zoomBy(2.4);
rig.update(.05);
const zoomBeforeResize = rig.currentZoom;
rig.resize(390, 844);
assert.equal(rig.currentZoom, zoomBeforeResize, 'El cambio de tamaño no acelera el zoom pendiente');
assert.equal(rig.targetZoom, 2.4);

const center = bounds.getCenter(new THREE.Vector3()), p = new THREE.Vector3();
rig.currentZoom = rig.targetZoom = 1;
for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 720], [768, 1024], [390, 844], [360, 800]]) {
  rig.resize(w, h);
  for (let step = 0; step < 24; step++) {
    const matrix = new THREE.Matrix4().makeRotationY(step * Math.PI / 12);
    for (const point of points) {
      p.copy(point).sub(center).applyMatrix4(matrix).project(rig.camera);
      assert(Math.abs(p.x) < .97 && Math.abs(p.y) < .97, `Recorte a ${w}×${h}, ángulo ${step}`);
    }
  }
}

const intro = createIntro(bounds, 4.9);
const times = [0, .5, 1, 1.4, 1.8, 2.2, 2.6, 3, 3.5, 4, 5];
for (let i = 0; i < times.length; i++) {
  intro.getPoint(times[i] / 5, p);
  assert(p.distanceTo(intro.points[i]) < 1e-6, `Hito de introducción a ${times[i]} segundos`);
}
for (const surface of model.surfaces) surface.geometry.dispose();
console.log('Cantidades editables, zoom durante resize, encuadre 360° y tiempos iniciales: correctos.');
