// The full-screen loader waits for the complete page, including assets below
// the fold and both page-view renderers. The standalone island stays lazy.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.argv[2]);
url.searchParams.delete('3d');
url.searchParams.delete('plain');
const gpu = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
let browser;
try { browser = await chromium.launch({ channel: 'chrome', args: gpu }); }
catch { browser = await chromium.launch({ args: gpu }); }
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, isMobile: width < 500, hasTouch: width < 500 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const requests = [];
    page.on('request', request => requests.push(new URL(request.url()).pathname));
    let releaseModules, releaseArt, releaseSection;
    const section = new Promise(resolve => { releaseSection = resolve; });
    await page.route('**/assets/tracks-autumn-bg.webp', async route => {
      await section;
      await route.continue();
    });
    const modules = new Promise(resolve => { releaseModules = resolve; });
    const art = new Promise(resolve => { releaseArt = resolve; });
    await page.route('**/site/page.js', async route => {
      await modules;
      await route.continue();
    });
    await page.route(/\/assets\/hero-title(-mobile)?\.webp$/, async route => {
      await art;
      await route.continue();
    });
    try {
      const entry = new URL(url);
      if (width >= 500) entry.searchParams.set('plain', '');
      await page.goto(entry.href, { waitUntil: 'domcontentloaded' });
      assert.equal(new URL(page.url()).searchParams.has('plain'), false);
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains('pv-loading')), true);
      assert.equal(await page.locator('#loading').isVisible(), true);
      assert.equal(await page.locator('.pv-hero').isVisible(), false);

      releaseModules();
      await page.waitForSelector('.pv-count .pv-unit, .pv-count .pv-live', { state: 'attached', timeout: 5000 });
      // Still gated on loading screen while hero artwork is in flight.
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains('pv-loading')), true);
      assert.equal(await page.locator('#loading').isVisible(), true);
      releaseArt();
      await page.waitForFunction(isMobile => document.querySelector('.pv-wordmark.has-art')
        && (isMobile
          ? Boolean(document.querySelector('.pv-hero [data-3d]'))
          : document.querySelector('.pv-journal-frame')?.getAttribute('role') === 'group'
            && window.__pv?.mascot && window.__pv?.endScene), width < 500);
      // A restored scroll offset or gesture while the final asset is pending
      // must not open a fresh visit in About.
      await page.evaluate(() => scrollTo(0, innerHeight));
      assert.equal(await page.locator('.pv-hero').isVisible(), false);
      assert.equal(await page.locator('#loading').isVisible(), true);
      assert.ok(!requests.includes('/site/pv/snowfall.js'), 'Snow waits for the landing page to open');
    } finally {
      releaseSection();
      releaseModules();
      releaseArt();
    }
    await page.waitForFunction(() => !document.documentElement.classList.contains('pv-loading'), { timeout: 20000 });
    await page.waitForSelector('.pv-wordmark.has-art');
    if (width >= 500) {
      await page.waitForFunction(() => window.__pv?.mascot);
      await page.waitForFunction(() => window.__pv?.endScene);
      assert.ok(requests.some(path => path.includes('/pv/end/')), 'End Dimension scene preloaded during loading screen');
    } else {
      assert.equal(await page.locator('.pv-mascot').count(), 0, 'Mobile plain view has no fixed WebGL mascot overlay');
      assert.equal(await page.locator('.pv-end-canvas').count(), 1, 'Mobile keeps End Dimension canvas for lazy mount');
    }
    assert.equal(await page.locator('.pv-progress').count(), 0);
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.equal(await page.locator('.pv-hero').evaluate(el => el.getBoundingClientRect().top), 0);
    assert.ok(await page.locator('#about').evaluate(el => el.getBoundingClientRect().top >= innerHeight - 1));
    if (width >= 500) {
      assert.equal(await page.locator('.pv-end-canvas').evaluate(el => el.style.opacity), '');
      assert.equal(await page.locator('.pv-journal-position').textContent(), 'Front cover');
      assert.ok(requests.includes('/assets/models/trophy.bin'));
      assert.equal(await page.locator('.pv-awards-pin .pv-stage .pv-slot-trophy > canvas.pv-trophy').count(), 1, 'The trophy is drawn on its stage, so it leaves the screen with it');
      assert.ok(requests.includes('/vendor/journal/pageflip.min.js'));
    } else {
      // The cover in the markup, or the book's own once it has mounted at rest.
      assert.ok(await page.locator('.pv-journal-frame .pv-journal-cover:visible').count() > 0, 'A closed cover holds the place of the journal');
      assert.equal(await page.locator('.pv-quest.is-flipped').count(), 4);
    }
    assert.ok(!requests.some(path => path.startsWith('/world/') || [
      '/engine/main.js', '/engine/style.css', '/site/site.js', '/site/site.css',
      '/vendor/three/addons/loaders/GLTFLoader.js',
    ].includes(path)), 'World resources must stay out of page view');

    const hero = page.locator('.pv-hero');
    const snow = hero.locator('.pv-hero-snow');
    await snow.waitFor();
    assert.equal(await snow.getAttribute('aria-hidden'), 'true');
    assert.equal(await snow.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await snow.waitFor({ state: 'detached' });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await snow.waitFor();
    assert.equal(await snow.count(), 1);
    await hero.locator('[data-3d]').click({ trial: true, timeout: 5000 });
    await hero.locator('.pv-devfolio-fallback').click({ trial: true, timeout: 5000 });
    assert.equal(await hero.getByRole('heading', { name: 'PeakHacks' }).isVisible(), true);
    const variant = width < 500 ? 'mobile' : 'bg';
    if (width >= 500) {
      for (const asset of [
        `awards-${variant}.webp`, `crew-${variant}.webp`, `echoes-${variant}.webp`,
        'cherry-grove.webp', 'legacy-bg.webp', 'tracks-autumn-bg.webp',
        'contact-nether-bg.webp', 'end-nebula-bg.webp', 'me.png',
      ]) {
        assert.ok(requests.includes('/assets/' + asset), `Missing preload for ${asset}`);
      }
    }
    // The page opens without waiting long for the team photos, which come from another host.
    if (width >= 500) await page.waitForFunction(() => [...document.querySelectorAll('#pv img[src]')].every(img => img.complete));
    const domAudit = await page.evaluate(isMobile => {
      const vw = innerWidth;
      const badImgs = [...document.querySelectorAll('#pv img[src]')]
        .filter(i => (!isMobile || i.loading !== 'lazy') && (!i.complete || i.naturalWidth === 0))
        .map(i => i.getAttribute('src'));
      const badSects = [...document.querySelectorAll('[data-sect]')].filter(s => s.scrollWidth > vw + 1).map(s => `${s.id}:${s.scrollWidth}`);
      return { docOverflow: document.documentElement.scrollWidth > vw + 1, badImgs, badSects };
    }, width < 500);
    assert.equal(domAudit.docOverflow, false);
    assert.deepEqual(domAudit.badImgs, []);
    assert.deepEqual(domAudit.badSects, []);

    if (width < 500) {
      await page.waitForSelector('#loading', { state: 'detached' });
      const hiddenContent = await page.evaluate(() => {
        const selectors = '#pv [data-r], .pv-partners .pv-logo, .pv-awards .pv-prize, .pv-void-copy';
        return [...document.querySelectorAll(selectors)]
          .filter(el => getComputedStyle(el).opacity === '0')
          .map(el => el.className);
      });
      assert.deepEqual(hiddenContent, [], 'Mobile copy and cards are visible before scrolling');
      // Lazy in-flow 3D avatar, trophy, journal and End Dimension mount on approach.
      await page.locator('#about').scrollIntoViewIfNeeded();
      await page.waitForSelector('.pv-slot-about .pv-inline-avatar', { timeout: 10000 });
      assert.equal(await page.locator('.pv-inline-3d').count(), 1, 'At most one inline WebGL canvas active');
      await page.locator('#timeline').scrollIntoViewIfNeeded();
      const reserved = await page.locator('#timeline').evaluate(el => el.offsetHeight);
      await page.waitForSelector('.pv-journal-frame[role="group"]', { timeout: 10000 });
      assert.equal(await page.locator('#timeline').evaluate(el => el.offsetHeight), reserved, 'Mounting the journal moves nothing below it');
      await page.waitForFunction(() => /^Page 1\b/.test(document.querySelector('.pv-journal-position').textContent));
      await page.getByRole('button', { name: 'Next page', exact: true }).click();
      await page.waitForFunction(() => /^Page 2\b/.test(document.querySelector('.pv-journal-position').textContent));
      await page.locator('#awards .pv-slot-trophy').scrollIntoViewIfNeeded();
      await page.waitForSelector('.pv-slot-trophy .pv-inline-trophy', { timeout: 10000 });
      assert.equal(await page.locator('.pv-inline-3d').count(), 1, 'Trophy replaces avatar context cleanly');
      await page.locator('#void').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => window.__pv?.endScene, { timeout: 15000 });
      assert.equal(await page.locator('.pv-inline-3d').count(), 0, 'Inline 3D context released before End Dimension');
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    }

    await page.locator('.pv-bar .pv-pill[data-to=contact]').click({ timeout: 5000 });
    await page.locator('#pvTabMsg').click();
    await page.locator('#pvPanelMsg textarea').waitFor();
    await page.locator('.pv-faq summary').first().click();
    assert.equal(await page.locator('.pv-faq details').first().getAttribute('open'), '');

    if (width >= 500) {
      await page.locator('#timeline').evaluate(el => {
        scrollTo({ top: el.getBoundingClientRect().top + scrollY - 75, behavior: 'instant' });
      });
      await page.waitForFunction(() => document.querySelector('.pv-journal-position')?.textContent === 'Front cover');
      const scrollJournal = fraction => page.locator('.pv-journal-track').evaluate((track, fraction) => {
        const stage = track.querySelector('.pv-journal-stage');
        const start = track.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(stage).top);
        scrollTo({ top: start + (track.offsetHeight - stage.offsetHeight) * fraction, behavior: 'instant' });
      }, fraction);
      await scrollJournal(0);
      await page.getByRole('button', { name: 'Next page', exact: true }).click();
      await page.waitForFunction(() => /^Pages? 1\b/.test(document.querySelector('.pv-journal-position').textContent));
      const entries = await page.locator('.pv-journal-book .pv-journal-entry').evaluateAll(entries => entries.map(el => [
        el.closest('article').querySelector('h3').textContent,
        el.querySelector('time').textContent,
        el.querySelector('h4').textContent,
        el.querySelector('.pv-journal-venue')?.textContent || '',
        el.querySelector('p').textContent,
      ]));
      const schedule = await page.locator('#schedule .schedule-item').evaluateAll(items => {
        let day;
        const text = el => el.textContent.replace(/\s+/g, ' ').trim();
        return items.map(item => {
          const time = item.querySelector('.schedule-time');
          if (time.querySelector('br')) day = time.firstChild.textContent.trim();
          const venue = item.querySelector('.schedule-venue');
          const description = item.querySelector('.schedule-description') || item.querySelector('.aside');
          return [day, time.lastChild.textContent.trim(), text(item.querySelector('strong')), venue ? text(venue) : '', text(description)];
        });
      });
      assert.deepEqual(entries, schedule);
      const journal = page.locator('.pv-journal-frame');
      const box = await journal.boundingBox();
      const x = box.x + box.width * .2, y = box.y + box.height * .5;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + box.width * .35, y, { steps: 3 });
      assert.equal(await journal.getAttribute('data-turning'), 'true');
      await page.mouse.up();
      await page.waitForFunction(() => document.querySelector('.pv-journal-position').textContent === 'Front cover');

      await scrollJournal(.63);
      await page.waitForFunction(() => /^Pages? 3\b/.test(document.querySelector('.pv-journal-position').textContent));
      const pinned = await journal.boundingBox();
      assert.ok(pinned.y > 0 && pinned.y + pinned.height <= 800);
      await scrollJournal(0);
      await page.waitForFunction(() => document.querySelector('.pv-journal-position').textContent === 'Front cover');
      await page.locator('.pv-slot-partners').evaluate(el => el.scrollIntoView({ block: 'center' }));
      await page.waitForFunction(() => window.__pv.mascot.state().visible);
      assert.deepEqual(await page.locator('[data-slot]').evaluateAll(els => els.map(el => el.dataset.slot)),
        ['about', 'partners', 'trophy', 'past', 'crater'], 'The runner stands in About, Sponsors, Past events and the ending only');
      // Sections without a runner do not draw or composite its full-screen canvas.
      await page.locator('#crew').evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForFunction(() => !window.__pv.mascot.state().visible
        && document.querySelector('.pv-mascot').style.visibility === 'hidden');
      assert.equal(await page.locator('#quests.is-fan').count(), 1);
    } else {
      assert.equal(await page.locator('#quests:not(.is-fan):not(.is-deck)').count(), 1);
      // Back to a page the browser has dropped opens where the visitor left it.
      await page.locator('#crew').evaluate(el => scrollTo({ top: el.getBoundingClientRect().top + scrollY + 200, behavior: 'instant' }));
      await page.waitForTimeout(500);
      const left = await page.locator('#crew').evaluate(el => el.getBoundingClientRect().top);
      await page.goto('about:blank');
      await page.goBack({ waitUntil: 'commit' });
      await page.waitForFunction(left => !document.documentElement.classList.contains('pv-loading')
        && Math.abs(document.querySelector('#crew')?.getBoundingClientRect().top - left) < 12, left);
    }
    assert.deepEqual(errors, []);
    console.log(`PASS plain view at ${width}px: end-to-end loading gate, responsive sections, runner, expedition journal, tracks and forms`);
    await page.close();
  }

  const fallback = await browser.newPage({ reducedMotion: 'reduce' });
  await fallback.route('**/site/page.js', route => route.abort());
  await fallback.route('**/assets/hero-title.webp', route => route.abort());
  await fallback.goto(url.href, { waitUntil: 'domcontentloaded' });
  await fallback.locator('body.pv-fallback #welcome').waitFor();
  await fallback.locator('#register .pv-devfolio-fallback').click({ trial: true });
  assert.equal(await fallback.locator('.pv-letters path').first().evaluate(el => getComputedStyle(el).opacity), '1');
  console.log('PASS landing links, lettering and event details after module and image failures');
  await fallback.close();
} finally {
  await browser.close();
}
