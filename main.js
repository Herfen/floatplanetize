/*
 * Floatplane fuer Samsung Tizen TVs (TizenBrew "mods"-Modul)
 * Injiziert D-Pad-Navigation, Enter-Klick, Zurueck-Taste und Media-Tasten
 * auf floatplane.com. Login-Cookies bleiben im TV-Browser gespeichert.
 *
 * Ziel-Browser: Tizen-Chromium (Chrome 69+). Deshalb ES5-Stil, kein ?., kein ??.
 */
(function () {
  if (window.__floatplaneTizenLoaded) return;
  window.__floatplaneTizenLoaded = true;

  var FOCUSABLE =
    'a[href], button, input:not([type="hidden"]), select, textarea, ' +
    '[role="button"], [role="link"], [role="tab"], [tabindex], video, ' +
    '[onclick], summary';

  var FOCUS_CLASS = 'fp-tv-focus';
  var active = null;

  /* ---------- Styles ---------- */
  var css = document.createElement('style');
  css.textContent =
    'html,body{overflow-y:auto!important;overflow-x:hidden!important;}' +
    'html::-webkit-scrollbar,body::-webkit-scrollbar{width:0!important;height:0!important;}' +
    '.' + FOCUS_CLASS +
    '{outline:4px solid #00aeef!important;outline-offset:3px!important;' +
    'border-radius:4px!important;box-shadow:0 0 0 2px rgba(0,0,0,.6)!important;}' +
    '#fp-tv-hint{position:fixed;left:16px;bottom:16px;z-index:2147483647;' +
    'background:rgba(0,0,0,.75);color:#fff;font:14px/1.4 sans-serif;' +
    'padding:6px 10px;border-radius:6px;pointer-events:none;' +
    'transition:opacity .4s;opacity:1;}';
  (document.head || document.documentElement).appendChild(css);

  var hint = document.createElement('div');
  hint.id = 'fp-tv-hint';
  hint.textContent = 'OK = Klick  ·  Zurueck = Seite zurueck  ·  Farbtasten: Grün Maus';
  document.documentElement.appendChild(hint);
  setTimeout(function () {
    hint.style.opacity = '0';
  }, 6000);

  /* ---------- Helpers ---------- */
  function isVisible(el) {
    if (!el) return false;
    if (el.offsetParent === null && el.tagName !== 'VIDEO') return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var st = window.getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0')
      return false;
    return true;
  }

  function focusables() {
    var list = Array.prototype.slice.call(document.querySelectorAll(FOCUSABLE));
    return list.filter(isVisible);
  }

  function setActive(el) {
    if (active && active.classList) active.classList.remove(FOCUS_CLASS);
    active = el;
    if (!el) return;
    if (el.classList) el.classList.add(FOCUS_CLASS);
    if (el.tabIndex < 0 && el.tagName !== 'VIDEO') {
      try {
        el.setAttribute('tabindex', '-1');
      } catch (e) {}
    }
    try {
      el.focus({ preventScroll: true });
    } catch (e) {
      try {
        el.focus();
      } catch (e2) {}
    }
    try {
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    } catch (e3) {
      try {
        el.scrollIntoView(true);
      } catch (e4) {}
    }
  }

  function rectOf(el) {
    var r = el.getBoundingClientRect();
    return {
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      w: r.width,
      h: r.height
    };
  }

  function pickDirection(dir) {
    var all = focusables();
    if (!all.length) return null;
    if (!active || all.indexOf(active) === -1) {
      return all[0];
    }
    var a = rectOf(active);
    var best = null;
    var bestScore = Infinity;

    for (var i = 0; i < all.length; i++) {
      var cand = all[i];
      if (cand === active) continue;
      var c = rectOf(cand);
      var dx = c.cx - a.cx;
      var dy = c.cy - a.cy;
      var primary, secondary;

      if (dir === 'right') {
        if (c.left < a.right - a.w * 0.25) continue;
        primary = c.left - a.right;
        secondary = Math.abs(dy);
      } else if (dir === 'left') {
        if (c.right > a.left + a.w * 0.25) continue;
        primary = a.left - c.right;
        secondary = Math.abs(dy);
      } else if (dir === 'down') {
        if (c.top < a.bottom - a.h * 0.25) continue;
        primary = c.top - a.bottom;
        secondary = Math.abs(dx);
      } else {
        if (c.bottom > a.top + a.h * 0.25) continue;
        primary = a.top - c.bottom;
        secondary = Math.abs(dx);
      }

      if (primary < -4) primary = 0;
      var score = primary + secondary * 2.5;
      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    return best;
  }

  function navigate(dir) {
    var next = pickDirection(dir);
    if (next) setActive(next);
  }

  function currentVideo() {
    var vids = Array.prototype.slice.call(document.querySelectorAll('video'));
    for (var i = 0; i < vids.length; i++) {
      if (!vids[i].paused || vids[i].currentTime > 0) return vids[i];
    }
    return vids.length ? vids[0] : null;
  }

  function togglePlay() {
    var v = currentVideo();
    if (!v) return;
    if (v.paused) v.play();
    else v.pause();
  }

  /* ---------- Tizen Kennungen ---------- */
  var KEY_BACK = 10009;
  var KEY_PLAY = 415;
  var KEY_PAUSE = 19;
  var KEY_PLAYPAUSE = 10252;
  var KEY_STOP = 413;
  var KEY_FF = 417;
  var KEY_RW = 412;
  var KEY_GREEN = 404;
  var KEY_RED = 403;
  var KEY_YELLOW = 405;
  var KEY_BLUE = 406;

  function onKey(e) {
    // Nur eingreifen, wenn der Fokus nicht in einem Eingabefeld steckt.
    var t = e.target;
    var typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

    switch (e.keyCode) {
      case 37: // Left
        if (typing) return;
        navigate('left');
        e.preventDefault();
        break;
      case 39: // Right
        if (typing) return;
        navigate('right');
        e.preventDefault();
        break;
      case 38: // Up
        if (typing) return;
        navigate('up');
        e.preventDefault();
        break;
      case 40: // Down
        if (typing) return;
        navigate('down');
        e.preventDefault();
        break;
      case 13: // Enter / OK
        if (typing) return; // Eingabefeld: Standardverhalten
        if (active) {
          if (active.tagName === 'VIDEO') {
            togglePlay();
          } else if (typeof active.click === 'function') {
            active.click();
          } else {
            active.focus();
          }
          e.preventDefault();
        }
        break;
      case KEY_BACK:
        if (typing) {
          t.blur();
        } else if (window.history.length > 1) {
          window.history.back();
        } else {
          try {
            tizen.application.getCurrentApplication().exit();
          } catch (ex) {}
        }
        e.preventDefault();
        break;

      case KEY_PLAY:
      case KEY_PLAYPAUSE:
        togglePlay();
        e.preventDefault();
        break;
      case KEY_PAUSE:
        var vp = currentVideo();
        if (vp) vp.pause();
        e.preventDefault();
        break;
      case KEY_FF:
      case 33: // Channel Up = +10 s
        var vf = currentVideo();
        if (vf) vf.currentTime = Math.min(vf.currentTime + 10, vf.duration || vf.currentTime + 10);
        e.preventDefault();
        break;
      case KEY_RW:
      case 34: // Channel Down = -10 s
        var vr = currentVideo();
        if (vr) vr.currentTime = Math.max(vr.currentTime - 10, 0);
        e.preventDefault();
        break;
      case KEY_GREEN:
        document.body.style.cursor =
          document.body.style.cursor === 'none' ? 'default' : 'none';
        e.preventDefault();
        break;
      default:
        break;
    }
  }

  /* ---------- Fokus initial setzen ---------- */
  function ensureFocus() {
    if (!active || !document.contains(active) || !isVisible(active)) {
      var all = focusables();
      if (all.length) setActive(all[0]);
    }
  }

  document.addEventListener('keydown', onKey, true);

  // Nach spaetem Rendern (React) Fokus nachziehen.
  var mo = new MutationObserver(function () {
    if (!active) ensureFocus();
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(ensureFocus, 1500);
  setTimeout(ensureFocus, 4000);

  // Klick mit Maus/Touch soll den Fokus nachfuehren.
  document.addEventListener(
    'focusin',
    function (ev) {
      var el = ev.target;
      if (el && el.nodeType === 1 && isVisible(el)) {
        if (active && active !== el && active.classList) active.classList.remove(FOCUS_CLASS);
        active = el;
        if (el.classList) el.classList.add(FOCUS_CLASS);
      }
    },
    true
  );
})();
