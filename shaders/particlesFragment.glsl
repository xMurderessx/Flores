varying vec3 vColor;
varying float vOpacity;
void main() {
  float radius = length(gl_PointCoord - vec2(.5));
  if (radius > .5 || vOpacity < .01) discard;
  float alpha = (1.0 - smoothstep(.34, .5, radius)) * vOpacity;
  gl_FragColor = vec4(vColor, alpha);
  #include <colorspace_fragment>
}
