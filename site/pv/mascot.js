// The page view's runner: the site's avatar (engine/world/avatar.js, the
// skin from home.config.js) in one transparent WebGL canvas over the page.
//
// Only a few sections have a runner, to keep the page light: About, Sponsors and
// Past events each hold an empty `.pv-slot` element. The director stands the
// runner in a slot while it is on screen, in that slot's pose, and moves it to
// the next one while neither is in view. The last slot (`crater`) hands over to
// the End scene, which draws its own figure falling into the portal.
// Whenever there is nothing to draw the canvas is hidden, so the sections in
// between do not pay for a full-screen WebGL layer.
// The trophy shares the canvas but has its own anchor outside the runner path.
import * as THREE from 'three';
import { createAvatar } from '@engine/world/avatar.js';
import { onFrame, onRead, onLite, state, phone, reduced } from './scroll.js';
import { signals } from './sections.js';
import { aboutEntrance } from './about.js';

const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const angle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const FOV = 26, DIST = 16, AV_H = 1.8;
const SLACK = 128; // px the canvas may reach past the screen, so a slide uncovers no cut edge
const YAW = { front: 0, left: -0.95, right: 0.95 };

export async function initMascot(root, { skin = '' } = {}) {
  if (reduced) return null;
  const weak = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);

  const mobile = matchMedia('(max-width: 760px)').matches;
  const small = Math.min(innerWidth, innerHeight) < 700;
  const canvas = document.createElement('canvas');
  canvas.className = 'pv-mascot';
  canvas.setAttribute('aria-hidden', 'true');
  let renderer;
  try {
    // Ask for the context on this canvas first: without WebGL the page simply has no runner.
    const attrs = { alpha: true, antialias: !small && !mobile && !weak, powerPreference: 'low-power', premultipliedAlpha: true };
    const context = canvas.getContext('webgl2', attrs);
    if (!context) return null;
    renderer = new THREE.WebGLRenderer({ canvas, context, ...attrs });
  } catch (err) {
    console.warn('Page view runner: WebGL unavailable', err);
    return null;
  }
  root.append(canvas);
  // Phones draw the full-screen runner layer at 1x pixels: the blocky model still reads cleanly.
  renderer.setPixelRatio(small || mobile || weak ? 1 : Math.min(devicePixelRatio || 1, 1.25));
  renderer.setClearColor(0x000000, 0);
  // Shader error checks read the compile log synchronously, which stalls the
  // page each time a new shader is linked. All shaders are compiled up front
  // (warm() below), so there is nothing to check once the page is running.
  renderer.debug.checkShaderErrors = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, DIST);
  // Neutral white light, so the skin shows its own colours: the front reads at
  // about full brightness, the sides and top a little darker for depth.
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6e6a66, 2.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.8);
  key.position.set(3, 4, 8);
  scene.add(key);

  // ---------- Runner ----------
  let face0 = null;
  const av = createAvatar(skin, { onFace: () => { face0 = null; captureFace(); } });
  const runner = new THREE.Group();
  runner.add(av.root);
  scene.add(runner);

  // Blinks: the 8×8 face is repainted on the skin canvas.
  const skinCanvas = av.material.map.image;
  const sctx = skinCanvas.getContext('2d', { willReadFrequently: true });
  let blinkShown = false;
  function captureFace() { try { face0 = sctx.getImageData(8, 8, 8, 8); } catch { face0 = null; } }
  captureFace();
  function setBlink(blink) {
    if (blink === blinkShown || !face0) return;
    blinkShown = blink;
    sctx.putImageData(face0, 8, 8);
    // The face stays exactly as the skin draws it; the only change is a blink,
    // where the eye row takes the skin's own cheek colour, a shade darker.
    if (blink) {
      const d = face0.data, i = (6 * 8 + 2) * 4;
      sctx.fillStyle = `rgb(${d[i] * 0.88 | 0},${d[i + 1] * 0.85 | 0},${d[i + 2] * 0.82 | 0})`;
      for (const x of [1, 2, 5, 6]) sctx.fillRect(8 + x, 8 + 5, 1, 1);
    }
    av.material.map.needsUpdate = true;
  }

  // Soft contact shadow.
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2 + 0.35;
  av.root.add(shadow);

  // ---------- Trophy (preloaded upfront during loading gate so #awards never stutters mid-scroll) ----------
  const trophy = new THREE.Group();
  trophy.visible = false;
  scene.add(trophy);
  async function loadTrophy() {
    try {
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
      trophy.add(holder);
    } catch (err) {
      console.warn('Trophy did not load', err);
    }
  }

  // ---------- Dust puffs (time based) ----------
  const cAsh = new THREE.Color(0x2dd4bf);
  const NPUFF = 40;
  const puffs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), NPUFF);
  puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const puffState = Array.from({ length: NPUFF }, () => ({ life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 0.1 }));
  for (let i = 0; i < NPUFF; i++) puffs.setColorAt(i, cAsh);
  scene.add(puffs);
  let puffNext = 0;
  const puffAt = new THREE.Vector3();
  function puff(x, y, z, n, { color = cAsh, spread = 1, up = 0.6, size = 0.12, life = 0.7 } = {}) {
    if (small) { n = Math.ceil(n / 2); size *= 0.75; up *= 0.6; }
    for (let k = 0; k < n; k++) {
      const i = puffNext, s = puffState[i]; puffNext = (puffNext + 1) % NPUFF;
      s.life = s.max = life * (0.7 + Math.random() * 0.6);
      s.p.set(x + (Math.random() - 0.5) * 0.3 * spread, y + Math.random() * 0.1, z + (Math.random() - 0.5) * 0.3);
      s.v.set((Math.random() - 0.5) * 1.4 * spread, up * (0.4 + Math.random()), (Math.random() - 0.5) * 0.8);
      s.s = size * (0.6 + Math.random() * 0.8);
      puffs.setColorAt(i, color);
    }
    puffs.instanceColor.needsUpdate = true;
  }

  // ---------- Layout helpers ----------
  let vw = innerWidth, vh = innerHeight, ppu = 1;
  // The canvas window: where it sits on screen (x, y) and its size (cw, ch), in CSS px.
  // `top` is the vertical offset written to the canvas: y on screen, or in the
  // page while the canvas is attached to it (attachCanvas).
  const win = { x: 0, y: 0, top: 0, cw: 0, ch: 0, shownX: NaN, shownY: NaN, smallFrames: 0 };
  const journal = root.querySelector('.pv-journal');
  let paged = false, rootTop = 0;
  let slotsDirty = true, journalTop = 0, journalBottom = 0, inJournal = false;
  function resize() {
    const nextVw = innerWidth, nextVh = innerHeight;
    if (nextVw !== vw) { win.cw = 0; win.smallFrames = 0; } // only reallocate buffer when width changes (prevents mobile URL bar reallocs)
    vw = nextVw; vh = nextVh;
    slotsDirty = true;
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
    ppu = vh / (2 * DIST * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
  }
  resize();
  addEventListener('resize', resize);
  document.fonts?.ready.then(() => { slotsDirty = true; });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { slotsDirty = true; }).observe(root);
  // Lite mode (scroll.js): the runner is drawn at 1x pixels.
  let buffered = false;
  onLite(() => {
    if (renderer.getPixelRatio() === 1) return;
    renderer.setPixelRatio(1);
    win.cw = 0;
    win.smallFrames = 0;
    if (buffered && !phone) ensureDesktopBuffer(); // now, not on the next draw in a scroll
  });
  const toWorld = (px, py, out = new THREE.Vector3()) => out.set((px - vw / 2) / ppu, (vh / 2 - py) / ppu, 0);

  const slots = $$('[data-slot]').map(el => ({
    el, name: el.dataset.slot, pose: el.dataset.pose || 'idle', face: el.dataset.face || 'front',
    scale: +el.dataset.scale || 0.94, pinned: false,
    mode: el.dataset.move || '',
    // Stands on its spot from the moment it comes into view, without an entrance.
    stand: el.dataset.slot === 'partners',
    sticky: 'sticky' in el.dataset, pin: el.closest('.pv-pin'), rect: null, hold: [0, 0],
    docLeft: 0, docTop: NaN, width: 0, height: 0, pinTop: 0, pinH: 0,
  }));
  const trophySlot = slots.find(s => s.name === 'trophy');
  // Cache static slot document boxes when layout changes, and only read live
  // DOM rects during scroll for sticky/treadmill slots currently in view.
  function measureSlots(y) {
    slotsDirty = false;
    rootTop = root.getBoundingClientRect().top + y;
    if (journal) {
      const rect = journal.getBoundingClientRect();
      journalTop = rect.top + y;
      journalBottom = rect.bottom + y;
    }
    for (const s of slots) {
      const r = s.el.getBoundingClientRect();
      s.width = r.width; s.height = r.height;
      s.docLeft = r.left;
      if (s.sticky && s.pin) {
        const pr = s.pin.getBoundingClientRect();
        s.pinTop = pr.top + y;
        s.pinH = pr.height;
        if (Number.isNaN(s.docTop) || pr.top > 1) s.docTop = r.top + y;
        s.hold = [s.pinTop - vh * 0.05, s.pinTop + Math.max(vh * 0.3, s.pinH - vh)];
      } else {
        s.docTop = r.top + y;
        const c = s.docTop + s.height / 2;
        s.hold = [c - vh * 0.66, c - vh * 0.4];
      }
    }
  }
  const act = [];
  let previousY = NaN;
  function layout() {
    const y = state.y;
    if (!slotsDirty && y === previousY) return;
    previousY = y;
    if (slotsDirty) measureSlots(y);
    const middle = y + vh * 0.5;
    inJournal = middle >= journalTop && middle < journalBottom;
    act.length = 0;
    for (const s of slots) {
      let top = s.docTop - y, r;
      if (s.sticky && s.pin && s.width && s.height) {
        const pTop = s.pinTop - y, pBot = pTop + s.pinH;
        s.pinned = pTop <= 1 && pBot >= vh - 1;
        if (pTop <= vh && pBot >= 0) {
          r = s.el.getBoundingClientRect();
          if (s.mode === 'treadmill') s.parentRect = s.el.parentElement.getBoundingClientRect();
        } else {
          if (pBot < 0) top = s.pinTop + s.pinH - s.height - y;
          r = { left: s.docLeft, top, right: s.docLeft + s.width, bottom: top + s.height, width: s.width, height: s.height };
          if (s.mode === 'treadmill') s.parentRect = r;
        }
      } else {
        s.pinned = false;
        r = { left: s.docLeft, top, right: s.docLeft + s.width, bottom: top + s.height, width: s.width, height: s.height };
      }
      s.rect = r;
      if (s === trophySlot || !r.width || !r.height) continue;
      act.push(s);
    }
  }
  onRead(layout);
  // Feet position and height (world units) for a slot.
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  function anchor(s, out) {
    const r = s.rect;
    toWorld(r.left + r.width / 2, r.bottom, out);
    return Math.max(0.6, (r.height * s.scale) / ppu);
  }
  // Where the runner is for a slot at `local` (0–1) through its hold.
  function place(s, local, out) {
    const h = anchor(s, out);
    out.z = 0;
    if (s.mode === 'treadmill') {
      // Past events: runs the length of the ledge as the rail moves (left to right, back on the way up).
      const L = s.parentRect || s.rect;
      out.x = (L.left + L.width * (0.06 + local * 0.84) - vw / 2) / ppu;
    }
    return h;
  }

  // ---------- Poses layered over avatar.update ----------
  const P = { armR: 0, armL: 0, armRz: 0, armLz: 0, legR: 0, legL: 0, legRz: 0, legLz: 0, lean: 0 };
  const custom = { ...P };
  let weight = 0, t = 0;
  const POSES = {
    point: () => Object.assign(custom, { armR: -1.6, armRz: -0.05, armL: 0.15, armLz: 0.55, legR: -0.12, legL: 0.12, legRz: -0.06, legLz: 0.06, lean: -0.04 }),
  };

  // ---------- Director ----------
  // Each frame the slots give a target (where the runner should be). Springs
  // then move the runner there, so every change of course has weight and no
  // move ever jumps. The springs work in page coordinates (screen y + scroll),
  // which keeps the runner locked to a section as it scrolls, and switch to
  // screen coordinates while a pinned stage holds the runner still on screen.
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
  let height = 1, yaw = 0, z = 0, visible = false, held = null, wasTravel = false;
  let speedAmt = 0;
  const motion = { speed: 0, run: false, fly: -1, lookYaw: 0, lookPitch: 0 };
  let pointer = { x: 0.5, y: 0.5 };
  // Pointer move isn't used on touch phones.
  if (!phone) addEventListener('pointermove', e => { pointer = { x: e.clientX / vw, y: e.clientY / vh }; }, { passive: true });

  // Spring state, in px (x on screen, y in page coordinates, h tall) and world units (z).
  const S = { x: 0, y: 0, z: 0, h: 0, vx: 0, vy: 0, vz: 0, vh: 0, init: false, attach: null, scroll: 0, entering: false };
  const SPRING = { xy: [22, 0.9], h: [14, 1], z: [8, 0.85] };
  function spring(dt, key, vkey, target, [w, zeta]) {
    S[vkey] += (w * w * (target - S[key]) - 2 * zeta * w * S[vkey]) * dt;
    S[key] += S[vkey] * dt;
  }
  // Squash and stretch: a damped spring on the body's height/width ratio.
  let squash = 0, squashV = 0, roll = 0, blinkT = 2.5, blinking = 0;
  const kick = v => { squashV += v; };

  function direct(dt) {
    const y = state.y; // read at the start of the frame; scrollY here would force a style pass
    let i = 0;
    while (i < act.length - 1 && y > act[i + 1].hold[0]) i++;
    const A = act[i], B = act[i + 1];
    if (!A) return { travel: false, A: slots[0] };
    let travel = false, k = 0;
    if (B && y > A.hold[1]) {
      k = clamp((y - A.hold[1]) / Math.max(1, B.hold[0] - A.hold[1]));
      travel = true;
    }
    const local = clamp((y - A.hold[0]) / Math.max(1, A.hold[1] - A.hold[0]));
    let pose = A.pose, face = A.face, mode = A.mode, attach = A, h;

    if (travel) {
      // Slots are always more than a screen apart: stay with the first section
      // while it is on screen, then come in with the next one.
      const hA = place(A, 1, tmpA), hB = place(B, 0, tmpB);
      const feet = vh / 2 - tmpA.y * ppu;
      // Switch only once the runner itself (not just its target) is off screen.
      const aOn = ((feet > -hA * ppu * 0.05 && feet - hA * ppu < vh) || (S.attach === A && visible)) && k < 0.98;
      attach = aOn ? A : B;
      if (aOn) { tgt.copy(tmpA); h = hA; }
      else {
        tgt.copy(tmpB); h = hB; mode = '';
        if (B.stand) { pose = B.pose; face = B.face; } else { pose = 'run'; face = 'front'; }
      }
    } else {
      h = place(A, local, tgt);
      // On the ledge: face the way it is running, 3/4 so the face shows.
      if (mode === 'treadmill') { if (S.vx < -25) face = 'left'; else if (S.vx > 25) face = 'right'; else face = yaw < 0 ? 'left' : 'right'; }
    }

    // ----- Springs -----
    const tx = tgt.x * ppu + vw / 2, ty = (vh / 2 - tgt.y * ppu) + y, th = h * ppu;
    const pinned = attach.pinned;
    if (pinned) S.y += y - S.scroll;
    S.scroll = y;
    if (!S.init) { Object.assign(S, { x: tx, y: ty, z: 0, h: th, vx: 0, vy: 0, vz: 0, vh: 0, init: true, attach }); }
    if (attach.stand) {
      if (attach !== S.attach) { yaw = YAW[face] ?? 0; weight = POSES[pose] ? 1 : 0; }
      Object.assign(S, { x: tx, y: ty, z: 0, h: th, vx: 0, vy: 0, vz: 0, vh: 0, attach, entering: false });
    } else if (attach !== S.attach) {
      // The runner changes section off screen and enters from the nearest edge.
      const sy = ty - y;
      if (travel) { S.x = tx; S.y = (sy > vh / 2 ? vh + th * 1.08 : -th * 0.08) + y; S.z = -5; S.h = th * 0.9; S.vz = 0; }
      S.vx = S.vy = 0;
      S.entering = travel;
      S.attach = attach;
    }
    // Off screen and not making an entrance: no need to fly across the page.
    if (!visible && !S.entering && Math.hypot(tx - S.x, ty - S.y) > vh * 0.55) { S.x = tx; S.y = ty; S.vx = S.vy = 0; }
    // Keep non-traveling vertical spring tight against rapid touch-flick scroll.
    if (!travel && !pinned && !S.entering && Math.abs(ty - S.y) > vh * 0.65) {
      S.y = ty + Math.sign(S.y - ty) * vh * 0.65;
      S.vy *= 0.25;
    }
    const steps = attach.stand ? 0 : Math.max(1, Math.ceil(dt / (1 / 120))), sdt = dt / steps;
    for (let n = 0; n < steps; n++) {
      spring(sdt, 'x', 'vx', tx, SPRING.xy);
      spring(sdt, 'y', 'vy', ty, SPRING.xy);
      spring(sdt, 'h', 'vh', th, SPRING.h);
      spring(sdt, 'z', 'vz', 0, SPRING.z);
    }
    pos.set((S.x - vw / 2) / ppu, (vh / 2 - (S.y - y)) / ppu, S.z);
    z = S.z;
    h = Math.max(0.3, S.h / ppu);

    // The ending belongs to the End scene: it shows its own figure above the
    // portal from the moment this one has left Past events.
    const handed = attach.mode === 'crater' && signals.endReady;
    const sx = S.x, syy = S.y - y, hp = S.h;
    visible = !inJournal && attach.mode !== 'crater' && syy > -hp * 0.2 - (attach.stand ? SLACK : 0) && syy - hp < vh * 1.15 && sx > -hp && sx < vw + hp;
    if (visible) S.entering = false;
    if (handed !== signals.portalHanded) {
      signals.portalHanded = handed;
      signals.setPortalActive?.(handed);
    }

    // Facing.
    if (face) yaw = angle(yaw, YAW[face] ?? 0, 1 - Math.exp(-dt * 9));

    // Motion for avatar.update.
    const scrolling = Math.abs(state.vy) > 25;
    let wantSpeed = 0, run = false;
    if (pose === 'run') {
      run = true;
      wantSpeed = travel ? 1 : mode === 'treadmill' ? (scrolling ? clamp(0.5 + Math.abs(S.vx) / 500, 0, 1) : 0) : 0;
      if (S.entering || Math.hypot(S.vx, S.vy) > 400) wantSpeed = 1;
    }
    speedAmt += (wantSpeed - speedAmt) * Math.min(1, dt * 8);
    motion.speed = speedAmt; motion.run = run;

    // Head: towards the pointer when idle and facing out.
    let ly = 0, lp = 0;
    if (!travel && (pose === 'idle' || pose === 'wave') && face === 'front') { ly = (pointer.x - 0.5) * 1.6; lp = (pointer.y - 0.45) * 0.8; }
    if (pose === 'point') lp = 0.12;
    motion.lookYaw = ly; motion.lookPitch = lp;

    // Arrivals land with a squash and a puff of dust.
    if (travel) wasTravel = true;
    else if (wasTravel) {
      wasTravel = false;
      if (visible && A.name !== 'about' && !A.stand) {
        kick(-7);
        puff(pos.x, pos.y + 0.05, 0.2, 10, { spread: h, size: h * 0.06, up: h * 0.5 });
      }
    }
    // Footstep dust while running.
    if (pose === 'run' && visible && speedAmt > 0.5 && Math.random() < dt * (travel ? 14 : 5)) puff(pos.x, pos.y + 0.04, 0.1, 1, { spread: h * 0.5, size: h * 0.045, up: h * 0.25, life: 0.45 });
    // Custom pose.
    const poseFn = POSES[pose];
    for (const key in custom) custom[key] = 0;
    if (poseFn) poseFn();
    weight += ((poseFn ? 1 : 0) - weight) * Math.min(1, dt * 10);
    blinkT -= dt;
    if (blinkT <= 0) { blinking = 0.13; blinkT = 2.4 + Math.random() * 3.6; }
    blinking -= dt;
    setBlink(blinking > 0);
    if (!travel && pose === 'wave' && !held) av.wave();
    held = travel ? null : A;

    // Squash spring, and a lean into sideways movement.
    squashV += (-200 * squash - 16 * squashV) * dt;
    squash += squashV * dt;
    // Lean into sideways runs.
    roll += (clamp(-S.vx / 3200, -0.14, 0.14) - roll) * Math.min(1, dt * 8);

    height = h;
    dbg.slot = attach.name; dbg.travel = travel ? `${A.name}>${B.name}` : ''; dbg.k = k;
    return { travel, A };
  }
  const dbg = { slot: '', travel: '', k: 0 };

  // ---------- Shaders ----------
  // Every shader the runner, trophy and dust use is linked, and every texture
  // uploaded, by one render with all of them shown, so none of that work lands
  // in the middle of a scroll. The canvas is cleared in the same task: the
  // frame on screen never shows this render.
  function warm() {
    const hidden = [trophy, puffs, runner].filter(o => !o.visible);
    for (const o of hidden) o.visible = true;
    renderer.render(scene, camera);
    for (const o of hidden) o.visible = false;
    renderer.clear();
  }
  const ready = loadTrophy().then(warm);

  // ---------- Frame ----------
  let lastVis = true, shaken = false;
  let drawHeight = 1, idleTime = 0, puffY = state.y;
  const pm = new THREE.Matrix4(), pq = new THREE.Quaternion(), ps = new THREE.Vector3(), pe = new THREE.Euler();
  onFrame(dt => {
    // Let phone browsers composite scrolling between avatar and trophy frames.
    idleTime += dt;
    const capped = phone || (state.y === 0 && Math.abs(state.vy) < 1);
    if (capped && idleTime < 1 / 30 - .001) return lastVis;
    dt = idleTime;
    idleTime = 0;
    t += dt;
    const { A, travel } = direct(dt);
    const scrolled = paged ? (state.y - puffY) / ppu : 0; // dust stays with the page too
    puffY = state.y;

    // Trophy: in the prizes slot while that stage is on screen.
    if (trophySlot) {
      const r = trophySlot.rect;
      trophy.visible = r.height > 0 && r.bottom > 0 && r.top < vh;
      if (trophy.visible) {
        toWorld(r.left + r.width / 2, r.bottom, trophy.position);
        const th = Math.min(r.height * 0.88, 260) / ppu;
        trophy.scale.setScalar(th);
        trophy.rotation.y = (signals.awardsP - 0.5) * 1.2 + Math.sin(t * 0.7) * 0.18;
        trophy.position.y += (0.05 + Math.sin(t * 1.6) * 0.02) * th;
      }
    }
    // Runner.
    runner.visible = visible;
    signals.runnerIn = visible;
    if (visible) {
      const entrance = !travel && A.name === 'about' ? aboutEntrance : null;
      runner.position.set(pos.x + (entrance?.x ?? 0) * height, pos.y - (entrance?.y ?? 0) * height, z + (entrance?.z ?? 0));
      drawHeight = height * (entrance?.scale ?? 1);
      // Squash/stretch keeps the volume roughly constant; a slow breath when idle.
      const s = drawHeight / AV_H, q = clamp(squash * 0.5, -0.12, 0.12);
      const breath = motion.speed < 0.1 ? Math.sin(t * 2.3) * 0.012 : 0;
      runner.scale.set(s * (1 - q * 0.5), s * (1 + q + breath), s * (1 - q * 0.5));
      runner.rotation.z = roll + (entrance?.roll ?? 0);
      av.root.rotation.y = yaw + (entrance?.yaw ?? 0);
      av.update(dt, motion);
      // About's greeting follows the scroll position, including on rewind.
      if (entrance?.wave) {
        av.armR.rotation.x = lerp(av.armR.rotation.x, -2.85, entrance.wave);
        av.armR.rotation.z = lerp(av.armR.rotation.z, -0.55, entrance.wave);
      }
      // Layer the custom pose over the built-in one.
      if (weight > 0.001) {
        const w = weight;
        av.armR.rotation.x = lerp(av.armR.rotation.x, custom.armR, w);
        av.armL.rotation.x = lerp(av.armL.rotation.x, custom.armL, w);
        av.armR.rotation.z = lerp(av.armR.rotation.z, custom.armRz, w);
        av.armL.rotation.z = lerp(av.armL.rotation.z, custom.armLz, w);
        av.legR.rotation.x = lerp(av.legR.rotation.x, custom.legR, w);
        av.legL.rotation.x = lerp(av.legL.rotation.x, custom.legL, w);
        av.legR.rotation.z = lerp(av.legR.rotation.z, custom.legRz, w);
        av.legL.rotation.z = lerp(av.legL.rotation.z, custom.legLz, w);
        av.body.rotation.x = lerp(av.body.rotation.x, custom.lean, w);
      }
      shadow.visible = S.attach.stand || (!travel && A.name !== 'about');
    }

    // Puffs.
    const m = pm, q = pq, sc = ps;
    let any = false;
    for (let i = 0; i < NPUFF; i++) {
      const s = puffState[i];
      if (s.life > 0) {
        s.life -= dt;
        s.p.addScaledVector(s.v, dt); s.p.y += scrolled; s.v.multiplyScalar(1 - dt * 2.2);
        const k = Math.max(0, s.life / s.max);
        sc.setScalar(s.s * (0.4 + (1 - k) * 1.2) * Math.min(1, k * 3));
        q.setFromEuler(pe.set(k * 3, k * 2, 0));
        puffs.setMatrixAt(i, m.compose(s.p, q, sc));
        any = true;
      } else if (s.max) { s.max = 0; sc.setScalar(0); puffs.setMatrixAt(i, m.compose(s.p, q, sc)); any = true; }
    }
    if (any) puffs.instanceMatrix.needsUpdate = true;
    puffs.visible = any && !inJournal;

    // Shake with the crater's burst (sections.js sets signals.shake).
    const sh = signals.shake;
    if (sh > 0.02) { canvas.style.translate = `${((Math.random() - 0.5) * 10 * sh).toFixed(1)}px ${((Math.random() - 0.5) * 8 * sh).toFixed(1)}px`; shaken = true; }
    else if (shaken) { canvas.style.translate = ''; shaken = false; }
    const draw = visible || trophy.visible || puffs.visible;
    if (draw !== lastVis) canvas.style.visibility = draw ? '' : 'hidden';
    if (draw) attachCanvas();
    if (draw && lastVis && slide()) return true;
    if (draw && fit()) { renderer.render(scene, camera); mark(); }
    else if (lastVis) renderer.clear();
    lastVis = draw;
    return draw;
  });

  // The browser scrolls the page on its own thread, and a fixed canvas follows
  // only when script next runs: whatever stood in the page shook against it.
  // So the canvas is attached to the page (absolute) and scrolls with it, except
  // while a pinned stage holds the runner or the trophy still on screen (fixed).
  function attachCanvas() {
    if (phone) return;
    const pinned = (visible && S.attach.pinned) || (trophy.visible && trophySlot.pinned);
    if (paged === !pinned) return;
    paged = !pinned;
    canvas.style.position = paged ? 'absolute' : '';
    win.shownX = win.shownY = NaN;
    drawn.slid = true; // the last picture was placed for the other mode: draw a new one
  }
  // From screen y to the canvas's own offset.
  const pageOffset = () => (paged ? state.y - rootTop : 0);

  // Handing a new WebGL frame to the page is the runner's main cost, whatever
  // it shows. While the page scrolls, every second frame keeps the last picture
  // and moves it by as much as the runner has moved since (nothing, when it
  // stands on its spot in the page): only its limbs move at half the frame rate.
  const drawn = { x: 0, y: 0, slid: true };
  const at = { x: 0, y: 0 };
  function onScreen() {
    const { x, y, z } = runner.position, f = DIST / Math.max(0.5, DIST - z);
    at.x = vw / 2 + x * ppu * f; at.y = vh / 2 - y * ppu * f + pageOffset();
  }
  function mark() { onScreen(); drawn.x = at.x; drawn.y = at.y; drawn.slid = false; }
  function slide() {
    if (phone || drawn.slid || !runner.visible || trophy.visible || Math.abs(state.vy) < 30) return false;
    onScreen();
    const dx = at.x - drawn.x, dy = at.y - drawn.y;
    if (Math.abs(dx) > SLACK * 0.75 || Math.abs(dy) > SLACK * 0.75) return false;
    drawn.slid = true;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return true;
    win.shownX = win.shownY = NaN;
    canvas.style.transform = `translate3d(${Math.round(win.x + dx)}px, ${Math.round(win.top + dy)}px, 0)`;
    return true;
  }

  // ---------- Window ----------
  const box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  // Adds a box round a world point at depth z: half-width rx, from dy0 below to dy1 above (world units).
  function cover(x, y, z, rx, dy0, dy1) {
    const f = DIST / Math.max(0.5, DIST - z); // perspective scale relative to the z = 0 plane
    const sx = vw / 2 + x * ppu * f, sy = vh / 2 - y * ppu * f;
    box.x0 = Math.min(box.x0, sx - rx * ppu * f); box.x1 = Math.max(box.x1, sx + rx * ppu * f);
    box.y0 = Math.min(box.y0, sy - dy1 * ppu * f); box.y1 = Math.max(box.y1, sy + dy0 * ppu * f);
  }
  const STEP = 128, PAD = 28;
  // On phones, keep one fixed viewport-sized buffer (at DPR 1) instead of
  // repeatedly calling renderer.setSize() mid-scroll, which reallocates the
  // WebGL2 framebuffer and stalls mobile GPUs for 100ms–1s per resize.
  function ensurePhoneBuffer() {
    const sameWidth = win.cw === vw;
    if (!sameWidth || win.ch < vh) {
      win.cw = vw;
      win.ch = sameWidth ? Math.max(win.ch, vh) : vh;
      win.x = win.y = 0;
      win.shownX = win.shownY = 0;
      renderer.setSize(win.cw, win.ch, false);
      canvas.style.width = `${win.cw}px`;
      canvas.style.height = `${win.ch}px`;
      canvas.style.transform = 'translate3d(0px, 0px, 0)';
    }
    if (win.ch === vh) camera.clearViewOffset();
    else camera.setViewOffset(vw, vh, 0, 0, win.cw, win.ch);
  }
  // Desktop: one drawing buffer as large as the runner or the trophy can ever
  // need, rounded up to STEP and never more than the screen. It is allocated
  // at start and when the layout is measured again, never while scrolling: a
  // buffer that grew mid-scroll reallocated the WebGL framebuffer and held the
  // page until the GPU caught up. The whole buffer is cleared, resolved and
  // composited on every frame, so its size is what the runner costs.
  const roof = v => Math.ceil(v / STEP) * STEP;
  function ensureDesktopBuffer() {
    let w = 0, h = 0, left = Infinity, right = -Infinity;
    for (const s of slots) {
      if (s.mode === 'crater' || !s.width || !s.height) continue;
      const tall = s === trophySlot ? Math.min(s.height * 0.88, 260) * 1.2 : s.height * s.scale * 1.9;
      const wide = s === trophySlot ? Math.min(s.height * 0.88, 260) * 1.3 : s.height * s.scale * 1.6;
      w = Math.max(w, wide); h = Math.max(h, tall);
      // Sponsors and the trophy below it can be on screen together.
      if (s === trophySlot || s.name === 'partners') {
        const mid = s.docLeft + s.width / 2;
        left = Math.min(left, mid - wide / 2); right = Math.max(right, mid + wide / 2);
      }
    }
    if (right > left) { w = Math.max(w, right - left); h = vh; }
    const cw = Math.min(roof(vw), roof(w + PAD * 2) || roof(vw)), ch = Math.min(roof(vh), roof(h + PAD * 2) || roof(vh));
    if (win.cw === cw && win.ch === ch) return;
    win.cw = cw; win.ch = ch;
    win.shownX = win.shownY = NaN;
    renderer.setSize(win.cw, win.ch, false);
    canvas.style.width = `${win.cw}px`;
    canvas.style.height = `${win.ch}px`;
  }
  if (phone) ensurePhoneBuffer();
  else { measureSlots(scrollY); ensureDesktopBuffer(); }
  buffered = true;
  function fit() {
    if (phone) {
      ensurePhoneBuffer();
      return true;
    }
    box.x0 = box.y0 = Infinity; box.x1 = box.y1 = -Infinity;
    // Runner: raised arms and squash stay inside these bounds.
    if (runner.visible) {
      const { x, y, z } = runner.position;
      cover(x, y, z, drawHeight * 0.8, drawHeight * 0.25, drawHeight * 1.65);
    }
    if (trophy.visible) { const th = trophy.scale.x; cover(trophy.position.x, trophy.position.y, 0, th * 0.65, th * 0.1, th * 1.1); }
    for (let i = 0; i < NPUFF; i++) { const s = puffState[i]; if (s.life > 0) cover(s.p.x, s.p.y, s.p.z, s.s * 1.3, s.s * 1.3, s.s * 1.3); }
    // On screen only, with a margin; a little past the top and bottom edges (slide()).
    const x0 = Math.max(0, box.x0 - PAD), y0 = Math.max(-SLACK, box.y0 - PAD);
    const x1 = Math.min(vw, box.x1 + PAD), y1 = Math.min(vh + SLACK, box.y1 + PAD);
    if (!(x1 > x0 && y1 > y0)) return false;
    ensureDesktopBuffer();
    // Centre the window on the box, kept on screen; whole pixels so the image stays sharp.
    win.x = Math.round(Math.min(Math.max((x0 + x1 - win.cw) / 2, Math.min(0, vw - win.cw)), Math.max(0, vw - win.cw)));
    const off = pageOffset();
    // In the page, centre on the whole box even where it is off screen: the
    // canvas then keeps one offset for as long as the runner stands still.
    const tall = box.y1 - box.y0 + PAD * 2;
    const y = paged && tall <= win.ch ? (box.y0 + box.y1 - win.ch) / 2
      : Math.min(Math.max((y0 + y1 - win.ch) / 2, Math.min(0, vh - win.ch) - SLACK), Math.max(0, vh - win.ch) + SLACK);
    win.top = Math.round(y + off);
    win.y = win.top - off;
    if (win.x !== win.shownX || win.top !== win.shownY) {
      win.shownX = win.x; win.shownY = win.top;
      canvas.style.transform = `translate3d(${win.x}px, ${win.top}px, 0)`;
    }
    camera.setViewOffset(vw, vh, win.x, win.y, win.cw, win.ch);
    return true;
  }

  // For checks: the runner's box on screen, and what the director is doing.
  const api = {
    ready,
    state() {
      return { visible: runner.visible, h: Math.round(height * ppu), x: Math.round(pos.x * ppu + vw / 2), y: Math.round(vh / 2 - pos.y * ppu), z: +z.toFixed(2), slot: dbg.slot, travel: dbg.travel, k: +dbg.k.toFixed(3) };
    },
    rect() {
      if (!runner.visible) return null;
      const h = height * ppu, cx = pos.x * ppu + vw / 2, by = vh / 2 - pos.y * ppu;
      return { left: cx - h * 0.3, right: cx + h * 0.3, top: by - h, bottom: by };
    },
  };
  return api;
}
