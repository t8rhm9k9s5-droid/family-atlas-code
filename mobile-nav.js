/* mobile-nav.js: нижняя панель разделов, меню «Ещё» и жест закрытия карточки (до 650 px). */
(function () {
  'use strict';
  try {
    if (window.__mnavInit) return;
    window.__mnavInit = true;

    var mq = matchMedia('(max-width:650px)'), still = matchMedia('(prefers-reduced-motion:reduce)');
    var S = { on: false, unlocked: false, nav: null, dock: null, sheet: null, sig: '', opener: null, drag: null, obs: [] };
    var TINT = 'rgba(36,83,66,.13);background:color-mix(in srgb,var(--accent,#245342) 13%,transparent)';
    var CSS = [
      '#mnav{position:fixed;left:12px;right:12px;bottom:max(12px,calc(env(safe-area-inset-bottom,0px) - 14px));height:64px;box-sizing:border-box;z-index:55;display:flex;align-items:center;gap:2px;padding:4px 6px;border:1px solid var(--theme-line,#dedfd6);border-radius:22px;background:var(--theme-card,#fffefa);background:color-mix(in srgb,var(--theme-card,#fffefa) 88%,transparent);backdrop-filter:blur(18px) saturate(160%);-webkit-backdrop-filter:blur(18px) saturate(160%);box-shadow:0 8px 28px #1f352a24;transition:opacity .15s}',
      '@supports not (backdrop-filter:blur(1px)){#mnav{background:var(--theme-card,#fffefa)}}',
      '.mnav-i,.mm-row{box-sizing:border-box;margin:0;border:0;background:none;color:var(--theme-muted,#68756d);font:500 12px/1.1 -apple-system,sans-serif}',
      '.mnav-i{flex:1 1 0;min-width:0;min-height:44px;height:56px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:16px}',
      '.mnav-i.on,.mm-row.on{color:var(--accent,#245342);background:' + TINT + '}',
      '.mnav-g{display:block;height:20px;line-height:20px;font-size:18px;text-align:center}',
      '.mnav-l{display:block;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:11.5px;letter-spacing:-.1px}',
      'body.mnav-on .sidebar nav{display:none}',
      'body.mnav-on main{padding-bottom:calc(64px + 40px + env(safe-area-inset-bottom,0px))}',
      'body.mnav-on.mnav-detail #mnav{opacity:0;pointer-events:none}',
      'body.mnav-on #detail .detailbar{touch-action:none}',
      '#mnavMore{position:fixed;inset:0;z-index:80;display:flex;align-items:flex-end;background:rgba(20,32,27,.38)}',
      '#mnavMore[hidden]{display:none!important}',
      '#mnavMore .mm-sheet{box-sizing:border-box;width:100%;max-height:80dvh;overflow:auto;padding:0 12px calc(18px + env(safe-area-inset-bottom,0px));border-radius:20px 20px 0 0;background:var(--theme-card,#fffefa);color:var(--theme-ink,#253e35)}',
      '#mnavMore .mm-head{padding:9px 0 6px;text-align:center;touch-action:none}',
      '.mm-grab{display:inline-block;width:40px;height:4px;border-radius:4px;background:var(--theme-line,#dedfd6)}',
      '#mnavMore .mm-row{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:10px 12px;border-radius:12px;font-size:16px;text-align:left;color:var(--theme-ink,#253e35)}',
      '#mnavMore .mm-row .mnav-g{width:26px;font-size:20px}',
      '#mnavMore hr{border:0;border-top:1px solid var(--theme-line,#dedfd6);margin:8px 6px}',
      '@media (prefers-reduced-motion:reduce){#mnav,#mnavMore *{transition:none!important}}',
      /* читаемость на телефоне: поднимаем мелкие размеры из atlas.css */
      'body.mnav-on :is(.masthead .eyebrow,.intro .eyebrow,.map-hint,.legend,.detailbar>span,.relative small,.private,.brand small){font-size:12px}',
      'body.mnav-on :is(.intro p,.evidence p,.fact p){font-size:14px}',
      'body.mnav-on :is(.quickroutes button,.switch button){font-size:13px;min-height:40px}',
      'body.mnav-on .toggle{font-size:12px;min-height:36px}',
      'body.mnav-on .map-controls button{min-height:44px;min-width:44px}',
      'body.mnav-on .relative span{font-size:12px}',
      'body.mnav-on .source{font-size:13px;min-height:36px}'
    ].join('\n');

    var $ = function (s) { return document.querySelector(s); };
    var $$ = function (s) { return [].slice.call(document.querySelectorAll(s)); };
    function mk(tag, cls, txt) {
      var e = document.createElement(tag);
      e.className = cls || '';
      if (txt != null) e.textContent = txt;
      return e;
    }
    // Всегда свежий поиск: приложение может перерисовать навигацию.
    function findNav() { var n = $('.sidebar nav') || $('nav'); return n && n.querySelector('button') ? n : null; }
    function navBtns() { var n = findNav(); return n ? [].slice.call(n.querySelectorAll('button')) : []; }
    function sideActs() { return $$('.sidebottom a, .sidebottom button'); }
    // Подпись без иконки и счётчика.
    function label(b) {
      var c = b.cloneNode(true);
      [].forEach.call(c.querySelectorAll('span,small'), function (x) { x.remove(); });
      return c.textContent.replace(/\s+/g, ' ').trim();
    }
    // короткая подпись для панели: слова, пока влезают ~11 знаков («Тара и Тарский уезд» → «Тара и»→«Тара»); полное — в aria-label
    function short(t) {
      var w = t.split(' '), r = w[0];
      for (var i = 1; i < w.length && (r + ' ' + w[i]).length <= 11; i++) r += ' ' + w[i];
      return r.replace(/\s+(и|в|на|с|по|из|к)$/i, '');
    }
    function glyph(b) { var s = b.querySelector('span'); return s ? s.textContent.trim() : ''; }
    function act(list) {
      for (var i = 0; i < list.length; i++) if (list[i].getAttribute('aria-pressed') === 'true') return i;
      return -1;
    }
    function detailOpen() { var d = $('#detail'); return !!d && !d.hidden; }

    /* ---------- нижняя панель ---------- */
    function item(g, text, k) {
      var b = mk('button', 'mnav-i');
      b.type = 'button';
      b.dataset.k = k;
      b.setAttribute('aria-label', text);
      b.append(mk('span', 'mnav-g', g), mk('span', 'mnav-l', short(text)));
      return b;
    }
    function build() {
      var btns = navBtns();
      S.dock.textContent = '';
      btns.slice(0, 4).forEach(function (b, i) { S.dock.appendChild(item(glyph(b), label(b), String(i))); });
      if (btns.length > 4 || sideActs().length) S.dock.appendChild(item('⋯', 'Ещё', 'more'));
    }
    function refresh() {
      if (!S.dock) return;
      var a = act(navBtns());
      $$('#mnav .mnav-i').forEach(function (b) {
        var k = b.dataset.k, on = k === 'more' ? a > 3 : Number(k) === a;
        if (k !== 'more') b.setAttribute('aria-pressed', String(on));
        b.classList.toggle('on', on);
      });
    }
    // Вызов исходной кнопки; при смене раздела — наверх.
    function go(i) {
      var list = navBtns(), before = act(list);
      if (!list[i]) return;
      list[i].click();
      setTimeout(function () {
        refresh();
        if (act(navBtns()) !== before) window.scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' });
      }, 60);
    }
    function dockClick(e) {
      var b = e.target.closest ? e.target.closest('.mnav-i') : null;
      if (!b) return;
      if (b.dataset.k === 'more') openSheet(b); else go(Number(b.dataset.k));
    }

    /* ---------- меню «Ещё» ---------- */
    function row(g, text, on, fn) {
      var b = mk('button', 'mm-row' + (on ? ' on' : ''));
      b.type = 'button';
      if (on) b.setAttribute('aria-pressed', 'true');
      if (g) b.append(mk('span', 'mnav-g', g));
      b.append(mk('span', '', text));
      b.onclick = fn;
      return b;
    }
    function openSheet(opener) {
      if (!S.sheet) {
        var m = mk('div');
        m.id = 'mnavMore';
        m.hidden = true;
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.setAttribute('aria-label', 'Ещё');
        m.innerHTML = '<div class="mm-sheet"><div class="mm-head"><i class="mm-grab"></i></div><div class="mm-list"></div></div>';
        m.onclick = function (e) { if (e.target === m) closeSheet(true); };
        document.body.appendChild(m);
        S.sheet = m;
      }
      var list = $('#mnavMore .mm-list'), navs = navBtns(), a = act(navs), acts = sideActs();
      list.textContent = '';
      navs.forEach(function (b, i) {
        if (i > 3) list.appendChild(row(glyph(b), label(b), i === a, function () { closeSheet(true); go(i); }));
      });
      if (acts.length && navs.length > 4) list.appendChild(mk('hr'));
      acts.forEach(function (x, k) {
        list.appendChild(row('', label(x) || x.getAttribute('aria-label') || '', false, function () {
          closeSheet(false);
          if (sideActs()[k]) sideActs()[k].click();
        }));
      });
      S.sheet.hidden = false;
      S.opener = opener;
      var f = $('#mnavMore .mm-row');
      if (f) f.focus();
    }
    function closeSheet(restore) {
      if (!S.sheet || S.sheet.hidden) return;
      S.sheet.hidden = true;
      if (restore && S.opener && S.opener.isConnected) S.opener.focus();
    }

    /* ---------- жест вниз: меню и карточка ---------- */
    function onDown(e) {
      var t = e.target, d = null;
      if (!S.on || S.drag || !t.closest) return;
      if (S.sheet && !S.sheet.hidden && t.closest('#mnavMore .mm-head')) d = { kind: 'sheet', node: $('#mnavMore .mm-sheet'), limit: 80 };
      else if (t.closest('#detail .detailbar') && !t.closest('button,a') && detailOpen()) d = { kind: 'detail', node: $('#detail'), limit: 110 };
      if (d) { d.id = e.pointerId; d.y0 = e.clientY; d.t0 = e.timeStamp; d.dy = 0; S.drag = d; }
    }
    function onMove(e) {
      var d = S.drag;
      if (!d || e.pointerId !== d.id) return;
      d.dy = Math.max(0, e.clientY - d.y0); // только вниз
      d.node.style.transition = 'none';
      d.node.style.transform = 'translateY(' + d.dy + 'px)';
    }
    function onUp(e) {
      var d = S.drag;
      if (!d || e.pointerId !== d.id) return;
      S.drag = null;
      var fast = d.dy > 24 && d.dy / Math.max(1, e.timeStamp - d.t0) > 0.6;
      d.node.style.transition = still.matches ? 'none' : 'transform .18s ease';
      d.node.style.transform = '';
      if (d.dy > d.limit || fast) {
        if (d.kind === 'sheet') closeSheet(true);
        else { var x = $('#detail .detailbar>button:last-child'); if (x) x.click(); }
      }
    }
    // Пока карточка открыта, панель скрыта.
    function syncDetail() {
      var open = detailOpen(), d = $('#detail');
      document.body.classList.toggle('mnav-detail', open);
      if (!open && d) d.style.transform = '';
    }
    function guard(f) { return function (e) { try { f(e); } catch (x) { S.drag = null; } }; }
    var H = {
      down: guard(onDown), move: guard(onMove), up: guard(onUp),
      key: guard(function (e) { if (e.key === 'Escape') closeSheet(true); })
    };
    function listen(add) {
      [['keydown', 'key'], ['pointerdown', 'down'], ['pointermove', 'move'], ['pointerup', 'up'], ['pointercancel', 'up']]
        .forEach(function (p) { document[add ? 'addEventListener' : 'removeEventListener'](p[0], H[p[1]]); });
    }

    /* ---------- включение и выключение ---------- */
    // Наблюдатели: перерисовка навигации, смена body, открытие карточки.
    function watch(nav) {
      S.obs.forEach(function (m) { m.disconnect(); });
      var jobs = [[document.body, { childList: true }, sync],
        [nav.parentNode, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] }, sync]];
      if ($('#detail')) jobs.push([$('#detail'), { attributes: true, attributeFilter: ['hidden'] }, syncDetail]);
      S.obs = jobs.map(function (j) {
        var t = 0, mo = new MutationObserver(function () { clearTimeout(t); t = setTimeout(j[2], 80); });
        mo.observe(j[0], j[1]);
        return mo;
      });
    }
    function activate(nav) {
      if (!$('#mnavCss')) {
        var st = mk('style', '', CSS);
        st.id = 'mnavCss';
        document.head.appendChild(st);
      }
      S.on = true;
      S.nav = nav;
      S.sig = '';
      S.dock = mk('div');
      S.dock.id = 'mnav';
      S.dock.setAttribute('role', 'navigation');
      S.dock.setAttribute('aria-label', 'Разделы');
      S.dock.onclick = dockClick;
      document.body.appendChild(S.dock);
      document.body.classList.add('mnav-on');
      listen(true);
      watch(nav);
      syncDetail();
    }
    function deactivate() {
      S.on = false;
      S.obs.forEach(function (m) { m.disconnect(); });
      S.obs = [];
      listen(false);
      [S.dock, S.sheet].forEach(function (n) { if (n) n.remove(); });
      S.dock = S.sheet = S.drag = S.opener = null;
      document.body.classList.remove('mnav-on', 'mnav-detail');
      if ($('#detail')) $('#detail').style.transform = '';
    }
    function sync() {
      try {
        var nav = findNav();
        if (!document.body || !mq.matches || !nav || (!S.unlocked && document.body.classList.contains('locked'))) {
          if (S.on) deactivate();
          return;
        }
        if (S.on && !S.dock.isConnected) deactivate(); // приложение заменило body
        if (!S.on) activate(nav);
        else if (nav !== S.nav) { S.nav = nav; watch(nav); }
        var sig = navBtns().map(label).join('|') + '#' + sideActs().length;
        if (sig !== S.sig) { S.sig = sig; build(); }
        refresh();
      } catch (e) { /* панель не должна ломать приложение */ }
    }

    if (mq.addEventListener) mq.addEventListener('change', sync); else mq.addListener(sync);
    addEventListener('atlas-unlocked', function () { S.unlocked = true; sync(); });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync); else sync();
  } catch (err) { /* сайт работает и без панели */ }
})();
