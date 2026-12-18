/*
 * JustTube's main content script.
 *
 * Runs as soon as a YouTube page starts loading. It only changes the <html>
 * element: settings go on it as data-attributes, and the stylesheets do the
 * rest.
 */
(() => {
  'use strict';

  const { load, onChange, normalize, DEFAULTS } = globalThis.JustTube;
  const { JustTubeKit } = globalThis;
  const root = document.documentElement;
  const CACHE_KEY = 'justtube:cache';
  const systemDark = matchMedia('(prefers-color-scheme: dark)');

  /** YouTube's own dark mode choice, saved so it can be put back. */
  let youtubeDark = root.hasAttribute('dark');
  let settings = readCache() ?? { ...DEFAULTS };

  // ---- Cache: applies the right look straight away, before storage loads ----

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? normalize(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  function writeCache(s) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(s));
    } catch {
      /*
       * Storage may be unavailable (private mode, blocked cookies). That's
       * fine.
       */
    }
  }

  // ---- Theme ----

  /**
   * While JustTube is on, light/dark follows the system. When off, YouTube
   * decides.
   */
  function themeIsForced(s) {
    return s.enabled;
  }

  function wantDark(s) {
    return themeIsForced(s) ? systemDark.matches : youtubeDark;
  }

  function setDark(on) {
    if (on === root.hasAttribute('dark')) return;
    if (on) root.setAttribute('dark', '');
    else root.removeAttribute('dark');
  }

  // ---- Apply ----

  /** Settings put on <html> as data-attributes for the stylesheets. */
  const ATTRS = {
    fadeIn: 'data-jt-fade-in',
    flatPlayer: 'data-jt-flat-player',
    // Read by quality.js.
    quality: 'data-jt-quality',
    // Read by speed.js.
    speed: 'data-jt-speed',
    // Read by autoplay.js.
    autoplay: 'data-jt-autoplay',
    adSkip: 'data-jt-ad-skip', // Also read by ads.js.
    shorts: 'data-jt-shorts',
    quietSidebar: 'data-jt-quiet-sidebar',
    hideFeedChips: 'data-jt-hide-feed-chips',
    hideVoiceSearch: 'data-jt-hide-voice',
    hideKeyHints: 'data-jt-hide-key-hints',
    youLinks: 'data-jt-you',
    hidePlayables: 'data-jt-hide-playables',
    hideMixes: 'data-jt-hide-mixes',
    hideAi: 'data-jt-hide-ai',
    searchGrid: 'data-jt-search-grid',
    iconOnlyMiniGuide: 'data-jt-icon-guide',
    columns: 'data-jt-columns',
    corners: 'data-jt-corners',
    titleSize: 'data-jt-title-size',
    font: 'data-jt-font',
    textSize: 'data-jt-text-size',
    quietPlayer: 'data-jt-quiet-player',
    simpleWatch: 'data-jt-simple-watch',
    hoverSidebars: 'data-jt-hover-sidebars',
    panelSize: 'data-jt-panel-size',
    floatPlayer: 'data-jt-float-player',
    moveCreate: 'data-jt-move-create',
    groupMenu: 'data-jt-group-menu',
    hideAds: 'data-jt-hide-ads',
    hideMemberships: 'data-jt-hide-memberships',
    hideChannelCard: 'data-jt-hide-channel-card',
    hideSearchShelves: 'data-jt-hide-search-shelves',
    hideHomeShelves: 'data-jt-hide-home-shelves',
    sponsorTag: 'data-jt-sponsor-tag',
    searchHome: 'data-jt-search-home',
    hideSurveys: 'data-jt-hide-surveys',
    subsLatestOnly: 'data-jt-subs-latest',
    subscriptionsButton: 'data-jt-subs-button',
    hideSuggested: 'data-jt-hide-suggested',
    hideUpNext: 'data-jt-hide-up-next',
    hideVideo: 'data-jt-hide-video',
    hideEndFeed: 'data-jt-hide-end-feed',
    hideEndCards: 'data-jt-hide-end-cards',
    hideComments: 'data-jt-hide-comments',
    hideCommentAvatars: 'data-jt-hide-comment-avatars',
    hideMerch: 'data-jt-hide-merch',
    hideVideoInfo: 'data-jt-hide-video-info',
    hideVideoButtons: 'data-jt-hide-video-buttons',
    hideVideoChannel: 'data-jt-hide-video-channel',
    hideVideoDescription: 'data-jt-hide-video-description',
    hideHeader: 'data-jt-hide-header',
  };

  /** The value each of content.js's attributes should have. */
  function attrsFor(s) {
    const attrs = { 'data-jt': s.enabled ? 'on' : 'off' };
    for (const [key, name] of Object.entries(ATTRS)) {
      const v = s[key];
      attrs[name] = typeof v === 'boolean' ? (v ? 'on' : 'off') : v;
    }
    // Hiding all suggested videos also makes Home a search page and hides Up
    // next.
    if (s.hideSuggested) {
      attrs['data-jt-search-home'] = 'on';
      attrs['data-jt-hide-up-next'] = 'on';
    }
    attrs['data-jt-dim-thumbs'] = s.dimLevel < 100 ? 'on' : 'off';
    return attrs;
  }

  function writeAttrs(s) {
    for (const [name, value] of Object.entries(attrsFor(s))) {
      if (root.getAttribute(name) !== value) root.setAttribute(name, value);
    }
    const dim = String(s.dimLevel / 100);
    if (root.style.getPropertyValue('--jt-dim') !== dim) root.style.setProperty('--jt-dim', dim);
    setDark(wantDark(s));
  }

  function apply(s) {
    settings = s;
    writeAttrs(s);
    JustTubeKit.applySettings(s); // Runs every feature's update().
  }

  // ---- Shorts → normal player ----

  /*
   * A Short opens in the normal player through YouTube's own page change
   * (shorts-nav.js), never by loading /watch?v=… as a new page: YouTube's
   * server sends that back to /shorts/, which would loop.
   */

  /** The Short's id for a /shorts/<id> address, '' for the Shorts feed. */
  function shortsId(url) {
    const m = url.pathname.match(/^\/shorts(?:\/([\w-]*))?\/?$/);
    return m ? m[1] || '' : null;
  }

  function shortsRedirectOn() {
    return settings.enabled && settings.shorts !== 'youtube';
  }

  const SHORTS_LEAVING = 'data-jt-shorts-leaving';
  // Shorts sent to the normal player: id → time. One that comes back to
  // /shorts/ within a few seconds stays in the Shorts player.
  const sent = new Map();
  let poppedAt = -Infinity;

  function openInPlayer(id) {
    sent.set(id, performance.now());
    window.postMessage({ justtube: 'open-watch', id }, location.origin);
  }

  function markLeaving(on) {
    if (on) root.setAttribute(SHORTS_LEAVING, '');
    else root.removeAttribute(SHORTS_LEAVING);
  }

  /** On a Shorts page: opens it in the normal player instead. */
  function redirectIfShorts() {
    const id = shortsId(location);
    if (id === null || !shortsRedirectOn()) {
      markLeaving(false);
      return;
    }
    if (id === '') {
      location.replace('/');
      return;
    }
    // Back from the video to the Short it came from: one more step back.
    if (sent.has(id) && performance.now() - poppedAt < 1500) {
      history.back();
      return;
    }
    const last = sent.get(id);
    if (last !== undefined && performance.now() - last < 8000) {
      // YouTube sent it back to the Shorts player: it stays there.
      markLeaving(false);
      return;
    }
    markLeaving(true);
    openInPlayer(id);
    // If the page change never happens, the Shorts player shows again.
    setTimeout(() => markLeaving(false), 5000);
  }

  // The Shorts player is hidden while a Short opened as a page moves to the
  // normal player.
  if (shortsRedirectOn() && shortsId(location)) markLeaving(true);

  // Catches clicks on Shorts links before YouTube opens the Shorts player.
  document.addEventListener(
    'click',
    (e) => {
      if (!shortsRedirectOn() || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a[href*="/shorts/"]') : null;
      if (!link) return;
      const url = new URL(link.href, location.href);
      const id = url.hostname === location.hostname ? shortsId(url) : null;
      if (id === null) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (id) openInPlayer(id);
      else location.assign('/');
    },
    true,
  );

  // Catches every other way into Shorts (opened as a page, Back, links
  // inside YouTube). YouTube's page change ends with yt-navigate-finish, also
  // on the first page.
  document.addEventListener('yt-navigate-finish', redirectIfShorts);
  window.addEventListener('popstate', () => {
    poppedAt = performance.now();
  });

  // ---- Start page: Subscriptions ----

  const SUBSCRIPTIONS = '/feed/subscriptions';

  function startsOnSubscriptions() {
    // Signed out, Subscriptions only asks you to sign in.
    return settings.enabled && settings.startPage === 'subscriptions' && /(?:^|; )(?:__Secure-3PAPISID|SAPISID)=/.test(document.cookie);
  }

  // Only the page the tab opened on, so Back can still return to Home.
  let openedOnHome = location.pathname === '/' && !location.search;

  function redirectStartPage() {
    if (!openedOnHome) return;
    if (location.pathname !== '/') {
      openedOnHome = false;
      return;
    }
    if (!startsOnSubscriptions()) return;
    openedOnHome = false;
    location.replace(SUBSCRIPTIONS);
  }

  // The YouTube logo opens Subscriptions, through the sidebar's own link when
  // there is one (no reload).
  document.addEventListener(
    'click',
    (e) => {
      if (!startsOnSubscriptions() || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const logo = e.target instanceof Element ? e.target.closest('ytd-topbar-logo-renderer a, ytd-topbar-logo-renderer #logo') : null;
      if (!logo) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const link = document.querySelector(
        `ytd-guide-entry-renderer a#endpoint[href="${SUBSCRIPTIONS}"], ytd-mini-guide-entry-renderer a[href="${SUBSCRIPTIONS}"]`,
      );
      if (link && location.pathname !== SUBSCRIPTIONS) link.click();
      else location.assign(SUBSCRIPTIONS);
    },
    true,
  );

  // ---- No video previews on hover ----

  // YouTube starts a card's preview when the pointer enters the card or its
  // thumbnail. Stopping that event here stops the preview, while everything
  // inside the card (title, ⋮ menu) still works.
  const PREVIEW_HOSTS = [
    '.ytLockupViewModelHost',
    '.yt-lockup-view-model',
    '.ytLockupViewModelContentImage',
    '.yt-lockup-view-model__content-image',
    'yt-thumbnail-view-model',
    'ytd-thumbnail',
    'ytd-rich-grid-media',
    'ytd-video-renderer',
    'ytd-compact-video-renderer',
    'ytd-grid-video-renderer',
  ].join(', ');

  window.addEventListener(
    'mouseenter',
    (e) => {
      if (!settings.enabled || settings.hoverPreview) return;
      if (e.target instanceof Element && e.target.matches(PREVIEW_HOSTS)) e.stopImmediatePropagation();
    },
    true,
  );

  // Puts our attributes and theme back if something else changes them. Only
  // content.js's own attributes are watched, since other scripts also keep page
  // state on <html>.
  const OWNED = Object.keys(attrsFor(DEFAULTS));
  new MutationObserver((records) => {
    const want = attrsFor(settings);
    let restore = false;
    for (const r of records) {
      if (r.attributeName !== 'dark') {
        restore ||= root.getAttribute(r.attributeName) !== want[r.attributeName];
        continue;
      }
      const has = root.hasAttribute('dark');
      if (!themeIsForced(settings)) {
        youtubeDark = has; // YouTube is in charge, so its choice is just saved.
      } else if (has !== wantDark(settings)) {
        youtubeDark = has; // YouTube changed it: save it, then put ours back.
        restore = true;
      }
    }
    if (restore) writeAttrs(settings);
  }).observe(root, { attributes: true, attributeFilter: ['dark', ...OWNED] });

  systemDark.addEventListener('change', () => setDark(wantDark(settings)));

  // 1. Applies saved or default settings straight away.
  apply(settings);
  redirectStartPage();

  // 2. Then the real synced settings.
  load().then((s) => {
    apply(s);
    writeCache(s);
    redirectStartPage();
  });

  // 3. Updates live from the popup and options page.
  onChange((s) => {
    apply(s);
    writeCache(s);
  });
})();
