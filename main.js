/*
 * Floatplane fuer Samsung Tizen TVs (TizenBrew "mods"-Modul)  v1.4.0
 *
 *  Kernproblem in v1.3: der Fokusrahmen war ein CSS-outline am Element und
 *  wurde von Floatplane-CSS (overflow:hidden, border-radius, outline:none)
 *  abgeschnitten, und getroffen wurde oft ein winziges inneres Element
 *  statt der Karte. Deshalb jetzt:
 *
 *  - Fokus wird als EIGENES Overlay-Rechteck gezeichnet (position:fixed,
 *    berechnet aus getBoundingClientRect), das unabhaengig von overflow,
 *    border-radius oder z-index des Zielelements immer sichtbar ist.
 *  - Zielsuche nimmt die Karte (klickbaren Vorfahren mit aehnlicher Flaeche)
 *    statt des inneren Bildes/Buttons.
 *  - Player-Flaeche ist ein eigenes synthetisches Ziel: grosser Poster- oder
 *    Video-Bereich im oberen Seitenbereich, OK startet die Wiedergabe.
 *  - Player-Leiste (Play/Pause, -10 s, +10 s, Vollbild, Qualitaet, Zurueck)
 *    oeffnet bei OK auf der Player-Flaeche und automatisch, sobald ein Video
 *    laeuft. Vollbild per CSS, Video wird dafuer an <body> gehaengt.
 *
 *  Ziel: Tizen-Chromium (Chrome 69+), daher ES5-Stil.
 */
