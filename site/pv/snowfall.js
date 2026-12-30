// Both renderers share four small textures and the same depth distribution.
import { kick, onFrame, phone, state } from './scroll.js';

const random = Math.random;
const TURN = 2 * Math.PI;

function sprite(kind) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 40;
  const g = tile.getContext('2d');
  g.translate(20, 20);
  if (kind < 2) {
    const light = g.createRadialGradient(0, 0, 0, 0, 0, 20);
    light.addColorStop(0, '#fff');
    light.addColorStop(kind ? .28 : .54, kind ? '#e1f5ff99' : '#f3fbffea');
    light.addColorStop(1, '#ddf4ff00');
    g.fillStyle = light;
    g.fillRect(-20, -20, 40, 40);
  } else {
    // Six-fold stellar crystals with either forked tips or shorter side arms.
    g.strokeStyle = '#f1fbff';
    g.lineCap = 'round';
    g.lineWidth = kind === 2 ? 3.3 : 4;
    for (let i = 0; i < 6; i++) {
      g.moveTo(0, 0);
      g.lineTo(0, -17);
      for (const side of [-1, 1]) {
        g.moveTo(0, -8);
        g.lineTo(side * 5, kind === 2 ? -13 : -10);
      }
      g.rotate(TURN / 6);
    }
    g.stroke();
  }
  return tile;
}

function shape(f, index) {
  // Interleave the three layers so even the smallest field has depth.
  const layer = index % 10;
  const near = layer >= 8, far = layer < 5;
  const depth = (far ? .18 : near ? .76 : .43) + random() * .22;
  f.depth = depth;
  f.kind = near ? (index % 2 && random() < .55 ? 1 : 2 + (index % 2)) : far ? 1 : 0;
  f.size = far ? 2.5 + random() * 2.8 : near ? 9 + random() * 7 : 3 + random() * 3;
  f.alpha = (.4 + .37 * depth) * (.72 + random() * .36);
  if (near && f.kind === 1) f.alpha *= .56;
  f.speed = (11 + 42 * depth) * (.78 + random() * .43);
  f.phase = random() * TURN;
  f.rate = .45 + random() * 1.05;
  f.spin = (.16 + random() * .42) * (random() < .5 ? -1 : 1);
  f.angle = random() * TURN;
}

// Phones have no snow piles. Animate small sprites on the compositor without
// repainting the entire backdrop on every frame.
function phoneSnow(layer, sprites, lite) {
  const images = sprites.map(tile => tile.toDataURL());
  const paths = [];
  let running = false;
  function size(w, h) {
    const count = lite ? 14 : Math.min(24, Math.max(16, Math.round(w * h / 14500)));
    while (paths.length > count) {
      const { animation, node } = paths.pop();
      animation.cancel();
      node.remove();
    }
    for (let i = 0; i < count; i++) {
      if (!paths[i]) {
        const f = {};
        shape(f, i);
        const node = document.createElement('i');
        node.style.left = `${random() * 100}%`;
        node.style.width = node.style.height = `${f.size}px`;
        node.style.backgroundImage = `url(${images[f.kind]})`;
        layer.append(node);
        const animation = node.animate([], { iterations: Infinity, duration: 1 });
        animation.pause();
        paths.push({ node, animation, f });
      }
      const { animation, f } = paths[i];
      const progress = animation.effect.getComputedTiming().progress || random();
      const seconds = (h + 32) / f.speed;
      const keys = [];
      for (let j = 0; j <= 20; j++) {
        const t = j / 20, time = seconds * t;
        const wave = Math.sin(f.phase + time * f.rate * .65);
        const x = wave * 10 + f.depth * (24 * Math.sin(time * .47) + 18 * Math.sin(time * .21));
        const angle = f.angle + f.spin * time;
        keys.push({
          transform: `translate3d(${x}px,${(h + 32) * t - 16}px,0) rotate(${angle}rad)`,
          opacity: f.alpha * (.91 + .09 * wave) * Math.min(1, t * 20, (1 - t) * 5),
        });
      }
      animation.effect.setKeyframes(keys);
      animation.effect.updateTiming({ duration: seconds * 1000 });
      animation.currentTime = progress * seconds * 1000;
      if (running) animation.play();
    }
  }
  return {
    size,
    play(on) {
      running = on;
      for (const { animation } of paths) on ? animation.play() : animation.pause();
    },
    dispose() {
      for (const { animation } of paths) animation.cancel();
    },
  };
}

