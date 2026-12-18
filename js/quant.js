/* quant.js — raw values in, volumes to pipette out. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, M = LM.math, UN = LM.units, t = LM.t, esc = LM.esc;
  var Q = LM.quant = {};
  function QW() {
    var st = LM.store.get();
    st.work = st.work || {};
    st.work.quant = st.work.quant || {};
    return st.work.quant;
  }
  var TABS = {};

  function host() { return document.getElementById('q-host'); }
  function freshHost() {
    var old = host();
    var h = old.cloneNode(false);
    old.parentNode.replaceChild(h, old);
    return h;
  }
  function pasteBox(id, ph, value) {
    return U.field({ id: id, type: 'textarea', value: value || '', ph: ph });
  }

  /* ================= 1. RNA/DNA -> reverse transcription ============ */
  TABS.rt = {
    label: function () { return t('q.rt'); },
    init: function () {
      return {
        paste: 'Campione 1\t850\t2.05\t2.10\nCampione 2\t1200\t2.02\t2.20\nCampione 3\t95\t1.78\t1.60',
        targetNg: 1000, finalUL: 12.5, rxVol: 20, kind: 'RNA', maxSampleUL: 12.5, mixId: ''
      };
    },
    parse: function (s) {
      return LM.parseTable(s.paste).map(function (cells, i) {
        var name = cells[0];
        var nums = cells.slice(1).map(LM.num);
        if (isFinite(LM.num(name))) { nums = cells.map(LM.num); name = (LM.lang === 'en' ? 'Sample ' : 'Campione ') + (i + 1); }
        return { name: name, conc: nums[0], r280: nums[1], r230: nums[2] };
      }).filter(function (r) { return isFinite(r.conc); });
    },
    compute: function (s) {
      var rows = TABS.rt.parse(s), flags = [], steps = [];
      var target = LM.num(s.targetNg), maxUL = LM.num(s.maxSampleUL, LM.num(s.finalUL));
      var minV = LM.store.minVol();
      var out = rows.map(function (r) {
        var vol = isFinite(r.conc) && r.conc > 0 ? target / r.conc : NaN;
        var water = LM.num(s.finalUL) - vol;
        var o = { name: r.name, conc: r.conc, r280: r.r280, r230: r.r230, vol: vol, water: water, warn: [] };
        if (isFinite(vol) && vol > maxUL) {
          o.warn.push(t('q.tooDilute'));
          o.maxNg = r.conc * maxUL;
        }
        if (isFinite(vol) && vol < minV) o.warn.push(t('chk.minVol', { v: LM.fmtL(minV) + ' µL' }));
        var lo280 = s.kind === 'RNA' ? 1.9 : 1.7, hi280 = s.kind === 'RNA' ? 2.2 : 2.0;
        if (isFinite(r.r280) && (r.r280 < lo280 || r.r280 > hi280)) o.warn.push('260/280 = ' + LM.fmtL(r.r280, 3));
        if (isFinite(r.r230) && r.r230 < 1.8) o.warn.push('260/230 = ' + LM.fmtL(r.r230, 3));
        return o;
      });
      out.forEach(function (o) {
        if (o.warn.length) flags.push({ level: 'warn', text: o.name + ': ' + o.warn.join(' · ') });
        if (isFinite(o.vol)) steps.push(esc(o.name) + ': ' + LM.fmtL(target) + ' ng / ' + LM.fmtL(o.conc) + ' ng/\u00b5L = <b>' +
          LM.fmtL(o.vol, 4) + ' \u00b5L</b> + ' + LM.fmtL(o.water, 4) + ' \u00b5L H\u2082O');
      });
      var mix = LM.store.byId('mixes', s.mixId) || LM.store.byName('mixes', 'RT (retrotrascrizione) 20 µL');
      var n = out.length;
      var mixRows = mix ? mix.comps.filter(function (c) { return !c.isSample; }).map(function (c) {
        var per = LM.num(c.per, 0);
        var eff = n * (1 + LM.store.cfg().excess / 100);
        return { name: c.name, per: per, tot: per * eff };
      }) : [];
      return { rows: out, flags: flags, steps: steps, mix: mix, mixRows: mixRows, n: n };
    },
    render: function (h, s) {
      h.innerHTML = U.card(t('q.rt'),
        '<div class="grid g4">' +
        U.field({ label: LM.lang === 'en' ? 'Nucleic acid' : 'Acido nucleico', id: 'rt-kind', type: 'select', value: s.kind, options: ['RNA', 'DNA'] }) +
        U.field({ label: t('q.target') + ' (ng)', id: 'rt-targetNg', numeric: true, value: s.targetNg }) +
        U.field({ label: t('q.volFinal') + ' (µL)', id: 'rt-finalUL', numeric: true, value: s.finalUL, hint: LM.lang === 'en' ? 'sample + water' : 'campione + acqua' }) +
        U.field({ label: LM.lang === 'en' ? 'Max sample volume (µL)' : 'Volume massimo di campione (µL)', id: 'rt-maxSampleUL', numeric: true, value: s.maxSampleUL }) +
        '</div>' +
        pasteBox('rt-paste', LM.lang === 'en' ? 'Name\tng/µL\t260/280\t260/230' : 'Nome\tng/µL\t260/280\t260/230', s.paste) +
        '<div class="hint">' + esc(LM.lang === 'en' ? 'One sample per line: name, concentration, and optionally the two ratios.' : 'Un campione per riga: nome, concentrazione e, se vuoi, i due rapporti.') + '</div>') +
        '<div id="rt-out"></div>';
      var out = function () {
        var r = TABS.rt.compute(s);
        document.getElementById('rt-out').innerHTML = U.card(t('des.worksheet'),
          U.kpis([
            { k: t('q.samples'), v: String(r.n), hl: true },
            { k: t('q.target'), v: LM.fmtL(LM.num(s.targetNg)), u: 'ng' },
            { k: t('q.volFinal'), v: LM.fmtL(LM.num(s.finalUL)), u: '\u00b5L' }
          ]) +
          U.table({
            cols: [t('q.sample'), { l: 'ng/\u00b5L', n: true }, { l: t('q.volSample') + ' (\u00b5L)', n: true },
            { l: t('q.volWater') + ' (\u00b5L)', n: true }, { l: '260/280', n: true }, { l: '260/230', n: true }, ''],
            rows: r.rows.map(function (o) {
              return [esc(o.name), LM.fmtL(o.conc, 5), '<b>' + LM.fmtL(o.vol, 4) + '</b>', LM.fmtL(o.water, 4),
              isFinite(o.r280) ? LM.fmtL(o.r280, 3) : '—', isFinite(o.r230) ? LM.fmtL(o.r230, 3) : '—',
              o.warn.length ? '<span class="tag" style="background:var(--amber-soft);color:var(--amber)">!</span>' : ''];
            })
          }) +
          (r.mixRows.length ? '<h3 style="margin:14px 0 6px">' + esc(t('mix.components')) + ' — ' + esc(r.mix.name) + '</h3>' +
            U.table({
              cols: [t('mix.components'), { l: t('mix.perRx'), n: true }, { l: t('mix.forAll') + ' (' + r.n + ' + ' + LM.store.cfg().excess + '%)', n: true }],
              rows: r.mixRows.map(function (x) { return [esc(x.name), LM.fmtL(x.per, 4), '<b>' + LM.fmtL(x.tot, 4) + '</b>']; })
            }) : '') +
          U.flags(r.flags) + U.steps(r.steps) + U.actionBar({ bench: true, print: true, csv: true }));
      };
      out();
      ['kind', 'targetNg', 'finalUL', 'maxSampleUL', 'paste'].forEach(function (k) {
        var el = document.getElementById('rt-' + k);
        var set = function () { s[k] = el.value; out(); };
        el.addEventListener('input', LM.debounce(set, 300));
        el.addEventListener('change', set);
      });
      LM.calc.wireActions(h, 'q-rt', function () {
        var r = TABS.rt.compute(s);
        return {
          module: 'quant', sub: 'rt', title: t('q.rt'),
          summary: r.n + ' ' + t('q.samples').toLowerCase() + ' \u00b7 ' + LM.fmtL(LM.num(s.targetNg)) + ' ng ' + (LM.lang === 'en' ? 'each' : 'ciascuno'),
          kpis: [{ k: t('q.samples'), v: String(r.n) }], inputs: LM.clone(s), steps: r.steps, flags: r.flags
        };
      }, {
        bench: function () {
          var r = TABS.rt.compute(s);
          return r.rows.map(function (o) { return { text: o.name, value: LM.fmtL(o.vol, 3) + ' \u00b5L + ' + LM.fmtL(o.water, 3) + ' \u00b5L H\u2082O' }; });
        },
        csv: function () {
          var r = TABS.rt.compute(s);
          return [[t('q.sample'), 'ng/uL', t('q.volSample'), t('q.volWater'), '260/280', '260/230']].concat(
            r.rows.map(function (o) { return [o.name, o.conc, LM.round(o.vol, 3), LM.round(o.water, 3), o.r280 || '', o.r230 || '']; }));
        }
      });
      var r0 = TABS.rt.compute(s);
      LM.history.log({
        module: 'quant', sub: 'rt', title: t('q.rt'),
        summary: r0.n + ' ' + t('q.samples').toLowerCase() + ' \u00b7 ' + LM.fmtL(LM.num(s.targetNg)) + ' ng',
        kpis: [{ k: t('q.samples'), v: String(r0.n) }], inputs: LM.clone(s), steps: r0.steps
      }, { auto: true });
    }
  };

  /* ================= 2. standard curve (BCA / Bradford / ELISA) ===== */
  function curveTab(key, opts) {
    return {
      label: function () { return t(opts.labelKey); },
      init: function () {
        return {
          std: opts.defaultStd, samples: opts.defaultSamples,
          fit: opts.defaultFit, blank: '', subBlank: true, dilution: 1, unit: opts.unit,
          weighted: key === 'elisa'
        };
      },
      compute: function (s) {
        var stdRows = LM.parseTable(s.std).map(function (c) { return { x: LM.num(c[0]), y: LM.num(c[1]), reps: c.slice(1).map(LM.num).filter(isFinite) }; })
          .filter(function (r) { return isFinite(r.x) && isFinite(r.y); });
        // average replicate columns
        stdRows.forEach(function (r) { if (r.reps.length > 1) { r.y = M.mean(r.reps); r.cv = M.cv(r.reps); } });
        var blank = LM.num(s.blank);
        if (!isFinite(blank) && s.subBlank) {
          var zero = stdRows.filter(function (r) { return r.x === 0; })[0];
          if (zero) blank = zero.y;
        }
        var sub = (s.subBlank && isFinite(blank)) ? blank : 0;
        var xs = stdRows.map(function (r) { return r.x; });
        var ys = stdRows.map(function (r) { return r.y - sub; });
        var fit = null, flags = [], steps = [];
        var usable = stdRows.filter(function (r, i) { return (s.fit === '4pl' || s.fit === '5pl') ? r.x > 0 : true; });
        if (stdRows.length >= (s.fit === '4pl' ? 4 : (s.fit === '5pl' ? 5 : 2))) {
          if (s.fit === '4pl' || s.fit === '5pl') {
            var px = [], py = [];
            stdRows.forEach(function (r, i) { if (r.x > 0) { px.push(r.x); py.push(ys[i]); } });
            fit = M.fitAuto(px, py, s.fit, { weighted: s.weighted });
          } else fit = M.fitAuto(xs, ys, s.fit === 'quad' ? 'quad' : 'lin');
        }
        var samples = LM.parseTable(s.samples).map(function (c, i) {
          var name = c[0];
          var nums = c.slice(1).map(LM.num).filter(isFinite);
          if (isFinite(LM.num(name)) && nums.length === 0) { nums = [LM.num(name)]; name = (LM.lang === 'en' ? 'Sample ' : 'Campione ') + (i + 1); }
          var a = nums.length > 1 ? M.mean(nums) : nums[0];
          return { name: name, a: a, reps: nums, cv: nums.length > 1 ? M.cv(nums) : NaN };
        }).filter(function (r) { return isFinite(r.a); });
        var dil = LM.num(s.dilution, 1) || 1;
        var xmin = xs.length ? Math.min.apply(null, xs.filter(function (x) { return x > 0; }).concat([Infinity])) : NaN;
        var xmax = xs.length ? Math.max.apply(null, xs) : NaN;
        samples.forEach(function (o) {
          var corr = o.a - sub;
          o.corr = corr;
          o.conc = fit ? fit.inv(corr) : NaN;
          o.concDil = o.conc * dil;
          o.out = '';
          if (fit) {
            var lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys);
            if (corr > hi) o.out = t('q.uloq');
            else if (corr < lo) o.out = t('q.lloq');
            else if (isFinite(o.conc) && isFinite(xmax) && o.conc > xmax) o.out = t('q.outOfCurve');
            else if (isFinite(o.conc) && isFinite(xmin) && o.conc < xmin && o.conc >= 0) o.out = t('q.lloq');
          }
          if (isFinite(o.cv) && o.cv > 15) o.cvWarn = true;
        });
        var nOut = samples.filter(function (o) { return o.out; }).length;
        if (nOut) flags.push({ level: 'warn', text: t('chk.outCurve', { n: nOut }) });
        samples.filter(function (o) { return o.cvWarn; }).forEach(function (o) {
          flags.push({ level: 'warn', text: o.name + ': CV ' + LM.fmtL(o.cv, 3) + '%' });
        });
        if (fit) {
          steps.push(t('q.fit') + ' ' + s.fit.toUpperCase() + ': <b class="eq">' + esc(fit.eq()) + '</b> · R\u00b2 = ' + LM.fmtL(fit.r2, 5));
          if (fit.r2 < 0.98) flags.push({ level: 'warn', text: 'R\u00b2 = ' + LM.fmtL(fit.r2, 4) });
          if (isFinite(sub) && sub !== 0) steps.push(t('q.subtractBlank') + ': ' + LM.fmtL(sub, 4));
          samples.slice(0, 12).forEach(function (o) {
            steps.push(esc(o.name) + ': A = ' + LM.fmtL(o.a, 4) + (sub ? ' \u2212 ' + LM.fmtL(sub, 4) : '') +
              ' \u2192 <b>' + LM.fmtL(o.concDil, 4) + ' ' + esc(s.unit) + '</b>' + (dil !== 1 ? ' (\u00d7' + LM.fmtL(dil) + ')' : ''));
          });
        }
        // recovery of the standards themselves
        var recovery = stdRows.map(function (r, i) {
          var back = fit ? fit.inv(ys[i]) : NaN;
          return { x: r.x, y: ys[i], back: back, rec: r.x > 0 && isFinite(back) ? back / r.x * 100 : NaN, cv: r.cv };
        });
        return { stdRows: stdRows, ys: ys, fit: fit, samples: samples, flags: flags, steps: steps, sub: sub, recovery: recovery, dil: dil };
      },
      render: function (h, s) {
        h.innerHTML = U.card(t(opts.labelKey),
          '<div class="grid g4">' +
          U.field({
            label: t('q.fit'), id: key + '-fit', type: 'select', value: s.fit,
            options: [{ v: 'lin', l: t('q.fit.lin') }, { v: 'quad', l: t('q.fit.quad') }, { v: '4pl', l: t('q.fit.4pl') }, { v: '5pl', l: t('q.fit.5pl') }]
          }) +
          U.field({ label: t('q.blank'), id: key + '-blank', numeric: true, value: s.blank, hint: LM.lang === 'en' ? 'empty = use the zero standard' : 'vuoto = usa lo standard zero' }) +
          U.field({ label: t('q.dilutionApplied'), id: key + '-dilution', numeric: true, value: s.dilution }) +
          U.field({ label: LM.lang === 'en' ? 'Unit' : 'Unità', id: key + '-unit', value: s.unit }) +
          '</div>' +
          '<div class="grid g2">' +
          '<div><div class="lb" style="font-size:.73rem;color:var(--muted);margin-bottom:3px">' + esc(t('q.standards')) + '</div>' +
          pasteBox(key + '-std', LM.lang === 'en' ? 'conc\tA1\tA2' : 'conc\tA1\tA2', s.std) + '</div>' +
          '<div><div class="lb" style="font-size:.73rem;color:var(--muted);margin-bottom:3px">' + esc(t('q.samples')) + '</div>' +
          pasteBox(key + '-samples', LM.lang === 'en' ? 'name\tA1\tA2' : 'nome\tA1\tA2', s.samples) + '</div>' +
          '</div>') +
          '<div id="' + key + '-out"></div>';
        var out = function () {
          var r = TABS[key].compute(s);
          var pts = r.stdRows.map(function (x, i) { return { x: x.x, y: r.ys[i] }; })
            .concat(r.samples.filter(function (o) { return isFinite(o.conc) && o.conc > 0; })
              .map(function (o) { return { x: o.conc, y: o.corr, kind: o.out ? 'bad' : 'sample' }; }));
          var logScale = (s.fit === '4pl' || s.fit === '5pl');
          document.getElementById(key + '-out').innerHTML =
            U.card(t('q.curve'),
              U.kpis([
                { k: t('q.r2'), v: r.fit ? LM.fmtL(r.fit.r2, 5) : '—', hl: true },
                { k: t('q.fit'), v: s.fit.toUpperCase() },
                { k: t('q.standards'), v: String(r.stdRows.length) },
                { k: t('q.samples'), v: String(r.samples.length) }
              ].concat(r.fit && r.fit.c ? [{ k: 'EC50', v: LM.fmtL(r.fit.c, 4) }] : [])) +
              (r.fit ? U.chart.xy({ points: pts, curve: r.fit.f, xlog: logScale, xlabel: s.unit + (logScale ? ' (log)' : '') }) : '') +
              (r.fit ? '<div class="mini num" style="text-align:center">' + esc(r.fit.eq()) + '</div>' : U.empty(t('ui.noresults')))) +
            U.card(t('q.samples'),
              U.table({
                cols: [t('q.sample'), { l: t('q.absorbance'), n: true }, { l: t('q.conc') + ' (' + s.unit + ')', n: true },
                { l: 'CV', n: true }, ''],
                rows: r.samples.map(function (o) {
                  return [esc(o.name), LM.fmtL(o.a, 5), '<b>' + LM.fmtL(o.concDil, 5) + '</b>',
                  isFinite(o.cv) ? LM.fmtL(o.cv, 3) + '%' : '—',
                  o.out ? '<span class="tag" style="background:var(--amber-soft);color:var(--amber)">' + esc(o.out) + '</span>' : ''];
                })
              }) +
              (r.samples.length ? U.kpis([
                { k: LM.lang === 'en' ? 'Mean' : 'Media', v: LM.fmtL(M.mean(r.samples.map(function (o) { return o.concDil; })), 5), u: s.unit },
                { k: 'SD', v: LM.fmtL(M.sd(r.samples.map(function (o) { return o.concDil; })), 4) }
              ]) : '') +
              U.flags(r.flags) + U.steps(r.steps) + U.actionBar({ print: true, csv: true })) +
            U.card(t('q.recovery'),
              U.table({
                cols: [{ l: t('q.conc'), n: true }, { l: t('q.absorbance'), n: true }, { l: LM.lang === 'en' ? 'Back-calculated' : 'Retrocalcolato', n: true }, { l: '%', n: true }, { l: 'CV', n: true }],
                rows: r.recovery.map(function (x) {
                  return [LM.fmtL(x.x, 5), LM.fmtL(x.y, 5), isFinite(x.back) ? LM.fmtL(x.back, 5) : '—',
                  isFinite(x.rec) ? LM.fmtL(x.rec, 4) + '%' : '—', isFinite(x.cv) ? LM.fmtL(x.cv, 3) + '%' : '—'];
                })
              }));
        };
        out();
        ['fit', 'blank', 'dilution', 'unit', 'std', 'samples'].forEach(function (k) {
          var el = document.getElementById(key + '-' + k);
          var set = function () { s[k] = el.value; out(); };
          el.addEventListener('input', LM.debounce(set, 350));
          el.addEventListener('change', set);
        });
        LM.calc.wireActions(h, 'q-' + key, function () {
          var r = TABS[key].compute(s);
          return {
            module: 'quant', sub: key, title: t(opts.labelKey),
            summary: r.samples.length + ' ' + t('q.samples').toLowerCase() + ' \u00b7 ' + s.fit.toUpperCase() +
              (r.fit ? ' \u00b7 R\u00b2 ' + LM.fmtL(r.fit.r2, 4) : ''),
            kpis: [{ k: t('q.r2'), v: r.fit ? LM.fmtL(r.fit.r2, 5) : '—' }].concat(
              r.samples.slice(0, 3).map(function (o) { return { k: o.name, v: LM.fmtL(o.concDil, 4), u: s.unit }; })),
            inputs: LM.clone(s), steps: r.steps, flags: r.flags
          };
        }, {
          csv: function () {
            var r = TABS[key].compute(s);
            return [[t('q.sample'), t('q.absorbance'), t('q.conc') + ' ' + s.unit, 'CV %', '']].concat(
              r.samples.map(function (o) { return [o.name, o.a, LM.round(o.concDil, 5), isFinite(o.cv) ? LM.round(o.cv, 2) : '', o.out]; }));
          }
        });
        var r0 = TABS[key].compute(s);
        LM.history.log({
          module: 'quant', sub: key, title: t(opts.labelKey),
          summary: r0.samples.length + ' ' + t('q.samples').toLowerCase() + (r0.fit ? ' \u00b7 R\u00b2 ' + LM.fmtL(r0.fit.r2, 4) : ''),
          kpis: [{ k: t('q.r2'), v: r0.fit ? LM.fmtL(r0.fit.r2, 5) : '—' }],
          inputs: LM.clone(s), steps: r0.steps
        }, { auto: true });
      }
    };
  }
  TABS.prot = curveTab('prot', {
    labelKey: 'q.prot', unit: 'µg/mL', defaultFit: 'lin',
    defaultStd: '0\t0.071\t0.069\n25\t0.158\t0.161\n125\t0.452\t0.447\n250\t0.812\t0.820\n500\t1.512\t1.498\n750\t2.101\t2.130\n1000\t2.615\t2.640',
    defaultSamples: 'Lisato 1\t0.642\t0.651\nLisato 2\t1.102\t1.088\nLisato 3\t0.321\t0.330'
  });
  TABS.elisa = curveTab('elisa', {
    labelKey: 'q.elisa', unit: 'pg/mL', defaultFit: '4pl',
    defaultStd: '4000\t2.812\n1000\t2.105\n250\t1.204\n62.5\t0.521\n15.6\t0.198\n3.9\t0.092\n0\t0.052',
    defaultSamples: 'CTRL\t0.210\t0.205\nLPS\t1.455\t1.470\nLPS+DEX\t0.602\t0.615'
  });

  /* ================= 3. Western blot loading ======================== */
  TABS.wb = {
    label: function () { return t('q.wb'); },
    init: function () {
      return {
        paste: 'Lisato 1\t2.41\nLisato 2\t3.15\nLisato 3\t1.08',
        loadUg: 20, wellUL: 25, laemmliX: 4, excess: 10, unit: 'µg/µL'
      };
    },
    compute: function (s) {
      var load = LM.num(s.loadUg), well = LM.num(s.wellUL), lx = LM.num(s.laemmliX, 4), exc = LM.num(s.excess, 0) / 100;
      var flags = [], steps = [];
      var rows = LM.parseTable(s.paste).map(function (c, i) {
        var name = c[0], conc = LM.num(c[1]);
        if (!isFinite(conc)) { conc = LM.num(c[0]); name = (LM.lang === 'en' ? 'Sample ' : 'Campione ') + (i + 1); }
        return { name: name, conc: conc };
      }).filter(function (r) { return isFinite(r.conc) && r.conc > 0; });
      var totalVol = well * (1 + exc);
      var laemmli = totalVol / lx;
      var out = rows.map(function (r) {
        var sampleVol = (load * (1 + exc)) / r.conc;
        var water = totalVol - sampleVol - laemmli;
        var o = { name: r.name, conc: r.conc, sampleVol: sampleVol, laemmli: laemmli, water: water, total: totalVol };
        if (water < -1e-9) {
          o.impossible = true;
          o.maxUg = (totalVol - laemmli) * r.conc / (1 + exc);
          flags.push({
            level: 'err', text: r.name + ': ' + (LM.lang === 'en'
              ? 'cannot load ' + LM.fmtL(load) + ' µg in ' + LM.fmtL(well) + ' µL (max ' + LM.fmtL(o.maxUg, 3) + ' µg).'
              : 'non entrano ' + LM.fmtL(load) + ' µg in ' + LM.fmtL(well) + ' µL (max ' + LM.fmtL(o.maxUg, 3) + ' µg).')
          });
        }
        flags = flags.concat(U.checks.volume(sampleVol, r.name));
        steps.push(esc(o.name) + ': ' + LM.fmtL(load) + ' \u00b5g / ' + LM.fmtL(r.conc) + ' \u00b5g/\u00b5L' +
          (exc ? ' \u00d7 ' + LM.fmtL(1 + exc, 3) : '') + ' = <b>' + LM.fmtL(sampleVol, 4) + ' \u00b5L</b> + ' +
          LM.fmtL(laemmli, 4) + ' \u00b5L Laemmli ' + LM.fmtL(lx) + 'X + ' + LM.fmtL(water, 4) + ' \u00b5L H\u2082O');
        return o;
      });
      return { rows: out, flags: flags, steps: steps, totalVol: totalVol, laemmli: laemmli };
    },
    render: function (h, s) {
      h.innerHTML = U.card(t('q.wb'),
        '<div class="grid g4">' +
        U.field({ label: t('q.loadUg'), id: 'wb-loadUg', numeric: true, value: s.loadUg }) +
        U.field({ label: t('q.wellVol') + ' (µL)', id: 'wb-wellUL', numeric: true, value: s.wellUL }) +
        U.field({ label: t('q.laemmliX'), id: 'wb-laemmliX', numeric: true, value: s.laemmliX, hint: '4 = 4X' }) +
        U.field({ label: t('set.excess') + ' (%)', id: 'wb-excess', numeric: true, value: s.excess }) +
        '</div>' +
        pasteBox('wb-paste', LM.lang === 'en' ? 'name\tµg/µL' : 'nome\tµg/µL', s.paste)) +
        '<div id="wb-out"></div>';
      var out = function () {
        var r = TABS.wb.compute(s);
        document.getElementById('wb-out').innerHTML = U.card(t('des.worksheet'),
          U.kpis([
            { k: t('q.loadUg'), v: LM.fmtL(LM.num(s.loadUg)), u: '\u00b5g', hl: true },
            { k: LM.lang === 'en' ? 'Volume prepared' : 'Volume preparato', v: LM.fmtL(r.totalVol, 4), u: '\u00b5L' },
            { k: 'Laemmli ' + LM.fmtL(LM.num(s.laemmliX)) + 'X', v: LM.fmtL(r.laemmli, 4), u: '\u00b5L' }
          ]) +
          U.table({
            cols: [t('q.sample'), { l: s.unit, n: true }, { l: t('q.volSample'), n: true },
            { l: 'Laemmli', n: true }, { l: 'H\u2082O', n: true }, ''],
            rows: r.rows.map(function (o) {
              return [esc(o.name), LM.fmtL(o.conc, 4), '<b>' + LM.fmtL(o.sampleVol, 4) + '</b>',
              LM.fmtL(o.laemmli, 4), LM.fmtL(o.water, 4),
              o.impossible ? '<span class="tag" style="background:var(--danger-soft);color:var(--danger)">!</span>' : '<span class="mini">' + esc(U.pipHint(o.sampleVol)) + '</span>'];
            })
          }) + U.flags(r.flags) + U.steps(r.steps) + U.actionBar({ bench: true, print: true, csv: true }));
      };
      out();
      ['loadUg', 'wellUL', 'laemmliX', 'excess', 'paste'].forEach(function (k) {
        var el = document.getElementById('wb-' + k);
        el.addEventListener('input', LM.debounce(function () { s[k] = el.value; out(); }, 300));
      });
      LM.calc.wireActions(h, 'q-wb', function () {
        var r = TABS.wb.compute(s);
        return {
          module: 'quant', sub: 'wb', title: t('q.wb'),
          summary: r.rows.length + ' ' + t('q.samples').toLowerCase() + ' \u00b7 ' + LM.fmtL(LM.num(s.loadUg)) + ' \u00b5g ' +
            (LM.lang === 'en' ? 'in' : 'in') + ' ' + LM.fmtL(LM.num(s.wellUL)) + ' \u00b5L',
          kpis: r.rows.slice(0, 4).map(function (o) { return { k: o.name, v: LM.fmtL(o.sampleVol, 3), u: '\u00b5L' }; }),
          inputs: LM.clone(s), steps: r.steps, flags: r.flags
        };
      }, {
        bench: function () {
          var r = TABS.wb.compute(s);
          return r.rows.map(function (o) {
            return { text: o.name, value: LM.fmtL(o.sampleVol, 3) + ' + ' + LM.fmtL(o.laemmli, 3) + ' + ' + LM.fmtL(o.water, 3) + ' \u00b5L' };
          });
        },
        csv: function () {
          var r = TABS.wb.compute(s);
          return [[t('q.sample'), s.unit, t('q.volSample'), 'Laemmli', 'H2O']].concat(
            r.rows.map(function (o) { return [o.name, o.conc, LM.round(o.sampleVol, 3), LM.round(o.laemmli, 3), LM.round(o.water, 3)]; }));
        }
      });
      var r0 = TABS.wb.compute(s);
      LM.history.log({
        module: 'quant', sub: 'wb', title: t('q.wb'),
        summary: r0.rows.length + ' ' + t('q.samples').toLowerCase() + ' \u00b7 ' + LM.fmtL(LM.num(s.loadUg)) + ' \u00b5g',
        kpis: r0.rows.slice(0, 3).map(function (o) { return { k: o.name, v: LM.fmtL(o.sampleVol, 3) + ' \u00b5L' }; }),
        inputs: LM.clone(s), steps: r0.steps
      }, { auto: true });
    }
  };

  /* ================= 4. qPCR ======================================== */
  TABS.qpcr = {
    label: function () { return t('q.qpcr'); },
    init: function () {
      return {
        paste: 'CTRL_1\tctrl\tGAPDH\t20.1\nCTRL_1\tctrl\tIL6\t28.4\nCTRL_2\tctrl\tGAPDH\t20.3\nCTRL_2\tctrl\tIL6\t28.6\n' +
          'LPS_1\tlps\tGAPDH\t20.0\nLPS_1\tlps\tIL6\t24.1\nLPS_2\tlps\tGAPDH\t20.2\nLPS_2\tlps\tIL6\t24.4',
        hk: 'GAPDH', calib: 'ctrl', slope: '', useEff: false
      };
    },
    parse: function (s) {
      return LM.parseTable(s.paste).map(function (c) {
        if (c.length >= 4) return { sample: c[0], group: c[1], gene: c[2], ct: LM.num(c[3]) };
        if (c.length === 3) return { sample: c[0], group: '', gene: c[1], ct: LM.num(c[2]) };
        return null;
      }).filter(function (r) { return r && isFinite(r.ct); });
    },
    compute: function (s) {
      var rows = TABS.qpcr.parse(s);
      var genes = rows.map(function (r) { return r.gene; }).filter(function (g, i, a) { return a.indexOf(g) === i; });
      var groups = rows.map(function (r) { return r.group; }).filter(function (g, i, a) { return g && a.indexOf(g) === i; });
      var eff = NaN;
      var slope = LM.num(s.slope);
      if (s.useEff && isFinite(slope) && slope < 0) eff = M.qpcrEfficiency(slope).eff;
      var res = M.ddct(rows, s.hk, s.calib, eff);
      var steps = [], flags = [];
      if (isFinite(eff)) steps.push(t('q.eff') + ' = 10^(-1/' + LM.fmtL(slope, 4) + ') \u2212 1 = <b>' + LM.fmtL(eff * 100, 4) + '%</b>');
      res.rows.forEach(function (r) {
        if (!isFinite(r.dct)) flags.push({
          level: 'warn', text: r.sample + ': ' + (LM.lang === 'en' ? 'no reference gene value' : 'manca il valore del gene di riferimento')
        });
        if (isFinite(r.sd) && r.sd > 0.5) flags.push({ level: 'warn', text: r.sample + ' ' + r.gene + ': SD Ct = ' + LM.fmtL(r.sd, 3) });
      });
      res.rows.slice(0, 16).forEach(function (r) {
        if (!isFinite(r.fold)) return;
        steps.push(esc(r.sample) + ' / ' + esc(r.gene) + ': \u0394Ct = ' + LM.fmtL(r.ct, 4) + ' \u2212 ' + LM.fmtL(r.hkCt, 4) +
          ' = ' + LM.fmtL(r.dct, 4) + ' · \u0394\u0394Ct = ' + LM.fmtL(r.ddct, 4) + ' \u2192 <b>' + LM.fmtL(r.fold, 4) + '\u00d7</b>');
      });
      // per-group means
      var byGroupGene = {};
      res.rows.forEach(function (r) {
        if (!isFinite(r.fold)) return;
        var k = (r.group || '—') + '\u0000' + r.gene;
        (byGroupGene[k] = byGroupGene[k] || { group: r.group || '—', gene: r.gene, folds: [] }).folds.push(r.fold);
      });
      var summary = Object.keys(byGroupGene).map(function (k) {
        var o = byGroupGene[k];
        return { group: o.group, gene: o.gene, mean: M.mean(o.folds), sd: M.sd(o.folds), sem: M.sem(o.folds), n: o.folds.length };
      });
      // t-test calibrator vs each other group, per gene
      var tests = [];
      genes.filter(function (g) { return g !== s.hk; }).forEach(function (g) {
        var ctrl = res.rows.filter(function (r) { return r.gene === g && r.group === s.calib && isFinite(r.dct); }).map(function (r) { return r.dct; });
        groups.filter(function (gr) { return gr !== s.calib; }).forEach(function (gr) {
          var test = res.rows.filter(function (r) { return r.gene === g && r.group === gr && isFinite(r.dct); }).map(function (r) { return r.dct; });
          var tt = M.tTest(ctrl, test);
          if (tt) tests.push({ gene: g, group: gr, p: tt.p, t: tt.t, df: tt.df, n1: ctrl.length, n2: test.length });
        });
      });
      return { res: res, genes: genes, groups: groups, steps: steps, flags: flags, summary: summary, eff: eff, tests: tests };
    },
    render: function (h, s) {
      var parsed = TABS.qpcr.parse(s);
      var genes = parsed.map(function (r) { return r.gene; }).filter(function (g, i, a) { return a.indexOf(g) === i; });
      var groups = parsed.map(function (r) { return r.group; }).filter(function (g, i, a) { return g && a.indexOf(g) === i; });
      h.innerHTML = U.card(t('q.qpcr'),
        '<div class="grid g4">' +
        U.field({ label: t('q.housekeeping'), id: 'qp-hk', type: 'select', value: s.hk, options: genes.length ? genes : [''] }) +
        U.field({ label: t('q.calibrator'), id: 'qp-calib', type: 'select', value: s.calib, options: groups.length ? groups : [''] }) +
        U.field({ label: t('q.effFromSlope'), id: 'qp-slope', numeric: true, value: s.slope, ph: '-3.32' }) +
        '<label class="f"><span class="lb">' + esc(t('q.eff')) + '</span><button class="btn" id="qp-useEff" style="width:100%">' +
        (s.useEff ? '\u2713 ' + esc(LM.lang === 'en' ? 'use efficiency' : 'usa efficienza') : '2^-\u0394\u0394Ct') + '</button></label>' +
        '</div>' +
        pasteBox('qp-paste', LM.lang === 'en' ? 'sample\tgroup\tgene\tCt' : 'campione\tgruppo\tgene\tCt', s.paste) +
        '<div class="hint">' + esc(t('q.pasteCt')) + '</div>') +
        '<div id="qp-out"></div>';
      var out = function () {
        var r = TABS.qpcr.compute(s);
        document.getElementById('qp-out').innerHTML =
          U.card(t('q.fold'),
            U.kpis([
              { k: t('q.gene'), v: String(r.genes.length) },
              { k: t('q.group'), v: String(r.groups.length) },
              { k: t('q.eff'), v: isFinite(r.eff) ? LM.fmtL(r.eff * 100, 4) + '%' : '100%', hl: isFinite(r.eff) },
              { k: LM.lang === 'en' ? 'Base' : 'Base', v: LM.fmtL(r.res.base, 4) }
            ]) +
            U.table({
              cols: [t('q.sample'), t('q.group'), t('q.gene'), { l: 'Ct', n: true }, { l: 'Ct ' + s.hk, n: true },
              { l: t('q.dct'), n: true }, { l: t('q.ddct'), n: true }, { l: t('q.fold'), n: true }],
              rows: r.res.rows.map(function (x) {
                return [esc(x.sample), esc(x.group), esc(x.gene), LM.fmtL(x.ct, 4) + (isFinite(x.sd) && x.n > 1 ? ' <span class="mini">\u00b1' + LM.fmtL(x.sd, 2) + '</span>' : ''),
                isFinite(x.hkCt) ? LM.fmtL(x.hkCt, 4) : '—', LM.fmtL(x.dct, 4), LM.fmtL(x.ddct, 4),
                '<b>' + LM.fmtL(x.fold, 4) + '</b>'];
              })
            }) +
            (r.summary.length ? U.chart.bars({
              items: r.summary.map(function (x, i) { return { k: x.group + ' ' + x.gene, v: x.mean, c: LM.colorAt(i) }; })
            }) : '') +
            (r.summary.length ? U.table({
              cols: [t('q.group'), t('q.gene'), { l: LM.lang === 'en' ? 'Mean fold' : 'Fold medio', n: true }, { l: 'SD', n: true }, { l: 'SEM', n: true }, { l: 'n', n: true }],
              rows: r.summary.map(function (x) {
                return [esc(x.group), esc(x.gene), '<b>' + LM.fmtL(x.mean, 4) + '</b>', LM.fmtL(x.sd, 3), LM.fmtL(x.sem, 3), x.n];
              })
            }) : '') +
            (r.tests.length ? '<h3 style="margin:14px 0 6px">t-test (\u0394Ct)</h3>' + U.table({
              cols: [t('q.gene'), t('q.group'), { l: 'p', n: true }, { l: 't', n: true }, { l: 'n', n: true }],
              rows: r.tests.map(function (x) {
                return [esc(x.gene), esc(x.group) + ' vs ' + esc(s.calib),
                '<b>' + (x.p < 0.0001 ? '<0.0001' : LM.fmtL(x.p, 4)) + '</b>' + (x.p < 0.05 ? ' <span class="tag" style="background:var(--ok-soft);color:var(--ok)">*</span>' : ''),
                LM.fmtL(x.t, 3), x.n1 + '/' + x.n2];
              })
            }) : '') +
            U.flags(r.flags) + U.steps(r.steps) + U.actionBar({ print: true, csv: true }));
      };
      out();
      document.getElementById('qp-paste').addEventListener('input', LM.debounce(function () {
        s.paste = this.value; TABS.qpcr.render(h, s);
      }, 500));
      document.getElementById('qp-hk').onchange = function () { s.hk = this.value; out(); };
      document.getElementById('qp-calib').onchange = function () { s.calib = this.value; out(); };
      document.getElementById('qp-slope').addEventListener('input', LM.debounce(function () { s.slope = this.value; out(); }, 300));
      document.getElementById('qp-useEff').onclick = function () { s.useEff = !s.useEff; TABS.qpcr.render(h, s); };
      LM.calc.wireActions(h, 'q-qpcr', function () {
        var r = TABS.qpcr.compute(s);
        return {
          module: 'quant', sub: 'qpcr', title: t('q.qpcr'),
          summary: r.genes.filter(function (g) { return g !== s.hk; }).join(', ') + ' / ' + s.hk + ' · ' + r.groups.join(' vs '),
          kpis: r.summary.slice(0, 4).map(function (x) { return { k: x.group + ' ' + x.gene, v: LM.fmtL(x.mean, 3), u: '\u00d7' }; }),
          inputs: LM.clone(s), steps: r.steps, flags: r.flags
        };
      }, {
        csv: function () {
          var r = TABS.qpcr.compute(s);
          return [[t('q.sample'), t('q.group'), t('q.gene'), 'Ct', 'Ct_ref', 'dCt', 'ddCt', 'fold']].concat(
            r.res.rows.map(function (x) {
              return [x.sample, x.group, x.gene, LM.round(x.ct, 3), LM.round(x.hkCt, 3), LM.round(x.dct, 3), LM.round(x.ddct, 3), LM.round(x.fold, 4)];
            }));
        }
      });
      var r0 = TABS.qpcr.compute(s);
      LM.history.log({
        module: 'quant', sub: 'qpcr', title: t('q.qpcr'),
        summary: r0.genes.filter(function (g) { return g !== s.hk; }).join(', ') + ' / ' + s.hk,
        kpis: r0.summary.slice(0, 3).map(function (x) { return { k: x.group + ' ' + x.gene, v: LM.fmtL(x.mean, 3) + '\u00d7' }; }),
        inputs: LM.clone(s), steps: r0.steps
      }, { auto: true });
    }
  };

  Q.TABS = TABS;
  var ORDER = ['rt', 'prot', 'wb', 'elisa', 'qpcr'];
  LM.mod({
    id: 'quant',
    render: function (view, c) {
      var sub = c.sub && TABS[c.sub] ? c.sub : 'rt';
      var QS = QW();
      var restored = LM.history.takeRestore('quant', sub);
      if (restored) QS[sub] = restored;
      if (!QS[sub]) QS[sub] = TABS[sub].init();
      LM.store.save();
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('q.title')) + '</h1><p>' + esc(t('q.sub')) + '</p></div></div>' +
        U.tabs(ORDER.map(function (k) { return { id: k, label: TABS[k].label() }; }), sub, '#/quant/') +
        '<div id="q-host"></div>';
      TABS[sub].render(freshHost(), QS[sub]);
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
