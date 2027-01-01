// Adaptive, in-flow 3D for touch phones.
// Uses ONE shared WebGL2 canvas + renderer across inline mobile slots (#about
// avatar and #awards trophy) and pre-compiles both scenes in idle time so
// scrolling between sections never triggers GPU-blocking WebGL2 context
// creation/destruction or shader compilation mid-swipe.
import { reduced, state } from './scroll.js';

let generation = 0;
let threePromise = null;
let avatarPromise = null;
let trophyBytesPromise = null;

// Shared inline WebGL2 state across #about and #awards.
let shared = null;
let buildPromise = null;
let currentSlotId = null;
let visibleSlots = new Map();
let slotRegistry = null;

function loadThree() {
  return threePromise || (threePromise = import('../../vendor/three/three.module.min.js'));
}

function loadAvatarMod() {
  return avatarPromise || (avatarPromise = import('../../engine/world/avatar.js'));
}

// Download the renderer, the avatar code, the skin and the trophy model without
// building anything: page.js calls this while the loader is finishing.
export function warmMobile3D(skin = 'assets/me.png') {
  if (reduced) return;
  loadThree().catch(() => {});
  loadAvatarMod().catch(() => {});
  loadTrophyBytes().catch(() => {});
  if (skin) new Image().src = skin;
}

// Each slot shows a still (pv.css) while the shared canvas is elsewhere or
// still loading: the figure once it has drawn with its skin, the trophy at once.
let avatarDrawn = false;
function markLive() {
  const ok = !!shared && !shared.lost;
  slotRegistry?.get('about')?.classList.toggle('is-live', ok && avatarDrawn && currentSlotId === 'about');
  slotRegistry?.get('trophy')?.classList.toggle('is-live', ok && currentSlotId === 'trophy');
}

function loadTrophyBytes() {
  return trophyBytesPromise || (trophyBytesPromise = fetch('assets/models/trophy.bin').then(r => {
    if (!r.ok) throw new Error('Trophy HTTP ' + r.status);
    return r.arrayBuffer();
  }));
}

function makeRenderer(THREE, canvas) {
  const attrs = { alpha: true, antialias: false, powerPreference: 'low-power', premultipliedAlpha: true };
  const context = canvas.getContext('webgl2', attrs) || canvas.getContext('webgl', attrs);
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context, ...attrs });
  renderer.setPixelRatio(1); // Cap DPR at 1 on mobile to prevent fill-rate stalls.
  renderer.setClearColor(0x000000, 0);
  renderer.debug.checkShaderErrors = false;
  return renderer;
}

function buildTrophyScene(THREE, bytes) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
  camera.position.set(0, 0.62, 3.35);
  camera.lookAt(0, 0.52, 0);

  scene.add(new THREE.HemisphereLight(0xfff5dc, 0x4b3f33, 2.2));
  const key = new THREE.DirectionalLight(0xffe7a8, 2.1);
  key.position.set(2.5, 4.0, 5.5);
  scene.add(key);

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

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const model = new THREE.Mesh(geometry, material);
  model.rotation.x = -Math.PI / 2;
  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -box.min.y, -center.z);
  const holder = new THREE.Group();
  holder.scale.setScalar(1.05 / (box.max.y - box.min.y));
  holder.add(model);
  scene.add(holder);

  return {
    scene,
    camera,
    update(t) {
      holder.rotation.y = Math.sin(t * 0.65) * 0.55;
      holder.position.y = Math.sin(t * 1.45) * 0.03;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

function buildAvatarScene(THREE, createAvatar, skin, onLoaded, onTap) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 40);
  camera.position.set(0, 1.0, 5.1);
  camera.lookAt(0, 0.92, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x77736e, 2.35));
  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(2.5, 3.8, 6);
  scene.add(key);

  const av = createAvatar(skin, { onFace: onLoaded });
  av.root.position.set(0, -0.22, 0);
  scene.add(av.root);

  let nextWave = 1.6;
  const motion = { speed: 0, run: false, fly: -1, lookYaw: 0, lookPitch: 0 };

  return {
    scene,
    camera,
    wave() { av.wave(); },
    update(t, dt) {
      if (t >= nextWave && !reduced) {
        av.wave();
        nextWave = t + 5.5 + Math.random() * 2.5;
      }
      av.root.rotation.y = Math.sin(t * 0.7) * 0.14;
      motion.lookYaw = Math.sin(t * 0.95) * 0.22;
      motion.lookPitch = Math.sin(t * 0.6) * 0.06;
      av.update(dt, motion);
    },
    dispose() {
      av.material?.map?.dispose?.();
      av.material?.dispose?.();
    },
    onTap,
  };
}

