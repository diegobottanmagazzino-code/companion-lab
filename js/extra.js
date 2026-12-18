/* extra.js — flow cytometry panels, protocols with timers, bench mode, notebook. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, M = LM.math, UN = LM.units, t = LM.t, esc = LM.esc;

  /* ================= bench mode ===================================== */
  var B = LM.bench = {};
  var wakeLock = null;
  B.start = function (lines, title) {
    var st = LM.store.get();
    st.bench = { title: title || t('bench.title'), lines: lines.map(function (l) { return { text: l.text, value: l.value, done: false }; }), ts: Date.now() };
    LM.store.save();
    B.open();
  };
  B.open = function () {
    var st = LM.store.get();
    var box = document.getElementById('bench');
    box.hidden = false;
    document.body.style.overflow = 'hidden';
    B.draw();
    try {
      if (navigator.wakeLock && !wakeLock) navigator.wakeLock.request('screen').then(function (w) { wakeLock = w; }).catch(function () { });
    } catch (e) { }
  };
  B.close = function () {
    document.getElementById('bench').hidden = true;
    document.body.style.overflow = '';
    try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) { }
  };
  B.draw = function () {
    var st = LM.store.get(), b = st.bench;
    var box = document.getElementById('bench');
    if (!b || !b.lines || !b.lines.length) {
      box.innerHTML = '<div class="bench-bar"><button class="btn" id="bn-exit">' + esc(t('bench.exit')) + '</button></div>' +
        U.empty(t('bench.nothing'), '\u25A1');
    } else {
      var done = b.lines.filter(function (l) { return l.done; }).length;
      box.innerHTML = '<div class="bench-bar">' +
        '<button class="btn" id="bn-exit">' + esc(t('bench.exit')) + '</button>' +
        '<span class="spacer"></span>' +
        '<span class="mini">' + esc(t('bench.progress', { a: done, b: b.lines.length })) + '</span>' +
        '<button class="btn sm ghost" id="bn-reset">' + esc(t('pro.resetT')) + '</button></div>' +
        '<h2>' + esc(b.title) + '</h2><p class="mini">' + esc(t('bench.tapDone')) + '</p>' +
        b.lines.map(function (l, i) {
          return '<div class="bench-step' + (l.done ? ' done' : '') + '" data-bn="' + i + '">' +
            '<span class="bs-n">' + (i + 1) + '</span><span>' + esc(l.text) + '</span>' +
            '<span class="bs-v">' + esc(l.value || '') + '</span></div>';
        }).join('');
    }
    document.getElementById('bn-exit').onclick = B.close;
    var rs = document.getElementById('bn-reset');
    if (rs) rs.onclick = function () {
      LM.store.get().bench.lines.forEach(function (l) { l.done = false; });
      LM.store.save(); B.draw();
    };
    LM.on(box, '[data-bn]', 'click', function () {
      var i = Number(this.getAttribute('data-bn'));
      var l = LM.store.get().bench.lines[i];
      l.done = !l.done;
      LM.store.save();
      B.draw();
    });
  };

  /* ================= timers ========================================= */
  var Timers = LM.timers = { list: [] };
  function beep() {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.frequency.value = 880; g.gain.value = 0.18;
      o.start();
      setTimeout(function () { o.frequency.value = 660; }, 220);
      setTimeout(function () { o.stop(); ctx.close(); }, 520);
    } catch (e) { }
  }
  Timers.add = function (label, sec) {
    var tm = { id: LM.uid('tm'), label: label, total: sec, left: sec, running: false, done: false };
    Timers.list.push(tm);
    return tm;
  };
  Timers.tick = function () {
    var changed = false;
    Timers.list.forEach(function (tm) {
      if (tm.running && tm.left > 0) {
        tm.left = Math.max(0, tm.left - 1); changed = true;
        if (tm.left === 0) { tm.running = false; tm.done = true; beep(); }
      }
    });
    if (changed) Timers.draw();
  };
  Timers.draw = function () {
    var box = document.getElementById('pr-timers');
    if (!box) return;
    box.innerHTML = Timers.list.length ? Timers.list.map(function (tm) {
      return '<div class="timer' + (tm.running ? ' run' : '') + (tm.done ? ' done' : '') + '">' +
        '<span class="tv">' + esc(LM.hhmmss(tm.left)) + '</span>' +
        '<span style="flex:1">' + esc(tm.label) + '</span>' +
        '<button class="btn sm" data-tm="' + tm.id + '" data-tact="toggle">' + esc(tm.running ? t('pro.pause') : t('pro.start')) + '</button>' +
        '<button class="btn sm ghost" data-tm="' + tm.id + '" data-tact="reset">' + esc(t('pro.resetT')) + '</button>' +
        '<button class="btn sm ghost danger" data-tm="' + tm.id + '" data-tact="del">&times;</button></div>';
    }).join('') : '<div class="mini">—</div>';
  };

  /* ================= flow cytometry ================================= */
  var FLUOR = {
    'FITC': [495, 519], 'Alexa 488': [499, 520], 'GFP': [488, 507], 'PE': [565, 578],
    'PE-Cy5': [565, 667], 'PE-Cy7': [565, 780], 'PerCP': [482, 678], 'PerCP-Cy5.5': [482, 695],
    'APC': [650, 660], 'Alexa 647': [650, 668], 'APC-Cy7': [650, 785], 'APC-Fire 750': [650, 787],
    'BV421': [405, 421], 'Pacific Blue': [401, 452], 'eFluor 506': [405, 506], 'BV510': [405, 510],
    'BV605': [405, 605], 'BV711': [405, 711], 'BV785': [405, 785], 'PI': [535, 617],
    '7-AAD': [546, 647], 'DAPI': [358, 461], 'Zombie NIR': [719, 746]
  };
  var FS = null;
  LM.mod({
    id: 'flow',
    render: function (view) {
      var wst = LM.store.get();
      wst.work = wst.work || {};
      var restored = LM.history.takeRestore('flow');
      if (restored) FS = restored;
      if (!FS) FS = wst.work.flow || null;
      if (!FS) {
        var p0 = LM.store.list('panels')[0];
        FS = p0 ? LM.clone(p0) : { id: LM.uid('pn'), name: '', tubes: 10, stainVol: 100, abs: [] };
        FS.excess = LM.store.cfg().excess;
      }
      wst.work.flow = FS;
      LM.store.save();
      var panels = [{ v: '', l: '—' }].concat(LM.store.list('panels').map(function (p) { return { v: p.id, l: p.name }; }));
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('flow.title')) + '</h1><p>' + esc(t('flow.sub')) + '</p></div></div>' +
        '<div id="fl-host"></div>';
      var h = document.getElementById('fl-host');

      function compute() {
        var tubes = LM.num(FS.tubes, 1), vol = LM.num(FS.stainVol, 100), exc = LM.num(FS.excess, 0) / 100;
        var eff = tubes * (1 + exc);
        var flags = [], steps = [];
        var rows = FS.abs.map(function (a) {
          var dil = LM.num(a.dil);
          var per = isFinite(dil) && dil > 0 ? vol / dil : NaN;
          var tot = per * eff;
          if (isFinite(per)) {
            steps.push(esc(a.name) + ' (' + esc(a.fluor) + ') 1:' + LM.fmtL(dil) + ' \u2192 ' + LM.fmtL(per, 4) + ' \u00b5L \u00d7 ' +
              LM.fmtL(eff, 3) + ' = <b>' + LM.fmtL(tot, 4) + ' \u00b5L</b>');
            flags = flags.concat(U.checks.volume(tot, a.name));
          }
          return { a: a, per: per, tot: tot };
        });
        var abVol = LM.sum(rows.map(function (r) { return isFinite(r.per) ? r.per : 0; }));
        var buffer = vol - abVol;
        if (buffer < 0) flags.push({ level: 'err', text: t('sol.overflow') });
        // spectral overlap
        var fls = FS.abs.map(function (a) { return a.fluor; }).filter(Boolean);
        var overlaps = [];
        for (var i = 0; i < fls.length; i++) for (var j = i + 1; j < fls.length; j++) {
          var A = FLUOR[fls[i]], Bf = FLUOR[fls[j]];
          if (!A || !Bf) continue;
          if (Math.abs(A[1] - Bf[1]) <= 25 && Math.abs(A[0] - Bf[0]) <= 40) overlaps.push([fls[i], fls[j], Math.abs(A[1] - Bf[1])]);
        }
        if (overlaps.length) flags.push({
          level: 'warn', text: t('flow.overlapWarn') + ' ' + overlaps.map(function (o) { return o[0] + ' / ' + o[1] + ' (\u0394' + o[2] + ' nm)'; }).join(', ')
        });
        var controls = [{ n: t('flow.unstained'), d: '1 ' + (LM.lang === 'en' ? 'tube' : 'tubo') }]
          .concat(fls.map(function (f) { return { n: t('flow.single') + ' ' + f, d: '1 ' + (LM.lang === 'en' ? 'tube' : 'tubo') }; }))
          .concat(fls.length > 3 ? fls.map(function (f) { return { n: 'FMO ' + f, d: '1 ' + (LM.lang === 'en' ? 'tube' : 'tubo') }; }) : []);
        return { rows: rows, flags: flags, steps: steps, buffer: buffer, eff: eff, controls: controls, abVol: abVol, overlaps: overlaps };
      }

      function render() {
        var r = compute();
        h.innerHTML = U.card(t('flow.panel'),
          '<div class="grid g4">' +
          U.field({ label: t('flow.panel'), id: 'fl-tpl', type: 'select', value: FS.id, options: panels }) +
          U.field({ label: t('ui.name'), id: 'fl-name', value: FS.name }) +
          U.field({ label: t('flow.tubes'), id: 'fl-tubes', numeric: true, value: FS.tubes }) +
          U.field({ label: t('flow.stainVol') + ' (µL)', id: 'fl-stainVol', numeric: true, value: FS.stainVol }) +
          '</div>' +
          U.field({ label: t('set.excess') + ' (%)', id: 'fl-excess', numeric: true, value: FS.excess }) +
          '<div class="tb-wrap"><table class="tb"><thead><tr><th>' + esc(t('flow.antibody')) + '</th><th>' + esc(t('flow.fluor')) +
          '</th><th class="n">1:</th><th class="n">' + esc(t('flow.volPerTube')) + '</th><th class="n">' + esc(t('mix.forAll')) + '</th><th></th></tr></thead><tbody>' +
          FS.abs.map(function (a, i) {
            return '<tr><td><input class="inp" data-i="' + i + '" data-k="name" value="' + esc(a.name) + '"></td>' +
              '<td><input class="inp" data-i="' + i + '" data-k="fluor" value="' + esc(a.fluor) + '" list="dl-fluor"></td>' +
              '<td class="n" style="max-width:90px"><input class="inp num" data-i="' + i + '" data-k="dil" inputmode="decimal" value="' + esc(a.dil) + '"></td>' +
              '<td class="n">' + (r.rows[i] && isFinite(r.rows[i].per) ? LM.fmtL(r.rows[i].per, 4) : '—') + '</td>' +
              '<td class="n"><b>' + (r.rows[i] && isFinite(r.rows[i].tot) ? LM.fmtL(r.rows[i].tot, 4) : '—') + '</b></td>' +
              '<td><button class="btn sm ghost danger" data-arm="' + i + '">&times;</button></td></tr>';
          }).join('') +
          '</tbody></table><div class="tb-foot"><button class="btn sm" id="fl-add">' + esc(t('ui.add')) + '</button>' +
          '<button class="btn sm ghost" id="fl-save">' + esc(t('ui.save')) + '</button></div></div>' +
          '<datalist id="dl-fluor">' + Object.keys(FLUOR).map(function (f) { return '<option value="' + esc(f) + '">'; }).join('') + '</datalist>') +
          U.card(t('mix.checklist'),
            U.kpis([
              { k: t('flow.tubes'), v: LM.fmtL(LM.num(FS.tubes)), u: '\u00d7' },
              { k: LM.lang === 'en' ? 'Effective' : 'Effettivi', v: LM.fmtL(r.eff, 3), hl: true },
              { k: LM.lang === 'en' ? 'Antibodies' : 'Anticorpi', v: LM.fmtL(r.abVol, 4), u: '\u00b5L/' + (LM.lang === 'en' ? 'tube' : 'tubo') },
              { k: LM.lang === 'en' ? 'Buffer to volume' : 'Buffer a volume', v: LM.fmtL(r.buffer, 4), u: '\u00b5L', hl: true },
              { k: LM.lang === 'en' ? 'Total mix' : 'Mix totale', v: LM.fmtL(LM.num(FS.stainVol) * r.eff, 4), u: '\u00b5L' }
            ]) + U.flags(r.flags) + U.steps(r.steps) +
            '<div class="row no-print" style="margin-top:10px">' +
            '<button class="btn sm" data-fact="record">' + esc(t('ui.record')) + '</button>' +
            '<button class="btn sm" data-fact="bench">' + esc(t('bench.send')) + '</button>' +
            '<button class="btn sm" data-fact="print">' + esc(t('ui.print')) + '</button></div>') +
          U.card(t('flow.controls'),
            U.table({ cols: [t('flow.controls'), ''], rows: r.controls.map(function (c) { return [esc(c.n), esc(c.d)]; }) }) +
            '<div class="card-sub" style="margin-top:8px">' + esc(LM.lang === 'en'
              ? 'Single stains on beads are enough for compensation; FMOs are needed for the gates that matter.'
              : 'I single stain su biglie bastano per la compensazione; gli FMO servono per i gate che contano.') + '</div>');

        LM.on(h, '[data-k]', 'input', function () {
          FS.abs[Number(this.getAttribute('data-i'))][this.getAttribute('data-k')] = this.value;
          LM.debounce(render, 300)();
        });
        ['name', 'tubes', 'stainVol', 'excess'].forEach(function (k) {
          var el = document.getElementById('fl-' + k);
          el.addEventListener('input', LM.debounce(function () { FS[k] = el.value; render(); }, 300));
        });
        document.getElementById('fl-tpl').onchange = function () {
          var p = LM.store.byId('panels', this.value);
          if (p) { FS = LM.clone(p); FS.excess = LM.store.cfg().excess; }
          render();
        };
        document.getElementById('fl-add').onclick = function () { FS.abs.push({ name: '', fluor: '', dil: 100 }); render(); };
        LM.on(h, '[data-arm]', 'click', function () { FS.abs.splice(Number(this.getAttribute('data-arm')), 1); render(); });
        document.getElementById('fl-save').onclick = function () {
          LM.store.upsert('panels', { id: FS.seed ? LM.uid('pn') : FS.id, name: FS.name || t('ui.untitled'), tubes: LM.num(FS.tubes), stainVol: LM.num(FS.stainVol), abs: LM.clone(FS.abs), scope: 'me' });
          U.toast(t('ui.saved')); U.render();
        };
        LM.on(h, '[data-fact]', 'click', function () {
          var a = this.getAttribute('data-fact');
          var rr = compute();
          var entry = {
            module: 'flow', sub: '', title: FS.name || t('flow.panel'),
            summary: FS.abs.length + ' ' + (LM.lang === 'en' ? 'antibodies' : 'anticorpi') + ' \u00b7 ' + LM.fmtL(LM.num(FS.tubes)) + ' ' + (LM.lang === 'en' ? 'tubes' : 'tubi'),
            kpis: rr.rows.filter(function (x) { return isFinite(x.tot); }).slice(0, 5).map(function (x) { return { k: x.a.name, v: LM.fmtL(x.tot, 3), u: '\u00b5L' }; }),
            inputs: LM.clone(FS), steps: rr.steps, flags: rr.flags
          };
          if (a === 'record') { LM.history.log(entry); U.toast(t('ui.recorded')); }
          if (a === 'print') U.printOrCopy();
          if (a === 'bench') LM.bench.start(rr.rows.filter(function (x) { return isFinite(x.tot); }).map(function (x) {
            return { text: x.a.name + ' ' + x.a.fluor, value: LM.fmtL(x.tot, 3) + ' \u00b5L' };
          }).concat([{ text: LM.lang === 'en' ? 'Buffer to volume' : 'Buffer a volume', value: LM.fmtL(rr.buffer * rr.eff, 3) + ' \u00b5L' }]), FS.name || t('flow.panel'));
        });
      }
      render();
    }
  });

  /* ================= protocols ====================================== */
  var PS = { id: null, editing: null };
  LM.mod({
    id: 'protocols',
    render: function (view, c) {
      var list = LM.store.list('protocols');
      var cur = c.sub ? LM.store.byId('protocols', c.sub) : null;
      if (!cur && PS.editing) cur = PS.editing;
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('pro.title')) + '</h1><p>' + esc(t('pro.sub')) + '</p></div>' +
        '<button class="btn primary no-print" id="pr-new">' + esc(t('ui.new')) + '</button></div>' +
        U.card(t('pro.timers'), '<div id="pr-timers"></div>' + Timers.formHTML('pt')) +
        (cur ? renderOne(cur) :
          U.card(t('pro.title'), list.length ? '<div class="sw-list">' + list.map(function (p) {
            return '<div class="sw-row"><div class="sw-t">' + esc(p.name) + '<small>' + p.steps.length + ' ' + esc(t('pro.step').toLowerCase()) + '</small></div>' +
              '<span class="tag ' + (p.seed ? 'lab' : 'me') + '">' + esc(p.seed ? t('ui.scope.lab') : t('ui.scope.me')) + '</span>' +
              '<button class="btn sm" data-go="#/protocols/' + p.id + '">' + esc(t('ui.open')) + '</button></div>';
          }).join('') + '</div>' : U.empty(t('ui.noresults'))));

      Timers.draw();
      U.addTimer(Timers.tick, 1000);
      Timers.wireForm('pt');
      document.getElementById('pr-new').onclick = function () {
        var p = { id: LM.uid('pr'), name: LM.lang === 'en' ? 'New protocol' : 'Nuovo protocollo', steps: [{ text: '', sec: 0 }], scope: 'me' };
        LM.store.upsert('protocols', p);
        U.route('#/protocols/' + p.id);
      };
      if (cur) wireOne(view, cur);

      function renderOne(p) {
        return U.card(p.name,
          '<div class="tb-wrap"><table class="tb"><thead><tr><th style="width:34px">#</th><th>' + esc(t('pro.step')) +
          '</th><th class="n">' + esc(t('pro.duration')) + '</th><th></th></tr></thead><tbody>' +
          p.steps.map(function (s, i) {
            return '<tr><td class="num">' + (i + 1) + '</td>' +
              '<td><input class="inp" data-si="' + i + '" data-sk="text" value="' + esc(s.text) + '"></td>' +
              '<td class="n" style="max-width:130px"><div class="unitpair"><input class="inp num" data-si="' + i + '" data-sk="min" inputmode="decimal" value="' +
              esc(s.sec ? LM.round(s.sec / 60, 2) : '') + '" placeholder="min"></div></td>' +
              '<td class="row tight">' + (s.sec ? '<button class="btn sm" data-start="' + i + '">' + esc(t('pro.start')) + '</button>' : '') +
              '<button class="btn sm ghost danger" data-srm="' + i + '">&times;</button></td></tr>';
          }).join('') +
          '</tbody></table><div class="tb-foot"><button class="btn sm" id="pr-add">' + esc(t('pro.addStep')) + '</button>' +
          '<button class="btn sm" id="pr-run">' + esc(t('pro.run')) + '</button>' +
          '<button class="btn sm" id="pr-chain">' + esc(LM.lang === 'en' ? 'Timer chain' : 'Catena di timer') + '</button>' +
          '<button class="btn sm ghost" id="pr-dup">' + esc(t('ui.duplicate')) + '</button>' +
          '<button class="btn sm ghost danger" id="pr-del">' + esc(t('ui.delete')) + '</button>' +
          '<span class="spacer"></span><span class="mini">' + esc(t('ui.total')) + ': ' +
          esc(LM.hhmmss(LM.sum(p.steps.map(function (s) { return s.sec || 0; })))) + '</span></div></div>',
          {
            tools: '<input class="inp" id="pr-name" value="' + esc(p.name) + '" style="max-width:240px">' +
              '<button class="btn sm ghost" data-go="#/protocols">' + esc(t('ui.back')) + '</button>'
          });
      }
      function wireOne(view, p) {
        LM.on(view, '[data-sk]', 'input', function () {
          var i = Number(this.getAttribute('data-si')), k = this.getAttribute('data-sk');
          if (k === 'min') p.steps[i].sec = LM.round(LM.num(this.value, 0) * 60, 0);
          else p.steps[i][k] = this.value;
          LM.store.upsert('protocols', p);
        });
        document.getElementById('pr-name').addEventListener('input', LM.debounce(function () {
          p.name = this.value; LM.store.upsert('protocols', p);
        }, 400));
        document.getElementById('pr-add').onclick = function () { p.steps.push({ text: '', sec: 0 }); LM.store.upsert('protocols', p); U.render(); };
        LM.on(view, '[data-srm]', 'click', function () { p.steps.splice(Number(this.getAttribute('data-srm')), 1); LM.store.upsert('protocols', p); U.render(); });
        LM.on(view, '[data-start]', 'click', function () {
          var s = p.steps[Number(this.getAttribute('data-start'))];
          var tm = Timers.add(s.text || t('pro.step'), s.sec);
          Timers.startTimer(tm); Timers.draw();
          U.toast(t('pro.start') + ': ' + LM.hhmmss(s.sec));
        });
        document.getElementById('pr-run').onclick = function () {
          LM.bench.start(p.steps.map(function (s) { return { text: s.text, value: s.sec ? LM.hhmmss(s.sec) : '' }; }), p.name);
          LM.history.log({
            module: 'protocols', sub: p.id, title: p.name,
            summary: p.steps.length + ' ' + t('pro.step').toLowerCase() + ' \u00b7 ' + LM.hhmmss(LM.sum(p.steps.map(function (s) { return s.sec || 0; }))),
            kpis: [], inputs: { id: p.id }, steps: p.steps.map(function (s, i) { return (i + 1) + '. ' + esc(s.text); })
          });
        };
        document.getElementById('pr-chain').onclick = function () { Timers.fromProtocol(p); };
        document.getElementById('pr-dup').onclick = function () {
          var c2 = LM.store.duplicate('protocols', p.id);
          if (c2) U.route('#/protocols/' + c2.id);
        };
        document.getElementById('pr-del').onclick = function () {
          U.confirm(p.name, function () { LM.store.remove('protocols', p.id); U.route('#/protocols'); });
        };
      }
    }
  });

  /* ================= notebook ======================================= */
  LM.mod({
    id: 'notebook',
    render: function (view, c) {
      var list = LM.store.list('notebook');
      var cur = c.sub ? LM.store.byId('notebook', c.sub) : null;
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('nb.title')) + '</h1><p>' + esc(t('nb.sub')) + '</p></div>' +
        '<button class="btn primary no-print" id="nb-new">' + esc(t('nb.newEntry')) + '</button></div>' +
        (cur ? one(cur) : (list.length ? '<div class="sw-list">' + list.map(function (e) {
          return U.card(null, '<div class="sw-row"><div class="sw-t">' + esc(e.title || t('ui.untitled')) +
            '<small>' + esc(e.date || LM.dayKey(e.ts)) + ' · ' + (e.links || []).length + ' ' + esc(LM.lang === 'en' ? 'calculations' : 'calcoli') + '</small></div>' +
            '<button class="btn sm" data-go="#/notebook/' + e.id + '">' + esc(t('ui.open')) + '</button></div>' +
            (e.text ? '<div class="mini" style="margin-top:6px">' + esc(String(e.text).slice(0, 160)) + '</div>' : ''));
        }).join('') + '</div>' : U.empty(t('ui.noresults'), '\u270E')));

      document.getElementById('nb-new').onclick = function () {
        var e = { id: LM.uid('nb'), title: '', date: LM.dayKey(Date.now()), text: '', links: [], photos: [], ts: Date.now() };
        LM.store.upsert('notebook', e);
        U.route('#/notebook/' + e.id);
      };
      if (cur) wire(cur);

      function one(e) {
        var linked = (e.links || []).map(function (id) { return LM.store.byId('history', id); }).filter(Boolean);
        return U.card(null,
          '<div class="grid g3">' +
          U.field({ label: t('ui.name'), id: 'nb-title', value: e.title, ph: LM.lang === 'en' ? 'siRNA EXOC3L4 — day 3' : 'siRNA EXOC3L4 — giorno 3' }) +
          U.field({ label: t('nb.date'), id: 'nb-date', value: e.date, type: 'date' }) +
          '<label class="f"><span class="lb">' + esc(t('nb.photos')) + '</span><input class="inp" type="file" id="nb-photo" accept="image/*" multiple></label>' +
          '</div>' +
          U.field({ id: 'nb-text', type: 'textarea', value: e.text, ph: t('ui.notes'), attrs: ' style="min-height:180px;font-family:var(--sans);font-size:.9rem"' }) +
          ((e.photos || []).length ? '<div class="row" style="margin:8px 0">' + e.photos.map(function (p, i) {
            return '<span style="position:relative;display:inline-block"><img src="' + p + '" style="height:110px;border-radius:8px;border:1px solid var(--line)">' +
              '<button class="btn sm danger no-print" data-prm="' + i + '" style="position:absolute;top:4px;right:4px">&times;</button></span>';
          }).join('') + '</div>' : '') +
          '<h3 style="margin:12px 0 6px">' + esc(t('nb.attached')) + '</h3>' +
          (linked.length ? '<div class="sw-list">' + linked.map(function (hh) {
            return '<div class="sw-row"><div class="sw-t">' + esc(hh.title) + '<small>' + esc(hh.summary) + '</small></div>' +
              '<button class="btn sm" data-reopen="' + hh.id + '">' + esc(t('hist.reopen')) + '</button>' +
              '<button class="btn sm ghost danger" data-unlink="' + hh.id + '">&times;</button></div>';
          }).join('') + '</div>' : '<div class="mini">—</div>') +
          '<div class="row no-print" style="margin-top:12px">' +
          '<button class="btn sm" id="nb-attach">' + esc(t('nb.attach')) + '</button>' +
          '<button class="btn sm" id="nb-print">' + esc(t('ui.print')) + '</button>' +
          '<button class="btn sm ghost danger" id="nb-del">' + esc(t('ui.delete')) + '</button>' +
          '<span class="spacer"></span><button class="btn sm ghost" data-go="#/notebook">' + esc(t('ui.back')) + '</button></div>');
      }
      function wire(e) {
        ['title', 'date', 'text'].forEach(function (k) {
          var el = document.getElementById('nb-' + k);
          el.addEventListener('input', LM.debounce(function () { e[k] = el.value; LM.store.upsert('notebook', e); }, 400));
        });
        document.getElementById('nb-photo').onchange = function () {
          var files = Array.prototype.slice.call(this.files || []);
          var left = files.length;
          files.forEach(function (f) {
            var rd = new FileReader();
            rd.onload = function () {
              var img = new Image();
              img.onload = function () {
                var max = 760, sc = Math.min(1, max / Math.max(img.width, img.height));
                var cv = document.createElement('canvas');
                cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
                cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
                e.photos = (e.photos || []).concat([cv.toDataURL('image/jpeg', 0.72)]);
                if (--left === 0) { LM.store.upsert('notebook', e); U.render(); }
              };
              img.src = rd.result;
            };
            rd.readAsDataURL(f);
          });
        };
        LM.on(view, '[data-prm]', 'click', function () {
          e.photos.splice(Number(this.getAttribute('data-prm')), 1);
          LM.store.upsert('notebook', e); U.render();
        });
        document.getElementById('nb-attach').onclick = function () {
          var hist = LM.store.get().history.slice(0, 40);
          var sheet = U.sheet(t('nb.attach'), '<div class="sw-list">' + hist.map(function (hh) {
            return '<div class="sw-row"><div class="sw-t">' + esc(hh.title) + '<small>' + esc(LM.dt(hh.ts)) + ' · ' + esc(hh.summary) + '</small></div>' +
              '<button class="btn sm" data-lk="' + hh.id + '">' + esc(t('ui.add')) + '</button></div>';
          }).join('') + '</div>');
          LM.on(sheet, '[data-lk]', 'click', function () {
            var id = this.getAttribute('data-lk');
            if ((e.links || []).indexOf(id) < 0) e.links = (e.links || []).concat([id]);
            LM.store.upsert('notebook', e); U.closeSheet(); U.render();
          });
        };
        LM.on(view, '[data-unlink]', 'click', function () {
          var id = this.getAttribute('data-unlink');
          e.links = e.links.filter(function (x) { return x !== id; });
          LM.store.upsert('notebook', e); U.render();
        });
        LM.on(view, '[data-reopen]', 'click', function () { LM.history.reopen(this.getAttribute('data-reopen')); });
        document.getElementById('nb-print').onclick = function () { U.printOrCopy(); };
        document.getElementById('nb-del').onclick = function () {
          U.confirm(e.title || t('ui.untitled'), function () { LM.store.remove('notebook', e.id); U.route('#/notebook'); });
        };
      }
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
