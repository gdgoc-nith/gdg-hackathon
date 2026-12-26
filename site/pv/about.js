import { REST, aboutEntrance } from './signals.js';

export function initAbout(root) {
  const section = root.querySelector('#about');
  const grid = section.querySelector('.pv-about-grid');
  const panel = section.querySelector('.pv-about-panel');
  const desktop = matchMedia('(min-width: 900px) and (min-height: 560px) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)');
  function watch() {
    if (desktop.matches) return loadEntrance().catch(err => console.warn('About scroll entrance:', err));
  }
  desktop.addEventListener('change', watch);
  return watch();

  async function loadEntrance() {
    desktop.removeEventListener('change', watch);
    const { gsap, ScrollTrigger } = await import('../../vendor/gsap/gsap-scroll-trigger.min.js');
    gsap.registerPlugin(ScrollTrigger);

    gsap.matchMedia().add(desktop.media, () => {
      const entrance = gsap.timeline({
        scrollTrigger: {
          trigger: grid,
          start: 'top 98%',
          end: 'top 30%',
          scrub: true,
        },
      });

      // Keep the slot stationary. Its measured bottom edge anchors the WebGL
      // runner, while the mountain and the snow shelf move at different depths.
      entrance.from(section.querySelector('.pv-about-range'), {
        yPercent: -10, opacity: 0.45, duration: 1, ease: 'sine.out',
      }, 0).from(section.querySelector('.pv-about-ledge'), {
        y: 54, scale: 0.75, opacity: 0, duration: 0.47, ease: 'power2.out',
      }, 0.31);

      // Square the panel up before the last details come into view.
      entrance.fromTo(panel, {
        xPercent: -68, y: 68, z: -400, rotationY: -48, rotationX: 14, rotationZ: -6,
        scale: 0.8, opacity: 0, transformPerspective: 1100,
      }, {
        xPercent: 0, y: 0, z: 0, rotationY: 0, rotationX: 0, rotationZ: 0,
        scale: 1, opacity: 1, duration: 0.78, ease: 'power1.out',
      }, 0.03).set(panel, { transformPerspective: 0 }, 0.81);

      entrance.from(panel.querySelectorAll('.pv-kicker, .pv-h, .pv-body, .pv-facts, .pv-about-note'), {
        y: 18, opacity: 0, duration: 0.34, stagger: 0.10, ease: 'power2.out',
      }, 0.15);

      // Arc across the scene, greet the visitor, then land on the shelf.
      entrance.fromTo(aboutEntrance, {
        x: 1.1, y: 0.26, z: -6, yaw: -0.9, roll: -0.16, scale: 0.84, wave: 0,
      }, {
        x: 0.08, y: -0.13, z: -0.45, yaw: 0.22, roll: 0.05, scale: 1, wave: 1,
        duration: 0.5, ease: 'power2.out',
      }, 0.02).to(aboutEntrance, {
        x: 0, y: 0, z: 0, yaw: 0.08, roll: 0, scale: 0.975, wave: 0.85,
        duration: 0.26, ease: 'sine.in',
      }, 0.52).to(aboutEntrance, { ...REST, duration: 0.22, ease: 'sine.inOut' }, 0.78);

      return () => Object.assign(aboutEntrance, REST);
    });
  }
}
