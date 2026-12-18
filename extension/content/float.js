/*
 * Small player while scrolling: on a watch page, when the video's place
 * scrolls off screen (e.g. reading comments), the player moves into a small
 * box in the bottom-right corner (data-jt-float on ytd-watch-flexy, styled in
 * watch.css). Scrolling back up puts it back. Its ✕ closes the box until the
 * video's place is in view again; its ↑ scrolls back to the video. When the
 * video ends, the box closes the same way.
 *
 * The box can be dragged anywhere in the window (not from the player's
 * controls or buttons) and resized from its top-left corner. Its place and
 * size are kept for later videos.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  // How much of the video's place may still show when it floats.
  const SHOWING = 0.35;

  let settings = { enabled: false };
  let attached = false;
  let dismissed = false;
  let frame = 0;
  const POSITION_KEY = 'justtube:float-position';
  const MARGIN = 8; // Closest the box goes to the window's edges.
  let drag = null;

  const wanted = () => settings.enabled && settings.floatPlayer && !settings.hideVideo;

  function watchFlexy() {
    return location.pathname === '/watch' ? document.querySelector('ytd-watch-flexy:not([hidden])') : null;
  }

  /** The player's box, and the place it leaves on the page. */
  function playerBoxes(flexy) {
    const box = flexy?.querySelector('#player-container:has(#movie_player)') ?? flexy?.querySelector('#player-container');
    const place = box?.parentElement;
    return box && place ? { box, place } : null;
  }

  /** The video's place is mostly scrolled off the top. */
  function offScreen(place) {
    const rect = place.getBoundingClientRect();
    if (rect.height < 50) return false;
    const top = document.querySelector('#masthead-container')?.getBoundingClientRect().bottom ?? 0;
    return rect.bottom < Math.max(top, 0) + rect.height * SHOWING;
  }

  // ---- Wrappers around the player ----
  // The box only floats above the page if none of the elements around it
  // makes a layer of its own (YouTube gives the theatre-mode wrapper a
  // view-transition-name) or holds fixed boxes inside itself (transform,
  // filter, contain…). Those are found by their computed style, whatever
  // YouTube names them: layers are lifted above the page, holders let go
  // (watch.css, data-jt-float-lift / data-jt-float-free).

  function makesLayer(cs) {
    return (
      cs.zIndex !== 'auto' ||
      cs.opacity !== '1' ||
      cs.isolation === 'isolate' ||
      cs.mixBlendMode !== 'normal' ||
      cs.clipPath !== 'none' ||
      cs.maskImage !== 'none' ||
      (cs.viewTransitionName && cs.viewTransitionName !== 'none') ||
      holdsFixed(cs)
    );
  }

  function holdsFixed(cs) {
    return (
      cs.transform !== 'none' ||
      cs.translate !== 'none' ||
      cs.scale !== 'none' ||
      cs.rotate !== 'none' ||
      cs.filter !== 'none' ||
      cs.perspective !== 'none' ||
      (cs.backdropFilter && cs.backdropFilter !== 'none') ||
      /paint|layout|strict|content/.test(cs.contain) ||
      /transform|filter|perspective|contain/.test(cs.willChange) ||
      (cs.containerType && cs.containerType !== 'normal')
    );
  }

  function markWrappers(flexy, box) {
    clearWrappers();
    for (let el = box.parentElement; el && el !== flexy; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (holdsFixed(cs)) el.setAttribute('data-jt-float-free', '');
      if (makesLayer(cs)) el.setAttribute('data-jt-float-lift', cs.position === 'static' ? 'static' : '');
    }
  }

  function clearWrappers() {
    for (const el of document.querySelectorAll('[data-jt-float-lift], [data-jt-float-free]')) {
      el.removeAttribute('data-jt-float-lift');
      el.removeAttribute('data-jt-float-free');
    }
  }

  function setFloat(flexy, want) {
    if (!flexy || flexy.hasAttribute('data-jt-float') === want) return;
    const box = playerBoxes(flexy)?.box;
    // Read before floating: the lift and release change these styles.
    if (want && box) markWrappers(flexy, box);
    flexy.toggleAttribute('data-jt-float', want);
    if (want) {
      addBar(flexy);
      if (box) addResizeHandle(box);
      applySaved(flexy);
    } else {
      clearWrappers();
      box?.style.removeProperty('translate');
    }
    // The player sizes the video and its controls to its new box.
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  function sync() {
    frame = 0;
    const flexy = watchFlexy();
    for (const other of document.querySelectorAll('ytd-watch-flexy[data-jt-float]')) {
      if (other !== flexy || !wanted()) setFloat(other, false);
    }
    if (!flexy || !wanted()) return;
    const boxes = playerBoxes(flexy);
    const blocked =
      !boxes ||
      flexy.hasAttribute('fullscreen') ||
      document.fullscreenElement ||
      document.querySelector('ytd-app[miniplayer-is-active]');
    const away = !blocked && offScreen(boxes.place);
    if (!away) dismissed = false;
    setFloat(flexy, away && !dismissed);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(sync);
  }

  // ---- The box's buttons ----

  function button(label, path, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'jt-float-button';
    b.setAttribute('aria-label', label);
    b.dataset.tip = label;
    b.append(kit.svg([path], { pathAttrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } }));
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    // The player doesn't also react (pause, show controls).
    for (const type of ['mousedown', 'mouseup', 'dblclick', 'pointerdown', 'pointerup']) b.addEventListener(type, (e) => e.stopPropagation());
    return b;
  }

  function addBar(flexy) {
    const boxes = playerBoxes(flexy);
    if (!boxes || boxes.box.querySelector(':scope > .jt-float-bar')) return;
    const bar = document.createElement('div');
    bar.className = 'jt-float-bar';
    bar.append(
      button('Back to the video', 'M12 19V5M5.5 11.5 12 5l6.5 6.5', () => {
        window.scrollTo({ top: 0, behavior: kit.reducedMotion.matches ? 'auto' : 'smooth' });
      }),
      button('Close', 'M6 6l12 12M18 6 6 18', () => {
        dismissed = true;
        setFloat(flexy, false);
      }),
    );
    boxes.box.append(bar);
  }

  // ---- Dragging and resizing the box ----

  const MIN_WIDTH = 240;
  const html = () => document.documentElement;

  /** The saved spot (distance from the right and bottom edges) and width. */
  function saved() {
    try {
      const pos = JSON.parse(localStorage.getItem(POSITION_KEY));
      if (!pos || typeof pos !== 'object') return {};
      return {
        right: Number.isFinite(pos.right) ? pos.right : null,
        bottom: Number.isFinite(pos.bottom) ? pos.bottom : null,
        width: Number.isFinite(pos.width) ? pos.width : null,
      };
    } catch {
      return {};
    }
  }

  function save(box) {
    const read = (name) => parseFloat(box.style.getPropertyValue(name));
    const pos = { right: read('--jt-float-right'), bottom: read('--jt-float-bottom'), width: read('--jt-float-width') };
    try {
      localStorage.setItem(POSITION_KEY, JSON.stringify(pos));
    } catch {}
  }

  /** The room the box has: the window, under the top bar. */
  function bounds() {
    const top = Math.max(document.querySelector('#masthead-container')?.getBoundingClientRect().bottom ?? 0, 0) + MARGIN;
    return { top, width: html().clientWidth, height: window.innerHeight };
  }

  function clampWidth(width, room, right = MARGIN, bottom = MARGIN) {
    const maxWidth = Math.min(room.width - right - MARGIN, (room.height - bottom - room.top) * 16 / 9);
    return Math.round(Math.max(MIN_WIDTH, Math.min(width, maxWidth)));
  }

  function clampSpot(right, bottom, width, height, room) {
    const maxRight = Math.max(MARGIN, room.width - width - MARGIN);
    const maxBottom = Math.max(MARGIN, room.height - height - room.top);
    return {
      right: Math.round(Math.min(Math.max(right, MARGIN), maxRight)),
      bottom: Math.round(Math.min(Math.max(bottom, MARGIN), maxBottom)),
    };
  }

  // Set on the box itself: on the watch page's element they would restyle
  // the whole page (comments, Up next) on every move.
  function setSpot(box, right, bottom) {
    box.style.setProperty('--jt-float-right', right + 'px');
    box.style.setProperty('--jt-float-bottom', bottom + 'px');
  }

  function applySaved(flexy) {
    const box = playerBoxes(flexy)?.box;
    if (!box) return;
    const pos = saved();
    const room = bounds();
    if (pos.width) box.style.setProperty('--jt-float-width', clampWidth(pos.width, room) + 'px');
    else box.style.removeProperty('--jt-float-width');
    if (pos.right == null || pos.bottom == null) {
      box.style.removeProperty('--jt-float-right');
      box.style.removeProperty('--jt-float-bottom');
      return;
    }
    const spot = clampSpot(pos.right, pos.bottom, box.offsetWidth, box.offsetHeight, room);
    setSpot(box, spot.right, spot.bottom);
  }

  function addResizeHandle(box) {
    if (box.querySelector(':scope > .jt-float-resize')) return;
    const handle = document.createElement('div');
    handle.className = 'jt-float-resize';
    handle.setAttribute('aria-hidden', 'true');
    handle.dataset.tip = 'Drag to resize';
    handle.append(kit.svg(['M5 5h6M5 5v6M5 5l14 14M19 19h-6M19 19v-6'], { pathAttrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } }));
    box.append(handle);
  }

  function onPointerDown(e) {
    if (e.button !== 0 || !(e.target instanceof Element)) return;
    const flexy = watchFlexy();
    if (!flexy?.hasAttribute('data-jt-float')) return;
    const box = e.target.closest('#player-container');
    if (!box || !flexy.contains(box)) return;
    const resizing = !!e.target.closest('.jt-float-resize');
    // The player's controls (progress bar, buttons) and ours work as usual.
    if (!resizing && e.target.closest('.ytp-chrome-bottom, .ytp-chrome-top, button, a, input, .jt-float-bar, .ytp-popup, .ytp-ce-element, .ytp-ad-module')) return;
    const rect = box.getBoundingClientRect();
    const room = bounds();
    drag = {
      flexy, box, room, resizing, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, frame: 0, dx: 0, dy: 0,
      right: room.width - rect.right, bottom: room.height - rect.bottom,
      width: rect.width, height: rect.height,
    };
    if (resizing) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  /** Draws the box where the pointer is, once per frame. */
  function drawDrag(d = drag) {
    if (!d) return;
    d.frame = 0;
    if (d.resizing) {
      // The bottom-right corner stays; the handle is at the top left.
      const grow = Math.max(-d.dx, -d.dy * 16 / 9);
      const width = clampWidth(d.width + grow, d.room, d.right, d.bottom);
      d.box.style.setProperty('--jt-float-width', width + 'px');
      return;
    }
    // A translate moves only the box's own layer.
    const spot = clampSpot(d.right - d.dx, d.bottom - d.dy, d.width, d.height, d.room);
    d.box.style.translate = `${d.right - spot.right}px ${d.bottom - spot.bottom}px`;
    d.spot = spot;
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      drag.box.setAttribute(drag.resizing ? 'data-jt-float-resizing' : 'data-jt-float-dragging', '');
      drag.box.setPointerCapture?.(e.pointerId);
    }
    e.preventDefault();
    drag.dx = dx;
    drag.dy = dy;
    if (!drag.frame) drag.frame = requestAnimationFrame(() => drawDrag());
  }

  // While dragging, the player doesn't also react to the pointer moving
  // (showing its controls, hover previews on the progress bar).
  function onMouseMove(e) {
    if (drag?.moved) e.stopImmediatePropagation();
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    cancelAnimationFrame(d.frame);
    if (!d.moved) return;
    drawDrag(d);
    if (!d.resizing && d.spot) {
      setSpot(d.box, d.spot.right, d.spot.bottom);
      d.box.style.translate = '';
    }
    if (d.resizing) {
      // Keeps the box inside the window at its new size.
      const spot = clampSpot(d.right, d.bottom, d.box.offsetWidth, d.box.offsetHeight, d.room);
      setSpot(d.box, spot.right, spot.bottom);
      // The player fits the video and its controls to the new size.
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
    d.box.removeAttribute('data-jt-float-dragging');
    d.box.removeAttribute('data-jt-float-resizing');
    save(d.box);
    // Letting go doesn't also pause or play the video.
    const swallow = (c) => {
      c.preventDefault();
      c.stopImmediatePropagation();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, true), 0);
  }

  function onEnded(e) {
    const flexy = watchFlexy();
    if (!flexy?.hasAttribute('data-jt-float') || !(e.target instanceof HTMLVideoElement) || !e.target.closest('#movie_player')) return;
    dismissed = true;
    setFloat(flexy, false);
  }

  function attach() {
    if (attached) return;
    attached = true;
    document.addEventListener('ended', onEnded, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('pointercancel', onPointerUp, true);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', () => {
      const flexy = watchFlexy();
      if (!drag && flexy?.hasAttribute('data-jt-float')) applySaved(flexy);
      schedule();
    }, { passive: true });
    document.addEventListener('fullscreenchange', schedule);
    document.addEventListener('yt-navigate-finish', () => {
      dismissed = false;
      schedule();
    });
  }

  function update(next) {
    settings = next;
    if (wanted()) attach();
    schedule();
  }

  kit.onSettings(update);
})();
