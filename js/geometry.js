import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from './config.js';
import { seeded, TAU, clamp } from './math.js';

// Las superficies son modelos independientes. Se hornean en dos buffers para
// dibujar toda la escultura con sólo una nube y una pasada de oclusión.
export class SurfaceBuilder {
  constructor(seed) {
    this.random = seeded(seed);
    this.surfaces = [];
    this.models = [];
  }

  surface(fn, options) {
    const { segments = [20, 10], matrix = new THREE.Matrix4(), color,
      component = 5, origin = new THREE.Vector3(), detail = 0 } = options;
    const [nu, nv] = segments;
    const positions = [], uv = [], indices = [];
    const p = new THREE.Vector3();
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        fn(i / nu, j / nv, p).applyMatrix4(matrix);
        positions.push(p.x, p.y, p.z);
        uv.push(i / nu, j / nv);
      }
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = i * (nv + 1) + j, b = a + nv + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    if (component === 0 || component === 2) {
      const normals = geometry.attributes.normal.array;
      for (let i = 0; i < normals.length; i++) normals[i] *= -1;
    }
    const areas = [], a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
    let area = 0;
    for (let i = 0; i < indices.length; i += 3) {
      a.fromArray(positions, indices[i] * 3);
      b.fromArray(positions, indices[i + 1] * 3).sub(a);
      d.fromArray(positions, indices[i + 2] * 3).sub(a);
      const physicalArea = b.cross(d).length() * .5;
      const u = (uv[indices[i] * 2] + uv[indices[i + 1] * 2] + uv[indices[i + 2] * 2]) / 3;
      const v = (uv[indices[i] * 2 + 1] + uv[indices[i + 1] * 2 + 1] + uv[indices[i + 2] * 2 + 1]) / 3;
      // Las bases escondidas de las capas de rosas necesitan menos puntos;
      // se priorizan labios de pétalos, bordes blancos y centros de lirios.
      let importance = 1;
      if (component === 4) importance = .28 + .72 * Math.sqrt(u);
      if (component === 5) importance += .35 * Math.abs(v * 2 - 1) ** 5 + .15 * Math.exp(-(((u - .25) / .22) ** 2));
      area += physicalArea * importance;
      areas.push(area);
    }
    this.surfaces.push({ geometry, uv, areas, area, color, component, origin: origin.clone(), detail, segments });
  }

  timing(...args) {
    return this.timingTo(...args, new Float64Array(2));
  }

  timingTo(component, y, u, detail, random, out) {
    // Componentes: base, moño, papel, hojas, rosas, lirios.
    switch (component) {
      case 0: out[0] = .82 + clamp((y + 2.32) / .8, 0, 1) * .30 + random * .1; out[1] = .42; break;
      case 1: out[0] = 1.36 + u * .13 + random * .12; out[1] = .42; break;
      case 2: out[0] = 1.68 + clamp((y + 1.5) / 2, 0, 1) * .66 + random * .16; out[1] = .49; break;
      case 3: out[0] = 2.60 + random * .24; out[1] = .50; break;
      case 4: out[0] = 2.72 + detail * .32 + random * .16; out[1] = .58; break;
      default: out[0] = 3.04 + u * .43 + detail * .20 + random * .13; out[1] = .67;
    }
    const scale = CONFIG.buildSeconds / 5;
    out[0] *= scale; out[1] *= scale;
    return out;
  }

  bake(count, introOrigin) {
    const iterator = this.bakeSteps(count, introOrigin);
    let step;
    do { step = iterator.next(); } while (!step.done);
    return step.value;
  }

  async bakeAsync(count, introOrigin) {
    const iterator = this.bakeSteps(count, introOrigin);
    let step;
    do {
      step = iterator.next();
      if (!step.done) await new Promise(resolve => setTimeout(resolve, 0));
    } while (!step.done);
    return step.value;
  }

  *bakeSteps(count, introOrigin) {
    const sizes = { aTargetPosition: 3, aStartPosition: 3, aColor: 3,
      aNormal: 3, aOrigin: 3, aSize: 1, aDelay: 1, aDuration: 1, aRandom: 1,
      aComponent: 1, aOpacity: 1, aVelocity: 3 };
    const data = Object.fromEntries(Object.entries(sizes).map(([key, size]) => [key, new Float32Array(count * size)]));
    const shares = [.04, .055, .16, .04, .36, .345];
    const totals = new Array(6).fill(0);
    for (const s of this.surfaces) totals[s.component] += s.area;
    let cumulative = 0;
    const distribution = this.surfaces.map(s => cumulative += s.area * shares[s.component] / totals[s.component]);
    const random = this.random, color = new THREE.Color(), point = new THREE.Vector3();
    const visits = new Uint32Array(this.surfaces.length);
    const rotation = [random(), random(), random(), random()];
    const fract = value => value - Math.floor(value);
    const normal = new THREE.Vector3(), source = new THREE.Vector3(), drift = new THREE.Vector3();
    const timing = new Float64Array(2);
    const choose = (cdf, n) => {
      let low = 0, high = cdf.length - 1;
      while (low < high) { const mid = (low + high) >>> 1; if (cdf[mid] < n) low = mid + 1; else high = mid; }
      return low;
    };
    const box = new THREE.Box3();
    for (const s of this.surfaces) {
      s.geometry.computeBoundingBox();
      box.union(s.geometry.boundingBox);
    }
    const center = box.getCenter(new THREE.Vector3());
    // Se centra el modelo de verdad; la rotación Y no desplaza el ramo.
    for (let i = 0; i < count; i++) {
      // Secuencias de baja discrepancia: cobertura por área sin acumulaciones
      // aleatorias. Cada superficie tiene su propia secuencia estratificada.
      const surfaceIndex = choose(distribution, fract((i + .5) * .6180339887498949 + rotation[0]) * cumulative);
      const s = this.surfaces[surfaceIndex], visit = visits[surfaceIndex]++;
      const phase = surfaceIndex * .4142135623730951;
      const triangle = choose(s.areas, fract((visit + .5) * .6180339887498949 + rotation[1] + phase) * s.area) * 3;
      const ids = s.geometry.index.array;
      const a = ids[triangle], b = ids[triangle + 1], d = ids[triangle + 2];
      const root = Math.sqrt(fract((visit + .5) * .7548776662466927 + rotation[2] + phase));
      const wb = root * (1 - fract((visit + .5) * .5698402909980532 + rotation[3] + phase));
      const wd = root - wb, wa = 1 - root;
      const p = s.geometry.attributes.position.array, n = s.geometry.attributes.normal.array;
      const u = s.uv[a * 2] * wa + s.uv[b * 2] * wb + s.uv[d * 2] * wd;
      const v = s.uv[a * 2 + 1] * wa + s.uv[b * 2 + 1] * wb + s.uv[d * 2 + 1] * wd;
      for (let axis = 0; axis < 3; axis++) {
        point.setComponent(axis, p[a * 3 + axis] * wa + p[b * 3 + axis] * wb + p[d * 3 + axis] * wd);
        normal.setComponent(axis, n[a * 3 + axis] * wa + n[b * 3 + axis] * wb + n[d * 3 + axis] * wd);
      }
      normal.normalize();
      const r = random();
      this.timingTo(s.component, point.y, u, s.detail, r, timing);
      const delay = timing[0], duration = timing[1];
      s.color(u, v, color);
      color.multiplyScalar(.91 + random() * .16);
      const j = i * 3;
      point.sub(center).toArray(data.aTargetPosition, j);
      normal.toArray(data.aNormal, j);
      source.copy(s.origin).sub(center).toArray(data.aOrigin, j);
      // Algunas partículas proceden exactamente de la trayectoria inicial;
      // el resto converge desde un remolino cercano al componente.
      if (r < .32) introOrigin(delay - .16, source);
      else {
        const phi = random() * TAU, radius = .25 + random() * .8;
        drift.set(Math.cos(phi) * radius, -.15 - random() * .7, Math.sin(phi) * radius);
        source.copy(point).add(drift);
      }
      source.toArray(data.aStartPosition, j);
      data.aVelocity[j] = (random() - .5) * .35;
      data.aVelocity[j + 1] = .15 + random() * .2;
      data.aVelocity[j + 2] = (random() - .5) * .35;
      data.aColor[j] = color.r; data.aColor[j + 1] = color.g; data.aColor[j + 2] = color.b;
      data.aSize[i] = (.009 + random() * .006) * (s.component === 4 ? 1.12 : 1);
      data.aDelay[i] = delay; data.aDuration[i] = duration;
      data.aRandom[i] = random(); data.aComponent[i] = s.component;
      data.aOpacity[i] = .85 + random() * .15;
      if ((i & 2047) === 2047) yield i / count;
    }
    const geometry = new THREE.BufferGeometry();
    for (const [key, size] of Object.entries(sizes)) geometry.setAttribute(key, new THREE.BufferAttribute(data[key], size));
    // Un único buffer de posiciones, compartido por los dos nombres del shader.
    geometry.setAttribute('position', geometry.getAttribute('aTargetPosition'));
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    // Una permutación del muestreo mantiene todos los componentes al reducir drawRange.
    const occlusion = this.buildOcclusion(center);
    for (const s of this.surfaces) s.geometry.dispose();
    this.surfaces.length = 0;
    const bounds = box.translate(center.clone().negate());
    return { geometry, occlusion, bounds, center, count };
  }

  buildOcclusion(center) {
    const step = this.occlusionStep || 1;
    const grid = (nu, nv, component) => {
      const u = [];
      // La antigua oclusión podía usar contornos muy gruesos. El relleno
      // visible conserva el borde curvo de rosas y pliegues con todas sus
      // muestras transversales; no se modifica la superficie paramétrica.
      for (let i = 0; i < nu; i += step) u.push(i);
      u.push(nu);
      return u.map(row => {
        let transverseStep = component <= 2 ? 1 : Math.min(step, 2);
        // En rosas se mantiene todo el borde visible, pero se evita gastar
        // la misma teselación en la base oculta de cada pétalo.
        if (component === 4) transverseStep = row === nu ? 1 : row / nu >= .79 ? Math.min(step, 2) : step;
        const v = [];
        for (let i = 0; i < nv; i += transverseStep) v.push(i);
        v.push(nv);
        return { u: row, v };
      });
    };
    const grids = this.surfaces.map(s => grid(...s.segments, s.component));
    const vertexCount = grids.reduce((n, rows) => n + rows.reduce((sum, row) => sum + row.v.length, 0), 0);
    const indexCount = grids.reduce((n, rows) => {
      for (let i = 1; i < rows.length; i++) n += (rows[i - 1].v.length + rows[i].v.length - 2) * 3;
      return n;
    }, 0);
    const positions = new Float32Array(vertexCount * 3), delays = new Float32Array(vertexCount);
    const durations = new Float32Array(vertexCount), indices = new Uint32Array(indexCount);
    const colors = new Float32Array(vertexCount * 3), normals = new Float32Array(vertexCount * 3);
    const origins = new Float32Array(vertexCount * 3), uv = new Float32Array(vertexCount * 2);
    const components = new Float32Array(vertexCount), color = new THREE.Color();
    const timing = new Float64Array(2);
    let offset = 0, indexOffset = 0;
    for (let surfaceIndex = 0; surfaceIndex < this.surfaces.length; surfaceIndex++) {
      const s = this.surfaces[surfaceIndex], g = grids[surfaceIndex];
      const p = s.geometry.attributes.position;
      const normal = s.geometry.attributes.normal;
      let local = 0;
      for (const row of g) {
        row.offset = offset + local;
        for (const v of row.v) {
          const i = row.u * (s.segments[1] + 1) + v, j = (offset + local) * 3;
          positions[j] = p.getX(i) - center.x;
          positions[j + 1] = p.getY(i) - center.y;
          positions[j + 2] = p.getZ(i) - center.z;
          normals[j] = normal.getX(i); normals[j + 1] = normal.getY(i); normals[j + 2] = normal.getZ(i);
          s.color(s.uv[i * 2], s.uv[i * 2 + 1], color);
          colors[j] = color.r; colors[j + 1] = color.g; colors[j + 2] = color.b;
          origins[j] = s.origin.x - center.x; origins[j + 1] = s.origin.y - center.y; origins[j + 2] = s.origin.z - center.z;
          uv[(offset + local) * 2] = s.uv[i * 2]; uv[(offset + local) * 2 + 1] = s.uv[i * 2 + 1];
          components[offset + local] = s.component;
          this.timingTo(s.component, p.getY(i), s.uv[i * 2], s.detail, .65, timing);
          delays[offset + local] = timing[0]; durations[offset + local] = timing[1];
          local++;
        }
      }
      for (let i = 1; i < g.length; i++) {
        const a = g[i - 1], b = g[i];
        let av = 0, bv = 0;
        while (av < a.v.length - 1 || bv < b.v.length - 1) {
          const nextA = a.v[av + 1] ?? Infinity, nextB = b.v[bv + 1] ?? Infinity;
          indices[indexOffset++] = a.offset + av;
          indices[indexOffset++] = b.offset + bv;
          if (nextA <= nextB) {
            indices[indexOffset++] = a.offset + av + 1;
            if (nextA === nextB) {
              indices[indexOffset++] = b.offset + bv;
              indices[indexOffset++] = b.offset + bv + 1;
              indices[indexOffset++] = a.offset + av + 1;
              bv++;
            }
            av++;
          } else {
            indices[indexOffset++] = b.offset + bv + 1;
            bv++;
          }
        }
      }
      offset += local;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aDelay', new THREE.BufferAttribute(delays, 1));
    geometry.setAttribute('aDuration', new THREE.BufferAttribute(durations, 1));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aNormal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('aOrigin', new THREE.BufferAttribute(origins, 3));
    geometry.setAttribute('aUV', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('aComponent', new THREE.BufferAttribute(components, 1));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    return geometry;
  }
}
