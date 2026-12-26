import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from './config.js';
import { createScene } from './scene.js';
import { CameraRig } from './camera.js';
import { installControls } from './controls.js';
import { prepareBouquet } from './bouquet-data.js';
import { deviceQuality } from './quality.js';
import { createBouquetParticles, createAmbient, ButterflyTrail } from './particles.js';
import { createButterfly } from './butterfly.js';
import { createIntro, ButterflyFlight } from './butterflyFlight.js';
import { AnimationState } from './animation.js';

let app;

async function initialize() {
  const { scene, renderer, canvas, mobile } = createScene();
  const events = new AbortController();
  const quality = deviceQuality(renderer, mobile);
  const count = quality.count;
  const { baked, models, bounds, fit } = await prepareBouquet(count, innerWidth, innerHeight, quality.profile.occlusionStep);
  const model = { models };
  const rig = new CameraRig(bounds, fit);
  const intro = createIntro(bounds, rig.halfWidth);
  const sculpture = await createBouquetParticles(baked);
  const bouquetGroup = sculpture.group;
  bouquetGroup.userData.models = model.models;
  scene.add(bouquetGroup);
  const ambient = createAmbient(quality.profile.stars);
  const trail = new ButterflyTrail(quality.profile.trail);
  const butterfly = createButterfly();
  scene.add(ambient.points, trail.points, butterfly.group);
  const flight = new ButterflyFlight(intro, model.models, baked.center, bouquetGroup, butterfly);
  const animation = new AnimationState();
  let pixelRatio = quality.ratio(devicePixelRatio);
  let activeCount = count, frameId = 0;
  let disposed = false, contextLost = false;
  let frames = 0;

  function resize() {
    const width = innerWidth, height = innerHeight;
    // También detecta un cambio de densidad al mover la ventana entre monitores.
    pixelRatio = quality.ratio(devicePixelRatio);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    rig.resize(width, height);
    const scale = height / (2 * Math.tan(THREE.MathUtils.degToRad(rig.camera.fov / 2)));
    sculpture.uniforms.uPixelRatio.value = pixelRatio;
    sculpture.uniforms.uProjectionScale.value = scale;
    ambient.uniforms.uPixelRatio.value = pixelRatio;
    ambient.uniforms.uViewport.value.set(width, height);
    trail.uniforms.uPixelRatio.value = pixelRatio;
    trail.uniforms.uProjectionScale.value = scale;
  }

  function adaptQuality(dt, time) {
    const canResize = quality.update(dt, time);
    activeCount = Math.floor(quality.activeCount);
    const reference = mobile ? CONFIG.referenceParticles.mobile : CONFIG.referenceParticles.desktop;
    // El soporte opaco aporta continuidad: no hace falta agrandar los puntos
    // al bajar el LOD. El tamaño sigue la perspectiva y tiene un límite fino.
    sculpture.uniforms.uSizeScale.value = CONFIG.pointSize / .012 * .72 * Math.min(1.1, (reference / activeCount) ** .08);
    const fraction = Math.sqrt(activeCount / count);
    ambient.points.geometry.setDrawRange(0, Math.max(50, Math.floor(quality.profile.stars * fraction)));
    trail.setLimit(Math.max(60, Math.floor(quality.profile.trail * fraction)));
    if (canResize && Math.abs(pixelRatio - quality.ratio(devicePixelRatio)) > .035) {
      quality.resizeTime = 0;
      resize();
    }
  }

  function frame(now) {
    if (disposed || contextLost || document.hidden) return;
    const dt = animation.tick(now);
    const time = animation.elapsed;
    rig.update(dt);
    // Estado de formación independiente: nunca se aplica módulo al tiempo global.
    adaptQuality(dt, time);
    sculpture.update(time, activeCount);
    ambient.uniforms.uTime.value = time;
    if (animation.state === 'COMPLETE') {
      bouquetGroup.rotation.y += dt * Math.PI * 2 / CONFIG.rotationSeconds;
    }
    bouquetGroup.updateMatrixWorld(true);
    flight.update(time, dt);
    trail.update(time, Math.min(dt, .1), flight.position, flight.resting);
    renderer.render(scene, rig.camera);
    frames++;
    frameId = requestAnimationFrame(frame);
  }

  function resume() {
    cancelAnimationFrame(frameId);
    animation.pause();
    if (!document.hidden && !disposed && !contextLost) frameId = requestAnimationFrame(frame);
  }
  window.addEventListener('resize', resize, { signal: events.signal });
  document.addEventListener('visibilitychange', resume, { signal: events.signal });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault(); contextLost = true; cancelAnimationFrame(frameId);
  }, { signal: events.signal });
  canvas.addEventListener('webglcontextrestored', () => { contextLost = false; resize(); resume(); }, { signal: events.signal });
  installControls(canvas, rig, events.signal);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frameId);
    events.abort();
    sculpture.dispose();
    const geometries = new Set(), materials = new Set();
    scene.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) materials.add(object.material);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    renderer.dispose();
  };
  window.addEventListener('pagehide', event => { if (!event.persisted) dispose(); }, { signal: events.signal });
  resize();
  adaptQuality(0, 0);
  await sculpture.prepare(renderer, rig.camera);
  await renderer.compileAsync(scene, rig.camera);
  app = { scene, renderer, rig, animation, sculpture, bouquetGroup, butterfly, flight, baked, model,
    get quality() { return { count, activeCount, pixelRatio, frames, fps: quality.fps,
      tier: quality.tier, targetCount: quality.targetCount, settled: sculpture.settled }; } };
  frameId = requestAnimationFrame(frame);
}

// Lectura para pruebas automatizadas, sin paneles ni controles en la página.
export function getDiagnostics() {
  if (!app) return { ready: false };
  const { rig, animation, bouquetGroup, baked, flight, model, renderer } = app;
  const clip = { left: 1, right: -1, bottom: 1, top: -1 };
  const p = new THREE.Vector3();
  const positions = baked.geometry.attributes.position;
  for (let i = 0; i < positions.count; i += 4) {
    p.fromBufferAttribute(positions, i).applyMatrix4(bouquetGroup.matrixWorld).project(rig.camera);
    clip.left = Math.min(clip.left, p.x); clip.right = Math.max(clip.right, p.x);
    clip.bottom = Math.min(clip.bottom, p.y); clip.top = Math.max(clip.top, p.y);
  }
  return {
    ready: true, state: animation.state, elapsed: animation.elapsed,
    zoom: rig.currentZoom, targetZoom: rig.targetZoom,
    cameraDistance: rig.distance, farDistance: rig.farDistance,
    rotation: bouquetGroup.rotation.y, quality: app.quality,
    clip, modelSize: baked.bounds.getSize(p).toArray(),
    flowers: model.models.map(m => ({ name: m.name, petals: m.userData.petals, position: m.position.toArray() })),
    butterfly: { position: flight.position.toArray(), mode: flight.mode, resting: flight.resting },
    drawCalls: renderer.info.render.calls,
    buffers: renderer.info.memory.geometries,
    attributes: Object.keys(positions ? baked.geometry.attributes : {})
  };
}

initialize().catch(error => console.error('No se pudo iniciar el ramo tridimensional:', error));
