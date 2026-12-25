/*
 * Floatplane fuer Samsung Tizen TVs (TizenBrew "mods"-Modul)  v2.0.0
 *
 *  Leanback-Fassung. Was in v1.x schiefging: der Fokusrahmen war ein
 *  CSS-outline/box-shadow AUSSEN am Element, und Floatplane-Karten haben
 *  overflow:hidden + border-radius, dadurch wurde der Rahmen weggeschnitten
 *  (nur noch ein paar dunkle Ecken links neben dem Thumb). Deshalb jetzt:
 *
 *  1. Fokusring als INSET box-shadow direkt am Element (wird nie
 *     abgeschnitten) PLUS Overlay-Rechteck darueber.
 *  2. Eigenes Leanback-CSS: Fokus skaliert die Karte leicht, Abdunkelung
 *     (Vignette) ringsum, Titel-Banner unten mit dem Text des Elements.
 *  3. Treffer = innerstes klickbares Element (Klick bubbelt hoch), Rahmen
 *     auf der ganzen Karte.
 *  4. Player-Flaeche (Video oder Poster-Kasten) ist eigenes Ziel mit orangem
 *     Rahmen; OK startet die Wiedergabe, danach oeffnet OK die Leiste
 *     (Play/Pause, -10 s, +10 s, Vollbild, Qualitaet, Zurueck).
 *  5. Qualitaet: hoechste sichtbare Stufe einmal pro Video automatisch.
 *
 *  Ziel: Tizen-Chromium (Chrome 69+), daher ES5-Stil.
 */
