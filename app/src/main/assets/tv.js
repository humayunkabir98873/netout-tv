/*
 * NetOut TV — in-page navigation layer.
 *
 * The site is built for mouse and touch: its cards are plain <div>s with no
 * tab order, and its layout switches on window.innerWidth and (hover: hover).
 * This script runs before the page's own scripts and gives it
 *   1. a fixed 1280px-wide "desktop" viewport, whatever the panel's density,
 *   2. hover/fine-pointer media queries, so the desktop branch is taken,
 *   3. real D-pad spatial navigation with a visible focus ring,
 *   4. Enter/Back/media-key semantics a TV remote expects.
 */
(function () {
  'use strict';

  if (window.NetOutTV && window.NetOutTV.__installed) return;

  /* -------------------------------------------------- pointer media query */

  // The site asks for (hover: hover) to decide between its desktop and touch
  // code paths. A TV reports a coarse pointer, so answer for the remote.
  function patchMatchMedia() {
    var native = window.matchMedia;
    if (!native || native.__netoutPatched) return;

    var overrides = [
      // The shell IS an installed app, not a browser tab. Without this the
      // site shows its "Get the Netout app" install prompt on top of itself.
      // (Faking "; wv)" in the user agent instead would trigger its other
      // branch: an "open in Chrome" warning. This is the honest signal.)
      [/\(\s*display-mode\s*:\s*standalone\s*\)/i, true],
      [/\(\s*display-mode\s*:\s*fullscreen\s*\)/i, true],
      [/\(\s*display-mode\s*:\s*minimal-ui\s*\)/i, false],
      [/\(\s*display-mode\s*:\s*browser\s*\)/i, false],
      [/\(\s*hover\s*:\s*hover\s*\)/i, true],
      [/\(\s*hover\s*:\s*none\s*\)/i, false],
      [/\(\s*any-hover\s*:\s*hover\s*\)/i, true],
      [/\(\s*pointer\s*:\s*fine\s*\)/i, true],
      [/\(\s*pointer\s*:\s*coarse\s*\)/i, false],
      [/\(\s*any-pointer\s*:\s*fine\s*\)/i, true]
    ];

    var patched = function (query) {
      var result = native.call(window, query);
      for (var i = 0; i < overrides.length; i++) {
        if (overrides[i][0].test(query)) {
          var forced = overrides[i][1];
          return {
            media: result.media,
            matches: forced,
            onchange: null,
            addListener: function () {},
            removeListener: function () {},
            addEventListener: function () {},
            removeEventListener: function () {},
            dispatchEvent: function () { return false; }
          };
        }
      }
      return result;
    };
    patched.__netoutPatched = true;
    try {
      window.matchMedia = patched;
    } catch (e) { /* frozen window; not fatal */ }
  }

  /* ----------------------------------------------------------------- CSS */

  var STYLE_ID = 'netout-tv-style';
  var CSS = [
    /* A focus ring the viewer can actually see from a sofa. */
    // No z-index / position here on purpose: forcing position:relative breaks
    // absolutely positioned elements, and a high z-index lifts the focused
    // card above overlays. The scale transform alone is enough to paint it
    // above its normal-flow siblings.
    '.netout-tv-focus{outline:4px solid #E50914!important;outline-offset:3px!important;',
    'border-radius:6px!important;box-shadow:0 0 0 2px rgba(0,0,0,.85),0 10px 34px rgba(229,9,20,.45)!important;',
    'transform:scale(1.06)!important;transition:transform .14s ease-out,outline-color .14s ease-out!important;}',
    '.netout-tv-focus img{filter:brightness(1.1)!important;}',
    /* Scrollbars and hover-only affordances are noise without a cursor. */
    '::-webkit-scrollbar{width:0!important;height:0!important;}',
    'html{scroll-behavior:smooth;}',
    'body{cursor:none!important;-webkit-user-select:none;user-select:none;}',
    '.scroll-button,.scroll-button-scrims{opacity:0!important;pointer-events:none!important;}',
    /* The site's PWA install / "open in Chrome" prompt is meaningless inside
       this app. display-mode:standalone already suppresses it through the
       site's own logic; this is the hard guard in case that changes. */
    '#phModal,.ph-overlay{display:none!important;visibility:hidden!important;}',
    /* Overscan safety: most TVs clip a few percent of every edge. */
    'body{padding-left:env(safe-area-inset-left,0);padding-right:env(safe-area-inset-right,0);}'
  ].join('');

  function applyStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var head = document.head || document.documentElement;
    if (!head) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    head.appendChild(style);
  }

  /* -------------------------------------------------- focusable discovery */

  var FOCUSABLE = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type=hidden])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
    '[role="button"]',
    '[onclick]',
    '.tmdb-movie-card',
    '.movie-entry-wrapper',
    '.dropdown-item',
    '.select-prof-btn',
    '.header-nav-link',
    'video',
    'iframe'
  ].join(',');

  // Controls that only make sense with a mouse.
  var EXCLUDED = ['.scroll-button', '.scroll-button-scrims', '.aro-row-toggle',
                  '[aria-hidden="true"]', '[hidden]', '.report-modal'];

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;

    var r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;

    // Closed modals stay in the DOM with opacity:0 on a *parent*, so the
    // element's own computed style looks perfectly visible. checkVisibility
    // walks the ancestor chain; fall back to doing it by hand.
    if (typeof el.checkVisibility === 'function') {
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    } else {
      var node = el;
      for (var depth = 0; node && node !== document.body && depth < 12; depth++) {
        var cs = window.getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        if (parseFloat(cs.opacity || '1') < 0.05) return false;
        node = node.parentElement;
      }
    }

    // An element with no layout box in the flow is not reachable.
    if (el.offsetParent === null && window.getComputedStyle(el).position !== 'fixed') return false;

    // Rows below the fold are legitimate targets (we scroll to them), but
    // anything parked far off-canvas by a carousel is not.
    if (r.bottom < -2000 || r.top > window.innerHeight + 4000) return false;
    if (r.right < -1500 || r.left > window.innerWidth + 1500) return false;
    return true;
  }

  function isExcluded(el) {
    // Tiny or decorative iframes (ads, beacons, hidden trailers) are not
    // navigation targets; a real player is large.
    if (el.tagName === 'IFRAME') {
      var ir = el.getBoundingClientRect();
      if (ir.width < 240 || ir.height < 180) return true;
    }
    for (var i = 0; i < EXCLUDED.length; i++) {
      if (el.matches && el.matches(EXCLUDED[i])) return true;
      if (el.closest && el.closest(EXCLUDED[i])) return true;
    }
    return false;
  }

  /**
   * The layer the viewer is actually looking at, or null for plain content.
   *
   * Two shapes occur on this site and both must be caught, or navigation
   * reaches straight through whatever is on top:
   *   - a full-screen layer, e.g. the "Who's watching?" profile gate
   *     (#profile-screen-wrapper, fixed, z 54, 1280x720);
   *   - a partial-width dialog sitting on a full-screen scrim, e.g. the title
   *     modal (#tmdb-modal, fixed, z 52, 850x720) over #overlay.modal-overlay
   *     (fixed, z 50, full screen, no focusable children).
   *
   * So: find the scrim, then take the topmost focusable-bearing fixed layer at
   * or above it. Recomputed at most every 200ms; it runs on every key press.
   */
  var overlayCache = null;
  var overlayCachedAt = 0;

  function coversViewport(r, fraction) {
    return r.width >= window.innerWidth * fraction &&
           r.height >= window.innerHeight * fraction;
  }

  function layerIsPainted(el, cs) {
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (parseFloat(cs.opacity || '1') < 0.05) return false;
    return true;
  }

  function overlayRoot() {
    var now = Date.now();
    if (now - overlayCachedAt < 200 && (overlayCache === null || document.contains(overlayCache))) {
      return overlayCache;
    }
    overlayCachedAt = now;
    overlayCache = null;

    var layers = document.querySelectorAll(
      'body > *, body > * > *, body > * > * > *, dialog[open]'
    );

    // Pass 1: the highest scrim — a full-screen layer with nothing to focus.
    var scrimZ = null;
    var i, el, cs, r, z;
    for (i = 0; i < layers.length; i++) {
      el = layers[i];
      cs = window.getComputedStyle(el);
      if (cs.position !== 'fixed') continue;
      if (!layerIsPainted(el, cs)) continue;
      r = el.getBoundingClientRect();
      if (!coversViewport(r, 0.9)) continue;
      if (el.querySelector(FOCUSABLE)) continue;
      z = parseInt(cs.zIndex, 10);
      if (isNaN(z)) z = 0;
      if (scrimZ === null || z > scrimZ) scrimZ = z;
    }

    // Pass 2: the topmost interactive layer that is on top of the page.
    var best = null;
    var bestZ = -Infinity;
    for (i = 0; i < layers.length; i++) {
      el = layers[i];
      cs = window.getComputedStyle(el);
      if (cs.position !== 'fixed' && el.tagName !== 'DIALOG') continue;
      if (!layerIsPainted(el, cs)) continue;
      if (!el.querySelector(FOCUSABLE)) continue;

      r = el.getBoundingClientRect();
      z = parseInt(cs.zIndex, 10);
      if (isNaN(z)) z = 0;

      var standsAlone = coversViewport(r, 0.85);
      var ridesOnScrim = scrimZ !== null && z >= scrimZ && r.width > 160 && r.height > 160;
      if (!standsAlone && !ridesOnScrim) continue;

      if (z >= bestZ) { bestZ = z; best = el; }
    }

    overlayCache = best;
    return best;
  }

  function candidates() {
    var scope = overlayRoot() || document;
    var all = scope.querySelectorAll(FOCUSABLE);
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!isVisible(el) || isExcluded(el)) continue;
      // Skip a wrapper when one of its own children is also a candidate.
      if (el.classList && el.classList.contains('movie-entry-wrapper') &&
          el.querySelector('.tmdb-movie-card')) continue;
      out.push(el);
    }
    return out;
  }

  /* ------------------------------------------------------------- focusing */

  var current = null;

  function setFocus(el, scroll) {
    if (!el) return;

    // Clear every stale ring, not just the one on `current`: `current` is
    // reset to null on a route change, which would otherwise orphan the class
    // on the old element and leave two rings on screen at once.
    var ringed = document.querySelectorAll('.netout-tv-focus');
    for (var i = 0; i < ringed.length; i++) {
      if (ringed[i] !== el) ringed[i].classList.remove('netout-tv-focus');
    }

    current = el;
    el.classList.add('netout-tv-focus');

    if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA|VIDEO)$/.test(el.tagName)) {
      el.setAttribute('tabindex', '-1');
    }
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }

    if (scroll !== false) {
      // 'nearest' on both axes, never 'center'.
      //
      // Centring re-scrolls every scrollable ancestor, which inside a dialog
      // drags its content sideways out of its own box (the title modal ended
      // up with scrollLeft 144, clipping "Play S1E1" off the left edge) and
      // scrolls the page behind it for no reason. 'nearest' moves the minimum
      // needed, which is also what a row carousel wants.
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      } catch (e) {
        try { el.scrollIntoView(false); } catch (e2) { /* ignore */ }
      }
    }
  }

  function centre(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r };
  }

  /**
   * Picks the nearest candidate in `dir`, preferring ones that line up with
   * the current element. The orthogonal offset is weighted heavily so that a
   * press of "down" lands in the same column rather than skating sideways.
   */
  function move(dir) {
    var list = candidates();
    if (!list.length) return false;

    if (!current || list.indexOf(current) === -1 || !isVisible(current)) {
      setFocus(list[0]);
      return true;
    }

    var from = centre(current);
    var best = null;
    var bestScore = Infinity;

    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el === current) continue;
      var to = centre(el);

      var dx = to.x - from.x;
      var dy = to.y - from.y;
      var primary, orthogonal;

      if (dir === 'left')       { primary = -dx; orthogonal = Math.abs(dy); }
      else if (dir === 'right') { primary =  dx; orthogonal = Math.abs(dy); }
      else if (dir === 'up')    { primary = -dy; orthogonal = Math.abs(dx); }
      else                      { primary =  dy; orthogonal = Math.abs(dx); }

      if (primary < 12) continue; // not actually in that direction

      // Overlapping on the cross axis is a strong signal of "same row/column".
      var overlaps = (dir === 'left' || dir === 'right')
        ? !(to.r.bottom < from.r.top + 4 || to.r.top > from.r.bottom - 4)
        : !(to.r.right < from.r.left + 4 || to.r.left > from.r.right - 4);

      var score = primary + orthogonal * 3 - (overlaps ? 1200 : 0);
      if (score < bestScore) { bestScore = score; best = el; }
    }

    if (!best) return false;
    setFocus(best);
    return true;
  }

  function activate() {
    var el = current;
    if (!el) return false;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return false;
    if (el.tagName === 'IFRAME') {
      // Hand the remote to the player until BACK is pressed.
      playerEngaged = true;
      try { el.focus(); } catch (e) { /* ignore */ }
      return true;
    }
    try {
      el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true, view: window }));
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
      el.click();
    } catch (e) {
      try { el.click(); } catch (e2) { return false; }
    }
    return true;
  }

  /* ------------------------------------------------------- video controls */

  function activeVideo() {
    var vids = document.querySelectorAll('video');
    for (var i = 0; i < vids.length; i++) {
      if (!vids[i].paused || vids[i].currentTime > 0) return vids[i];
    }
    return vids.length ? vids[0] : null;
  }

  function media(action) {
    var v = activeVideo();
    if (!v) return false;
    switch (action) {
      case 'play':   v.play(); break;
      case 'pause':  v.pause(); break;
      case 'toggle': if (v.paused) v.play(); else v.pause(); break;
      case 'ff':     v.currentTime = Math.min(v.duration || 1e9, v.currentTime + 10); break;
      case 'rw':     v.currentTime = Math.max(0, v.currentTime - 10); break;
      case 'stop':   v.pause(); v.currentTime = 0; break;
    }
    return true;
  }

  /* ----------------------------------------------------------- key events */

  function inTextField() {
    var a = document.activeElement;
    return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
  }

  // True only while the viewer has deliberately stepped into an embedded
  // player (Enter on a focused <iframe>). Autoplaying trailers take DOM focus
  // on their own; without this distinction they would swallow every key press
  // and the remote would appear dead.
  var playerEngaged = false;

  function activeIsIframe() {
    var a = document.activeElement;
    return !!a && a.tagName === 'IFRAME';
  }

  /** Takes the remote back from an embed that grabbed focus unasked. */
  function reclaimFromIframe() {
    var a = document.activeElement;
    try { if (a && a.blur) a.blur(); } catch (e) { /* ignore */ }
    if (current && isVisible(current)) {
      setFocus(current, false);
    } else {
      var list = candidates();
      if (list.length) setFocus(pickInitial(list, false), false);
    }
  }

  function onKeyDown(e) {
    if (activeIsIframe()) {
      // Deliberately inside a player: let it have the keys.
      if (playerEngaged) return;
      // Otherwise an autoplaying embed stole focus; take it back and go on.
      reclaimFromIframe();
    }

    var fs = document.fullscreenElement || document.webkitFullscreenElement;
    var video = fs && fs.tagName === 'VIDEO' ? fs : (fs ? fs.querySelector('video') : null);

    if (video) {
      switch (e.key) {
        case 'ArrowRight': media('ff'); e.preventDefault(); return;
        case 'ArrowLeft':  media('rw'); e.preventDefault(); return;
        case 'Enter':
        case ' ':          media('toggle'); e.preventDefault(); return;
        default: return;
      }
    }

    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        if (inTextField()) return; // let the caret move
        if (move(e.key === 'ArrowLeft' ? 'left' : 'right')) e.preventDefault();
        return;
      case 'ArrowUp':
      case 'ArrowDown':
        var dir = e.key === 'ArrowUp' ? 'up' : 'down';
        if (move(dir)) { e.preventDefault(); return; }
        // Nothing focusable that way yet: rows below render lazily, so scroll
        // the page, then take focus again once new content has mounted.
        nudge(dir);
        e.preventDefault();
        return;
      case 'Enter':
      case 'NumpadEnter':
        if (inTextField()) return;
        if (activate()) e.preventDefault();
        return;
    }
  }

  /**
   * Last resort when spatial navigation finds no target: move the viewport and
   * let the site's lazy rendering produce something, then focus into it.
   */
  function nudge(dir) {
    var step = Math.round(window.innerHeight * 0.6) * (dir === 'up' ? -1 : 1);
    try {
      window.scrollBy({ top: step, left: 0, behavior: 'smooth' });
    } catch (e) {
      window.scrollBy(0, step);
    }
    setTimeout(function () {
      if (!move(dir) && current && !isVisible(current)) {
        var list = candidates();
        if (list.length) setFocus(list[dir === 'up' ? 0 : list.length - 1]);
      }
    }, 360);
  }

  /* ------------------------------------------------------------ back key */

  // Returns true when the page itself consumed BACK; the shell then leaves
  // history alone. Anything else falls through to WebView.goBack().
  function handleBack() {
    if (playerEngaged) {
      playerEngaged = false;
      reclaimFromIframe();
      return true;
    }
    var fs = document.fullscreenElement || document.webkitFullscreenElement;
    if (fs) {
      (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document);
      return true;
    }
    var dialog = document.querySelector('dialog[open]');
    if (dialog) { try { dialog.close(); } catch (e) { dialog.removeAttribute('open'); } return true; }
    if (inTextField()) { document.activeElement.blur(); return true; }
    return false;
  }

  /**
   * Belt and braces for the install prompt: CSS hides it, and this clears the
   * open state so the body scroll-lock the site applies with it is released.
   */
  function suppressInstallPrompt() {
    var modal = document.getElementById('phModal') || document.querySelector('.ph-overlay');
    if (modal && modal.classList.contains('is-open')) {
      modal.classList.remove('is-open');
      modal.setAttribute('hidden', '');
      var body = document.body;
      if (body && window.getComputedStyle(body).overflow === 'hidden') {
        body.style.overflow = '';
      }
    }
  }

  /* ------------------------------------------------------------- bootstrap */

  /**
   * Chooses where focus should land when it has to be re-established.
   *
   * Right after a route change the interesting thing is the primary action of
   * whatever just opened (the showcase's Play button); at rest it is a poster,
   * so the first press feels like content rather than chrome.
   */
  function pickInitial(list, afterRouteChange) {
    var i;
    if (afterRouteChange) {
      // Inside a title modal the primary action is a link reading "Play S1E1".
      for (i = 0; i < list.length; i++) {
        if (/^play\b/i.test((list[i].textContent || '').trim())) return list[i];
      }
      var primary = document.querySelector(
        '#gms-play-button, .gms-play-button, .gms-action-button'
      );
      if (primary && list.indexOf(primary) !== -1) return primary;
    }
    for (i = 0; i < list.length; i++) {
      if (list[i].classList && list[i].classList.contains('tmdb-movie-card')) return list[i];
    }
    return list[0];
  }

  var refreshTimer = null;
  var lastRefocusAt = 0;
  var lastHref = location.href;

  /**
   * Throttled, deliberately NOT debounced.
   *
   * An autoplaying trailer mutates the DOM many times a second. A debounce
   * would have its timer reset on every mutation and never fire at all, which
   * leaves the focus ring stranded exactly when the page is busiest.
   */
  function scheduleRefocus() {
    if (refreshTimer) return;
    var wait = Math.max(0, 250 - (Date.now() - lastRefocusAt));
    refreshTimer = setTimeout(function () {
      refreshTimer = null;
      lastRefocusAt = Date.now();
      applyStyle();
      suppressInstallPrompt();

      // A route change means the page swapped its main content underneath us;
      // keeping focus (and therefore the scroll position) on the old element
      // would drag the viewer straight back off the new view.
      var routeChanged = location.href !== lastHref;
      if (routeChanged) {
        lastHref = location.href;
        current = null;
      }

      var list = candidates();
      // Focus must also move when a layer opens or closes: the old element can
      // still be perfectly visible yet no longer be part of the active scope.
      var leftScope = current !== null && list.indexOf(current) === -1;

      if (!current || leftScope || !isVisible(current) || !document.contains(current)) {
        if (list.length) setFocus(pickInitial(list, routeChanged), routeChanged || leftScope);
      }
    }, wait);
  }

  /** The site routes client-side, so history calls are the navigation signal. */
  function watchRouting() {
    ['pushState', 'replaceState'].forEach(function (name) {
      var original = history[name];
      if (typeof original !== 'function' || original.__netoutWrapped) return;
      var wrapped = function () {
        var result = original.apply(this, arguments);
        scheduleRefocus();
        return result;
      };
      wrapped.__netoutWrapped = true;
      try { history[name] = wrapped; } catch (e) { /* non-writable; observer still covers us */ }
    });
    window.addEventListener('popstate', scheduleRefocus);
    window.addEventListener('hashchange', scheduleRefocus);
  }

  function start() {
    applyStyle();
    suppressInstallPrompt();
    watchRouting();
    document.addEventListener('keydown', onKeyDown, true);

    if (window.MutationObserver) {
      // Attributes matter as much as children here: overlays such as the
      // profile gate open and close by toggling a class, which would
      // otherwise strand focus on an element that just became invisible.
      new MutationObserver(scheduleRefocus).observe(
        document.documentElement,
        {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'open']
        }
      );
    }

    // Watchdog: whatever the page does, never leave focus on something the
    // viewer cannot see. Cheap enough to run continuously.
    setInterval(function () {
      if (current && !isVisible(current)) scheduleRefocus();
    }, 700);
    window.addEventListener('resize', scheduleRefocus);
    scheduleRefocus();
  }

  patchMatchMedia();

  window.NetOutTV = {
    __installed: true,
    handleBack: handleBack,
    media: media,
    focusFirst: function () { current = null; scheduleRefocus(); },
    move: move,
    activate: activate
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
