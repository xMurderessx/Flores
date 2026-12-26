import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from './config.js';

function wingGeometry(upper, side) {
  const shape = new THREE.Shape();
  shape.moveTo(.005, 0);
  if (upper) {
    shape.bezierCurveTo(.12, .31, .37, .38, .37, .22);
    shape.bezierCurveTo(.38, .08, .20, -.015, .005, 0);
  } else {
    shape.bezierCurveTo(.16, .035, .33, -.045, .25, -.19);
    shape.bezierCurveTo(.17, -.29, .035, -.16, .005, 0);
  }
  const edge = shape.getSpacedPoints(90), positions = [], uv = [], indices = [];
  for (let i = 0; i <= 18; i++) {
    const u = i / 18;
    for (let j = 0; j < edge.length; j++) {
      const v = j / (edge.length - 1);
      positions.push(side * edge[j].x * u, edge[j].y * u,
        .022 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI));
      uv.push(u, v);
    }
  }
  for (let i = 0; i < 18; i++) {
    for (let j = 0; j < edge.length - 1; j++) {
      const a = i * edge.length + j, b = a + edge.length;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createButterfly() {
  const group = new THREE.Group();
  group.name = 'Mariposa Morpho articulada';
  group.scale.setScalar(.84);
  const material = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    uniforms: {
      uDeep: { value: new THREE.Color(CONFIG.colors.butterfly[1]) },
      uBlue: { value: new THREE.Color(CONFIG.colors.butterfly[3]) },
      uTurquoise: { value: new THREE.Color(CONFIG.colors.butterfly[4]) },
      uBorder: { value: new THREE.Color(CONFIG.colors.butterfly[0]) },
      uHighlight: { value: new THREE.Color(CONFIG.colors.butterfly[6]) }
    },
    vertexShader: `varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
      void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.0);
        vNormal=normalize(normalMatrix*normal); vView=normalize(-mv.xyz);
        gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
      uniform vec3 uDeep; uniform vec3 uBlue; uniform vec3 uTurquoise;
      uniform vec3 uBorder; uniform vec3 uHighlight;
      void main(){
        float u=vUv.x, v=vUv.y;
        float iridescence=pow(1.0-abs(dot(normalize(vNormal),normalize(vView))),1.6);
        vec3 blue=mix(uDeep,uBlue,smoothstep(.05,.6,u));
        blue=mix(blue,uTurquoise,iridescence*.25+sin(v*3.14159)*.13);
        float veins=1.0-smoothstep(.018,.07,abs(sin(v*40.84+.18*sin(u*12.0))));
        blue*=1.0-veins*.68;
        float border=smoothstep(.85,.94,u);
        blue=mix(blue,uBorder,border);
        float spots=(1.0-smoothstep(.018,.045,abs(u-.93)))*pow(max(0.0,cos(v*75.4)),20.0);
        blue=mix(blue,uHighlight,spots*.8);
        blue*=.78+.22*abs(normalize(vNormal).z);
        gl_FragColor=vec4(blue,1.0);
        #include <colorspace_fragment>
      }`
  });
  const pivots = [];
  for (const side of [-1, 1]) {
    for (const upper of [true, false]) {
      const pivot = new THREE.Group();
      pivot.add(new THREE.Mesh(wingGeometry(upper, side), material));
      group.add(pivot);
      pivots.push({ pivot, side, upper });
    }
  }
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#09152C', roughness: .55, metalness: .2 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 18), bodyMaterial);
  body.scale.set(.019, .135, .022);
  group.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.027, 12, 10), bodyMaterial);
  head.position.y = .13;
  group.add(head);
  for (const side of [-1, 1]) {
    const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(side * .012, .14, 0),
      new THREE.Vector3(side * .025, .23, .005), new THREE.Vector3(side * .073, .24, 0),
      new THREE.Vector3(side * .069, .214, .005));
    const antenna = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, .0021, 5, false), bodyMaterial);
    group.add(antenna);
  }
  let phase = 0;
  return { group, update(t, dt, resting, accelerating) {
    const frequency = resting ? .55 : CONFIG.wingFrequency + Math.sin(t * .73) * .6 + accelerating * .7;
    phase += Math.min(dt, .1) * Math.PI * 2 * frequency;
    for (const { pivot, side, upper } of pivots) {
      const beat = Math.sin(phase - (upper ? 0 : .32) + side * .045);
      pivot.rotation.y = side * (resting ? .22 + .28 * (.5 + .5 * beat) : .10 + 1.35 * (.5 + .5 * beat));
      pivot.rotation.x = (upper ? 1 : -1) * .045 * Math.cos(phase);
    }
  }};
}
