/* ui.js — shell, router and the shared building blocks every module uses. */
(function (root) {
  'use strict';
  var LM = root.LM = root.LM || {};
  var U = LM.ui = {};
  var t = function (k, v) { return LM.t(k, v); };
  var esc = LM.esc;

  /* ---------------- module registry & router ----------------------- */
  LM.modules = {};
  LM.mod = function (def) { LM.modules[def.id] = def; return def; };

  /* The artifact frame only carries a plain #name hash, so internal paths of the
     form #/mod/sub are translated to #mod-sub (and 'settings' is a reserved name). */
  var ALIAS = { settings: 'prefs' }, UNALIAS = { prefs: 'settings' };
  U.toHash = function (path) {
    var parts = String(path || '').replace(/^#\/?/, '').split('/').filter(Boolean);
    var mod = parts[0] || 'home', sub = parts.slice(1).join('-');
    mod = ALIAS[mod] || mod;
    return '#' + mod + (sub ? '-' + sub : '');
  };
  /* Navigation never depends on the browser reloading or on hashchange firing:
     the route lives in memory, is drawn straight away, and is mirrored into the
     address bar (and the store) only so a reload comes back to the same page.
     Inside the Claude frame a hash change could reset the page to the start. */
  var CUR = null;
  function parse(h) {
    h = String(h || '').replace(/^#\/?/, '');
    if (!h) return { mod: 'home', sub: '', arg: '', parts: [] };
    var i = h.indexOf('-');
    var mod = i < 0 ? h : h.slice(0, i);
    var sub = i < 0 ? '' : h.slice(i + 1);
    mod = UNALIAS[mod] || mod;
    return { mod: mod || 'home', sub: sub, arg: '', parts: [mod, sub], hash: '#' + h };
  }
  U.route = function (path, replace) {
    var h = U.toHash(path);
    var prev = CUR;
    CUR = parse(h);
    try {
      if (location.hash !== h) {
        var standalone = window.top === window.self;
        if (standalone && !replace && history.pushState) history.pushState(null, '', h);
        else if (history.replaceState) history.replaceState(null, '', h);
      }
    } catch (e) { }
    try { var st = LM.store.get(); if (st) { st.lastRoute = h; LM.store.save(); } } catch (e) { }
    U.render({ sameMod: !!(prev && prev.mod === CUR.mod) });
  };
  /* back/forward buttons and links typed by hand */
  U.syncFromLocation = function () {
    var h = location.hash;
    if (h && (!CUR || CUR.hash !== h)) { var prev = CUR; CUR = parse(h); U.render({ sameMod: !!(prev && prev.mod === CUR.mod) }); }
  };
  U.current = function () {
    if (CUR) return CUR;
    var h = location.hash;
    if (!h) { try { h = LM.store.get().lastRoute || ''; } catch (e) { } }
    CUR = parse(h);
    return CUR;
  };
  /* window.print is ignored inside the artifact frame: print where possible and
     always hand the worksheet over as text. */
  U.printOrCopy = function (textFn) {
    var txt = '';
    try { txt = typeof textFn === 'function' ? textFn() : (textFn || ''); } catch (e) { }
    if (!txt) {
      var view = document.getElementById('view');
      txt = view ? view.innerText.replace(/\n{3,}/g, '\n\n') : '';
    }
    var copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt); copied = true; }
    } catch (e) { }
    try { window.print(); } catch (e) { }
    U.toast(copied
      ? (LM.lang === 'en' ? 'Worksheet copied — paste or print it from there' : 'Foglio copiato — incollalo o stampalo da lì')
      : (LM.lang === 'en' ? 'Use your browser to print' : 'Usa il browser per stampare'));
  };

  U.render = function (opts) {
    opts = opts || {};
    var c = U.current();
    var def = LM.modules[c.mod] || LM.modules.home;
    var view = document.getElementById('view');
    /* switching a sub-tool inside the same section keeps your place on the page */
    var keepY = opts.sameMod ? (window.scrollY || 0) : 0;
    view.innerHTML = '';
    U.clearTimers();
    document.body.setAttribute('data-hue', LM.hue(def.id));
    document.body.setAttribute('data-mod', def.id);
    try {
      def.render(view, c);
    } catch (e) {
      view.innerHTML = '<div class="card"><h3>Errore nel modulo</h3><pre class="steps">' + esc(e && e.message) + '\n' + esc(e && e.stack || '') + '</pre></div>';
    }
    U.decorate(view, def.id);
    if (opts.sameMod) {
      window.scrollTo(0, keepY);
    } else { view.scrollTop = 0; window.scrollTo(0, 0); }
    view.classList.remove('enter'); void view.offsetWidth; if (!opts.sameMod) view.classList.add('enter');
    U.markNav(def.id);
    var crumb = document.getElementById('crumb-mod');
    if (crumb) crumb.innerHTML = '<strong>' + esc(t(def.navKey || ('nav.' + def.id))) + '</strong>' +
      (c.sub && (U.subLabel(def.id, c.sub) !== c.sub || !/\d/.test(c.sub)) ? '<span class="crumb-sub">' + esc(U.subLabel(def.id, c.sub)) + '</span>' : '');
    document.title = t(def.navKey || ('nav.' + def.id)) + ' · Companion Lab';
  };
  U.subLabel = function (mod, sub) {
    try {
      if (mod === 'calc' && LM.calc.list[sub]) return LM.calc.list[sub].label();
      if (mod === 'quant' && LM.quant.TABS[sub]) return LM.quant.TABS[sub].label();
      if (mod === 'planner' && LM.planner.TABS[sub]) return LM.planner.TABS[sub].label();
      if (mod === 'qc' && LM.qc.TABS[sub]) return LM.qc.TABS[sub].label();
      if (mod === 'datalab' && LM.datalab.TABS[sub]) return LM.datalab.TABS[sub].label();
      if (mod === 'smart' && LM.smart.TABS[sub]) return LM.smart.TABS[sub].label();
    } catch (e) { }
    return sub;
  };
  /* Every module writes a plain .page-head; give it the section's icon badge and
     colour band here so the look stays consistent without touching each module. */
  U.decorate = function (view, mod) {
    var ph = view.querySelector('.page-head');
    if (ph && !ph.querySelector('.ph-badge')) {
      var b = document.createElement('div');
      b.className = 'ph-badge';
      b.innerHTML = LM.icon(mod);
      ph.insertBefore(b, ph.firstChild);
      ph.classList.add('hero');
    }
    var on = view.querySelector('.tabs .on');
    if (on && on.scrollIntoView) { try { on.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { } }
  };

  /* ---------------- navigation ------------------------------------- */
  var NAV = [
    { g: null, items: ['home'] },
    { g: 'nav.group.calc', items: ['calc', 'smart', 'formulary', 'tools'] },
    { g: 'nav.group.exp', items: ['planner', 'design', 'protocols', 'flow'] },
    { g: 'nav.group.data', items: ['quant', 'datalab', 'stats', 'history', 'notebook'] },
    { g: 'nav.group.qc', items: ['qc'] },
    { g: 'nav.group.lib', items: ['reagents', 'buffers', 'vessels'] }
  ];
  var ICON = {
    home: '\u25C9', calc: '\u00F7', formulary: '\u0192', design: '\u25A6', quant: '\u2248',
    flow: '\u25D4', protocols: '\u2263', notebook: '\u270E', history: '\u21BA',
    reagents: '\u2697', buffers: '\u25CE', vessels: '\u25A3', tools: '\u21C4', settings: '\u2699', stats: '\u03C3'
  };
  U.buildNav = function () {
    var nav = document.getElementById('nav');
    if (!nav) return;
    var cfg = LM.store.cfg().modules || {};
    var html = '';
    NAV.forEach(function (sec) {
      var items = sec.items.filter(function (id) { return LM.modules[id] && cfg[id] !== false; });
      if (!items.length) return;
      if (sec.g) html += '<div class="nav-group">' + esc(t(sec.g)) + '</div>';
      items.forEach(function (id) {
        html += '<button class="nav-item" data-go="#/' + id + '" data-mod="' + id + '">' +
          '<span class="gl hue-' + LM.hue(id) + '">' + LM.icon(id) + '</span><span>' + esc(t('nav.' + id)) + '</span></button>';
      });
    });
    nav.innerHTML = html;
    var tabs = ['home', 'calc', 'design', 'quant', 'history'].filter(function (id) { return cfg[id] !== false; });
    var tb = document.getElementById('tabbar');
    if (tb) tb.innerHTML = tabs.map(function (id) {
      return '<button data-go="#/' + id + '" data-mod="' + id + '"><span class="gl">' + LM.icon(id) + '</span><span class="tl-lb">' + esc(t('nav.' + id)) + '</span></button>';
    }).join('');
  };
  U.markNav = function (id) {
    LM.$$('[data-mod]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-mod') === id); });
  };

  /* ---------------- toasts, sheets, confirm ------------------------ */
  U.toast = function (msg, ms) {
    var box = document.getElementById('toasts');
    if (!box) return;
    var el = LM.el('div', { class: 'toast' }, esc(msg));
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, ms || 2300);
  };
  U.sheet = function (title, html, actions) {
    var wrap = document.getElementById('sheet-wrap'), sheet = document.getElementById('sheet');
    sheet.innerHTML = '<div class="sheet-head"><h2>' + esc(title) + '</h2>' +
      '<button class="icon-btn" data-sheet-close>&times;</button></div>' +
      '<div class="sheet-body">' + html + '</div>' +
      (actions ? '<div class="row" style="margin-top:14px;justify-content:flex-end">' + actions + '</div>' : '');
    wrap.hidden = false;
    return sheet;
  };
  U.closeSheet = function () {
    var wrap = document.getElementById('sheet-wrap');
    if (wrap) { wrap.hidden = true; document.getElementById('sheet').innerHTML = ''; }
  };
  U.confirm = function (msg, onYes) {
    U.sheet(t('ui.confirmDelete'), '<p>' + esc(msg) + '</p>',
      '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button>' +
      '<button class="btn danger" id="cf-yes">' + esc(t('ui.delete')) + '</button>');
    document.getElementById('cf-yes').onclick = function () { U.closeSheet(); onYes(); };
  };

  /* ---------------- HTML building blocks --------------------------- */
  U.card = function (title, body, opts) {
    opts = opts || {};
    return '<div class="card' + (opts.cls ? ' ' + opts.cls : '') + '"' + (opts.id ? ' id="' + opts.id + '"' : '') + '>' +
      (title ? '<div class="card-head"><h3>' + esc(title) + '</h3>' + (opts.tools || '') + '</div>' : '') +
      (opts.sub ? '<div class="card-sub">' + esc(opts.sub) + '</div>' : '') +
      body + '</div>';
  };
  U.field = function (o) {
    var id = o.id ? ' id="' + o.id + '"' : '';
    var inner;
    if (o.type === 'select') {
      inner = '<select class="inp"' + id + (o.attrs || '') + '>' + (o.options || []).map(function (op) {
        var v = (op.v !== undefined ? op.v : op), lb = (op.l !== undefined ? op.l : op);
        return '<option value="' + esc(v) + '"' + (String(v) === String(o.value) ? ' selected' : '') + '>' + esc(lb) + '</option>';
      }).join('') + '</select>';
    } else if (o.type === 'textarea') {
      inner = '<textarea class="inp"' + id + ' placeholder="' + esc(o.ph || '') + '"' + (o.attrs || '') + '>' + esc(o.value || '') + '</textarea>';
    } else {
      inner = '<input class="inp' + (o.type === 'number' || o.numeric ? ' num' : '') + '"' + id +
        ' type="' + (o.type === 'number' ? 'text' : (o.type || 'text')) + '"' +
        ' inputmode="' + (o.numeric || o.type === 'number' ? 'decimal' : 'text') + '"' +
        ' value="' + esc(o.value === undefined || o.value === null ? '' : o.value) + '"' +
        ' placeholder="' + esc(o.ph || '') + '"' + (o.attrs || '') + '>';
    }
    return '<label class="f">' + (o.label ? '<span class="lb">' + esc(o.label) + '</span>' : '') + inner +
      (o.hint ? '<span class="hint">' + esc(o.hint) + '</span>' : '') + '</label>';
  };
  /* value + unit pair */
  U.vu = function (o) {
    var units = o.units || LM.units.CONC;
    return '<label class="f">' + (o.label ? '<span class="lb">' + esc(o.label) + '</span>' : '') +
      '<span class="unitpair">' +
      '<input class="inp num" id="' + o.id + '" type="text" inputmode="decimal" value="' +
      esc(o.value === undefined || o.value === null ? '' : o.value) + '" placeholder="' + esc(o.ph || '') + '">' +
      '<select class="inp" id="' + o.id + '-u">' + units.map(function (u) {
        return '<option value="' + esc(u) + '"' + (u === o.unit ? ' selected' : '') + '>' + esc(LM.units.pretty(u)) + '</option>';
      }).join('') + '</select></span>' +
      (o.hint ? '<span class="hint">' + esc(o.hint) + '</span>' : '') + '</label>';
  };
  U.readVU = function (id) {
    var a = document.getElementById(id), b = document.getElementById(id + '-u');
    return { v: a ? LM.num(a.value) : NaN, u: b ? b.value : '', raw: a ? a.value : '' };
  };
  U.kpis = function (items) {
    return '<div class="kpis">' + items.map(function (k) {
      return '<div class="kpi' + (k.hl ? ' hl' : '') + '"><div class="k">' + esc(k.k) + '</div>' +
        '<div class="v">' + esc(k.v) + (k.u ? '<span class="u">' + esc(k.u) + '</span>' : '') + '</div></div>';
    }).join('') + '</div>';
  };
  U.flag = function (level, text) {
    var icon = { warn: '!', err: '\u2715', ok: '\u2713', info: 'i' }[level] || 'i';
    return '<div class="flag ' + level + '"><span class="fi">' + icon + '</span><span>' + text + '</span></div>';
  };
  U.flags = function (list) {
    if (!list || !list.length) return '';
    return list.map(function (f) { return U.flag(f.level || 'warn', esc(f.text) + (f.fix ? ' <em>' + esc(f.fix) + '</em>' : '')); }).join('');
  };
  U.steps = function (lines, openByDefault) {
    if (!lines || !lines.length) return '';
    return '<details class="why"' + (openByDefault ? ' open' : '') + '><summary>' + esc(t('ui.steps')) + '</summary>' +
      '<div class="steps">' + lines.join('<br>') + '</div></details>';
  };
  U.table = function (o) {
    var html = '<div class="tb-wrap"><table class="tb"><thead><tr>' +
      o.cols.map(function (c) {
        var lab = (typeof c === 'string') ? c : c.l;
        var n = (typeof c === 'object' && c.n) ? ' class="n"' : '';
        return '<th' + n + '>' + esc(lab) + '</th>';
      }).join('') + '</tr></thead><tbody>' +
      o.rows.map(function (r, i) {
        return '<tr' + (o.rowAttr ? ' ' + o.rowAttr(r, i) : '') + '>' + r.map(function (c, j) {
          var cc = o.cols[j];
          var n = (typeof cc === 'object' && cc.n) ? ' class="n"' : '';
          return '<td' + n + '>' + (c === null || c === undefined ? '' : c) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>' +
      (o.foot ? '<div class="tb-foot">' + o.foot + '</div>' : '') + '</div>';
    return html;
  };
  /* Sub-tool picker: icon pills, switched in place without leaving the section. */
  U.tabs = function (items, active, base) {
    return '<div class="tabs" role="tablist">' + items.map(function (i) {
      var ic = LM.hasIcon(i.id) ? LM.icon(i.id) : '';
      return '<button role="tab" aria-selected="' + (i.id === active) + '" data-go="' + esc(base + i.id) + '" class="' + (i.id === active ? 'on' : '') + '">' +
        ic + '<span>' + esc(i.label) + '</span></button>';
    }).join('') + '</div>';
  };
  U.empty = function (msg, icon) {
    return '<div class="empty"><span class="big">' + (icon || '\u25CC') + '</span>' + esc(msg) + '</div>';
  };
  U.toggle = function (id, on, label, sub) {
    return '<div class="sw-row"><div class="sw-t">' + esc(label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' +
      '<button class="tgl' + (on ? ' on' : '') + '" id="' + id + '" role="switch" aria-checked="' + (!!on) + '"></button></div>';
  };

  /* ---------------- tiny SVG charts -------------------------------- */
  U.chart = {};
  /* points: [{x,y,kind}], curve: fn, xlog: bool */
  U.chart.xy = function (o) {
    var W = o.w || 520, H = o.h || 230, pad = { l: 46, r: 12, t: 12, b: 30 };
    var pts = (o.points || []).filter(function (p) { return isFinite(p.x) && isFinite(p.y); });
    if (!pts.length) return '';
    var xlog = !!o.xlog;
    var tx = function (x) { return xlog ? Math.log10(Math.max(x, 1e-12)) : x; };
    var xsAll = pts.map(function (p) { return tx(p.x); }), ysAll = pts.map(function (p) { return p.y; });
    var x0 = Math.min.apply(null, xsAll), x1 = Math.max.apply(null, xsAll);
    var y0 = Math.min.apply(null, ysAll), y1 = Math.max.apply(null, ysAll);
    if (x1 === x0) { x1 = x0 + 1; }
    if (y1 === y0) { y1 = y0 + 1; }
    var padY = (y1 - y0) * 0.08; y0 -= padY; y1 += padY;
    var sx = function (x) { return pad.l + (tx(x) - x0) / (x1 - x0) * (W - pad.l - pad.r); };
    var sy = function (y) { return H - pad.b - (y - y0) / (y1 - y0) * (H - pad.t - pad.b); };
    var g = '';
    // grid + ticks
    for (var i = 0; i <= 4; i++) {
      var yv = y0 + (y1 - y0) * i / 4, yy = sy(yv);
      g += '<line class="gr" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (W - pad.r) + '" y2="' + yy.toFixed(1) + '"/>';
      g += '<text class="tx" x="' + (pad.l - 5) + '" y="' + (yy + 3).toFixed(1) + '" text-anchor="end">' + esc(LM.fmt(yv, 3)) + '</text>';
    }
    for (i = 0; i <= 4; i++) {
      var xvRaw = x0 + (x1 - x0) * i / 4;
      var xv = xlog ? Math.pow(10, xvRaw) : xvRaw;
      var xx = pad.l + (xvRaw - x0) / (x1 - x0) * (W - pad.l - pad.r);
      g += '<text class="tx" x="' + xx.toFixed(1) + '" y="' + (H - pad.b + 13) + '" text-anchor="middle">' + esc(LM.fmt(xv, 3)) + '</text>';
    }
    g += '<line class="ax" x1="' + pad.l + '" y1="' + (H - pad.b) + '" x2="' + (W - pad.r) + '" y2="' + (H - pad.b) + '"/>';
    g += '<line class="ax" x1="' + pad.l + '" y1="' + pad.t + '" x2="' + pad.l + '" y2="' + (H - pad.b) + '"/>';
    // fitted curve
    if (o.curve) {
      var d = '', n = 90, any = false;
      for (i = 0; i <= n; i++) {
        var xr = x0 + (x1 - x0) * i / n;
        var xval = xlog ? Math.pow(10, xr) : xr;
        var yval = o.curve(xval);
        if (!isFinite(yval)) continue;
        var px = pad.l + (xr - x0) / (x1 - x0) * (W - pad.l - pad.r);
        var py = sy(LM.clamp(yval, y0, y1));
        d += (any ? 'L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1) + ' ';
        any = true;
      }
      if (any) g += '<path class="ln" d="' + d + '"/>';
    }
    pts.forEach(function (p) {
      var cls = p.kind === 'sample' ? 'pt2' : (p.kind === 'bad' ? 'pt3' : 'pt');
      g += '<circle class="' + cls + '" cx="' + sx(p.x).toFixed(1) + '" cy="' + sy(p.y).toFixed(1) + '" r="' + (p.kind === 'sample' ? 3.6 : 3) + '"/>';
    });
    if (o.xlabel) g += '<text class="tx" x="' + (W / 2) + '" y="' + (H - 2) + '" text-anchor="middle">' + esc(o.xlabel) + '</text>';
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">' + g + '</svg>';
  };
  U.chart.bars = function (o) {
    var items = o.items || [];
    if (!items.length) return '';
    var W = o.w || 520, H = o.h || 200, pad = { l: 46, r: 10, t: 10, b: 44 };
    var vals = items.map(function (i) { return i.v; }).filter(isFinite);
    var max = Math.max.apply(null, vals.concat([0])), min = Math.min.apply(null, vals.concat([0]));
    if (max === min) max = min + 1;
    var bw = (W - pad.l - pad.r) / items.length;
    var sy = function (v) { return H - pad.b - (v - min) / (max - min) * (H - pad.t - pad.b); };
    var g = '';
    for (var i = 0; i <= 4; i++) {
      var yv = min + (max - min) * i / 4, yy = sy(yv);
      g += '<line class="gr" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (W - pad.r) + '" y2="' + yy.toFixed(1) + '"/>' +
        '<text class="tx" x="' + (pad.l - 5) + '" y="' + (yy + 3).toFixed(1) + '" text-anchor="end">' + esc(LM.fmt(yv, 3)) + '</text>';
    }
    items.forEach(function (it, idx) {
      var x = pad.l + idx * bw + bw * 0.16, w = bw * 0.68;
      var y = sy(Math.max(it.v, 0)), y2 = sy(0);
      g += '<rect x="' + x.toFixed(1) + '" y="' + Math.min(y, y2).toFixed(1) + '" width="' + w.toFixed(1) +
        '" height="' + Math.abs(y2 - y).toFixed(1) + '" fill="' + (it.c || 'var(--accent)') + '" rx="2"/>';
      g += '<text class="tx" x="' + (x + w / 2).toFixed(1) + '" y="' + (H - pad.b + 12) + '" text-anchor="middle">' +
        esc(String(it.k).slice(0, 10)) + '</text>';
      g += '<text class="tx" x="' + (x + w / 2).toFixed(1) + '" y="' + (H - pad.b + 24) + '" text-anchor="middle">' +
        esc(LM.fmt(it.v, 3)) + '</text>';
    });
    g += '<line class="ax" x1="' + pad.l + '" y1="' + sy(0).toFixed(1) + '" x2="' + (W - pad.r) + '" y2="' + sy(0).toFixed(1) + '"/>';
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '">' + g + '</svg>';
  };

  /* ---------------- sanity checks ---------------------------------- */
  /* Shared "controlli di buon senso" used by every calculator. */
  U.checks = {};
  U.checks.volume = function (volUL, label) {
    var out = [];
    var min = LM.store.minVol(), pips = LM.store.pipettes();
    if (!isFinite(volUL)) return out;
    if (volUL > 0 && volUL < min) {
      out.push({
        level: 'warn',
        text: (label ? label + ': ' : '') + t('chk.minVol', { v: LM.fmtL(min) + ' µL' }),
        fix: t('chk.minVolFix')
      });
    }
    var p = LM.units.pickPipette(volUL, pips);
    if (p && p.over) out.push({ level: 'warn', text: (label ? label + ': ' : '') + t('chk.bigPipette') });
    return out;
  };
  U.checks.vehicle = function (pct, solventName) {
    var out = [];
    if (!isFinite(pct) || pct <= 0) return out;
    var isDmso = /dmso/i.test(solventName || '');
    if (isDmso && pct > 0.1) out.push({ level: 'warn', text: t('chk.dmso', { v: LM.fmtL(pct, 3) }) });
    else if (pct > 0.5) out.push({ level: 'info', text: t('chk.vehicle', { v: LM.fmtL(pct, 3) }) });
    return out;
  };
  U.checks.negative = function (v, label) {
    return (isFinite(v) && v < 0) ? [{ level: 'err', text: (label ? label + ': ' : '') + t('chk.negative') }] : [];
  };
  U.pipHint = function (volUL) {
    var p = LM.units.pickPipette(volUL, LM.store.pipettes());
    if (!p || p.over || p.under) return '';
    return t('chk.pipette', { p: p.name });
  };

  /* ---------------- timers ----------------------------------------- */
  var timers = [];
  U.addTimer = function (fn, ms) { var id = setInterval(fn, ms); timers.push(id); return id; };
  U.clearTimers = function () { timers.forEach(clearInterval); timers = []; };

  /* ---------------- recipes (save / load any calculation) ----------- */
  U.saveRecipe = function (module, sub, name, payload) {
    var r = {
      id: LM.uid('rc'), module: module, sub: sub, name: name || t('ui.untitled'),
      payload: LM.clone(payload), scope: 'me', ts: Date.now()
    };
    LM.store.upsert('recipes', r);
    U.toast(t('ui.saved'));
    return r;
  };
  U.recipePicker = function (module, sub, onPick) {
    var list = LM.store.list('recipes').filter(function (r) {
      return r.module === module && (!sub || r.sub === sub);
    });
    if (!list.length) return U.toast(t('ui.noresults'));
    var html = '<div class="sw-list">' + list.map(function (r) {
      return '<div class="sw-row"><div class="sw-t">' + esc(r.name) + '<small>' + esc(LM.dt(r.ts)) + '</small></div>' +
        '<button class="btn sm" data-rc="' + r.id + '">' + esc(t('ui.load')) + '</button>' +
        '<button class="btn sm danger" data-rcdel="' + r.id + '">&times;</button></div>';
    }).join('') + '</div>';
    var sheet = U.sheet(t('ui.recipes'), html);
    LM.on(sheet, '[data-rc]', 'click', function () {
      var r = LM.store.byId('recipes', this.getAttribute('data-rc'));
      U.closeSheet();
      if (r) onPick(LM.clone(r.payload), r);
    });
    LM.on(sheet, '[data-rcdel]', 'click', function () {
      LM.store.remove('recipes', this.getAttribute('data-rcdel'));
      U.closeSheet(); U.toast(t('ui.delete'));
    });
  };
  /* standard action bar for a calculator */
  U.actionBar = function (opts) {
    return '<div class="row no-print" style="margin-top:10px">' +
      '<button class="btn sm" data-act="record">' + esc(t('ui.record')) + '</button>' +
      '<button class="btn sm" data-act="save">' + esc(t('ui.saveRecipe')) + '</button>' +
      '<button class="btn sm" data-act="recipes">' + esc(t('ui.recipes')) + '</button>' +
      (opts && opts.bench ? '<button class="btn sm" data-act="bench">' + esc(t('bench.send')) + '</button>' : '') +
      (opts && opts.print ? '<button class="btn sm" data-act="print">' + esc(t('ui.print')) + '</button>' : '') +
      (opts && opts.csv ? '<button class="btn sm" data-act="csv">CSV</button>' : '') +
      '</div>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
