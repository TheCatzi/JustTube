/*
 * Smooth movement when the sidebar opens or closes.
 *
 * The page is laid out once at its new size, and the movement is done with
 * transforms, which is fast:
 *
 * 1. When the sidebar button is clicked, the page's position and the cards near
 *    the screen are saved.
 * 2. When the sidebar changes, the page slides from where it was to where it is
 *    now (translateX).
 * 3. Each card glides from its old place to its new one, with the sidebar's
 *    timing, so cards moving to another column travel in a straight line.
 * 4. For a moment after, if YouTube changes the number of columns, those cards
 *    glide too.
 *
 * A toggle during another one carries on from where things are. On a page with
 * a pinned header (a channel page), the page doesn't slide: the header's
 * contents, chips and cards glide on their own. Works on YouTube's grid (Home,
 * Subscriptions, channels) and JustTube's search grid.
 */
(() => {
  'use strict';

  const SNAPSHOT_MS = 600; // A click's snapshot is used if the sidebar changes within this time.
  const TRACK_MS = 900; // How long after a toggle later changes still glide.
  const kit = globalThis.JustTubeKit;
  const { reducedMotion } = kit;
  let enabled = false;
  const SLIDE = 'jt-slide';
  const FLIP = 'jt-flip';
  // Things YouTube pins to the window (a channel's header, a playlist's side
  // panel). These go wrong when the page slides, so pages with one don't slide
  // as a whole (see onSidebarChange).
  const PINNED = 'tp-yt-app-header, ytd-playlist-header-renderer, ytd-playlist-sidebar-renderer, ytd-settings-sidebar-renderer';

  const blockItems = new WeakSet(); // See pinnedBlocks.
  const scaledBlocks = new WeakSet(); // Blocks that also change size (the banner).
  // The channel banner: a picture whose height follows its width, so it can
  // scale while it glides.
  const BANNER = '#page-header-banner-sizer';
  let pinnedHeaders = [];

  const pageManager = () => document.querySelector('ytd-app ytd-page-manager');

  /** Grids to animate, with how to count their columns and find their cards. */
  function grids() {
    const out = [];
    for (const grid of document.querySelectorAll('ytd-rich-grid-renderer')) {
      if (!grid.getClientRects().length) continue;
      out.push({
        el: grid,
        columns: () => grid.style.getPropertyValue('--ytd-rich-grid-items-per-row').trim(),
        query: () => grid.querySelectorAll(':scope > #contents > ytd-rich-item-renderer'),
      });
    }
    const search = document.querySelector('ytd-search:not([hidden]) ytd-section-list-renderer > #contents');
    if (search && getComputedStyle(search).display === 'grid') {
      out.push({
        el: search,
        columns: () => null, // Laid out by CSS with the page, so it never changes later.
        query: () => search.querySelectorAll(':scope > ytd-item-section-renderer > #contents > :is(ytd-video-renderer, yt-lockup-view-model, ytd-playlist-renderer, ytd-channel-renderer, yt-official-card-view-model)'),
      });
    }
    return out;
  }

  /** Where each card near the screen is drawn now (including mid-glide). */
  function visibleRects(items) {
    // On screen, plus a screen above and two below, so rows moving into view
    // glide in too.
    const top = -innerHeight;
    const bottom = innerHeight * 2;
    const rects = new Map();
    for (const item of items) {
      const r = item.getBoundingClientRect();
      if (r.width && r.bottom > top && r.top < bottom) rects.set(item, r);
    }
    return rects;
  }

  function cancel(el, id) {
    for (const a of el.getAnimations()) if (a.id === id) a.cancel();
  }

  /**
   * Glides each card from `from` to where it is now. `shift` is how far the
   * page starts offset, which the card's glide leaves out.
   */
  function flip(from, shift, { duration, easing }) {
    for (const item of from.keys()) cancel(item, FLIP); // All at once, so it only measures once.
    for (const [item, a] of from) {
      if (!item.isConnected) continue;
      const b = item.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      const dx = a.left - b.left - shift;
      const dy = a.top - b.top;
      const sx = a.width / b.width;
      const sy = a.height / b.height;
      if (blockItems.has(item)) {
        // Uses `translate` and `scale`, since YouTube's header sets its own
        // `transform`. Only the banner scales; text would stretch.
        const scale = scaledBlocks.has(item) && (Math.abs(sx - 1) >= 0.01 || Math.abs(sy - 1) >= 0.01);
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && !scale) continue;
        const start = { translate: `${dx}px ${dy}px` };
        const end = { translate: '0px 0px' };
        if (scale) {
          Object.assign(start, { scale: `${sx} ${sy}`, transformOrigin: '0 0' });
          Object.assign(end, { scale: '1 1', transformOrigin: '0 0' });
        }
        item.animate([start, end], { id: FLIP, duration, easing });
        continue;
      }
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) continue;
      item.animate(
        [
          { transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
          { transformOrigin: '0 0', transform: 'none' },
        ],
        { id: FLIP, duration, easing },
      );
    }
  }

  // ---- 1. Snapshot when the sidebar button is clicked ----

  let snapshot = null; // { time, pageLeft, grids: [{ grid, rects }] }

  function onClickCapture(e) {
    if (!enabled || reducedMotion.matches) return;
    const target = e.target instanceof Element ? e.target : null;
    if (!target?.closest('#guide-button')) return;
    observeDrawer();
    const pm = pageManager();
    if (!pm) return;
    const blocks = pinnedBlocks(pm);
    snapshot = {
      time: performance.now(),
      pageLeft: pm.getBoundingClientRect().left,
      grids: grids().map((grid) => ({ grid, rects: visibleRects(grid.query()) })),
      // A page with a pinned header: no page slide.
      blocks: blocks.length ? visibleRects(blocks) : null,
    };
  }

  // ---- 2 & 3. The sidebar changed: slide the page, glide the cards ----

  let tracking = null; // { until, items: Map<card, { layout, drawn }>, pageDrawn, easing }

  // Runs before the next frame is drawn, so the new layout never shows without
  // moving. If YouTube changes the sidebar in steps, each step uses the same
  // snapshot.
  function onSidebarChange() {
    const snap = snapshot;
    if (!enabled || reducedMotion.matches || !snap || performance.now() - snap.time > SNAPSHOT_MS) return;
    const pm = pageManager();
    if (!pm) return;
    const t = kit.motionTiming();
    if (t.duration <= 0) return;

    // A later step carries on from where things are now, so nothing jumps back.
    const later = snap.applied && tracking?.pageDrawn !== undefined;
    const pageFrom = later ? tracking.pageDrawn : snap.pageLeft;
    const from = later
      ? [new Map([...tracking.items].filter(([, st]) => st.drawn).map(([item, st]) => [item, st.drawn]))]
      : [...snap.grids.map(({ rects }) => rects), ...(snap.blocks ? [snap.blocks] : [])];
    snap.applied = true;

    // New layout, without any slide in progress.
    cancel(pm, SLIDE);
    markSliding(Math.max(t.duration, TRACK_MS) + 300); // Later glides too.
    if (snap.blocks) {
      // A pinned header (on a channel page) can't slide with the page, so the
      // header, chips and every card glide on their own.
      for (const rects of from) flip(rects, 0, t);
    } else {
      const shift = pageFrom - pm.getBoundingClientRect().left;
      for (const rects of from) flip(rects, shift, t);
      if (Math.abs(shift) >= 1) pm.animate([{ transform: `translateX(${shift}px)` }, { transform: 'none' }], { id: SLIDE, duration: t.duration, easing: t.easing });
    }

    // 4. Watches for later changes.
    const items = [...snap.grids.flatMap(({ rects }) => [...rects.keys()]), ...(snap.blocks ? snap.blocks.keys() : [])];
    const startWatching = !tracking;
    // Until the first frame, each was last drawn where it was at the click.
    const atClick = new Map(from.flatMap((rects) => [...rects]));
    tracking = {
      until: performance.now() + TRACK_MS,
      items: new Map(items.map((item) => {
        const header = pinnedHeaders.find((h) => h.contains(item)) ?? null;
        return [item, { header, layout: layoutBox(item, header), drawn: tracking?.items.get(item)?.drawn ?? atClick.get(item) ?? null }];
      })),
      pageDrawn: tracking?.pageDrawn,
      scrollY,
      easing: t.easing,
    };
    if (startWatching) {
      observeResizes();
      requestAnimationFrame(watch);
    }
  }

  // YouTube's page (ytd-browse) cuts off what goes past its edge. During a
  // glide, cards can be past it, so it doesn't cut them off for that time
  // (layout.css, data-jt-sliding).
  let slidingTimer = 0;

  function markSliding(duration) {
    clearTimeout(slidingTimer);
    document.documentElement.setAttribute('data-jt-sliding', '');
    slidingTimer = setTimeout(() => document.documentElement.removeAttribute('data-jt-sliding'), duration + 120);
  }

  /**
   * On a page with a pinned header: the header and the chips, which glide with
   * the cards.
   */

  function pinnedBlocks(pm) {
    const browse = pm.querySelector(':scope > :not([hidden])');
    if (!browse) return [];
    const pinned = [...browse.querySelectorAll(PINNED)].filter((el) => el.getClientRects().length && getComputedStyle(el).position === 'fixed');
    pinnedHeaders = pinned;
    if (!pinned.length) return [];
    // The header's contents. It's as wide as the page with its contents
    // centred, so they move by a different amount. The line under the tabs
    // spans the header, so it glides on its own.
    const inside = pinned.flatMap((p) => [...p.querySelectorAll(`${BANNER}, yt-page-header-renderer, tp-yt-paper-tabs#tabs, yt-tab-group-shape, #tabs-divider`)]);
    const others = [...browse.querySelectorAll('ytd-rich-grid-renderer > #header, ytd-feed-filter-chip-bar-renderer, chip-bar-view-model')].filter((el) => !pinned.some((p) => p.contains(el)));
    const all = [...inside, ...others].filter((el) => el.getClientRects().length);
    const out = all.filter((el) => !all.some((o) => o !== el && o.contains(el)));
    for (const el of out) {
      blockItems.add(el);
      if (el.matches(BANNER)) scaledBlocks.add(el);
    }
    return out;
  }

  /**
   * Where an element is laid out, including the transform YouTube moves a
   * pinned header with (it shifts the header when its height changes while
   * scrolled).
   */
  function layoutBox(item, header, shifts) {
    const box = kit.pageBox(item);
    if (!header) return box;
    let shift = shifts?.get(header);
    if (!shift) {
      const m = new DOMMatrixReadOnly(getComputedStyle(header).transform);
      shift = { x: m.m41, y: m.m42 };
      shifts?.set(header, shift);
    }
    return { ...box, x: box.x + shift.x, y: box.y + shift.y };
  }

  const moved = (a, b) => Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1 || Math.abs(a.w - b.w) > 1 || Math.abs(a.h - b.h) > 1;

  /**
   * Every frame for a moment after a toggle: if YouTube moves a card (column
   * change, header changing height…), it glides from where it was instead of
   * jumping.
   */
  function watch() {
    if (!tracking) return;
    checkMoves();
    for (const [item, state] of tracking.items) state.drawn = item.getBoundingClientRect();
    tracking.pageDrawn = pageManager()?.getBoundingClientRect().left;
    if (performance.now() < tracking.until) requestAnimationFrame(watch);
    else stopTracking();
  }

  /** Glides any card YouTube moved, from where it was drawn. */
  function checkMoves() {
    if (!tracking) return;
    const changed = new Map();
    const shifts = new Map();
    // YouTube also moves a pinned header when the page scrolls; that follows
    // the scroll at once.
    const scrolled = scrollY !== tracking.scrollY;
    tracking.scrollY = scrollY;
    for (const [item, state] of tracking.items) {
      if (!item.isConnected) {
        tracking.items.delete(item);
        continue;
      }
      const layout = layoutBox(item, state.header, shifts);
      if (state.drawn && moved(layout, state.layout) && !(scrolled && state.header)) changed.set(item, state.drawn);
      state.layout = layout;
    }
    if (changed.size) flip(changed, 0, { duration: 300, easing: tracking.easing });
  }

  // YouTube often moves things again a moment after a toggle. A ResizeObserver
  // runs before the frame is drawn, so the glide starts in the same frame and
  // nothing jumps.
  let resizeObserver = null;

  // YouTube moves a pinned header with its inline style, so that's watched too.
  let styleObserver = null;

  function observeResizes() {
    resizeObserver?.disconnect();
    styleObserver?.disconnect();
    resizeObserver = new ResizeObserver(() => checkMoves());
    styleObserver = new MutationObserver(() => checkMoves());
    const pm = pageManager();
    if (pm) for (const el of pm.querySelectorAll(':scope > :not([hidden])')) resizeObserver.observe(el);
    for (const { el } of grids()) resizeObserver.observe(el);
    for (const header of pinnedHeaders) styleObserver.observe(header, { attributes: true, attributeFilter: ['style'] });
  }

  function stopTracking() {
    tracking = null;
    resizeObserver?.disconnect();
    styleObserver?.disconnect();
    resizeObserver = null;
    styleObserver = null;
  }

  // ---- Events ----

  let attaching = false;
  let appObserver = null;
  let observedDrawer = null;

  /** The sidebar's own state moves the page too. It's built later, so this
      also runs on the first sidebar click. */
  function observeDrawer() {
    const drawer = document.querySelector('tp-yt-app-drawer#guide');
    if (!drawer || drawer === observedDrawer || !appObserver) return;
    observedDrawer = drawer;
    appObserver.observe(drawer, { attributes: true, attributeFilter: ['opened', 'persistent'] });
  }

  function attach(app) {
    appObserver = new MutationObserver(onSidebarChange);
    appObserver.observe(app, { attributes: true, attributeFilter: ['guide-persistent-and-visible', 'mini-guide-visible'] });
    observeDrawer();
  }

  function update(settings) {
    enabled = settings.enabled;
    if (!enabled) {
      snapshot = null;
      stopTracking();
      return;
    }
    if (attaching) return;
    attaching = true;
    window.addEventListener('click', onClickCapture, true);
    kit.whenElement('ytd-app').then(attach);
  }

  kit.onSettings(update);
})();