export function startSnowfall(hero, pose, piles, signal) {
  const layer = document.createElement(phone ? 'div' : 'canvas');
  layer.className = 'pv-hero-snow';
  layer.setAttribute('aria-hidden', 'true');
  const sprites = [0, 1, 2, 3].map(sprite);
  const lite = navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 2;
  const snow = phone ? phoneSnow(layer, sprites, lite) : canvasSnow(layer, sprites, lite, pose, piles);
  if (!snow) return;
  // Outside the backdrop mask, behind all lettering and controls.
  hero.querySelector('.pv-hero-bg').after(layer);
  let visible = false, paused = false, scrolling = false;
  function sync() {
    snow.play(visible && !paused && !scrolling && !document.hidden);
  }
  // The scroll loop already runs through the end of a swipe. Only change
  // playback at its boundaries and let the loop sleep while the page rests.
  const unwatch = phone ? onFrame(() => {
    const moving = Math.abs(state.vy) > (scrolling ? 12 : 80);
    if (moving === scrolling) return;
    scrolling = moving;
    sync();
  }) : null;
  const resize = new ResizeObserver(([{ contentRect }]) => {
    if (contentRect.width && contentRect.height) snow.size(contentRect.width, contentRect.height);
  });
  resize.observe(layer);
  const view = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  view.observe(layer);
  document.addEventListener('visibilitychange', sync, { signal });
  (window.__pv || (window.__pv = {})).snow = { pause(on) { paused = on; sync(); } };
  signal.addEventListener('abort', () => {
    unwatch?.();
    resize.disconnect();
    view.disconnect();
    delete window.__pv.snow;
    snow.dispose();
    layer.remove();
  });
}

function canvasSnow(canvas, sprites, lite, pose, piles) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const flakes = [];
  let width = 0, height = 0, scale = 1, count = 0;
  let elapsed = 0, budget = 0;
  let wind = 4, target = 9, gust = 0, fade = 0;
  lite = lite || document.documentElement.classList.contains('pv-lite');

  function seed(f, index, initial) {
    shape(f, index);
    f.x = random() * width;
    f.y = initial ? random() * height : -16 - random() * 22 - pose.y * f.depth;
  }

  function size(w, h) {
    if (!w || !h) return;
    for (const f of flakes) {
      f.x *= w / width;
      f.y *= h / height;
    }
    width = w;
    height = h;
    // Bound fill cost on high-DPI displays and ultrawide monitors.
    scale = Math.min(1, Math.sqrt((lite ? 1100000 : 1600000) / (w * h)));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.scale(scale, scale);
    const density = Math.min(142, Math.max(30, Math.round(w * h / 9700)));
    count = lite ? Math.ceil(density * .62) : density;
    while (flakes.length < count) {
      const f = { opacity: 0 };
      seed(f, flakes.length, true);
      flakes.push(f);
    }
    kick();
  }

  function draw(dt) {
    if (pose.gone || pose.moving || Math.abs(state.vy) > 100 || !width) {
      budget = elapsed = 0;
      return false;
    }
    if (!lite && document.documentElement.classList.contains('pv-lite')) {
      lite = true;
      size(width, height);
    }
    const interval = lite ? 1 / 30 : 1 / 60;
    budget += dt;
    elapsed += dt;
    if (budget < interval - .001) return true;
    budget = Math.max(0, budget - interval) % interval;
    dt = Math.min(elapsed, .06);
    elapsed = 0;

    gust -= dt;
    if (gust <= 0) {
      gust = 2 + random() * 5;
      target = random() * 26 - 10;
    }
    wind += (target - wind) * dt * .65;
    fade = Math.min(1, fade + dt * 1.2);
    const catchSnow = piles?.catching();
    ctx.clearRect(0, 0, canvas.width / scale, canvas.height / scale);
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.opacity = i < count ? Math.min(1, f.opacity + dt * 2) : Math.max(0, f.opacity - dt * 2);
      if (!f.opacity) continue;
      const d = f.depth;
      f.phase += dt * f.rate;
      const sway = Math.sin(f.phase);
      f.x += (wind * d + sway * (3 + d * 8)) * dt;
      const dy = f.speed * (1 + .09 * Math.cos(f.phase)) * dt;
      f.y += dy;
      const x = f.x + pose.x * d, y = f.y + pose.y * d;
      if (y > height + 16 || (catchSnow && d > .6 && piles.land(x, y - dy, y, f.size))) {
        seed(f, i, false);
        continue;
      }
      // Wrap only beyond the visible edge. The lower fade blends into About.
      if (x < -12) f.x += width + 24;
      if (x > width + 12) f.x -= width + 24;
      if (y < -10 || y >= height) continue;
      const edge = Math.min(1, (height - y) / (height * .18));
      ctx.globalAlpha = f.alpha * f.opacity * fade * edge * (.91 + .09 * sway);
      const r = f.size / 2;
      if (f.kind >= 2) {
        f.angle += dt * f.spin * (1 + .4 * sway);
        const c = Math.cos(f.angle) * scale, s = Math.sin(f.angle) * scale;
        const tilt = .87 + .13 * sway;
        ctx.setTransform(c, s, -s * tilt, c * tilt, x * scale, y * scale);
        ctx.drawImage(sprites[f.kind], -r, -r, f.size, f.size);
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
      } else {
        ctx.drawImage(sprites[f.kind], x - r, y - r, f.size, f.size);
      }
    }
    if (flakes.length > count && !flakes[count].opacity) flakes.length = count;
    piles?.frame(dt, wind);
    return true;
  }

  let stop;
  return {
    size,
    play(on) {
      if (on) {
        if (!stop) stop = onFrame(draw, { ambient: true });
      } else {
        stop?.();
        stop = null;
        elapsed = budget = 0;
      }
    },
    dispose() {
      stop?.();
      canvas.width = canvas.height = 0;
    },
  };
}
