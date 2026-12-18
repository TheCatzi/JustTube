/*
 * Opens a Short in the normal player, for content.js (Shorts: Play as
 * videos).
 *
 * Runs in the page (manifest "world": "MAIN") because only the page can start
 * YouTube's own page change. Loading /watch?v=<Short> as a new page doesn't
 * work: YouTube's server sends it back to /shorts/. A page change inside
 * YouTube (like clicking a video) loads it in the normal player.
 */
(() => {
  'use strict';

  function open(id, tries = 0) {
    const app = document.querySelector('ytd-app');
    if (!app) {
      if (tries < 100) setTimeout(() => open(id, tries + 1), 100);
      return;
    }
    // The Shorts player stops before the video opens.
    try {
      document.getElementById('shorts-player')?.pauseVideo?.();
    } catch {}
    app.dispatchEvent(
      new CustomEvent('yt-navigate', {
        bubbles: true,
        composed: true,
        detail: {
          endpoint: {
            commandMetadata: { webCommandMetadata: { url: `/watch?v=${id}`, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } },
            watchEndpoint: { videoId: id },
          },
        },
      }),
    );
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.justtube !== 'open-watch') return;
    const id = String(e.data.id);
    if (/^[\w-]{11}$/.test(id)) open(id);
  });
})();
