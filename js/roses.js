import { CONFIG } from './config.js';
import { palette, smooth } from './math.js';

const colors = palette(CONFIG.colors.rose);
const golden = Math.PI * (3 - Math.sqrt(5));

export function addRose(builder, model, index) {
  const random = builder.random;
  const count = Math.round(CONFIG.rosePetals[0] + random() * (CONFIG.rosePetals[1] - CONFIG.rosePetals[0]));
  const color = colors[index % colors.length];
  model.name = `Rosa ${index + 1}`;
  model.userData.petals = count;
  builder.models.push(model);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1), angle = i * golden + random() * .1;
    const radius = .035 + .29 * Math.pow(t, .8);
    const span = .4 + .65 * t;
    const wave = random() * Math.PI * 2;
    builder.surface((u, v, p) => {
      const across = (v * 2 - 1), a = angle + across * span * (.12 + .88 * Math.sin(u * Math.PI / 2));
      const r = radius * (.60 + .40 * Math.sin(u * Math.PI / 2)) + (.025 + .19 * t) * u * u;
      const z = (.32 - .14 * t) * Math.sin(u * Math.PI / 2) + .11 * (1 - t)
        - .11 * t * u ** 4 + .024 * Math.sin(across * 4 + wave) * u * u
        + .045 * across * across * Math.sin(Math.PI * u);
      return p.set(Math.cos(a) * r, Math.sin(a) * r, z);
    }, { segments: [15, 11], matrix: model.matrix, origin: model.position,
      component: 4, detail: t * .65 + index / CONFIG.roses * .35,
      color: (u, v, out) => {
        out.copy(color).multiplyScalar(.39 + .59 * Math.pow(t, .35));
        out.lerp(colors[index % colors.length < 2 ? 0 : 2], smooth((u - .72) / .28) * (.18 + .18 * t));
        out.multiplyScalar(.9 + .1 * Math.cos((v - .5) * Math.PI));
      }
    });
  }
}
