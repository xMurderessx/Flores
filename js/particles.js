import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from './config.js';
import { seeded } from './math.js';

export async function createBouquetParticles(baked) {
  const load = async path => {
    const response = await fetch(new URL(path, import.meta.url));
    if (!response.ok) throw new Error(`No se pudo cargar el shader: ${path}`);
    return response.text();
  };
  const [vertexShader, fragmentShader, steadyVertex, surfaceVertex, surfaceFragment] = await Promise.all([
    load('../shaders/particlesVertex.glsl'), load('../shaders/particlesFragment.glsl'),
    load('../shaders/particlesSteadyVertex.glsl'),
    load('../shaders/surfaceVertex.glsl'), load('../shaders/surfaceFragment.glsl')
  ]);
  const uniforms = {
    uTime: { value: 0 }, uPixelRatio: { value: 1 }, uProjectionScale: { value: 1000 },
    uSizeScale: { value: CONFIG.pointSize / .012 },
    uLighting: { value: new THREE.Vector3(CONFIG.lighting.ambient, CONFIG.lighting.key, CONFIG.lighting.fill) }
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader,
    transparent: true, depthTest: true, depthWrite: true, blending: THREE.NormalBlending });
  const points = new THREE.Points(baked.geometry, material);
  points.name = 'Superficies florales de partículas';
  points.frustumCulled = false;
  const depthMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: uniforms.uTime, uLighting: uniforms.uLighting,
      uInset: { value: baked.occlusionInset || 0 } },
    vertexShader: surfaceVertex, fragmentShader: surfaceFragment, defines: { BUILDING: 1 },
    side: THREE.DoubleSide, transparent: false, depthWrite: true,
    polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2
  });
  const occlusion = new THREE.Mesh(baked.occlusion, depthMaterial);
  occlusion.name = 'Relleno opaco de pétalos, hojas, papel y moño';
  occlusion.renderOrder = -2;
  const group = new THREE.Group();
  group.name = 'bouquetGroup';
  group.add(occlusion, points);
  const steadyMaterial = new THREE.ShaderMaterial({ uniforms, vertexShader: steadyVertex, fragmentShader,
    transparent: true, depthTest: true, depthWrite: true, blending: THREE.NormalBlending });
  const steadyDepth = new THREE.ShaderMaterial({
    uniforms: { uLighting: uniforms.uLighting, uInset: { value: baked.occlusionInset || 0 } },
    vertexShader: surfaceVertex, fragmentShader: surfaceFragment,
    side: THREE.DoubleSide, transparent: false, depthWrite: true,
    polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2
  });
  const steadyGeometry = new THREE.BufferGeometry();
  for (const key of ['position', 'aColor', 'aNormal', 'aSize', 'aOpacity']) {
    steadyGeometry.setAttribute(key, baked.geometry.attributes[key]);
  }
  steadyGeometry.boundingBox = baked.geometry.boundingBox;
  steadyGeometry.boundingSphere = baked.geometry.boundingSphere;

  // Buckets de 40 ms: antes de aparecer no se envían todos los puntos a la GPU.
  // Al completar se vuelve al orden aleatorio original para que el LOD conserve
  // todas las flores, el moño, los estambres y la base inferior.
  const delays = baked.geometry.attributes.aDelay.array;
  const bins = Math.ceil(CONFIG.buildSeconds / .04) + 1;
  const counts = new Uint32Array(bins), ends = new Uint32Array(bins);
  const order = new Uint32Array(delays.length);
  for (const delay of delays) counts[Math.min(bins - 1, Math.floor(delay / .04))]++;
  let total = 0;
  for (let i = 0; i < bins; i++) { ends[i] = total += counts[i]; counts[i] = total - counts[i]; }
  for (let i = 0; i < delays.length; i++) order[counts[Math.min(bins - 1, Math.floor(delays[i] / .04))]++] = i;
  baked.geometry.setIndex(new THREE.BufferAttribute(order, 1));
  baked.geometry.setDrawRange(0, 0);
  let settled = false;
  return {
    group, points, uniforms,
    get settled() { return settled; },
    async prepare(renderer, camera) {
      const warm = new THREE.Scene();
      warm.add(new THREE.Points(steadyGeometry, steadyMaterial), new THREE.Mesh(baked.occlusion, steadyDepth));
      await renderer.compileAsync(warm, camera);
    },
    update(time, drawCount) {
      if (!settled && time < CONFIG.buildSeconds) {
        uniforms.uTime.value = time;
        points.geometry.setDrawRange(0, ends[Math.min(bins - 1, Math.floor(time / .04))]);
        return;
      }
      if (!settled) {
        settled = true;
        const previous = points.geometry;
        points.geometry = steadyGeometry;
        points.material = steadyMaterial;
        // dispose libera los buffers GPU antes de retirar los atributos CPU.
        previous.dispose();
        for (const key of Object.keys(previous.attributes)) previous.deleteAttribute(key);
        previous.setIndex(null);
        material.dispose();
        baked.geometry = steadyGeometry;
        baked.occlusion.dispose();
        baked.occlusion.deleteAttribute('aDelay');
        baked.occlusion.deleteAttribute('aDuration');
        baked.occlusion.deleteAttribute('aOrigin');
        occlusion.material = steadyDepth;
        depthMaterial.dispose();
      }
      points.geometry.setDrawRange(0, drawCount);
    },
    dispose() {
      for (const geometry of new Set([points.geometry, steadyGeometry, baked.occlusion])) geometry.dispose();
      for (const item of [material, depthMaterial, steadyMaterial, steadyDepth]) item.dispose();
    }
  };
}

