/*
 * Channel pages: the parts that need YouTube's own data.
 *
 * Runs in the page (manifest "world": "MAIN") because YouTube keeps some data
 * on the element (`el.data`), and only the page can read it. Only runs on
 * channel pages.
 *
 * 1. Memberships: marks the header's Join button and its offer line ("£0 for
 *    1st month…") with `data-jt-membership`. declutter.css hides them while
 *    "Hide memberships" is on. Works in any language.
 *
 * 2. Sort chips: on channels with members-only videos, YouTube puts the sort
 *    order in a dropdown ("Latest ▾"). This shows the options as chips instead.
 *    Clicking one picks the option in YouTube's hidden dropdown
 *    (html[data-jt-sorting], layout.css), so YouTube does the sorting.
 *
 * 3. Counts: YouTube's newer header shows "23 ▷ 5" (icons instead of words).
 *    This writes "23 subscribers • 5 videos" beside it, from the line's own
 *    screen-reader label, and marks YouTube's version (`data-jt-counts-source`)
 *    so base.css hides it. Headers that already show words are left alone.
 *
 * 4. About pop-up (opened from "…more" in the header): marks its parts by
 *    what they are (`data-jt-about*`), and layout.css lays them out more
 *    compactly. Found by what it holds (rows of icon + text) and how it was
 *    opened, not by YouTube's element names; anything not recognised keeps
 *    YouTube's own look.
 */
