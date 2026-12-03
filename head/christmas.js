(() => {
  'use strict';

  const NS = 'st-christmas';
  const STORAGE_KEY = `${NS}_enabled`;
  const STYLE_ID = `${NS}-style`;
  const SNOW_ID = `${NS}-snow`;
  const BODY_CLASS = 'st-christmas-theme';

  const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const saveData = navigator.connection?.saveData === true;
  const isSmallScreen = window.matchMedia?.('(max-width: 640px)').matches;

  /* ---------- Preferences ---------- */
  function readPreference() {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      if (v === 'false') return false;
      if (v === 'true') return true;
    } catch {}
    return true; // Default ON
  }

  function savePreference(enabled) {
    try {
      localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch {}
  }

  /* ---------- Styles (Injected Once) ---------- */
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      /* --- Festive Variables --- */
      body.${BODY_CLASS} {
        --xmas-red: #be123c;
        --xmas-green: #166534;
        --xmas-gold: #fbbf24;
        --xmas-snow: #f0f9ff;
        --xmas-glow: rgba(251, 191, 36, 0.4);
      }

      /* --- Smooth Transitions for Theme Elements --- */
      body.${BODY_CLASS} .st-topbar,
      body.${BODY_CLASS} button,
      body.${BODY_CLASS} .btn,
      body.${BODY_CLASS} .product-card,
      body.${BODY_CLASS} .deal-card,
      body.${BODY_CLASS} .category-card,
      body.${BODY_CLASS} .category-product-card,
      body.${BODY_CLASS} .related-card,
      body.${BODY_CLASS} .st-order-card {
        transition: all 0.4s cubic-bezier(0.4, 0, 0.2, 1) !important;
      }

      /* --- Topbar --- */
      body.${BODY_CLASS} .st-topbar {
        border-bottom: 2px solid var(--xmas-gold) !important;
        box-shadow: 0 4px 20px rgba(190, 18, 60, 0.15) !important;
      }

      /* --- Brand Icon --- */
      body.${BODY_CLASS} .st-brand-icon {
        background: linear-gradient(135deg, var(--xmas-red), var(--xmas-green)) !important;
        box-shadow: 0 4px 15px rgba(22, 101, 52, 0.4) !important;
      }

      /* --- Buttons --- */
      body.${BODY_CLASS} button,
      body.${BODY_CLASS} .btn {
        border-color: var(--xmas-green) !important;
        box-shadow: 0 2px 8px rgba(22, 101, 52, 0.2) !important;
      }
      body.${BODY_CLASS} button:hover,
      body.${BODY_CLASS} .btn:hover {
        border-color: var(--xmas-red) !important;
        background-color: rgba(190, 18, 60, 0.05) !important;
        box-shadow: 0 4px 12px rgba(190, 18, 60, 0.3) !important;
        transform: translateY(-1px);
      }

      /* --- Cards with "Snow Cap" Effect --- */
      body.${BODY_CLASS} .product-card,
      body.${BODY_CLASS} .deal-card,
      body.${BODY_CLASS} .category-card,
      body.${BODY_CLASS} .category-product-card,
      body.${BODY_CLASS} .related-card,
      body.${BODY_CLASS} .st-order-card {
        border: 1px solid rgba(22, 101, 52, 0.3) !important;
        border-top: 5px solid var(--xmas-snow) !important;
        box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 10px 15px -3px rgba(22, 101, 52, 0.1) !important;
        position: relative;
        overflow: hidden;
      }
      /* Subtle festive glow on card hover */
      body.${BODY_CLASS} .product-card:hover,
      body.${BODY_CLASS} .deal-card:hover {
        box-shadow: 0 0 15px var(--xmas-glow) !important;
        border-color: var(--xmas-gold) !important;
      }

      /* --- Toggle Button Styling (Fallback/Enhancement) --- */
      body.${BODY_CLASS} [data-st-christmas-toggle] {
        background: linear-gradient(to right, var(--xmas-green), var(--xmas-red)) !important;
        color: white !important;
        border: none !important;
        border-radius: 9999px !important;
        padding: 8px 16px !important;
        font-weight: 600 !important;
        display: inline-flex !important;
        align-items: center !important;
        gap: 6px !important;
        box-shadow: 0 4px 12px rgba(190, 18, 60, 0.3) !important;
        cursor: pointer !important;
      }
      body.${BODY_CLASS} [data-st-christmas-toggle]:hover {
        transform: scale(1.05) !important;
        box-shadow: 0 6px 16px rgba(190, 18, 60, 0.4) !important;
      }
      body.${BODY_CLASS} [data-st-christmas-toggle][aria-pressed="false"] {
        background: #e2e8f0 !important;
        color: #475569 !important;
        box-shadow: none !important;
      }

      /* --- Snow Container --- */
      .${NS}-snow {
        position: fixed; inset: 0; z-index: 9997;
        overflow: hidden; pointer-events: none; contain: strict;
      }

      /* --- Snowflakes --- */
      .${NS}-flake {
        position: absolute; top: -20px; left: var(--x);
        color: #fff;
        font-size: var(--s);
        opacity: var(--o);
        text-shadow: 0 0 4px rgba(255, 255, 255, 0.8);
        will-change: transform;
        animation: ${NS}-fall var(--d) linear var(--delay) infinite;
      }

      @keyframes ${NS}-fall {
        0%   { transform: translate3d(0, 0, 0) rotate(0deg); }
        100% { transform: translate3d(var(--drift), 110vh, 0) rotate(360deg); }
      }

      @media (prefers-reduced-motion: reduce) {
        .${NS}-flake { animation: none !important; display: none !important; }
      }
    `;
    document.head.appendChild(style);
  }

  /* ---------- Snow Effect ---------- */
  function createSnow() {
    if (prefersReducedMotion || saveData) return;
    if (document.getElementById(SNOW_ID)) return;

    const count = isSmallScreen ? 15 : 35; // Slightly more for better coverage
    const wrap = document.createElement('div');
    wrap.id = SNOW_ID;
    wrap.className = `${NS}-snow`;
    wrap.setAttribute('aria-hidden', 'true');

    const flakes = ['❄', '❅', '❆', '•'];
    const frag = document.createDocumentFragment();

    for (let i = 0; i < count; i++) {
      const f = document.createElement('span');
      f.className = `${NS}-flake`;
      f.textContent = flakes[Math.floor(Math.random() * flakes.length)];
      
      f.style.setProperty('--x', `${(Math.random() * 100).toFixed(2)}%`);
      f.style.setProperty('--s', `${(0.8 + Math.random() * 1.2).toFixed(1)}rem`); // Varied font size
      f.style.setProperty('--o', (0.4 + Math.random() * 0.6).toFixed(2));
      f.style.setProperty('--d', `${(10 + Math.random() * 15).toFixed(2)}s`); // Slower, more graceful fall
      f.style.setProperty('--delay', `${(Math.random() * -25).toFixed(2)}s`);
      f.style.setProperty('--drift', `${(Math.random() * 60 - 30).toFixed(1)}px`); // Wider sway
      
      frag.appendChild(f);
    }
    wrap.appendChild(frag);
    document.body.appendChild(wrap);
  }

  function removeSnow() {
    document.getElementById(SNOW_ID)?.remove();
  }

  /* ---------- Apply Theme ---------- */
  function syncButtons(enabled) {
    document.querySelectorAll('[data-st-christmas-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(enabled));
      btn.setAttribute('aria-label', `${enabled ? 'Disable' : 'Enable'} Christmas theme`);
      const label = btn.querySelector('[data-st-christmas-label]');
      if (label) {
        label.textContent = enabled ? '🎄 Christmas: On' : '☃️ Christmas: Off';
      } else if (!btn.querySelector('svg') && !btn.innerHTML.includes('🎄')) {
        // Fallback text if no label element exists
        btn.textContent = enabled ? '🎄 Christmas: On' : '☃️ Christmas: Off';
      }
    });
  }

  function apply(enabled, { persist = false } = {}) {
    injectStyles();
    document.body?.classList.toggle(BODY_CLASS, enabled);
    
    if (enabled) {
      createSnow();
    } else {
      removeSnow();
    }
    
    syncButtons(enabled);
    if (persist) savePreference(enabled);
  }

  /* ---------- Boot (No FOUC) ---------- */
  function boot() {
    if (!document.body) {
      return setTimeout(boot, 0);
    }
    
    apply(readPreference(), { persist: false });

    // Delegated toggle click handler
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

    // Keep snow/UI in sync if body class changes externally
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