// Fondo en coordenadas de pantalla: ni la cámara ni el zoom alteran sus puntos.
// La profundidad máxima permite que la escultura y la mariposa los oculten.
const dustVertex = `attribute float aSize; attribute float aPhase;
  attribute float aRate; attribute float aOpacity; attribute float aDepth;
  attribute vec3 aColor;
  uniform float uTime; uniform float uPixelRatio; uniform vec2 uViewport;
  varying float vAlpha; varying vec3 vColor;
  void main(){
    vec2 drift=vec2(sin(uTime*.055+aPhase),cos(uTime*.043+aPhase*1.7));
    drift*=(.35+.85*aDepth)*2.0/max(uViewport,vec2(1.0));
    gl_Position=vec4(position.xy*2.0-1.0+drift,.999999,1.0);
    gl_PointSize=aSize*uPixelRatio;
    float pulse=.5+.5*sin(uTime*aRate+aPhase+.25*sin(uTime*.11+aPhase*2.3));
    vAlpha=aOpacity*(.22+.78*pulse*pulse)*smoothstep(.05,.8,uTime);
    vColor=aColor;
  }`;
const dustFragment = `varying float vAlpha; varying vec3 vColor;
  void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;
    gl_FragColor=vec4(vColor,vAlpha*(1.0-smoothstep(.12,.5,d)));
    #include <colorspace_fragment>
  }`;

export function createAmbient(limit = 200) {
  const random = seeded(3917), count = 260;
  const geometry = new THREE.BufferGeometry();
  const p = new Float32Array(count * 3), size = new Float32Array(count), phase = new Float32Array(count);
  const rate = new Float32Array(count), opacity = new Float32Array(count), depth = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const palette = ['#FFFFFF', '#FFF3DD', '#EAD4A8'].map(hex => new THREE.Color(hex));
  for (let i = 0; i < count; i++) {
    // Muestreo estratificado: llega a todos los laterales sin grandes huecos.
    const slot = i * 137 % count;
    p.set([((i % 20) + .15 + random() * .7) / 20,
      (Math.floor(i / 20) + .15 + random() * .7) / 13, 0], slot * 3);
    size[slot] = .5 + Math.pow(random(), 1.7) * 1.5;
    phase[slot] = random() * Math.PI * 2;
    rate[slot] = .18 + random() * .37;
    depth[slot] = random();
    opacity[slot] = (.20 + random() * .46) * (.65 + depth[slot] * .35);
    palette[Math.floor(random() * palette.length)].toArray(colors, slot * 3);
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(p, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geometry.setAttribute('aRate', new THREE.BufferAttribute(rate, 1));
  geometry.setAttribute('aOpacity', new THREE.BufferAttribute(opacity, 1));
  geometry.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: 1 },
    uViewport: { value: new THREE.Vector2(1, 1) } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: dustVertex, fragmentShader: dustFragment,
    transparent: true, depthWrite: false, depthTest: true });
  const points = new THREE.Points(geometry, material);
  points.name = 'Puntos estelares de fondo independientes del zoom';
  points.renderOrder = -1;
  points.frustumCulled = false;
  geometry.setDrawRange(0, Math.min(count, limit));
  return { points, uniforms };
}

