import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from './config.js';
import { clamp } from './math.js';

// Envolvente convexa de (radio, altura): conserva EXACTAMENTE los extremos
// usados por el encuadre de revolución sin retener un Vector3 por vértice.
export function createFitEnvelope(bounds, positions) {
  const center = bounds.getCenter(new THREE.Vector3());
  const pairs = [];
  let maxRadius = 0;
  for (const p of positions) {
    const radius = Math.hypot(p.x - center.x, p.z - center.z);
    maxRadius = Math.max(maxRadius, radius);
    pairs.push([radius, p.y - center.y]);
  }
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const lower = [], upper = [];
  for (const p of pairs) {
    while (lower.length > 1 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop();
    lower.push(p);
  }
  for (let i = pairs.length - 1; i >= 0; i--) {
    const p = pairs[i];
    while (upper.length > 1 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop(); upper.pop();
  return { radialEnvelope: new Float64Array(lower.concat(upper).flat()), maxRadius };
}

export class CameraRig {
  constructor(bounds, positions, width = globalThis.innerWidth, height = globalThis.innerHeight) {
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, .05, 100);
    this.bounds = bounds.clone();
    this.sphere = bounds.getBoundingSphere(new THREE.Sphere());
    const fit = positions.radialEnvelope ? positions : createFitEnvelope(bounds, positions);
    this.envelope = fit.radialEnvelope;
    this.maxRadius = fit.maxRadius;
    this.currentZoom = 1;
    this.targetZoom = 1;
    this.pitch = .11;
    this.target = new THREE.Vector3();
    this.farDistance = 10;
    this.cameraDirty = true;
    this.resize(width, height);
    this.update(0);
  }

  resize(width, height) {
    const camera = this.camera;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * CONFIG.camera.fill;
    const tanH = tanV * camera.aspect;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    let distance = 0;
    // Envolvente de revolución: se considera cada punto desde TODOS los
    // ángulos de giro, no sólo la silueta frontal de la primera imagen.
    for (let i = 0; i < this.envelope.length; i += 2) {
      const r = this.envelope[i], y = this.envelope[i + 1];
      distance = Math.max(distance,
        y * sp + y * cp / tanV + r * Math.abs(cp - sp / tanV),
        y * sp - y * cp / tanV + r * Math.abs(cp + sp / tanV),
        y * sp + r * Math.hypot(cp, 1 / tanH));
    }
    this.farDistance = distance + .10;
    this.minDistance = Math.max(this.maxRadius + .48, this.farDistance / CONFIG.camera.maxZoom);
    camera.far = this.farDistance + this.sphere.radius * 12;
    camera.updateProjectionMatrix();
    this.halfHeight = this.farDistance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    this.halfWidth = this.halfHeight * camera.aspect;
    // Reencuadrar conserva también un zoom que todavía se está amortiguando.
    this.cameraDirty = true;
    this.update(0);
  }

  zoomBy(factor) {
    this.targetZoom = clamp(this.targetZoom * factor, 1, CONFIG.camera.maxZoom);
  }

  update(dt) {
    if (!this.cameraDirty && this.currentZoom === this.targetZoom) return;
    this.currentZoom += (this.targetZoom - this.currentZoom) * (1 - Math.exp(-CONFIG.camera.damping * dt));
    if (Math.abs(this.currentZoom - this.targetZoom) < 1e-7) this.currentZoom = this.targetZoom;
    const q = (this.currentZoom - 1) / (CONFIG.camera.maxZoom - 1);
    this.target.set(0, q * .95, 0);
    const distance = Math.max(this.minDistance, this.farDistance / this.currentZoom);
    this.camera.position.set(0, this.target.y + distance * Math.sin(this.pitch), distance * Math.cos(this.pitch));
    this.camera.lookAt(this.target);
    this.distance = distance;
    this.cameraDirty = false;
  }
}
