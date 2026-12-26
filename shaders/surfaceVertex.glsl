// La misma malla que antes escribía sólo profundidad ahora rellena cada
// pétalo/pliegue. No se agrega una esfera ni una segunda copia del ramo.
attribute vec3 aColor;
attribute vec3 aNormal;
attribute vec2 aUV;
attribute float aComponent;
uniform float uInset;
uniform vec3 uLighting;
varying vec3 vColor;
varying vec2 vUV;
varying float vComponent;
// La conversión a pantalla es suave en estas superficies: se calcula por
// vértice en vez de repetir tres potencias por cada fragmento cubierto.
vec3 displayColor(vec3 linearColor) {
  vec3 high = 1.055 * pow(max(linearColor, vec3(0.0)), vec3(.416666667)) - .055;
  return mix(high, linearColor * 12.92, lessThanEqual(linearColor, vec3(.0031308)));
}
#ifdef BUILDING
attribute float aDelay;
attribute float aDuration;
attribute vec3 aOrigin;
uniform float uTime;
varying float vProgress;
#endif

void main() {
  vec3 p = position;
  #ifdef BUILDING
    float progress = clamp((uTime - aDelay) / aDuration, 0.0, 1.0);
    float eased = progress * progress * (3.0 - 2.0 * progress);
    if (aComponent > 3.5) p = mix(aOrigin, p, .38 + .62 * eased);
    vProgress = progress;
  #endif
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  mv.z -= uInset;
  gl_Position = projectionMatrix * mv;
  vec3 n = normalize(mat3(modelMatrix) * aNormal);
  float light = uLighting.x
    + uLighting.y * max(0.0, dot(n, normalize(vec3(-.6, .85, 1.2))))
    + uLighting.z * abs(dot(n, normalize(vec3(.8, .2, -.4))));
  vColor = displayColor(aColor * light * .72);
  vUV = aUV;
  vComponent = aComponent;
}