(() => {
  'use strict';

  const root = document.documentElement;
  const CHANNEL_PAGE = /^\/(@|channel\/|c\/|user\/)/;

  // ---- 1. Memberships ----

  const MEMBERSHIP = /sponsor|membership|ypc/i;
  const MARK = 'data-jt-membership';
  // Each data object is only checked once.
  const seen = new WeakMap(); // data object → is about memberships

  function about(data) {
    if (!data || typeof data !== 'object') return false;
    let is = seen.get(data);
    if (is === undefined) {
      try {
        is = MEMBERSHIP.test(JSON.stringify(data));
      } catch {
        is = false;
      }
      seen.set(data, is);
    }
    return is;
  }

  function mark(el, is) {
    if (is !== el.hasAttribute(MARK)) el.toggleAttribute(MARK, is);
  }

  function scanMemberships() {
    for (const header of document.querySelectorAll('yt-page-header-view-model')) {
      // Action buttons (Subscribe, Join, …).
      for (const action of header.querySelectorAll('.ytFlexibleActionsViewModelAction')) {
        const button = action.querySelector('button-view-model') ?? action;
        mark(action, about(action.data ?? button.data));
      }
      // Info lines: the membership offer is one of them.
      for (const meta of header.querySelectorAll('yt-content-metadata-view-model')) {
        const rows = meta.data?.metadataRows;
        if (!Array.isArray(rows)) continue;
        const els = meta.querySelectorAll('.ytContentMetadataViewModelMetadataRow');
        rows.forEach((row, i) => els[i] && mark(els[i], about(row)));
      }
    }
  }

  // ---- 2. Sort chips ----

  const HIDDEN = 'data-jt-sort-dropdown';

  function options(chip) {
    try {
      const sheet = chip.data?.tapCommand?.innertubeCommand?.showSheetCommand;
      const items = sheet?.panelLoadingStrategy?.inlineContent?.sheetViewModel?.content?.listViewModel?.listItems;
      const names = (items ?? []).map((i) => i?.listItemViewModel?.title?.content).filter(Boolean);
      return names.length > 1 ? names : null;
    } catch {
      return null;
    }
  }

  function current(dropdown) {
    return dropdown.data?.text ?? dropdown.textContent.trim();
  }

  async function choose(dropdown, name) {
    if (current(dropdown) === name || root.hasAttribute('data-jt-sorting')) return;
    root.setAttribute('data-jt-sorting', '');
    try {
      dropdown.querySelector('button')?.click();
      for (let i = 0; i < 40; i++) {
        const item = [...document.querySelectorAll('yt-sheet-view-model yt-list-item-view-model')].find((e) => e.textContent.trim() === name);
        if (item) {
          (item.querySelector('button') ?? item).click();
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
    } finally {
      // Waits for the sheet to finish closing.
      setTimeout(() => root.removeAttribute('data-jt-sorting'), 400);
    }
  }

  function makeChip(box, dropdown, name) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'jt-sort-chip';
    b.setAttribute('role', 'tab');
    b.textContent = name;
    b.addEventListener('click', () => {
      for (const other of box.children) other.setAttribute('aria-selected', String(other === b));
      choose(dropdown, name);
    });
    return b;
  }

  function renderChips(dropdown, names) {
    const wrapper = dropdown.closest('.ytChipBarViewModelChipWrapper') ?? dropdown;
    let box = wrapper.previousElementSibling;
    if (!box?.classList.contains('jt-sort-chips')) {
      box = document.createElement('div');
      box.className = 'jt-sort-chips';
      box.setAttribute('role', 'tablist');
      wrapper.before(box);
    }
    const buttons = [...box.children];
    if (buttons.length !== names.length || buttons.some((b, i) => b.textContent !== names[i])) {
      box.replaceChildren(...names.map((name) => makeChip(box, dropdown, name)));
    }
    const selected = current(dropdown);
    if (!root.hasAttribute('data-jt-sorting')) {
      for (const b of box.children) {
        const is = String(b.textContent === selected);
        if (b.getAttribute('aria-selected') !== is) b.setAttribute('aria-selected', is);
      }
    }
    if (!wrapper.hasAttribute(HIDDEN)) wrapper.setAttribute(HIDDEN, '');
  }

  function scanSortChips() {
    for (const button of document.querySelectorAll('ytd-browse[page-subtype="channels"] chip-bar-view-model button[role="combobox"]')) {
      const dropdown = button.closest('chip-view-model');
      const names = dropdown && options(dropdown);
      if (names) renderChips(dropdown, names);
    }
  }

  // ---- 3. Counts in words ----

  const SOURCE = 'data-jt-counts-source';
  const ICON = '.ytAttributedStringImageElement, .ytIconWrapperHost, yt-icon-shape, svg';

  /** The numbers shown between the icons, e.g. ["23", "5"]. */
  function shownNumbers(span) {
    const out = [];
    let text = '';
    for (const node of span.childNodes) {
      if (node.nodeType === Node.ELEMENT_NODE && (node.matches(ICON) || node.querySelector(ICON))) {
        if (text.trim()) out.push(text.trim());
        text = '';
      } else {
        text += node.textContent;
      }
    }
    if (text.trim()) out.push(text.trim());
    return out;
  }

  /** "23 subscribers • 5 videos", keeping YouTube's short numbers. */
  function countsInWords(span) {
    const label = span.getAttribute('aria-label')?.trim();
    if (!label) return null;
    // A comma followed by a space separates the parts (not "46,8").
    const parts = label.split(/,\s+|،\s*|、|，/).map((p) => p.trim()).filter(Boolean);
    const numbers = shownNumbers(span);
    if (parts.length !== numbers.length) return parts.join(' • ');
    return parts
      .map((part, i) => {
        const words = part.split(/\s+/);
        // "46.8 million subscribers" → "46.8M subscribers".
        if (/\d/.test(words[0]) && words.length > 1) return `${numbers[i]} ${words[words.length - 1]}`;
        // Languages that put the word first.
        if (/\d/.test(words[words.length - 1]) && words.length > 1) return `${words[0]} ${numbers[i]}`;
        return part;
      })
      .join(' • ');
  }

  function scanCounts() {
    const on = root.getAttribute('data-jt') === 'on';
    for (const row of document.querySelectorAll('yt-page-header-view-model .ytContentMetadataViewModelMetadataRow')) {
      const span = [...row.querySelectorAll(':scope > [aria-label]')].find((s) => s.querySelector('.ytAttributedStringImageElement'));
      let ours = row.querySelector(':scope > .jt-channel-counts');
      if (!span || !on) {
        ours?.remove();
        for (const marked of row.querySelectorAll(`[${SOURCE}]`)) marked.removeAttribute(SOURCE);
        continue;
      }
      const label = span.getAttribute('aria-label');
      if (ours?.dataset.label === label && ours.previousElementSibling === span) continue;
      const text = countsInWords(span);
      if (!text) continue;
      if (!ours) {
        ours = document.createElement('span');
        ours.className = 'jt-channel-counts';
      }
      ours.dataset.label = label;
      ours.textContent = text;
      span.after(ours);
      span.setAttribute(SOURCE, '');
      // The icon in front of the numbers.
      const icon = span.previousElementSibling;
      if (icon?.matches('.ytContentMetadataViewModelLeadingIcon')) icon.setAttribute(SOURCE, '');
    }
  }

  // ---- 4. About pop-up ----

  const ABOUT = 'data-jt-about';
  const PARTS = ['data-jt-about-header', 'data-jt-about-title', 'data-jt-about-heading', 'data-jt-about-links', 'data-jt-about-link', 'data-jt-about-info', 'data-jt-about-row', 'data-jt-about-actions', 'data-jt-about-extra', 'data-jt-about-wrap', 'data-jt-about-text', 'data-jt-about-box'];
  const DIALOGS = 'ytd-popup-container tp-yt-paper-dialog, ytd-popup-container [role="dialog"]';
  const HEADINGS = 'h1, h2, h3, h4, [role="heading"]';
  const ROW_ICON = 'yt-icon, svg';
  const HEADER_PARTS = 'tp-yt-app-header, yt-page-header-view-model, ytd-c4-tabbed-header-renderer';
  let headerClick = -Infinity;

  const hasText = (el) => el.textContent.trim() !== '';
  const inButton = (el) => !!el.parentElement?.closest('button, [role="button"]');

  /** The highest ancestor of `el` (below `stop`) that still holds only one of `count(…)`. */
  function ownBlock(el, stop, count) {
    let block = el;
    while (block.parentElement && block.parentElement !== stop && count(block.parentElement) === 1 && !block.parentElement.querySelector(HEADINGS)) {
      block = block.parentElement;
    }
    return block;
  }

  // An icon: a yt-icon, or an svg on its own (not one inside a yt-icon).
  const rowIcons = (el) => [...el.querySelectorAll(ROW_ICON)].filter((icon) => !inButton(icon) && !icon.parentElement.closest(ROW_ICON));

  /** Rows of icon + text (subscribers, videos, views, joined, country…). */
  function infoRows(dialog) {
    const rows = new Set();
    for (const icon of rowIcons(dialog)) {
      const row = ownBlock(icon, dialog, (el) => rowIcons(el).length);
      if (row !== icon && hasText(row)) rows.add(row);
    }
    return [...rows];
  }

  /** The channel's links: blocks with one link each, not info rows. */
  function linkItems(dialog, rows) {
    const items = new Set();
    for (const a of dialog.querySelectorAll('a[href]')) {
      if (rows.some((row) => row.contains(a)) || inButton(a)) continue;
      const item = ownBlock(a, dialog, (el) => el.querySelectorAll('a[href]').length);
      if (item !== a && !rowIcons(item).length) items.add(item);
    }
    // A link in the description text is no item: items come in groups or
    // have a picture (the site's icon).
    return [...items].filter((item) => item.querySelector('img') || [...items].some((o) => o !== item && o.parentElement === item.parentElement));
  }

  function unmarkAbout(dialog) {
    if (!dialog.hasAttribute(ABOUT)) return;
    dialog.removeAttribute(ABOUT);
    for (const attr of PARTS) for (const el of dialog.querySelectorAll(`[${attr}]`)) el.removeAttribute(attr);
  }

  function markAll(els, attr) {
    for (const el of els) if (!el.hasAttribute(attr)) el.setAttribute(attr, '');
  }

  function scanAbout() {
    const on = root.getAttribute('data-jt') === 'on';
    for (const dialog of document.querySelectorAll(DIALOGS)) {
      if (dialog.parentElement?.closest('[role="dialog"]')) continue;
      if (!on || !dialog.getClientRects().length) {
        unmarkAbout(dialog);
        continue;
      }
      const rows = infoRows(dialog);
      const opened = performance.now() - headerClick < 5000 || /\/about\/?$/.test(location.pathname);
      if (!dialog.querySelector('ytd-about-channel-renderer') && !(opened && rows.length >= 3)) {
        unmarkAbout(dialog);
        continue;
      }
      const first = !dialog.hasAttribute(ABOUT);
      markAll([dialog], ABOUT);
      const headings = [...dialog.querySelectorAll(HEADINGS)].filter((h) => hasText(h) && !h.parentElement.closest(HEADINGS));
      const title = headings.shift();
      const links = linkItems(dialog, rows);
      if (title) {
        markAll([title], 'data-jt-about-title');
        // The title's bar (with the close button): everything around the
        // title that holds no section.
        const sections = [...headings, ...rows, ...links];
        let header = title;
        while (header.parentElement && header.parentElement !== dialog && !sections.some((el) => header.parentElement.contains(el))) header = header.parentElement;
        if (header !== title) {
          markAll([header], 'data-jt-about-header');
          // The boxes between the bar and the title, which bring their own
          // spacing.
          const wraps = [];
          for (let el = title.parentElement; el && el !== header; el = el.parentElement) wraps.push(el);
          markAll(wraps, 'data-jt-about-wrap');
        }
      }
      markAll(headings, 'data-jt-about-heading');
      // The boxes that hold the title and sections.
      const boxes = new Set();
      for (const part of [title, ...headings, ...rows, ...links].filter(Boolean)) {
        for (let el = part.parentElement; el && el !== dialog && !boxes.has(el); el = el.parentElement) boxes.add(el);
      }
      markAll(boxes, 'data-jt-about-box');
      // A section's text (the description): the block right after its
      // heading, when it isn't links or details.
      const listed = [...rows, ...links];
      markAll(headings.map((h) => h.nextElementSibling).filter((el) => el && hasText(el) && !listed.some((item) => el.contains(item))), 'data-jt-about-text');
      markAll(rows, 'data-jt-about-row');
      markAll(new Set(rows.map((row) => row.parentElement)), 'data-jt-about-info');
      markAll(links, 'data-jt-about-link');
      markAll(new Set(links.map((item) => item.parentElement)), 'data-jt-about-links');
      // Buttons below the sections (Share channel, Report): their own row.
      // Icon-only ones there (the list's "back to top") are hidden.
      const header = dialog.querySelector('[data-jt-about-header]');
      const sections = [...headings, ...rows, ...links];
      for (const button of dialog.querySelectorAll('button')) {
        if (header?.contains(button) || sections.some((el) => el.contains(button))) continue;
        let box = button;
        while (box.parentElement && box.parentElement !== dialog && !sections.some((el) => box.parentElement.contains(el))) box = box.parentElement;
        if (box !== button) markAll([box], hasText(box) ? 'data-jt-about-actions' : 'data-jt-about-extra');
      }
      // The pop-up was placed at its old size; centre it again.
      if (first) dialog.dispatchEvent(new CustomEvent('iron-resize'));
    }
  }

  // The pop-up can open again without its contents changing, so a click
  // checks again shortly after.
  document.addEventListener('click', (e) => {
    if (!CHANNEL_PAGE.test(location.pathname)) return;
    if (e.target instanceof Element && e.target.closest(HEADER_PARTS)) headerClick = performance.now();
    for (const ms of [50, 300, 1000]) setTimeout(queue, ms);
  }, true);

  // ---- Observer ----

  // Checks again when the page changes, at most once a frame, only on channel
  // pages.
  let queued = false;
  function queue() {
    if (queued || !CHANNEL_PAGE.test(location.pathname)) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scanMemberships();
      scanSortChips();
      scanCounts();
      scanAbout();
    });
  }
  new MutationObserver(queue).observe(root, { childList: true, subtree: true });
  // YouTube can update the header's text in place; the main switch too.
  new MutationObserver(queue).observe(root, { attributes: true, attributeFilter: ['data-jt'] });
  document.addEventListener('yt-navigate-finish', () => {
    queue();
    setTimeout(queue, 600);
  });
})();
