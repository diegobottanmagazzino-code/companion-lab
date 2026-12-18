/* calc.js — the calculators. One engine, one behaviour: live result,
   visible steps, sanity checks, saveable as a recipe, logged to history. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, M = LM.math, UN = LM.units, t = LM.t, esc = LM.esc;
  var C = LM.calc = {};
  var CALCS = C.list = {};
  // per-calculator working state, kept in the store so a reload or a new version
  // does not throw away what is on screen
  function W() {
    var st = LM.store.get();
    st.work = st.work || {};
    st.work.calc = st.work.calc || {};
    return st.work.calc;
  }

  /* ---------- shared helpers --------------------------------------- */
  function cfg() { return LM.store.cfg(); }
  function reagentList() {
    return LM.store.list('reagents').map(function (r) { return r.name; });
  }
  function datalist(id) {
    return '<datalist id="' + id + '">' + reagentList().map(function (n) {
      return '<option value="' + esc(n) + '">';
    }).join('') + '</datalist>';
  }
  function mwOf(name, given) {
    if (isFinite(given) && given > 0) return given;
    var r = LM.store.reagentByName(name);
    return r && r.mw ? r.mw : NaN;
  }
  function densityOf(name) {
    var r = LM.store.reagentByName(name);
    return r && r.density ? r.density : null;
  }
  /* convert a concentration to g/L (mass base) or mol/L, returning both when possible */
  function concBase(v, unit, mw, density) {
    var d = UN.dim(unit), out = { molar: NaN, massconc: NaN, volconc: NaN, dim: d };
    try {
      if (d === 'molar') {
        out.molar = UN.toBase(v, unit);
        if (isFinite(mw)) out.massconc = out.molar * mw;
      } else if (d === 'massconc') {
        out.massconc = UN.toBase(v, unit);
        if (isFinite(mw)) out.molar = out.massconc / mw;
      } else if (d === 'volconc') {
        out.volconc = UN.toBase(v, unit);
        if (density) out.massconc = out.volconc / 100 * density * 1000;
      } else if (d === 'cellconc' || d === 'activityconc') {
        out.other = UN.toBase(v, unit); out.otherUnit = unit;
      }
    } catch (e) { }
    return out;
  }
  /* bind inputs in a container to a state object (data-k / data-i) */
  function bindRows(host, arr, onChange) {
    LM.on(host, '[data-k]', 'input', function () {
      var i = Number(this.getAttribute('data-i'));
      var k = this.getAttribute('data-k');
      if (!arr[i]) return;
      arr[i][k] = this.value;
      onChange();
    });
    LM.on(host, 'select[data-k]', 'change', function () {
      var i = Number(this.getAttribute('data-i'));
      arr[i][this.getAttribute('data-k')] = this.value;
      onChange();
    });
  }
  function unitSel(i, k, value, units) {
    return '<select class="inp" data-i="' + i + '" data-k="' + k + '">' + units.map(function (u) {
      return '<option value="' + esc(u) + '"' + (u === value ? ' selected' : '') + '>' + esc(UN.pretty(u)) + '</option>';
    }).join('') + '</select>';
  }
  function txt(i, k, value, ph, numeric) {
    return '<input class="inp' + (numeric ? ' num' : '') + '" data-i="' + i + '" data-k="' + k +
      '" inputmode="' + (numeric ? 'decimal' : 'text') + '" value="' + esc(value === undefined || value === null ? '' : value) +
      '" placeholder="' + esc(ph || '') + '"' + (k === 'name' ? ' list="dl-reagents"' : '') + '>';
  }
  /* wire the standard action bar */
  function wireActions(host, calcKey, getEntry, extra) {
    LM.on(host, '[data-act]', 'click', function () {
      var a = this.getAttribute('data-act');
      var e = getEntry();
      if (a === 'record') { LM.history.log(e); U.toast(t('ui.recorded')); }
      if (a === 'save') {
        var sheet = U.sheet(t('ui.saveRecipe'),
          U.field({ label: t('ui.name'), id: 'rc-name', value: e.title }),
          '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button>' +
          '<button class="btn primary" id="rc-ok">' + esc(t('ui.save')) + '</button>');
        document.getElementById('rc-ok').onclick = function () {
          U.saveRecipe('calc', calcKey, document.getElementById('rc-name').value, e.inputs);
          U.closeSheet();
        };
      }
      if (a === 'recipes') U.recipePicker('calc', calcKey, function (payload) {
        W()[calcKey] = payload; U.render();
      });
      if (a === 'bench' && extra && extra.bench) LM.bench.start(extra.bench(), e.title);
      if (a === 'print') U.printOrCopy();
      if (a === 'csv' && extra && extra.csv) {
        LM.deliver(LM.slug(e.title || calcKey) + '.csv', '\ufeff' + LM.csv(extra.csv()), 'text/csv');
      }
    });
  }
  C.wireActions = wireActions;

  /* ================= 1. multi-component solutions =================== */
  CALCS.solution = {
    label: function () { return t('calc.solution'); },
    init: function () {
      return {
        name: '', vol: 100, volU: 'mL', solvent: 'H2O',
        comps: [
          { name: 'NaCl', conc: 137, unit: 'mM', src: 'powder', sc: '', scu: 'M', mw: '', purity: 100 },
          { name: 'KCl', conc: 2.7, unit: 'mM', src: 'powder', sc: '', scu: 'M', mw: '', purity: 100 }
        ]
      };
    },
    compute: function (s) {
      var Vfinal = NaN;
      try { Vfinal = UN.toBase(LM.num(s.vol), s.volU); } catch (e) { }
      var rows = [], steps = [], flags = [], totalLiquid = 0, totalMass = 0;
      s.comps.forEach(function (c, i) {
        var mw = mwOf(c.name, LM.num(c.mw));
        var dens = densityOf(c.name);
        var conc = LM.num(c.conc);
        var r = { name: c.name || ('#' + (i + 1)), i: i, action: '', detail: '', vol: NaN, mass: NaN, warn: null };
        if (!isFinite(conc) || !isFinite(Vfinal)) { rows.push(r); return; }
        var cb = concBase(conc, c.unit, mw, dens);
        if (c.src === 'powder') {
          if (UN.dim(c.unit) === 'volconc') {
            // a liquid given as % v/v is always "take this volume"
            var vol = cb.volconc / 100 * Vfinal;
            r.vol = vol; totalLiquid += vol;
            r.action = t('sol.take'); r.detail = UN.showVol(vol);
            steps.push('<b>' + esc(r.name) + '</b> · ' + LM.fmtL(conc) + '% v/v \u00d7 ' + UN.showVol(Vfinal) + ' = <b>' + UN.showVol(vol) + '</b>');
          } else if (isFinite(cb.massconc)) {
            var purity = LM.num(c.purity, 100) || 100;
            var g = cb.massconc * Vfinal * (100 / purity);
            r.mass = g; totalMass += g;
            r.action = t('sol.weigh'); r.detail = UN.showMass(g);
            steps.push('<b>' + esc(r.name) + '</b> · ' +
              (UN.dim(c.unit) === 'molar'
                ? LM.fmtL(cb.molar) + ' mol/L \u00d7 ' + LM.fmtL(mw) + ' g/mol \u00d7 ' + UN.showVol(Vfinal)
                : LM.fmtL(cb.massconc) + ' g/L \u00d7 ' + UN.showVol(Vfinal)) +
              (purity !== 100 ? ' \u00f7 ' + LM.fmtL(purity) + '%' : '') +
              ' = <b>' + UN.showMass(g) + '</b>');
          } else if (UN.dim(c.unit) === 'molar' && !isFinite(mw)) {
            r.warn = t('u.needMw');
            flags.push({ level: 'warn', text: r.name + ': ' + t('u.needMw') });
          }
        } else {
          // from a stock
          var sc = LM.num(c.sc);
          if (!isFinite(sc) || sc <= 0) { r.warn = t('u.stock') + ' ?'; rows.push(r); return; }
          var stockBase = concBase(sc, c.scu, mw, dens);
          var ratio = NaN, how = '';
          if (isFinite(cb.molar) && isFinite(stockBase.molar)) { ratio = cb.molar / stockBase.molar; how = 'mol/L'; }
          else if (isFinite(cb.massconc) && isFinite(stockBase.massconc)) { ratio = cb.massconc / stockBase.massconc; how = 'g/L'; }
          else if (isFinite(cb.volconc) && isFinite(stockBase.volconc)) { ratio = cb.volconc / stockBase.volconc; how = '% v/v'; }
          else if (isFinite(cb.other) && isFinite(stockBase.other) && cb.otherUnit === stockBase.otherUnit) { ratio = cb.other / stockBase.other; how = UN.pretty(c.unit); }
          if (!isFinite(ratio)) {
            r.warn = t('u.badConv');
            flags.push({ level: 'warn', text: r.name + ': ' + t('u.badConv') });
          } else {
            var v1 = ratio * Vfinal;
            r.vol = v1; totalLiquid += v1;
            r.action = t('sol.take'); r.detail = UN.showVol(v1);
            steps.push('<b>' + esc(r.name) + '</b> · C2/C1 = ' + LM.fmtL(cb.molar || cb.massconc || cb.volconc || cb.other) + ' / ' +
              LM.fmtL(stockBase.molar || stockBase.massconc || stockBase.volconc || stockBase.other) + ' ' + how +
              ' \u00d7 ' + UN.showVol(Vfinal) + ' = <b>' + UN.showVol(v1) + '</b>');
            flags = flags.concat(U.checks.volume(v1 * 1e6, r.name));
            // stock availability
            var reg = LM.store.reagentByName(c.name);
            if (reg && reg.stocks && reg.stocks.length) {
              var match = reg.stocks.filter(function (st) { return Math.abs(LM.num(st.conc) - sc) < 1e-9 && st.unit === c.scu; })[0];
              if (match && isFinite(LM.num(match.amount))) {
                var haveL = UN.toBase(LM.num(match.amount), match.amountU || 'mL');
                if (haveL < v1) flags.push({
                  level: 'warn',
                  text: r.name + ': ' + t('chk.stockLow', { need: UN.showVol(v1), have: UN.showVol(haveL) })
                });
              }
            }
          }
        }
        rows.push(r);
      });
      var solvent = Vfinal - totalLiquid;
      if (isFinite(solvent) && solvent < 0) flags.push({ level: 'err', text: t('sol.overflow') });
      // vehicle check (DMSO etc.)
      s.comps.forEach(function (c, i) {
        if (!rows[i] || !isFinite(rows[i].vol)) return;
        if (/dmso|etanolo|ethanol|metanolo/i.test(c.name)) {
          flags = flags.concat(U.checks.vehicle(rows[i].vol / Vfinal * 100, c.name));
        }
      });
      return { Vfinal: Vfinal, rows: rows, steps: steps, flags: flags, solvent: solvent, totalLiquid: totalLiquid, totalMass: totalMass };
    },
    render: function (host, s) {
      var r = CALCS.solution.compute(s);
      var tools = '<button class="btn sm" id="sol-load">' + esc(t('sol.loadBuffer')) + '</button>';
      host.innerHTML = datalist('dl-reagents') +
        U.card(t('calc.solution'),
          '<div class="grid g3">' +
          U.field({ label: t('ui.name'), id: 'sol-name', value: s.name, ph: 'PBS 1X' }) +
          U.vu({ label: t('sol.finalVol'), id: 'sol-vol', value: s.vol, unit: s.volU, units: UN.VOL }) +
          U.field({ label: t('u.solvent'), id: 'sol-solv', value: s.solvent, ph: 'H2O' }) +
          '</div>' +
          '<div class="tb-wrap"><table class="tb"><thead><tr>' +
          '<th>' + esc(t('ui.name')) + '</th><th>' + esc(t('u.final')) + '</th><th></th>' +
          '<th>' + esc(t('sol.fromStock')) + '</th><th>' + esc(t('u.mwShort')) + '</th><th></th></tr></thead><tbody>' +
          s.comps.map(function (c, i) {
            var mwAuto = mwOf(c.name, LM.num(c.mw));
            return '<tr>' +
              '<td>' + txt(i, 'name', c.name, 'NaCl') + '</td>' +
              '<td style="min-width:90px">' + txt(i, 'conc', c.conc, '137', true) + '</td>' +
              '<td>' + unitSel(i, 'unit', c.unit, UN.CONC) + '</td>' +
              '<td><div class="row tight">' +
              '<select class="inp" data-i="' + i + '" data-k="src" style="max-width:104px">' +
              '<option value="powder"' + (c.src === 'powder' ? ' selected' : '') + '>' + esc(t('sol.fromPowder')) + '</option>' +
              '<option value="stock"' + (c.src === 'stock' ? ' selected' : '') + '>' + esc(t('u.stock')) + '</option></select>' +
              (c.src === 'stock' ? txt(i, 'sc', c.sc, 'C1', true) + unitSel(i, 'scu', c.scu, UN.CONC) : '') +
              '</div></td>' +
              '<td class="n">' + (c.src === 'powder'
                ? txt(i, 'mw', c.mw, isFinite(mwAuto) ? LM.fmt(mwAuto) : 'g/mol', true)
                : '<span class="mini">' + (isFinite(mwAuto) ? LM.fmt(mwAuto) : '—') + '</span>') + '</td>' +
              '<td><button class="btn sm ghost danger" data-rm="' + i + '">&times;</button></td></tr>';
          }).join('') +
          '</tbody></table><div class="tb-foot"><button class="btn sm" id="sol-add">' + esc(t('sol.addComp')) + '</button>' +
          '<span class="mini">' + esc(LM.lang === 'en'
            ? 'Powder: the mass to weigh. Stock: the volume to take. Mixed units go through the MW.'
            : 'Polvere: la massa da pesare. Stock: il volume da prelevare. Le unità miste passano dal PM.') + '</span></div></div>',
          { tools: tools }) +
        '<div id="sol-out"></div>';

      var out = function () {
        var rr = CALCS.solution.compute(s);
        var el = document.getElementById('sol-out');
        var pipettable = rr.rows.filter(function (x) { return isFinite(x.vol) || isFinite(x.mass); });
        el.innerHTML = U.card(t('des.worksheet'),
          U.kpis([
            { k: t('sol.finalVol'), v: LM.fmtL(LM.num(s.vol)), u: UN.pretty(s.volU), hl: true },
            { k: t('sol.solventAdd'), v: isFinite(rr.solvent) ? UN.autoVol(rr.solvent).v.toFixed(2) : '—', u: isFinite(rr.solvent) ? UN.pretty(UN.autoVol(rr.solvent).u) : '' },
            { k: t('ui.total') + ' ' + t('u.mass').toLowerCase(), v: rr.totalMass ? UN.autoMass(rr.totalMass).v.toFixed(2) : '—', u: rr.totalMass ? UN.pretty(UN.autoMass(rr.totalMass).u) : '' }
          ]) +
          (pipettable.length ? U.table({
            cols: [t('ui.name'), '', { l: t('ui.total'), n: true }, ''],
            rows: pipettable.map(function (x) {
              return [esc(x.name), esc(x.action), '<b>' + esc(x.detail) + '</b>',
              '<span class="mini">' + esc(isFinite(x.vol) ? U.pipHint(x.vol * 1e6) : '') + '</span>'];
            }).concat(isFinite(rr.solvent) && rr.solvent > 0
              ? [['<em>' + esc(s.solvent || 'H2O') + '</em>', esc(t('sol.solventTo')), '<b>' + UN.showVol(rr.solvent) + '</b>', '']] : [])
          }) : U.empty(t('ui.noresults'))) +
          U.flags(rr.flags) +
          U.steps(rr.steps) +
          U.actionBar({ bench: true, print: true, csv: true }), { cls: 'pad0' });
        el.querySelector('.card').style.padding = '14px';
      };
      out();

      bindRows(host, s.comps, out);
      ['name', 'vol', 'vol-u', 'solv'].forEach(function (k) {
        var el = document.getElementById('sol-' + k);
        if (!el) return;
        var set = function () {
          if (k === 'name') s.name = el.value;
          if (k === 'vol') s.vol = el.value;
          if (k === 'vol-u') s.volU = el.value;
          if (k === 'solv') s.solvent = el.value;
          out();
        };
        el.addEventListener('input', LM.debounce(set, 200));
        el.addEventListener('change', set);
      });
      document.getElementById('sol-add').onclick = function () {
        s.comps.push({ name: '', conc: '', unit: 'mM', src: 'powder', sc: '', scu: 'M', mw: '', purity: 100 });
        CALCS.solution.render(host, s);
      };
      LM.on(host, '[data-rm]', 'click', function () {
        s.comps.splice(Number(this.getAttribute('data-rm')), 1);
        CALCS.solution.render(host, s);
      });
      document.getElementById('sol-load').onclick = function () {
        var list = LM.store.list('buffers');
        var html = '<div class="sw-list">' + list.map(function (b) {
          return '<div class="sw-row"><div class="sw-t">' + esc(b.name) + '<small>' + b.comps.length + ' ' + esc(t('sol.components').toLowerCase()) + '</small></div>' +
            '<button class="btn sm" data-bf="' + b.id + '">' + esc(t('ui.load')) + '</button></div>';
        }).join('') + '</div>';
        var sheet = U.sheet(t('sol.loadBuffer'), html);
        LM.on(sheet, '[data-bf]', 'click', function () {
          var b = LM.store.byId('buffers', this.getAttribute('data-bf'));
          U.closeSheet();
          if (!b) return;
          s.name = b.name; s.vol = b.vol; s.volU = b.volU; s.solvent = b.solvent;
          s.comps = b.comps.map(function (c) {
            return { name: c.name, conc: c.conc, unit: c.unit, src: 'powder', sc: '', scu: 'M', mw: '', purity: 100 };
          });
          CALCS.solution.render(host, s);
        });
      };
      wireActions(host, 'solution', function () {
        var rr = CALCS.solution.compute(s);
        return {
          module: 'calc', sub: 'solution',
          title: s.name || t('calc.solution'),
          summary: UN.showVol(rr.Vfinal) + ' · ' + s.comps.filter(function (c) { return c.name; }).map(function (c) { return c.name; }).join(', '),
          kpis: [{ k: t('sol.solventAdd'), v: UN.showVol(rr.solvent) }],
          inputs: LM.clone(s), steps: rr.steps, flags: rr.flags
        };
      }, {
        bench: function () {
          var rr = CALCS.solution.compute(s);
          var lines = rr.rows.filter(function (x) { return isFinite(x.vol) || isFinite(x.mass); })
            .map(function (x) { return { text: x.action + ' ' + x.name, value: x.detail }; });
          if (isFinite(rr.solvent) && rr.solvent > 0) lines.push({ text: t('sol.solventTo') + ' ' + (s.solvent || 'H2O'), value: UN.showVol(rr.solvent) });
          return lines;
        },
        csv: function () {
          var rr = CALCS.solution.compute(s);
          return [[t('ui.name'), t('u.final'), '', t('ui.total')]].concat(
            s.comps.map(function (c, i) { return [c.name, c.conc, UN.pretty(c.unit), rr.rows[i] ? rr.rows[i].detail : '']; }));
        }
      });
      // auto-log
      LM.history.log({
        module: 'calc', sub: 'solution', title: s.name || t('calc.solution'),
        summary: UN.showVol(r.Vfinal) + ' · ' + s.comps.filter(function (c) { return c.name; }).map(function (c) { return c.name; }).join(', '),
        kpis: [{ k: t('sol.solventAdd'), v: UN.showVol(r.solvent) }],
        inputs: LM.clone(s), steps: r.steps, flags: r.flags
      }, { auto: true });
    }
  };

  /* ================= 2. stock & dilution (C1V1 = C2V2) ============== */
  CALCS.dilution = {
    label: function () { return t('calc.dilution'); },
    init: function () { return { c1: 100, c1u: 'mM', v1: '', v1u: 'uL', c2: 10, c2u: 'uM', v2: 1, v2u: 'mL', mw: '', name: '', solve: 'v1' }; },
    compute: function (s) {
      var mw = mwOf(s.name, LM.num(s.mw));
      var steps = [], flags = [];
      function toMolarOrMass(v, u) { return concBase(v, u, mw, densityOf(s.name)); }
      var c1 = LM.num(s.c1), c2 = LM.num(s.c2), v1 = LM.num(s.v1), v2 = LM.num(s.v2);
      var b1 = toMolarOrMass(c1, s.c1u), b2 = toMolarOrMass(c2, s.c2u);
      // pick a common scale
      var k1 = NaN, k2 = NaN, how = '';
      if (isFinite(b1.molar) && isFinite(b2.molar)) { k1 = b1.molar; k2 = b2.molar; how = 'mol/L'; }
      else if (isFinite(b1.massconc) && isFinite(b2.massconc)) { k1 = b1.massconc; k2 = b2.massconc; how = 'g/L'; }
      else if (isFinite(b1.volconc) && isFinite(b2.volconc)) { k1 = b1.volconc; k2 = b2.volconc; how = '% v/v'; }
      else if (isFinite(b1.other) && isFinite(b2.other)) { k1 = b1.other; k2 = b2.other; how = UN.pretty(s.c1u); }
      var V1 = isFinite(v1) ? UN.toBase(v1, s.v1u) : NaN;
      var V2 = isFinite(v2) ? UN.toBase(v2, s.v2u) : NaN;
      var res = { c1: k1, c2: k2, V1: V1, V2: V2, how: how, steps: steps, flags: flags, mw: mw };
      var target = s.solve;
      if (!isFinite(k1) && target !== 'c1') { flags.push({ level: 'warn', text: t('u.badConv') + ' ' + (isFinite(mw) ? '' : t('u.needMw')) }); }
      if (target === 'v1' && isFinite(k1) && isFinite(k2) && isFinite(V2)) {
        res.V1 = k2 * V2 / k1;
        steps.push('V1 = C2\u00b7V2 / C1 = ' + LM.fmtL(k2) + ' \u00d7 ' + UN.showVol(V2) + ' / ' + LM.fmtL(k1) + ' = <b>' + UN.showVol(res.V1) + '</b> (' + how + ')');
      } else if (target === 'v2' && isFinite(k1) && isFinite(k2) && isFinite(V1)) {
        res.V2 = k1 * V1 / k2;
        steps.push('V2 = C1\u00b7V1 / C2 = <b>' + UN.showVol(res.V2) + '</b>');
      } else if (target === 'c2' && isFinite(k1) && isFinite(V1) && isFinite(V2)) {
        res.c2 = k1 * V1 / V2;
        steps.push('C2 = C1\u00b7V1 / V2 = <b>' + LM.fmtL(res.c2) + ' ' + how + '</b>');
      } else if (target === 'c1' && isFinite(k2) && isFinite(V1) && isFinite(V2)) {
        res.c1 = k2 * V2 / V1;
        steps.push('C1 = C2\u00b7V2 / V1 = <b>' + LM.fmtL(res.c1) + ' ' + how + '</b>');
      }
      res.diluent = (isFinite(res.V2) && isFinite(res.V1)) ? res.V2 - res.V1 : NaN;
      res.factor = (isFinite(res.c1) && isFinite(res.c2) && res.c2) ? res.c1 / res.c2 : NaN;
      if (isFinite(res.V1)) flags = res.flags = flags.concat(U.checks.volume(res.V1 * 1e6, 'V1'));
      if (isFinite(res.diluent) && res.diluent < 0) flags.push({ level: 'err', text: t('sol.overflow') });
      if (isFinite(res.factor) && res.factor > 1) steps.push(t('dil.factor') + ' = 1:' + LM.fmtL(res.factor));
      return res;
    },
    render: function (host, s) {
      var mkFields = function () {
        var dis = function (k) { return s.solve === k ? ' disabled' : ''; };
        return '<div class="grid g2">' +
          U.vu({ label: t('dil.c1'), id: 'd-c1', value: s.solve === 'c1' ? '' : s.c1, unit: s.c1u }) +
          U.vu({ label: t('dil.v1'), id: 'd-v1', value: s.solve === 'v1' ? '' : s.v1, unit: s.v1u, units: UN.VOL }) +
          U.vu({ label: t('dil.c2'), id: 'd-c2', value: s.solve === 'c2' ? '' : s.c2, unit: s.c2u }) +
          U.vu({ label: t('dil.v2'), id: 'd-v2', value: s.solve === 'v2' ? '' : s.v2, unit: s.v2u, units: UN.VOL }) +
          '</div>';
      };
      host.innerHTML = datalist('dl-reagents') +
        U.card(t('calc.dilution'),
          '<div class="grid g3">' +
          U.field({ label: t('ui.name') + ' (' + t('nav.reagents').toLowerCase() + ')', id: 'd-name', value: s.name, attrs: ' list="dl-reagents"', ph: 'Risperidone' }) +
          U.field({ label: t('u.mw') + ' (g/mol)', id: 'd-mw', numeric: true, value: s.mw, ph: isFinite(mwOf(s.name, NaN)) ? LM.fmt(mwOf(s.name, NaN)) : '', hint: t('u.needMw') }) +
          U.field({
            label: t('dil.solveFor'), id: 'd-solve', type: 'select', value: s.solve,
            options: [{ v: 'v1', l: 'V1 — ' + t('dil.v1') }, { v: 'v2', l: 'V2 — ' + t('dil.v2') },
            { v: 'c2', l: 'C2 — ' + t('dil.c2') }, { v: 'c1', l: 'C1 — ' + t('dil.c1') }]
          }) +
          '</div>' + mkFields(), { sub: t('dil.leaveEmpty') }) +
        '<div id="d-out"></div>';

      var out = function () {
        var r = CALCS.dilution.compute(s);
        document.getElementById('d-out').innerHTML = U.card(t('des.worksheet'),
          U.kpis([
            { k: t('dil.v1'), v: isFinite(r.V1) ? UN.autoVol(r.V1).v.toFixed(2) : '—', u: isFinite(r.V1) ? UN.pretty(UN.autoVol(r.V1).u) : '', hl: s.solve === 'v1' },
            { k: t('ser.diluent'), v: isFinite(r.diluent) ? UN.autoVol(r.diluent).v.toFixed(2) : '—', u: isFinite(r.diluent) ? UN.pretty(UN.autoVol(r.diluent).u) : '' },
            { k: t('dil.v2'), v: isFinite(r.V2) ? UN.autoVol(r.V2).v.toFixed(2) : '—', u: isFinite(r.V2) ? UN.pretty(UN.autoVol(r.V2).u) : '', hl: s.solve === 'v2' },
            { k: t('dil.factor'), v: isFinite(r.factor) ? '1:' + LM.fmtL(r.factor) : '—' }
          ].concat(s.solve === 'c2' ? [{ k: 'C2', v: LM.fmtL(r.c2), u: r.how, hl: true }] : [])
            .concat(s.solve === 'c1' ? [{ k: 'C1', v: LM.fmtL(r.c1), u: r.how, hl: true }] : [])) +
          (isFinite(r.V1) && isFinite(r.diluent) && r.diluent >= 0
            ? U.flag('ok', (LM.lang === 'en' ? 'Take ' : 'Preleva ') + '<b>' + UN.showVol(r.V1) + '</b>' +
              (LM.lang === 'en' ? ' of stock and add ' : ' di stock e aggiungi ') + '<b>' + UN.showVol(r.diluent) + '</b>' +
              (LM.lang === 'en' ? ' of diluent.' : ' di diluente.') +
              (U.pipHint(r.V1 * 1e6) ? ' <span class="mini">' + esc(U.pipHint(r.V1 * 1e6)) + '</span>' : '')) : '') +
          U.flags(r.flags) + U.steps(r.steps) + U.actionBar({ bench: true }), {});
      };
      out();

      ['c1', 'v1', 'c2', 'v2'].forEach(function (k) {
        var a = document.getElementById('d-' + k), b = document.getElementById('d-' + k + '-u');
        var set = function () { s[k] = a.value; s[k + 'u'] = b.value; out(); };
        a.addEventListener('input', LM.debounce(set, 200));
        b.addEventListener('change', set);
      });
      document.getElementById('d-solve').onchange = function () { s.solve = this.value; CALCS.dilution.render(host, s); };
      ['name', 'mw'].forEach(function (k) {
        document.getElementById('d-' + k).addEventListener('input', LM.debounce(function () { s[k] = this.value; out(); }, 250));
      });
      wireActions(host, 'dilution', function () {
        var r = CALCS.dilution.compute(s);
        return {
          module: 'calc', sub: 'dilution',
          title: (s.name ? s.name + ' — ' : '') + t('calc.dilution'),
          summary: LM.fmtL(LM.num(s.c1)) + ' ' + UN.pretty(s.c1u) + ' \u2192 ' + LM.fmtL(LM.num(s.c2)) + ' ' + UN.pretty(s.c2u) +
            ' in ' + UN.showVol(r.V2),
          kpis: [{ k: 'V1', v: UN.showVol(r.V1) }, { k: t('ser.diluent'), v: UN.showVol(r.diluent) }],
          inputs: LM.clone(s), steps: r.steps, flags: r.flags
        };
      }, {
        bench: function () {
          var r = CALCS.dilution.compute(s);
          return [{ text: t('sol.take') + ' ' + (s.name || t('u.stock')), value: UN.showVol(r.V1) },
          { text: t('ser.diluent'), value: UN.showVol(r.diluent) }];
        }
      });
      var r0 = CALCS.dilution.compute(s);
      LM.history.log({
        module: 'calc', sub: 'dilution', title: (s.name ? s.name + ' — ' : '') + t('calc.dilution'),
        summary: LM.fmtL(LM.num(s.c1)) + ' ' + UN.pretty(s.c1u) + ' \u2192 ' + LM.fmtL(LM.num(s.c2)) + ' ' + UN.pretty(s.c2u),
        kpis: [{ k: 'V1', v: UN.showVol(r0.V1) }], inputs: LM.clone(s), steps: r0.steps
      }, { auto: true });
    }
  };

  /* ================= 3. serial dilutions ============================ */
  CALCS.serial = {
    label: function () { return t('calc.serial'); },
    init: function () {
      return {
        name: '', start: 10, startU: 'mM', mode: 'fold', fold: 10, target: 10, targetU: 'nM',
        points: 6, vol: 200, volU: 'uL', vehicle: 'DMSO', vehiclePct: 100, keepVehicle: false
      };
    },
    compute: function (s) {
      var startBase, targetBase;
      try { startBase = UN.toBase(LM.num(s.start), s.startU); } catch (e) { startBase = NaN; }
      try { targetBase = UN.toBase(LM.num(s.target), s.targetU); } catch (e) { targetBase = NaN; }
      // keep both in the same dimension where possible
      if (UN.dim(s.startU) !== UN.dim(s.targetU)) targetBase = NaN;
      var volUL = NaN;
      try { volUL = UN.convert(LM.num(s.vol), s.volU, 'uL'); } catch (e) { }
      var plan = M.serialPlan({
        start: startBase,
        fold: s.mode === 'fold' ? LM.num(s.fold) : NaN,
        target: s.mode === 'target' ? targetBase : NaN,
        points: LM.num(s.points, 6),
        volEach: volUL,
        minVol: LM.store.minVol()
      });
      var flags = [], steps = [];
      if (plan.warnings.length) flags.push({ level: 'info', text: t('ser.intermediate') });
      var vehStart = LM.num(s.vehiclePct, 100);
      plan.steps.forEach(function (st, i) {
        st.concShown = UN.fromBase(st.conc, s.startU);
        st.vehiclePct = isFinite(vehStart) && isFinite(startBase) && startBase > 0
          ? vehStart * (st.conc / startBase) : NaN;
        if (st.transfer) {
          steps.push('#' + st.i + (st.sub ? '.' + st.sub : '') + ' \u2192 ' + t('ser.transfer') + ' ' +
            LM.fmtL(st.transfer) + ' \u00b5L + ' + LM.fmtL(st.diluent) + ' \u00b5L ' + t('ser.diluent').toLowerCase() +
            ' = ' + LM.fmtL(st.concShown, 4) + ' ' + UN.pretty(s.startU));
        }
      });
      var last = plan.steps[plan.steps.length - 1];
      var worstVeh = plan.steps[0].vehiclePct;
      if (isFinite(worstVeh)) flags = flags.concat(U.checks.vehicle(worstVeh, s.vehicle));
      plan.steps.forEach(function (st) {
        if (st.transfer) flags = flags.concat(U.checks.volume(st.transfer, '#' + st.i));
      });
      return { plan: plan, flags: flags, steps: steps, last: last, volUL: volUL, startBase: startBase };
    },
    render: function (host, s) {
      host.innerHTML = U.card(t('calc.serial'),
        '<div class="grid g3">' +
        U.field({ label: t('ui.name'), id: 'se-name', value: s.name, ph: 'Risperidone' }) +
        U.vu({ label: t('ser.start'), id: 'se-start', value: s.start, unit: s.startU }) +
        U.field({
          label: t('dil.solveFor'), id: 'se-mode', type: 'select', value: s.mode,
          options: [{ v: 'fold', l: t('ser.mode.fold') }, { v: 'target', l: t('ser.mode.target') }]
        }) +
        '</div><div class="grid g4">' +
        (s.mode === 'fold'
          ? U.field({ label: t('ser.fold'), id: 'se-fold', numeric: true, value: s.fold, hint: '10 = 1:10' })
          : U.vu({ label: t('ser.target'), id: 'se-target', value: s.target, unit: s.targetU })) +
        U.field({ label: t('ser.points'), id: 'se-points', numeric: true, value: s.points }) +
        U.vu({ label: t('ser.volEach'), id: 'se-vol', value: s.vol, unit: s.volU, units: UN.VOL }) +
        U.field({ label: t('des.vehicle'), id: 'se-veh', value: s.vehicle, ph: 'DMSO' }) +
        '</div>') +
        '<div id="se-out"></div>';

      var out = function () {
        var r = CALCS.serial.compute(s);
        var rows = r.plan.steps.map(function (st) {
          return [
            '<b>' + (st.i === 0 ? t('u.stock') : '#' + st.i + (st.sub ? '.' + st.sub : '')) + '</b>',
            st.transfer ? LM.fmtL(st.transfer, 3) : '—',
            st.diluent ? LM.fmtL(st.diluent, 3) : '—',
            '<b>' + LM.fmtL(st.concShown, 4) + '</b> ' + esc(UN.pretty(s.startU)),
            isFinite(st.vehiclePct) ? LM.fmtL(st.vehiclePct, 3) + '%' : '—',
            st.intermediate ? '<span class="tag">' + esc(LM.lang === 'en' ? 'intermediate' : 'intermedio') + '</span>' : ''
          ];
        });
        document.getElementById('se-out').innerHTML = U.card(t('ser.plan'),
          U.kpis([
            { k: t('ser.fold'), v: '1:' + LM.fmtL(r.plan.fold, 4), hl: true },
            { k: t('ser.points'), v: String(r.plan.points) },
            { k: t('u.final'), v: LM.fmtL(UN.fromBase(r.last.conc, s.startU), 4), u: UN.pretty(s.startU) },
            { k: t('ser.transfer'), v: r.plan.steps[1] ? LM.fmtL(r.plan.steps[1].transfer, 3) : '—', u: '\u00b5L' }
          ]) +
          U.table({
            cols: [t('pro.step'), { l: t('ser.transfer') + ' (\u00b5L)', n: true }, { l: t('ser.diluent') + ' (\u00b5L)', n: true },
            { l: t('u.conc'), n: true }, { l: t('ser.vehicle'), n: true }, ''],
            rows: rows
          }) +
          U.flags(r.flags) + U.steps(r.steps) + U.actionBar({ bench: true, print: true, csv: true }));
      };
      out();

      var bind = function (id, key, isNum) {
        var el = document.getElementById(id);
        if (!el) return;
        var set = function () { s[key] = el.value; out(); };
        el.addEventListener('input', LM.debounce(set, 200));
        el.addEventListener('change', set);
      };
      bind('se-name', 'name'); bind('se-points', 'points'); bind('se-veh', 'vehicle');
      if (document.getElementById('se-fold')) bind('se-fold', 'fold');
      ['start', 'target', 'vol'].forEach(function (k) {
        var a = document.getElementById('se-' + k), b = document.getElementById('se-' + k + '-u');
        if (!a) return;
        var set = function () { s[k] = a.value; s[k + 'U'] = b.value; out(); };
        a.addEventListener('input', LM.debounce(set, 200));
        b.addEventListener('change', set);
      });
      document.getElementById('se-mode').onchange = function () { s.mode = this.value; CALCS.serial.render(host, s); };
      wireActions(host, 'serial', function () {
        var r = CALCS.serial.compute(s);
        return {
          module: 'calc', sub: 'serial', title: (s.name ? s.name + ' — ' : '') + t('calc.serial'),
          summary: LM.fmtL(LM.num(s.start)) + ' ' + UN.pretty(s.startU) + ' · 1:' + LM.fmtL(r.plan.fold, 3) + ' \u00d7 ' + r.plan.points,
          kpis: [{ k: t('u.final'), v: LM.fmtL(UN.fromBase(r.last.conc, s.startU), 4) + ' ' + UN.pretty(s.startU) }],
          inputs: LM.clone(s), steps: r.steps, flags: r.flags
        };
      }, {
        bench: function () {
          var r = CALCS.serial.compute(s);
          return r.plan.steps.filter(function (st) { return st.transfer; }).map(function (st) {
            return {
              text: '#' + st.i + (st.sub ? '.' + st.sub : '') + ' · ' + LM.fmtL(st.transfer, 3) + ' \u00b5L + ' + LM.fmtL(st.diluent, 3) + ' \u00b5L',
              value: LM.fmtL(st.concShown, 4) + ' ' + UN.pretty(s.startU)
            };
          });
        },
        csv: function () {
          var r = CALCS.serial.compute(s);
          return [[t('pro.step'), t('ser.transfer') + ' uL', t('ser.diluent') + ' uL', t('u.conc') + ' ' + s.startU, t('ser.vehicle') + ' %']]
            .concat(r.plan.steps.map(function (st) {
              return [st.i + (st.sub ? '.' + st.sub : ''), st.transfer || '', st.diluent || '', st.concShown, st.vehiclePct || ''];
            }));
        }
      });
      var rr = CALCS.serial.compute(s);
      LM.history.log({
        module: 'calc', sub: 'serial', title: (s.name ? s.name + ' — ' : '') + t('calc.serial'),
        summary: LM.fmtL(LM.num(s.start)) + ' ' + UN.pretty(s.startU) + ' · 1:' + LM.fmtL(rr.plan.fold, 3) + ' \u00d7 ' + rr.plan.points,
        kpis: [{ k: t('u.final'), v: LM.fmtL(UN.fromBase(rr.last.conc, s.startU), 4) + ' ' + UN.pretty(s.startU) }],
        inputs: LM.clone(s), steps: rr.steps
      }, { auto: true });
    }
  };

  /* ================= 4. powders & reconstitution ==================== */
  CALCS.powder = {
    label: function () { return t('calc.powder'); },
    init: function () {
      return {
        name: '', mw: '', purity: 100, mode: 'mass',
        conc: 10, concU: 'mM', vol: 1, volU: 'mL',
        weighed: '', weighedU: 'mg', vial: '', vialU: 'mg',
        aliquots: 10, aliquotVol: 50, aliquotVolU: 'uL', solvent: 'DMSO'
      };
    },
    compute: function (s) {
      var mw = mwOf(s.name, LM.num(s.mw));
      var purity = LM.num(s.purity, 100) || 100;
      var steps = [], flags = [];
      var cb = concBase(LM.num(s.conc), s.concU, mw, densityOf(s.name));
      var V = NaN; try { V = UN.toBase(LM.num(s.vol), s.volU); } catch (e) { }
      var out = { mw: mw, mass: NaN, volFor: NaN, steps: steps, flags: flags };

      if (s.mode === 'mass') {
        if (isFinite(cb.massconc) && isFinite(V)) {
          out.mass = cb.massconc * V * (100 / purity);
          steps.push(t('pow.mass') + ' = C \u00d7 V' + (purity !== 100 ? ' / purezza' : '') + ' = ' +
            LM.fmtL(cb.massconc) + ' g/L \u00d7 ' + UN.showVol(V) +
            (purity !== 100 ? ' \u00f7 ' + LM.fmtL(purity) + '%' : '') + ' = <b>' + UN.showMass(out.mass) + '</b>');
          if (isFinite(mw) && UN.dim(s.concU) === 'molar') {
            steps.push('(' + LM.fmtL(cb.molar) + ' mol/L \u00d7 ' + LM.fmtL(mw) + ' g/mol = ' + LM.fmtL(cb.massconc) + ' g/L)');
          }
        } else if (UN.dim(s.concU) === 'molar' && !isFinite(mw)) {
          flags.push({ level: 'warn', text: t('u.needMw') });
        }
        if (isFinite(out.mass) && out.mass < 1e-6) {
          flags.push({
            level: 'warn',
            text: LM.lang === 'en' ? 'Mass below 1 mg: weigh more and dilute, or use a bigger volume.'
              : 'Massa sotto 1 mg: pesa di più e diluisci, oppure parti da un volume maggiore.'
          });
        }
      } else {
        // from the mass actually weighed (or the vial content) -> volume of solvent
        var gw = NaN;
        var src = s.mode === 'vial' ? { v: LM.num(s.vial), u: s.vialU } : { v: LM.num(s.weighed), u: s.weighedU };
        try { gw = UN.toBase(src.v, src.u); } catch (e) { }
        if (isFinite(gw) && isFinite(cb.massconc) && cb.massconc > 0) {
          out.volFor = gw * (purity / 100) / cb.massconc;
          steps.push(t('pow.volFor') + ' = m / C = ' + UN.showMass(gw) +
            (purity !== 100 ? ' \u00d7 ' + LM.fmtL(purity) + '%' : '') +
            ' / ' + LM.fmtL(cb.massconc) + ' g/L = <b>' + UN.showVol(out.volFor) + '</b>');
          flags = flags.concat(U.checks.volume(out.volFor * 1e6, t('pow.volFor')));
        } else if (UN.dim(s.concU) === 'molar' && !isFinite(mw)) {
          flags.push({ level: 'warn', text: t('u.needMw') });
        }
      }
      // aliquots
      var nA = LM.num(s.aliquots), vA = NaN;
      try { vA = UN.toBase(LM.num(s.aliquotVol), s.aliquotVolU); } catch (e) { }
      if (isFinite(nA) && isFinite(vA)) {
        out.aliquotTotal = nA * vA;
        var avail = s.mode === 'mass' ? UN.toBase(LM.num(s.vol), s.volU) : out.volFor;
        if (isFinite(avail) && out.aliquotTotal > avail * 1.0001) {
          flags.push({
            level: 'warn', text: LM.lang === 'en'
              ? 'Aliquots need ' + UN.showVol(out.aliquotTotal) + ' but only ' + UN.showVol(avail) + ' will be available.'
              : 'Le aliquote richiedono ' + UN.showVol(out.aliquotTotal) + ' ma ne avrai ' + UN.showVol(avail) + '.'
          });
        }
      }
      return out;
    },
    render: function (host, s) {
      host.innerHTML = datalist('dl-reagents') +
        U.card(t('calc.powder'),
          '<div class="grid g4">' +
          U.field({ label: t('ui.name'), id: 'p-name', value: s.name, attrs: ' list="dl-reagents"', ph: 'PMA' }) +
          U.field({ label: t('u.mw') + ' (g/mol)', id: 'p-mw', numeric: true, value: s.mw, ph: isFinite(mwOf(s.name, NaN)) ? LM.fmt(mwOf(s.name, NaN)) : '' }) +
          U.field({ label: t('u.purity') + ' (%)', id: 'p-purity', numeric: true, value: s.purity }) +
          U.field({ label: t('u.solvent'), id: 'p-solvent', value: s.solvent }) +
          '</div>' +
          U.field({
            label: t('dil.solveFor'), id: 'p-mode', type: 'select', value: s.mode,
            options: [{ v: 'mass', l: t('pow.mass') }, { v: 'vol', l: t('pow.volFor') + ' (' + t('pow.weighed').toLowerCase() + ')' },
            { v: 'vial', l: t('pow.volFor') + ' (' + t('pow.vialMass').toLowerCase() + ')' }]
          }) +
          '<div class="grid g3">' +
          U.vu({ label: t('pow.target'), id: 'p-conc', value: s.conc, unit: s.concU }) +
          (s.mode === 'mass' ? U.vu({ label: t('sol.finalVol'), id: 'p-vol', value: s.vol, unit: s.volU, units: UN.VOL })
            : s.mode === 'vial' ? U.vu({ label: t('pow.vialMass'), id: 'p-vial', value: s.vial, unit: s.vialU, units: UN.MASS })
              : U.vu({ label: t('pow.weighed'), id: 'p-weighed', value: s.weighed, unit: s.weighedU, units: UN.MASS })) +
          '</div>') +
        U.card(t('pow.aliquots'),
          '<div class="grid g2">' +
          U.field({ label: t('pow.aliquots'), id: 'p-aliquots', numeric: true, value: s.aliquots }) +
          U.vu({ label: t('pow.aliquotVol'), id: 'p-aliquotVol', value: s.aliquotVol, unit: s.aliquotVolU, units: UN.VOL }) +
          '</div>') +
        '<div id="p-out"></div>';

      var out = function () {
        var r = CALCS.powder.compute(s);
        var kp = [];
        if (s.mode === 'mass') kp.push({ k: t('pow.mass'), v: isFinite(r.mass) ? UN.autoMass(r.mass).v.toFixed(3) : '—', u: isFinite(r.mass) ? UN.pretty(UN.autoMass(r.mass).u) : '', hl: true });
        else kp.push({ k: t('pow.volFor'), v: isFinite(r.volFor) ? UN.autoVol(r.volFor).v.toFixed(3) : '—', u: isFinite(r.volFor) ? UN.pretty(UN.autoVol(r.volFor).u) : '', hl: true });
        if (isFinite(r.aliquotTotal)) kp.push({ k: t('pow.aliquots'), v: LM.fmtL(LM.num(s.aliquots)) + ' \u00d7 ' + LM.fmtL(LM.num(s.aliquotVol)) + ' ' + UN.pretty(s.aliquotVolU) });
        if (isFinite(r.mw)) kp.push({ k: t('u.mwShort'), v: LM.fmtL(r.mw), u: 'g/mol' });
        document.getElementById('p-out').innerHTML = U.card(t('des.worksheet'),
          U.kpis(kp) + U.flags(r.flags) + U.steps(r.steps) + U.actionBar({ bench: true }));
      };
      out();

      ['name', 'mw', 'purity', 'solvent', 'aliquots'].forEach(function (k) {
        var el = document.getElementById('p-' + k);
        if (el) el.addEventListener('input', LM.debounce(function () { s[k] = el.value; out(); }, 220));
      });
      [['conc', 'concU'], ['vol', 'volU'], ['weighed', 'weighedU'], ['vial', 'vialU'], ['aliquotVol', 'aliquotVolU']].forEach(function (pair) {
        var a = document.getElementById('p-' + pair[0]), b = document.getElementById('p-' + pair[0] + '-u');
        if (!a) return;
        var set = function () { s[pair[0]] = a.value; s[pair[1]] = b.value; out(); };
        a.addEventListener('input', LM.debounce(set, 200));
        b.addEventListener('change', set);
      });
      document.getElementById('p-mode').onchange = function () { s.mode = this.value; CALCS.powder.render(host, s); };
      wireActions(host, 'powder', function () {
        var r = CALCS.powder.compute(s);
        return {
          module: 'calc', sub: 'powder', title: (s.name ? s.name + ' — ' : '') + t('calc.powder'),
          summary: s.mode === 'mass' ? t('pow.mass') + ': ' + UN.showMass(r.mass) : t('pow.volFor') + ': ' + UN.showVol(r.volFor),
          kpis: s.mode === 'mass' ? [{ k: t('pow.mass'), v: UN.showMass(r.mass) }] : [{ k: t('pow.volFor'), v: UN.showVol(r.volFor) }],
          inputs: LM.clone(s), steps: r.steps, flags: r.flags
        };
      }, {
        bench: function () {
          var r = CALCS.powder.compute(s);
          var l = [];
          if (isFinite(r.mass)) l.push({ text: t('sol.weigh') + ' ' + (s.name || ''), value: UN.showMass(r.mass) });
          if (isFinite(r.volFor)) l.push({ text: (LM.lang === 'en' ? 'Dissolve in ' : 'Sciogli in ') + (s.solvent || ''), value: UN.showVol(r.volFor) });
          if (isFinite(r.aliquotTotal)) l.push({ text: t('pow.aliquots'), value: LM.fmtL(LM.num(s.aliquots)) + ' \u00d7 ' + LM.fmtL(LM.num(s.aliquotVol)) + ' ' + UN.pretty(s.aliquotVolU) });
          return l;
        }
      });
      var r0 = CALCS.powder.compute(s);
      LM.history.log({
        module: 'calc', sub: 'powder', title: (s.name ? s.name + ' — ' : '') + t('calc.powder'),
        summary: s.mode === 'mass' ? UN.showMass(r0.mass) + ' ' + (LM.lang === 'en' ? 'to weigh' : 'da pesare') : UN.showVol(r0.volFor),
        kpis: s.mode === 'mass' ? [{ k: t('pow.mass'), v: UN.showMass(r0.mass) }] : [{ k: t('pow.volFor'), v: UN.showVol(r0.volFor) }],
        inputs: LM.clone(s), steps: r0.steps
      }, { auto: true });
    }
  };

  /* ================= 5. cells ======================================= */
  CALCS.cells = {
    label: function () { return t('calc.cells'); },
    init: function () {
      var v = LM.store.list('vessels').filter(function (x) { return x.name === 'Multiwell 12'; })[0] || LM.store.list('vessels')[8];
      return {
        countMode: 'auto', conc: 1, concU: 'cells/mL', concExp: 6, viab: 95,
        counted: 120, squares: 4, chamber: 'burker', dilF: 2,
        vesselId: v ? v.id : '', wells: 12, densMode: 'well', perWell: 1, perWellExp: 5, perCm2: 2, perCm2Exp: 4,
        n0: 1, n0Exp: 5, n1: 4, n1Exp: 5, hours: 24,
        moi: 0.1, titer: 1, titerExp: 7, titerU: 'PFU/mL'
      };
    },
    concCellsPerML: function (s) {
      if (s.countMode === 'auto') return LM.num(s.conc) * Math.pow(10, LM.num(s.concExp, 0));
      var f = s.chamber === 'burker' ? 1e4 : 1e4; // large square volume 0.1 µL -> ×10^4
      return (LM.num(s.counted) / LM.num(s.squares)) * f * LM.num(s.dilF, 1);
    },
    compute: function (s) {
      var steps = [], flags = [];
      var conc = CALCS.cells.concCellsPerML(s);
      var viable = conc * (LM.num(s.viab, 100) / 100);
      if (s.countMode === 'chamber') {
        steps.push(t('cell.count') + ' = (' + LM.fmtL(LM.num(s.counted)) + ' / ' + LM.fmtL(LM.num(s.squares)) +
          ') \u00d7 10\u2074 \u00d7 ' + LM.fmtL(LM.num(s.dilF, 1)) + ' = <b>' + LM.fmtL(conc) + ' cellule/mL</b>');
        if (LM.num(s.counted) / LM.num(s.squares) < 10) flags.push({
          level: 'warn', text: LM.lang === 'en' ? 'Fewer than 10 cells per square: the count is unreliable.'
            : 'Meno di 10 cellule per quadrato: la conta è poco affidabile.'
        });
      }
      var vessel = LM.store.byId('vessels', s.vesselId) || LM.store.list('vessels')[0];
      var wells = LM.num(s.wells, 1);
      var perWell = s.densMode === 'well'
        ? LM.num(s.perWell) * Math.pow(10, LM.num(s.perWellExp, 0))
        : LM.num(s.perCm2) * Math.pow(10, LM.num(s.perCm2Exp, 0)) * (vessel ? vessel.area : 1);
      var totalCells = perWell * wells;
      var susMl = viable > 0 ? totalCells / viable : NaN;
      var workMl = vessel ? vessel.work * wells : NaN;
      var mediumMl = workMl - susMl;
      if (vessel && vessel.area > 0) {
        var dens = perWell / vessel.area;
        steps.push(t('cell.perCm2') + ' = ' + LM.fmtL(perWell) + ' / ' + LM.fmtL(vessel.area) + ' cm\u00b2 = <b>' + LM.fmtL(dens) + '</b>');
        if (dens > 1.5e5) flags.push({ level: 'warn', text: t('cell.confluence') });
      }
      if (isFinite(susMl)) {
        steps.push(t('cell.suspension') + ' = ' + LM.fmtL(totalCells) + ' / ' + LM.fmtL(viable) + ' cellule/mL = <b>' + UN.showVol(susMl / 1000) + '</b>');
        flags = flags.concat(U.checks.volume(susMl * 1000, t('cell.suspension')));
      }
      if (isFinite(mediumMl) && mediumMl < 0) flags.push({
        level: 'err', text: LM.lang === 'en' ? 'The suspension alone exceeds the working volume: concentrate the cells or use fewer wells.'
          : 'La sola sospensione supera il volume di lavoro: concentra le cellule o usa meno pozzetti.'
      });
      // doubling time
      var n0 = LM.num(s.n0) * Math.pow(10, LM.num(s.n0Exp, 0));
      var n1 = LM.num(s.n1) * Math.pow(10, LM.num(s.n1Exp, 0));
      var td = (n1 > 0 && n0 > 0 && n1 !== n0) ? M.doublingTime(n0, n1, LM.num(s.hours)) : NaN;
      // MOI
      var titer = LM.num(s.titer) * Math.pow(10, LM.num(s.titerExp, 0));
      var pfuNeeded = totalCells * LM.num(s.moi);
      var inocMl = titer > 0 ? pfuNeeded / titer : NaN;
      return {
        conc: conc, viable: viable, vessel: vessel, perWell: perWell, totalCells: totalCells,
        susMl: susMl, mediumMl: mediumMl, workMl: workMl, td: td, pfuNeeded: pfuNeeded, inocMl: inocMl,
        steps: steps, flags: flags
      };
    },
    render: function (host, s) {
      var vessels = LM.store.list('vessels').map(function (v) { return { v: v.id, l: v.name + ' · ' + LM.fmt(v.area) + ' cm\u00b2' }; });
      var expSel = function (id, value) {
        return '<select class="inp" id="' + id + '" style="max-width:88px">' +
          [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (e) {
            return '<option value="' + e + '"' + (String(e) === String(value) ? ' selected' : '') + '>\u00d710' + LM.sup(e) + '</option>';
          }).join('') + '</select>';
      };
      host.innerHTML =
        U.card(t('cell.count'),
          U.field({
            label: t('cell.mode.auto') + ' / ' + t('cell.mode.chamber'), id: 'c-mode', type: 'select', value: s.countMode,
            options: [{ v: 'auto', l: t('cell.mode.auto') }, { v: 'chamber', l: t('cell.mode.chamber') }]
          }) +
          (s.countMode === 'auto'
            ? '<div class="grid g3">' +
            '<label class="f"><span class="lb">' + esc(t('cell.conc')) + ' (cellule/mL)</span><span class="unitpair">' +
            '<input class="inp num" id="c-conc" inputmode="decimal" value="' + esc(s.conc) + '">' + expSel('c-concExp', s.concExp) + '</span></label>' +
            U.field({ label: t('cell.viab') + ' (%)', id: 'c-viab', numeric: true, value: s.viab }) + '</div>'
            : '<div class="grid g4">' +
            U.field({ label: t('cell.live'), id: 'c-counted', numeric: true, value: s.counted }) +
            U.field({ label: t('cell.squares'), id: 'c-squares', numeric: true, value: s.squares }) +
            U.field({ label: t('cell.dilFactor'), id: 'c-dilF', numeric: true, value: s.dilF, hint: 'Trypan 1:2 \u2192 2' }) +
            U.field({ label: t('cell.viab') + ' (%)', id: 'c-viab', numeric: true, value: s.viab }) + '</div>')) +
        U.card(t('cell.seed'),
          '<div class="grid g3">' +
          U.field({ label: t('des.vessel'), id: 'c-vessel', type: 'select', value: s.vesselId, options: vessels }) +
          U.field({ label: t('cell.wells'), id: 'c-wells', numeric: true, value: s.wells }) +
          U.field({
            label: t('cell.seedDensity'), id: 'c-densMode', type: 'select', value: s.densMode,
            options: [{ v: 'well', l: t('cell.perWell') }, { v: 'cm2', l: t('cell.perCm2') }]
          }) +
          '</div><div class="grid g2">' +
          (s.densMode === 'well'
            ? '<label class="f"><span class="lb">' + esc(t('cell.perWell')) + '</span><span class="unitpair">' +
            '<input class="inp num" id="c-perWell" inputmode="decimal" value="' + esc(s.perWell) + '">' + expSel('c-perWellExp', s.perWellExp) + '</span></label>'
            : '<label class="f"><span class="lb">' + esc(t('cell.perCm2')) + '</span><span class="unitpair">' +
            '<input class="inp num" id="c-perCm2" inputmode="decimal" value="' + esc(s.perCm2) + '">' + expSel('c-perCm2Exp', s.perCm2Exp) + '</span></label>') +
          '</div>') +
        '<div id="c-out"></div>' +
        '<div class="split">' +
        U.card(t('cell.doubling'),
          '<div class="grid g2">' +
          '<label class="f"><span class="lb">' + esc(t('cell.n0')) + '</span><span class="unitpair">' +
          '<input class="inp num" id="c-n0" inputmode="decimal" value="' + esc(s.n0) + '">' + expSel('c-n0Exp', s.n0Exp) + '</span></label>' +
          '<label class="f"><span class="lb">' + esc(t('cell.n1')) + '</span><span class="unitpair">' +
          '<input class="inp num" id="c-n1" inputmode="decimal" value="' + esc(s.n1) + '">' + expSel('c-n1Exp', s.n1Exp) + '</span></label>' +
          '</div>' + U.field({ label: t('cell.hours'), id: 'c-hours', numeric: true, value: s.hours }) +
          '<div id="c-td"></div>') +
        U.card(t('cell.moi'),
          U.field({ label: t('cell.moi'), id: 'c-moi', numeric: true, value: s.moi }) +
          '<label class="f"><span class="lb">' + esc(t('cell.titer')) + ' (PFU/mL)</span><span class="unitpair">' +
          '<input class="inp num" id="c-titer" inputmode="decimal" value="' + esc(s.titer) + '">' + expSel('c-titerExp', s.titerExp) + '</span></label>' +
          '<div id="c-moi-out"></div>') +
        '</div>';

      var out = function () {
        var r = CALCS.cells.compute(s);
        document.getElementById('c-out').innerHTML = U.card(t('des.worksheet'),
          U.kpis([
            { k: t('cell.conc'), v: LM.fmtL(r.conc), u: 'cell/mL' },
            { k: t('cell.live'), v: LM.fmtL(r.viable), u: 'cell/mL' },
            { k: t('ui.total'), v: LM.fmtL(r.totalCells), u: 'cell', hl: true },
            { k: t('cell.suspension'), v: isFinite(r.susMl) ? UN.autoVol(r.susMl / 1000).v.toFixed(2) : '—', u: isFinite(r.susMl) ? UN.pretty(UN.autoVol(r.susMl / 1000).u) : '', hl: true },
            { k: t('cell.medium'), v: isFinite(r.mediumMl) ? UN.autoVol(r.mediumMl / 1000).v.toFixed(2) : '—', u: isFinite(r.mediumMl) ? UN.pretty(UN.autoVol(r.mediumMl / 1000).u) : '' }
          ]) +
          (r.vessel ? '<div class="mini" style="margin-top:8px">' + esc(r.vessel.name) + ' · ' + esc(t('ves.area')) + ' ' + LM.fmtL(r.vessel.area) +
            ' cm² · ' + esc(t('ves.workVol')) + ' ' + LM.fmtL(r.vessel.work) + ' mL · ' + esc(t('cell.perWell')) + ' ' + LM.fmtL(r.perWell) + '</div>' : '') +
          U.flags(r.flags) + U.steps(r.steps) + U.actionBar({ bench: true }));
        document.getElementById('c-td').innerHTML = isFinite(r.td)
          ? U.kpis([{ k: t('cell.doubling'), v: LM.fmtL(r.td, 3), u: 'h', hl: true }]) : '';
        document.getElementById('c-moi-out').innerHTML = isFinite(r.inocMl)
          ? U.kpis([{ k: 'PFU', v: LM.fmtL(r.pfuNeeded) },
          { k: t('cell.inoculum'), v: UN.autoVol(r.inocMl / 1000).v.toFixed(2), u: UN.pretty(UN.autoVol(r.inocMl / 1000).u), hl: true }]) : '';
      };
      out();

      ['conc', 'concExp', 'viab', 'counted', 'squares', 'dilF', 'wells', 'perWell', 'perWellExp',
        'perCm2', 'perCm2Exp', 'n0', 'n0Exp', 'n1', 'n1Exp', 'hours', 'moi', 'titer', 'titerExp'].forEach(function (k) {
          var el = document.getElementById('c-' + k);
          if (!el) return;
          var set = function () { s[k] = el.value; out(); };
          el.addEventListener('input', LM.debounce(set, 200));
          el.addEventListener('change', set);
        });
      document.getElementById('c-vessel').onchange = function () { s.vesselId = this.value; out(); };
      document.getElementById('c-mode').onchange = function () { s.countMode = this.value; CALCS.cells.render(host, s); };
      document.getElementById('c-densMode').onchange = function () { s.densMode = this.value; CALCS.cells.render(host, s); };
      wireActions(host, 'cells', function () {
        var r = CALCS.cells.compute(s);
        return {
          module: 'calc', sub: 'cells', title: t('calc.cells') + (r.vessel ? ' — ' + r.vessel.name : ''),
          summary: LM.fmtL(r.perWell) + ' ' + t('cell.perWell').toLowerCase() + ' \u00d7 ' + LM.fmtL(LM.num(s.wells)) +
            ' = ' + LM.fmtL(r.totalCells) + ' · ' + UN.showVol(r.susMl / 1000),
          kpis: [{ k: t('cell.suspension'), v: UN.showVol(r.susMl / 1000) }, { k: t('cell.medium'), v: UN.showVol(r.mediumMl / 1000) }],
          inputs: LM.clone(s), steps: r.steps, flags: r.flags
        };
      }, {
        bench: function () {
          var r = CALCS.cells.compute(s);
          return [
            { text: t('cell.suspension'), value: UN.showVol(r.susMl / 1000) },
            { text: t('cell.medium'), value: UN.showVol(r.mediumMl / 1000) },
            { text: (LM.lang === 'en' ? 'Plate ' : 'Semina ') + LM.fmtL(LM.num(s.wells)) + ' \u00d7 ' + (r.vessel ? r.vessel.name : ''), value: LM.fmtL(r.perWell) }
          ];
        }
      });
      var r0 = CALCS.cells.compute(s);
      LM.history.log({
        module: 'calc', sub: 'cells', title: t('calc.cells') + (r0.vessel ? ' — ' + r0.vessel.name : ''),
        summary: LM.fmtL(r0.totalCells) + ' ' + (LM.lang === 'en' ? 'cells, ' : 'cellule, ') + UN.showVol(r0.susMl / 1000) + ' ' + (LM.lang === 'en' ? 'of suspension' : 'di sospensione'),
        kpis: [{ k: t('cell.suspension'), v: UN.showVol(r0.susMl / 1000) }],
        inputs: LM.clone(s), steps: r0.steps
      }, { auto: true });
    }
  };

  /* ================= 6. TCID50 / titration ========================== */
  CALCS.tcid = {
    label: function () { return t('calc.tcid'); },
    init: function () {
      return {
        method: 'sk', startLog: -1, stepLog: 1, reps: 4, inocVol: 100, inocVolU: 'uL',
        rows: [4, 4, 4, 2, 1, 0]
      };
    },
    compute: function (s) {
      var reps = LM.num(s.reps, 4), step = Math.abs(LM.num(s.stepLog, 1)) || 1;
      var start = LM.num(s.startLog, -1);
      var rows = s.rows.map(function (p, i) {
        return { logDil: start - i * step, pos: LM.clamp(LM.num(p, 0), 0, reps), n: reps };
      });
      var sk = M.spearmanKarber(rows, step), rm = M.reedMuench(rows, step);
      var chosen = s.method === 'rm' ? rm : sk;
      var steps = [], flags = [];
      var inocL = NaN; try { inocL = UN.toBase(LM.num(s.inocVol), s.inocVolU); } catch (e) { }
      var perMl = null, log10perML = null;
      if (chosen && isFinite(chosen.log10)) {
        // titre is TCID50 per inoculum volume -> convert to per mL
        var perInoc = Math.pow(10, -chosen.log10);
        perMl = perInoc * (1e-3 / inocL);
        log10perML = Math.log10(perMl);
        if (s.method === 'sk' && sk) {
          steps.push('log\u2081\u2080 TCID50 = x\u2080 + d/2 \u2212 d\u00b7\u03a3p = ' + LM.fmtL(sk.x0, 3) + ' + ' + LM.fmtL(sk.d / 2, 3) +
            ' \u2212 ' + LM.fmtL(sk.d, 3) + '\u00b7' + LM.fmtL(sk.sumP, 4) + ' = <b>' + LM.fmtL(sk.log10, 4) + '</b>');
        } else if (rm) {
          steps.push('Reed-Muench: PD = (' + LM.fmtL(rm.A, 3) + ' \u2212 50) / (' + LM.fmtL(rm.A, 3) + ' \u2212 ' + LM.fmtL(rm.B, 3) +
            ') = ' + LM.fmtL(rm.pd, 4) + ' \u2192 log\u2081\u2080 = ' + LM.fmtL(rm.dilAbove, 3) + ' \u2212 ' + LM.fmtL(rm.pd, 4) + '\u00b7' + LM.fmtL(rm.d, 2) +
            ' = <b>' + LM.fmtL(rm.log10, 4) + '</b>');
        }
        steps.push((LM.lang === 'en' ? 'per mL' : 'per mL') + ' = 10^' + LM.fmtL(-chosen.log10, 4) + ' / ' + UN.showVol(inocL) +
          ' = <b>10^' + LM.fmtL(log10perML, 4) + ' TCID50/mL</b>');
      }
      if (s.rows.every(function (p) { return LM.num(p, 0) >= reps; }))
        flags.push({ level: 'warn', text: LM.lang === 'en' ? 'All dilutions are 100% positive: the end point is beyond the plate. Dilute further.' : 'Tutte le diluizioni sono positive al 100%: l\'end point è oltre la piastra. Diluisci di più.' });
      if (s.rows.every(function (p) { return LM.num(p, 0) === 0; }))
        flags.push({ level: 'warn', text: LM.lang === 'en' ? 'No positive wells.' : 'Nessun pozzetto positivo.' });
      var other = s.method === 'rm' ? sk : rm;
      if (chosen && other && Math.abs(chosen.log10 - other.log10) > 0.5)
        flags.push({ level: 'info', text: (LM.lang === 'en' ? 'The two methods differ by ' : 'I due metodi differiscono di ') + LM.fmtL(Math.abs(chosen.log10 - other.log10), 2) + ' log.' });
      return { rows: rows, sk: sk, rm: rm, chosen: chosen, perMl: perMl, log10perML: log10perML, steps: steps, flags: flags, inocL: inocL };
    },
    render: function (host, s) {
      host.innerHTML = U.card(t('tcid.title'),
        '<div class="grid g4">' +
        U.field({
          label: t('tcid.method'), id: 'tc-method', type: 'select', value: s.method,
          options: [{ v: 'sk', l: t('tcid.sk') }, { v: 'rm', l: t('tcid.rm') }]
        }) +
        U.field({ label: t('tcid.dilStart'), id: 'tc-startLog', numeric: true, value: s.startLog, hint: '-1 = 10⁻¹' }) +
        U.field({ label: t('tcid.dilStep'), id: 'tc-stepLog', numeric: true, value: s.stepLog }) +
        U.field({ label: t('tcid.replicates'), id: 'tc-reps', numeric: true, value: s.reps }) +
        '</div>' +
        U.vu({ label: t('tcid.inocVol'), id: 'tc-inoc', value: s.inocVol, unit: s.inocVolU, units: UN.VOL }) +
        '<div class="tb-wrap"><table class="tb"><thead><tr><th>' + esc(LM.lang === 'en' ? 'Dilution' : 'Diluizione') +
        '</th><th class="n">' + esc(t('tcid.positives')) + '</th><th class="n">%</th><th></th></tr></thead><tbody id="tc-rows">' +
        s.rows.map(function (p, i) {
          var dil = LM.num(s.startLog, -1) - i * Math.abs(LM.num(s.stepLog, 1));
          return '<tr><td class="num">10' + LM.sup(LM.fmt(dil)) + '</td>' +
            '<td class="n" style="max-width:110px">' + txt(i, 'p', p, '0', true) + '</td>' +
            '<td class="n">' + LM.fmtL(LM.num(p, 0) / LM.num(s.reps, 4) * 100, 3) + '%</td>' +
            '<td><button class="btn sm ghost danger" data-tcrm="' + i + '">&times;</button></td></tr>';
        }).join('') +
        '</tbody><div class="tb-foot"><button class="btn sm" id="tc-add">' + esc(t('ui.add')) + '</button></div></table></div>') +
        '<div id="tc-out"></div>';

      var out = function () {
        var r = CALCS.tcid.compute(s);
        document.getElementById('tc-out').innerHTML = U.card(t('tcid.titer'),
          U.kpis([
            { k: 'log\u2081\u2080 TCID50/mL', v: isFinite(r.log10perML) ? LM.fmtL(r.log10perML, 4) : '—', hl: true },
            { k: 'TCID50/mL', v: isFinite(r.perMl) ? LM.fmt(r.perMl, 3) : '—' },
            { k: t('tcid.pfu') + '/mL', v: isFinite(r.perMl) ? LM.fmt(M.tcidToPfu(r.perMl), 3) : '—' },
            { k: t('tcid.sk'), v: r.sk ? LM.fmtL(r.sk.log10, 4) : '—' },
            { k: t('tcid.rm'), v: r.rm ? LM.fmtL(r.rm.log10, 4) : '—' }
          ]) +
          U.flag('info', esc(t('tcid.pfuNote'))) +
          U.flags(r.flags) + U.steps(r.steps) + U.actionBar({ print: true }));
      };
      out();

      bindRows(host, s.rows.map(function () { return {}; }), function () { });
      LM.on(host, '[data-k="p"]', 'input', function () {
        s.rows[Number(this.getAttribute('data-i'))] = this.value;
        out();
      });
      ['method', 'startLog', 'stepLog', 'reps'].forEach(function (k) {
        var el = document.getElementById('tc-' + k);
        var set = function () { s[k] = el.value; if (k === 'method') out(); else CALCS.tcid.render(host, s); };
        if (k === 'method') el.onchange = function () { s.method = el.value; out(); };
        else { el.addEventListener('change', set); }
      });
      var ia = document.getElementById('tc-inoc'), ib = document.getElementById('tc-inoc-u');
      var setI = function () { s.inocVol = ia.value; s.inocVolU = ib.value; out(); };
      ia.addEventListener('input', LM.debounce(setI, 200)); ib.addEventListener('change', setI);
      document.getElementById('tc-add').onclick = function () { s.rows.push(0); CALCS.tcid.render(host, s); };
      LM.on(host, '[data-tcrm]', 'click', function () {
        s.rows.splice(Number(this.getAttribute('data-tcrm')), 1);
        CALCS.tcid.render(host, s);
      });
      wireActions(host, 'tcid', function () {
        var r = CALCS.tcid.compute(s);
        return {
          module: 'calc', sub: 'tcid', title: t('tcid.title'),
          summary: '10^' + LM.fmtL(r.log10perML, 4) + ' TCID50/mL (' + (s.method === 'rm' ? t('tcid.rm') : t('tcid.sk')) + ')',
          kpis: [{ k: 'log TCID50/mL', v: LM.fmtL(r.log10perML, 4) }, { k: 'PFU/mL', v: LM.fmt(M.tcidToPfu(r.perMl), 3) }],
          inputs: LM.clone(s), steps: r.steps, flags: r.flags
        };
      });
      var r0 = CALCS.tcid.compute(s);
      LM.history.log({
        module: 'calc', sub: 'tcid', title: t('tcid.title'),
        summary: '10^' + LM.fmtL(r0.log10perML, 4) + ' TCID50/mL',
        kpis: [{ k: 'log TCID50/mL', v: LM.fmtL(r0.log10perML, 4) }],
        inputs: LM.clone(s), steps: r0.steps
      }, { auto: true });
    }
  };

  /* ================= 7. master mix ================================== */
  CALCS.mix = {
    label: function () { return t('calc.mix'); },
    init: function () {
      var tpl = LM.store.list('mixes')[1] || LM.store.list('mixes')[0];
      return {
        templateId: tpl ? tpl.id : '', name: tpl ? tpl.name : '', rxVol: tpl ? tpl.rxVol : 20,
        n: 24, excess: LM.store.cfg().excess, dead: 0,
        comps: tpl ? LM.clone(tpl.comps) : [{ name: '', per: '', unit: 'uL', isSample: false }]
      };
    },
    compute: function (s) {
      var n = LM.num(s.n, 1), exc = LM.num(s.excess, 0), dead = LM.num(s.dead, 0);
      var eff = n * (1 + exc / 100) + (dead ? dead / Math.max(LM.num(s.rxVol, 1), 1e-9) : 0);
      var steps = [], flags = [];
      var mixComps = s.comps.filter(function (c) { return !c.isSample; });
      var sampleComps = s.comps.filter(function (c) { return c.isSample; });
      var perRx = 0, total = 0;
      var rows = mixComps.map(function (c) {
        var p = LM.num(c.per, 0);
        var tot = p * eff;
        perRx += p; total += tot;
        return { name: c.name, per: p, tot: tot, unit: c.unit };
      });
      var samplePer = LM.sum(sampleComps.map(function (c) { return LM.num(c.per, 0); }));
      var rxVol = LM.num(s.rxVol, perRx + samplePer);
      var slack = rxVol - perRx - samplePer;
      steps.push((LM.lang === 'en' ? 'Reactions with excess' : 'Reazioni con eccesso') + ' = ' + LM.fmtL(n) + ' \u00d7 (1 + ' +
        LM.fmtL(exc) + '%)' + (dead ? ' + ' + (LM.lang === 'en' ? 'dead volume' : 'volume morto') : '') + ' = <b>' + LM.fmtL(eff, 4) + '</b>');
      rows.forEach(function (r) {
        steps.push(esc(r.name || '—') + ': ' + LM.fmtL(r.per, 4) + ' \u00b5L \u00d7 ' + LM.fmtL(eff, 4) + ' = <b>' + LM.fmtL(r.tot, 4) + ' \u00b5L</b>');
      });
      if (Math.abs(slack) > 1e-9) {
        if (slack < -1e-9) flags.push({
          level: 'err', text: LM.lang === 'en' ? 'Components exceed the reaction volume by ' + LM.fmtL(-slack, 3) + ' µL.'
            : 'I componenti superano il volume di reazione di ' + LM.fmtL(-slack, 3) + ' µL.'
        });
        else flags.push({
          level: 'info', text: (LM.lang === 'en' ? 'Add water to volume: ' : 'Acqua a volume: ') + LM.fmtL(slack, 3) + ' µL ' +
            (LM.lang === 'en' ? 'per reaction' : 'per reazione') + ' (' + LM.fmtL(slack * eff, 3) + ' µL ' + (LM.lang === 'en' ? 'in total' : 'in totale') + ').'
        });
      }
      rows.forEach(function (r) { flags = flags.concat(U.checks.volume(r.tot, r.name)); });
      return {
        rows: rows, eff: eff, perRx: perRx, total: total, samplePer: samplePer, rxVol: rxVol,
        slack: slack, steps: steps, flags: flags, sampleComps: sampleComps
      };
    },
    render: function (host, s) {
      var tpls = [{ v: '', l: '—' }].concat(LM.store.list('mixes').map(function (m) { return { v: m.id, l: m.name }; }));
      host.innerHTML = U.card(t('calc.mix'),
        '<div class="grid g4">' +
        U.field({ label: t('mix.template'), id: 'm-tpl', type: 'select', value: s.templateId, options: tpls }) +
        U.field({ label: t('mix.reactions'), id: 'm-n', numeric: true, value: s.n }) +
        U.field({ label: t('set.excess') + ' (%)', id: 'm-excess', numeric: true, value: s.excess, hint: t('ui.useDefault') + ': ' + LM.store.cfg().excess + '%' }) +
        U.field({ label: t('mix.rxVol') + ' (µL)', id: 'm-rxVol', numeric: true, value: s.rxVol }) +
        '</div>' +
        '<div class="tb-wrap"><table class="tb"><thead><tr><th>' + esc(t('mix.components')) + '</th>' +
        '<th class="n">' + esc(t('mix.perRx')) + ' (µL)</th><th>' + esc(t('q.sample')) + '</th><th></th></tr></thead><tbody>' +
        s.comps.map(function (c, i) {
          return '<tr><td>' + txt(i, 'name', c.name, 'Master mix 2X') + '</td>' +
            '<td class="n" style="max-width:120px">' + txt(i, 'per', c.per, '5', true) + '</td>' +
            '<td><input type="checkbox" data-i="' + i + '" data-chk="isSample"' + (c.isSample ? ' checked' : '') + '></td>' +
            '<td><button class="btn sm ghost danger" data-mrm="' + i + '">&times;</button></td></tr>';
        }).join('') +
        '</tbody></table><div class="tb-foot"><button class="btn sm" id="m-add">' + esc(t('ui.add')) + '</button>' +
        '<button class="btn sm ghost" id="m-savetpl">' + esc(t('ui.save')) + ' ' + esc(t('mix.template').toLowerCase()) + '</button></div></div>') +
        '<div id="m-out"></div>';

      var out = function () {
        var r = CALCS.mix.compute(s);
        document.getElementById('m-out').innerHTML = U.card(t('mix.checklist'),
          U.kpis([
            { k: t('mix.reactions'), v: LM.fmtL(LM.num(s.n)), u: '\u00d7' },
            { k: LM.lang === 'en' ? 'Effective' : 'Effettive', v: LM.fmtL(r.eff, 4), hl: true },
            { k: t('mix.perRx'), v: LM.fmtL(r.perRx, 4), u: '\u00b5L' },
            { k: t('ui.total') + ' mix', v: LM.fmtL(r.total, 4), u: '\u00b5L', hl: true }
          ]) +
          U.table({
            cols: [t('mix.components'), { l: t('mix.perRx'), n: true }, { l: t('mix.forAll'), n: true }, ''],
            rows: r.rows.map(function (x) {
              return ['<label class="row tight" style="gap:6px"><input type="checkbox" class="mix-chk"> <span>' + esc(x.name || '—') + '</span></label>',
              LM.fmtL(x.per, 4), '<b>' + LM.fmtL(x.tot, 4) + '</b>',
              '<span class="mini">' + esc(U.pipHint(x.tot)) + '</span>'];
            }).concat(r.sampleComps.map(function (c) {
              return ['<em>' + esc(c.name || t('q.sample')) + '</em>', LM.fmtL(LM.num(c.per), 4),
                '<span class="mini">' + esc(LM.lang === 'en' ? 'per tube' : 'nel singolo tubo') + '</span>', ''];
            }))
          }) +
          U.flags(r.flags) + U.steps(r.steps) + U.actionBar({ bench: true, print: true, csv: true }));
      };
      out();

      bindRows(host, s.comps, out);
      LM.on(host, '[data-chk]', 'change', function () {
        s.comps[Number(this.getAttribute('data-i'))].isSample = this.checked;
        out();
      });
      ['n', 'excess', 'rxVol'].forEach(function (k) {
        var el = document.getElementById('m-' + k);
        el.addEventListener('input', LM.debounce(function () { s[k] = el.value; out(); }, 200));
      });
      document.getElementById('m-tpl').onchange = function () {
        var m = LM.store.byId('mixes', this.value);
        if (m) { s.templateId = m.id; s.name = m.name; s.rxVol = m.rxVol; s.comps = LM.clone(m.comps); }
        CALCS.mix.render(host, s);
      };
      document.getElementById('m-add').onclick = function () {
        s.comps.push({ name: '', per: '', unit: 'uL', isSample: false });
        CALCS.mix.render(host, s);
      };
      LM.on(host, '[data-mrm]', 'click', function () {
        s.comps.splice(Number(this.getAttribute('data-mrm')), 1);
        CALCS.mix.render(host, s);
      });
      document.getElementById('m-savetpl').onclick = function () {
        U.sheet(t('ui.save'), U.field({ label: t('ui.name'), id: 'mt-name', value: s.name || '' }),
          '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button>' +
          '<button class="btn primary" id="mt-ok">' + esc(t('ui.save')) + '</button>');
        document.getElementById('mt-ok').onclick = function () {
          LM.store.upsert('mixes', {
            id: LM.uid('mx'), name: document.getElementById('mt-name').value || t('ui.untitled'),
            rxVol: LM.num(s.rxVol), solvent: 'H2O', comps: LM.clone(s.comps), scope: 'me'
          });
          U.closeSheet(); U.toast(t('ui.saved')); CALCS.mix.render(host, s);
        };
      };
      wireActions(host, 'mix', function () {
        var r = CALCS.mix.compute(s);
        return {
          module: 'calc', sub: 'mix', title: (s.name || t('calc.mix')),
          summary: LM.fmtL(LM.num(s.n)) + ' \u00d7 ' + LM.fmtL(r.rxVol) + ' \u00b5L + ' + LM.fmtL(LM.num(s.excess)) + '% \u2192 ' + LM.fmtL(r.total, 4) + ' \u00b5L',
          kpis: [{ k: t('ui.total') + ' mix', v: LM.fmtL(r.total, 4) + ' \u00b5L' }],
          inputs: LM.clone(s), steps: r.steps, flags: r.flags
        };
      }, {
        bench: function () {
          var r = CALCS.mix.compute(s);
          return r.rows.map(function (x) { return { text: x.name || '—', value: LM.fmtL(x.tot, 4) + ' \u00b5L' }; });
        },
        csv: function () {
          var r = CALCS.mix.compute(s);
          return [[t('mix.components'), t('mix.perRx'), t('mix.forAll')]].concat(
            r.rows.map(function (x) { return [x.name, x.per, x.tot]; }));
        }
      });
      var r0 = CALCS.mix.compute(s);
      LM.history.log({
        module: 'calc', sub: 'mix', title: (s.name || t('calc.mix')),
        summary: LM.fmtL(LM.num(s.n)) + ' \u00d7 ' + LM.fmtL(r0.rxVol) + ' \u00b5L \u2192 ' + LM.fmtL(r0.total, 4) + ' \u00b5L',
        kpis: [{ k: t('ui.total') + ' mix', v: LM.fmtL(r0.total, 4) + ' \u00b5L' }],
        inputs: LM.clone(s), steps: r0.steps
      }, { auto: true });
    }
  };

  /* ================= module shell =================================== */
  var ORDER = ['solution', 'dilution', 'serial', 'powder', 'cells', 'tcid', 'mix'];
  LM.mod({
    id: 'calc',
    render: function (view, c) {
      var sub = c.sub && CALCS[c.sub] ? c.sub : 'solution';
      var S = W();
      var restored = LM.history.takeRestore('calc', sub);
      if (restored) S[sub] = restored;
      if (!S[sub]) S[sub] = CALCS[sub].init();
      LM.store.save();
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('calc.title')) + '</h1><p>' + esc(t('calc.sub')) + '</p></div></div>' +
        U.tabs(ORDER.map(function (k) { return { id: k, label: CALCS[k].label() }; }), sub, '#/calc/') +
        '<div id="calc-host"></div>';
      CALCS[sub].render(document.getElementById('calc-host'), S[sub]);
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
