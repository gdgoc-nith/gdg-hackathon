import * as THREE from 'three';

// This module is imported only by the 3D app branch; the 2D registration page is untouched.
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('./register-portal-3d.css', import.meta.url).href;
document.head.append(styles);

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let sceneState = null;
let boundPanel = null;

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.z += sin(uv.x * 3.14159265) * sin(uv.y * 3.14159265) * 0.12;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uPulse;
  varying vec2 vUv;
  void main() {
    vec2 p = vec2((vUv.x - .5) * 1.45, vUv.y - .5);
    float a = atan(p.y, p.x);
    float t = uTime * .48;
    float d = sin(a * 3.0 - t) * .022 + sin(p.y * 20.0 - t * 1.7) * .012;
    vec2 q = p + vec2(cos(a + t), sin(a * 2.0 - t * .7)) * d;
    float r = length(q);
    float angle = atan(q.y, q.x);

    // Tune ring speed with the uTime multiplier; each ring expands, fades, and cycles.
    float phase1 = fract(uTime * .12);
    float phase2 = fract(uTime * .12 + .34);
    float phase3 = fract(uTime * .12 + .68);
    float ring1 = exp(-pow((r - (.06 + phase1 * .55 + sin(angle * 2.0 - t) * .012)) * 68.0, 2.0)) * (1.0 - phase1);
    float ring2 = exp(-pow((r - (.06 + phase2 * .55 + sin(angle * 3.0 + t) * .012)) * 64.0, 2.0)) * (1.0 - phase2);
    float ring3 = exp(-pow((r - (.06 + phase3 * .55 + cos(angle * 2.0 - t) * .012)) * 60.0, 2.0)) * (1.0 - phase3);
    float currents = pow(max(0.0, sin(angle * 7.0 - r * 25.0 + t * 3.0)), 9.0);
    float filaments = pow(max(0.0, sin(angle * 11.0 + r * 33.0 - t * 2.0)), 14.0);
    float edge = 1.0 - smoothstep(.56, .8, length(p));

    // Portal palette: deep purple #3b0764, violet #7e22ce, magenta #c026d3, pink #e879f9.
    vec3 deep = vec3(.231, .027, .392);
    vec3 violet = vec3(.494, .133, .808);
    vec3 magenta = vec3(.753, .149, .827);
    vec3 pink = vec3(.910, .475, .976);
    vec3 color = mix(deep, violet, .35 + .3 * sin(angle * 3.0 + r * 14.0 - t));
    color = mix(color, magenta, clamp(ring1 * .55 + ring2 * .72 + ring3 * .58 + currents * .4, 0.0, .95));
    color = mix(color, pink, clamp(filaments * .9 + (ring1 + ring2 + ring3) * .26, 0.0, .96));
    float glow = ring1 * .85 + ring2 * .92 + ring3 * .8 + currents * .4 + filaments * .7 + uPulse * .45;
    gl_FragColor = vec4(color * (.76 + glow * .75 + uPulse * .24), edge * (.8 + min(glow, .3)));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function template() {
  return `
    <div class="portal-register-shell">
      <div class="portal-register-scene" aria-hidden="true"><canvas class="portal-register-canvas"></canvas><span class="portal-register-tag"><i></i> PORTAL STABLE</span></div>
      <section class="portal-register-card" aria-labelledby="portal-register-title">
        <div class="portal-register-topline"><span>PEAKHACKS · TEAM REGISTRATION</span><span>◆ PORTAL GATE</span></div>
        <div class="portal-register-heading"><p class="portal-register-eyebrow">REGISTER YOUR TEAM</p><h3 id="portal-register-title">Enter the portal</h3><p>Submit your team details to join PeakHacks.</p></div>
        <form class="portal-register-form" aria-label="PeakHacks team registration" novalidate>
          <div class="portal-team-fields">
            <div class="portal-team-grid">
              <label class="portal-field"><span>Team name</span><input name="teamName" maxlength="80" placeholder="Your team name" required aria-describedby="portal-team-error"><small id="portal-team-error" class="portal-error" aria-live="polite"></small></label>
              <label class="portal-field"><span>Team size</span><input name="teamSize" type="number" min="2" max="4" value="4" required aria-describedby="portal-size-error"><small id="portal-size-error" class="portal-error" aria-live="polite"></small></label>
              <label class="portal-field"><span>Team leader email</span><input name="leaderEmail" type="email" autocomplete="email" maxlength="120" placeholder="you@example.com" required aria-describedby="portal-email-error"><small id="portal-email-error" class="portal-error" aria-live="polite"></small></label>
              <label class="portal-field"><span>Track</span><select name="track" required aria-describedby="portal-track-error"><option value="" disabled selected>Select a track</option><option>Autonomous AI &amp; Agents</option><option>Decentralized Systems</option><option>Interactive 3D &amp; Spatial Web</option><option>Open Innovation</option></select><small id="portal-track-error" class="portal-error" aria-live="polite"></small></label>
              <label class="portal-field portal-notes-field"><span>Project idea <em>optional</em></span><textarea name="projectNotes" rows="2" maxlength="500" placeholder="Brief idea or technology stack"></textarea></label>
            </div>
          </div>
          <p class="portal-form-feedback" role="status" aria-live="polite"></p>
          <button class="portal-register-submit" type="submit"><span data-submit-label>Submit team registration</span><i aria-hidden="true">↗</i></button>
        </form>
        <p class="portal-register-foot">The next adventure starts with your team.</p>
      </section>
    </div>`;
}

function buildScene(canvas, stage) {
  const bounds = stage.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return null;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch (error) {
    console.warn('Portal scene could not start:', error);
    stage.classList.add('portal-register-fallback');
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, bounds.width / bounds.height, .1, 30);
  camera.position.set(0, 0, 8.4);
  scene.add(new THREE.AmbientLight(0x9c7bae, 1.15));
  const glow = new THREE.PointLight(0xc026d3, 12, 10); glow.position.set(-1, 1.3, 2.2); scene.add(glow);
  const fill = new THREE.PointLight(0x7e22ce, 8, 9); fill.position.set(2, -1.2, 1.6); scene.add(fill);

  const portal = new THREE.Group();
  const block = .43, width = 2.75, height = 4.5, framePositions = [];
  for (let x = -3; x <= 3; x += 1) {
    const px = x * block;
    framePositions.push([px, height / 2 - block / 2], [px, -height / 2 + block / 2]);
  }
  for (let y = -4; y <= 4; y += 1) {
    const py = y * block;
    framePositions.push([-width / 2 + block / 2, py], [width / 2 - block / 2, py]);
  }
  const frameGeometry = new THREE.BoxGeometry(block * .96, block * .96, .4);
  const frameMaterial = new THREE.MeshStandardMaterial({ color: '#211b2b', metalness: .38, roughness: .55, emissive: '#180d23', emissiveIntensity: .38 });
  const frame = new THREE.InstancedMesh(frameGeometry, frameMaterial, framePositions.length);
  const dummy = new THREE.Object3D();
  framePositions.forEach(([x, y], index) => {
    dummy.position.set(x, y, 0); dummy.rotation.z = index % 4 === 0 ? .012 : 0; dummy.updateMatrix(); frame.setMatrixAt(index, dummy.matrix);
    frame.setColorAt(index, new THREE.Color(index % 3 === 0 ? '#2a2334' : '#191521'));
  });
  frame.instanceMatrix.needsUpdate = true;
  portal.add(frame);

  const uniforms = { uTime: { value: 0 }, uPulse: { value: 0 } };
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(2.28, 4.04, 24, 40),
    new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  );
  surface.position.z = -.22;
  portal.add(surface);
  scene.add(portal);

  // Tune the ember amount here; one Points draw call keeps the particle field light.
  const emberCount = 54;
  const emberPositions = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i += 1) {
    emberPositions[i * 3] = (Math.random() - .5) * 3.4;
    emberPositions[i * 3 + 1] = (Math.random() - .5) * 5.5;
    emberPositions[i * 3 + 2] = (Math.random() - .5) * 1.2;
  }
  const emberGeometry = new THREE.BufferGeometry();
  emberGeometry.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
  const embers = new THREE.Points(emberGeometry, new THREE.PointsMaterial({ color: '#e879f9', size: .045, transparent: true, opacity: .68, depthWrite: false }));
  embers.frustumCulled = false;
  scene.add(embers);

  const pointer = new THREE.Vector2(), target = new THREE.Vector2();
  let visible = false, raf = 0, pulse = 0, pulseTarget = 0, previous = performance.now(), time = 0;
  const onMove = event => {
    const rect = stage.getBoundingClientRect();
    target.set(((event.clientX - rect.left) / rect.width - .5) * 2, -((event.clientY - rect.top) / rect.height - .5) * 2);
  };
  const onLeave = () => target.set(0, 0);
  stage.addEventListener('pointermove', onMove, { passive: true });
  stage.addEventListener('pointerleave', onLeave, { passive: true });

  const resize = new ResizeObserver(entries => {
    const rect = entries[0]?.contentRect;
    if (!rect?.width || !rect?.height) return;
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
    portal.position.x = rect.width > 900 ? -1.0 : 0;
    renderer.setSize(rect.width, rect.height, false);
    renderer.render(scene, camera);
  });
  resize.observe(stage);
  const intersection = new IntersectionObserver(entries => {
    visible = Boolean(entries[0]?.isIntersecting);
    if (visible && !reducedMotion.matches) animate();
    else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (visible && reducedMotion.matches) renderer.render(scene, camera);
  }, { threshold: .01 });
  intersection.observe(stage);

  function animate() {
    if (!visible || reducedMotion.matches || raf) return;
    raf = requestAnimationFrame(function frame(now) {
      raf = 0;
      if (!visible || reducedMotion.matches) return;
      const dt = Math.min((now - previous) / 1000, .05);
      previous = now; time += dt;
      pointer.lerp(target, 1 - Math.exp(-dt * 3.5));
      portal.rotation.y += (pointer.x * .065 - portal.rotation.y) * Math.min(1, dt * 3);
      portal.rotation.x += (-pointer.y * .04 - portal.rotation.x) * Math.min(1, dt * 3);
      pulse += (pulseTarget - pulse) * Math.min(1, dt * 4);
      uniforms.uTime.value = time;
      uniforms.uPulse.value = pulse;
      for (let i = 0; i < emberCount; i += 1) {
        let y = emberGeometry.attributes.position.getY(i) + dt * (.18 + (i % 5) * .035);
        if (y > 2.85) y -= 5.7;
        emberGeometry.attributes.position.setY(i, y);
      }
      emberGeometry.attributes.position.needsUpdate = true;
      renderer.render(scene, camera);
      if (visible && !reducedMotion.matches) raf = requestAnimationFrame(frame);
    });
  }

  const onMotionChange = () => {
    if (reducedMotion.matches) { if (raf) cancelAnimationFrame(raf); raf = 0; if (visible) renderer.render(scene, camera); }
    else if (visible) { previous = performance.now(); animate(); }
  };
  reducedMotion.addEventListener('change', onMotionChange);
  const onFocus = () => { pulseTarget = 1; };
  const onBlur = () => { pulseTarget = 0; };
  const form = stage.parentElement.querySelector('.portal-register-form');
  form.addEventListener('focusin', onFocus);
  form.addEventListener('focusout', onBlur);
  form.addEventListener('submit', onFocus);

  return {
    renderer, scene, resize, intersection, onMotionChange, stage, onMove, onLeave, form, onFocus, onBlur,
    setAnimationPulse: value => { pulseTarget = value; },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
      form.removeEventListener('focusin', onFocus);
      form.removeEventListener('focusout', onBlur);
      form.removeEventListener('submit', onFocus);
      reducedMotion.removeEventListener('change', onMotionChange);
      resize.disconnect(); intersection.disconnect();
      scene.traverse(object => {
        object.geometry?.dispose();
        if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
        else object.material?.dispose();
      });
      renderer.dispose();
    },
  };
}

