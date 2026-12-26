import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from './config.js';
import { TAU, flowerFrame, palette } from './math.js';

const colors = palette(CONFIG.colors.leaf);
export function addLeaves(builder) {
  for (let i = 0; i < CONFIG.leaves; i++) {
    const angle = i * 2.39996, radius = .98 + builder.random() * .3;
    const model = flowerFrame(new THREE.Vector3(Math.cos(angle) * radius, .35 + builder.random() * .65, Math.sin(angle) * radius),
      new THREE.Vector3(Math.cos(angle), .3 + builder.random() * .5, Math.sin(angle)), .8 + builder.random() * .4, angle);
    const length = .65 + builder.random() * .25;
    builder.surface((u, v, p) => {
      const across = v * 2 - 1;
      return p.set(u * length, across * .16 * Math.pow(Math.sin(u * Math.PI), .8),
        .16 * Math.sin(u * Math.PI) + .06 * across * across + .02 * Math.sin(u * TAU) * across);
    }, { segments: [22, 9], matrix: model.matrix, component: 3,
      color: (u, v, out) => out.copy(colors[i % colors.length])
        .lerp(colors[2], .24 * Math.exp(-Math.abs(v - .5) * 60))
        .multiplyScalar(.8 + .18 * Math.sin(u * 42 + Math.abs(v - .5) * 20)) });
  }
}
