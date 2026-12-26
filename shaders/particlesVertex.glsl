attribute vec3 aStartPosition;
attribute vec3 aTargetPosition;
attribute vec3 aColor;
attribute vec3 aNormal;
attribute vec3 aOrigin;
attribute vec3 aVelocity;
attribute float aSize;
attribute float aDelay;
attribute float aDuration;
attribute float aRandom;
attribute float aComponent;
attribute float aOpacity;
uniform float uTime;
uniform float uPixelRatio;
uniform float uProjectionScale;
uniform float uSizeScale;
uniform vec3 uLighting;
varying vec3 vColor;
varying float vOpacity;

void main() {
  float progress = clamp((uTime - aDelay) / aDuration, 0.0, 1.0);
  float eased = progress * progress * (3.0 - 2.0 * progress);
  vec3 target = aTargetPosition;
  // Los pétalos se despliegan desde su propio centro tridimensional.
  if (aComponent > 3.5) target = mix(aOrigin, target, .38 + .62 * eased);
  vec3 p = mix(aStartPosition, target, eased);
  float swirl = (1.0 - eased) * sin(progress * 3.14159265);
  float phi = aRandom * 6.2831853 + progress * 6.0;
  p += vec3(cos(phi) * .19, sin(phi * 1.3) * .11, sin(phi) * .19) * swirl;
  p += aVelocity * swirl;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uSizeScale * uProjectionScale * uPixelRatio / max(.1, -mv.z), .55 * uPixelRatio, 2.3 * uPixelRatio);
  vec3 n = normalize(mat3(modelMatrix) * aNormal);
  vec3 key = normalize(vec3(-.6, .85, 1.2));
  vec3 fill = normalize(vec3(.8, .2, -.4));
  float lighting = uLighting.x + uLighting.y * max(0.0, dot(n, key))
    + uLighting.z * abs(dot(n, fill));
  vColor = aColor * lighting;
  vOpacity = smoothstep(0.0, .17, progress) * aOpacity;
  if (uTime <= aDelay) gl_PointSize = 0.0;
}
