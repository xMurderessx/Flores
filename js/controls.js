import { CONFIG } from './config.js';
import { clamp } from './math.js';

export function installControls(canvas, rig, signal) {
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    rig.zoomBy(Math.exp(-clamp(delta, -450, 450) * CONFIG.camera.wheelSensitivity));
  }, { passive: false, signal });
  const touches = new Map();
  let previousDistance = 0;
  const distance = () => {
    if (touches.size !== 2) return 0;
    const values = touches.values(), a = values.next().value, b = values.next().value;
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  // Ningún evento de mouse o toque reinicia la introducción. Estos punteros
  // táctiles sólo sirven para el gesto de DOS dedos; un clic no tiene acción.
  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    canvas.setPointerCapture(event.pointerId);
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    previousDistance = distance();
  }, { signal });
  canvas.addEventListener('pointermove', event => {
    const touch = touches.get(event.pointerId);
    if (!touch) return;
    touch.x = event.clientX;
    touch.y = event.clientY;
    const next = distance();
    if (next && previousDistance) rig.zoomBy(next / previousDistance);
    previousDistance = next;
  }, { signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => { touches.delete(event.pointerId); previousDistance = distance(); }, { signal });
  }
}