(function () {
  if (window.__floatplaneTizenLoaded) return;
  window.__floatplaneTizenLoaded = true;

  var RING = 'fp-tv-ring';
  var FS_CLASS = 'fp-tv-fs';
  var active = null;
  var barVisible = false;

  /* ---------- CSS ---------- */
  var css = document.createElement('style');
  css.textContent =
    'html,body{overflow-y:auto!important;overflow-x:hidden!important;}' +
    'html::-webkit-scrollbar,body::-webkit-scrollbar{width:0!important;height:0!important;}' +
    /* Fokusring innen: overflow:hidden kann ihn nicht abschneiden */
    '.' + RING + '{box-shadow:inset 0 0 0 6px #00c2ff,inset 0 0 0 9px #001b26!important;' +
    'outline:none!important;z-index:3;}' +
    '.' + RING + '.card{transform:scale(1.04);transition:transform .12s;}' +
    /* Leanback: abgedunkelter Rand um den Fokusbereich */
    '#fp-tv-vig{position:fixed;inset:0;z-index:2147483500;pointer-events:none;' +
    'box-shadow:inset 0 0 160px 40px rgba(0,0,0,.75);opacity:0;transition:opacity .2s;}' +
    '#fp-tv-vig.on{opacity:1;}' +
    '#fp-tv-cursor{position:fixed;z-index:2147483600;pointer-events:none;' +
    'border:6px solid #00c2ff;border-radius:10px;background:rgba(0,194,255,.12);' +
    'box-shadow:0 0 0 3px #000,0 0 22px 6px rgba(0,194,255,.85);}' +
    '#fp-tv-cursor.player{border-color:#ff9500;background:rgba(255,149,0,.10);' +
    'box-shadow:0 0 0 3px #000,0 0 22px 6px rgba(255,149,0,.8);}' +
    '#fp-tv-cursor.off{display:none;}' +
    /* Titel-Banner unten (Leanback) */
    '#fp-tv-cap{position:fixed;left:24px;right:24px;bottom:18px;z-index:2147483650;' +
    'background:linear-gradient(90deg,rgba(0,0,0,.9),rgba(0,0,0,.55));color:#fff;' +
    'font:600 26px/1.25 sans-serif;padding:12px 20px;border-left:8px solid #00c2ff;' +
    'border-radius:6px;pointer-events:none;opacity:0;transition:opacity .18s;' +
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
    '#fp-tv-cap.on{opacity:1;}' +
    'html.fp-tv-fson,html.fp-tv-fson body{background:#000!important;}' +
    '.' + FS_CLASS + '{position:fixed!important;top:0!important;left:0!important;' +
    'width:100vw!important;height:100vh!important;max-width:none!important;' +
    'z-index:2147483000!important;object-fit:contain!important;background:#000!important;}' +
    '#fp-tv-toast{position:fixed;left:50%;top:8%;transform:translateX(-50%);' +
    'z-index:2147483647;background:rgba(0,0,0,.85);color:#fff;font:22px/1.3 sans-serif;' +
    'padding:10px 22px;border-radius:10px;pointer-events:none;opacity:0;transition:opacity .25s;}' +
    '#fp-tv-toast.on{opacity:1;}' +
    '#fp-tv-bar{position:fixed;left:0;right:0;bottom:0;z-index:2147483646;' +
    'display:flex;gap:10px;justify-content:center;align-items:center;' +
    'padding:16px 10px;background:rgba(0,0,0,.86);font:20px/1 sans-serif;color:#fff;' +
    'transition:opacity .2s;}' +
    '#fp-tv-bar.off{opacity:0;pointer-events:none;height:0;padding:0;overflow:hidden;}' +
    '.fp-tv-btn{background:#222;border:3px solid #444;border-radius:12px;color:#fff;' +
    'font:22px/1 sans-serif;padding:14px 22px;white-space:nowrap;}' +
    '.fp-tv-btn.sel{border-color:#00c2ff;background:#004a66;box-shadow:0 0 16px rgba(0,194,255,.9);}';
  (document.head || document.documentElement).appendChild(css);

  var cursorEl = document.createElement('div');
  cursorEl.id = 'fp-tv-cursor';
  cursorEl.className = 'off';
  document.documentElement.appendChild(cursorEl);

  var vig = document.createElement('div');
  vig.id = 'fp-tv-vig';
  document.documentElement.appendChild(vig);

  var cap = document.createElement('div');
  cap.id = 'fp-tv-cap';
  document.documentElement.appendChild(cap);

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

  /* ---------- Helfer ---------- */
  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    if (el.tagName !== 'VIDEO' && el.offsetParent === null &&
      window.getComputedStyle(el).position !== 'fixed') return false;
    var r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    // Floatplane baut seine Sidebar doppelt in den DOM (eine Kopie liegt bei
    // x=-241 ausserhalb des Viewports). Solche Elemente duerfen kein Ziel sein.
    if (r.right <= 0 || r.bottom <= 0 || r.left >= window.innerWidth || r.top >= window.innerHeight) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    var st = window.getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') return false;
    return true;
  }

  function isClickable(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === 'A' || tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' ||
      tag === 'TEXTAREA' || tag === 'SUMMARY' || tag === 'LABEL') return true;
    var role = el.getAttribute('role');
    if (role === 'button' || role === 'link' || role === 'tab' || role === 'menuitem') return true;
    if (el.hasAttribute('onclick')) return true;
    if (el.hasAttribute('tabindex') && el.tabIndex >= 0) return true;
    try { if (window.getComputedStyle(el).cursor === 'pointer') return true; } catch (e) {}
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

  function playerRegion() {
    var v = bigVideo();
    if (v) {
      var r = v.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height, video: v };
    }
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
      if (el.tagName !== 'IMG' && !el.querySelector('img,video,picture')) continue;
      var a = rr.width * rr.height;
      if (a > bestArea) { bestArea = a; best = el; }
    }
    if (best) {
      var rb = best.getBoundingClientRect();
      return { left: rb.left, top: rb.top, width: rb.width, height: rb.height, video: null };
    }
    return null;
  }

  /* ---------- Ziele sammeln ---------- */
  var cache = [], cacheDirty = true, cacheTime = 0;
  var SEL = 'a[href],button,input:not([type="hidden"]),select,textarea,summary,' +
    '[role="button"],[role="link"],[role="tab"],[role="menuitem"],[tabindex],[onclick]';

  function climbToCard(hit) {
    var cur = hit, guard = 0;
    while (cur && cur.parentNode && guard++ < 10) {
      var p = cur.parentNode;
      if (!p || p === document.body || p === document.documentElement) break;
      if (!isClickable(p)) break;
      var rc = cur.getBoundingClientRect(), rp = p.getBoundingClientRect();
      if (rp.width > window.innerWidth * 0.9) break;
      var areaC = rc.width * rc.height, areaP = rp.width * rp.height;
      if (areaP <= areaC || areaP > areaC * 4) break;
      cur = p;
    }
    return cur;
  }

  function collect() {
    var now = Date.now();
    if (!cacheDirty && (now - cacheTime) < 250) return cache;
    cacheTime = now; cacheDirty = false;

    var hits = Array.prototype.slice.call(document.querySelectorAll(SEL));

    // Alles mit cursor:pointer ohne Semantik (Karten, Thumbs, Poster)
    var all = document.querySelectorAll('div,li,article,figure,section,span,p,h1,h2,h3,img');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var rr = el.getBoundingClientRect();
      if (rr.width < 30 || rr.height < 30) continue;
      if (rr.bottom < -150 || rr.top > window.innerHeight + 150) continue;
      // Riesige Container (Sidebar-Wrapper, Feed-Listen) sind keine Ziele
      if (rr.width > window.innerWidth * 0.8 || rr.height > window.innerHeight * 0.7) continue;
      // Elemente innerhalb eines Links/Buttons sind keine eigenen Ziele
      var insideClickable = false;
      var pp = el.parentNode;
      while (pp && pp !== document.body) {
        if (pp.nodeType === 1 && pp.matches && pp.matches(SEL)) { insideClickable = true; break; }
        pp = pp.parentNode;
      }
      if (insideClickable) continue;
      var st;
      try { st = window.getComputedStyle(el); } catch (e) { continue; }
      if (st.cursor !== 'pointer') continue;
      if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') continue;
      hits.push(el);
    }

    var seenHit = [], targets = [];
    var hitSet = [];
    for (var j = 0; j < hits.length; j++) {
      var h = hits[j];
      if (!h || h.nodeType !== 1) continue;
      if (seenHit.indexOf(h) !== -1) continue;
      seenHit.push(h);
      if (h.id && /^fp-tv-/.test(h.id)) continue;
      if (!isVisible(h)) continue;
      if (h.tagName === 'VIDEO') continue;
      if (h.disabled) continue;
      try { if (window.getComputedStyle(h).pointerEvents === 'none') continue; } catch (e2) {}
      var hr = h.getBoundingClientRect();
      if (hr.width > window.innerWidth * 0.8 || hr.height > window.innerHeight * 0.7) continue;
      // Container, die selbst Links/Buttons enthalten (Sidebar-Wrapper, Menue-Listen),
      // sind keine Ziele. Ein <a> oder <button> darf natuerlich Kinder haben.
      if (h.tagName !== 'A' && h.tagName !== 'BUTTON') {
        var kids = h.querySelectorAll('a[href],button,[role="button"],[tabindex]');
        if (kids.length > 0) continue;
        // ... und auch sonst kein Element mit cursor:pointer enthalten
        if (h.getElementsByTagName('*').length > 3) {
          var hasPtr = false;
          var sub = h.getElementsByTagName('*');
          for (var s = 0; s < sub.length && s < 60; s++) {
            try { if (window.getComputedStyle(sub[s]).cursor === 'pointer') { hasPtr = true; break; } } catch (e3) {}
          }
          if (hasPtr) continue;
        }
      }
      // Treffer, die in einem anderen klickbaren Treffer stecken, sind keine eigenen Ziele
      var inside = false;
      var anc = h.parentNode;
      while (anc && anc !== document.body) {
        if (anc.nodeType === 1 && hits.indexOf(anc) !== -1) { inside = true; break; }
        anc = anc.parentNode;
      }
      if (inside) continue;
      var card = climbToCard(h);
      targets.push({ hit: h, card: card, isPlayer: false });
    }

    // Ziele mit fast gleicher Flaeche zusammenfassen (aeusseres gewinnt)
    var out = [];
    for (var k = 0; k < targets.length; k++) {
      var t = targets[k];
      var ra = t.card.getBoundingClientRect();
      var dup = false;
      for (var m = 0; m < targets.length; m++) {
        if (m === k) continue;
        var u = targets[m];
        if (u.card === t.card) {
          // gleiche Karte: nimm den innersten Treffer
          if (u.hit !== t.hit && t.hit.contains(u.hit)) { dup = true; break; }
          continue;
        }
        if (u.card.contains(t.card)) {
          var rb = u.card.getBoundingClientRect();
          if (rb.width * rb.height <= ra.width * ra.height * 1.15) { dup = true; break; }
        }
      }
      if (!dup) out.push(t);
    }

    // Nur ein echtes grosses <video> ist ein Player-Ziel. Poster-Kaesten
    // werden schon als normale Karten erfasst, ein zusaetzliches Overlay-Ziel
    // hat vorher die ganze Navigation blockiert (oranger Balken links).
    if (bigVideo()) {
      out.unshift({ hit: null, card: null, isPlayer: true });
    }

    cache = out;
    return out;
  }

  function markDirty() { cacheDirty = true; }

  function targetRect(t) {
    if (!t) return null;
    if (t.isPlayer) {
      var pr = playerRegion();
      if (!pr) return null;
      return {
        left: pr.left, top: pr.top, right: pr.left + pr.width, bottom: pr.top + pr.height,
        width: pr.width, height: pr.height,
        cx: pr.left + pr.width / 2, cy: pr.top + pr.height / 2
      };
    }
    var r = t.card.getBoundingClientRect();
    return {
      left: r.left, top: r.top, right: r.right, bottom: r.bottom,
      width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2
    };
  }

  /* ---------- Darstellung ---------- */
  function clearRing() {
    if (active && active.card && active.card.classList) active.card.classList.remove(RING, 'card');
  }

  function drawCursor() {
    var fsOn = document.documentElement.classList.contains('fp-tv-fson');
    if (barVisible || videoPlaying() || fsOn) {
      cursorEl.className = 'off'; vig.className = ''; cap.className = ''; return;
    }
    var r = active ? targetRect(active) : null;
    if (!r || r.width < 4) { cursorEl.className = 'off'; vig.className = ''; cap.className = ''; return; }
    cursorEl.className = active.isPlayer ? 'player' : '';
    cursorEl.style.left = Math.max(0, r.left) + 'px';
    cursorEl.style.top = Math.max(0, r.top) + 'px';
    cursorEl.style.width = Math.max(0, Math.min(r.width, window.innerWidth)) + 'px';
    cursorEl.style.height = Math.max(0, Math.min(r.height, window.innerHeight)) + 'px';
    vig.className = 'on';
    if (active.isPlayer) {
      cap.textContent = 'Video';
      cap.className = 'on';
      cap.style.borderLeftColor = '#ff9500';
    } else {
      var txt = (active.card.innerText || active.card.getAttribute('aria-label') ||
        active.card.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
      if (txt && txt.length > 2) {
        cap.textContent = txt.slice(0, 90);
        cap.className = 'on';
        cap.style.borderLeftColor = '#00c2ff';
      } else { cap.className = ''; }
    }
  }

  function setActive(t) {
    clearRing();
    active = t;
    if (t && t.card && t.card.classList) {
      t.card.classList.add(RING);
      try {
        var tag = t.card.tagName;
        if (tag !== 'A' && tag !== 'BUTTON') t.card.classList.add('card');
      } catch (e) {}
      try { t.card.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); }
      catch (e2) { try { t.card.scrollIntoView(true); } catch (e3) {} }
    }
    if (t && t.hit && t.hit !== t.card) {
      try { t.hit.focus({ preventScroll: true }); } catch (e4) {}
    }
    drawCursor();
  }

  /* ---------- Navigation ---------- */
  function sameTarget(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.isPlayer && b.isPlayer) return true;
    return !a.isPlayer && !b.isPlayer && a.hit === b.hit;
  }

  function findActiveIndex(all) {
    for (var i = 0; i < all.length; i++) if (sameTarget(all[i], active)) return i;
    return -1;
  }

  function pickDirection(dir) {
    var all = collect();
    if (!all.length) return null;
    var ai = findActiveIndex(all);
    if (ai === -1) return all[0];
    active = all[ai]; // frisches Objekt aus dem Cache, sonst laeuft der Vergleich ins Leere
    var a = targetRect(active);
    if (!a) return all[0];
    var best = null, bestScore = Infinity;
    var fallback = null, fallbackScore = Infinity;

    for (var i = 0; i < all.length; i++) {
      var cand = all[i];
      if (i === ai) continue;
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
    if (v && v.paused) { try { v.play(); } catch (e) {} return true; }
    var pr = playerRegion();
    if (!pr) return false;
    var cx = pr.left + pr.width / 2, cy = pr.top + pr.height / 2;
    var hit = document.elementFromPoint(cx, cy);
    var guard = 0;
    while (hit && guard++ < 8) {
      if (isClickable(hit)) { try { hit.click(); } catch (e1) {} return true; }
      hit = hit.parentNode;
    }
    if (hit && hit.click) { try { hit.click(); } catch (e2) {} return true; }
    return false;
  }

  /* ---------- Vollbild per CSS ---------- */
  var fsSavedParent = null, fsSavedNext = null;

  function enterFullscreen() {
    var v = bigVideo();
    if (!v) { showToast('Kein Video'); return; }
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
    // Floatplane-Player: Zahnrad "Playback Settings" -> "Quality" -> oberste Stufe
    var gear = [...document.querySelectorAll('button,[role="button"],[aria-label],[title]')]
      .find(function (e) { return /playback settings|settings/i.test((e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('title') || '')) && isVisible(e); });
    if (!gear) {
      if (!pickHighestQuality()) showToast('Kein Qualitaets-Menue gefunden');
      return;
    }
    gear.click();
    setTimeout(function () {
      var q = [...document.querySelectorAll('div,span,button,li')]
        .find(function (e) { return (e.innerText || '').trim() === 'Quality' && isVisible(e); });
      if (q) q.click();
      setTimeout(function () {
        var items = [...document.querySelectorAll('div,li,button,span')]
          .filter(function (e) { return /^(_panelItemContainer_|panelItem)/.test(e.className || '') && isVisible(e); });
        var labels = items.map(function (e) { return { el: e, t: (e.innerText || '').trim() }; })
          .filter(function (o) { return /^(4K|2160p?|1440p?|1080p?|720p?|480p?)/i.test(o.t); })
          .sort(function (a, b) { return qualityRank(b.t) - qualityRank(a.t); });
        if (labels.length) {
          labels[0].el.click();
          showToast('Qualitaet: ' + labels[0].t);
        } else if (!pickHighestQuality()) {
          showToast('Keine Qualitaets-Optionen gefunden');
        }
      }, 500);
    }, 400);
  }

  function restartVideo() {
    var v = bigVideo();
    if (!v) { showToast('Kein Video'); return; }
    try { v.currentTime = 0; v.play(); showToast('Von vorn'); } catch (e) {}
  }

  // Dark Mode + hoechste Qualitaet vorbelegen. Floatplane speichert beides
  // in localStorage; resolution null heisst Auto, "4K" ist die oberste Stufe.
  try {
    var th = localStorage.getItem('fp:theme-preferred');
    if (th !== '"dark"' && th !== 'dark') {
      localStorage.setItem('fp:theme-preferred', '"dark"');
      document.documentElement.classList.remove('theme-light');
      document.documentElement.classList.add('theme-dark');
    }
  } catch (e0) {}
  try {
    var psRaw = localStorage.getItem('fp:player:settings');
    if (psRaw) {
      var ps = JSON.parse(psRaw);
      if (!ps.resolution || ps.resolution === 'Auto' || ps.resolution === 'auto') {
        ps.resolution = '4K';
        localStorage.setItem('fp:player:settings', JSON.stringify(ps));
      }
    }
  } catch (e00) {}

  /* ---------- Player-Leiste ---------- */
  var bar, barButtons = [], barIdx = 0, barTimer = null;

  function buildBar() {
    if (bar) return;
    bar = document.createElement('div');
    bar.id = 'fp-tv-bar';
    bar.className = 'off';
    var defs = [
      { t: 'Play/Pause', f: togglePlay },
      { t: '-10 s', f: function () { seek(-10); } },
      { t: '+10 s', f: function () { seek(10); } },
      { t: 'Von vorn', f: restartVideo },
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
    // Timer neu starten, sonst schliesst die Leiste mitten im Navigieren
    // und die Pfeiltasten spulen ploetzlich wieder.
    if (barVisible) {
      if (barTimer) clearTimeout(barTimer);
      barTimer = setTimeout(closeBar, 8000);
    }
  }

  function openBar() {
    buildBar();
    barVisible = true;
    bar.className = '';
    drawCursor();
    if (barTimer) clearTimeout(barTimer);
    barTimer = setTimeout(closeBar, 8000);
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
      e.stopPropagation();
      if (k === 37) { selectBar(barIdx - 1); e.preventDefault(); return; }
      if (k === 39) { selectBar(barIdx + 1); e.preventDefault(); return; }
      if (k === 13) { barButtons[barIdx].f(); e.preventDefault(); return; }
      if (k === KEY_BACK || k === 38 || k === 40) { closeBar(); e.preventDefault(); return; }
      if (k === KEY_PLAY || k === KEY_PLAYPAUSE || k === KEY_PAUSE) { togglePlay(); e.preventDefault(); return; }
      if (k === KEY_FF) { seek(10); e.preventDefault(); return; }
      if (k === KEY_RW) { seek(-10); e.preventDefault(); return; }
      // Alles andere (auch 33/34 Kanal) nicht an den Player durchlassen,
      // solange die Leiste offen ist.
      e.preventDefault();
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
        if (videoPlaying()) openBar();
        else { startPlayer(); setTimeout(function () { if (videoPlaying()) openBar(); }, 700); }
        e.preventDefault(); return;
      }
      if (active && active.hit) {
        try { active.hit.click(); } catch (e1) {}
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

  /* ---------- Fokus nachziehen ---------- */
  function ensureFocus() {
    if (active) {
      if (active.isPlayer) { if (playerRegion()) return; }
      else if (document.contains(active.card)) {
        var r = active.card.getBoundingClientRect();
        if (r.width > 4 && r.bottom > 0 && r.top < window.innerHeight) return;
      }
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
