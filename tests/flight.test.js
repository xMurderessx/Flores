import assert from 'node:assert/strict';
import * as THREE from '../assets/libs/three.module.js';
import { modelBouquet } from '../js/bouquet.js';
import { createIntro, ButterflyFlight } from '../js/butterflyFlight.js';
import { AnimationState } from '../js/animation.js';

// Prueba determinista de movimiento real: 120 segundos a 60 pasos/s, sin GPU.
const model = modelBouquet();
const bounds = new THREE.Box3();
for (const s of model.surfaces) {
  s.geometry.computeBoundingBox();
  bounds.union(s.geometry.boundingBox);
}
const center = bounds.getCenter(new THREE.Vector3());
const group = new THREE.Group();
const butterfly = { group: new THREE.Group(), update() {} };
const flight = new ButterflyFlight(createIntro(bounds, 4.9), model.models, center, group, butterfly);
const previous = new THREE.Vector3(), anchor = new THREE.Vector3();
const states = new Set();
let maximumSpeed = 0, restSamples = 0;
for (let frame = 0; frame <= 120 * 60; frame++) {
  const t = frame / 60;
  previous.copy(flight.position);
  group.rotation.y = Math.max(0, t - 5) * Math.PI * 2 / 32;
  group.updateMatrixWorld(true);
  flight.update(t, 1 / 60);
  states.add(flight.mode);
  assert(flight.position.toArray().every(Number.isFinite), 'Posiciones finitas');
  if (t > 5.1) {
    const speed = previous.distanceTo(flight.position) * 60;
    maximumSpeed = Math.max(speed, maximumSpeed);
    assert(speed < 12, `Salto de posición en ${t.toFixed(3)} s (${flight.mode}): ${speed}`);
  }
  if (flight.resting) {
    restSamples++;
    flight.perchPosition(anchor);
    assert(anchor.distanceTo(flight.position) < 1e-5, 'El posado acompaña la rotación del ramo');
  }
}
assert(states.has('APPROACH') && states.has('REST') && states.has('TAKEOFF') && states.has('FREE'));
assert(restSamples > 60, 'Posado superior a un segundo');

const animation = new AnimationState();
animation.tick(0); animation.tick(800); assert.equal(animation.state, 'BUILDING');
animation.tick(5000); assert.equal(animation.state, 'COMPLETE');
animation.pause(); animation.tick(500000); assert.equal(animation.elapsed, 5);
animation.tick(560000); assert.equal(animation.state, 'COMPLETE');
assert.equal(animation.elapsed, 65);
for (const surface of model.surfaces) surface.geometry.dispose();
console.log('Vuelo de 120 segundos, posado, despegue y estados: correctos.', { maximumSpeed, restSeconds: restSamples / 60 });
