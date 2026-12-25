/*
 * Floatplane fuer Samsung Tizen TVs (TizenBrew "mods"-Modul)  v1.1.0
 *
 *  - Sichtbarer Fokusrahmen + Beschriftung, damit man mit der Fernbedienung
 *    immer sieht, wo man gerade steht (auch fuer Elemente ohne tabindex).
 *  - Eigene Player-Leiste (laeuft nur, wenn ein Video laeuft): Play/Pause,
 *    -10s / +10s, Vollbild, Qualitaet, Zurueck. Leiste erscheint per OK oder
 *    Pfeil unten und verschwindet automatisch nach 4 s, liegt nie auf dem
 *    Videobild (dunkles Band am unteren Rand, Video bleibt sichtbar).
 *  - Vollbild: klickt den Vollbild-Knopf des Floatplane-Players, fallback
 *    requestFullscreen auf dem Video.
 *  - Qualitaet: sucht die Qualitaets-Optionen des Players (2160p/4K, 1440p,
 *    1080p ...) und waehlt die hoechste, sonst oeffnet es das Zahnrad und
 *    sucht erneut.
 *  - Fernbedienung ohne Farbtasten: nur D-Pad, OK, Zurueck, Media, Play/Pause.
 *
 * Ziel: Tizen-Chromium (Chrome 69+), daher ES5-Stil.
 */
