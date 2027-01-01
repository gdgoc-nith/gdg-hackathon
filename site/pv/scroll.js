// One animation-frame loop for the whole page view.
//
// track(el, cb): cb(p, raw, info) every frame while `el` is near the screen.
// raw is 0 when the element's top reaches the top of the viewport and 1 when
// its bottom reaches the bottom (the pinned range of a sticky stage). p is raw
// eased towards on every frame, which gives scrubbed motion its smoothness
// without taking over the browser's own scrolling.
// onFrame(cb): cb(dt, state) every frame. state = { y, vy, vh, vw, dir }.
// onRead(cb): cb(state) every frame, before any track or onFrame callback.
// Layout reads (getBoundingClientRect, offsetWidth …) belong here: the
// previous frame's writes are already laid out, so they cost nothing. The
// same read after a style write forces a synchronous layout.
// whenQuiet(fn): fn() in an idle period once the page has stopped scrolling.

const state = { y: 0, vy: 0, vh: innerHeight, vw: innerWidth, dir: 0 };
const tracks = [];
const frames = new Set(), reads = new Set(), ambient = new Set();
let last = performance.now(), lastY = scrollY, running = false, idle = 0;

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Touch phones. Some Android browsers report hover: hover, so a coarse pointer counts too.
export const phone = matchMedia('(hover: none) and (max-width: 760px), (pointer: coarse) and (max-width: 760px), (hover: none) and (max-height: 500px) and (orientation: landscape), (pointer: coarse) and (max-height: 500px) and (orientation: landscape)').matches;
export { state };

let needsMeasure = true;
function measure() {
  needsMeasure = true;
  kick();
}

// One read pass per frame, even if the root, fonts and rail all resized.
function measureTracks() {
  needsMeasure = false;
  state.vh = innerHeight; state.vw = innerWidth;
  for (const t of tracks) {
    const r = t.el.getBoundingClientRect();
    t.top = r.top + scrollY; t.h = r.height;
  }
}

export function track(el, cb, { margin = 1, viewport = false } = {}) {
  const t = { el, cb, top: 0, h: 1, p: 0, raw: 0, margin, viewport, init: false };
  tracks.push(t);
  measure();
  return t;
}

// Ambient effects can continue after the scroll tracks and layout reads settle.
export function onFrame(cb, { ambient: independent = false } = {}) {
  const callbacks = independent ? ambient : frames;
  callbacks.add(cb);
  kick();
  return () => callbacks.delete(cb);
}
// onRead(cb): cb(state) at the start of every frame, after the scroll position
// is read and before tracks and onFrame callbacks write styles. Layout reads
// belong here: the previous frame's writes are already laid out, so they cost
// nothing; the same read after a style write forces a synchronous layout.
export function onRead(cb) { reads.add(cb); kick(); return () => reads.delete(cb); }

// ---------- Lite mode ----------
// The page watches its own frame times. When this device cannot keep up over
// about a second and a half (frames average slower than 50 fps, or more than
// one in twenty drops two refreshes), it switches to lite mode for the rest of
// the visit: <html> gets .pv-lite (pv.css drops background blurs, blurred
// reveals and the cursor glow) and the onLite() listeners turn off the embers
// and draw the runner at 1x pixels. Fast devices never see it. It does not
// switch back, so the page never flickers between the two.
const liteFns = new Set();
let lite = false;
export function onLite(cb) { if (lite) cb(); else liteFns.add(cb); }
const WINDOW = 45;
let START = performance.now() + 2500;
const gov = { n: 0, sum: 0, slow: 0 };
export function resetGovernor(graceMs = 1500) {
  START = performance.now() + graceMs;
  gov.n = gov.sum = gov.slow = 0;
}
function govern(now, ms) {
  if (lite || now < START) return;
  // Tab switches and paused loops are not slowness.
  if (ms > 250 || document.hidden) { gov.n = gov.sum = gov.slow = 0; return; }
  gov.n++; gov.sum += ms; if (ms > 34) gov.slow++;
  if (gov.n < WINDOW) return;
  const slow = gov.sum / gov.n > 20 || gov.slow > WINDOW * 0.05;
  gov.n = gov.sum = gov.slow = 0;
  if (slow) goLite();
}
function goLite() {
  if (lite) return;
  lite = true;
  document.documentElement.classList.add('pv-lite');
  for (const f of liteFns) f();
  liteFns.clear();
}
// Phones start with the lighter effects so rendering quality doesn't change
// in the middle of a swipe. ?lite previews this rendering tier on desktop.
if (phone) document.documentElement.classList.add('pv-phone');
if (phone || new URLSearchParams(location.search).has('lite')) goLite();

function tick(now) {
  govern(now, now - last);
  const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
  last = now;
  if (idle < 0.5) idle = step(dt) ? 0 : idle + dt;
  let animate = false;
  for (const f of ambient) if (f(dt, state) === true) animate = true;
  if (idle < 0.5 || animate) requestAnimationFrame(tick); else running = false;
}

