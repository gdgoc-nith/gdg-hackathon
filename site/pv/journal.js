import { enchant } from './enchantment.js';
import { onceMoved, phone, state, whenQuiet } from './scroll.js';

export function initJournal(root) {
  const section = root.querySelector('.pv-journal');
  const track = section.querySelector('.pv-journal-track');
  const fallback = section.querySelector('.pv-journal-list-pages');
  const stage = section.querySelector('.pv-journal-stage');
  const frame = section.querySelector('.pv-journal-frame');
  const nav = section.querySelector('.pv-journal-nav');
  const prev = nav.querySelector('.pv-journal-prev');
  const next = nav.querySelector('.pv-journal-next');
  const status = nav.querySelector('.pv-journal-position');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const sources = [
    frame.querySelector('.pv-journal-cover'),
    ...fallback.children,
    section.querySelector('template').content.firstElementChild,
  ];
  const portrait = sources.map((_, index) => index);
  const landscape = portrait.filter(index => index === 0 || index % 2 === 1);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  let book, stops, gesture, scrollFrame = 0, layoutFrame = 0;
  let start = 0, distance = 1, sectionStart = 0, sectionEnd = 0, manualOffset = 0;
  let frameWidth = 0, frameHeight = 0, orientationChanged = false;

  function updateControls() {
    const current = book.getCurrentPageIndex();
    const last = sources.length - 1;
    const wide = book.getOrientation() === 'landscape';
    stops = wide ? landscape : portrait;
    frame.dataset.orientation = book.getOrientation();
    frame.dataset.view = current === 0 ? 'front' : current === last ? 'back' : 'open';
    prev.disabled = current === 0;
    next.disabled = current === stops[stops.length - 1];
    const pageTotal = sources.length - 2;
    const lastVisible = Math.min(current + Number(wide), pageTotal);
    const label = current === 0 ? 'Front cover' : current === last ? 'Back cover'
      : lastVisible > current ? `Pages ${current}–${lastVisible} of ${pageTotal}` : `Page ${current} of ${pageTotal}`;
    if (status.textContent !== label) status.textContent = label;
  }

  // The rendered leaves and the four sides of the paper stack share one
  // perspective. The spine moves to the centre as the covers open.
  const heading = section.querySelector('.pv-journal-heading');
  const model = frame.querySelector('.pv-journal-model');
  const magic = enchant(model, phone || navigator.hardwareConcurrency <= 4);
  const binding = frame.querySelector('.pv-journal-binding');
  const mount = frame.querySelector('.pv-journal-mount');
  const desktop = matchMedia('(min-width: 900px) and (min-height: 560px)');
  let yaw = 0, pitch = 0, approach = 0;
  let position = 0, target = 0, animation = 0, previousTime = 0, settleTimer;
  let foldDirection = 0, topCorner = false, posed = '', touched = false;
  const currentStep = () => stops.indexOf(book.getCurrentPageIndex());
  const bounded = value => clamp(value, 0, stops.length - 1);

  // Only the first stop has a fastening. PageFlip receives ordinary page
  // coordinates for every subsequent spread, including the back cover.
  function pagePosition(p) {
    if (p >= 1) return p;
    const t = clamp((p - .49) / .38, 0, 1);
    return t * t * (3 - 2 * t);
  }

  function pose() {
    magic(position);
    const front = Math.max(0, 1 - pagePosition(position));
    const back = Math.max(0, position - (stops.length - 2));
    const closed = front - back;
    const spread = stops === landscape;
    const centre = spread ? (back - front) * 25 : 0;
    // A hardcover only extends past the spine after it crosses vertical.
    const extension = Math.max(0, Math.cos(Math.PI * (front + back)));
    const underneath = spread ? (1 - extension) * 25 * Math.sign(front - back) : 0;
    mount.style.transform = `translateX(${centre}%)`;
    binding.style.transform = `translate3d(${centre + underneath}%, 0, -1px) scaleX(${1 - Math.abs(underneath) / 50})`;
    const activation = Math.min(1, position / .49) * front;
    const tilt = (desktop.matches ? 23 : 16) - 7 * activation;
    // Written as a transform, not as custom properties: those are inherited,
    // so each frame of a turn restyled every element of every page.
    const transform = `rotateX(${pitch + 7 * Math.abs(closed) + 12 * approach}deg)`
      + ` rotateY(${yaw - tilt * closed - 9 * approach}deg)`
      + ` rotateZ(${-4 * closed + 2 * activation - 4 * approach}deg)`;
    if (transform !== posed) model.style.transform = posed = transform;
    const lift = spread ? 185 * Math.sin(Math.PI * Math.abs(closed)) : 0;
    // Centre the whole volume, including the exposed edge of the page stack.
    const offset = approach * 12 - closed * 2.5;
    model.style.translate = `${offset}% 0 ${-420 * approach - (spread ? 135 : 50) * Math.abs(closed) - lift}px`;
  }

  // Drive the same PageFlip fold for drags, clicks and scroll. Start at
  // the outer edge so even a large first pointer delta picks the right leaf.
  function fold(direction, progress) {
    const { left, top, pageWidth, height } = book.getBoundsRect();
    const spine = left + pageWidth;
    const corner = top + (topCorner ? 0 : height);
    const sign = topCorner ? 1 : -1;
    const controller = book.getFlipController();
    if (!foldDirection) {
      foldDirection = direction;
      frame.dataset.turning = 'true';
      controller.fold({ x: spine + direction * (pageWidth - 3), y: corner + sign });
    }
    const x = (pageWidth - 3) * (1 - 2 * progress);
    const curl = 1 + pageWidth * .28 * Math.sin(progress * Math.PI);
    controller.fold({ x: spine + direction * x, y: corner + sign * curl });
  }

  function finishFold(commit) {
    if (!foldDirection) return;
    fold(foldDirection, commit ? 1 : 0);
    // At the endpoint only the library's final cleanup frame remains.
    book.getFlipController().stopMove();
    book.getRender().finishAnimation();
    foldDirection = 0;
    delete frame.dataset.turning;
  }

  function show(value) {
    position = bounded(value);
    let delta = pagePosition(position) - currentStep();
    if (foldDirection && (delta * foldDirection <= 0 || Math.abs(delta) >= 1)) {
      finishFold(delta * foldDirection >= 1);
      delta = pagePosition(position) - currentStep();
    }
    if (Math.abs(delta) >= 1) {
      book.turnToPage(stops[currentStep() + Math.trunc(delta)]);
      delta = pagePosition(position) - currentStep();
    }
    if (delta) fold(Math.sign(delta), Math.abs(delta));
    pose();
  }

  function animate(time) {
    const elapsed = clamp(time - previousTime, 1, 64);
    previousTime = time;
    const delta = target - position;
    const opening = position < 1 || (position === 1 && target < 1);
    const duration = Math.abs(delta) > 1 ? 245 : opening ? 970 : 305;
    const step = Math.min(Math.abs(delta) * (1 - Math.exp(-elapsed / 85)), elapsed / duration);
    show(Math.abs(delta) < .008 ? target : position + Math.sign(delta) * step);
    animation = position === target ? 0 : requestAnimationFrame(animate);
  }

  function turn(value, instant = false) {
    target = bounded(value);
    if (instant || reduced.matches) {
      cancelAnimationFrame(animation);
      animation = 0;
      target = Math.round(target);
      if (position !== target) show(target);
    } else if (!animation && position !== target) {
      previousTime = performance.now();
      animation = requestAnimationFrame(animate);
    }
  }

  const extra = reduced.matches ? 0 : .65;
  function scrollPosition(y = scrollY) {
    if (phone) return target;
    const travel = clamp((y - start) / distance, 0, 1) * (stops.length - 1 + extra);
    return travel < 1 + extra ? travel / (1 + extra) : travel - extra;
  }

  function measure() {
    // On phones the journal is in the page flow and scrolling does not turn
    // it: swipes, taps and the arrows do. There is nothing to reserve.
    if (phone) return;
    const pinTop = parseFloat(getComputedStyle(section).getPropertyValue('--bar')) + 35;
    const stageHeight = stage.offsetHeight;
    const pin = stageHeight + pinTop + 6 <= innerHeight;
    // The stage uses svh. Keep its travel stable as mobile browser chrome
    // collapses, so it doesn't shift every section below the journal.
    const step = clamp((stageHeight + pinTop) * .47, 225, 480);
    const travel = Math.round(step * (stops.length - 1 + extra));
    stage.classList.toggle('is-pinned', pin);
    stage.style.top = pin ? `${pinTop}px` : '';
    track.style.height = pin ? `${stageHeight + travel}px` : '';
    const y = scrollY;
    const top = track.getBoundingClientRect().top + y;
    const bounds = section.getBoundingClientRect();
    sectionStart = bounds.top + y;
    sectionEnd = bounds.bottom + y;
    start = top - (pin ? pinTop : innerHeight * .64);
    distance = pin ? travel : stageHeight + innerHeight * .32;
  }

  function syncScroll() {
    scrollFrame = 0;
    if (gesture) return;
    // The scroll offset the page's frame loop read this frame (scroll.js).
    // Reading scrollY here, after that loop has written styles, forced a
    // layout of the page on every frame of the scroll.
    // innerHeight forces the same layout, so the loop's copy is used as well.
    const { y, vh } = state;
    const onScreen = y < sectionEnd && y + vh > sectionStart;
    if (!onScreen) manualOffset = 0;
    if (onScreen) heading.style.opacity = clamp((sectionStart - y) / 75, 0, 1);
    const t = desktop.matches && !reduced.matches ? clamp((start - y) / (vh * .87), 0, 1) : 0;
    const nextApproach = t * t * (3 - 2 * t);
    if (approach !== nextApproach) {
      approach = nextApproach;
      pose();
    }
    // A manual turn may have opened the book at the very start of the pin.
    // Release that offset progressively on the way back into the intro.
    const before = clamp((start - y) / (vh * .55), 0, 1);
    const raw = bounded(scrollPosition(y) + manualOffset * (1 - before));
    if (raw < 1 && !reduced.matches) {
      clearTimeout(settleTimer);
      if (!foldDirection) topCorner = false;
      turn(raw, !onScreen);
      return;
    }
    const whole = Math.floor(raw);
    // Leave space to read each spread. A wheel or finger stopped midway
    // through a curl settles to the nearest page without moving the document.
    // The still part is kept short: a long one reads as the page hanging.
    const progress = clamp((raw - whole - .16) / .68, 0, 1);
    clearTimeout(settleTimer);
    if (!foldDirection) topCorner = false;
    turn(whole + progress, !onScreen);
    if (progress > 0 && progress < 1) {
      settleTimer = setTimeout(() => turn(Math.round(raw)), 150);
    }
  }

  function queueScroll() {
    if (!phone && !scrollFrame) scrollFrame = requestAnimationFrame(syncScroll);
  }

  function queueLayout() {
    if (layoutFrame) return;
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = 0;
      // The settling below cancels a turn in progress. Scrolling restarts it on
      // desktop; on phones it is resumed here. Stop 1 is the first page in both
      // orientations, so the opening also survives a change between them.
      const resume = phone && animation && !(orientationChanged && touched) ? target : null;
      const width = frame.clientWidth, height = frame.clientHeight;
      if (width !== frameWidth || height !== frameHeight) {
        turn(orientationChanged ? currentStep() : Math.round(position), true);
        frameWidth = width;
        frameHeight = height;
        book.update();
      }
      // Mobile viewport dimensions and PageFlip orientation can settle on
      // separate frames. Keep the same entry through both layout changes.
      const previousDistance = distance;
      measure();
      if (orientationChanged || distance !== previousDistance) {
        turn(currentStep(), true);
        position = currentStep();
        manualOffset = position - scrollPosition();
        orientationChanged = false;
      }
      pose();
      if (resume !== null) turn(resume);
      queueScroll();
    });
  }

  function manualTurn(value) {
    touched = true;
    clearTimeout(settleTimer);
    const step = bounded(value);
    manualOffset = step - scrollPosition();
    turn(step);
  }

  function begin(event) {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('.pv-journal-nav')) return;
    clearTimeout(settleTimer);
    gesture = {
      id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch, shift: event.shiftKey,
      step: Math.round(position), origin: position,
    };
    stage.setPointerCapture(event.pointerId);
  }

  // Finds the page under the point where the gesture began. It needs a layout
  // and a hit test, so it waits until the gesture is a drag or a tap: a touch
  // that scrolls the page never pays for it.
  function aim(g) {
    // Touch hit testing can target the transformed book wrapper even when
    // the contact point lies on a page. Resolve the visible face.
    const leaf = document.elementFromPoint(g.x, g.y)?.closest('.pv-journal-leaf');
    const rect = leaf?.getBoundingClientRect();
    const backwards = leaf && (stops === landscape ? leaf.classList.contains('--left') : g.x < rect.left + rect.width / 2);
    g.direction = g.step === 0 ? 1 : g.step === stops.length - 1 || backwards ? -1 : 1;
    g.page = Boolean(leaf && !g.shift);
    g.width = book.getBoundsRect().pageWidth;
    if (leaf && !foldDirection) topCorner = g.y < rect.top + rect.height / 2;
  }

  function move(event) {
    if (gesture?.id !== event.pointerId) return;
    const g = gesture;
    const dx = event.clientX - g.x, dy = event.clientY - g.y;
    if (!stage.dataset.drag) {
      // A finger must clearly move sideways; anything else is left to the
      // browser's own scrolling, without a fold that starts and is cancelled.
      const mouse = event.pointerType === 'mouse';
      if (Math.hypot(dx, dy) < (mouse ? 7 : 10) || (!mouse && Math.abs(dx) < Math.abs(dy) * 1.3)) return;
      touched = true;
      aim(g);
      stage.dataset.drag = g.page ? 'page' : 'orbit';
    }
    if (!g.page) {
      yaw = clamp(g.yaw + dx * .18, -38, 38);
      pitch = clamp(g.pitch - dy * .16, -26, 30);
      pose();
    } else if (!reduced.matches) {
      cancelAnimationFrame(animation);
      animation = 0;
      // Dragging the first leaf back should track the pointer until it
      // reaches the board. Only rethread the strap after release.
      const drag = dx / (g.width * 1.23);
      if (g.step === 1 && g.origin >= .87 && drag > 0) {
        show(.87 - .38 * Math.min(1, drag));
      } else {
        show(clamp(g.origin - drag, g.step - 1, g.step + 1));
      }
    }
  }

  function release(event) {
    if (gesture?.id !== event.pointerId) return;
    const g = gesture;
    const dx = event.clientX - g.x;
    const cancelled = event.type !== 'pointerup';
    gesture = null;
    if (stage.dataset.drag === 'page') {
      const enough = Math.abs(dx) > Math.min(96, g.width * .23);
      manualTurn(!cancelled && enough ? g.step - Math.sign(dx) : g.step);
    } else if (!cancelled && !stage.dataset.drag && Math.hypot(dx, event.clientY - g.y) < 10) {
      aim(g);
      if (g.page) manualTurn(g.step + g.direction);
      else {
        pitch = yaw = 0;
        pose();
      }
    } else queueScroll();
    delete stage.dataset.drag;
  }

  let resolveReady;
  const initialized = new Promise(resolve => { resolveReady = resolve; });

  function ready({ object }) {
    removeEventListener('resize', reserve);
    book = object;
    frame.querySelector('.pv-journal-preview').hidden = true;
    frame.tabIndex = 0;
    frame.setAttribute('role', 'group');
    frame.setAttribute('aria-label', 'Expedition journal');
    nav.hidden = false;
    updateControls();
    measure();
    pose();
    turn(scrollPosition(), true);
    syncScroll();
    const resize = new ResizeObserver(queueLayout);
    for (const element of [frame, stage, root]) resize.observe(element);
    addEventListener('resize', queueLayout, { passive: true });
    if (!phone) addEventListener('scroll', queueScroll, { passive: true });
    else if (!reduced.matches) openOnArrival();

    prev.addEventListener('click', () => manualTurn(Math.round(target) - 1));
    next.addEventListener('click', () => manualTurn(Math.round(target) + 1));
    stage.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      manualTurn(Math.round(target) + (event.key === 'ArrowRight' ? 1 : -1));
    });
    stage.addEventListener('pointerdown', begin);
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);
    stage.addEventListener('lostpointercapture', release);
    resolveReady();
  }

  // Phones: the cover opens by itself, once, when the book is in view and the
  // page has come to rest, unless the visitor has already turned it.
  function openOnArrival() {
    let cancel = null;
    const io = new IntersectionObserver(([entry]) => {
      cancel?.();
      cancel = null;
      if (touched) io.disconnect();
      else if (entry.isIntersecting) {
        cancel = whenQuiet(() => {
          io.disconnect();
          if (!touched && !gesture) turn(1);
        }, { quiet: 300 });
      }
    }, { threshold: .6 });
    io.observe(frame);
  }

  // Reserve the scroll distance before navigation measures its destinations.
  // Loading React while scrolling past the journal must not move later sections.
  function reserve() {
    stops = matchMedia('(max-width: 759px)').matches ? portrait : landscape;
    measure();
  }
  if (phone && 'IntersectionObserver' in window) {
    // The closed cover from the markup holds the book's place, so mounting it
    // changes no heights. Loading and mounting block the main thread for a few
    // hundred milliseconds on a phone: both wait until the page is at rest.
    stops = matchMedia('(max-width: 759px)').matches ? portrait : landscape;
    const arm = () => whenQuiet(() => {
      if (document.documentElement.classList.contains('pv-loading')) setTimeout(arm, 300);
      else startBook();
    });
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      onceMoved(arm);
    }, { rootMargin: '100% 0px' });
    io.observe(section);
    return Promise.resolve();
  }
  return startBook();

  function startBook() {
    track.hidden = false;
    fallback.hidden = true;
    reserve();
    addEventListener('resize', reserve);
    return mountBook().catch(error => {
      removeEventListener('resize', reserve);
      track.hidden = true;
      fallback.hidden = false;
      console.warn('Expedition journal:', error);
    });
  }

  async function mountBook() {
    const { createElement, createRoot, HTMLFlipBook } = await import('../../vendor/journal/pageflip.min.js');
    // The visitor may have started to scroll while the module loaded.
    if (phone) await new Promise(resolve => whenQuiet(resolve, { quiet: 250 }));
    const pages = sources.map((source, index) => createElement('article', {
      key: index,
      className: source.className,
      'data-density': source.dataset.density,
      // The leaf markup already exists in the fallback, with schedule text escaped by build.js.
      dangerouslySetInnerHTML: { __html: source.innerHTML },
    }));
    createRoot(frame.querySelector('.pv-journal-mount')).render(createElement(HTMLFlipBook, {
      className: 'pv-journal-book', width: 390, height: 520,
      size: 'stretch', minWidth: 280, maxWidth: 630, minHeight: 0, maxHeight: 840,
      autoSize: false, showCover: true, usePortrait: true, useMouseEvents: false,
      maxShadowOpacity: 0.32,
      onInit: ready,
      onFlip: () => { if (book) updateControls(); },
      onChangeOrientation: () => {
        if (!book) return;
        updateControls();
        orientationChanged = true;
        queueLayout();
      },
    }, pages));
    return initialized;
  }
}