(function () {
  if (window.__floatplaneTizenLoaded) return;
  window.__floatplaneTizenLoaded = true;

  var FOCUSABLE =
    'a[href], button, input:not([type="hidden"]), select, textarea, ' +
    '[role="button"], [role="link"], [role="tab"], [tabindex], ' +
    '[onclick], summary, [aria-label], [title]';
  var FOCUS_CLASS = 'fp-tv-focus';
  var active = null;

  /* ---------- Styles ---------- */
  var css = document.createElement('style');
  css.textContent =
    'html,body{overflow-y:auto!important;overflow-x:hidden!important;}' +
    'html::-webkit-scrollbar,body::-webkit-scrollbar{width:0!important;height:0!important;}' +
    '.' + FOCUS_CLASS +
    '{outline:6px solid #00c2ff!important;outline-offset:4px!important;' +
    'border-radius:6px!important;box-shadow:0 0 0 3px #000,0 0 18px 4px rgba(0,194,255,.8)!important' +
    ';transform:scale(1.02)!important;transition:transform .08s;}' +
    '#fp-tv-hint{position:fixed;left:16px;bottom:16px;z-index:2147483647;' +
    'background:rgba(0,0,0,.8);color:#fff;font:14px/1.4 sans-serif;' +
    'padding:6px 10px;border-radius:6px;pointer-events:none;' +
    'transition:opacity .4s;opacity:1;}' +
    '#fp-tv-toast{position:fixed;left:50%;top:8%;transform:translateX(-50%);' +
    'z-index:2147483647;background:rgba(0,0,0,.85);color:#fff;font:22px/1.3 sans-serif;' +
    'padding:10px 22px;border-radius:10px;pointer-events:none;opacity:0;' +
    'transition:opacity .25s;}' +
    '#fp-tv-toast.on{opacity:1;}' +
    '#fp-tv-bar{position:fixed;left:0;right:0;bottom:0;z-index:2147483646;' +
    'display:flex;gap:10px;justify-content:center;align-items:center;' +
    'padding:14px 10px;background:rgba(0,0,0,.82);' +
    'font:20px/1 sans-serif;color:#fff;transition:opacity .2s;}' +
    '#fp-tv-bar.off{opacity:0;pointer-events:none;height:0;padding:0;overflow:hidden;}' +
    '.fp-tv-btn{background:#222;border:2px solid #444;border-radius:10px;' +
    'color:#fff;font:20px/1 sans-serif;padding:12px 18px;white-space:nowrap;}' +
    '.fp-tv-btn.sel{border-color:#00c2ff;background:#004a66;' +
    'box-shadow:0 0 14px rgba(0,194,255,.8);}';
  (document.head || document.documentElement).appendChild(css);

  var hint = document.createElement('div');
  hint.id = 'fp-tv-hint';
  hint.textContent = 'OK = Klick  ·  Zurueck = Seite zurueck  ·  Video: OK = Leiste';
  document.documentElement.appendChild(hint);
  setTimeout(function () { hint.style.opacity = '0'; }, 6000);

  var toast = document.createElement('div');
  toast.id = 'fp-tv-toast';
  document.documentElement.appendChild(toast);
  var toastTimer = null;
  function showToast(txt) {
    toast.textContent = txt;
    toast.className = 'on';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.className = ''; }, 2000);
  }

  /* ---------- Sichtbarkeit / Fokus ---------- */
  function isVisible(el) {
    if (!el) return false;
    if (el.offsetParent === null && el.tagName !== 'VIDEO') return false;
    var r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    var st = window.getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') return false;
    return true;
  }

  function isClickable(el) {
    if (!el || !el.tagName) return false;
    if (el.disabled) return false;
    var st = window.getComputedStyle(el);
    if (st.pointerEvents === 'none') return false;
    return st.cursor === 'pointer' || el.tagName === 'A' || el.tagName === 'BUTTON' ||
      el.tagName === 'INPUT' || el.getAttribute('role') === 'button' ||
      el.hasAttribute('onclick') || el.hasAttribute('tabindex');
  }

  function focusables() {
    var raw = Array.prototype.slice.call(document.querySelectorAll(FOCUSABLE));
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var el = raw[i];
      if (!isVisible(el)) continue;
      if (el.id === 'fp-tv-bar' || el.id === 'fp-tv-toast' || el.id === 'fp-tv-hint') continue;
      if (isClickable(el)) out.push(el);
    }
    return out;
  }

  function setActive(el) {
    if (active && active.classList) active.classList.remove(FOCUS_CLASS);
    active = el;
    if (!el) return;
    if (el.classList) el.classList.add(FOCUS_CLASS);
    if (el.tabIndex < 0 && el.tagName !== 'VIDEO') {
      try { el.setAttribute('tabindex', '-1'); } catch (e) {}
    }
    try { el.focus({ preventScroll: true }); }
    catch (e) { try { el.focus(); } catch (e2) {} }
    try { el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); }
    catch (e3) { try { el.scrollIntoView(true); } catch (e4) {} }
  }

  function rectOf(el) {
    var r = el.getBoundingClientRect();
    return {
      cx: r.left + r.width / 2, cy: r.top + r.height / 2,
      left: r.left, right: r.right, top: r.top, bottom: r.bottom,
      w: r.width, h: r.height
    };
  }

  function pickDirection(dir) {
    var all = focusables();
    if (!all.length) return null;
    if (!active || all.indexOf(active) === -1) return all[0];
    var a = rectOf(active), best = null, bestScore = Infinity;
    for (var i = 0; i < all.length; i++) {
      var cand = all[i];
      if (cand === active) continue;
      var c = rectOf(cand), dx = c.cx - a.cx, dy = c.cy - a.cy, p, s;
      if (dir === 'right') {
        if (c.left < a.right - a.w * 0.25) continue;
        p = c.left - a.right; s = Math.abs(dy);
      } else if (dir === 'left') {
        if (c.right > a.left + a.w * 0.25) continue;
        p = a.left - c.right; s = Math.abs(dy);
      } else if (dir === 'down') {
        if (c.top < a.bottom - a.h * 0.25) continue;
        p = c.top - a.bottom; s = Math.abs(dx);
      } else {
        if (c.bottom > a.top + a.h * 0.25) continue;
        p = a.top - c.bottom; s = Math.abs(dx);
      }
      if (p < -4) p = 0;
      var score = p + s * 2.5;
      if (score < bestScore) { bestScore = score; best = cand; }
    }
    return best;
  }

  function navigate(dir) {
    var next = pickDirection(dir);
    if (next) setActive(next);
  }

  /* ---------- Video ---------- */
  function currentVideo() {
    var vids = Array.prototype.slice.call(document.querySelectorAll('video'));
    for (var i = 0; i < vids.length; i++) {
      if (!vids[i].paused || vids[i].currentTime > 0) return vids[i];
    }
    return vids.length ? vids[0] : null;
  }
  function videoPlaying() {
    var v = currentVideo();
    if (!v) return false;
    return !v.paused && !v.ended && v.readyState > 2;
  }
  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function togglePlay() {
    var v = currentVideo();
    if (!v) return;
    if (v.paused) { v.play(); showToast('Play'); } else { v.pause(); showToast('Pause'); }
  }

  function seek(delta) {
    var v = currentVideo();
    if (!v) return;
    var d = v.duration;
    v.currentTime = Math.max(0, Math.min(isFinite(d) ? d : v.currentTime + delta, v.currentTime + delta));
    showToast(delta > 0 ? '+10 s' : '−10 s');
  }

  /* ---------- Vollbild ---------- */
  function findSiteButton(re) {
    var els = Array.prototype.slice.call(document.querySelectorAll('button,[role="button"],[aria-label],[title]'));
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var s = (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') +
        ' ' + (el.innerText || '');
      if (re.test(s) && isVisible(el)) return el;
    }
    return null;
  }

  function toggleFullscreen() {
    if (isFullscreen()) {
      try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {}
      showToast('Vollbild aus');
      return;
    }
    var btn = findSiteButton(/full ?screen|fullscreen|vollbild/i);
    if (btn) {
      btn.click();
      showToast('Vollbild');
      return;
    }
    var v = currentVideo();
    if (v) {
      var el = v.parentElement || v;
      var req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) { try { req.call(el); showToast('Vollbild'); return; } catch (e) {} }
    }
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen();
      showToast('Vollbild');
    }
  }

  /* ---------- Qualitaet ---------- */
  function findQualityLabels() {
    var re = /^\s*(2160p?|4k|1440p?|1080p?|720p?|480p?|360p?|auto|quelle|source)\s*$/i;
    var out = [];
    var all = document.querySelectorAll('button,[role="button"],[role="menuitem"],li,div,span');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!isVisible(el)) continue;
      var t = (el.innerText || '').trim();
      if (t.length > 14 || !re.test(t)) continue;
      // nur kleinste passende Elemente (kein Container mit Untertexten)
      if (el.children.length > 0) continue;
      out.push({ el: el, label: t });
    }
    return out;
  }

  function qualityRank(label) {
    var m = label.toLowerCase().match(/(\d{3,4})/);
    if (m) return Number(m[1]);
    if (/4k/.test(label)) return 2160;
    if (/auto|quelle|source/.test(label)) return 1;
    return 0;
  }

  function applyBestQuality() {
    var items = findQualityLabels().sort(function (a, b) {
      return qualityRank(b.label) - qualityRank(a.label);
    });
    if (items.length) {
      items[0].el.click();
      showToast('Qualitaet: ' + items[0].label);
      return;
    }
    var gear = findSiteButton(/quality|qualitaet|qualit|settings|einstellungen|resolution|zahnrad/i);
    if (gear) {
      gear.click();
      showToast('Qualitaet ...');
      setTimeout(function () {
        var items2 = findQualityLabels().sort(function (a, b) {
          return qualityRank(b.label) - qualityRank(a.label);
        });
        if (items2.length) {
          items2[0].el.click();
          showToast('Qualitaet: ' + items2[0].label);
        } else {
          showToast('Keine Qualitaets-Optionen gefunden');
        }
      }, 900);
    } else {
      showToast('Kein Qualitaets-Menue gefunden');
    }
  }

  /* ---------- Eigene Player-Leiste ---------- */
  var bar, barButtons = [], barIdx = 0, barVisible = false, barTimer = null;

  function buildBar() {
    if (bar) return;
    bar = document.createElement('div');
    bar.id = 'fp-tv-bar';
    bar.className = 'off';
    var defs = [
      { t: '⏯ Play/Pause', f: togglePlay },
      { t: '−10 s', f: function () { seek(-10); } },
      { t: '+10 s', f: function () { seek(10); } },
      { t: '⛶ Vollbild', f: toggleFullscreen },
      { t: 'Qualitaet', f: applyBestQuality },
      { t: '↩ Zurueck', f: function () { closeBar(); } }
    ];
    for (var i = 0; i < defs.length; i++) {
      var b = document.createElement('button');
      b.className = 'fp-tv-btn';
      b.textContent = defs[i].t;
      (function (idx) {
        b.addEventListener('click', function (ev) {
          ev.preventDefault(); ev.stopPropagation();
          selectBar(idx, true);
        });
      })(i);
      bar.appendChild(b);
      barButtons.push({ el: b, f: defs[i].f });
    }
    document.documentElement.appendChild(bar);
    selectBar(0, false);
  }

  function selectBar(idx, run) {
    barIdx = (idx + barButtons.length) % barButtons.length;
    for (var i = 0; i < barButtons.length; i++) {
      barButtons[i].el.className = 'fp-tv-btn' + (i === barIdx ? ' sel' : '');
    }
    if (run) barButtons[barIdx].f();
  }

  function openBar() {
    buildBar();
    barVisible = true;
    bar.className = '';
    if (barTimer) clearTimeout(barTimer);
    barTimer = setTimeout(closeBar, 4000);
  }
  function closeBar() {
    if (!bar) return;
    barVisible = false;
    bar.className = 'off';
    if (barTimer) clearTimeout(barTimer);
  }
  function barAlive() { return barVisible; }

  /* ---------- Tasten ---------- */
  var KEY_BACK = 10009;
  var KEY_PLAY = 415, KEY_PAUSE = 19, KEY_PLAYPAUSE = 10252;
  var KEY_FF = 417, KEY_RW = 412;

  function onKey(e) {
    var t = e.target;
    var typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    var k = e.keyCode;

    // --- Leiste offen: nur Leiste steuern ---
    if (barAlive()) {
      if (k === 37) { selectBar(barIdx - 1, false); e.preventDefault(); return; }
      if (k === 39) { selectBar(barIdx + 1, false); e.preventDefault(); return; }
      if (k === 13) { selectBar(barIdx, true); e.preventDefault(); return; }
      if (k === KEY_BACK || k === 38 || k === 40) { closeBar(); e.preventDefault(); return; }
      if (k === KEY_PLAY || k === KEY_PLAYPAUSE || k === KEY_PAUSE) { togglePlay(); e.preventDefault(); return; }
      if (k === KEY_FF) { seek(10); e.preventDefault(); return; }
      if (k === KEY_RW) { seek(-10); e.preventDefault(); return; }
      return;
    }

    // --- Video laeuft: D-Pad = Player, OK/Unten = Leiste ---
    if (videoPlaying() || isFullscreen()) {
      if (k === 40 || k === 13 || k === 38 || k === KEY_PLAY || k === KEY_PLAYPAUSE) {
        if (k === 13 || k === 40) openBar(); else togglePlay();
        e.preventDefault(); return;
      }
      if (k === 37) { seek(-10); e.preventDefault(); return; }
      if (k === 39) { seek(10); e.preventDefault(); return; }
      if (k === KEY_RW) { seek(-10); e.preventDefault(); return; }
      if (k === KEY_FF) { seek(10); e.preventDefault(); return; }
      if (k === KEY_PAUSE) { var vp = currentVideo(); if (vp) vp.pause(); e.preventDefault(); return; }
      if (k === KEY_BACK) {
        if (isFullscreen()) { toggleFullscreen(); }
        else { window.history.back(); }
        e.preventDefault(); return;
      }
      return;
    }

    // --- Normale Seitennavigation ---
    switch (k) {
      case 37: if (typing) return; navigate('left'); e.preventDefault(); break;
      case 39: if (typing) return; navigate('right'); e.preventDefault(); break;
      case 38: if (typing) return; navigate('up'); e.preventDefault(); break;
      case 40: if (typing) return; navigate('down'); e.preventDefault(); break;
      case 13:
        if (typing) return;
        if (active) {
          if (active.tagName === 'VIDEO') togglePlay();
          else if (typeof active.click === 'function') active.click();
          else active.focus();
          e.preventDefault();
        }
        break;
      case KEY_BACK:
        if (typing) t.blur();
        else if (window.history.length > 1) window.history.back();
        else { try { tizen.application.getCurrentApplication().exit(); } catch (ex) {} }
        e.preventDefault();
        break;
      case KEY_PLAY: case KEY_PLAYPAUSE: togglePlay(); e.preventDefault(); break;
      case KEY_PAUSE:
        var vp2 = currentVideo(); if (vp2) vp2.pause(); e.preventDefault(); break;
      case KEY_FF: seek(10); e.preventDefault(); break;
      case KEY_RW: seek(-10); e.preventDefault(); break;
      default: break;
    }
  }

  /* ---------- Fokus nachziehen ---------- */
  function ensureFocus() {
    if (videoPlaying() || isFullscreen()) return;
    if (!active || !document.contains(active) || !isVisible(active)) {
      var all = focusables();
      if (all.length) setActive(all[0]);
    }
  }

  document.addEventListener('keydown', onKey, true);

  var mo = new MutationObserver(function () { if (!active) ensureFocus(); });
  mo.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(ensureFocus, 1500);
  setTimeout(ensureFocus, 4000);
  setTimeout(ensureFocus, 8000);

  document.addEventListener('focusin', function (ev) {
    var el = ev.target;
    if (el && el.nodeType === 1 && isVisible(el) && !/^fp-tv-/.test(el.id || '')) {
      if (active && active !== el && active.classList) active.classList.remove(FOCUS_CLASS);
      active = el;
      if (el.classList) el.classList.add(FOCUS_CLASS);
    }
  }, true);
})();