function step(dt) {
  if (needsMeasure) measureTracks();
  const y = scrollY;
  const dy = y - lastY; lastY = y;
  state.y = y;
  state.vy += ((dy / Math.max(dt, 0.001)) - state.vy) * Math.min(1, dt * 10);
  if (Math.abs(dy) > 0.5) state.dir = Math.sign(dy);
  for (const r of reads) r(state);
  // A jump to an anchor or a fast swipe should display the destination's
  // actual pose immediately instead of replaying the skipped distance.
  const k = reduced || Math.abs(dy) >= state.vh ? 1 : 1 - Math.exp(-dt * 9);
  let busy = Math.abs(state.vy) > 2;
  for (const t of tracks) {
    const raw = t.viewport
      ? (y + state.vh - t.top) / Math.max(1, state.vh + t.h)
      : (y - t.top) / Math.max(1, t.h - state.vh);
    const near = y + state.vh * (1 + t.margin) > t.top && y - state.vh * t.margin < t.top + t.h;
    if (!near && t.init) continue;
    t.raw = Math.min(1, Math.max(0, raw));
    const before = t.p;
    t.p = t.init ? t.p + (t.raw - t.p) * k : t.raw;
    t.init = true;
    if (Math.abs(t.p - t.raw) > 0.0005) busy = true;
    if (Math.abs(t.p - before) > 0.00001 || !t.drawn) { t.cb(t.p, raw, t); t.drawn = true; }
  }
  for (const f of frames) if (f(dt, state) === true) busy = true;
  return busy;
}

// Draws the page at the given scroll positions while the loader still covers
// it, then puts it back at the top, at rest. The first time a layer is drawn
// the browser paints it and links the GPU programs its effects need (100-250 ms
// on integrated graphics); done here, none of that lands in the visitor's
// first scroll. It gives up after `budget` ms: a device that draws this slowly
// must not wait longer behind the loader.
export async function rehearse(positions, budget = 1500) {
  // A covered window may get no animation frames at all: never wait on one for long.
  const frame = () => new Promise(resolve => {
    const late = setTimeout(() => resolve(performance.now()), 200);
    requestAnimationFrame(now => { clearTimeout(late); resolve(now); });
  });
  const until = performance.now() + budget;
  for (const y of positions) {
    if (performance.now() > until || document.hidden) break;
    scrollTo({ top: y, behavior: 'instant' });
    await frame(); // the scroll event, and the entrances that follow it, run first
    step(0.1);
    // Hold still for two more frames, so this one reaches the screen.
    await frame();
    await frame();
  }
  scrollTo({ top: 0, behavior: 'instant' });
  await frame();
  for (let i = 0; i < 12; i++) step(0.1);
  state.vy = state.dir = 0;
  // Now that everything is painted, time the landing page itself. A device that
  // misses half of its frames at rest starts in lite mode rather than changing
  // over in front of the visitor. The median ignores a stray slow frame.
  const times = [];
  const stop = performance.now() + 500;
  for (let i = 0, prev = await frame(); i < 11 && performance.now() < stop && !document.hidden; i++) {
    const now = await frame();
    times.push(now - prev);
    step(Math.min(0.1, (now - prev) / 1000));
    prev = now;
  }
  if (times.sort((a, b) => a - b)[times.length >> 1] > 25) goLite();
}

function kick() {
  idle = 0;
  // The loader has its own animation. Start the scene loop at reveal.
  if (running || document.hidden || document.documentElement.classList.contains('pv-loading')) return;
  running = true; last = performance.now();
  requestAnimationFrame(tick);
}

