(() => {
  'use strict';

  const { api } = globalThis.JustTube;

  // The review link goes to the store this copy came from.
  if (api.runtime.getURL('').startsWith('moz-extension:')) {
    document.getElementById('review-link').href = 'https://addons.mozilla.org/firefox/addon/justtube-for-youtube/reviews/';
  }

  // Opened from the settings button in YouTube's top bar. Matches YouTube's
  // light/dark mode and tells the page how big the panel is.
  const params = new URLSearchParams(location.search);
  const embedded = params.has('embedded') && window.parent !== window;
  const forcedTheme = params.get('theme');
  if (forcedTheme === 'light' || forcedTheme === 'dark') document.documentElement.dataset.theme = forcedTheme;

  function tellPage(msg) {
    if (embedded) window.parent.postMessage({ justtube: 'panel', ...msg }, 'https://www.youtube.com');
  }

  if (embedded) {
    document.documentElement.classList.add('embedded');
    // Reports the size every frame, so the panel grows with the side column.
    new ResizeObserver(() => {
      const r = document.body.getBoundingClientRect();
      tellPage({ height: Math.ceil(r.height), width: Math.ceil(r.width) });
    }).observe(document.body);
  }

  // First open after installing: a note that more settings are in All
  // settings (background.js sets showSettingsHint). After an update with new
  // settings that haven't been looked at yet (whatsNewSeen, set on the
  // settings page), it says so instead. Got it or All settings removes it for
  // good.
  const { WHATS_NEW } = globalThis.JustTube;
  const hint = document.getElementById('settings-hint');
  function closeHint() {
    hint.hidden = true;
    api.storage.local.remove('showSettingsHint').catch(() => {});
    api.storage.local.set({ whatsNewHint: WHATS_NEW }).catch(() => {});
  }
  api.storage.local.get(['showSettingsHint', 'whatsNewSeen', 'whatsNewHint']).then((s) => {
    const updated = s.whatsNewSeen !== WHATS_NEW && s.whatsNewHint !== WHATS_NEW;
    if (!s.showSettingsHint && updated) {
      document.getElementById('settings-hint-text').textContent = 'New settings are in All settings.';
    }
    hint.hidden = !s.showSettingsHint && !updated;
  }, () => {});
  document.getElementById('settings-hint-close').addEventListener('click', closeHint);

  // Closes only once the settings tab is open: Firefox drops the request if
  // the menu goes away first.
  document.getElementById('open-options').addEventListener('click', async () => {
    if (!hint.hidden) closeHint();
    try {
      await api.runtime.sendMessage({ type: 'jt:open-options' });
    } catch {
      try {
        await api.runtime.openOptionsPage();
      } catch {
        await api.tabs?.create({ url: api.runtime.getURL('options/options.html') });
      }
    }
    if (embedded) tellPage({ close: true });
    else window.close();
  });

  globalThis.JustTubeUI.bindControls();

  // Hide parts of YouTube: opens the map in a column beside the menu.
  const toggle = document.querySelector('.hide-parts-toggle');
  const inner = document.querySelector('.hide-parts-inner');
  const count = document.getElementById('hide-parts-count');
  const mapRoot = document.querySelector('[data-focus-map]');
  mapRoot.addEventListener('fmap-change', (e) => {
    count.dataset.n = String(e.detail);
    count.textContent = e.detail ? `${e.detail} hidden` : 'None hidden';
  });
  globalThis.JustTubeFocusMap.mount(mapRoot);
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('popup-open', open);
    inner.inert = !open;
  });
})();
