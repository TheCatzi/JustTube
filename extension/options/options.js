(() => {
  'use strict';

  const { api, load, replaceAll, reset } = globalThis.JustTube;
  const $ = (id) => document.getElementById(id);

  $('version').textContent = `JustTube v${api.runtime.getManifest().version}`;
  // The review link goes to the store this copy came from.
  if (api.runtime.getURL('').startsWith('moz-extension:')) {
    $('review-link').href = 'https://addons.mozilla.org/firefox/addon/justtube-for-youtube/reviews/';
  }
  globalThis.JustTubeUI.bindControls();
  for (const el of document.querySelectorAll('[data-focus-map]')) globalThis.JustTubeFocusMap.mount(el);

  // ---- Side nav: jumps to a section and highlights the one in view ----

  const sections = [...document.querySelectorAll('.section')];
  const navItems = [...document.querySelectorAll('.nav-item[data-section]')];

  function setActive(id) {
    for (const a of navItems) {
      if (a.dataset.section === id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
  }

  /** The section at the top of the screen. */
  function current() {
    const line = $('search-form').getBoundingClientRect().bottom + 40;
    const visible = sections.filter((s) => !s.hidden);
    if (!visible.length) return null;
    // At the bottom of the page, the last section is picked.
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) return visible.at(-1).id;
    let id = visible[0].id;
    for (const s of visible) if (s.getBoundingClientRect().top <= line) id = s.id;
    return id;
  }

  let ticking = false;
  addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        setActive(current());
      });
    },
    { passive: true },
  );

  for (const a of navItems) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const target = $(a.dataset.section);
      if (!target || target.hidden) return;
      const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
      setActive(a.dataset.section);
      history.replaceState(null, '', `#${a.dataset.section}`);
    });
  }

  setActive(location.hash.slice(1) || sections[0].id);

  // ---- Search ----

  const input = $('search');
  const clear = $('search-clear');
  const fields = [...document.querySelectorAll('.field')];

  // Each label's original text, so highlights can be removed.
  const texts = new Map();
  for (const f of fields) {
    for (const el of f.querySelectorAll('.row-label, .row-desc')) texts.set(el, el.textContent);
  }

  function highlight(el, words) {
    const text = texts.get(el);
    el.textContent = '';
    if (!words.length) {
      el.textContent = text;
      return;
    }
    const lower = text.toLowerCase();
    // Highlights every word that matches.
    const marks = [];
    for (const w of words) {
      for (let i = lower.indexOf(w); i !== -1; i = lower.indexOf(w, i + w.length)) marks.push([i, i + w.length]);
    }
    marks.sort((a, b) => a[0] - b[0]);
    let pos = 0;
    for (const [start, end] of marks) {
      if (end <= pos) continue;
      const from = Math.max(start, pos);
      if (from > pos) el.append(text.slice(pos, from));
      const m = document.createElement('mark');
      m.textContent = text.slice(from, end);
      el.append(m);
      pos = end;
    }
    el.append(text.slice(pos));
  }

  function search() {
    const query = input.value.trim().toLowerCase();
    const words = query.split(/\s+/).filter(Boolean);
    clear.hidden = !input.value;
    document.body.classList.toggle('searching', words.length > 0);

    for (const f of fields) {
      const hay = `${f.textContent} ${f.dataset.keywords ?? ''}`.toLowerCase();
      f.hidden = !words.every((w) => hay.includes(w));
      for (const el of f.querySelectorAll('.row-label, .row-desc')) highlight(el, f.hidden ? [] : words);
    }

    let any = false;
    for (const s of sections) {
      s.hidden = !s.querySelector('.field:not([hidden])');
      any ||= !s.hidden;
      const nav = navItems.find((a) => a.dataset.section === s.id);
      nav?.classList.toggle('nav-empty', s.hidden);
    }
    $('no-results').hidden = any;
    $('no-results-query').textContent = input.value.trim();
    if (words.length) scrollTo({ top: 0 });
    setActive(current());
  }

  input.addEventListener('input', search);
  $('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    input.focus();
  });
  clear.addEventListener('click', () => {
    input.value = '';
    search();
    input.focus();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (input.value) {
      input.value = '';
      search();
    } else {
      input.blur();
    }
  });

  // "/" goes to the search box, like on YouTube.
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t instanceof HTMLElement && (t.isContentEditable || t.matches('input:not([type="checkbox"]), textarea, select'))) return;
    e.preventDefault();
    input.focus();
    input.select();
  });

  // ---- New in this update ----
  // Settings added since the last public update, by section. Shown at the top
  // with a "New" tag on each, until Got it (storage.local whatsNewSeen).

  const NEW_SETTINGS = [
    ['layout', ['dimLevel']],
    ['appearance', ['corners', 'titleSize', 'font', 'textSize']],
    ['player', ['speed', 'floatPlayer', 'liveChat', 'openDescription', 'newestComments', 'showDislikes', 'hoverSidebars', 'panelSize']],
    ['cleanup', ['hideAi', 'hideFeedChips', 'quietSidebar', 'hideKeyHints', 'focusMap']],
  ];
  const { WHATS_NEW } = globalThis.JustTube;
  const fieldFor = (key) =>
    (key === 'focusMap' ? document.querySelector('[data-focus-map]') : document.querySelector(`[data-setting="${key}"]`))?.closest('.field');

  function goTo(field) {
    if (input.value) {
      input.value = '';
      search();
    }
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    field.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
    field.classList.remove('flash');
    void field.offsetWidth;
    field.classList.add('flash');
  }

  function showWhatsNew() {
    const groups = $('whats-new-groups');
    for (const [id, keys] of NEW_SETTINGS) {
      const fields = keys.map(fieldFor).filter(Boolean);
      if (!fields.length) continue;
      const row = document.createElement('div');
      row.className = 'whats-new-group';
      const name = document.createElement('span');
      name.className = 'whats-new-section';
      name.textContent = $(id)?.querySelector('.section-title')?.textContent ?? '';
      const chips = document.createElement('div');
      chips.className = 'whats-new-chips';
      for (const field of fields) {
        field.dataset.new = '';
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'whats-new-chip';
        chip.textContent = field.querySelector('.row-label')?.textContent ?? '';
        chip.addEventListener('click', () => goTo(field));
        chips.append(chip);
      }
      row.append(name, chips);
      groups.append(row);
    }
    $('whats-new').hidden = false;
  }

  $('whats-new-done').addEventListener('click', () => {
    $('whats-new').hidden = true;
    for (const f of document.querySelectorAll('.field[data-new]')) delete f.dataset.new;
    api.storage.local.set({ whatsNewSeen: WHATS_NEW }).catch(() => {});
  });

  api.storage.local.get('whatsNewSeen').then(({ whatsNewSeen }) => {
    if (whatsNewSeen !== WHATS_NEW) showWhatsNew();
  }, () => {});

  // ---- Backup & reset ----

  $('export').addEventListener('click', async () => {
    const settings = await load();
    const file = { app: 'JustTube', version: api.runtime.getManifest().version, settings };
    const blob = new Blob([`${JSON.stringify(file, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'justtube-settings.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  const status = $('import-status');
  const statusText = status.textContent;
  let statusTimer = 0;
  function say(msg, error = false) {
    status.textContent = msg;
    status.classList.toggle('error', error);
    texts.set(status, msg);
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      status.textContent = statusText;
      status.classList.remove('error');
      texts.set(status, statusText);
    }, 5000);
  }

  $('import').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const settings = data?.settings ?? data;
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('not settings');
      await replaceAll(settings);
      say(`Imported from ${file.name}.`);
    } catch {
      say("That file isn't a JustTube settings file.", true);
    }
  });

  $('reset').addEventListener('click', () => {
    if (confirm('Put every JustTube setting back to its default?')) reset();
  });
})();