export class ButterflyTrail {
  constructor(limit = 180) {
    this.count = Math.min(180, limit);
    this.capacity = this.count;
    this.index = 0;
    this.clock = 0;
    this.lastTime = null;
    this.previous = new THREE.Vector3();
    this.direction = new THREE.Vector3();
    this.speed = 0;
    this.distanceClock = 0;
    this.aliveUntil = 0;
    this.random = seeded(29871);
    this.positions = new Float32Array(this.count * 3);
    this.birth = new Float32Array(this.count).fill(-20);
    this.lifetimes = new Float32Array(this.count).fill(.75);
    this.sizes = new Float32Array(this.count).fill(.006);
    this.seeds = new Float32Array(this.count);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aBirth', new THREE.BufferAttribute(this.birth, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aDuration', new THREE.BufferAttribute(this.lifetimes, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(this.seeds, 1).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { uTime: { value: 0 }, uProjectionScale: { value: 1000 }, uPixelRatio: { value: 1 } };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, transparent: true,
      depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aBirth; attribute float aDuration;
        attribute float aSize; attribute float aSeed; uniform float uTime;
        uniform float uProjectionScale; uniform float uPixelRatio;
        varying float vLife; varying vec3 vColor;
        void main(){float age=max(0.0,uTime-aBirth);vLife=clamp(1.0-age/aDuration,0.0,1.0);
          vec3 drift=vec3(sin(aSeed*61.0),.25*cos(aSeed*37.0),cos(aSeed*71.0));
          vec3 p=position+drift*age*.045;
          vec4 mv=modelViewMatrix*vec4(p,1.0);gl_Position=projectionMatrix*mv;
          gl_PointSize=clamp(aSize*uProjectionScale/max(.1,-mv.z),.65,2.5)*uPixelRatio;
          vColor=aSeed<.34?vec3(.90,.96,1.0):aSeed<.68?vec3(.42,.78,1.0):vec3(.18,.52,1.0);
          if(vLife<=0.0)gl_PointSize=0.0;
        }`,
      fragmentShader: `varying float vLife; varying vec3 vColor;
        void main(){float d=length(gl_PointCoord-.5);if(d>.5||vLife<=0.0)discard;
          float fade=vLife*vLife*(3.0-2.0*vLife);
          gl_FragColor=vec4(vColor,fade*.58*(1.0-smoothstep(.10,.5,d)));
          #include <colorspace_fragment>
        }`
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = 'Polvo luminoso del recorrido de la mariposa';
    this.points.frustumCulled = false;
  }

  update(t, dt, position, resting) {
    this.uniforms.uTime.value = t;
    if (this.lastTime === null) {
      this.previous.copy(position); this.lastTime = t;
      return;
    }
    if (resting) {
      this.previous.copy(position); this.lastTime = t;
      this.clock = 0; this.distanceClock = 0;
      return;
    }
    const elapsed = Math.max(0, t - this.lastTime);
    this.direction.subVectors(position, this.previous);
    const distance = this.direction.length();
    if (distance <= .00001) {
      this.previous.copy(position); this.lastTime = t;
      this.clock = 0; this.distanceClock = 0;
      return;
    }
    const speed = elapsed > 0 ? distance / elapsed : 0;
    this.speed += (speed - this.speed) * (1 - Math.exp(-elapsed * 7));
    if (distance > .00001) this.direction.multiplyScalar(1 / distance);
    const motion = Math.min(1, this.speed / 4);
    const interval = 1 / ((18 + 24 * motion) * (t < CONFIG.buildSeconds ? 1.25 : 1));
    this.clock = Math.min(this.clock + elapsed, interval * 12);
    this.distanceClock = Math.min(.5, this.distanceClock + distance);
    const first = this.index;
    let emitted = 0;
    // Un conjunto fijo se reutiliza; se interpolan las emisiones entre las dos
    // posiciones observadas, sin alterar el vuelo ni crear racimos por fotograma.
    while (elapsed > 0 && this.clock >= interval && this.distanceClock >= .012 && emitted < 12) {
      this.clock -= interval;
      this.distanceClock -= .012;
      const birthTime = t - this.clock;
      const along = Math.min(1, Math.max(0, (birthTime - this.lastTime) / elapsed));
      const j = this.index * 3;
      for (let axis = 0; axis < 3; axis++) {
        const start = this.previous.getComponent(axis);
        this.positions[j + axis] = start + (position.getComponent(axis) - start) * along
          - this.direction.getComponent(axis) * .035 + (this.random() - .5) * .014;
      }
      this.birth[this.index] = birthTime;
      this.lifetimes[this.index] = .5 + this.random() * .5 + motion * .2;
      this.aliveUntil = Math.max(this.aliveUntil, birthTime + this.lifetimes[this.index]);
      this.sizes[this.index] = .0045 + this.random() * .0045;
      this.seeds[this.index] = this.random();
      this.index = (this.index + 1) % this.count;
      emitted++;
    }
    if (resting || distance <= .00001) this.clock = 0;
    this.previous.copy(position);
    this.lastTime = t;
    if (emitted) {
      for (const attribute of Object.values(this.geometry.attributes)) {
        attribute.clearUpdateRanges();
        const head = Math.min(emitted, this.count - first);
        attribute.addUpdateRange(first * attribute.itemSize, head * attribute.itemSize);
        if (head < emitted) attribute.addUpdateRange(0, (emitted - head) * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }

  setLimit(limit) {
    this.count = Math.max(1, Math.min(this.capacity, Math.floor(limit)));
    this.index %= this.count;
    this.geometry.setDrawRange(0, this.count);
  }
}
