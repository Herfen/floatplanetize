/*
 * Floatplane fuer Samsung Tizen TVs (TizenBrew "mods"-Modul)  v1.3.0
 *
 *  v1.3: stabilere Fokuserkennung (Videoplayer vor dem Abspielen ist oft nur
 *  ein Poster-Kasten mit Play-Button, kein <video>), Richtungs-Navigation mit
 *  Fallback, Player-Leiste oeffnet zuverlaessig sobald ein Video laeuft,
 *  Vollbild per CSS + Video an body gehaengt.
 *
 *  - Blauer Fokusrahmen auf allem Klickbaren (Links, Buttons, Karten, Thumbs,
 *    Player-Flaeche, Eingabefelder).
 *  - OK: klickt das Element; auf der Player-Flaeche startet es das Video.
 *  - Laeuft ein Video: OK/Unten oeffnet Leiste (Play/Pause, -10 s, +10 s,
 *    Vollbild, Qualitaet, Zurueck); Links/Rechts spulen; Zurueck verlaesst
 *    Vollbild bzw. geht eine Seite zurueck.
 *  - Leiste verschwindet nach 4,5 s, liegt nie auf dem Videobild.
 *  - Qualitaet: hoechste sichtbare Stufe einmal pro Video automatisch,
 *    zusaetzlich per Leisten-Knopf.
 *
 *  Ziel: Tizen-Chromium (Chrome 69+), daher ES5-Stil.
 */
