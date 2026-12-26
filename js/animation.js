import { CONFIG } from './config.js';

export class AnimationState {
  constructor() {
    this.elapsed = 0;
    this.state = 'INTRO';
    this.previous = null;
    this.completeAt = null;
  }

  tick(now) {
    const delta = this.previous === null ? 0 : Math.max(0, (now - this.previous) / 1000);
    this.previous = now;
    this.elapsed += delta;
    if (this.state === 'INTRO' && this.elapsed >= .8 * CONFIG.buildSeconds / 5) this.state = 'BUILDING';
    if (this.state !== 'COMPLETE' && this.elapsed >= CONFIG.buildSeconds) {
      this.state = 'COMPLETE';
      this.completeAt = CONFIG.buildSeconds;
    }
    return delta;
  }

  pause() { this.previous = null; }
}
