import { phone, whenQuiet } from './scroll.js';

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

  // On touch phones, show the clean parchment schedule cards immediately (zero
  // blank frame and zero Hero-blocking delay), then lazily upgrade to a flat,
  // tap/swipe interactive Expedition Journal when scrolled into view — without
  // the scroll-pinned 3D perspective stage that dropped frames on mobile Chrome.
  if (phone) {
    track.hidden = true;
    fallback.hidden = false;
    let modPromise = null, bookPromise = null;
    const warmPhoneBook = () => (modPromise ??= import('../../vendor/journal/pageflip.min.js'));
    const startPhoneBook = () => (bookPromise ??= mountPhoneBook().catch(err => console.warn('Expedition journal (mobile):', err)));
    // Fetched after the landing page opens, so it never competes with the hero picture.
    whenQuiet(() => warmPhoneBook().catch(() => {}), { after: performance.now() + 3000, quiet: 120 });
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(([entry]) => {
        if (!entry?.isIntersecting || document.documentElement.classList.contains('pv-loading')) return;
        io.disconnect();
        if (!bookPromise) startPhoneBook();
      }, { rootMargin: '420px 0px' });
      io.observe(section);
    }
    return Promise.resolve();

    async function mountPhoneBook() {
      const { createElement, createRoot, HTMLFlipBook } = await warmPhoneBook();
      let mBook = null;
      const sync = () => {
        if (!mBook) return;
        const cur = mBook.getCurrentPageIndex();
        const last = sources.length - 1;
        prev.disabled = cur === 0;
        next.disabled = cur === last;
        const pageTotal = sources.length - 2;
        const orientation = mBook.getOrientation();
        const lastVisible = Math.min(cur + Number(orientation === 'landscape'), pageTotal);
        const label = cur === 0 ? 'Front cover' : cur === last ? 'Back cover'
          : lastVisible > cur ? `Pages ${cur}–${lastVisible} of ${pageTotal}` : `Page ${cur} of ${pageTotal}`;
        if (status.textContent !== label) status.textContent = label;
        frame.dataset.orientation = orientation;
        frame.dataset.view = cur === 0 ? 'front' : cur === last ? 'back' : 'open';
      };
      const pages = sources.map((source, index) => createElement('article', {
        key: index,
        className: source.className,
        'data-density': source.dataset.density,
        dangerouslySetInnerHTML: { __html: source.innerHTML },
      }));
      const host = frame.querySelector('.pv-journal-mount');
      createRoot(host).render(createElement(HTMLFlipBook, {
        className: 'pv-journal-book', width: 320, height: 427,
        size: 'stretch', minWidth: 260, maxWidth: 480, minHeight: 0, maxHeight: 640,
        autoSize: false, showCover: true, usePortrait: true, useMouseEvents: true,
        maxShadowOpacity: 0.25,
        onInit({ object }) {
          mBook = object;
          frame.querySelector('.pv-journal-preview').hidden = true;
          frame.setAttribute('role', 'group');
          frame.setAttribute('aria-label', 'Expedition journal');
          nav.hidden = false;
          track.hidden = false;
          fallback.hidden = true;
          requestAnimationFrame(() => {
            mBook.update();
            sync();
          });
          prev.addEventListener('click', () => mBook.flipPrev());
          next.addEventListener('click', () => mBook.flipNext());
        },
        onFlip: sync,
        onChangeOrientation: sync,
      }, pages));
    }
  }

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
    next.disabled = current === stops.at(-1);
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
  const binding = frame.querySelector('.pv-journal-binding');
  const mount = frame.querySelector('.pv-journal-mount');
  const desktop = matchMedia('(min-width: 900px) and (min-height: 560px)');
  let yaw = 0, pitch = 0, approach = 0;
  let position = 0, target = 0, animation = 0, previousTime = 0, settleTimer;
  let foldDirection = 0, topCorner = false;
  const currentStep = () => stops.indexOf(book.getCurrentPageIndex());
  const bounded = value => clamp(value, 0, stops.length - 1);

  function pose() {
    const front = Math.max(0, 1 - position);
    const back = Math.max(0, position - (stops.length - 2));
    const closed = front - back;
    const spread = stops === landscape;
    const centre = spread ? (back - front) * 25 : 0;
    // A hardcover only extends past the spine after it crosses vertical.
    const extension = Math.max(0, Math.cos(Math.PI * (front + back)));
    const underneath = spread ? (1 - extension) * 25 * Math.sign(front - back) : 0;
    mount.style.transform = `translateX(${centre}%)`;
    binding.style.transform = `translate3d(${centre + underneath}%, 0, -1px) scaleX(${1 - Math.abs(underneath) / 50})`;
    const tilt = desktop.matches ? 25 : 18;
    model.style.setProperty('--pitch', `${pitch + 10 * Math.abs(closed) + 12 * approach}deg`);
    model.style.setProperty('--yaw', `${yaw - tilt * closed - 9 * approach}deg`);
    model.style.setProperty('--roll', `${-1.5 * closed - 4 * approach}deg`);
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
    let delta = position - currentStep();
    if (foldDirection && (delta * foldDirection <= 0 || Math.abs(delta) >= 1)) {
      finishFold(delta * foldDirection >= 1);
      delta = position - currentStep();
    }
    if (Math.abs(delta) >= 1) {
      book.turnToPage(stops[currentStep() + Math.trunc(delta)]);
      delta = position - currentStep();
    }
    if (delta) fold(Math.sign(delta), Math.abs(delta));
    pose();
  }

  function animate(time) {
    const elapsed = clamp(time - previousTime, 1, 64);
    previousTime = time;
    const delta = target - position;
    const step = Math.min(Math.abs(delta) * (1 - Math.exp(-elapsed / 85)), elapsed / 305);
    show(Math.abs(delta) < .008 ? target : position + Math.sign(delta) * step);
    animation = position === target ? 0 : requestAnimationFrame(animate);
  }

  function turn(value, instant = false) {
    target = bounded(value);
    if (instant || reduced.matches || Math.abs(target - position) > 1.6) {
      cancelAnimationFrame(animation);
      animation = 0;
      target = Math.round(target);
      if (position !== target) show(target);
    } else if (!animation && position !== target) {
      previousTime = performance.now();
      animation = requestAnimationFrame(animate);
    }
  }

  function scrollPosition() {
    return clamp((scrollY - start) / distance, 0, 1) * (stops.length - 1);
  }

  function measure() {
    const pinTop = parseFloat(getComputedStyle(section).getPropertyValue('--bar')) + 35;
    const stageHeight = stage.offsetHeight;
    const pin = stageHeight + pinTop + 6 <= innerHeight;
    // The stage uses svh. Keep its travel stable as mobile browser chrome
    // collapses, so it doesn't shift every section below the journal.
    const step = clamp((stageHeight + pinTop) * .47, 225, 480);
    const travel = Math.round(step * (stops.length - 1));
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
    const y = scrollY;
    const onScreen = y < sectionEnd && y + innerHeight > sectionStart;
    if (!onScreen) manualOffset = 0;
    if (onScreen) heading.style.opacity = clamp((sectionStart - y) / 75, 0, 1);
    const t = desktop.matches && !reduced.matches ? clamp((start - y) / (innerHeight * .87), 0, 1) : 0;
    const nextApproach = t * t * (3 - 2 * t);
    if (approach !== nextApproach) {
      approach = nextApproach;
      pose();
    }
    const raw = bounded(scrollPosition() + manualOffset);
    const whole = Math.floor(raw);
    // Leave space to read each spread. A wheel or finger stopped midway
    // through a curl settles to the nearest page without moving the document.
    const progress = clamp((raw - whole - .26) / .48, 0, 1);
    clearTimeout(settleTimer);
    if (!foldDirection) topCorner = false;
    turn(whole + progress, !onScreen);
    if (progress > 0 && progress < 1) {
      settleTimer = setTimeout(() => turn(Math.round(raw)), 150);
    }
  }

  function queueScroll() {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(syncScroll);
  }

  function queueLayout() {
    if (layoutFrame) return;
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = 0;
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
      queueScroll();
    });
  }

  function manualTurn(value) {
    clearTimeout(settleTimer);
    const step = bounded(value);
    manualOffset = step - scrollPosition();
    turn(step);
  }

  function begin(event) {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('.pv-journal-nav')) return;
    // Touch hit testing can target the transformed book wrapper even when
    // the contact point lies on a page. Resolve the visible face before capture.
    const surface = document.elementFromPoint(event.clientX, event.clientY);
    const leaf = surface?.closest('.pv-journal-leaf');
    const rect = leaf?.getBoundingClientRect();
    const backwards = leaf && (stops === landscape ? leaf.classList.contains('--left') : event.clientX < rect.left + rect.width / 2);
    const step = Math.round(position);
    const direction = step === 0 ? 1 : step === stops.length - 1 || backwards ? -1 : 1;
    clearTimeout(settleTimer);
    gesture = {
      id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch, step, direction,
      origin: position, page: Boolean(leaf && !event.shiftKey), width: book.getBoundsRect().pageWidth,
    };
    stage.setPointerCapture(event.pointerId);
    if (leaf && !foldDirection) topCorner = event.clientY < rect.top + rect.height / 2;
  }

  function move(event) {
    if (gesture?.id !== event.pointerId) return;
    const g = gesture;
    const dx = event.clientX - g.x, dy = event.clientY - g.y;
    if (!stage.dataset.drag) {
      if (Math.hypot(dx, dy) < 7 || (event.pointerType !== 'mouse' && Math.abs(dx) < Math.abs(dy))) return;
      stage.dataset.drag = g.page ? 'page' : 'orbit';
    }
    if (!g.page) {
      yaw = clamp(g.yaw + dx * .18, -38, 38);
      pitch = clamp(g.pitch - dy * .16, -26, 30);
      pose();
    } else if (!reduced.matches) {
      cancelAnimationFrame(animation);
      animation = 0;
      show(clamp(g.origin - dx / (g.width * 1.23), g.step - 1, g.step + 1));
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
    } else if (!cancelled && !stage.dataset.drag && Math.hypot(dx, event.clientY - g.y) < 7) {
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
    addEventListener('scroll', queueScroll, { passive: true });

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

  // Reserve the scroll distance before navigation measures its destinations.
  // Loading React while scrolling past the journal must not move later sections.
  function reserve() {
    stops = matchMedia('(max-width: 759px)').matches ? portrait : landscape;
    measure();
  }
  reserve();
  addEventListener('resize', reserve);
  // Wait for PageFlip's onInit, including the final page count and pinned height.
  return mountBook().catch(error => {
    removeEventListener('resize', reserve);
    track.hidden = true;
    fallback.hidden = false;
    console.warn('Expedition journal:', error);
  });

  async function mountBook() {
    const { createElement, createRoot, HTMLFlipBook } = await import('../../vendor/journal/pageflip.min.js');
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
