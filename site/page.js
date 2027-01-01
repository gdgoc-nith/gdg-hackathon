// Page view (?plain, the default landing page, or when the 3D world can't
// start). site/pv/ builds a separate single-page site from the cards in
// #pages; the 3D view's markup is left as it is. See site/pv/build.js.
import { config } from '../engine/config.js';
import { buildLanding, buildSections } from './pv/build.js';
import { split, reveal, tilt, magnetic, glow, ripple } from './pv/fx.js';
import { initHero } from './pv/hero.js';
import { initSections } from './pv/sections.js';
import { initEmbers } from './pv/embers.js';
import { keepPlace, measure, onceMoved, phone, reduced, rehearse, resetGovernor, returnToPlace, whenQuiet } from './pv/scroll.js';
import { initRegistration } from './register.js';

function createLoader() {
  const loader = document.querySelector('html.pv-boot #loading');
  if (!loader) return () => {};
  const fill = loader.querySelector('.bar i');
  const counter = loader.querySelector('.loading-pct');
  const status = loader.querySelector('.loading-label');
  const digits = [' 1', '01234567890', '01234567890'].map(chars => {
    const strip = document.createElement('span');
    strip.textContent = [...chars].join('\n');
    return strip;
  });
  counter.innerHTML = '';
  for (const d of digits) counter.appendChild(d);

  let value = 10, target = 10, from = 10, start = 0, frame = 0;
  function draw() {
    fill.style.transform = `scaleX(${value / 100})`;
    // Roll the next column only as the previous one crosses from 9 to 0.
    const tens = Math.floor(value / 10) % 10;
    const ones = value % 10;
    const carry = Math.max(0, ones - 9);
    digits[0].style.transform = `translateY(-${Math.max(0, value - 99)}em)`;
    digits[1].style.transform = `translateY(-${tens + carry}em)`;
    digits[2].style.transform = `translateY(-${ones}em)`;
  }
  draw();

  let onComplete;
  function advance(now) {
    const duration = target === 100 ? 140 : 320;
    const t = Math.min(1, Math.max(0, now - start) / duration);
    value = target - (target - from) * (1 - t) ** 3;
    draw();
    frame = t < 1 ? requestAnimationFrame(advance) : 0;
    if (!frame && target === 100) onComplete?.();
  }

  return (fraction, label) => {
    if (status.textContent !== label) status.textContent = label;
    const next = Math.round(fraction * 100);
    if (next <= target) return;
    target = next;
    if (reduced) {
      value = target;
      draw();
      return;
    }
    start = performance.now();
    from = value;
    if (!frame) frame = requestAnimationFrame(advance);
    if (target === 100) return new Promise(resolve => { onComplete = resolve; });
  };
}

// Let the browser paint the loader between DOM creation, layout and WebGL setup.
const yieldTask = () => window.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
// The longest a phone waits for the hero picture before the page opens anyway.
const PHONE_LOADER_CAP = 4000;
// The longest the loader waits for pictures from another host (the team photos).
// They sit far down the page and fill in when they arrive.
const EXTERNAL_IMAGE_CAP = 5000;

