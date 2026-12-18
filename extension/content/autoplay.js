/*
 * Start videos automatically, off: each new video waits for you to press
 * play (also the next video in a playlist, and Shorts).
 *
 * Runs in the page (manifest "world": "MAIN") because only the page can use
 * YouTube's player. content.js puts the setting on <html data-jt-autoplay>.
 *
 * When a new video starts playing on its own, it's paused. Playing it from
 * the player (a click, a tap, K or Space) or the keyboard's play key lets it
 * play. A play more than a few seconds after the video loaded (e.g. the
 * system's media controls) also counts as yours. Ads aren't touched: the
 * video after them waits.
 */
(() => {
  'use strict';

  const root = document.documentElement;
  const PLAYERS = '#movie_player, #shorts-player';
  // How long after a video loads a play without you is stopped.
  const START_WINDOW = 8000;
  // How long after your click or key a play counts as yours.
  const GESTURE_WINDOW = 1500;

  let lastGesture = -Infinity;
  // Per player: { id, seen, allowed }.
  const state = new WeakMap();

  function on() {
    return root.getAttribute('data-jt') === 'on' && root.getAttribute('data-jt-autoplay') === 'off';
  }

  function playerOf(video) {
    const p = video instanceof HTMLVideoElement ? video.closest(PLAYERS) : null;
    // Not the previews on Home and in feeds.
    if (!p || p.closest('ytd-video-preview')) return null;
    return typeof p.pauseVideo === 'function' ? p : null;
  }

  function videoId(p) {
    try {
      return p.getVideoData?.()?.video_id ?? '';
    } catch {
      return '';
    }
  }

  // Your clicks and keys on the player, and the keyboard's play keys.
  function noteGesture(e) {
    if (!e.isTrusted) return;
    if (e.type === 'keydown') {
      const typing = e.target instanceof Element && e.target.closest('input, textarea, [contenteditable=""], [contenteditable="true"]');
      const playKey = ['k', 'K', ' ', 'MediaPlayPause', 'MediaPlay'].includes(e.key);
      if (typing || !playKey) return;
    } else if (!(e.target instanceof Element) || !e.target.closest(PLAYERS)) {
      return;
    }
    lastGesture = performance.now();
  }

  function onPlay(e) {
    if (!on()) return;
    const p = playerOf(e.target);
    if (!p || p.classList.contains('ad-showing')) return;
    const id = videoId(p);
    if (!id) return;
    const now = performance.now();
    let s = state.get(p);
    if (!s || s.id !== id) {
      s = { id, seen: now, allowed: false };
      state.set(p, s);
    }
    if (s.allowed) return;
    if (now - lastGesture < GESTURE_WINDOW || now - s.seen > START_WINDOW) {
      s.allowed = true;
      return;
    }
    try {
      p.pauseVideo();
    } catch {}
  }

  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, noteGesture, true);
  // Video events don't bubble, so they're caught on the way down.
  document.addEventListener('play', onPlay, true);
  document.addEventListener('playing', onPlay, true);
})();
