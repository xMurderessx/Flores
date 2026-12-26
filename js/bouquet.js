import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from './config.js';
import { SurfaceBuilder } from './geometry.js';
import { flowerFrame } from './math.js';
import { addLily } from './lilies.js';
import { addRose } from './roses.js';
import { addLeaves } from './leaves.js';
import { addWrapping } from './wrapping.js';
import { addRibbon } from './ribbon.js';

export function modelBouquet() {
  const builder = new SurfaceBuilder(CONFIG.seed);
  addWrapping(builder);
  addRibbon(builder);
  addLeaves(builder);
  const total = CONFIG.lilies + CONFIG.roses;
  let lilies = 0, roses = 0;
  for (let i = 0; i < total; i++) {
    // La distribución de Fibonacci cubre la cúpula, incluida la parte posterior.
    const elevation = (i + .65) / total;
    const angle = i * Math.PI * (3 - Math.sqrt(5)) + .45;
    const r = 1.27 * Math.sqrt(1 - elevation * elevation);
    const position = new THREE.Vector3(Math.cos(angle) * r, .48 + elevation * 1.05, Math.sin(angle) * r);
    const direction = new THREE.Vector3(Math.cos(angle) * (1 - elevation * .5), .32 + elevation, Math.sin(angle) * (1 - elevation * .5));
    // Reparte exactamente la cantidad configurada, incluso al variar la
    // proporción de lirios y rosas, sin acumular una especie en un solo lado.
    const lily = Math.floor((i + 1) * CONFIG.lilies / total)
      > Math.floor(i * CONFIG.lilies / total);
    const model = flowerFrame(position, direction, lily ? .93 + builder.random() * .15 : 1.0 + builder.random() * .18,
      builder.random() * Math.PI * 2);
    if (lily) addLily(builder, model, lilies++);
    else addRose(builder, model, roses++);
  }
  return builder;
}