async function finishLoader(setLoader, land, { fontWait = Infinity } = {}) {
  const loader = document.querySelector('html.pv-boot #loading');
  // Fonts swap in when they arrive (font-display: swap); a slow network need not hold the page.
  const maxFontWait = Math.min(fontWait, 5000);
  if (document.fonts && document.fonts.ready) {
    await Promise.race([document.fonts.ready, wait(maxFontWait)]);
  }
  await setLoader(1, 'Opening PeakHacks…');
  if (!location.hash) scrollTo(0, 0);
  // Rasterize #pv and compile GPU pipelines behind opaque #loading before
  // lifting pv-loading so Hero's entrance runs smoothly from frame 0.
  document.documentElement.classList.add('pv-warm');
  const navType = performance.getEntriesByType('navigation')[0]?.type;
  if (!document.hidden) {
    for (let i = 0; i < 5; i++) await new Promise(r => requestAnimationFrame(r));
    // Computers also run through About's entrance. Phones have no scroll entrance.
    // The last stop shows the top of the timeline, which comes in as About settles.
    if (!phone && !reduced && !location.hash && navType !== 'back_forward' && scrollY === 0) {
      await rehearse([.15, .3, .5, .75, 1, 1.25].map(k => k * innerHeight));
    }
  }
  resetGovernor(1800);
  document.documentElement.classList.remove('pv-loading', 'pv-warm');
  // Restore the intended position only after fonts and pinned stages have
  // settled. A visitor returning via browser history gets their place back.
  const resetTop = () => {
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const returned = navType === 'back_forward' && returnToPlace();
  if (location.hash && !returned) land?.();
  else if (loader && navType !== 'back_forward') {
    resetTop();
    // Mobile browsers can apply deferred scroll restoration or dynamic-toolbar
    // reflow one frame after overflow:hidden is lifted.
    requestAnimationFrame(() => {
      if (!location.hash && window.scrollY > 0) resetTop();
      if (document.readyState === 'complete') return;
      // On a slow network the load event, and a restored position with it, comes
      // long after the page opened. A visitor who has scrolled by then stays put.
      let moved = false;
      const onScroll = () => { if (window.scrollY > 0) moved = true; };
      addEventListener('scroll', onScroll, { passive: true });
      addEventListener('pageshow', e => {
        removeEventListener('scroll', onScroll);
        if (!moved && !e.persisted && !location.hash && window.scrollY > 0) resetTop();
      }, { once: true });
    });
  }
  keepPlace();
  measure();
  loader?.classList.add('done');
  if (loader) setTimeout(() => loader.remove(), reduced ? 0 : 240);
}

async function prepareTrophy(root) {
  if (reduced || phone) return;
  try {
    const { initTrophy } = await import('./pv/trophy.js');
    await initTrophy(root.querySelector('.pv-slot-trophy'));
  } catch (err) { console.warn('Trophy did not load', err); }
}

async function prepareRunner(root) {
  if (reduced || phone) return;
  try {
    const [m] = await Promise.all([
      import('./pv/mascot.js'),
      import('../engine/world/avatar.js').then(({ preloadSkin }) => preloadSkin(config.skin)),
    ]);
    await yieldTask();
    const api = await m.initMascot(root, { skin: config.skin });
    (window.__pv || (window.__pv = {})).mascot = api;
    if (!api) root.classList.add('no-mascot');
    await api?.ready;
  } catch (err) {
    root.classList.add('no-mascot');
    console.warn('Page view runner:', err);
  }
}

export async function initPageView() {
  const setLoader = createLoader();
  initRegistration();
  if (document.getElementById('pvBar')) return finishLoader(setLoader);
  setLoader(0.2, 'Building sections…');
  document.body.classList.add('pv-on');
  document.documentElement.classList.add('pv-page');
  // Chrome paints a canvas that has lost its WebGL context (a driver reset, a
  // phone back from the background) as a white box: hide it until it is restored.
  document.addEventListener('webglcontextlost', e => { e.target.style.display = 'none'; }, true);
  document.addEventListener('webglcontextrestored', e => { e.target.style.display = ''; }, true);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#08111b');
  const root = buildLanding();
  if (reduced) root.classList.add('no-mascot');
  const hero = initHero(root);
  if (phone) {
    // Phones open as soon as the hero picture and the title are ready. The
    // section artwork loads lazily as it nears the screen, and the inline 3D
    // starts in a quiet moment after the landing page shows. Waiting for all
    // of it kept the loader up for many seconds on mobile networks.
    setLoader(0.4, 'Loading PeakHacks…');
    await yieldTask();
    await buildSections(root, config.mailbox?.email || '', yieldTask);
    reveal(root);
    ripple(root);
    await yieldTask();
    const sections = await initSections(root, { skin: config.skin, pause: yieldTask });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(measure).observe(root);
    await Promise.race([hero.ready, wait(PHONE_LOADER_CAP)]);
    setLoader(0.94, 'Opening PeakHacks…');
    await finishLoader(setLoader, sections.land, { fontWait: 1200 });
    hero.startSnow?.();
    // The inline 3D (the About figure and the trophy) is some 170 KB of script
    // and a few hundred milliseconds of work. It starts with the visitor's first
    // scroll or touch, and is built while the page is at rest. Until then the
    // slots show stills (pv.css).
    if (!reduced) onceMoved(() => import('./pv/mobile3d.js').then(m => {
      m.warmMobile3D(config.skin);
      whenQuiet(() => { (window.__pv || (window.__pv = {})).mobile3d = m.initMobile3D(root, { skin: config.skin }); });
    }).catch(err => console.warn('Mobile 3D:', err)));
    return;
  }
  setLoader(0.32, 'Loading artwork & skins…');
  await yieldTask();
  await buildSections(root, config.mailbox?.email || '', yieldTask);
  const models = Promise.all([prepareRunner(root), prepareTrophy(root)]);
  const artwork = preloadPageAssets(root, setLoader);
  split(root);
  tilt(root);
  magnetic(root);
  glow(root);
  ripple(root);
  await yieldTask();

  const sections = await initSections(root, { skin: config.skin, pause: yieldTask });
  initEmbers(root);
  new ResizeObserver(measure).observe(root);

  // The loader is the only progress indicator. Keep both renderers, the
  // interactive book and image decoding in the same startup transaction.
  await Promise.all([hero.ready, artwork]);
  setLoader(0.88, 'Preparing the expedition…');
  await models;
  setLoader(0.94, 'Preparing the expedition…');
  await sections.ready;
  await finishLoader(setLoader, sections.land);
  hero.startSnow?.();
  // After the loader: the rehearsal behind it must not use up the one-time reveals.
  reveal(root);
}

async function preloadPageAssets(root, setLoader) {
  // The same queries as pv.css, so each screen loads only the picture it shows.
  const narrow = matchMedia('(max-width: 760px)').matches;
  const sectMobile = narrow || matchMedia('(max-aspect-ratio: 4/5)').matches;
  const size = sectMobile ? 'mobile' : 'bg';
  const backgrounds = [
    `assets/awards-${size}.webp`,
    `assets/crew-${size}.webp`,
    `assets/echoes-${size}.webp`,
    `assets/legacy-${size}.webp`,
    `assets/tracks-${narrow ? 'mobile' : 'autumn-bg'}.webp`,
    sectMobile ? 'assets/end-nebula-mobile.webp' : 'assets/end-nebula-bg.webp',
    sectMobile ? 'assets/far-mobile.webp' : 'assets/hero-winter/far.webp',
    'assets/about-ledge.svg',
    'assets/about-snow.svg',
    'assets/journal-grain.svg',
    'assets/expedition-ridge.svg',
    'assets/ui/deepslate-tile.webp',
  ];
  const images = [...root.querySelectorAll('img[src]')];
  for (const img of images) {
    if (img.loading === 'lazy') img.loading = 'eager';
  }
  for (const src of backgrounds) {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    images.push(img);
  }
  let done = 0;
  await Promise.all(images.map(async img => {
    // Wait for the selected <picture> source, including after a resize.
    // Cap external CDN fetches so an unreachable/slow CDN never hangs the loader forever.
    const external = /^https?:\/\//i.test(img.getAttribute('src') || '');
    const settle = (async () => {
      try { await img.decode(); } catch {
        if (!img.complete) await new Promise(resolve => {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', resolve, { once: true });
        });
      }
    })();
    await (external ? Promise.race([settle, wait(EXTERNAL_IMAGE_CAP)]) : settle);
    setLoader(.32 + .52 * ++done / images.length, 'Loading artwork & skins…');
  }));
}
