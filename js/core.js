/* core.js — namespace, utilities, tiny DOM helpers */
(function (root) {
  'use strict';
  var LM = root.LM = root.LM || {};

  LM.uid = function (p) {
    return (p || 'id') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };
  LM.clone = function (o) { return o == null ? o : JSON.parse(JSON.stringify(o)); };

  /* ---- numbers ---------------------------------------------------- */
  // Pretty number: keeps 4 significant digits, trims zeros, avoids 1e-7 noise.
  LM.fmt = function (x, sig) {
    if (x === null || x === undefined || x === '' || (typeof x === 'number' && !isFinite(x))) return '—';
    var n = Number(x);
    if (!isFinite(n)) return '—';
    if (n === 0) return '0';
    sig = sig || 4;
    var a = Math.abs(n);
    if (a >= 1e6 || a < 1e-4) {
      var s = n.toExponential(Math.max(0, sig - 1));
      return s.replace(/e([+-])(\d+)/, function (_, sg, ex) { return '\u00b710' + LM.sup((sg === '-' ? '-' : '') + String(Number(ex))); });
    }
    var dec = Math.max(0, sig - 1 - Math.floor(Math.log10(a)));
    dec = Math.min(dec, 8);
    var r = n.toFixed(dec);
    if (r.indexOf('.') >= 0) r = r.replace(/0+$/, '').replace(/\.$/, '');
    return r;
  };
  LM.sup = function (s) {
    var map = { '0': '\u2070', '1': '\u00b9', '2': '\u00b2', '3': '\u00b3', '4': '\u2074', '5': '\u2075', '6': '\u2076', '7': '\u2077', '8': '\u2078', '9': '\u2079', '-': '\u207b' };
    return String(s).split('').map(function (c) { return map[c] || c; }).join('');
  };
  // Decimal comma for Italian display of a pretty number
  LM.fmtL = function (x, sig) {
    var s = LM.fmt(x, sig);
    return (LM.lang === 'it') ? s.replace('.', ',') : s;
  };
  LM.num = function (v, dflt) {
    if (v === '' || v === null || v === undefined) return (dflt === undefined ? NaN : dflt);
    var s = String(v).trim().replace(/\s+/g, '').replace(/,/g, '.');
    // allow 1e6, 1E6, 10^6, 1.5x10^6
    s = s.replace(/[x\u00d7*]?10\^(-?\d+)/i, 'e$1');
    var n = Number(s);
    return isFinite(n) ? n : (dflt === undefined ? NaN : dflt);
  };
  LM.round = function (x, d) { var p = Math.pow(10, d || 0); return Math.round(x * p) / p; };
  LM.clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  LM.sum = function (a) { return a.reduce(function (s, v) { return s + (isFinite(v) ? v : 0); }, 0); };

  /* ---- strings ----------------------------------------------------- */
  LM.esc = function (s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  LM.slug = function (s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  };
  LM.pad = function (n, w) { var s = String(n); while (s.length < (w || 2)) s = '0' + s; return s; };

  /* ---- dates ------------------------------------------------------- */
  LM.now = function () { return Date.now(); };
  LM.dt = function (ts) {
    var d = new Date(ts);
    return LM.pad(d.getDate()) + '/' + LM.pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' +
      LM.pad(d.getHours()) + ':' + LM.pad(d.getMinutes());
  };
  LM.tm = function (ts) { var d = new Date(ts); return LM.pad(d.getHours()) + ':' + LM.pad(d.getMinutes()); };
  LM.dayKey = function (ts) { var d = new Date(ts); return d.getFullYear() + '-' + LM.pad(d.getMonth() + 1) + '-' + LM.pad(d.getDate()); };
  LM.dayLabel = function (key) {
    var t = new Date(), y = new Date(Date.now() - 864e5);
    if (key === LM.dayKey(t.getTime())) return LM.t('time.today');
    if (key === LM.dayKey(y.getTime())) return LM.t('time.yesterday');
    var p = key.split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  };
  LM.hhmmss = function (sec) {
    sec = Math.max(0, Math.round(sec));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + LM.pad(m) : String(m)) + ':' + LM.pad(s);
  };

  /* ---- misc -------------------------------------------------------- */
  LM.debounce = function (fn, ms) {
    var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms || 250); };
  };
  LM.hash = function (obj) {
    var s = typeof obj === 'string' ? obj : JSON.stringify(obj), h = 5381, i = s.length;
    while (i) h = (h * 33) ^ s.charCodeAt(--i);
    return (h >>> 0).toString(36);
  };
  LM.download = function (name, content, mime) {
    try {
      var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
      return true;
    } catch (e) { return false; }
  };
  // The artifact frame refuses downloads, so always put the text on the clipboard too.
  LM.deliver = function (name, content, mime) {
    var copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(content); copied = true;
      }
    } catch (e) { }
    var saved = LM.download(name, content, mime);
    if (LM.ui && LM.ui.toast) {
      LM.ui.toast(copied
        ? (LM.lang === 'en' ? 'Copied to clipboard (and downloaded if allowed)' : 'Copiato negli appunti (e scaricato dove è permesso)')
        : (saved ? name : (LM.lang === 'en' ? 'Could not export' : 'Esportazione non riuscita')));
    }
    return saved || copied;
  };
  LM.csv = function (rows) {
    return rows.map(function (r) {
      return r.map(function (c) {
        var s = (c === null || c === undefined) ? '' : String(c);
        return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(';');
    }).join('\r\n');
  };
  // Parse pasted tabular text (tab, semicolon, comma or whitespace separated)
  LM.parseTable = function (txt) {
    var lines = String(txt || '').split(/\r?\n/).filter(function (l) { return l.trim() !== ''; });
    return lines.map(function (l) {
      var sep = l.indexOf('\t') >= 0 ? '\t' : (l.indexOf(';') >= 0 ? ';' : (/,\s*\d/.test(l) && l.split(',').length > 2 ? ',' : null));
      var cells = sep ? l.split(sep) : l.trim().split(/\s{1,}/);
      return cells.map(function (c) { return c.trim(); });
    });
  };
  // Colour palette for conditions / series (colour-blind friendly-ish)
  LM.palette = ['#0e7267', '#b45309', '#1d4ed8', '#9d174d', '#4d7c0f', '#6d28d9', '#b91c1c', '#0369a1',
    '#92400e', '#166534', '#7c2d12', '#581c87', '#155e75', '#854d0e', '#3f6212', '#9f1239'];
  LM.colorAt = function (i) { return LM.palette[i % LM.palette.length]; };

  /* ---- DOM --------------------------------------------------------- */
  LM.el = function (tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) e.setAttribute(k, attrs[k]);
    }
    if (html !== undefined) e.innerHTML = html;
    return e;
  };
  LM.$ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  LM.$$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };
  LM.on = function (ctx, sel, ev, fn) {
    ctx.addEventListener(ev, function (e) {
      var t = e.target.closest ? e.target.closest(sel) : null;
      if (t && ctx.contains(t)) fn.call(t, e, t);
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
