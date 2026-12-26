// Estado final: sólo transformación, iluminación y tamaño por perspectiva.
// No se leen posiciones iniciales ni se evalúan remolinos o tiempos de aparición.
attribute vec3 aColor;
attribute vec3 aNormal;
attribute float aSize;
attribute float aOpacity;
uniform float uPixelRatio;
uniform float uProjectionScale;
uniform float uSizeScale;
uniform vec3 uLighting;
varying vec3 vColor;
varying float vOpacity;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uSizeScale * uProjectionScale * uPixelRatio / max(.1, -mv.z), .55 * uPixelRatio, 2.3 * uPixelRatio);
  vec3 n = normalize(mat3(modelMatrix) * aNormal);
  vec3 key = normalize(vec3(-.6, .85, 1.2));
  vec3 fill = normalize(vec3(.8, .2, -.4));
  float lighting = uLighting.x + uLighting.y * max(0.0, dot(n, key))
    + uLighting.z * abs(dot(n, fill));
  vColor = aColor * lighting;
  vOpacity = aOpacity;
}
