// Todos los valores artísticos editables están reunidos aquí.
export const CONFIG = {
  seed: 32819,
  lilies: 9,
  roses: 19,
  leaves: 28,
  rosePetals: [19, 27],
  particles: { desktop: 250000, mobile: 140000, minimumDesktop: 25000, minimumMobile: 25000 },
  // Densidad visual de referencia para compensar suavemente los puntos retirados.
  referenceParticles: { desktop: 480000, mobile: 140000 },
  pixelRatio: { desktop: 1.7, mobile: 1.5 },
  pointSize: .014,
  buildSeconds: 5,
  rotationSeconds: 32,
  butterflySpeed: 1,
  wingFrequency: 5.1,
  lighting: { ambient: .38, key: .62, fill: .19 },
  // fill regula el tamaño del ramo en pantalla, conservando sus proporciones.
  camera: { fov: 35, fill: .85, maxZoom: 3, damping: 8, wheelSensitivity: .0015 },
  colors: {
    lily: ['#B9165D', '#DC357E', '#F278A8', '#FFB4D2', '#FFE3EF', '#FFFFFF'],
    rose: ['#F8E5CE', '#D8BC98', '#F2A5B5', '#CC718D', '#A94765', '#792E46'],
    leaf: ['#183820', '#285334', '#426B3D', '#102818'],
    paper: ['#F0A9BE', '#D98BA5', '#B96D87', '#92506A', '#69374D'],
    ribbon: ['#FFFFFF', '#F5ECE7', '#D6C7C3'],
    butterfly: ['#06102D', '#082B70', '#0059CE', '#008CFF', '#00C8FF', '#72E5FF', '#E3FBFF']
  }
};
