import * as THREE from '../assets/libs/three.module.js';
import { modelBouquet } from './bouquet.js';
import { CameraRig, createFitEnvelope } from './camera.js';
import { createIntro } from './butterflyFlight.js';
import { CONFIG } from './config.js';

function* surfacePositions(surfaces) {
  const point = new THREE.Vector3();
  for (const surface of surfaces) {
    const positions = surface.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) yield point.fromBufferAttribute(positions, i);
  }
}

export async function buildBouquetData(count, width, height, cooperative = false, occlusionStep = 1) {
  const model = modelBouquet();
  model.occlusionStep = occlusionStep;
  const bounds = new THREE.Box3();
  for (const surface of model.surfaces) {
    surface.geometry.computeBoundingBox();
    bounds.union(surface.geometry.boundingBox);
  }
  const fit = createFitEnvelope(bounds, surfacePositions(model.surfaces));
  const rig = new CameraRig(bounds, fit, width, height);
  const intro = createIntro(bounds, rig.halfWidth);
  const origin = (time, target) => intro.getPoint(Math.max(0, Math.min(1, time / CONFIG.buildSeconds)), target);
  const baked = cooperative ? await model.bakeAsync(count, origin) : model.bake(count, origin);
  const serialize = geometry => ({
    attributes: Object.fromEntries(Object.entries(geometry.attributes).filter(([key]) => key !== 'position' || !geometry.attributes.aTargetPosition)
      .map(([key, attribute]) => [key, { array: attribute.array, itemSize: attribute.itemSize }])),
    index: geometry.index?.array || null
  });
  return {
    geometry: serialize(baked.geometry), occlusion: serialize(baked.occlusion),
    count, occlusionInset: (occlusionStep - 1) * .006,
    center: baked.center.toArray(), bounds: [baked.bounds.min.toArray(), baked.bounds.max.toArray()],
    originalBounds: [bounds.min.toArray(), bounds.max.toArray()], fit,
    models: model.models.map(m => ({ name: m.name, position: m.position.toArray(), quaternion: m.quaternion.toArray(), scale: m.scale.toArray(),
      petals: m.userData.petals, perch: m.userData.perch?.toArray(), perchNormal: m.userData.perchNormal?.toArray() }))
  };
}

export function hydrateBouquet(data) {
  const geometry = packed => {
    const result = new THREE.BufferGeometry();
    for (const [key, attribute] of Object.entries(packed.attributes)) result.setAttribute(key, new THREE.BufferAttribute(attribute.array, attribute.itemSize));
    if (!result.attributes.position) result.setAttribute('position', result.attributes.aTargetPosition);
    if (packed.index) result.setIndex(new THREE.BufferAttribute(packed.index, 1));
    return result;
  };
  const box = values => new THREE.Box3(new THREE.Vector3(...values[0]), new THREE.Vector3(...values[1]));
  const models = data.models.map(m => {
    const model = new THREE.Group();
    model.name = m.name; model.position.fromArray(m.position); model.quaternion.fromArray(m.quaternion); model.scale.fromArray(m.scale);
    model.updateMatrix(); model.userData.petals = m.petals;
    if (m.perch) {
      model.userData.perch = new THREE.Vector3().fromArray(m.perch);
      model.userData.perchNormal = new THREE.Vector3().fromArray(m.perchNormal);
    }
    return model;
  });
  const baked = { geometry: geometry(data.geometry), occlusion: geometry(data.occlusion), count: data.count,
    center: new THREE.Vector3().fromArray(data.center), bounds: box(data.bounds), occlusionInset: data.occlusionInset };
  baked.geometry.boundingBox = baked.bounds.clone();
  baked.geometry.boundingSphere = baked.bounds.getBoundingSphere(new THREE.Sphere());
  baked.occlusion.boundingSphere = baked.geometry.boundingSphere.clone();
  return { baked, models, bounds: box(data.originalBounds), fit: data.fit };
}

export async function prepareBouquet(count, width, height, occlusionStep = 1) {
  if (typeof Worker !== 'undefined') {
    try {
      return await new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./bouquet.worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = event => {
          worker.terminate();
          event.data.error ? reject(new Error(event.data.error)) : resolve(hydrateBouquet(event.data));
        };
        worker.onerror = event => { event.preventDefault(); worker.terminate(); reject(new Error(event.message)); };
        worker.postMessage({ count, width, height, occlusionStep });
      });
    } catch {
      // Si un alojamiento impide los workers, se cede el hilo cada 2048 puntos.
    }
  }
  return hydrateBouquet(await buildBouquetData(count, width, height, true, occlusionStep));
}
