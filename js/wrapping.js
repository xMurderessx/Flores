import { CONFIG } from './config.js';
import { TAU, palette, smooth } from './math.js';

const colors = palette(CONFIG.colors.paper);
export function addWrapping(builder) {
  // Cinco hojas de papel se superponen alrededor de un cono completo de 360°.
  for (let layer = 0; layer < 5; layer++) {
    const offset = layer * TAU / 5;
    builder.surface((u, v, p) => {
      const angle = offset + (v - .5) * TAU * .43;
      const pleat = Math.sin(angle * 11 + layer) * .032 + Math.sin(angle * 23) * .012;
      const radius = .235 + Math.pow(u, 1.1) * (1.07 + layer * .022) + pleat * (.2 + u);
      const edge = .17 * Math.cos((v - .5) * Math.PI * 2) + .12 * Math.sin(v * 9 + layer);
      const y = -1.48 + 1.72 * u + edge * u ** 5 + layer * .036;
      return p.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
    }, { segments: [26, 50], component: 2,
      color: (u, v, out) => out.copy(colors[layer % 3])
        .multiplyScalar(.72 + .25 * (.5 + .5 * Math.cos(v * TAU * .43 * 11 + layer)))
        .lerp(colors[0], smooth((u - .94) / .06) * .25) });
  }
  // Base ouverte sous le nœud, avec petites pointes et plis en éventail.
  builder.surface((u, v, p) => {
    const angle = v * TAU;
    const r = .23 + .30 * u + .045 * Math.sin(angle * 13) * u;
    const y = -1.49 - .76 * u + (.06 * Math.sin(angle * 5) + .025 * Math.sin(angle * 13)) * u ** 4;
    return p.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
  }, { segments: [20, 100], component: 0,
    color: (u, v, out) => out.copy(colors[1]).multiplyScalar(.73 + .25 * (.5 + .5 * Math.cos(v * TAU * 13))) });
}