addEventListener('scroll', kick, { passive: true });
addEventListener('resize', () => {
  state.vh = innerHeight; state.vw = innerWidth;
  measure();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
new ResizeObserver(measure).observe(document.documentElement);
export { measure, kick };

// ---------- Quiet time ----------
// Creating a WebGL context or linking shaders blocks the main thread for a
// few hundred milliseconds, up to a second on a busy GPU. whenQuiet(fn) runs
// fn in an idle period once the page has not scrolled for `quiet` ms, and not
// before `after` (a performance.now() time), so that work lands while nothing
// on the page is moving instead of in the middle of a scroll. Returns a
// function that cancels it.
let lastScroll = -Infinity;
addEventListener('scroll', () => { lastScroll = performance.now(); }, { passive: true });
const idleCb = window.requestIdleCallback
  ? cb => requestIdleCallback(cb, { timeout: 600 })
  : cb => setTimeout(cb, 50);
export function whenQuiet(fn, { after = 0, quiet = 450 } = {}) {
  let done = false;
  const check = () => {
    if (done) return;
    const now = performance.now();
    const wait = Math.max(after - now, lastScroll + quiet - now);
    if (wait > 0 || document.hidden) { setTimeout(check, Math.max(100, wait)); return; }
    idleCb(() => {
      if (done) return;
      if (performance.now() - lastScroll < quiet) { setTimeout(check, quiet); return; }
      done = true;
      fn();
    });
  };
  check();
  return () => { done = true; };
}

// Smooth scroll to an element or the top; native smooth scrolling, offset for
// the bar unless the caller says how far below the screen's top edge it stops.
export function goTo(target, { instant = false, offset } = {}) {
  const el = typeof target === 'string' ? document.getElementById(target) : target;
  const toTop = !el || (el.id === 'top' && offset === undefined);
  const gap = offset ?? (el?.dataset.offset ? +el.dataset.offset : 72);
  const dest = () => Math.max(0, toTop ? 0 : el.getBoundingClientRect().top + scrollY - gap);
  const top = dest(), from = scrollY;
  scrollTo({ top, behavior: instant || reduced ? 'auto' : 'smooth' });
  if (!toTop) settleOn(dest, top, from);
}

// Tab reaches items that a pinned section shows only later in its scroll (cards
// face down, copy still hidden). Moves the page on to the progress, 0 to 1,
// that `at(item)` gives.
export function showOnFocus(pin, at) {
  pin?.addEventListener('focusin', e => {
    const p = e.target.matches(':focus-visible') ? at(e.target) : null;
    if (p === null) return;
    // In the next frame: the browser first scrolls the item into view itself.
    requestAnimationFrame(() => scrollTo({
      top: pin.getBoundingClientRect().top + scrollY + p * Math.max(0, pin.offsetHeight - state.vh),
      behavior: 'smooth',
    }));
  });
}

// Where the visitor leaves the page: the section at the top of the screen and
// its distance from that edge. Page heights change between visits, so a plain
// scroll position would not lead back to the same spot.
const PLACE = 'peakhacks-place';
export function keepPlace() {
  const save = () => {
    const at = [...document.querySelectorAll('#pv [data-sect]')]
      .map(el => [el.id, Math.round(el.getBoundingClientRect().top)])
      .filter(([, top]) => top <= 72).pop();
    try { sessionStorage.setItem(PLACE, JSON.stringify([location.href, ...at])); } catch {}
  };
  addEventListener('pagehide', save);
  // A phone short of memory drops a page in the background without a pagehide.
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
}

// Goes back to that place; false if this page has none.
export function returnToPlace() {
  try {
    const [href, id, offset] = JSON.parse(sessionStorage.getItem(PLACE));
    if (href !== location.href || !document.getElementById(id)) return false;
    goTo(id, { instant: true, offset });
    return true;
  } catch { return false; }
}

// On phones, sections off screen hold an estimated height until they are first
// drawn (content-visibility in pv.css), so a section passed on the way can
// move the target. Once the scroll stops, land on the target, a few times at
// most. A touch, wheel or key from the visitor cancels it, and so does any
// other scroll that took the page off the way from where it was to the aim,
// or back against it. Safari can stop a long smooth scroll partway when
// sections on the way grow; that stop is on the way, so the page still lands.
// The checks run in frames. Between frames scrollY can stand still while the
// page is still moving (new pictures hold the next frame up), and a correction
// during a smooth scroll sends the page far past its target.
let settling = null;
function settleOn(dest, aim, from) {
  settling?.();
  const until = performance.now() + 3000;
  let lastY = NaN, still = 0, tries = 0, timer = 0, frame = 0, prevY = from;
  const later = () => { timer = setTimeout(() => { frame = requestAnimationFrame(check); }, 60); };
  const stop = () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    for (const type of ['touchstart', 'wheel', 'keydown']) removeEventListener(type, stop, true);
    if (settling === stop) settling = null;
  };
  const check = () => {
    const y = scrollY;
    if ((y - prevY) * Math.sign(aim - from) < -50) { stop(); return; }
    prevY = y;
    if (y !== lastY) { lastY = y; still = 0; } else still++;
    if (still < 3) {
      if (performance.now() > until) stop(); else later();
      return;
    }
    const max = document.documentElement.scrollHeight - innerHeight;
    const want = Math.min(dest(), max);
    // Arrived, out of tries, or the page was scrolled off its way to the aim.
    const lo = Math.min(from, aim, max) - innerHeight, hi = Math.max(from, Math.min(aim, max)) + innerHeight;
    if (Math.abs(want - y) <= 2 || tries++ >= 4 || y < lo || y > hi) { stop(); return; }
    from = prevY = y; aim = want;
    scrollTo({ top: want, behavior: 'auto' });
    lastY = NaN; still = 0;
    later();
  };
  for (const type of ['touchstart', 'wheel', 'keydown']) addEventListener(type, stop, { capture: true, passive: true });
  settling = stop;
  later();
}

// Runs fn at the visitor's first scroll or touch, for work that nobody needs
// before then. A page already scrolled (a deep link, a reload) counts.
export function onceMoved(fn) {
  const types = ['scroll', 'pointerdown', 'touchstart', 'keydown', 'wheel'];
  const go = () => {
    for (const type of types) removeEventListener(type, go, true);
    fn();
  };
  if (scrollY > 0) { fn(); return; }
  for (const type of types) addEventListener(type, go, { capture: true, passive: true });
}