(function () {
  if (window.__floatplaneTizenLoaded) return;
  window.__floatplaneTizenLoaded = true;

  var FOCUS_CLASS = 'fp-tv-focus';
  var FS_CLASS = 'fp-tv-fs';
  var active = null;

  /* ---------- Styles ---------- */
  var css = document.createElement('style');
  css.textContent =
    'html,body{overflow-y:auto!important;overflow-x:hidden!important;}' +
    'html::-webkit-scrollbar,body::-webkit-scrollbar{width:0!important;height:0!important;}' +
    '.' + FOCUS_CLASS +
    '{outline:6px solid #00c2ff!important;outline-offset:4px!important;' +
    'border-radius:6px!important;box-shadow:0 0 0 3px #000,0 0 18px 4px rgba(0,194,255,.8)!important}' +
    'html.fp-tv-fson,html.fp-tv-fson body{background:#000!important;}' +
    '.' + FS_CLASS +
    '{position:fixed!important;top:0!important;left:0!important;' +
    'width:100vw!important;height:100vh!important;max-width:none!important;' +
    'z-index:2147483000!important;object-fit:contain!important;' +
    'background:#000!important;}' +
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
  hint.textContent = 'OK = Klick / Video  ·  Zurueck = zurueck';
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

  /* ---------- Sichtbarkeit ---------- */
  function isVisible(el) {
    if (!el) return false;
    if (el.tagName !== 'VIDEO' && el.tagName !== 'BODY' && el.tagName !== 'HTML' &&
      el.offsetParent === null) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    var st = window.getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') return false;
    return true;
  }

  function isBigVideoEl(el) {
    if (!el || el.tagName !== 'VIDEO') return false;
    if (!isVisible(el)) return false;
    var r = el.getBoundingClientRect();
    return r.width >= window.innerWidth * 0.3 && r.height >= window.innerHeight * 0.15;
  }

  var allVideos = [];
  function refreshVideos() {
    var v = document.querySelectorAll('video');
    allVideos = Array.prototype.slice.call(v);
  }

  function bigVideo() {
    refreshVideos();
    var best = null, bestArea = 0;
    for (var i = 0; i < allVideos.length; i++) {
      var v = allVideos[i];
      if (!isBigVideoEl(v)) continue;
      var r = v.getBoundingClientRect();
      var area = r.width * r.height;
      if (area > bestArea) { bestArea = area; best = v; }
    }
    return best;
  }

  /* ---------- Player-Flaeche ---------- */
  // Der Player ist vor dem Abspielen oft nur ein grosser Poster-Kasten mit
  // Play-Symbol, kein <video>. Wir suchen ein grosses, klickbares Element im
  // oberen Seitenbereich, das ein Video/Poster enthaelt.
  function playerSurface() {
    var bv = bigVideo();
    if (bv) return bv;
    var cands = document.querySelectorAll('div,section,article,figure,picture');
    var best = null, bestArea = 0;
    for (var i = 0; i < cands.length; i++) {
      var el = cands[i];
      if (el.children.length > 40) continue;
      var r = el.getBoundingClientRect();
      if (r.width < window.innerWidth * 0.3 || r.height < window.innerHeight * 0.2) continue;
      if (r.bottom < 0 || r.top > window.innerHeight) continue;
      if (r.top > window.innerHeight * 0.6) continue;
      var st = window.getComputedStyle(el);
      var isPointer = st.cursor === 'pointer';
      var hasMedia = !!el.querySelector('video');
      var hasPoster = !!el.querySelector('img') && (isPointer || st.backgroundImage !== 'none');
      if (!(hasMedia || hasPoster)) continue;
      var area = r.width * r.height;
      // kleinste Flaeche, die das Poster/Video komplett enthaelt
      if (area > bestArea) {
        // bevorzuge echte pointer-Flaechen
        if (isPointer || hasMedia) { best = el; bestArea = area; }
      }
    }
    if (best) return best;
    return null;
  }

  /* ---------- Fokussierbare Elemente ---------- */
  var cache = [], cacheDirty = true, cacheTime = 0;

  function collect() {
    var now = Date.now();
    if (!cacheDirty && (now - cacheTime) < 300) return cache;
    cacheTime = now; cacheDirty = false;

    var sel = 'a[href],button,input,select,textarea,video,' +
      '[role="button"],[role="link"],[role="tab"],[tabindex],[onclick],summary';
    var nodes = Array.prototype.slice.call(document.querySelectorAll(sel));

    // Alle Elemente mit cursor:pointer als Karten/Thumbs/Player-Flaeche
    var all = document.querySelectorAll('div,li,article,figure,section,span,img');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) continue;
      if (r.bottom < -100 || r.top > window.innerHeight + 100) continue;
      var st = window.getComputedStyle(el);
      if (st.cursor !== 'pointer') continue;
      if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') continue;
      nodes.push(el);
    }

    // Duplikate raus, sichtbar filtern, verschachtelte Kandidaten reduzieren
    var out = [], seen = [];
    for (var j = 0; j < nodes.length; j++) {
      var n = nodes[j];
      if (seen.indexOf(n) !== -1) continue;
      seen.push(n);
      if (!isVisible(n)) continue;
      if (n.id && /^fp-tv-/.test(n.id)) continue;
      if (n.tagName === 'VIDEO') { if (!isBigVideoEl(n)) continue; }
      else if (n.disabled) continue;
      else if (window.getComputedStyle(n).pointerEvents === 'none') continue;
      out.push(n);
    }

    // Wenn ein Kandidat einen anderen Kandidaten fast komplett enthaelt,
    // ist der aeussere nur ein Wrapper -> raus (ausser er ist ein Link/Button).
    var reduced = [];
    for (var k = 0; k < out.length; k++) {
      var a = out[k];
      if (a.tagName === 'A' || a.tagName === 'BUTTON' || a.tagName === 'VIDEO') {
        reduced.push(a); continue;
      }
      var ra = a.getBoundingClientRect();
      var containsSmaller = false;
      for (var m = 0; m < out.length; m++) {
        if (m === k) continue;
        var b = out[m];
        if (!a.contains(b)) continue;
        var rb = b.getBoundingClientRect();
        if (rb.width * rb.height > ra.width * ra.height * 0.55) { containsSmaller = true; break; }
      }
      if (!containsSmaller) reduced.push(a);
    }
    cache = reduced;
    return cache;
  }

  function markDirty() { cacheDirty = true; }

  function setActive(el) {
    if (active && active.classList) active.classList.remove(FOCUS_CLASS);
    active = el;
    if (!el) return;
    if (el.classList) el.classList.add(FOCUS_CLASS);
    if (el.tagName !== 'VIDEO' && el.tabIndex < 0) {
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
    var all = collect();
    if (!all.length) return null;
    if (!active || all.indexOf(active) === -1) return all[0];
    var a = rectOf(active), best = null, bestScore = Infinity;
    var fallback = null, fallbackScore = Infinity;

    for (var i = 0; i < all.length; i++) {
      var cand = all[i];
      if (cand === active) continue;
      var c = rectOf(cand);
      var dx = c.cx - a.cx, dy = c.cy - a.cy;
      var p = null, s = null;

      if (dir === 'right' && c.left >= a.right - a.w * 0.3) { p = c.left - a.right; s = Math.abs(dy); }
      else if (dir === 'left' && c.right <= a.left + a.w * 0.3) { p = a.left - c.right; s = Math.abs(dy); }
      else if (dir === 'down' && c.top >= a.bottom - a.h * 0.3) { p = c.top - a.bottom; s = Math.abs(dx); }
      else if (dir === 'up' && c.bottom <= a.top + a.h * 0.3) { p = a.top - c.bottom; s = Math.abs(dx); }

      if (p !== null) {
        if (p < 0) p = 0;
        var score = p + s * 2.2;
        if (score < bestScore) { bestScore = score; best = cand; }
      }

      // Fallback: naechstes Element in Richtung, ohne strenge Achsen-Bedingung
      var fb;
      if (dir === 'right') fb = dx > 0 ? dx * 1.0 + Math.abs(dy) * 3 : Infinity;
      else if (dir === 'left') fb = dx < 0 ? -dx * 1.0 + Math.abs(dy) * 3 : Infinity;
      else if (dir === 'down') fb = dy > 0 ? dy * 1.0 + Math.abs(dx) * 3 : Infinity;
      else fb = dy < 0 ? -dy * 1.0 + Math.abs(dx) * 3 : Infinity;
      if (fb < fallbackScore) { fallbackScore = fb; fallback = cand; }
    }
    if (best) return best;
    return fallback;
  }

  function navigate(dir) {
    var next = pickDirection(dir);
    if (next) setActive(next);
  }

  /* ---------- Video ---------- */
  function currentVideo() { return bigVideo(); }

  function videoPlaying() {
    var v = bigVideo();
    return !!(v && !v.paused && !v.ended && v.readyState > 1);
  }

  function isFullscreen() {
    return document.documentElement.classList.contains('fp-tv-fson') ||
      !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function togglePlay() {
    var v = bigVideo();
    if (!v) return;
    if (v.paused) { v.play(); showToast('Play'); } else { v.pause(); showToast('Pause'); }
  }

  function seek(delta) {
    var v = bigVideo();
    if (!v) return;
    var d = v.duration;
    var t = v.currentTime + delta;
    if (isFinite(d)) t = Math.min(d, t);
    v.currentTime = Math.max(0, t);
    showToast(delta > 0 ? '+10 s' : '-10 s');
  }

  /* ---------- Vollbild per CSS ---------- */
  var fsSavedParent = null, fsSavedNext = null;

  function enterFullscreen() {
    var v = bigVideo();
    if (!v) return;
    document.documentElement.classList.add('fp-tv-fson');
    if (v.parentNode && v.parentNode !== document.body) {
      fsSavedParent = v.parentNode;
      fsSavedNext = v.nextSibling;
      document.body.appendChild(v);
    }
    v.classList.add(FS_CLASS);
    showToast('Vollbild');
  }

  function exitFullscreen() {
    var v = document.querySelector('video.' + FS_CLASS) || bigVideo();
    document.documentElement.classList.remove('fp-tv-fson');
    if (v) {
      v.classList.remove(FS_CLASS);
      if (fsSavedParent && v.parentNode === document.body) {
        try { fsSavedParent.insertBefore(v, fsSavedNext); } catch (e) {}
      }
    }
    fsSavedParent = null; fsSavedNext = null;
    if (document.fullscreenElement && document.exitFullscreen) {
      try { document.exitFullscreen(); } catch (e2) {}
    }
    showToast('Vollbild aus');
  }

  function toggleFullscreen() {
    if (document.documentElement.classList.contains('fp-tv-fson')) exitFullscreen();
    else enterFullscreen();
  }

  /* ---------- Qualitaet ---------- */
  function findQualityLabels() {
    var re = /^\s*(2160p?|4k|1440p?|1080p?|720p?|480p?|360p?|auto)\s*$/i;
    var out = [];
    var all = document.querySelectorAll('button,[role="button"],[role="menuitem"],li,div,span');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.children.length > 0) continue;
      if (!isVisible(el)) continue;
      var t = (el.innerText || '').trim();
      if (t.length > 14 || !re.test(t)) continue;
      out.push({ el: el, label: t });
    }
    return out;
  }

  function qualityRank(label) {
    var m = label.toLowerCase().match(/(\d{3,4})/);
    if (m) return Number(m[1]);
    if (/4k/.test(label)) return 2160;
    if (/auto/.test(label)) return 1;
    return 0;
  }

  function pickHighestQuality() {
    var items = findQualityLabels().sort(function (a, b) {
      return qualityRank(b.label) - qualityRank(a.label);
    });
    if (items.length) {
      items[0].el.click();
      showToast('Qualitaet: ' + items[0].label);
      return true;
    }
    return false;
  }

  function findGearButton() {
    var els = Array.prototype.slice.call(document.querySelectorAll('button,[role="button"],[aria-label],[title]'));
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var s = (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') +
        ' ' + (el.innerText || '');
      if (/qualit|quality|resolution|aufloesung|auflösung/i.test(s) && isVisible(el)) return el;
    }
    return null;
  }

  var qualityTriedFor = '';
  function tryAutoQuality() {
    var v = bigVideo();
    if (!v) return;
    var key = (v.currentSrc || '') + '|' + (v.src || '');
    if (!key || key === '|') return;
    if (key === qualityTriedFor) return;
    qualityTriedFor = key;
    setTimeout(function () {
      if (!pickHighestQuality()) {
        var gear = findGearButton();
        if (gear) {
          gear.click();
          setTimeout(function () { pickHighestQuality(); }, 800);
        }
      }
    }, 1500);
  }

  function cycleQuality() {
    if (!pickHighestQuality()) {
      var gear = findGearButton();
      if (gear) {
        gear.click();
        showToast('Qualitaet ...');
        setTimeout(function () {
          if (!pickHighestQuality()) showToast('Keine Qualitaets-Optionen gefunden');
        }, 900);
      } else {
        showToast('Kein Qualitaets-Menue gefunden');
      }
    }
  }

  /* ---------- Player-Leiste ---------- */
  var bar, barButtons = [], barIdx = 0, barVisible = false, barTimer = null;

  function buildBar() {
    if (bar) return;
    bar = document.createElement('div');
    bar.id = 'fp-tv-bar';
    bar.className = 'off';
    var defs = [
      { t: 'Play/Pause', f: togglePlay },
      { t: '-10 s', f: function () { seek(-10); } },
      { t: '+10 s', f: function () { seek(10); } },
      { t: 'Vollbild', f: toggleFullscreen },
      { t: 'Qualitaet', f: cycleQuality },
      { t: 'Zurueck', f: function () { closeBar(); } }
    ];
    for (var i = 0; i < defs.length; i++) {
      var b = document.createElement('button');
      b.className = 'fp-tv-btn';
      b.textContent = defs[i].t;
      (function (idx) {
        b.addEventListener('click', function (ev) {
          ev.preventDefault(); ev.stopPropagation();
          barButtons[idx].f();
        });
      })(i);
      bar.appendChild(b);
      barButtons.push({ el: b, f: defs[i].f });
    }
    document.documentElement.appendChild(bar);
    selectBar(0);
  }

  function selectBar(idx) {
    barIdx = (idx + barButtons.length) % barButtons.length;
    for (var i = 0; i < barButtons.length; i++) {
      barButtons[i].el.className = 'fp-tv-btn' + (i === barIdx ? ' sel' : '');
    }
  }

  function openBar() {
    buildBar();
    barVisible = true;
    bar.className = '';
    if (barTimer) clearTimeout(barTimer);
    barTimer = setTimeout(closeBar, 4500);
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

  function activeIsPlayer() {
    if (!active) return false;
    if (active.tagName === 'VIDEO') return true;
    if (active.querySelector && active.querySelector('video')) return true;
    return false;
  }

  function onKey(e) {
    var t = e.target;
    var typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    var k = e.keyCode;

    if (barAlive()) {
      if (k === 37) { selectBar(barIdx - 1); e.preventDefault(); return; }
      if (k === 39) { selectBar(barIdx + 1); e.preventDefault(); return; }
      if (k === 13) { barButtons[barIdx].f(); e.preventDefault(); return; }
      if (k === KEY_BACK || k === 38 || k === 40) { closeBar(); e.preventDefault(); return; }
      if (k === KEY_PLAY || k === KEY_PLAYPAUSE || k === KEY_PAUSE) { togglePlay(); e.preventDefault(); return; }
      if (k === KEY_FF) { seek(10); e.preventDefault(); return; }
      if (k === KEY_RW) { seek(-10); e.preventDefault(); return; }
      return;
    }

    if (k === KEY_PLAY || k === KEY_PLAYPAUSE) { togglePlay(); e.preventDefault(); return; }
    if (k === KEY_PAUSE) {
      var vp = bigVideo(); if (vp) vp.pause();
      e.preventDefault(); return;
    }
    if (k === KEY_FF) { seek(10); e.preventDefault(); return; }
    if (k === KEY_RW) { seek(-10); e.preventDefault(); return; }

    if (k === KEY_BACK) {
      if (typing) { t.blur(); e.preventDefault(); return; }
      if (document.documentElement.classList.contains('fp-tv-fson')) { exitFullscreen(); e.preventDefault(); return; }
      if (window.history.length > 1) window.history.back();
      else { try { tizen.application.getCurrentApplication().exit(); } catch (ex) {} }
      e.preventDefault(); return;
    }

    if (k === 13) {
      if (typing) return;
      if (activeIsPlayer()) {
        var v = bigVideo();
        var el = active;
        // Poster-Kasten: Klick startet das Video, sonst Play/Pause
        if (v && !v.paused) { openBar(); e.preventDefault(); return; }
        if (el.tagName === 'VIDEO' && el.paused) {
          el.play(); setTimeout(function () { if (videoPlaying()) openBar(); }, 400);
          e.preventDefault(); return;
        }
        if (el.click) el.click();
        setTimeout(function () { if (videoPlaying()) openBar(); }, 600);
        e.preventDefault(); return;
      }
      if (active) {
        if (typeof active.click === 'function') active.click();
        else active.focus();
        e.preventDefault();
      }
      return;
    }

    if (typing) return;

    if (document.documentElement.classList.contains('fp-tv-fson')) {
      if (k === 40 || k === 38) { openBar(); e.preventDefault(); return; }
    }

    if (videoPlaying() && activeIsPlayer()) {
      if (k === 40 || k === 38) { openBar(); e.preventDefault(); return; }
      if (k === 37) { seek(-10); e.preventDefault(); return; }
      if (k === 39) { seek(10); e.preventDefault(); return; }
    }

    if (k === 37) { navigate('left'); e.preventDefault(); return; }
    if (k === 39) { navigate('right'); e.preventDefault(); return; }
    if (k === 38) { navigate('up'); e.preventDefault(); return; }
    if (k === 40) { navigate('down'); e.preventDefault(); return; }
  }

  /* ---------- Fokus nachziehen ---------- */
  function ensureFocus() {
    // Auf Videoseiten zuerst den Player fokussieren
    if (!active || !document.contains(active) || !isVisible(active)) {
      var ps = playerSurface();
      if (ps) { setActive(ps); return; }
      var all = collect();
      if (all.length) setActive(all[0]);
    }
  }

  document.addEventListener('keydown', onKey, true);

  // Sobald ein Video startet: Leiste zeigen, Qualitaet versuchen
  document.addEventListener('play', function (ev) {
    var t = ev.target;
    if (!t || t.tagName !== 'VIDEO') return;
    if (!isBigVideoEl(t)) return;
    if (active !== t) setActive(t);
    tryAutoQuality();
    if (!barAlive()) setTimeout(function () { if (videoPlaying()) openBar(); }, 400);
  }, true);

  // Pruefschleife: Video laeuft, Leiste zu? -> Leiste zeigen
  var lastPlaying = false;
  setInterval(function () {
    var playing = videoPlaying();
    if (playing && !lastPlaying) {
      // Video ist gerade angesprungen
      var v = bigVideo();
      if (v) tryAutoQuality();
      if (!barAlive()) setTimeout(openBar, 250);
    }
    lastPlaying = playing;
  }, 800);

  var mo = new MutationObserver(function () {
    markDirty();
    if (!active || !document.contains(active)) ensureFocus();
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('scroll', markDirty, true);

  var ticks = 0;
  var iv = setInterval(function () {
    ticks++;
    ensureFocus();
    if (ticks > 60) clearInterval(iv);
  }, 500);

  document.addEventListener('focusin', function (ev) {
    var el = ev.target;
    if (el && el.nodeType === 1 && isVisible(el) && !/^fp-tv-/.test(el.id || '')) {
      if (active && active !== el && active.classList) active.classList.remove(FOCUS_CLASS);
      active = el;
      if (el.classList) el.classList.add(FOCUS_CLASS);
    }
  }, true);
})();