function bindForm(form) {
  const feedback = form.querySelector('.portal-form-feedback');
  const button = form.querySelector('.portal-register-submit');
  form.addEventListener('input', event => {
    if (!event.target.matches('input,select,textarea')) return;
    const id = event.target.getAttribute('aria-describedby');
    if (id) form.querySelector(`#${id}`).textContent = '';
    event.target.setAttribute('aria-invalid', 'false');
    feedback.textContent = ''; feedback.dataset.state = '';
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    const data = Object.fromEntries(new FormData(form));
    const checks = {
      teamName: value => !value?.trim() ? 'Enter a team name.' : '',
      teamSize: value => Number(value) < 2 || Number(value) > 4 ? 'Team size must be 2–4.' : '',
      leaderEmail: value => !value?.trim() ? 'Enter the team leader email.' : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? 'Enter a valid email address.' : '',
      track: value => !value ? 'Choose a track.' : '',
    };
    let invalid = null;
    form.querySelectorAll('input,select').forEach(input => {
      if (input.disabled || input.name === 'projectNotes') return;
      const message = checks[input.name]?.(data[input.name], data) || '';
      const error = input.getAttribute('aria-describedby') && form.querySelector(`#${input.getAttribute('aria-describedby')}`);
      if (error) error.textContent = message;
      input.setAttribute('aria-invalid', String(Boolean(message)));
      if (message && !invalid) invalid = input;
    });
    if (invalid) { invalid.focus(); return; }
    const scene = sceneState;
    scene?.setAnimationPulse(1);
    button.disabled = true;
    const label = button.querySelector('[data-submit-label]');
    const arrow = button.querySelector('i');
    label.textContent = 'Submitting team registration…';
    arrow.className = 'portal-spinner'; arrow.textContent = '';
    // Local demo response only. Connect this handler to the event registration API.
    await new Promise(resolve => setTimeout(resolve, 700));
    button.disabled = false;
    label.textContent = 'Submit team registration';
    arrow.className = ''; arrow.textContent = '↗';
    feedback.textContent = `Team “${data.teamName.trim()}” is ready for registration.`;
    feedback.dataset.state = 'success';
    setTimeout(() => scene?.setAnimationPulse(0), 900);
  });
}

function mountRegister() {
  const panel = document.querySelector('#panel[data-station="register"]');
  const body = panel?.querySelector('.body.page');
  if (!panel || !body) return;
  if (body.querySelector('.portal-register-shell')) return;
  disposeScene();
  body.innerHTML = template();
  boundPanel = panel;
  bindForm(body.querySelector('.portal-register-form'));
  const canvas = body.querySelector('.portal-register-canvas');
  const stage = canvas.closest('.portal-register-scene');
  sceneState = buildScene(canvas, stage);
  panel.addEventListener('close', onPanelClose, { once: true });
}

function onPanelClose() { disposeScene(); boundPanel = null; }
function disposeScene() {
  sceneState?.dispose();
  sceneState = null;
}

const observer = new MutationObserver(() => {
  const panel = document.querySelector('#panel');
  if (panel?.dataset.station === 'register' && panel.open) mountRegister();
  else if (sceneState && (!sceneState.stage.isConnected || !panel?.open || panel.dataset.station !== 'register')) {
    disposeScene(); boundPanel = null;
  }
});
observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-station', 'open'] });
window.addEventListener('pagehide', () => { observer.disconnect(); disposeScene(); }, { once: true });
