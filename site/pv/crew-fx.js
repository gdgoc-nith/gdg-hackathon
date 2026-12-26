// Live canvas effects for the Stronghold Guild Hall team stage:
// twilight arch stars, warm lantern embers near the alcoves, and subtle
// powered-rail sparks. Pauses off-screen and tears down under lite or reduced motion.
import { kick, onFrame, onLite, reduced, state } from './scroll.js';

function makeGlowSprite(coreRgb, haloRgb) {
  const c = document.createElement('canvas');
  c.width = c.height = 24;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(12, 12, 0.5, 12, 12, 11.5);
  grad.addColorStop(0, `rgba(${coreRgb}, 1)`);
  grad.addColorStop(0.3, `rgba(${haloRgb}, 0.85)`);
  grad.addColorStop(0.65, `rgba(${haloRgb}, 0.22)`);
  grad.addColorStop(1, `rgba(${haloRgb}, 0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 24, 24);
  return c;
}

const ARCH_STARS = [
  { x: 0.42, y: 0.24, phase: 0.3 },
  { x: 0.48, y: 0.19, phase: 1.4 },
  { x: 0.55, y: 0.22, phase: 2.6 },
  { x: 0.61, y: 0.28, phase: 3.9 },
  { x: 0.38, y: 0.32, phase: 4.8 },
  { x: 0.52, y: 0.31, phase: 5.7 },
];

export function initCrewFx(sec) {
  const canvas = sec?.querySelector('.pv-crew-fx');
  if (!canvas || reduced) {
    canvas?.remove();
    return;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const sprites = {
    lantern: makeGlowSprite('255, 246, 200', '245, 158, 11'),
    twilight: makeGlowSprite('240, 238, 255', '167, 139, 250'),
    emerald: makeGlowSprite('220, 255, 236', '52, 211, 153'),
    redstone: makeGlowSprite('255, 210, 210', '239, 68, 68'),
  };

  let w = 0, h = 0, visible = false, t = 0, acc = 0;
  const mobile = matchMedia('(max-width: 760px)').matches;
  const particles = [];

  function spawnParticle(p, randomY = false) {
    const depth = 0.25 + Math.random() * 0.75;
    const roll = Math.random();
    const kind = roll < 0.48 ? 'lantern' : roll < 0.78 ? 'twilight' : roll < 0.9 ? 'emerald' : 'redstone';

    p.depth = depth;
    p.sprite = sprites[kind];
    p.size = (mobile ? 5 : 6.5) + depth * (mobile ? 7 : 10);
    p.alpha = 0.3 + depth * 0.5;
    p.phase = Math.random() * Math.PI * 2;
    p.freq = 0.75 + Math.random() * 1.25;
    p.vy = -(12 + depth * 26);
    p.vx = (Math.random() - 0.5) * 16;
    p.sway = 10 + (1 - depth) * 14;

    if (randomY) {
      p.x = Math.random() * w;
      p.y = Math.random() * h;
    } else if (kind === 'lantern' || kind === 'emerald') {
      // Drift from the left and right Guild Hall alcoves.
      p.x = Math.random() < 0.5 ? w * (0.04 + Math.random() * 0.22) : w * (0.74 + Math.random() * 0.22);
      p.y = h * (0.55 + Math.random() * 0.45);
    } else {
      p.x = Math.random() * w;
      p.y = h + p.size + Math.random() * 24;
    }
    return p;
  }

  const size = () => {
    const r = canvas.getBoundingClientRect();
    w = Math.max(1, Math.round(r.width));
    h = Math.max(1, Math.round(r.height));
    canvas.width = w;
    canvas.height = h;
    const target = mobile ? 14 : 40;
    while (particles.length < target) particles.push(spawnParticle({}, true));
    if (particles.length > target) particles.length = target;
  };

  size();
  const ro = new ResizeObserver(size);
  ro.observe(canvas);

  const io = new IntersectionObserver(entries => {
    visible = Boolean(entries[0]?.isIntersecting);
  }, { rootMargin: '200px 0px' });
  io.observe(sec);

  function drawStars() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < ARCH_STARS.length; i++) {
      const s = ARCH_STARS[i];
      const pulse = Math.max(0, Math.sin(t * 1.7 + s.phase));
      if (pulse < 0.25) continue;
      const sz = (mobile ? 8 : 11) * (0.7 + pulse * 0.45);
      ctx.globalAlpha = 0.42 * pulse;
      ctx.drawImage(sprites.twilight, s.x * w - sz * 0.5, s.y * h - sz * 0.5, sz, sz);
    }
    ctx.restore();
  }

  function drawParticles(dt) {
    const scrollBoost = state.vy * 0.03;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const wave = Math.sin(t * p.freq + p.phase);
      p.x += (p.vx + wave * p.sway) * dt;
      p.y += (p.vy - scrollBoost * p.depth) * dt;

      if (p.y < -p.size - 20 || p.y > h + p.size + 40 || p.x < -p.size - 30 || p.x > w + p.size + 30) {
        spawnParticle(p, false);
        continue;
      }

      const flicker = 0.65 + Math.sin(t * 2.8 + p.phase) * 0.35;
      ctx.globalAlpha = p.alpha * flicker;
      const half = p.size * 0.5;
      ctx.drawImage(p.sprite, p.x - half, p.y - half, p.size, p.size);
    }
    ctx.restore();
  }

  const stop = onFrame(dt => {
    if (!visible || document.hidden || Math.abs(state.vy) > 450) return false;
    acc += dt;
    if (acc < (mobile ? 1 / 24 : 1 / 30)) return true;
    const step = acc;
    acc = 0;
    t += step;
    ctx.clearRect(0, 0, w, h);
    drawStars();
    drawParticles(step);
    return true;
  });

  onLite(() => {
    stop();
    io.disconnect();
    ro.disconnect();
    canvas.remove();
  });
}

// Per-strip card-edge pixel particle effects synced cleanly onto a single
// canvas layer so every highlighted member frame shows rising sparks on both
// desktop and mobile with zero compositor layer bloat.
export function initStripParticles(sec, readers = []) {
  if (!sec || reduced || !readers.length) return;

  const spriteCache = new Map();
  const spriteFor = hex => {
    const k = (hex || '#c084fc').trim().toLowerCase();
    let c = spriteCache.get(k);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = 18;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(9, 9, 0.5, 9, 9, 9);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.28, k);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 18, 18);
    g.fillStyle = '#ffffff';
    g.fillRect(7, 7, 4, 4);
    spriteCache.set(k, c);
    return c;
  };

  const SPARKS = [
    { side: -1, dx: -3, baseY: 0.88, span: 0.82, speed: 0.24, size: 8, phase: 0.0 },
    { side: 1, dx: 3, baseY: 0.86, span: 0.82, speed: 0.25, size: 8, phase: 0.18 },
    { side: -1, dx: -6, baseY: 0.68, span: 0.72, speed: 0.21, size: 7, phase: 0.36 },
    { side: 1, dx: 6, baseY: 0.72, span: 0.74, speed: 0.22, size: 7, phase: 0.54 },
    { side: -1, dx: 18, baseY: 0.14, span: 0.28, speed: 0.27, size: 7, phase: 0.71 },
    { side: 1, dx: -18, baseY: 0.14, span: 0.28, speed: 0.26, size: 7, phase: 0.87 },
  ];

  const strips = readers.map(r => {
    const canvas = r.strip.querySelector('.pv-strip-fx');
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    let w = 1, h = 1;
    const resize = () => {
      const rect = r.strip.getBoundingClientRect();
      w = Math.max(1, Math.round(rect.width));
      h = Math.max(1, Math.round(rect.height));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    // The observer also gives the first size; measuring here laid the page out during startup.
    new ResizeObserver(resize).observe(r.strip);
    const cardMeta = r.cards.map(c => ({ el: c, fx: c.classList.contains('is-fx'), sprite: null }));
    return { r, ctx, resize, getSize: () => [w, h], cardMeta };
  }).filter(Boolean);

  if (!strips.length) return;

  let secVisible = false, acc = 1 / 20, t = 0;
  new IntersectionObserver(([e]) => {
    const r = e.boundingClientRect; // no layout read
    secVisible = e.isIntersecting && r.bottom > -160 && r.top < innerHeight + 160;
    if (secVisible) { strips.forEach(s => s.resize()); kick(); }
  }, { rootMargin: '160px 0px' }).observe(sec);

  onFrame(dt => {
    if (!secVisible || document.hidden || Math.abs(state.vy) > 520) return false;
    acc += dt;
    const mobile = state.vw <= 760;
    if (acc < (mobile ? 1 / 24 : 1 / 30)) return true;
    t += acc;
    acc = 0;

    for (const s of strips) {
      const st = s.r.getState();
      if (!st.visible) continue;
      const [w, h] = s.getSize();
      const ctx = s.ctx;
      ctx.clearRect(0, 0, w, h);
      const { x, offs, half, cardW, frameTop, frameBot } = st;
      const fh = Math.max(80, frameBot - frameTop);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < s.cardMeta.length; i++) {
        const meta = s.cardMeta[i];
        if (!meta.fx) continue;
        if (!meta.sprite) {
          const hi = getComputedStyle(meta.el).getPropertyValue('--t-hi').trim();
          meta.sprite = spriteFor(hi);
        }
        const cx = x + offs[i];
        if (cx + cardW < -40 || cx - cardW > w + 40) continue;
        let sx = cx, sy = frameTop, scale = 1, hw = cardW * 0.5;
        if (!mobile && half > 1) {
          const d = Math.max(-1.4, Math.min(1.4, (cx - half) / half));
          scale = 1100 / (1100 + Math.abs(d) * 70);
          sx = half + (cx - half) * scale;
          hw *= Math.cos(Math.abs(d) * 26 * Math.PI / 180) * scale;
          const midY = h * 0.5;
          sy = midY + (frameTop - midY) * scale;
        }
        const visFh = fh * scale;
        for (let k = 0; k < SPARKS.length; k++) {
          const sp = SPARKS[k];
          const life = (t * sp.speed + sp.phase + i * 0.13) % 1;
          const alpha = life < 0.15 ? life / 0.15 : life > 0.72 ? (1 - life) / 0.28 : 1;
          if (alpha <= 0.02) continue;
          const px = sx + sp.side * hw + sp.dx * scale + Math.sin(t * 2.3 + sp.phase * 6 + i) * 2.2;
          const py = sy + visFh * (sp.baseY - life * sp.span);
          const sz = sp.size * (0.75 + 0.35 * scale);
          ctx.globalAlpha = Math.max(0, Math.min(0.95, alpha * 0.92));
          ctx.drawImage(meta.sprite, px - sz * 0.5, py - sz * 0.5, sz, sz);
        }
      }
      ctx.restore();
    }
    return true;
  });
}
