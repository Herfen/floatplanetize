/*
 * Floatplane fuer Samsung Tizen TVs (TizenBrew "mods"-Modul)  v1.2.0
 *
 *  - Sichtbarer Fokusrahmen fuer alle klickbaren Elemente, auch Karten/Thumbs
 *    ohne tabindex (Erkennung ueber cursor:pointer).
 *  - Beim Oeffnen einer Videoseite wird automatisch das grosse Video fokussiert.
 *  - OK auf dem Video: Play/Pause und Steuerleiste oeffnen. Die Leiste kommt
 *    auch automatisch, sobald ein grosses Video zu spielen beginnt (4 s, dann weg).
 *  - Leiste: Play/Pause, -10 s, +10 s, Vollbild, Qualitaet, Zurueck.
 *  - Vollbild per CSS (position:fixed, volle Flaeche, z-index ueber allem),
 *    damit die eigene Leiste im Vollbild sichtbar bleibt. Zurueck beendet es.
 *  - Qualitaet: sucht sichtbare Qualitaets-Optionen (2160p/4K, 1440p, 1080p ...)
 *    und waehlt die hoechste; versucht es einmal pro Video automatisch.
 *  - Nur D-Pad, OK, Zurueck und Media-Tasten (Fernbedienung ohne Farbtasten).
 *
 * Ziel: Tizen-Chromium (Chrome 69+), daher ES5-Stil.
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
  hint.textContent = 'OK = Klick / Video-Steuerung  ·  Zurueck = zurueck';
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
    if (el.tagName !== 'VIDEO' && el.offsetParent === null) return false;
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
    return r.width >= window.innerWidth * 0.4 && r.height >= window.innerHeight * 0.2;
  }

  function bigVideo() {
    var vids = Array.prototype.slice.call(document.querySelectorAll('video'));
    var best = null, bestArea = 0;
    for (var i = 0; i < vids.length; i++) {
      if (!isBigVideoEl(vids[i])) continue;
      var r = vids[i].getBoundingClientRect();
      var area = r.width * r.height;
      if (area > bestArea) { bestArea = area; best = vids[i]; }
    }
    return best;
  }

  /* ---------- Fokussierbare Elemente ---------- */
  var cache = [], cacheDirty = true, cacheTime = 0;

  function collect() {
    var now = Date.now();
    if (!cacheDirty && (now - cacheTime) < 350) return cache;
    cacheTime = now; cacheDirty = false;

    var sel = 'a[href],button,input,select,textarea,video,' +
      '[role="button"],[role="link"],[role="tab"],[tabindex],[onclick],summary,' +
      '[aria-label],[title]';
    var nodes = Array.prototype.slice.call(document.querySelectorAll(sel));

    // Karten / Thumbs ohne tabindex: cursor:pointer mit Bild drin
    var all = document.querySelectorAll('div,li,article,figure,section,span');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.children.length > 8) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 60 || r.height < 40) continue;
      if (r.width > 1400 || r.height > 900) continue;
      if (r.bottom < -200 || r.top > window.innerHeight + 200) continue;
      var st = window.getComputedStyle(el);
      if (st.cursor !== 'pointer') continue;
      if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') continue;
      if (!el.querySelector('img,video') && st.backgroundImage === 'none') continue;
      nodes.push(el);
    }

    var out = [], seen = [];
    for (var j = 0; j < nodes.length; j++) {
      var n = nodes[j];
      if (seen.indexOf(n) !== -1) continue;
      seen.push(n);
      if (!isVisible(n)) continue;
      if (n.id && /^fp-tv-/.test(n.id)) continue;
      if (n.tagName === 'VIDEO') { if (!isBigVideoEl(n)) continue; }
      else if (n.disabled) continue;
      else {
        var s2 = window.getComputedStyle(n);
        if (s2.pointerEvents === 'none') continue;
        // nur "kleinste" klickbare Schicht: verschachtelte Treffer verwerfen
        var skip = false;
        var p = n.parentNode;
        while (p && p !== document.body) {
          if (seen.indexOf(p) !== -1 && p.tagName !== 'VIDEO' &&
            (p.tagName === 'A' || p.tagName === 'BUTTON' || p.getAttribute('role') === 'button')) {
            skip = true; break;
          }
          p = p.parentNode;
        }
        if (skip) continue;
      }
      out.push(n);
    }
    cache = out;
    return out;
  }

  function markDirty() { cacheDirty = true; }

  function focusables() { return collect(); }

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
  function currentVideo() { return bigVideo(); }

  function videoPlaying() {
    var v = currentVideo();
    return !!(v && !v.paused && !v.ended && v.readyState > 1);
  }

  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement ||
      (currentVideo() && currentVideo().classList.contains(FS_CLASS)));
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
    var t = v.currentTime + delta;
    if (isFinite(d)) t = Math.min(d, t);
    v.currentTime = Math.max(0, t);
    showToast(delta > 0 ? '+10 s' : '-10 s');
  }

  /* ---------- Vollbild per CSS ---------- */
  function enterFullscreen() {
    var v = currentVideo();
    if (!v) return;
    v.setAttribute('data-fp-tv-style', v.getAttribute('style') || '');
    v.classList.add(FS_CLASS);
    showToast('Vollbild');
  }
  function exitFullscreen() {
    var v = currentVideo();
    if (v) {
      v.classList.remove(FS_CLASS);
      var old = v.getAttribute('data-fp-tv-style') || '';
      if (old) v.setAttribute('style', old); else v.removeAttribute('style');
      v.removeAttribute('data-fp-tv-style');
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      try { document.exitFullscreen(); } catch (e) {}
    }
    showToast('Vollbild aus');
  }
  function toggleFullscreen() {
    if (isFullscreen()) exitFullscreen(); else enterFullscreen();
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

  function pickHighestQuality(silent) {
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
    var v = currentVideo();
    if (!v) return;
    var key = (v.currentSrc || '') + '|' + (v.src || '');
    if (key === qualityTriedFor) return;
    qualityTriedFor = key;
    setTimeout(function () {
      if (!pickHighestQuality(true)) {
        var gear = findGearButton();
        if (gear) {
          gear.click();
          setTimeout(function () { pickHighestQuality(true); }, 800);
        }
      }
    }, 1500);
  }

  function cycleQuality() {
    if (!pickHighestQuality(false)) {
      var gear = findGearButton();
      if (gear) {
        gear.click();
        showToast('Qualitaet ...');
        setTimeout(function () {
          if (!pickHighestQuality(false)) showToast('Keine Qualitaets-Optionen gefunden');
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
      var vp = currentVideo(); if (vp) vp.pause();
      e.preventDefault(); return;
    }
    if (k === KEY_FF) { seek(10); e.preventDefault(); return; }
    if (k === KEY_RW) { seek(-10); e.preventDefault(); return; }

    if (k === KEY_BACK) {
      if (typing) { t.blur(); e.preventDefault(); return; }
      if (isFullscreen()) { exitFullscreen(); e.preventDefault(); return; }
      if (window.history.length > 1) window.history.back();
      else { try { tizen.application.getCurrentApplication().exit(); } catch (ex) {} }
      e.preventDefault(); return;
    }

    if (k === 13) {
      if (typing) return;
      if (active && active.tagName === 'VIDEO') {
        var v = active;
        if (v.paused) { v.play(); setTimeout(openBar, 250); }
        else openBar();
        e.preventDefault(); return;
      }
      if (active) {
        if (typeof active.click === 'function') active.click();
        else active.focus();
        e.preventDefault();
      }
      return;
    }

    // Pfeile
    if (typing) return;

    if (isFullscreen() && (k === 40 || k === 38)) { openBar(); e.preventDefault(); return; }

    if (videoPlaying() && active && active.tagName === 'VIDEO') {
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
    if (videoPlaying() && isFullscreen()) return;
    if (active && document.contains(active) && isVisible(active)) return;
    var bv = bigVideo();
    if (bv) { setActive(bv); return; }
    var all = focusables();
    if (all.length) setActive(all[0]);
  }

  document.addEventListener('keydown', onKey, true);

  // Sobald ein grosses Video startet: Leiste zeigen, Qualitaet versuchen
  document.addEventListener('play', function (ev) {
    var t = ev.target;
    if (!t || t.tagName !== 'VIDEO') return;
    if (!isBigVideoEl(t)) return;
    if (!active || active !== t) setActive(t);
    tryAutoQuality();
    if (!barAlive()) setTimeout(function () { if (videoPlaying()) openBar(); }, 400);
  }, true);

  // DOM-Aenderungen: Fokusliste neu sammeln, ggf. Video fokussieren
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
    if (ticks > 60) clearInterval(iv); // nach ~30 s nur noch bei Mutationen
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
