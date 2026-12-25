// Registration handler and achievement integration for both Main Website and 3D World.
import { showAchievement, preloadAchievement } from './achievement.js';

export const DEVFOLIO_PORTAL_URL = 'https://peakhacks-2027.devfolio.co/';
let initialized = false;

export function getRegistrationSource(form) {
  if (form?.dataset.registrationSource === '3d' || form?.dataset.registrationSource === 'website') {
    return form.dataset.registrationSource;
  }
  if (form?.closest('#pv, #pvPanelReg')) return 'website';
  if (form?.closest('#panel[data-station="register"]')) return '3d';
  return document.body.classList.contains('plain') || document.body.classList.contains('pv-on')
    ? 'website'
    : '3d';
}

function getStatusElement(form) {
  let status = form.querySelector('.signup-status');
  if (!status) {
    status = document.createElement('p');
    status.className = 'signup-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.hidden = true;
    form.append(status);
  }
  return status;
}

function setStatus(form, message, kind = '') {
  if (!form) return;
  const status = getStatusElement(form);
  status.classList.remove('is-success', 'is-error');
  if (!message) {
    status.textContent = '';
    status.hidden = true;
    return;
  }
  if (kind) status.classList.add(`is-${kind}`);
  status.textContent = message;
  status.hidden = false;
}

function redirectToDevfolio(form, url = DEVFOLIO_PORTAL_URL) {
  // With the 'noopener' feature window.open() always returns null, which looks
  // the same as a blocked popup. Open first, then cut the link back.
  const opened = window.open(url, '_blank');
  if (!opened) {
    location.assign(url);
    return;
  }
  opened.opener = null;
  const status = form ? getStatusElement(form) : null;
  if (status) {
    status.replaceChildren(
      document.createTextNode('Continue on '),
      Object.assign(document.createElement('a'), {
        href: url,
        target: '_blank',
        rel: 'noopener',
        textContent: 'Devfolio ↗',
      }),
      document.createTextNode(' to complete your PeakHacks application.'),
    );
  }
}

export function handleRegistrationSuccess(formOrSource, options = {}) {
  const form = formOrSource instanceof HTMLFormElement ? formOrSource : null;
  const source = typeof formOrSource === 'string'
    ? formOrSource
    : getRegistrationSource(form);

  const toast = showAchievement(source, options);

  if (form) {
    if (options.reset !== false) form.reset();
    setStatus(
      form,
      options.message || 'Opening PeakHacks on Devfolio…',
      'success',
    );
  }

  return toast;
}

// Placeholder submitter until Supabase / API integration is connected.
// Return `{ ok: false, error }` or throw an Error to abort without triggering achievements.
async function defaultSubmitRegistration(payload, form) {
  if (typeof window.__peakhacksSubmitRegistration === 'function') {
    return window.__peakhacksSubmitRegistration(payload, form);
  }
  return { ok: true, payload };
}

function validateSignupForm(form) {
  const teamNameInput = form.elements.teamName;
  if (teamNameInput) {
    teamNameInput.setCustomValidity('');
    if (teamNameInput.value && !teamNameInput.value.trim()) {
      teamNameInput.setCustomValidity('Please enter a valid team name.');
    }
  }
  if (!form.checkValidity()) {
    form.reportValidity();
    return false;
  }
  return true;
}

export function initRegistration() {
  if (initialized) return;
  initialized = true;

  // Clear custom whitespace validity messages as the user edits.
  document.addEventListener('input', e => {
    const input = e.target;
    if (input?.matches?.('form.signup:not(.pv-msg) input[name="teamName"]')) {
      input.setCustomValidity('');
    }
  });

  // Lazily preload only the active mode's achievement banner when the user interacts with the form.
  const warmUp = e => {
    const form = e.target?.closest?.('form.signup:not(.pv-msg)');
    if (!form) return;
    preloadAchievement(getRegistrationSource(form));
  };
  document.addEventListener('focusin', warmUp);
  if (!matchMedia('(hover: none)').matches) {
    document.addEventListener('pointerenter', warmUp, true);
  }

  document.addEventListener('submit', async e => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || !form.matches('form.signup:not(.pv-msg)')) return;

    e.preventDefault();

    // External handlers (e.g. direct Supabase listeners) can opt out and invoke handleRegistrationSuccess directly.
    if (form.dataset.externalSubmit === 'true') return;

    setStatus(form, '');
    if (!validateSignupForm(form)) return;
    if (form.dataset.submitting === 'true') return;

    const source = getRegistrationSource(form);
    const submitBtn = form.querySelector('button[type="submit"]');
    const fd = new FormData(form);
    const payload = {
      teamName: String(fd.get('teamName') || '').trim(),
      leaderEmail: String(fd.get('leaderEmail') || '').trim(),
      teamSize: Number(fd.get('teamSize')),
      track: String(fd.get('Track') || ''),
      projectNotes: String(fd.get('projectNotes') || '').trim(),
      source,
    };

    form.dataset.submitting = 'true';
    if (submitBtn) submitBtn.disabled = true;

    try {
      if (typeof window.__peakhacksSubmitRegistration === 'function') {
        const result = await defaultSubmitRegistration(payload, form);
        if (result === false || result?.ok === false || result?.error) {
          const errMsg = result?.error?.message || result?.message || 'Registration failed. Please check your details and try again.';
          setStatus(form, errMsg, 'error');
          return;
        }
        handleRegistrationSuccess(form, result || {});
        if (result?.redirect !== false) redirectToDevfolio(form, result?.redirectUrl || DEVFOLIO_PORTAL_URL);
      } else {
        handleRegistrationSuccess(form);
        redirectToDevfolio(form);
      }
    } catch (err) {
      setStatus(form, err?.message || 'Registration failed. Please try again.', 'error');
    } finally {
      delete form.dataset.submitting;
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  document.addEventListener('peakhacks:registration-success', e => {
    const target = e.detail?.form || e.detail?.source || getRegistrationSource(null);
    handleRegistrationSuccess(target, e.detail || {});
  });

  window.__peakhacksRegister = {
    onSuccess: handleRegistrationSuccess,
    getSource: getRegistrationSource,
    showAchievement,
    preloadAchievement,
  };
}
