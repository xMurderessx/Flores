import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from './config.js';
import { TAU, palette, smooth, addTube, addEllipsoid } from './math.js';

const colors = palette(CONFIG.colors.lily);
const stain = new THREE.Color('#82133E');
const filament = new THREE.Color('#B6BE78'), anther = new THREE.Color('#AC622C');

export function addLily(builder, model, index) {
  const random = builder.random;
  const common = { matrix: model.matrix, origin: model.position, component: 5, detail: index / CONFIG.lilies };
  model.name = `Lirio ${index + 1}`;
  model.userData.petals = 6;
  builder.models.push(model);
  for (let petal = 0; petal < 6; petal++) {
    const angle = petal * TAU / 6 + random() * .07;
    const length = .75 + random() * .16;
    const breadth = .20 + random() * .045;
    const bend = .36 + random() * .09;
    if (petal === 0) {
      const u = .72;
      model.userData.perch = new THREE.Vector3(Math.cos(angle) * u * length, Math.sin(angle) * u * length,
        bend * Math.sin(Math.PI * u * .92) - .22 * u * u + .035).applyMatrix4(model.matrix);
      model.userData.perchNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(model.quaternion);
    }
    const spots = Array.from({ length: 22 }, () => ({ u: .14 + random() * .46,
      v: (random() - .5) * 1.25, r: .008 + random() * .012 }));
    builder.surface((u, v, p) => {
      const across = v * 2 - 1;
      const w = Math.pow(Math.sin(Math.PI * u), .78) * breadth;
      const lateral = across * w * (1 + .045 * Math.sin(u * 24 + petal));
      const radial = u * length;
      const z = bend * Math.sin(Math.PI * u * .92) - .22 * u * u
        + .10 * across * across * Math.sin(Math.PI * u)
        + .013 * Math.sin(u * 28 + petal) * Math.pow(Math.abs(across), 3);
      return p.set(radial * Math.cos(angle) - lateral * Math.sin(angle),
        radial * Math.sin(angle) + lateral * Math.cos(angle), z + (petal % 2) * .025);
    }, { ...common, segments: [30, 15], color: (u, v, out) => {
      const across = v * 2 - 1;
      out.copy(colors[0]).lerp(colors[2], smooth(u * 1.1));
      out.lerp(colors[3], Math.pow(Math.abs(across), .9) * .72);
      out.lerp(colors[5], smooth((Math.abs(across) - .72) / .25) * .95);
      out.lerp(colors[4], smooth((u - .83) / .17) * .45);
      out.multiplyScalar(1 - .10 * Math.exp(-Math.abs(across) * 35));
      for (const s of spots) {
        const distance = ((u - s.u) / s.r) ** 2 + ((across - s.v) / (s.r * 2.2)) ** 2;
        if (distance < 1) { out.lerp(stain, .82 * (1 - smooth(distance))); break; }
      }
    }});
  }
  for (let i = 0; i < 7; i++) {
    const angle = i * TAU / 6 + .2;
    const r = i === 6 ? .025 : .12 + random() * .03;
    const tip = new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, .44 + random() * .12);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, .035),
      new THREE.Vector3(tip.x * .35, tip.y * .35, .32), tip);
    addTube(builder, curve, i === 6 ? .014 : .009, { ...common, color: (u, v, out) => out.copy(filament) });
    addEllipsoid(builder, tip, i === 6 ? new THREE.Vector3(.025, .025, .027) : new THREE.Vector3(.055, .019, .024),
      { ...common, color: (u, v, out) => out.copy(i === 6 ? filament : anther).multiplyScalar(.8 + .3 * Math.sin(v * Math.PI)) });
  }
}