async function ensureShared(skin) {
  if (shared && !shared.lost) return shared;
  if (buildPromise) return buildPromise;
  // The phone took the context away and has not given it back: start afresh.
  if (shared) { shared.dispose(); avatarDrawn = false; }

  const myGen = generation;
  buildPromise = (async () => {
    const [THREE, { createAvatar }, bytes] = await Promise.all([
      loadThree(),
      loadAvatarMod(),
      loadTrophyBytes(),
    ]);
    if (myGen !== generation) return null;

    const canvas = document.createElement('canvas');
    canvas.className = 'pv-inline-3d pv-inline-avatar';
    canvas.setAttribute('aria-hidden', 'true');
    const renderer = makeRenderer(THREE, canvas);
    if (!renderer) return null;

    let raf = 0, last = 0, acc = 0, t = 0, stopped = false, lastW = 0, lastH = 0;

    const avatarScene = buildAvatarScene(THREE, createAvatar, skin, () => {
      avatarDrawn = true;
      if (shared && !shared.lost && currentSlotId === 'about') renderNow();
      markLive();
    });
    const trophyScene = buildTrophyScene(THREE, bytes);
    // A skin that never arrives leaves the default skin on: show that one.
    setTimeout(() => { if (!avatarDrawn) { avatarDrawn = true; markLive(); } }, 4000);

    // Pre-compile both scenes on this single context, yielding one macrotask
    // between shaders so #about -> #awards switching performs zero shader
    // linking mid-scroll without blocking hero settle on a single long task.
    renderer.compile(avatarScene.scene, avatarScene.camera);
    await new Promise(r => setTimeout(r, 0));
    if (myGen !== generation) {
      avatarScene.dispose();
      trophyScene.dispose();
      renderer.dispose();
      canvas.remove();
      return null;
    }
    renderer.compile(trophyScene.scene, trophyScene.camera);

    const scenes = {
      about: avatarScene,
      trophy: trophyScene,
    };

    function sizeToSlot(slot) {
      if (!slot) return false;
      const w = Math.max(1, Math.round(slot.clientWidth));
      const h = Math.max(1, Math.round(slot.clientHeight));
      // Reuse the already-allocated WebGL2 drawing buffer across small
      // slot deltas (e.g. #about -> #awards) so mid-scroll handoff avoids
      // framebuffer reallocation and GPU pipeline stalls.
      if (!lastW || w > lastW || h > lastH || lastW - w > 64 || lastH - h > 64) {
        lastW = w;
        lastH = h;
        renderer.setSize(w, h, false);
      }
      const s = scenes[currentSlotId];
      if (s && Math.abs(s.camera.aspect - w / h) > 0.001) {
        s.camera.aspect = w / h;
        s.camera.updateProjectionMatrix();
      }
      return true;
    }

    function renderNow() {
      const s = scenes[currentSlotId];
      if (!s || shared?.lost) return;
      renderer.render(s.scene, s.camera);
    }

    const tick = now => {
      raf = 0;
      if (stopped || document.hidden || shared?.lost || !currentSlotId || !visibleSlots.get(currentSlotId)) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.033;
      last = now;
      // Pause inline 3D ticks during rapid flicks so touch scroll compositing stays silky.
      if (Math.abs(state.vy) > 420) {
        acc = 0;
        raf = requestAnimationFrame(tick);
        return;
      }
      acc += dt;
      if (acc >= 1 / 30 - 0.002) {
        t += acc;
        const s = scenes[currentSlotId];
        if (s) {
          s.update(t, acc);
          renderer.render(s.scene, s.camera);
        }
        acc = 0;
      }
      raf = requestAnimationFrame(tick);
    };

    const kick = () => {
      if (!raf && !stopped && !reduced && !document.hidden && currentSlotId && visibleSlots.get(currentSlotId)) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    };

    const stop = () => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      last = 0;
    };

    const ro = new ResizeObserver(() => {
      const slot = slotRegistry?.get(currentSlotId);
      if (slot && sizeToSlot(slot)) renderNow();
    });

    const onTap = () => {
      if (currentSlotId === 'about') {
        avatarScene.wave();
        kick();
      }
    };
    canvas.addEventListener('pointerdown', onTap, { passive: true });

    const onVis = () => { if (document.hidden) stop(); else kick(); };
    document.addEventListener('visibilitychange', onVis);

    // The canvas is hidden without its context (page.js), so the slot shows its still again.
    const onLost = e => { e.preventDefault(); if (shared) shared.lost = true; stop(); markLive(); };
    const onRestored = () => {
      if (shared) shared.lost = false;
      renderNow();
      markLive();
      kick();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    shared = {
      lost: false,
      attach(id, slot) {
        if (!slot?.isConnected) return;
        const sameTarget = currentSlotId === id && canvas.parentElement === slot;
        currentSlotId = id;
        canvas.className = id === 'about'
          ? 'pv-inline-3d pv-inline-avatar'
          : 'pv-inline-3d pv-inline-trophy';
        if (!sameTarget) {
          ro.disconnect();
          slot.append(canvas);
          ro.observe(slot);
        }
        sizeToSlot(slot);
        renderNow();
        markLive();
        kick();
      },
      pause() {
        stop();
      },
      dispose() {
        stopped = true;
        stop();
        ro.disconnect();
        document.removeEventListener('visibilitychange', onVis);
        canvas.removeEventListener('pointerdown', onTap);
        canvas.removeEventListener('webglcontextlost', onLost);
        canvas.removeEventListener('webglcontextrestored', onRestored);
        avatarScene.dispose();
        trophyScene.dispose();
        renderer.dispose();
        canvas.remove();
        currentSlotId = null;
        lastW = lastH = 0;
        if (shared === ctx) shared = null;
      },
    };
    const ctx = shared;

    if (myGen !== generation) {
      shared.dispose();
      return null;
    }
    return shared;
  })().finally(() => {
    buildPromise = null;
  });

  return buildPromise;
}

