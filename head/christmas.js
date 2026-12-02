(() => {
  'use strict';

  const NS = 'st-christmas';
  const STORAGE_KEY = `${NS}_enabled`;
  const STYLE_ID = `${NS}-style`;
  const SNOW_ID = `${NS}-snow`;
  const BODY_CLASS = 'st-christmas-theme';

  const prefersReducedMotion =
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const saveData = navigator.connection?.saveData === true;
  const isSmallScreen = window.matchMedia?.('(max-width: 640px)').matches;

  /* ---------- preferences ---------- */
  function readPreference() {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      if (v === 'false') return false;
      if (v === 'true') return true;
    } catch {}
    return true; // default ON
  }

  function savePreference(enabled) {
    try {
      localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch {}
  }

  /* ---------- styles (injected once) ---------- */
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      body.${BODY_CLASS} .st-topbar {
        border-bottom-color: rgba(220,38,38,.35);
        box-shadow: inset 0 -3px 0 rgba(21,128,61,.35);
      }
      body.${BODY_CLASS} .st-brand-icon {
        background: linear-gradient(135deg,#dc2626,#15803d) !important;
        box-shadow: 0 4px 12px rgba(21,128,61,.3);
      }
      body.${BODY_CLASS} button,
      body.${BODY_CLASS} .btn {
        border-color: #15803d !important;
        box-shadow: inset 0 -3px 0 rgba(220,38,38,.85);
      }
      body.${BODY_CLASS} button:hover,
      body.${BODY_CLASS} .btn:hover {
        border-color: #dc2626 !important;
        box-shadow: inset 0 -3px 0 rgba(21,128,61,.9);
      }
      body.${BODY_CLASS} .product-card,
      body.${BODY_CLASS} .deal-card,
      body.${BODY_CLASS} .category-card,
      body.${BODY_CLASS} .category-product-card,
      body.${BODY_CLASS} .related-card,
      body.${BODY_CLASS} .st-order-card {
        border: 1px solid rgba(21,128,61,.55) !important;
        border-top: 3px solid #dc2626 !important;
      }
      body.${BODY_CLASS} .st-action-btn:hover,
      body.${BODY_CLASS} .st-account-dropdown-item:hover { color: #15803d; }

      .${NS}-snow {
        position: fixed; inset: 0; z-index: 9997;
        overflow: hidden; pointer-events: none; contain: strict;
      }
      .${NS}-flake {
        position: absolute; top: -10px; left: var(--x);
        width: var(--s); height: var(--s); border-radius: 50%;
        background: #fff; opacity: var(--o);
        will-change: transform;
        animation: ${NS}-fall var(--d) linear var(--delay) infinite;
      }
      @keyframes ${NS}-fall {
        0%   { transform: translate3d(0, -10px, 0); }
        100% { transform: translate3d(var(--drift), 110vh, 0); }
      }
      @media (prefers-reduced-motion: reduce) {
        .${NS}-flake { animation: none !important; display: none; }
      }
    `;
    document.head.appendChild(style);
  }

  /* ---------- snow ---------- */
  function createSnow() {
    if (prefersReducedMotion || saveData) return;
    if (document.getElementById(SNOW_ID)) return;

    const count = isSmallScreen ? 12 : 28;
    const wrap = document.createElement('div');
    wrap.id = SNOW_ID;
    wrap.className = `${NS}-snow`;
    wrap.setAttribute('aria-hidden', 'true');

    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const f = document.createElement('span');
      f.className = `${NS}-flake`;
      f.style.setProperty('--x', `${(Math.random() * 100).toFixed(2)}%`);
      f.style.setProperty('--s', `${(3 + Math.random() * 4).toFixed(2)}px`);
      f.style.setProperty('--o', (0.35 + Math.random() * 0.55).toFixed(2));
      f.style.setProperty('--d', `${(8 + Math.random() * 12).toFixed(2)}s`);
      f.style.setProperty('--delay', `${(Math.random() * -20).toFixed(2)}s`);
      f.style.setProperty('--drift', `${(Math.random() * 40 - 8).toFixed(1)}px`);
      frag.appendChild(f);
    }
    wrap.appendChild(frag);
    document.body.appendChild(wrap);
  }

  function removeSnow() {
    document.getElementById(SNOW_ID)?.remove();
  }

  /* ---------- apply ---------- */
  function syncButtons(enabled) {
    document.querySelectorAll('[data-st-christmas-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(enabled));
      btn.setAttribute(
        'aria-label',
        `${enabled ? 'Turn off' : 'Turn on'} Christmas theme`
      );
      const label = btn.querySelector('[data-st-christmas-label]');
      if (label) label.textContent = `Christmas: ${enabled ? 'On' : 'Off'}`;
    });
  }

  function apply(enabled, { persist = false } = {}) {
    injectStyles();
    document.body?.classList.toggle(BODY_CLASS, enabled);
    enabled ? createSnow() : removeSnow();
    syncButtons(enabled);
    if (persist) savePreference(enabled);
  }

  /* ---------- boot (no FOUC) ---------- */
  function boot() {
    if (!document.body) {
      // Body not yet parsed — retry on next tick
      return setTimeout(boot, 0);
    }
    apply(readPreference(), { persist: false });

    // Delegated toggle
    document.addEventListener(
      'click',
      (e) => {
        const btn = e.target.closest('[data-st-christmas-toggle]');
        if (!btn) return;
        const enabled = !document.body.classList.contains(BODY_CLASS);
        const persist = btn.dataset.stChristmasPersist !== 'false';
        apply(enabled, { persist });
      },
      { passive: true }
    );

    // Keep snow in sync if body class changes externally
    new MutationObserver(() => {
      const on = document.body.classList.contains(BODY_CLASS);
      syncButtons(on);
      on ? createSnow() : removeSnow();
    }).observe(document.body, {
      attributes: true,
      attributeFilter: ['class'],
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();