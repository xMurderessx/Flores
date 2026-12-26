import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from './config.js';
import { seeded, smooth, TAU, clamp } from './math.js';

export function createIntro(bounds, halfWidth) {
  const center = bounds.getCenter(new THREE.Vector3());
  const shift = p => new THREE.Vector3(...p).sub(center);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-halfWidth * 1.1, -.2, 1), shift([-1.65, -.7, .7]),
    shift([-.30, -2.04, .65]), shift([.82, -1.92, -.35]),
    shift([.9, -1.12, -.60]), shift([-.48, -.48, 1.27]),
    shift([-1.88, .35, 1.15]), shift([-1.46, 1.66, 1.1]),
    shift([-.15, 2.36, .85]), shift([.95, 2.54, .6]), shift([1.7, 2.07, .7])
  ], false, 'centripetal');
  const geometricPoint = curve.getPoint.bind(curve);
  // Los hitos no están separados por intervalos iguales. Una interpolación
  // Hermite monótona los sincroniza sin saltos de velocidad entre tramos.
  const times = [0, .5, 1, 1.4, 1.8, 2.2, 2.6, 3, 3.5, 4, 5];
  const last = times.length - 1;
  const slopes = times.map((time, i) => {
    const before = Math.max(0, i - 1), after = Math.min(last, i + 1);
    return (after - before) / last / (times[after] - times[before]);
  });
  curve.getPoint = (t, target = new THREE.Vector3()) => {
    const time = clamp(t, 0, 1) * 5;
    let i = 0;
    while (i < last - 1 && time > times[i + 1]) i++;
    const interval = times[i + 1] - times[i], u = (time - times[i]) / interval;
    const u2 = u * u, u3 = u2 * u;
    const parameter = (2 * u3 - 3 * u2 + 1) * i / last
      + (u3 - 2 * u2 + u) * interval * slopes[i]
      + (-2 * u3 + 3 * u2) * (i + 1) / last
      + (u3 - u2) * interval * slopes[i + 1];
    return geometricPoint(clamp(parameter, 0, 1), target);
  };
  return curve;
}

export class ButterflyFlight {
  constructor(intro, models, center, bouquetGroup, butterfly) {
    this.intro = intro;
    this.models = models.filter(model => model.userData.perch);
    this.landingSites = this.models.slice().sort((a, b) => b.position.y - a.position.y).slice(0, 3);
    this.lastPerch = null;
    this.center = center;
    this.bouquet = bouquetGroup;
    this.butterfly = butterfly;
    this.random = seeded(71913);
    this.position = new THREE.Vector3();
    this.previous = new THREE.Vector3();
    this.velocity = new THREE.Vector3(1, -.2, 0).normalize();
    this.next = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.normal = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.basis = new THREE.Matrix4();
    this.quaternion = new THREE.Quaternion();
    this.clock = 0;
    this.routeCount = 0;
    this.mode = 'INTRO';
    this.duration = 1;
    this.resting = false;
  }

  perchPosition(target) {
    target.copy(this.perch.userData.perch).sub(this.center);
    return this.bouquet.localToWorld(target);
  }

  startRoute() {
    this.routeCount++;
    this.clock = 0;
    const start = this.position.clone();
    const tangent = this.velocity.clone().multiplyScalar(.55).add(start);
    if (this.routeCount % 3 === 0 && this.landingSites.length) {
      // Las flores superiores son accesibles sin atravesar la cúpula.
      let index = Math.floor(this.random() * this.landingSites.length);
      if (this.landingSites[index] === this.lastPerch && this.landingSites.length > 1) {
        index = (index + 1) % this.landingSites.length;
      }
      this.perch = this.landingSites[index];
      this.lastPerch = this.perch;
      this.perchPosition(this.target);
      const outward = this.perch.userData.perchNormal.clone().transformDirection(this.bouquet.matrixWorld);
      const approach = this.target.clone().addScaledVector(outward, .85);
      approach.y += .4;
      this.curve = new THREE.CatmullRomCurve3([start, tangent, new THREE.Vector3(start.x * .7, 3.0, start.z * .7), approach, this.target.clone()], false, 'centripetal');
      this.mode = 'APPROACH';
      this.duration = 5.8;
    } else {
      const angle = Math.atan2(start.z, start.x);
      const points = [start, tangent];
      const direction = this.random() > .3 ? 1 : -1;
      for (let i = 1; i <= 7; i++) {
        const a = angle + direction * i * .64;
        const radius = 2.25 + this.random() * .28;
        points.push(new THREE.Vector3(Math.cos(a) * radius,
          .65 + Math.sin(a * 1.2 + this.routeCount) * 1.30, Math.sin(a) * radius));
      }
      this.curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
      this.mode = 'FREE';
      this.duration = (10.5 + this.random() * 4) / CONFIG.butterflySpeed;
    }
  }