export function releaseMobile3D() {
  generation++;
  visibleSlots.clear();
  if (!shared) return;
  try { shared.dispose(); } catch {}
  shared = null;
  currentSlotId = null;
  avatarDrawn = false;
  markLive();
}

export function initMobile3D(root, { skin = 'assets/me.png' } = {}) {
  if (!('IntersectionObserver' in window) || reduced) return { ready: Promise.resolve(), release: releaseMobile3D };

  const slots = [
    { id: 'about', el: root.querySelector('.pv-slot-about') },
    { id: 'trophy', el: root.querySelector('.pv-slot-trophy') },
  ].filter(s => s.el);

  slotRegistry = new Map(slots.map(s => [s.id, s.el]));
  visibleSlots = new Map();

  // Pre-compile the shared WebGL2 context (avatar + trophy) during the
  // loading screen so fast scrolling to About/Prizes has zero shader stall.
  const aboutEl = slotRegistry.get('about');
  const ready = ensureShared(skin).then(ctrl => {
    if (ctrl && aboutEl?.isConnected && !currentSlotId && visibleSlots.size === 0) {
      visibleSlots.set('about', false);
      ctrl.attach('about', aboutEl);
      ctrl.pause();
    }
  }).catch(() => {});

  for (const s of slots) {
    const io = new IntersectionObserver(async ([entry]) => {
      const hit = Boolean(entry?.isIntersecting);
      visibleSlots.set(s.id, hit);
      if (hit) {
        try {
          const ctrl = await ensureShared(skin);
          if (ctrl && visibleSlots.get(s.id)) ctrl.attach(s.id, s.el);
        } catch (err) {
          console.warn(`Mobile 3D (${s.id}):`, err);
        }
      } else if (currentSlotId === s.id) {
        const other = slots.find(o => o.id !== s.id && visibleSlots.get(o.id));
        if (other && shared) shared.attach(other.id, other.el);
        else shared?.pause();
      }
    }, { rootMargin: '40px 0px' }); // Stills (pv.css) cover the slot until it arrives.
    io.observe(s.el);
  }

  return { ready, release: releaseMobile3D };
}
