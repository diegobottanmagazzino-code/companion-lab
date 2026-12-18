/* app.js — boot and shell wiring. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, t = LM.t, esc = LM.esc;

  function applyTheme(th) {
    document.documentElement.setAttribute('data-theme', th === 'dark' ? 'dark' : 'light');
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', th === 'dark' ? '#101211' : '#f6f5f1');
  }

  /* ---------------- universal search -------------------------------- */
  function searchAll(q) {
    q = String(q || '').toLowerCase().trim();
    if (q.length < 2) return [];
    var out = [];
    var push = function (label, sub, go, kind) { out.push({ label: label, sub: sub, go: go, kind: kind }); };
    // modules
    Object.keys(LM.modules).forEach(function (id) {
      var name = t('nav.' + id);
      if (name.toLowerCase().indexOf(q) >= 0) push(name, t('nav.group.calc'), '#/' + id, 'mod');
    });
    // calculators
    Object.keys(LM.calc.list).forEach(function (k) {
      var name = LM.calc.list[k].label();
      if (name.toLowerCase().indexOf(q) >= 0) push(name, t('calc.title'), '#/calc/' + k, 'calc');
    });
    // quant tabs
    Object.keys(LM.quant.TABS).forEach(function (k) {
      var name = LM.quant.TABS[k].label();
      if (name.toLowerCase().indexOf(q) >= 0) push(name, t('q.title'), '#/quant/' + k, 'quant');
    });
    // formulas
    LM.formulas.all().forEach(function (f) {
      var name = LM.formulas.label(f);
      if ((name + ' ' + f.expr).toLowerCase().indexOf(q) >= 0) push(name, f.expr, '#/formulary/' + f.id, 'formula');
    });
    // library objects
    [['reagents', 'reg.title'], ['buffers', 'buf.title'], ['vessels', 'ves.title'], ['protocols', 'pro.title'], ['panels', 'flow.title'], ['designs', 'des.designs'], ['recipes', 'ui.recipes']].forEach(function (pair) {
      LM.store.list(pair[0]).forEach(function (o) {
        if (String(o.name || '').toLowerCase().indexOf(q) >= 0) {
          var go = pair[0] === 'buffers' ? '#/buffers/' + o.id :
            pair[0] === 'protocols' ? '#/protocols/' + o.id :
              pair[0] === 'reagents' ? '#/reagents' :
                pair[0] === 'vessels' ? '#/vessels' :
                  pair[0] === 'panels' ? '#/flow' :
                    pair[0] === 'designs' ? '#/design' : '#/calc';
          push(o.name, t(pair[1]), go, 'lib');
        }
      });
    });
    // history
    LM.store.get().history.slice(0, 300).forEach(function (h) {
      if ((h.title + ' ' + h.summary + ' ' + (h.note || '')).toLowerCase().indexOf(q) >= 0)
        push(h.title, LM.dt(h.ts) + ' · ' + h.summary, 'history:' + h.id, 'hist');
    });
    return out.slice(0, 24);
  }

  function wireShell() {
    LM.$$('[data-ico]').forEach(function (el) { el.innerHTML = LM.icon(el.getAttribute('data-ico')); });
    var side = document.getElementById('side');
    document.getElementById('side-open').onclick = function () { side.classList.add('open'); };
    document.getElementById('side-close').onclick = function () { side.classList.remove('open'); };
    document.getElementById('btn-settings').onclick = function () { U.route('#/settings'); };
    document.getElementById('btn-history').onclick = function () { U.route('#/history'); };
    document.getElementById('btn-bench').onclick = function () { LM.bench.open(); };
    document.getElementById('btn-theme').onclick = function () {
      var st = LM.store.get();
      st.theme = st.theme === 'dark' ? 'light' : 'dark';
      LM.store.save(true);
      applyTheme(st.theme);
    };
    LM.$$('.lang-sw button').forEach(function (b) {
      b.onclick = function () {
        var l = b.getAttribute('data-lang');
        LM.setLang(l);
        LM.store.get().lang = l;
        LM.store.save(true);
        LM.$$('.lang-sw button').forEach(function (x) { x.classList.toggle('on', x === b); });
        U.buildNav();
        U.render();
      };
    });
    // global navigation by data-go
    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('[data-go]') : null;
      if (a) {
        var go = a.getAttribute('data-go');
        side.classList.remove('open');
        U.route(go);
        return;
      }
      if (e.target.closest && e.target.closest('[data-sheet-close]')) U.closeSheet();
      var wrap = document.getElementById('sheet-wrap');
      if (e.target === wrap) U.closeSheet();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { U.closeSheet(); document.getElementById('side').classList.remove('open'); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); document.getElementById('omni').focus(); }
    });
    // universal search
    var omni = document.getElementById('omni'), res = document.getElementById('omni-res');
    var show = function (items) {
      if (!items.length) { res.hidden = true; return; }
      res.innerHTML = items.map(function (i, n) {
        return '<button class="omni-row" data-omni="' + n + '"><span>' + esc(i.label) + '</span><small>' + esc(i.sub || '') + '</small></button>';
      }).join('');
      res.hidden = false;
      LM.$$('[data-omni]', res).forEach(function (b) {
        b.onclick = function () {
          var i = items[Number(b.getAttribute('data-omni'))];
          res.hidden = true; omni.value = '';
          if (i.go.indexOf('history:') === 0) LM.history.reopen(i.go.slice(8));
          else U.route(i.go);
        };
      });
    };
    omni.addEventListener('input', LM.debounce(function () { show(searchAll(omni.value)); }, 180));
    omni.addEventListener('blur', function () { setTimeout(function () { res.hidden = true; }, 180); });
    omni.addEventListener('focus', function () { if (omni.value) show(searchAll(omni.value)); });
    omni.setAttribute('placeholder', t('ui.search'));
  }

  function boot() {
    var st = LM.store.load();
    applyTheme(st.theme);
    LM.$$('.lang-sw button').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-lang') === st.lang); });
    document.getElementById('boot').hidden = true;
    document.getElementById('shell').hidden = false;
    U.buildNav();
    wireShell();
    window.addEventListener('hashchange', function () { U.syncFromLocation(); });
    window.addEventListener('popstate', function () { U.syncFromLocation(); });
    var startAt = location.hash || st.lastRoute || '#home';
    U.route(startAt, true);
    // keep a restored bench session reachable but closed on load
    if (st.bench && st.bench.lines && st.bench.lines.some(function (l) { return !l.done; })) {
      setTimeout(function () {
        U.toast(t('ui.benchmode') + ': ' + st.bench.title);
      }, 900);
    }
    // Service workers are refused inside the artifact frame; this only matters when
    // the same files are hosted somewhere else (Netlify, a lab server).
    if ('serviceWorker' in navigator && window.top === window.self) {
      try { navigator.serviceWorker.register('sw.js').catch(function () { }); } catch (e) { }
    }
  }
  /* A new version of the page reloads it for everyone who has it open: hand the
     current view back so the app comes up where it was. Everything else already
     lives in the store. */
  function start(data) {
    if (data && data.hash) { try { if (location.hash !== data.hash) location.hash = data.hash; } catch (e) { } }
    boot();
    try {
      var hot = window.claude && window.claude.hot;
      if (hot && hot.snapshot) hot.snapshot(function () { return { hash: location.hash }; });
    } catch (e) { }
  }
  function go() {
    var hot = null;
    try { hot = window.claude && window.claude.hot; } catch (e) { }
    if (hot && hot.ready) hot.ready(start); else start({});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
  else go();
})(typeof window !== 'undefined' ? window : globalThis);
