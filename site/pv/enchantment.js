// Coordinates are fractions of the cover width. The buckle stays attached
// to the short return on the fore-edge as the longer strap unwraps.
const ease = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function enchant(model, light) {
  const count = light ? 9 : 15;
  const shell = document.createElement('div');
  shell.className = 'j-shell';
  shell.setAttribute('aria-hidden', 'true');
  shell.innerHTML = `
    <div class="j-wrap"></div>
    <div class="j-return"><i></i></div>
    ${'<div class="j-link"></div>'.repeat(count)}`;
  model.append(shell);
  const wrap = shell.querySelector('.j-wrap');
  const clasp = shell.querySelector('.j-return');
  const buckle = clasp.firstElementChild;
  const links = [...shell.querySelectorAll('.j-link')];
  const length = .964 / count;
  links.forEach((link, index) => {
    link.style.width = `calc(${100 * length}% + 1px)`;
    link.style.backgroundPositionX = `${-100 * length * index}cqi`;
  });
  if (links.length) links[links.length - 1].classList.add('j-tip');

  let last = -1;
  return progress => {
    const p = Math.min(.54, progress);
    if (last === p) return;
    last = p;
    shell.hidden = p === .54;
    if (shell.hidden) return;

    const release = ease(.12, .23, p);
    const peel = ease(.21, .42, p);
    const tuck = ease(.42, .54, p);
    const swing = ease(.23, .41, p);
    // Walk a strip of constant-length leather from the spine. Its ends
    // flex first so the strap folds around the binding as it comes loose.
    let x = -.012 + .012 * peel + .97 * tuck;
    let z = .009 - .24 * ease(.35, .42, p);
    for (let i = 0; i < count; i++) {
      const u = (i + .5) / count;
      const bend = ease(.79, .95, u) - ease(.21, .05, u);
      const angle = Math.PI * peel + bend * (.74 * Math.sin(Math.PI * peel)
        - .86 * release * (1 - peel));
      links[i].style.transform = `translate3d(${x * 100}cqi,0,${z * 100}cqi) rotateY(${-angle}rad)`;
      x += length * Math.cos(angle);
      z += length * Math.sin(angle);
    }
    buckle.style.transform = `translateZ(${release * 4}cqi) rotateY(${-38 * release}deg) rotateZ(${release * 9}deg)`;
    clasp.style.transform = `translate3d(${-20 * tuck}cqi,0,${1.6 - 26 * ease(.35, .42, p)}cqi) rotateY(${180 * swing}deg)`;
    wrap.style.transform = `translateX(${-6 * tuck}cqi) rotateY(90deg) scaleX(${1 - tuck})`;
  };
}
