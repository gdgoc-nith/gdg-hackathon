// The Prizes trophy on computers: a small WebGL canvas inside its slot on the
// pinned stage. Being part of the stage, it is held and released with it by the
// browser. On the runner's canvas (mascot.js) it stayed on screen after the
// stage had left, until script moved it. Phones: mobile3d.js.
import * as THREE from 'three';
import { onFrame, onLite, state } from './scroll.js';
import { signals } from './sections.js';

// The picture is a square FRAME trophies high, with BELOW of one under the foot:
// room for the turn (the model is about as wide as it is tall) and the float.
const FRAME = 1.4, BELOW = 0.1, DIST = 7.5;

export async function initTrophy(slot) {
  if (!slot) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'pv-trophy';
  const attrs = { alpha: true, antialias: true, powerPreference: 'low-power', premultipliedAlpha: true };
  const context = canvas.getContext('webgl2', attrs);
  if (!context) return;
  const renderer = new THREE.WebGLRenderer({ canvas, context, ...attrs });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.debug.checkShaderErrors = false; // reading the log stalls the page

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(FRAME / 2 / DIST)), 1, 0.1, 20);
  camera.position.set(0, FRAME / 2 - BELOW, DIST);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6e6a66, 2.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.8);
  key.position.set(3, 4, 8);
  scene.add(key);

  // tools/pack-trophy.mjs merges the station model into one draw call.
  const response = await fetch('assets/models/trophy.bin');
  if (!response.ok) throw new Error('Trophy HTTP ' + response.status);
  const bytes = await response.arrayBuffer();
  const count = new DataView(bytes).getUint32(0, true);
  const xyz = new Int16Array(bytes, 4, count * 3);
  const rgb = new Uint8Array(bytes, bytes.byteLength - count * 3);
  const firstIndex = xyz.byteOffset + xyz.byteLength;
  const indices = new Uint16Array(bytes, firstIndex, (rgb.byteOffset - firstIndex) / 2);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3, true));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  const model = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  model.rotation.x = -Math.PI / 2;
  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -box.min.y, -center.z);
  const holder = new THREE.Group();
  holder.scale.setScalar(1 / (box.max.y - box.min.y));
  holder.add(model);
  const trophy = new THREE.Group();
  trophy.add(holder);
  scene.add(trophy);

  let t = 0, size = 0, visible = false;
  function draw() {
    trophy.rotation.y = (signals.awardsP - 0.5) * 1.2 + Math.sin(t * 0.7) * 0.18;
    trophy.position.y = 0.05 + Math.sin(t * 1.6) * 0.02;
    renderer.render(scene, camera);
  }
  // clientHeight ignores the podium's scale, so the buffer keeps its size in a scroll.
  function fit() {
    const tall = Math.min(slot.clientHeight * 0.88, 260), next = Math.round(tall * FRAME);
    if (!next || next === size) return;
    size = next;
    canvas.style.bottom = `${-tall * BELOW}px`;
    renderer.setSize(size, size);
    draw();
  }
  slot.append(canvas);
  fit(); // also links the shader and uploads the model, behind the loader
  new ResizeObserver(fit).observe(slot);
  onLite(() => { renderer.setPixelRatio(1); draw(); });

  let tick;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !tick) tick = onFrame(frame);
    else if (!visible && tick) { tick(); tick = null; }
  }, { rootMargin: '120px 0px' }).observe(slot);
  let wait = 0;
  function frame(dt) {
    t += dt; wait += dt;
    // Slow float at rest: 30 pictures a second are enough. The scroll turns it at the full rate.
    if (Math.abs(state.vy) < 2 && wait < 1 / 30 - 0.001) return true;
    wait = 0;
    draw();
    return true;
  }
}
