import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from './config.js';
import { TAU, palette, addEllipsoid } from './math.js';

const colors = palette(CONFIG.colors.ribbon);
export function addRibbon(builder) {
  const paint = (u, v, out) => out.copy(colors[1]).multiplyScalar(.80 + .20 * Math.cos((v - .5) * 2));
  builder.surface((u, v, p) => {
    const angle = u * TAU;
    const r = .265 + .014 * Math.cos(v * Math.PI * 2);
    return p.set(Math.cos(angle) * r, -1.49 + (v - .5) * .105, Math.sin(angle) * r);
  }, { segments: [60, 7], component: 1, color: paint });
  addEllipsoid(builder, new THREE.Vector3(0, -1.48, .31), new THREE.Vector3(.12, .08, .07),
    { component: 1, color: paint });
  for (const side of [-1, 1]) {
    const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(side * .04, -1.46, .32),
      new THREE.Vector3(side * .65, -1.04, .4), new THREE.Vector3(side * .6, -1.65, .58),
      new THREE.Vector3(side * .04, -1.5, .34));
    builder.surface((u, v, p) => {
      curve.getPoint(u, p);
      p.y += (v - .5) * .14;
      p.z += Math.sin(v * Math.PI) * .027 + Math.sin(u * TAU) * (v - .5) * .06;
      return p;
    }, { segments: [55, 9], component: 1, color: paint });
    builder.surface((u, v, p) => {
      const across = v - .5;
      return p.set(side * (.055 + .19 * u) + across * .13,
        -1.5 - .48 * u + .07 * Math.sin(u * Math.PI * 2 + side) + Math.abs(across) * .13 * u ** 9,
        .34 + .1 * Math.sin(u * Math.PI) + across * .08 * Math.sin(u * 6));
    }, { segments: [35, 8], component: 1, color: paint });
  }
}
