/*
 * Hide mixes: when a topic filter on Home that lists Mixes is picked, Mixes
 * show (data-jt-show-mixes on <html>). It counts as that filter when the
 * picked chip says "Mix", or when at least half of the videos it loaded are
 * Mixes (the chip's name depends on the language).
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const html = document.documentElement;
  const HOME = 'ytd-browse[page-subtype="home"]:not([hidden])';
  const SELECTED = 'ytd-feed-filter-chip-bar-renderer :is([aria-selected="true"], [selected], .ytChipShapeActive)';
  const MIX = ':has(a[href*="list=RD"]):has(yt-collection-thumbnail-view-model)';

  let settings = { enabled: false };
  let observer = null;
  let queued = false;

  const active = () => settings.enabled && settings.hideMixes;

  function check() {
    queued = false;
    const home = document.querySelector(HOME);
    let show = false;
    const chip = home?.querySelector(SELECTED);
    const chips = chip?.closest('#chips');
    const first = chips?.firstElementChild;
    if (chip && first && !first.contains(chip)) {
      if (/mix/i.test(chip.textContent || '')) show = true;
      else {
        const cards = home.querySelectorAll('ytd-rich-grid-renderer #contents ytd-rich-item-renderer');
        if (cards.length >= 4) {
          let mixes = 0;
          for (const card of cards) if (card.matches(MIX)) mixes++;
          show = mixes * 2 >= cards.length;
        }
      }
    }
    kit.setFlag(html, 'data-jt-show-mixes', show);
  }

  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(check);
  }

  function update(next) {
    settings = next;
    if (active() && !observer) {
      observer = new MutationObserver(queue);
      observer.observe(document.documentElement, { childList: true, subtree: true });
      document.addEventListener('click', queue, true);
      document.addEventListener('yt-navigate-finish', queue);
      queue();
    } else if (!active() && observer) {
      observer.disconnect();
      observer = null;
      document.removeEventListener('click', queue, true);
      document.removeEventListener('yt-navigate-finish', queue);
      html.removeAttribute('data-jt-show-mixes');
    }
  }

  kit.onSettings(update);
})();
