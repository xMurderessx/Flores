import * as THREE from '../assets/libs/three.module.js';
import { CONFIG } from './config.js';
import { graphicsTier, selectQuality } from './quality.js';

export function createScene() {
  const canvas = document.querySelector('canvas');
  const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
  let initialTier = selectQuality({ cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory });
  if (initialTier !== 'low') {
    // Consulta de capacidad de 1×1, liberada inmediatamente. Permite elegir
    // MSAA antes de crear el contexto definitivo, cuya opción es inmutable.
    const probe = document.createElement('canvas');
    probe.width = probe.height = 1;
    const gl = probe.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
    if (gl) {
      initialTier = graphicsTier(gl);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }
  // En equipos de poca memoria/hilos se evita MSAA: los puntos mantienen su
  // borde suave en el fragment shader, sin multiplicar el trabajo por muestra.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: initialTier !== 'low', alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.add(new THREE.AmbientLight(0xfff4f4, CONFIG.lighting.ambient));
  const key = new THREE.DirectionalLight(0xfff5ee, 2.1);
  key.position.set(-4, 6, 6);
  const fill = new THREE.DirectionalLight(0xc8e7ff, .65);
  fill.position.set(4, 1, -2);
  const rim = new THREE.DirectionalLight(0xffc5dc, .4);
  rim.position.set(-2, 3, -5);
  scene.add(key, fill, rim);
  return { scene, renderer, canvas, mobile };
}
