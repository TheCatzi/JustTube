/*
 * YouTube settings changed through its own config flags.
 *
 * Runs in the page (manifest "world": "MAIN") because it changes YouTube's
 * config (ytcfg's EXPERIMENT_FLAGS). While JustTube is on:
 * - The sidebar docks in windows down to 792px wide (YouTube: 1313px), so
 *   JustTube's icon rail and ☰ work the same when zoomed in. Below that
 *   YouTube shows a small bar with four icons and opens the sidebar over the
 *   page.
 * - Ambient mode starts off. YouTube's Ambient mode switch in the player's ⚙
 *   menu still turns it on, and YouTube remembers that choice.
 * - With "Hide YouTube's AI features", the search box is YouTube's plain one
 *   (no "Ask YouTube" button, "Search" as its placeholder). layout.css also
 *   hides anything extra in the box in case YouTube ignores these flags.
 * With JustTube off (or the setting off), YouTube's own values come back.
 */
(() => {
  'use strict';

  const root = document.documentElement;
  const GUIDE = 'kevlar_persistent_guide_width_threshold';
  const always = () => true;
  const hideAi = () => root.getAttribute('data-jt-hide-ai') === 'on';
  // [flag, value while JustTube is on, when it applies]
  const OURS = [
    [GUIDE, 791, always],
    ['web_watch_cinematics_disabled_by_default', true, always],
    ['ablate_ai_searchbox_appearance', true, hideAi],
    ['enable_ai_searchbox_ux', false, hideAi],
    ['enable_ai_searchbox_client_changes', false, hideAi],
    ['desktop_enable_unified_search_panel', false, hideAi],
    ['enable_ai_mode_searchbox_entrypoint', false, hideAi],
    ['enable_ai_search_multimodal_entrypoint', false, hideAi],
    ['enable_ask_youtube_button_all_searchbox_states', false, hideAi],
    ['enable_ask_youtube_button_on_srp', false, hideAi],
    ['enable_ask_youtube_button_on_unfocused_watch', false, hideAi],
    ['enable_ai_suggest_web', false, hideAi],
    ['enable_ai_suggest_chip_ui', false, hideAi],
  ];
  const original = {};

  function flags() {
    try {
      return window.ytcfg?.get?.('EXPERIMENT_FLAGS') || null;
    } catch {
      return null;
    }
  }

  function apply() {
    const f = flags();
    if (!f) return;
    const on = root.getAttribute('data-jt') === 'on';
    let guideChanged = false;
    for (const [key, value, applies] of OURS) {
      if (!(key in original)) original[key] = f[key];
      const want = on && applies() ? value : original[key];
      if (f[key] === want) continue;
      if (want === undefined) delete f[key];
      else f[key] = want;
      if (key === GUIDE) guideChanged = true;
    }
    // Once the page is built, YouTube decides on the sidebar again only on a
    // new page or a resize, so ask it to now. Only where it docks the sidebar
    // at all (not on a video's page or the settings pages).
    if (!guideChanged) return;
    const app = document.querySelector('ytd-app');
    const drawer = document.querySelector('tp-yt-app-drawer#guide');
    if (app && (app.hasAttribute('mini-guide-visible') || drawer?.hasAttribute('persistent'))) {
      document.dispatchEvent(new CustomEvent('yt-guide-show'));
    }
  }

  // YouTube's config is set by scripts in the page as it loads, so check
  // after each change until the page has loaded.
  const loading = new MutationObserver(apply);
  loading.observe(root, { childList: true, subtree: true });
  window.addEventListener('load', () => {
    loading.disconnect();
    apply();
  }, { once: true });

  // JustTube or one of its settings turned on or off. The search box picks
  // the change up when YouTube next builds it (a reload).
  new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ['data-jt', 'data-jt-hide-ai'] });
})();
