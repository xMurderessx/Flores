import { CONFIG } from './config.js';

export const QUALITY_PROFILES = {
  high: { particles: 250000, trail: 180, stars: 200, pixelRatio: 1.75, targetFPS: 56, minimum: 80000, occlusionStep: 1 },
  medium: { particles: 120000, trail: 180, stars: 120, pixelRatio: 1.25, targetFPS: 45, minimum: 40000, occlusionStep: 2 },
  low: { particles: 50000, trail: 80, stars: 70, pixelRatio: 1, targetFPS: 30, minimum: 25000, occlusionStep: 3 }
};

export function selectQuality({ cores, memory, software = false } = {}) {
  // La resolución no equivale a potencia. Se usan memoria, hilos y el
  // renderizador real; los FPS corrigen después las estimaciones iniciales.
  if (software || (cores && cores <= 2) || (memory && memory <= 2)) return 'low';
  if (cores >= 8 && memory >= 8) return 'high';
  return 'medium';
}

export function graphicsTier(gl) {
  const extension = gl.getExtension('WEBGL_debug_renderer_info');
  const name = extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : '';
  return selectQuality({ cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory,
    software: /swiftshader|llvmpipe|software|basic render/i.test(name) });
}

export function deviceQuality(renderer, mobile) {
  return new AdaptiveQuality(graphicsTier(renderer.getContext()), mobile);
}

export class AdaptiveQuality {
  constructor(tier, mobile = false) {
    this.tier = tier;
    this.profile = QUALITY_PROFILES[tier];
    this.count = Math.min(this.profile.particles, mobile ? CONFIG.particles.mobile : CONFIG.particles.desktop);
    this.activeCount = this.count;
    this.targetCount = this.count;
    this.minimum = Math.min(this.count, this.profile.minimum);
    this.ratioCap = Math.min(this.profile.pixelRatio, mobile ? CONFIG.pixelRatio.mobile : CONFIG.pixelRatio.desktop);
    this.ratioScale = 1;
    this.targetRatioScale = 1;
    this.frameMs = 0;
    this.samples = 0;
    this.windowTime = 0;
    this.windowFrames = 0;
    this.slowTime = 0;
    this.resizeTime = 0;
  }

  update(dt, time) {
    if (!(dt > 0) || dt > 2) return false;
    this.samples++;
    this.frameMs += (dt * 1000 - this.frameMs) * (this.samples === 1 ? 1 : 1 - Math.exp(-dt / 1.5));
    this.windowTime += dt;
    this.windowFrames++;
    if (this.windowTime >= 2 && time > 3) {
      const fps = this.windowFrames / this.windowTime;
      this.slowTime = fps < this.profile.targetFPS * .85 ? this.slowTime + this.windowTime : 0;
      if (this.slowTime >= 3.5) {
        this.targetCount = Math.max(this.minimum, Math.floor(this.targetCount * .88));
        this.targetRatioScale = Math.max(.8 / this.ratioCap, this.targetRatioScale - .08);
        this.slowTime = 0;
      }
      this.windowTime = 0; this.windowFrames = 0;
    }
    // El rango cambia poco a poco: todas las piezas se conservan en el muestreo.
    this.activeCount += (this.targetCount - this.activeCount) * (1 - Math.exp(-dt * .55));
    if (Math.abs(this.activeCount - this.targetCount) < 1) this.activeCount = this.targetCount;
    this.ratioScale += (this.targetRatioScale - this.ratioScale) * (1 - Math.exp(-dt * .4));
    this.resizeTime += dt;
    return this.resizeTime >= 1.5;
  }

  ratio(nativeRatio) { return Math.min(nativeRatio || 1, this.ratioCap) * this.ratioScale; }
  get fps() { return this.frameMs > 0 ? 1000 / this.frameMs : null; }
}
