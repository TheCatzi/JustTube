/*
 * Hide parts of YouTube: the top bar when it's hidden.
 *
 * Pointing at the top edge of the window brings the bar back
 * (data-jt-header-peek on <html>). It stays while you point at it, while one of
 * its menus is open, or while you're searching, and hides again when you move
 * down onto the page.
 */
(() => {
  'use strict';

  const EDGE = 8; // How close to the top (px) brings the bar back.
  const OPEN_DELAY = 80;
  const CLOSE_DELAY = 350;
  const html = document.documentElement;

  let settings = { enabled: false, hideHeader: false };
  let attached = false;
  let openTimer = 0;
  let closeTimer = 0;

  const on = () => settings.enabled && settings.hideHeader && !html.hasAttribute('data-jt-home-hero');

  function bar() {
    return document.querySelector('ytd-app #masthead-container');
  }

  /** You're typing in the search box. */
  function searching() {
    const a = document.activeElement;
    return !!a && a.matches('input, textarea') && !!bar()?.contains(a);
  }

  /** A menu from the bar is open, or you're searching. */
  function menuOpen() {
    if (searching()) return true;
    if (document.querySelector('.jt-settings-panel.jt-open')) return true;
    for (const d of document.querySelectorAll('ytd-popup-container tp-yt-iron-dropdown')) {
      if (d.style.display !== 'none' && d.getAttribute('aria-hidden') !== 'true') return true;
    }
    return false;
  }

  function show() {
    clearTimeout(closeTimer);
    closeTimer = 0;
    if (!html.hasAttribute('data-jt-header-peek')) html.setAttribute('data-jt-header-peek', '');
  }

  function hide() {
    clearTimeout(openTimer);
    openTimer = 0;
    html.removeAttribute('data-jt-header-peek');
  }

  function onMove(e) {
    if (!on()) return;
    const peeking = html.hasAttribute('data-jt-header-peek');
    if (!peeking) {
      if (e.clientY <= EDGE) {
        if (!openTimer) openTimer = setTimeout(() => { openTimer = 0; show(); }, OPEN_DELAY);
      } else if (openTimer) {
        clearTimeout(openTimer);
        openTimer = 0;
      }
      return;
    }
    const b = bar();
    const bottom = b ? b.getBoundingClientRect().bottom : 56;
    const target = e.target instanceof Element ? e.target : null;
    const overMenu = !!target?.closest('ytd-popup-container, .jt-settings-panel');
    if (e.clientY <= bottom + 4 || overMenu || menuOpen()) {
      clearTimeout(closeTimer);
      closeTimer = 0;
    } else if (!closeTimer) {
      closeTimer = setTimeout(() => {
        closeTimer = 0;
        if (!menuOpen()) hide();
      }, CLOSE_DELAY);
    }
  }

  function attach() {
    if (attached) return;
    attached = true;
    document.addEventListener('pointermove', onMove, { passive: true });
    // Leaving the window through the top edge shows the bar.
    document.addEventListener('pointerleave', (e) => { if (on() && e.clientY <= EDGE) show(); });
    document.addEventListener('yt-navigate-start', () => { if (on() && !menuOpen()) hide(); });
    // Reaching the bar with the keyboard (Tab, "/") shows it until focus moves
    // away. Focus YouTube puts on the bar when a page loads doesn't count.
    // The "/" shortcut (enhance.js) focuses the search box during the key
    // event, before this sees the key, so it's checked once the event is over.
    let keyboard = false;
    window.addEventListener('keydown', () => { keyboard = true; }, true);
    window.addEventListener('pointerdown', () => { keyboard = false; }, true);
    document.addEventListener('focusin', (e) => {
      if (!on() || !bar()?.contains(e.target)) return;
      setTimeout(() => {
        if (keyboard && bar()?.contains(document.activeElement)) show();
      }, 0);
    });
    document.addEventListener('focusout', (e) => {
      if (!on() || !bar()?.contains(e.target) || bar()?.contains(e.relatedTarget)) return;
      setTimeout(() => {
        if (!bar()?.matches(':hover') && !menuOpen()) hide();
      }, 0);
    });
  }

  function update(next) {
    settings = next;
    if (next.enabled && next.hideHeader) attach();
    if (!on()) hide();
  }

  globalThis.JustTubeKit.onSettings(update);
})();