(function () {
  if (window.__floatplaneTizenLoaded) return;
  window.__floatplaneTizenLoaded = true;

  var FS_CLASS = 'fp-tv-fs';
  var active = null;          // {el, isPlayer}
  var activeRect = null;

  /* ---------- Styles ---------- */
  var css = document.createElement('style');
  css.textContent =
    'html,body{overflow-y:auto!important;overflow-x:hidden!important;}' +
    'html::-webkit-scrollbar,body::-webkit-scrollbar{width:0!important;height:0!important;}' +
    '#fp-tv-cursor{position:fixed;z-index:2147483600;pointer-events:none;' +
    'border:6px solid #00c2ff;border-radius:10px;' +
    'background:rgba(0,194,255,.14);' +
    'box-shadow:0 0 0 3px #000,0 0 22px 6px rgba(0,194,255,.85);' +
    'transition:top .06s linear,left .06s linear,width .06s linear,height .06s linear;}' +
    '#fp-tv-cursor.player{border-color:#ff9500;background:rgba(255,149,0,.12);' +
    'box-shadow:0 0 0 3px #000,0 0 22px 6px rgba(255,149,0,.8);}' +
    'html.fp-tv-fson,html.fp-tv-fson body{background:#000!important;}' +
    '.' + FS_CLASS +
    '{position:fixed!important;top:0!important;left:0!important;' +
    'width:100vw!important;height:100vh!important;max-width:none!important;' +
    'z-index:2147483000!important;object-fit:contain!important;background:#000!important;}' +
    '#fp-tv-hint{position:fixed;left:16px;bottom:16px;z-index:2147483647;' +
    'background:rgba(0,0,0,.8);color:#fff;font:14px/1.4 sans-serif;' +
    'padding:6px 10px;border-radius:6px;pointer-events:none;transition:opacity .4s;opacity:1;}' +
    '#fp-tv-toast{position:fixed;left:50%;top:8%;transform:translateX(-50%);' +
    'z-index:2147483647;background:rgba(0,0,0,.85);color:#fff;font:22px/1.3 sans-serif;' +
    'padding:10px 22px;border-radius:10px;pointer-events:none;opacity:0;transition:opacity .25s;}' +
    '#fp-tv-toast.on{opacity:1;}' +
    '#fp-tv-bar{position:fixed;left:0;right:0;bottom:0;z-index:2147483646;' +
    'display:flex;gap:10px;justify-content:center;align-items:center;' +
    'padding:14px 10px;background:rgba(0,0,0,.82);font:20px/1 sans-serif;color:#fff;' +
    'transition:opacity .2s;}' +
    '#fp-tv-bar.off{opacity:0;pointer-events:none;height:0;padding:0;overflow:hidden;}' +
    '.fp-tv-btn{background:#222;border:2px solid #444;border-radius:10px;color:#fff;' +
    'font:20px/1 sans-serif;padding:12px 18px;white-space:nowrap;}' +
    '.fp-tv-btn.sel{border-color:#00c2ff;background:#004a66;box-shadow:0 0 14px rgba(0,194,255,.8);}';
  (document.head || document.documentElement).appendChild(css);

  var cursorEl = document.createElement('div');
  cursorEl.id = 'fp-tv-cursor';
  document.documentElement.appendChild(cursorEl);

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

  /* ---------- Basis-Helfer ---------- */
  function rectOf(el) { return el.getBoundingClientRect(); }

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    if (el.tagName !== 'VIDEO' && el !== document.body && el.offsetParent === null) {
      var st0 = window.getComputedStyle(el);
      if (st0.position !== 'fixed') return false;
    }
    var r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    var st = window.getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') return false;
    return true;
  }

  function isClickable(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === 'A' || tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' ||
      tag === 'TEXTAREA' || tag === 'SUMMARY') return true;
    if (el.getAttribute('role') === 'button' || el.getAttribute('role') === 'link' ||
      el.getAttribute('role') === 'tab' || el.getAttribute('role') === 'menuitem') return true;
    if (el.hasAttribute('onclick')) return true;
    if (el.tabIndex >= 0 && el.hasAttribute('tabindex')) return true;
    var st = window.getComputedStyle(el);
    if (st.cursor === 'pointer') return true;
    return false;
  }

  /* ---------- Video ---------- */
  function isBigVideoEl(v) {
    if (!v || v.tagName !== 'VIDEO' || !isVisible(v)) return false;
    var r = v.getBoundingClientRect();
    return r.width >= window.innerWidth * 0.3 && r.height >= window.innerHeight * 0.15;
  }

  function bigVideo() {
    var vids = document.getElementsByTagName('video');
    var best = null, bestArea = 0;
    for (var i = 0; i < vids.length; i++) {
      var v = vids[i];
      if (!isBigVideoEl(v)) continue;
      var r = v.getBoundingClientRect();
      var a = r.width * r.height;
      if (a > bestArea) { bestArea = a; best = v; }
    }
    return best;
  }

  /* ---------- Player-Flaeche (Poster/Video) ---------- */
  function playerRegion() {
    var v = bigVideo();
    if (v) {
      var r = v.getBoundingClientRect();
      // etwas groesser als das Video: Rahmen/Controls liegen oft drumherum
      return { left: r.left, top: r.top, width: r.width, height: r.height, video: v };
    }
    // Poster-Kasten: grosses Element im oberen Seitenbereich mit Bild/Play-Symbol
    var best = null, bestArea = 0;
    var cands = document.querySelectorAll('div,section,article,figure,picture,img');
    for (var i = 0; i < cands.length; i++) {
      var el = cands[i];
      if (el.children && el.children.length > 60) continue;
      var rr = el.getBoundingClientRect();
      if (rr.width < window.innerWidth * 0.35 || rr.height < window.innerHeight * 0.25) continue;
      if (rr.top > window.innerHeight * 0.5 || rr.bottom < 60) continue;
      var st = window.getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') continue;
      var hasImg = el.tagName === 'IMG' || !!el.querySelector('img,video,picture');
      if (!hasImg) continue;
      var a = rr.width * rr.height;
      if (a > bestArea) { bestArea = a; best = el; }
    }
    if (best) {
      var rb = best.getBoundingClientRect();
      return { left: rb.left, top: rb.top, width: rb.width, height: rb.height, video: null };
    }
    return null;
  }

  /* ---------- Zielsuche ---------- */
  var cache = [], cacheDirty = true, cacheTime = 0;
  var CAND_SEL = 'a[href],button,input:not([type="hidden"]),select,textarea,' +
    '[role="button"],[role="link"],[role="tab"],[role="menuitem"],[tabindex],[onclick],summary';

  function climbToCard(el) {
    // Winzige innere Elemente nach oben zur eigentlichen Karte schieben
    var cur = el, guard = 0;
    while (cur && cur.parentNode && guard++ < 8) {
      var p = cur.parentNode;
      if (!p || p === document.body || p === document.documentElement) break;
      if (!isClickable(p)) break;
      var rc = cur.getBoundingClientRect(), rp = p.getBoundingClientRect();
      if (rp.width > window.innerWidth * 0.92) break;
      var areaC = rc.width * rc.height, areaP = rp.width * rp.height;
      if (areaP <= areaC || areaP > areaC * 6) break;
      cur = p;
    }
    return cur;
  }

  function collect() {
    var now = Date.now();
    if (!cacheDirty && (now - cacheTime) < 300) return cache;
    cacheTime = now; cacheDirty = false;

    var raw = Array.prototype.slice.call(document.querySelectorAll(CAND_SEL));

    // Elemente mit cursor:pointer ohne Semantik (Karten/Thumbs)
    var all = document.querySelectorAll('div,li,article,figure,section,span,p,h1,h2,h3');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var rr = el.getBoundingClientRect();
      if (rr.width < 30 || rr.height < 30) continue;
      if (rr.bottom < -120 || rr.top > window.innerHeight + 120) continue;
      var st = window.getComputedStyle(el);
      if (st.cursor !== 'pointer') continue;
      if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') continue;
      raw.push(el);
    }

    var seen = [];
    var targets = [];
    for (var j = 0; j < raw.length; j++) {
      var n = raw[j];
      if (!n || n.nodeType !== 1) continue;
      if (seen.indexOf(n) !== -1) continue;
      seen.push(n);
      if (n.id && /^fp-tv-/.test(n.id)) continue;
      if (!isVisible(n)) continue;
      if (n.tagName === 'VIDEO') continue; // Video steckt in der Player-Flaeche
      if (n.disabled) continue;
      if (window.getComputedStyle(n).pointerEvents === 'none') continue;
      var card = climbToCard(n);
      if (seen.indexOf(card) === -1) seen.push(card);
      if (targets.indexOf(card) === -1) targets.push(card);
    }

    // Verschachtelte Ziele: aeusseres mit fast gleicher Flaeche gewinnt
    var out = [];
    for (var k = 0; k < targets.length; k++) {
      var a = targets[k];
      var ra = a.getBoundingClientRect();
      var drop = false;
      for (var m = 0; m < targets.length; m++) {
        if (m === k) continue;
        var b = targets[m];
        if (b === a || !b.contains(a)) continue;
        var rb = b.getBoundingClientRect();
        if (rb.width * rb.height <= ra.width * ra.height * 1.15) { drop = true; break; }
      }
      if (!drop) out.push({ el: a, isPlayer: false });
    }

    // Player-Flaeche als eigenes Ziel ganz vorn
    var pr = playerRegion();
    if (pr) out.unshift({ el: null, isPlayer: true, region: pr });

    cache = out;
    return out;
  }

  function markDirty() { cacheDirty = true; }

  function targetRect(t) {
    if (!t) return null;
    if (t.isPlayer) {
      var pr = playerRegion();
      if (!pr) return null;
      return { left: pr.left, top: pr.top, right: pr.left + pr.width, bottom: pr.top + pr.height, width: pr.width, height: pr.height, cx: pr.left + pr.width / 2, cy: pr.top + pr.height / 2 };
    }
    var r = t.el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  }

  /* ---------- Overlay zeichnen ---------- */
  function drawCursor() {
    if (barAlive()) { cursorEl.style.display = 'none'; return; }
    var r = active ? targetRect(active) : null;
    if (!r || r.width < 4) { cursorEl.style.display = 'none'; return; }
    cursorEl.style.display = '';
    cursorEl.className = active.isPlayer ? 'player' : '';
    cursorEl.style.left = Math.max(0, r.left) + 'px';
    cursorEl.style.top = Math.max(0, r.top) + 'px';
    cursorEl.style.width = Math.max(0, Math.min(r.width, window.innerWidth)) + 'px';
    cursorEl.style.height = Math.max(0, Math.min(r.height, window.innerHeight)) + 'px';
  }

  function setActive(t) {
    active = t;
    drawCursor();
    if (t && t.el) {
      try { t.el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); }
      catch (e) { try { t.el.scrollIntoView(true); } catch (e2) {} }
    }
  }

  function pickDirection(dir) {
    var all = collect();
    if (!all.length) return null;
    if (!active || all.indexOf(active) === -1) return all[0];
    var a = targetRect(active);
    if (!a) return all[0];
    var best = null, bestScore = Infinity;
    var fallback = null, fallbackScore = Infinity;

    for (var i = 0; i < all.length; i++) {
      var cand = all[i];
      if (cand === active) continue;
      var c = targetRect(cand);
      if (!c) continue;
      var dx = c.cx - a.cx, dy = c.cy - a.cy;
      var p = null, s = null;

      if (dir === 'right' && c.left >= a.right - a.width * 0.35) { p = c.left - a.right; s = Math.abs(dy); }
      else if (dir === 'left' && c.right <= a.left + a.width * 0.35) { p = a.left - c.right; s = Math.abs(dy); }
      else if (dir === 'down' && c.top >= a.bottom - a.height * 0.35) { p = c.top - a.bottom; s = Math.abs(dx); }
      else if (dir === 'up' && c.bottom <= a.top + a.height * 0.35) { p = a.top - c.bottom; s = Math.abs(dx); }

      if (p !== null) {
        if (p < 0) p = 0;
        var score = p + s * 2.2;
        if (score < bestScore) { bestScore = score; best = cand; }
      }

      var fb = Infinity;
      if (dir === 'right' && dx > 0) fb = dx + Math.abs(dy) * 3;
      else if (dir === 'left' && dx < 0) fb = -dx + Math.abs(dy) * 3;
      else if (dir === 'down' && dy > 0) fb = dy + Math.abs(dx) * 3;
      else if (dir === 'up' && dy < 0) fb = -dy + Math.abs(dx) * 3;
      if (fb < fallbackScore) { fallbackScore = fb; fallback = cand; }
    }
    if (best) return best;
    return fallback;
  }

  function navigate(dir) {
    var next = pickDirection(dir);
    if (next) setActive(next);
  }

  /* ---------- Wiedergabe ---------- */
  function videoPlaying() {
    var v = bigVideo();
    return !!(v && !v.paused && !v.ended && v.readyState > 1);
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

  function startPlayer() {
    var v = bigVideo();
    if (v) {
      if (v.paused) { try { v.play(); } catch (e) {} }
      return true;
    }
    // Poster: in die Mitte klicken
    var pr = playerRegion();
    if (!pr) return false;
    var cx = pr.left + pr.width / 2, cy = pr.top + pr.height / 2;
    var hit = document.elementFromPoint(cx, cy);
    var guard = 0;
    while (hit && guard++ < 6) {
      if (isClickable(hit)) { hit.click(); return true; }
      hit = hit.parentNode;
    }
    if (hit && hit.click) { hit.click(); return true; }
    return false;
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
      var s = (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.innerText || '');
      if (/qualit|quality|resolution|aufloesung|auflösung/i.test(s) && isVisible(el)) return el;
    }
    return null;
  }

  var qualityTriedFor = '';
  function tryAutoQuality() {
    var v = bigVideo();
    if (!v) return;
    var key = (v.currentSrc || '') + '|' + (v.src || '');
    if (!key || key === '|' || key === qualityTriedFor) return;
    qualityTriedFor = key;
    setTimeout(function () {
      if (!pickHighestQuality()) {
        var gear = findGearButton();
        if (gear) { gear.click(); setTimeout(function () { pickHighestQuality(); }, 800); }
      }
    }, 1500);
  }

  function cycleQuality() {
    if (!pickHighestQuality()) {
      var gear = findGearButton();
      if (gear) {
        gear.click();
        showToast('Qualitaet ...');
        setTimeout(function () { if (!pickHighestQuality()) showToast('Keine Qualitaets-Optionen gefunden'); }, 900);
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
    drawCursor();
    if (barTimer) clearTimeout(barTimer);
    barTimer = setTimeout(closeBar, 4500);
  }
  function closeBar() {
    if (!bar) return;
    barVisible = false;
    bar.className = 'off';
    drawCursor();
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
    if (k === KEY_PAUSE) { var vp = bigVideo(); if (vp) vp.pause(); e.preventDefault(); return; }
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
      if (active && active.isPlayer) {
        if (videoPlaying()) { openBar(); }
        else {
          startPlayer();
          setTimeout(function () { if (videoPlaying()) openBar(); }, 700);
        }
        e.preventDefault(); return;
      }
      if (active && active.el) {
        try { active.el.click(); } catch (e1) {}
        e.preventDefault(); return;
      }
      e.preventDefault(); return;
    }

    if (typing) return;

    if (document.documentElement.classList.contains('fp-tv-fson')) {
      if (k === 40 || k === 38) { openBar(); e.preventDefault(); return; }
      if (k === 37) { seek(-10); e.preventDefault(); return; }
      if (k === 39) { seek(10); e.preventDefault(); return; }
      return;
    }

    if (active && active.isPlayer && videoPlaying()) {
      if (k === 40 || k === 38) { openBar(); e.preventDefault(); return; }
      if (k === 37) { seek(-10); e.preventDefault(); return; }
      if (k === 39) { seek(10); e.preventDefault(); return; }
    }

    if (k === 37) { navigate('left'); e.preventDefault(); return; }
    if (k === 39) { navigate('right'); e.preventDefault(); return; }
    if (k === 38) { navigate('up'); e.preventDefault(); return; }
    if (k === 40) { navigate('down'); e.preventDefault(); return; }
  }

  /* ---------- Fokus/Puffer nachziehen ---------- */
  function ensureFocus() {
    if (active) {
      var r = targetRect(active);
      if (r && r.width > 4 && r.bottom > 0 && r.top < window.innerHeight) return;
    }
    var all = collect();
    if (all.length) setActive(all[0]);
  }

  document.addEventListener('keydown', onKey, true);

  document.addEventListener('play', function (ev) {
    var t = ev.target;
    if (!t || t.tagName !== 'VIDEO' || !isBigVideoEl(t)) return;
    tryAutoQuality();
    if (!barAlive()) setTimeout(function () { if (videoPlaying()) openBar(); }, 400);
  }, true);

  var lastPlaying = false;
  setInterval(function () {
    var playing = videoPlaying();
    if (playing && !lastPlaying) {
      tryAutoQuality();
      if (!barAlive()) setTimeout(openBar, 250);
    }
    lastPlaying = playing;
  }, 800);

  setInterval(drawCursor, 150);

  var mo = new MutationObserver(function () {
    markDirty();
    if (!active) ensureFocus();
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('scroll', function () { markDirty(); drawCursor(); }, true);
  window.addEventListener('resize', function () { markDirty(); drawCursor(); }, true);

  var ticks = 0;
  var iv = setInterval(function () {
    ticks++;
    ensureFocus();
    drawCursor();
    if (ticks > 60) clearInterval(iv);
  }, 500);
})();
