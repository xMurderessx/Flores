varying vec3 vColor;
varying vec2 vUV;
varying float vComponent;
#ifdef BUILDING
varying float vProgress;
#endif

float grainHash(vec2 cell) {
  vec3 p = fract(vec3(cell.xyx) * .1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  float grain = grainHash(floor(vUV * 640.0) + vComponent * 31.0);
  #ifdef BUILDING
    // El soporte se materializa al final del viaje de cada región; nunca
    // aparece la flor opaca completa por delante de su construcción.
    float coverage = smoothstep(.72, 1.0, vProgress);
    if (coverage <= 0.0 || grain > coverage) discard;
  #endif
  // Grano anclado al pétalo, atenuado cuando es menor que un píxel: no
  // parpadea con el giro. La continuidad proviene del material opaco.
  float detail = 1.0 - smoothstep(.6, 1.8, length(fwidth(vUV)) * 640.0);
  float coarseGrain = grainHash(floor(vUV * 96.0) + vComponent * 17.0);
  float textureLight = .99 + (coarseGrain - .5) * .04 + (grain - .5) * .08 * detail;
  float vein = 1.0;
  if (vComponent > 4.5) {
    vein -= .028 * (1.0 - smoothstep(.008, .035, abs(vUV.y * 2.0 - 1.0)))
      * smoothstep(.05, .2, vUV.x) * (1.0 - smoothstep(.85, 1.0, vUV.x));
  }
  gl_FragColor = vec4(vColor * textureLight * vein, 1.0);
}