  startTakeoff() {
    this.clock = 0;
    this.resting = false;
    const start = this.position.clone();
    const outward = this.perch.userData.perchNormal.clone().transformDirection(this.bouquet.matrixWorld);
    const near = start.clone().addScaledVector(outward, .25);
    const middle = start.clone().addScaledVector(outward, .8);
    const end = start.clone().addScaledVector(outward, 1.3);
    middle.y += .12;
    end.y += .20;
    this.curve = new THREE.CatmullRomCurve3([start, near, middle, end], false, 'centripetal');
    this.mode = 'TAKEOFF';
    this.duration = 2.2;
  }

  avoidSurfaces(p, strength = 1) {
    // Envolventes conservadoras para mantener el vuelo fuera de pétalos y papel.
    // La aproximación final a un pétalo desactiva esta barrera gradualmente.
    if (p.y > .12 && p.y < 2.6) {
      const dy = (p.y - .8) / 1.75;
      const radius = 2.02 * Math.sqrt(Math.max(0, 1 - dy * dy));
      const r = Math.hypot(p.x, p.z);
      if (r < radius && r > .001) {
        const scale = 1 + (radius / r - 1) * strength;
        p.x *= scale; p.z *= scale;
      }
    } else if (p.y < .4 && p.y > -2.5) {
      const radius = p.y < -1.5 ? .65 : .35 + (p.y + 1.5) / 1.9 * 1.2;
      const r = Math.hypot(p.x, p.z);
      if (r < radius && r > .001) {
        const scale = 1 + (radius / r - 1) * strength;
        p.x *= scale; p.z *= scale;
      }
    }
  }

  update(time, dt) {
    this.previous.copy(this.position);
    if (time < CONFIG.buildSeconds) {
      this.intro.getPoint(clamp(time / CONFIG.buildSeconds, 0, 1), this.position);
    } else {
      if (this.mode === 'INTRO') { this.intro.getPoint(1, this.position); this.startRoute(); }
      this.clock += dt;
      if (this.mode === 'REST') {
        this.perchPosition(this.position);
        if (this.clock >= this.duration) {
          this.velocity.copy(this.perch.userData.perchNormal).transformDirection(this.bouquet.matrixWorld);
          this.startTakeoff();
        }
      } else {
        const t = clamp(this.clock / this.duration, 0, 1);
        // Velocidad suavemente modulada, sin detenerse en cada punto de control.
        const u = t - Math.sin(t * TAU) * .035;
        if (this.mode === 'APPROACH') {
          this.perchPosition(this.target);
          const points = this.curve.points;
          points[points.length - 1].copy(this.target);
          points[points.length - 2].copy(this.target)
            .addScaledVector(this.normal.copy(this.perch.userData.perchNormal).transformDirection(this.bouquet.matrixWorld), .85);
          points[points.length - 2].y += .4;
        }
        this.curve.getPoint(u, this.position);
        const freedom = this.mode === 'APPROACH' ? 1 - smooth((t - .50) / .33)
          : this.mode === 'TAKEOFF' ? smooth((t - .45) / .55) : 1;
        this.avoidSurfaces(this.position, freedom);
        this.position.y += Math.sin(time * 3.3) * .024 * freedom;
        if (t >= 1) {
          if (this.mode === 'APPROACH') {
            this.mode = 'REST'; this.resting = true; this.clock = 0; this.duration = 1.5 + this.random() * 1.4;
            this.perchPosition(this.position);
          } else this.startRoute();
        }
      }
    }
    this.next.subVectors(this.position, this.previous);
    const speed = dt > 0 ? this.next.length() / dt : 0;
    if (this.next.lengthSq() > .0000001) this.velocity.lerp(this.next.normalize(), 1 - Math.exp(-dt * 6)).normalize();
    this.forward.copy(this.velocity);
    if (this.resting) this.forward.set(0, 1, 0);
    this.normal.set(Math.sin(time * .45) * .22, .15, 1).normalize();
    this.right.crossVectors(this.forward, this.normal).normalize();
    if (this.right.lengthSq() < .01) this.right.set(1, 0, 0);
    this.normal.crossVectors(this.right, this.forward).normalize();
    this.basis.makeBasis(this.right, this.forward, this.normal);
    this.quaternion.setFromRotationMatrix(this.basis);
    this.butterfly.group.quaternion.slerp(this.quaternion, 1 - Math.exp(-dt * 7));
    this.butterfly.group.position.copy(this.position);
    this.butterfly.update(time, dt, this.resting, Math.min(speed, 2));
  }
}
