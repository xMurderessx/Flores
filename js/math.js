import * as THREE from '../assets/libs/three.module.js';

export const TAU = Math.PI * 2;
export const clamp = THREE.MathUtils.clamp;
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const palette = list => list.map(hex => new THREE.Color(hex));

// Semilla reproducible: los cambios de calidad no alteran la composición floral.
export function seeded(seed) {
  return () => {
    seed |= 0;
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function flowerFrame(position, direction, scale = 1, roll = 0) {
  const object = new THREE.Group();
  object.position.copy(position);
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction.clone().normalize());
  object.rotateZ(roll);
  object.scale.setScalar(scale);
  object.updateMatrix();
  return object;
}

export function addEllipsoid(builder, center, radius, options = {}) {
  builder.surface((u, v, p) => {
    const phi = TAU * u, theta = Math.PI * v;
    return p.set(center.x + radius.x * Math.sin(theta) * Math.cos(phi),
      center.y + radius.y * Math.cos(theta), center.z + radius.z * Math.sin(theta) * Math.sin(phi));
  }, { segments: [16, 10], ...options });
}

export function addTube(builder, curve, radius, options = {}) {
  const frames = curve.computeFrenetFrames(32, false);
  const v1 = new THREE.Vector3();
  builder.surface((u, v, p) => {
    curve.getPoint(u, p);
    const i = Math.min(32, Math.round(u * 32));
    v1.copy(frames.normals[i]).multiplyScalar(Math.cos(v * TAU) * radius);
    p.add(v1);
    v1.copy(frames.binormals[i]).multiplyScalar(Math.sin(v * TAU) * radius);
    return p.add(v1);
  }, { segments: [26, 7], ...options });
}
