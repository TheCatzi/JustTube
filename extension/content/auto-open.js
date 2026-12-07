/*
 * On a video's page: opens the description, and sorts the comments by
 * newest, once per video. Picking another order yourself, or closing the
 * description, is left alone until the next video.
 *
 * Both click YouTube's own controls: the description's "more" button, and
 * the second entry (Newest) of the comments' sort menu, without opening the
 * menu.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const DESCRIPTION = 'ytd-watch-metadata ytd-text-inline-expander#description-inline-expander';
  const SORT_MENU = 'ytd-comments ytd-comments-header-renderer yt-sort-filter-sub-menu-renderer yt-dropdown-menu';

  let settings = { enabled: false };
  let observer = null;
  let video = null;
  let descriptionDone = false;
  let commentsDone = false;

  const wantDescription = () => settings.enabled && settings.openDescription;
  const wantNewest = () => settings.enabled && settings.newestComments;

  function openDescription() {
    const exp = document.querySelector(DESCRIPTION);
    if (!exp) return;
    if (exp.hasAttribute('is-expanded')) {
      descriptionDone = true;
      return;
    }
    const more = exp.querySelector(':scope > #expand');
    // The button shows once YouTube has measured the text.
    if (!more || more.hidden || !more.offsetParent) return;
    more.click();
    descriptionDone = true;
  }

  function sortNewest() {
    const menu = document.querySelector(SORT_MENU);
    const list = menu?.querySelector('tp-yt-paper-listbox#menu');
    const newest = list?.querySelectorAll(':scope > a')[1];
    if (!newest) return;
    if (!newest.classList.contains('iron-selected')) newest.click();
    commentsDone = true;
  }

  function check() {
    const id = kit.watchVideoId();
    if (!id) return;
    if (id !== video) {
      video = id;
      descriptionDone = !wantDescription();
      commentsDone = !wantNewest();
    }
    if (!descriptionDone) openDescription();
    if (!commentsDone) sortNewest();
    if (descriptionDone && commentsDone) stop();
  }

  // Watches the page until both are done for this video. The comments load
  // only when scrolled to, so this can wait a while.
  let queued = false;
  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      check();
    });
  }

  function start() {
    if (!wantDescription() && !wantNewest()) return;
    if (!kit.watchVideoId()) return;
    if (!observer) {
      observer = new MutationObserver(queue);
      observer.observe(document.querySelector('ytd-app') ?? document.documentElement, { childList: true, subtree: true });
    }
    queue();
  }

  function stop() {
    observer?.disconnect();
    observer = null;
  }

  document.addEventListener('yt-navigate-finish', () => {
    video = null;
    stop();
    start();
  });

  kit.onSettings((s) => {
    const before = settings;
    settings = s;
    // Turning one on applies it to the open video too.
    if ((wantDescription() && !before.openDescription) || (wantNewest() && !before.newestComments)) video = null;
    if (!wantDescription() && !wantNewest()) stop();
    else start();
  });
})();
