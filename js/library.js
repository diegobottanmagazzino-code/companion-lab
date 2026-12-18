/* library.js — home, reagent/buffer/vessel libraries, converters, settings. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, M = LM.math, UN = LM.units, t = LM.t, esc = LM.esc;

  /* ================= home =========================================== */
  LM.mod({
    id: 'home',
    render: function (view) {
      var st = LM.store.get();
      var recent = LM.history.recent(6);
      var en = LM.lang === 'en';
      var L = function (it, e) { return en ? e : it; };
      var hr = new Date().getHours();
      var greet = hr < 6 ? L('Notte di bancone', 'Late night at the bench') : hr < 13 ? L('Buongiorno', 'Good morning') : hr < 18 ? L('Buon pomeriggio', 'Good afternoon') : L('Buonasera', 'Good evening');
      var who = st.user ? ', ' + st.user : '';
      var today = new Date().toLocaleDateString(en ? 'en-GB' : 'it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
      var tiles = [
        { go: '#/calc/solution', ic: 'solution', hue: 'teal', k: 'calc.solution', d: L('Buffer e terreni da polveri o stock', 'Buffers and media from powders or stocks') },
        { go: '#/calc/dilution', ic: 'dilution', hue: 'teal', k: 'calc.dilution', d: L('C1V1 = C2V2 con volumi pipettabili', 'C1V1 = C2V2 with pipettable volumes') },
        { go: '#/calc/serial', ic: 'serial', hue: 'teal', k: 'calc.serial', d: L('Seriali e curve con percorso dei volumi', 'Serial series with the volume path') },
        { go: '#/calc/cells', ic: 'cells', hue: 'teal', k: 'calc.cells', d: L('Conta, vitalità e semina per pozzetto', 'Counts, viability and seeding per well') },
        { go: '#/planner/weekend', ic: 'planner', hue: 'violet', k: 'nav.planner', d: L('Piano a ritroso, anti-weekend, linee', 'Backward plan, weekend-free, lines') },
        { go: '#/design', ic: 'design', hue: 'violet', k: 'des.title', d: L('Layout di piastre e volumi derivati', 'Plate layouts and derived volumes') },
        { go: '#/quant/rt', ic: 'rt', hue: 'amber', k: 'q.rt', d: L('Da ng/µL al volume per la RT', 'From ng/µL to the RT volume') },
        { go: '#/quant/qpcr', ic: 'qpcr', hue: 'amber', k: 'q.qpcr', d: L('2^-ΔΔCt e fold change', '2^-ΔΔCt and fold change') }
      ];
      var stats = [
        { v: LM.history.count(), k: t('home.stats.calc'), hue: 'blue', ic: 'history', go: '#/history' },
        { v: LM.store.list('recipes').length, k: t('home.stats.rec'), hue: 'teal', ic: 'calc', go: '#/calc' },
        { v: LM.store.list('reagents').length, k: t('home.stats.reag'), hue: 'rose', ic: 'reagents', go: '#/reagents' }
      ];
      view.innerHTML =
        '<section class="home-hero">' +
          '<div class="hh-txt"><div class="hh-date">' + esc(today) + '</div>' +
          '<h1>' + esc(greet + who) + '</h1>' +
          '<p>' + esc(t('home.sub')) + '</p></div>' +
          '<div class="hh-stats">' + stats.map(function (x) {
            return '<button class="hh-stat hue-' + x.hue + '" data-go="' + x.go + '"><span class="hs-ic">' + LM.icon(x.ic) + '</span>' +
              '<span class="hs-v">' + x.v + '</span><span class="hs-k">' + esc(x.k) + '</span></button>';
          }).join('') + '</div>' +
        '</section>' +
        '<div class="sec-title"><h2>' + esc(t('home.quick')) + '</h2><span class="mini">' + esc(L('Ctrl+K per cercare ovunque', 'Ctrl+K to search everything')) + '</span></div>' +
        '<div class="tiles">' + tiles.map(function (q) {
          return '<button class="tile hue-' + q.hue + '" data-go="' + q.go + '">' +
            '<span class="tile-ic">' + LM.icon(q.ic) + '</span>' +
            '<span class="tile-t">' + esc(t(q.k)) + '</span>' +
            '<span class="tile-d">' + esc(q.d) + '</span>' +
            '<span class="tile-go">' + LM.icon('arrow') + '</span></button>';
        }).join('') + '</div>' +
        '<div class="sec-title"><h2>' + esc(t('home.recent')) + '</h2>' +
          (recent.length ? '<button class="btn sm ghost" data-go="#/history">' + esc(t('hist.title')) + ' ' + LM.icon('arrow') + '</button>' : '') + '</div>' +
        '<div class="card">' +
          (recent.length ? '<div class="tl">' + recent.map(function (h) {
            return '<div class="tl-i hue-' + LM.hue(h.module) + '" data-h="' + h.id + '"><div class="tl-h"><strong>' + esc(h.title) + '</strong>' +
              '<span class="tag">' + esc(t('nav.' + h.module)) + '</span><span class="spacer"></span>' +
              '<span class="tl-t">' + esc(LM.dt(h.ts)) + '</span></div>' +
              (h.summary ? '<div class="tl-s">' + esc(h.summary) + '</div>' : '') + '</div>';
          }).join('') + '</div>'
            : '<div class="empty">' + LM.icon('history', 'big') + esc(t('home.nothing')) + '</div>') +
        '</div>';
      LM.on(view, '.tl-i', 'click', function () { LM.history.reopen(this.getAttribute('data-h')); });
    }
  });

  /* ================= reagents ======================================= */
  var rq = '';
  LM.mod({
    id: 'reagents',
    render: function (view) {
      var list = LM.store.list('reagents').filter(function (r) {
        if (!rq) return true;
        var q = rq.toLowerCase();
        return (r.name + ' ' + (r.cas || '') + ' ' + (r.note || '')).toLowerCase().indexOf(q) >= 0;
      });
      var now = Date.now();
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('reg.title')) + '</h1><p>' + esc(t('reg.sub')) + '</p></div>' +
        '<button class="btn primary no-print" id="rg-new">' + esc(t('ui.new')) + '</button></div>' +
        U.card(null, U.field({ id: 'rg-q', value: rq, ph: t('ui.search') })) +
        U.card(null, U.table({
          cols: [t('ui.name'), { l: t('u.mwShort'), n: true }, t('reg.form'), t('u.solvent'), t('reg.stocks'), ''],
          rows: list.map(function (r) {
            var warn = '';
            (r.stocks || []).forEach(function (s) {
              if (s.expiry) {
                var d = new Date(s.expiry).getTime();
                if (d < now) warn = '<span class="tag" style="background:var(--danger-soft);color:var(--danger)">' + esc(t('reg.expired')) + '</span>';
                else if (d - now < 30 * 864e5 && !warn) warn = '<span class="tag" style="background:var(--amber-soft);color:var(--amber)">' + esc(t('reg.expiring')) + '</span>';
              }
            });
            return ['<b>' + esc(r.name) + '</b>' + (r.safety ? ' <span class="tag" style="background:var(--danger-soft);color:var(--danger)">!</span>' : ''),
              r.mw ? LM.fmtL(r.mw) : '—',
            esc(r.form === 'liq' ? (LM.lang === 'en' ? 'Liquid' : 'Liquido') : (r.form === 'hyd' ? t('reg.form.hyd') : t('reg.form.anh'))),
            esc(r.solvent || '—'),
            (r.stocks || []).length ? (r.stocks || []).map(function (s) {
              return '<span class="chip">' + esc(LM.fmtL(LM.num(s.conc)) + ' ' + UN.pretty(s.unit)) + '</span>';
            }).join(' ') + ' ' + warn : '<span class="mini">—</span>',
            '<button class="btn sm" data-rg="' + r.id + '">' + esc(t('ui.edit')) + '</button>'];
          })
        }), { sub: list.length + ' / ' + LM.store.list('reagents').length });

      document.getElementById('rg-q').addEventListener('input', LM.debounce(function () { rq = this.value; U.render(); }, 250));
      document.getElementById('rg-new').onclick = function () { edit({ id: LM.uid('rg'), name: '', mw: '', form: 'anh', solvent: 'H2O', stocks: [], scope: 'me' }, true); };
      LM.on(view, '[data-rg]', 'click', function () { edit(LM.clone(LM.store.byId('reagents', this.getAttribute('data-rg')))); });

      function edit(r, isNew) {
        var sheet = U.sheet(r.name || t('ui.new'),
          '<div class="grid g2">' +
          U.field({ label: t('ui.name'), id: 'rg-name', value: r.name }) +
          U.field({ label: t('u.mw') + ' (g/mol)', id: 'rg-mw', numeric: true, value: r.mw || '' }) +
          U.field({
            label: t('reg.form'), id: 'rg-form', type: 'select', value: r.form,
            options: [{ v: 'anh', l: t('reg.form.anh') }, { v: 'hyd', l: t('reg.form.hyd') }, { v: 'liq', l: LM.lang === 'en' ? 'Liquid' : 'Liquido' }]
          }) +
          U.field({ label: LM.lang === 'en' ? 'Density (g/mL)' : 'Densità (g/mL)', id: 'rg-density', numeric: true, value: r.density || '' }) +
          U.field({ label: t('u.solvent'), id: 'rg-solvent', value: r.solvent || '' }) +
          U.field({ label: 'CAS', id: 'rg-cas', value: r.cas || '' }) +
          '</div>' +
          U.field({ label: t('ui.notes'), id: 'rg-note', value: r.note || '' }) +
          U.field({ label: t('reg.safety'), id: 'rg-safety', value: r.safety || '' }) +
          '<h3 style="margin:12px 0 6px">' + esc(t('reg.stocks')) + '</h3><div id="rg-stocks"></div>' +
          '<button class="btn sm" id="rg-addstock" style="margin-top:6px">' + esc(t('ui.add')) + '</button>',
          '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button>' +
          (isNew ? '' : '<button class="btn danger" id="rg-del">' + esc(t('ui.delete')) + '</button>') +
          (r.seed ? '<button class="btn ghost" id="rg-reset">' + esc(t('ui.reset')) + '</button>' : '') +
          '<button class="btn primary" id="rg-ok">' + esc(t('ui.save')) + '</button>');

        var drawStocks = function () {
          document.getElementById('rg-stocks').innerHTML = (r.stocks || []).length ? '<div class="tb-wrap"><table class="tb"><thead><tr>' +
            '<th class="n">' + esc(t('u.conc')) + '</th><th></th><th>' + esc(t('reg.lot')) + '</th><th>' + esc(t('reg.expiry')) +
            '</th><th class="n">' + esc(t('reg.amount')) + '</th><th></th><th></th></tr></thead><tbody>' +
            r.stocks.map(function (s, i) {
              return '<tr><td style="max-width:90px"><input class="inp num" data-si="' + i + '" data-sk="conc" value="' + esc(s.conc) + '"></td>' +
                '<td><select class="inp" data-si="' + i + '" data-sk="unit">' + UN.CONC.map(function (u) {
                  return '<option value="' + u + '"' + (u === s.unit ? ' selected' : '') + '>' + esc(UN.pretty(u)) + '</option>';
                }).join('') + '</select></td>' +
                '<td style="max-width:100px"><input class="inp" data-si="' + i + '" data-sk="lot" value="' + esc(s.lot || '') + '"></td>' +
                '<td><input class="inp" type="date" data-si="' + i + '" data-sk="expiry" value="' + esc(s.expiry || '') + '"></td>' +
                '<td style="max-width:80px"><input class="inp num" data-si="' + i + '" data-sk="amount" value="' + esc(s.amount || '') + '"></td>' +
                '<td><select class="inp" data-si="' + i + '" data-sk="amountU">' + UN.VOL.concat(UN.MASS).map(function (u) {
                  return '<option value="' + u + '"' + (u === (s.amountU || 'mL') ? ' selected' : '') + '>' + esc(UN.pretty(u)) + '</option>';
                }).join('') + '</select></td>' +
                '<td><button class="btn sm ghost danger" data-skrm="' + i + '">&times;</button></td></tr>';
            }).join('') + '</tbody></table></div>' : '<div class="mini">—</div>';
        };
        drawStocks();
        LM.on(sheet, '[data-sk]', 'input', function () {
          r.stocks[Number(this.getAttribute('data-si'))][this.getAttribute('data-sk')] = this.value;
        });
        LM.on(sheet, 'select[data-sk]', 'change', function () {
          r.stocks[Number(this.getAttribute('data-si'))][this.getAttribute('data-sk')] = this.value;
        });
        LM.on(sheet, '[data-skrm]', 'click', function () { r.stocks.splice(Number(this.getAttribute('data-skrm')), 1); drawStocks(); });
        document.getElementById('rg-addstock').onclick = function () {
          r.stocks = (r.stocks || []).concat([{ conc: '', unit: 'mM', lot: '', expiry: '', amount: '', amountU: 'mL' }]);
          drawStocks();
        };
        document.getElementById('rg-ok').onclick = function () {
          ['name', 'form', 'solvent', 'cas', 'note', 'safety'].forEach(function (k) { r[k] = document.getElementById('rg-' + k).value; });
          r.mw = LM.num(document.getElementById('rg-mw').value, null);
          r.density = LM.num(document.getElementById('rg-density').value, null);
          if (!isFinite(r.mw)) r.mw = null;
          if (!isFinite(r.density)) r.density = null;
          LM.store.upsert('reagents', r);
          U.closeSheet(); U.render(); U.toast(t('ui.saved'));
        };
        var del = document.getElementById('rg-del');
        if (del) del.onclick = function () {
          U.confirm(r.name, function () { LM.store.remove('reagents', r.id); U.closeSheet(); U.render(); });
        };
        var rst = document.getElementById('rg-reset');
        if (rst) rst.onclick = function () { LM.store.resetSeed('reagents', r.id); U.closeSheet(); U.render(); };
      }
    }
  });

  /* ================= buffers ======================================== */
  LM.mod({
    id: 'buffers',
    render: function (view, c) {
      var list = LM.store.list('buffers');
      var cur = c.sub ? LM.store.byId('buffers', c.sub) : null;
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('buf.title')) + '</h1><p>' + esc(t('buf.sub')) + '</p></div>' +
        '<button class="btn primary no-print" id="bf-new">' + esc(t('ui.new')) + '</button></div>' +
        (cur ? one(cur) : '<div class="grid g2">' + list.map(function (b) {
          return U.card(b.name, '<div class="mini">' + b.comps.map(function (x) {
            return esc(x.name + ' ' + LM.fmtL(LM.num(x.conc)) + ' ' + UN.pretty(x.unit));
          }).join(' · ') + '</div>' + (b.note ? '<div class="card-sub" style="margin-top:6px">' + esc(b.note) + '</div>' : '') +
            '<div class="row no-print" style="margin-top:10px"><button class="btn sm" data-go="#/buffers/' + b.id + '">' + esc(t('ui.open')) + '</button>' +
            '<button class="btn sm ghost" data-bfuse="' + b.id + '">' + esc(t('buf.useInCalc')) + '</button></div>',
            { tools: '<span class="tag ' + (b.seed ? 'lab' : 'me') + '">' + esc(b.seed ? t('ui.scope.lab') : t('ui.scope.me')) + '</span>' });
        }).join('') + '</div>');

      document.getElementById('bf-new').onclick = function () {
        var b = { id: LM.uid('bf'), name: LM.lang === 'en' ? 'New buffer' : 'Nuovo buffer', vol: 100, volU: 'mL', solvent: 'H2O', comps: [{ name: '', conc: '', unit: 'mM' }], scope: 'me' };
        LM.store.upsert('buffers', b); U.route('#/buffers/' + b.id);
      };
      LM.on(view, '[data-bfuse]', 'click', function () { useInCalc(this.getAttribute('data-bfuse')); });
      if (cur) wire(cur);

      function useInCalc(id) {
        var b = LM.store.byId('buffers', id);
        if (!b) return;
        U.pendingRestore = {
          module: 'calc', sub: 'solution', payload: {
            name: b.name, vol: b.vol, volU: b.volU, solvent: b.solvent,
            comps: b.comps.map(function (x) { return { name: x.name, conc: x.conc, unit: x.unit, src: 'powder', sc: '', scu: 'M', mw: '', purity: 100 }; })
          }
        };
        U.route('#/calc/solution');
      }
      function one(b) {
        return U.card(null,
          '<div class="grid g3">' +
          U.field({ label: t('ui.name'), id: 'bf-name', value: b.name }) +
          U.vu({ label: t('sol.finalVol'), id: 'bf-vol', value: b.vol, unit: b.volU, units: UN.VOL }) +
          U.field({ label: t('u.solvent'), id: 'bf-solvent', value: b.solvent || '' }) +
          '</div>' +
          U.field({ label: t('ui.notes'), id: 'bf-note', value: b.note || '' }) +
          '<div class="tb-wrap"><table class="tb"><thead><tr><th>' + esc(t('ui.name')) + '</th><th class="n">' + esc(t('u.conc')) +
          '</th><th></th><th></th></tr></thead><tbody>' +
          b.comps.map(function (x, i) {
            return '<tr><td><input class="inp" data-ci="' + i + '" data-ck="name" value="' + esc(x.name) + '" list="dl-reagents2"></td>' +
              '<td class="n" style="max-width:100px"><input class="inp num" data-ci="' + i + '" data-ck="conc" value="' + esc(x.conc) + '"></td>' +
              '<td><select class="inp" data-ci="' + i + '" data-ck="unit">' + UN.CONC.map(function (u) {
                return '<option value="' + u + '"' + (u === x.unit ? ' selected' : '') + '>' + esc(UN.pretty(u)) + '</option>';
              }).join('') + '</select></td>' +
              '<td><button class="btn sm ghost danger" data-crm2="' + i + '">&times;</button></td></tr>';
          }).join('') + '</tbody></table>' +
          '<div class="tb-foot"><button class="btn sm" id="bf-add">' + esc(t('ui.add')) + '</button>' +
          '<button class="btn sm primary" id="bf-use">' + esc(t('buf.useInCalc')) + '</button>' +
          '<button class="btn sm ghost" id="bf-dup">' + esc(t('ui.duplicate')) + '</button>' +
          (b.seed ? '<button class="btn sm ghost" id="bf-reset">' + esc(t('ui.reset')) + '</button>' : '') +
          '<button class="btn sm ghost danger" id="bf-del">' + esc(t('ui.delete')) + '</button>' +
          '<span class="spacer"></span><button class="btn sm ghost" data-go="#/buffers">' + esc(t('ui.back')) + '</button></div></div>' +
          '<datalist id="dl-reagents2">' + LM.store.list('reagents').map(function (r) { return '<option value="' + esc(r.name) + '">'; }).join('') + '</datalist>' +
          ((b.hist || []).length ? '<div class="mini" style="margin-top:8px">' + esc(LM.lang === 'en' ? 'Last edits: ' : 'Ultime modifiche: ') +
            b.hist.slice(-3).map(function (x) { return esc(LM.dt(x.ts) + ' · ' + (x.by || '—')); }).join(' | ') + '</div>' : ''));
      }
      function wire(b) {
        ['name', 'solvent', 'note'].forEach(function (k) {
          document.getElementById('bf-' + k).addEventListener('input', LM.debounce(function () { b[k] = this.value; LM.store.upsert('buffers', b); }, 400));
        });
        var a = document.getElementById('bf-vol'), u = document.getElementById('bf-vol-u');
        var sv = function () { b.vol = LM.num(a.value); b.volU = u.value; LM.store.upsert('buffers', b); };
        a.addEventListener('input', LM.debounce(sv, 400)); u.addEventListener('change', sv);
        LM.on(view, '[data-ck]', 'input', function () {
          b.comps[Number(this.getAttribute('data-ci'))][this.getAttribute('data-ck')] = this.value;
          LM.store.upsert('buffers', b);
        });
        LM.on(view, 'select[data-ck]', 'change', function () {
          b.comps[Number(this.getAttribute('data-ci'))][this.getAttribute('data-ck')] = this.value;
          LM.store.upsert('buffers', b);
        });
        LM.on(view, '[data-crm2]', 'click', function () { b.comps.splice(Number(this.getAttribute('data-crm2')), 1); LM.store.upsert('buffers', b); U.render(); });
        document.getElementById('bf-add').onclick = function () { b.comps.push({ name: '', conc: '', unit: 'mM' }); LM.store.upsert('buffers', b); U.render(); };
        document.getElementById('bf-use').onclick = function () { useInCalc(b.id); };
        document.getElementById('bf-dup').onclick = function () { var c2 = LM.store.duplicate('buffers', b.id); if (c2) U.route('#/buffers/' + c2.id); };
        document.getElementById('bf-del').onclick = function () { U.confirm(b.name, function () { LM.store.remove('buffers', b.id); U.route('#/buffers'); }); };
        var rs = document.getElementById('bf-reset');
        if (rs) rs.onclick = function () { LM.store.resetSeed('buffers', b.id); U.render(); };
      }
    }
  });

  /* ================= vessels ======================================== */
  LM.mod({
    id: 'vessels',
    render: function (view) {
      var list = LM.store.list('vessels');
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('ves.title')) + '</h1><p>' + esc(t('ves.sub')) + '</p></div>' +
        '<button class="btn primary no-print" id="vs-new">' + esc(t('ui.new')) + '</button></div>' +
        U.card(null, U.table({
          cols: [t('ui.name'), { l: t('ves.layout'), n: true }, { l: t('ves.area') + ' (cm²)', n: true },
          { l: t('ves.workVol') + ' (mL)', n: true }, t('ves.shape'), ''],
          rows: list.map(function (v) {
            return [esc(v.name), v.rows * v.cols > 1 ? v.rows + ' \u00d7 ' + v.cols : '1',
              LM.fmtL(v.area), LM.fmtL(v.work) + (v.basal ? ' <span class="mini">(+' + LM.fmtL(v.basal) + ')</span>' : ''),
            esc(v.shape === 'sq' ? t('ves.square') : t('ves.round')),
            '<button class="btn sm" data-vs="' + v.id + '">' + esc(t('ui.edit')) + '</button>'];
          })
        }));
      document.getElementById('vs-new').onclick = function () {
        edit({ id: LM.uid('vs'), name: '', rows: 1, cols: 1, area: 1, work: 1, shape: 'round', kind: 'custom', scope: 'me' }, true);
      };
      LM.on(view, '[data-vs]', 'click', function () { edit(LM.clone(LM.store.byId('vessels', this.getAttribute('data-vs')))); });

      function edit(v, isNew) {
        U.sheet(v.name || t('ui.new'),
          '<div class="grid g2">' +
          U.field({ label: t('ui.name'), id: 'vs-name', value: v.name }) +
          U.field({
            label: t('ves.shape'), id: 'vs-shape', type: 'select', value: v.shape,
            options: [{ v: 'round', l: t('ves.round') }, { v: 'sq', l: t('ves.square') }]
          }) +
          U.field({ label: t('ui.rows'), id: 'vs-rows', numeric: true, value: v.rows }) +
          U.field({ label: t('ui.cols'), id: 'vs-cols', numeric: true, value: v.cols }) +
          U.field({ label: t('ves.area') + ' (cm²)', id: 'vs-area', numeric: true, value: v.area }) +
          U.field({ label: t('ves.workVol') + ' (mL)', id: 'vs-work', numeric: true, value: v.work }) +
          U.field({ label: LM.lang === 'en' ? 'Basal volume (mL, Transwell)' : 'Volume basale (mL, Transwell)', id: 'vs-basal', numeric: true, value: v.basal || '' }) +
          '</div>',
          '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button>' +
          (isNew ? '' : '<button class="btn danger" id="vs-del">' + esc(t('ui.delete')) + '</button>') +
          '<button class="btn primary" id="vs-ok">' + esc(t('ui.save')) + '</button>');
        document.getElementById('vs-ok').onclick = function () {
          v.name = document.getElementById('vs-name').value;
          v.shape = document.getElementById('vs-shape').value;
          ['rows', 'cols', 'area', 'work'].forEach(function (k) { v[k] = LM.num(document.getElementById('vs-' + k).value, 1); });
          var b = LM.num(document.getElementById('vs-basal').value, null);
          v.basal = isFinite(b) ? b : null;
          LM.store.upsert('vessels', v); U.closeSheet(); U.render(); U.toast(t('ui.saved'));
        };
        var d = document.getElementById('vs-del');
        if (d) d.onclick = function () { U.confirm(v.name, function () { LM.store.remove('vessels', v.id); U.closeSheet(); U.render(); }); };
      }
    }
  });

  /* ================= converters ===================================== */
  var TS = {};
  LM.mod({
    id: 'tools',
    render: function (view) {
      var s = TS;
      if (s.rpm === undefined) {
        s.rpm = 3000; s.radius = 8; s.rcf = '';
        s.od = 0.5; s.odF = 8e8;
        s.ug = 1; s.bp = 1000;
        s.seq = 'ACGTTGCAAGGCTTAGCCTA'; s.salt = 50;
        s.a260 = 0.4; s.a260k = 40; s.a260d = 1;
        s.ladder = '10000\t12\n3000\t26\n1000\t42\n500\t55\n250\t68';
        s.band = 35;
        s.vecNg = 50; s.vecBp = 5000; s.insBp = 1000; s.ratio = 3;
      }
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('conv.title')) + '</h1><p>' + esc(t('conv.sub')) + '</p></div></div>' +
        '<div class="grid g2">' +
        U.card(t('conv.rcf'),
          '<div class="grid g2">' + U.field({ label: 'RPM', id: 'cv-rpm', numeric: true, value: s.rpm }) +
          U.field({ label: t('conv.radius') + ' (cm)', id: 'cv-radius', numeric: true, value: s.radius }) + '</div>' +
          U.field({ label: 'RCF (×g)', id: 'cv-rcf', numeric: true, value: s.rcf, hint: LM.lang === 'en' ? 'fill either side' : 'riempi un lato qualsiasi' }) +
          '<div id="cv-rcf-out"></div>') +
        U.card(t('conv.od'),
          '<div class="grid g2">' + U.field({ label: 'OD600', id: 'cv-od', numeric: true, value: s.od }) +
          U.field({ label: t('conv.odFactor'), id: 'cv-odF', numeric: true, value: s.odF }) + '</div>' +
          '<div id="cv-od-out"></div>') +
        U.card(t('conv.dna'),
          '<div class="grid g2">' + U.field({ label: 'µg', id: 'cv-ug', numeric: true, value: s.ug }) +
          U.field({ label: t('conv.bp'), id: 'cv-bp', numeric: true, value: s.bp }) + '</div>' +
          '<div id="cv-dna-out"></div>') +
        U.card(t('conv.primer'),
          U.field({ label: t('conv.seq'), id: 'cv-seq', value: s.seq, attrs: ' style="font-family:var(--mono)"' }) +
          U.field({ label: LM.lang === 'en' ? 'Salt (mM)' : 'Sale (mM)', id: 'cv-salt', numeric: true, value: s.salt }) +
          '<div id="cv-primer-out"></div>') +
        U.card('A260 \u2192 ' + (LM.lang === 'en' ? 'concentration' : 'concentrazione'),
          '<div class="grid g3">' + U.field({ label: 'A260', id: 'cv-a260', numeric: true, value: s.a260 }) +
          U.field({ label: LM.lang === 'en' ? 'Factor' : 'Fattore', id: 'cv-a260k', numeric: true, value: s.a260k, hint: '50 dsDNA / 40 RNA / 33 ssDNA' }) +
          U.field({ label: t('dil.factor'), id: 'cv-a260d', numeric: true, value: s.a260d }) + '</div>' +
          '<div id="cv-a260-out"></div>') +
        U.card(t('conv.lig'),
          '<div class="grid g2">' + U.field({ label: LM.lang === 'en' ? 'Vector (ng)' : 'Vettore (ng)', id: 'cv-vecNg', numeric: true, value: s.vecNg }) +
          U.field({ label: LM.lang === 'en' ? 'Vector (bp)' : 'Vettore (bp)', id: 'cv-vecBp', numeric: true, value: s.vecBp }) +
          U.field({ label: LM.lang === 'en' ? 'Insert (bp)' : 'Inserto (bp)', id: 'cv-insBp', numeric: true, value: s.insBp }) +
          U.field({ label: LM.lang === 'en' ? 'Molar ratio I:V' : 'Rapporto molare I:V', id: 'cv-ratio', numeric: true, value: s.ratio }) + '</div>' +
          '<div id="cv-lig-out"></div>') +
        '</div>' +
        U.card(t('conv.gel'),
          '<div class="grid g2">' +
          U.field({ label: t('conv.ladder'), id: 'cv-ladder', type: 'textarea', value: s.ladder, hint: LM.lang === 'en' ? 'bp and migration distance (mm)' : 'bp e distanza di corsa (mm)' }) +
          U.field({ label: LM.lang === 'en' ? 'Band distance (mm)' : 'Distanza della banda (mm)', id: 'cv-band', numeric: true, value: s.band }) +
          '</div><div id="cv-gel-out"></div>');

      var out = function () {
        // RCF / RPM
        var rpm = LM.num(s.rpm), rad = LM.num(s.radius), rcfIn = LM.num(s.rcf);
        var rcf = isFinite(rcfIn) ? rcfIn : (isFinite(rpm) && isFinite(rad) ? M.rcf(rpm, rad) : NaN);
        var rpmOut = isFinite(rcfIn) && isFinite(rad) ? M.rpm(rcfIn, rad) : rpm;
        document.getElementById('cv-rcf-out').innerHTML = U.kpis([
          { k: 'RCF', v: LM.fmtL(rcf, 5), u: '\u00d7g', hl: true },
          { k: 'RPM', v: LM.fmtL(rpmOut, 5), hl: isFinite(rcfIn) }
        ]) + U.steps(['RCF = 1,118\u00b710\u207b\u2075 \u00d7 r \u00d7 RPM\u00b2']);
        // OD
        var cells = M.od600Cells(LM.num(s.od), LM.num(s.odF));
        document.getElementById('cv-od-out').innerHTML = U.kpis([{ k: LM.lang === 'en' ? 'Cells/mL' : 'Cellule/mL', v: LM.fmt(cells, 4), hl: true }]);
        // DNA
        var pmol = M.dnaMassToPmol(LM.num(s.ug), LM.num(s.bp));
        var copies = M.dnaCopies(LM.num(s.ug) * 1000, LM.num(s.bp));
        document.getElementById('cv-dna-out').innerHTML = U.kpis([
          { k: 'pmol', v: LM.fmtL(pmol, 5), hl: true },
          { k: LM.lang === 'en' ? 'Copies' : 'Copie', v: LM.fmt(copies, 4) },
          { k: 'ng/pmol', v: LM.fmtL(M.dnaPmolToMass(1, LM.num(s.bp)) * 1000, 4) }
        ]);
        // primer
        var tm = M.primerTm(s.seq, LM.num(s.salt));
        document.getElementById('cv-primer-out').innerHTML = tm ? U.kpis([
          { k: 'Tm', v: LM.fmtL(tm.tm, 4), u: '\u00b0C', hl: true },
          { k: 'GC', v: LM.fmtL(tm.gc, 3), u: '%' },
          { k: LM.lang === 'en' ? 'Length' : 'Lunghezza', v: String(tm.n), u: 'nt' }
        ]) + '<div class="mini">' + esc(tm.rule === 'wallace' ? 'Wallace (2AT + 4GC)' : (LM.lang === 'en' ? 'Salt-adjusted formula' : 'Formula corretta per il sale')) + '</div>' : '';
        // A260
        var ng = M.a260(LM.num(s.a260), LM.num(s.a260k), LM.num(s.a260d));
        document.getElementById('cv-a260-out').innerHTML = U.kpis([{ k: 'ng/\u00b5L', v: LM.fmtL(ng, 5), hl: true },
        { k: '\u00b5g/mL', v: LM.fmtL(ng, 5) }]);
        // ligation
        var ins = M.ligationMass(LM.num(s.vecNg), LM.num(s.insBp), LM.num(s.vecBp), LM.num(s.ratio));
        document.getElementById('cv-lig-out').innerHTML = U.kpis([{ k: LM.lang === 'en' ? 'Insert' : 'Inserto', v: LM.fmtL(ins, 4), u: 'ng', hl: true }]) +
          U.steps(['ng_ins = ng_vec \u00d7 (bp_ins / bp_vec) \u00d7 ratio']);
        // gel
        var lad = LM.parseTable(s.ladder).map(function (c) { return { bp: LM.num(c[0]), dist: LM.num(c[1]) }; });
        var g = M.gelEstimate(lad, LM.num(s.band));
        document.getElementById('cv-gel-out').innerHTML = g ? U.kpis([
          { k: LM.lang === 'en' ? 'Estimated size' : 'Dimensione stimata', v: LM.fmt(g.bp, 4), u: 'bp', hl: true },
          { k: 'R\u00b2', v: LM.fmtL(g.r2, 5) }
        ]) + U.chart.xy({
          points: lad.filter(function (l) { return isFinite(l.bp) && isFinite(l.dist); }).map(function (l) { return { x: l.dist, y: Math.log10(l.bp) }; })
            .concat([{ x: LM.num(s.band), y: Math.log10(g.bp), kind: 'sample' }]),
          curve: g.fit.f, xlabel: 'mm', h: 180
        }) : U.empty(t('ui.noresults'));
      };
      out();
      ['rpm', 'radius', 'rcf', 'od', 'odF', 'ug', 'bp', 'seq', 'salt', 'a260', 'a260k', 'a260d', 'ladder', 'band', 'vecNg', 'vecBp', 'insBp', 'ratio'].forEach(function (k) {
        var el = document.getElementById('cv-' + k);
        if (!el) return;
        el.addEventListener('input', LM.debounce(function () {
          s[k] = el.value;
          if (k === 'rpm' || k === 'radius') s.rcf = '';
          out();
        }, 250));
      });
    }
  });

  /* ================= settings ======================================= */
  LM.mod({
    id: 'settings',
    navKey: 'nav.settings',
    render: function (view) {
      var st = LM.store.get(), cfg = st.settings;
      var modIds = ['calc', 'formulary', 'tools', 'design', 'protocols', 'flow', 'quant', 'stats', 'history', 'notebook', 'reagents', 'buffers', 'vessels'];
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('nav.settings')) + '</h1></div></div>' +
        U.card(t('set.defaults'),
          '<div class="grid g3">' +
          U.field({ label: t('set.excess') + ' (%)', id: 'se-excess', numeric: true, value: cfg.excess, hint: t('set.excess.h') }) +
          U.field({ label: t('set.minVol') + ' (µL)', id: 'se-minVol', numeric: true, value: cfg.minVol }) +
          U.field({ label: t('set.deadVol') + ' (µL)', id: 'se-deadVol', numeric: true, value: cfg.deadVol }) +
          '</div>' +
          '<h3 style="margin:10px 0 6px">' + esc(t('set.pipettes')) + '</h3>' +
          '<div class="tb-wrap"><table class="tb"><thead><tr><th>' + esc(t('ui.name')) + '</th><th class="n">min (µL)</th><th class="n">max (µL)</th><th></th></tr></thead><tbody>' +
          cfg.pipettes.map(function (p, i) {
            return '<tr><td style="max-width:120px"><input class="inp" data-pi="' + i + '" data-pk="name" value="' + esc(p.name) + '"></td>' +
              '<td class="n" style="max-width:100px"><input class="inp num" data-pi="' + i + '" data-pk="min" value="' + esc(p.min) + '"></td>' +
              '<td class="n" style="max-width:100px"><input class="inp num" data-pi="' + i + '" data-pk="max" value="' + esc(p.max) + '"></td>' +
              '<td><button class="btn sm ghost danger" data-prm2="' + i + '">&times;</button></td></tr>';
          }).join('') + '</tbody></table><div class="tb-foot"><button class="btn sm" id="se-addpip">' + esc(t('set.pip.add')) + '</button></div></div>' +
          '<div class="sw-list" style="margin-top:10px">' + U.toggle('se-autolog', cfg.autolog, t('set.autolog'), t('set.autolog.h')) + '</div>') +
        U.card(t('set.user'),
          '<div class="grid g2">' +
          U.field({ label: t('ui.name'), id: 'se-user', value: st.user, hint: t('set.user.h') }) +
          U.field({ label: t('set.lab'), id: 'se-labName', value: st.labName }) +
          '</div>') +
        U.card(t('set.modules'), '<div class="sw-list">' + modIds.map(function (id) {
          return U.toggle('se-mod-' + id, cfg.modules[id] !== false, t('nav.' + id));
        }).join('') + '</div>', { sub: t('set.modules.h') }) +
        U.card(t('set.data'),
          '<div class="row">' +
          '<button class="btn" id="se-export">' + esc(t('set.exportAll')) + '</button>' +
          '<label class="btn">' + esc(t('set.importAll')) + '<input type="file" id="se-import" accept="application/json" hidden></label>' +
          '<button class="btn" id="se-exporthist">' + esc(t('hist.title')) + ' CSV</button>' +
          '<span class="spacer"></span>' +
          '<button class="btn danger" id="se-wipe">' + esc(t('set.wipe')) + '</button>' +
          '</div>' +
          '<div class="mini" style="margin-top:8px">' + esc(LM.lang === 'en'
            ? 'Everything lives in this browser only. Export regularly if the data matters.'
            : 'Tutto resta solo in questo browser. Esporta ogni tanto se i dati contano.') + '</div>');

      ['excess', 'minVol', 'deadVol'].forEach(function (k) {
        document.getElementById('se-' + k).addEventListener('input', LM.debounce(function () {
          LM.store.set('settings.' + k, LM.num(this.value, 0));
        }, 350));
      });
      ['user', 'labName'].forEach(function (k) {
        document.getElementById('se-' + k).addEventListener('input', LM.debounce(function () { LM.store.set(k, this.value); }, 400));
      });
      LM.on(view, '[data-pk]', 'input', function () {
        var i = Number(this.getAttribute('data-pi')), k = this.getAttribute('data-pk');
        cfg.pipettes[i][k] = k === 'name' ? this.value : LM.num(this.value, 0);
        LM.store.save();
      });
      LM.on(view, '[data-prm2]', 'click', function () {
        cfg.pipettes.splice(Number(this.getAttribute('data-prm2')), 1); LM.store.save(); U.render();
      });
      document.getElementById('se-addpip').onclick = function () {
        cfg.pipettes.push({ name: 'P?', min: 1, max: 10 }); LM.store.save(); U.render();
      };
      document.getElementById('se-autolog').onclick = function () {
        LM.store.set('settings.autolog', !cfg.autolog); U.render();
      };
      modIds.forEach(function (id) {
        document.getElementById('se-mod-' + id).onclick = function () {
          cfg.modules[id] = cfg.modules[id] === false ? true : false;
          LM.store.save(); U.buildNav(); U.render();
        };
      });
      document.getElementById('se-export').onclick = function () {
        LM.deliver('companion-lab-backup-' + LM.dayKey(Date.now()) + '.json', LM.store.exportAll(), 'application/json');
      };
      document.getElementById('se-exporthist').onclick = function () { LM.history.exportCSV(); };
      document.getElementById('se-import').onchange = function () {
        var f = this.files[0];
        if (!f) return;
        var rd = new FileReader();
        rd.onload = function () {
          try { LM.store.importAll(rd.result); U.toast(t('set.imported')); U.buildNav(); U.route('#/home'); U.render(); }
          catch (e) { U.toast(t('set.importBad')); }
        };
        rd.readAsText(f);
      };
      document.getElementById('se-wipe').onclick = function () {
        U.confirm(t('set.wipe'), function () { LM.store.reset(); U.buildNav(); U.route('#/home'); U.render(); });
      };
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
