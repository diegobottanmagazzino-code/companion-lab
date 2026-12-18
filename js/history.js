/* history.js — the chronology: everything calculated, in order, reopenable. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, t = LM.t, esc = LM.esc;
  var H = LM.history = {};

  /* ---------------- logging ---------------------------------------- */
  /* entry: { module, sub, title, summary, kpis:[{k,v,u}], inputs, steps:[], flags:[] } */
  H.log = function (entry, opts) {
    opts = opts || {};
    var st = LM.store.get();
    if (opts.auto && !st.settings.autolog) return null;
    var sig = LM.hash({ m: entry.module, s: entry.sub, i: entry.inputs });
    var now = Date.now();
    // de-duplicate: same calculation logged again within 10 minutes replaces the old one
    var prev = st.history.filter(function (h) { return h.sig === sig && (now - h.ts) < 600000; })[0];
    if (prev) {
      Object.assign(prev, entry, { ts: now, sig: sig });
      LM.store.save();
      return prev;
    }
    var rec = {
      id: LM.uid('h'), ts: now, sig: sig, pinned: false, note: '',
      module: entry.module, sub: entry.sub || '', title: entry.title || '',
      summary: entry.summary || '', kpis: entry.kpis || [], inputs: LM.clone(entry.inputs || {}),
      steps: entry.steps || [], flags: entry.flags || []
    };
    st.history.unshift(rec);
    if (st.history.length > 1200) {
      var keep = st.history.filter(function (h) { return h.pinned; });
      st.history = keep.concat(st.history.filter(function (h) { return !h.pinned; }).slice(0, 1000));
    }
    LM.store.save();
    return rec;
  };
  H.recent = function (n) { return LM.store.get().history.slice(0, n || 8); };
  H.count = function () { return LM.store.get().history.length; };

  /* ---------------- reopening -------------------------------------- */
  H.reopen = function (id) {
    var rec = LM.store.byId('history', id);
    if (!rec) return;
    U.pendingRestore = { module: rec.module, sub: rec.sub, payload: LM.clone(rec.inputs) };
    U.route('#/' + rec.module + (rec.sub ? '/' + rec.sub : ''));
    U.toast(t('hist.restored'));
  };
  /* modules call this at render time */
  H.takeRestore = function (module, sub) {
    var p = U.pendingRestore;
    if (p && p.module === module && (!sub || p.sub === sub || !p.sub)) {
      U.pendingRestore = null;
      return p.payload;
    }
    return null;
  };

  /* ---------------- export ----------------------------------------- */
  H.exportJSON = function (list) {
    LM.deliver('cronostoria-' + LM.dayKey(Date.now()) + '.json', JSON.stringify(list || LM.store.get().history, null, 2), 'application/json');
    U.toast(t('hist.exported'));
  };
  H.exportCSV = function (list) {
    list = list || LM.store.get().history;
    var rows = [['data', 'ora', 'modulo', 'calcolo', 'titolo', 'risultato', 'nota']];
    list.forEach(function (h) {
      rows.push([LM.dayKey(h.ts), LM.tm(h.ts), t('nav.' + h.module), h.sub || '', h.title || '',
      (h.kpis || []).map(function (k) { return k.k + ': ' + k.v + (k.u ? ' ' + k.u : ''); }).join(' | '),
      h.note || '']);
    });
    LM.deliver('cronostoria-' + LM.dayKey(Date.now()) + '.csv', '\ufeff' + LM.csv(rows), 'text/csv');
    U.toast(t('hist.exported'));
  };

  /* ---------------- the view --------------------------------------- */
  var filter = { mod: '', q: '', range: 30, pinnedOnly: false };

  function matches(h) {
    if (filter.mod && h.module !== filter.mod) return false;
    if (filter.pinnedOnly && !h.pinned) return false;
    if (filter.range && filter.range > 0 && (Date.now() - h.ts) > filter.range * 864e5) return false;
    if (filter.q) {
      var hay = [h.title, h.summary, h.note, h.sub, t('nav.' + h.module),
      (h.kpis || []).map(function (k) { return k.k + ' ' + k.v; }).join(' ')].join(' ').toLowerCase();
      if (hay.indexOf(filter.q.toLowerCase()) < 0) return false;
    }
    return true;
  }

  function itemHTML(h) {
    var kp = (h.kpis || []).slice(0, 4).map(function (k) {
      return '<span class="chip">' + esc(k.k) + ' <b>' + esc(k.v) + (k.u ? ' ' + esc(k.u) : '') + '</b></span>';
    }).join(' ');
    return '<div class="tl-i' + (h.pinned ? ' pin' : '') + '" data-h="' + h.id + '">' +
      '<div class="tl-h"><strong>' + esc(h.title || t('ui.untitled')) + '</strong>' +
      '<span class="tag">' + esc(t('nav.' + h.module)) + '</span>' +
      '<span class="spacer"></span><span class="tl-t">' + esc(LM.tm(h.ts)) + '</span></div>' +
      (h.summary ? '<div class="tl-s">' + esc(h.summary) + '</div>' : '') +
      (kp ? '<div class="row tight" style="margin-top:6px">' + kp + '</div>' : '') +
      (h.note ? '<div class="mini" style="margin-top:5px">\u270E ' + esc(h.note) + '</div>' : '') +
      '<div class="tl-a no-print">' +
      '<button class="btn sm" data-hact="reopen" data-id="' + h.id + '">' + esc(t('hist.reopen')) + '</button>' +
      '<button class="btn sm ghost" data-hact="pin" data-id="' + h.id + '">' + esc(h.pinned ? t('hist.unpin') : t('hist.pin')) + '</button>' +
      '<button class="btn sm ghost" data-hact="note" data-id="' + h.id + '">' + esc(t('hist.addNote')) + '</button>' +
      '<button class="btn sm ghost" data-hact="detail" data-id="' + h.id + '">' + esc(t('ui.steps')) + '</button>' +
      '<button class="btn sm ghost danger" data-hact="del" data-id="' + h.id + '">&times;</button>' +
      '</div></div>';
  }

  function listHTML() {
    var all = LM.store.get().history.filter(matches);
    if (!all.length) return U.empty(t('hist.empty'), '\u21BA');
    var pinned = all.filter(function (h) { return h.pinned; });
    var html = '';
    if (pinned.length && !filter.pinnedOnly) {
      html += '<div class="tl-day">' + esc(t('hist.pinned')) + '</div><div class="tl">' +
        pinned.map(itemHTML).join('') + '</div>';
    }
    var groups = {};
    all.forEach(function (h) {
      if (h.pinned && !filter.pinnedOnly) return;
      var k = LM.dayKey(h.ts);
      (groups[k] = groups[k] || []).push(h);
    });
    Object.keys(groups).sort().reverse().forEach(function (k) {
      html += '<div class="tl-day">' + esc(LM.dayLabel(k)) + ' · ' + groups[k].length + ' ' + esc(t('hist.count')) + '</div>' +
        '<div class="tl">' + groups[k].map(itemHTML).join('') + '</div>';
    });
    return html;
  }

  LM.mod({
    id: 'history',
    render: function (view) {
      var st = LM.store.get();
      var mods = {};
      st.history.forEach(function (h) { mods[h.module] = (mods[h.module] || 0) + 1; });
      var modOpts = [{ v: '', l: t('ui.all') + ' (' + st.history.length + ')' }].concat(
        Object.keys(mods).map(function (m) { return { v: m, l: t('nav.' + m) + ' (' + mods[m] + ')' }; }));

      view.innerHTML =
        '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('hist.title')) + '</h1><p>' + esc(t('hist.sub')) + '</p></div>' +
        '<div class="row no-print">' +
        '<button class="btn sm" data-hx="json">JSON</button>' +
        '<button class="btn sm" data-hx="csv">CSV</button>' +
        '<button class="btn sm danger" data-hx="clear">' + esc(t('hist.clear')) + '</button></div></div>' +
        U.card(null,
          '<div class="grid g4">' +
          U.field({ label: t('hist.filter'), id: 'h-mod', type: 'select', options: modOpts, value: filter.mod }) +
          U.field({
            label: t('ui.search'), id: 'h-q', value: filter.q, ph: t('ui.search')
          }) +
          U.field({
            label: t('nb.date'), id: 'h-range', type: 'select', value: String(filter.range),
            options: [{ v: '7', l: t('hist.range.7') }, { v: '30', l: t('hist.range.30') }, { v: '0', l: t('hist.range.all') }]
          }) +
          '<label class="f"><span class="lb">' + esc(t('hist.pinned')) + '</span>' +
          '<button class="btn" id="h-pin" style="width:100%">' + (filter.pinnedOnly ? '\u2605 ' + esc(t('hist.pinned')) : '\u2606 ' + esc(t('ui.all'))) + '</button></label>' +
          '</div>') +
        '<div id="h-list">' + listHTML() + '</div>';

      var rerender = function () { document.getElementById('h-list').innerHTML = listHTML(); };
      document.getElementById('h-mod').onchange = function () { filter.mod = this.value; rerender(); };
      document.getElementById('h-range').onchange = function () { filter.range = Number(this.value); rerender(); };
      document.getElementById('h-q').oninput = LM.debounce(function () { filter.q = this.value; rerender(); }, 180);
      document.getElementById('h-pin').onclick = function () { filter.pinnedOnly = !filter.pinnedOnly; U.render(); };

      LM.on(view, '[data-hx]', 'click', function () {
        var a = this.getAttribute('data-hx');
        var shown = LM.store.get().history.filter(matches);
        if (a === 'json') H.exportJSON(shown);
        if (a === 'csv') H.exportCSV(shown);
        if (a === 'clear') U.confirm(t('hist.clear') + '?', function () {
          var s = LM.store.get();
          s.history = s.history.filter(function (h) { return h.pinned; });
          LM.store.save(true); U.render();
        });
      });
      LM.on(view, '[data-hact]', 'click', function (e) {
        e.stopPropagation();
        var id = this.getAttribute('data-id'), act = this.getAttribute('data-hact');
        var rec = LM.store.byId('history', id);
        if (!rec) return;
        if (act === 'reopen') return H.reopen(id);
        if (act === 'pin') { rec.pinned = !rec.pinned; LM.store.save(); return U.render(); }
        if (act === 'del') { LM.store.remove('history', id); return rerender(); }
        if (act === 'note') {
          var sheet = U.sheet(t('hist.addNote'),
            U.field({ id: 'h-note', type: 'textarea', value: rec.note, ph: t('ui.notes') }),
            '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button>' +
            '<button class="btn primary" id="h-note-ok">' + esc(t('ui.save')) + '</button>');
          document.getElementById('h-note-ok').onclick = function () {
            rec.note = document.getElementById('h-note').value;
            LM.store.save(); U.closeSheet(); rerender();
          };
          return;
        }
        if (act === 'detail') {
          var body = (rec.kpis && rec.kpis.length ? U.kpis(rec.kpis.map(function (k) { return { k: k.k, v: k.v, u: k.u }; })) : '') +
            (rec.steps && rec.steps.length ? '<div class="steps" style="margin-top:10px">' + rec.steps.join('<br>') + '</div>' : '') +
            (rec.flags && rec.flags.length ? U.flags(rec.flags) : '') +
            '<details class="why" style="margin-top:10px"><summary>Input</summary><div class="steps">' +
            esc(JSON.stringify(rec.inputs, null, 1)) + '</div></details>';
          U.sheet(rec.title || t('ui.untitled'), body,
            '<button class="btn" data-sheet-close>' + esc(t('ui.close')) + '</button>' +
            '<button class="btn primary" id="h-det-open">' + esc(t('hist.reopen')) + '</button>');
          document.getElementById('h-det-open').onclick = function () { U.closeSheet(); H.reopen(id); };
          return;
        }
      });
      LM.on(view, '.tl-i', 'click', function () { H.reopen(this.getAttribute('data-h')); });
      // hand every entry over when the viewer exports the page as Markdown
      try {
        addEventListener('claude:export', function (ev) {
          var shown = LM.store.get().history.filter(matches);
          ev.detail.setRows('#h-list', shown.map(function (h) {
            var o = {};
            o[t('nb.date')] = LM.dt(h.ts);
            o[t('hist.filter')] = t('nav.' + h.module);
            o[t('ui.name')] = h.title || '';
            o[t('ui.total')] = (h.kpis || []).map(function (k) { return k.k + ': ' + k.v + (k.u ? ' ' + k.u : ''); }).join(' | ');
            o[t('ui.notes')] = h.note || '';
            return o;
          }));
        }, { once: true });
      } catch (e) { }
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
