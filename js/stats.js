/* stats.js — descriptive statistics, group comparison and correlation.
   Deliberately basic: enough to see at the bench whether an experiment worked.
   Anything that goes into a paper still belongs in GraphPad Prism. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, M = LM.math, t = LM.t, esc = LM.esc;
  var SS = null;

  function parseColumns(text) {
    var rows = LM.parseTable(text);
    if (!rows.length) return { names: [], cols: [] };
    var headerIsText = rows[0].some(function (c) { return c !== '' && !isFinite(LM.num(c)); });
    var names = headerIsText ? rows[0].slice() : rows[0].map(function (_, i) { return (LM.lang === 'en' ? 'Group ' : 'Gruppo ') + (i + 1); });
    var body = headerIsText ? rows.slice(1) : rows;
    var width = Math.max.apply(null, rows.map(function (r) { return r.length; }));
    var cols = [];
    for (var c = 0; c < width; c++) {
      cols.push(body.map(function (r) { return LM.num(r[c]); }).filter(isFinite));
    }
    while (names.length < width) names.push((LM.lang === 'en' ? 'Group ' : 'Gruppo ') + (names.length + 1));
    return { names: names.slice(0, width), cols: cols };
  }

  function compute(s) {
    var d = parseColumns(s.data);
    var cols = d.cols, names = d.names;
    var desc = cols.map(function (v, i) {
      var g = M.grubbs(v);
      return {
        name: names[i], n: v.length, mean: M.mean(v), sd: M.sd(v), sem: M.sem(v),
        cv: M.cv(v), median: M.median(v), min: v.length ? Math.min.apply(null, v) : NaN,
        max: v.length ? Math.max.apply(null, v) : NaN, grubbs: g, values: v
      };
    }).filter(function (x) { return x.n > 0; });
    var used = desc.map(function (x) { return x.values; });
    var anova = used.length >= 3 ? M.anova(used) : null;
    var pairs = [];
    if (used.length >= 2) {
      for (var i = 0; i < used.length; i++) for (var j = i + 1; j < used.length; j++) {
        var tt = M.tTest(used[i], used[j]);
        if (tt) pairs.push({ a: desc[i].name, b: desc[j].name, t: tt.t, df: tt.df, p: tt.p, diff: tt.meanA - tt.meanB });
      }
    }
    var corr = (cols.length >= 2 && s.corrX < cols.length && s.corrY < cols.length)
      ? M.pearson(cols[s.corrX], cols[s.corrY]) : null;
    var flags = [];
    desc.forEach(function (x) {
      if (x.grubbs && x.grubbs.outlier) flags.push({
        level: 'info',
        text: x.name + ': ' + (LM.lang === 'en' ? 'possible outlier ' : 'possibile outlier ') + LM.fmtL(x.grubbs.v, 5) +
          ' (G = ' + LM.fmtL(x.grubbs.g, 3) + ' > ' + LM.fmtL(x.grubbs.crit, 3) + ')'
      });
      if (isFinite(x.cv) && x.cv > 20) flags.push({ level: 'warn', text: x.name + ': CV ' + LM.fmtL(x.cv, 3) + '%' });
      if (x.n < 3) flags.push({ level: 'warn', text: x.name + ': n = ' + x.n });
    });
    if (pairs.length > 1 && !anova) flags.push({
      level: 'info', text: LM.lang === 'en'
        ? 'Several pairwise tests on the same data: correct the p values before drawing conclusions.'
        : 'Più test a coppie sugli stessi dati: correggi i p prima di trarre conclusioni.'
    });
    return { desc: desc, anova: anova, pairs: pairs, corr: corr, flags: flags, names: names, cols: cols };
  }

  LM.mod({
    id: 'stats',
    render: function (view) {
      var restored = LM.history.takeRestore('stats');
      var st = LM.store.get();
      st.work = st.work || {};
      if (restored) SS = restored;
      if (!SS) SS = st.work.stats || {
        data: 'CTRL\tLPS\tLPS+DEX\n1.02\t4.11\t2.05\n0.98\t3.84\t1.92\n1.05\t4.35\t2.21\n0.95\t4.02\t1.88',
        corrX: 0, corrY: 1
      };
      st.work.stats = SS;
      LM.store.save();

      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('st.title')) + '</h1><p>' + esc(t('st.sub')) + '</p></div></div>' +
        U.card(null,
          U.field({ id: 'st-data', type: 'textarea', value: SS.data, ph: 'CTRL\tLPS\nvalore\tvalore', attrs: ' style="min-height:150px"' }) +
          '<div class="hint">' + esc(t('st.paste')) + '</div>') +
        '<div id="st-out"></div>';

      var out = function () {
        var r = compute(SS);
        var colOpts = r.names.map(function (n, i) { return { v: i, l: n }; });
        document.getElementById('st-out').innerHTML =
          U.card(t('st.desc'),
            U.table({
              cols: [t('q.group'), { l: 'n', n: true }, { l: t('st.mean'), n: true }, { l: 'SD', n: true },
              { l: 'SEM', n: true }, { l: 'CV', n: true }, { l: t('st.median'), n: true }, { l: 'min', n: true }, { l: 'max', n: true }],
              rows: r.desc.map(function (x) {
                return [esc(x.name), x.n, '<b>' + LM.fmtL(x.mean, 5) + '</b>', LM.fmtL(x.sd, 4), LM.fmtL(x.sem, 4),
                isFinite(x.cv) ? LM.fmtL(x.cv, 3) + '%' : '—', LM.fmtL(x.median, 5), LM.fmtL(x.min, 5), LM.fmtL(x.max, 5)];
              })
            }) +
            (r.desc.length ? U.chart.bars({ items: r.desc.map(function (x, i) { return { k: x.name, v: x.mean, c: LM.colorAt(i) }; }) }) : '') +
            U.flags(r.flags)) +
          (r.anova ? U.card(t('st.anova'),
            U.kpis([
              { k: 'F', v: LM.fmtL(r.anova.F, 4), hl: true },
              { k: 'df', v: r.anova.df1 + ', ' + r.anova.df2 },
              { k: 'p', v: r.anova.p < 0.0001 ? '<0.0001' : LM.fmtL(r.anova.p, 4), hl: r.anova.p < 0.05 }
            ]) +
            U.steps(['F = MS<sub>tra</sub> / MS<sub>entro</sub> = ' + LM.fmtL(r.anova.msB, 5) + ' / ' + LM.fmtL(r.anova.msW, 5) +
              ' = <b>' + LM.fmtL(r.anova.F, 5) + '</b>',
              'SS<sub>tra</sub> = ' + LM.fmtL(r.anova.ssB, 5) + ' · SS<sub>entro</sub> = ' + LM.fmtL(r.anova.ssW, 5)]) +
            U.flag('info', esc(t('st.anovaNote')))) : '') +
          (r.pairs.length ? U.card(t('st.pairs'),
            U.table({
              cols: [t('q.group'), t('q.group'), { l: t('st.diff'), n: true }, { l: 't', n: true }, { l: 'df', n: true }, { l: 'p', n: true }],
              rows: r.pairs.map(function (x) {
                return [esc(x.a), esc(x.b), LM.fmtL(x.diff, 4), LM.fmtL(x.t, 4), LM.fmtL(x.df, 3),
                '<b>' + (x.p < 0.0001 ? '<0.0001' : LM.fmtL(x.p, 4)) + '</b>' +
                (x.p < 0.05 ? ' <span class="tag" style="background:var(--ok-soft);color:var(--ok)">' +
                  (x.p < 0.001 ? '***' : x.p < 0.01 ? '**' : '*') + '</span>' : '')];
              })
            }) + '<div class="card-sub" style="margin-top:8px">' + esc(t('st.welch')) + '</div>') : '') +
          U.card(t('st.corr'),
            '<div class="grid g2">' +
            U.field({ label: 'X', id: 'st-corrX', type: 'select', value: SS.corrX, options: colOpts }) +
            U.field({ label: 'Y', id: 'st-corrY', type: 'select', value: SS.corrY, options: colOpts }) +
            '</div>' +
            (r.corr ? U.kpis([
              { k: 'r', v: LM.fmtL(r.corr.r, 5), hl: true },
              { k: 'R\u00b2', v: LM.fmtL(r.corr.r2, 5) },
              { k: 'p', v: r.corr.p < 0.0001 ? '<0.0001' : LM.fmtL(r.corr.p, 4), hl: r.corr.p < 0.05 },
              { k: 'n', v: String(r.corr.n) }
            ]) + U.chart.xy({
              points: r.cols[SS.corrX].map(function (x, i) { return { x: x, y: r.cols[SS.corrY][i] }; })
                .filter(function (p) { return isFinite(p.x) && isFinite(p.y); }),
              curve: r.corr.fit ? r.corr.fit.f : null, xlabel: r.names[SS.corrX], h: 200
            }) + (r.corr.fit ? '<div class="mini num" style="text-align:center">' + esc(r.corr.fit.eq()) + '</div>' : '')
              : U.empty(t('ui.noresults'))) +
            '<div class="card-sub" style="margin-top:8px">' + esc(t('st.corrNote')) + '</div>') +
          U.card(null, U.actionBar({ print: true, csv: true }) + '<div class="card-sub" style="margin-top:8px">' + esc(t('st.scope')) + '</div>');

        document.getElementById('st-corrX').onchange = function () { SS.corrX = Number(this.value); LM.store.save(); out(); };
        document.getElementById('st-corrY').onchange = function () { SS.corrY = Number(this.value); LM.store.save(); out(); };
      };
      out();

      document.getElementById('st-data').addEventListener('input', LM.debounce(function () {
        SS.data = this.value; LM.store.save(); out();
      }, 350));

      LM.calc.wireActions(view, 'stats', function () {
        var r = compute(SS);
        return {
          module: 'stats', sub: '', title: t('st.title'),
          summary: r.desc.map(function (x) { return x.name + ' ' + LM.fmtL(x.mean, 4) + '\u00b1' + LM.fmtL(x.sd, 3); }).join(' · '),
          kpis: (r.anova ? [{ k: 'ANOVA p', v: LM.fmtL(r.anova.p, 4) }] : [])
            .concat(r.pairs.slice(0, 3).map(function (x) { return { k: x.a + ' vs ' + x.b, v: 'p ' + LM.fmtL(x.p, 4) }; })),
          inputs: LM.clone(SS), flags: r.flags,
          steps: r.desc.map(function (x) { return esc(x.name) + ': n = ' + x.n + ', media ' + LM.fmtL(x.mean, 5) + ', SD ' + LM.fmtL(x.sd, 4); })
        };
      }, {
        csv: function () {
          var r = compute(SS);
          return [[t('q.group'), 'n', t('st.mean'), 'SD', 'SEM', 'CV', t('st.median'), 'min', 'max']].concat(
            r.desc.map(function (x) {
              return [x.name, x.n, LM.round(x.mean, 6), LM.round(x.sd, 6), LM.round(x.sem, 6),
              isFinite(x.cv) ? LM.round(x.cv, 3) : '', LM.round(x.median, 6), x.min, x.max];
            })).concat([[]], [[t('st.pairs')]], [['A', 'B', t('st.diff'), 't', 'df', 'p']],
              r.pairs.map(function (x) { return [x.a, x.b, LM.round(x.diff, 6), LM.round(x.t, 4), LM.round(x.df, 2), x.p]; }));
        }
      });
      var r0 = compute(SS);
      LM.history.log({
        module: 'stats', sub: '', title: t('st.title'),
        summary: r0.desc.map(function (x) { return x.name + ' ' + LM.fmtL(x.mean, 4); }).join(' · '),
        kpis: r0.anova ? [{ k: 'ANOVA p', v: LM.fmtL(r0.anova.p, 4) }] : r0.pairs.slice(0, 2).map(function (x) {
          return { k: x.a + ' vs ' + x.b, v: 'p ' + LM.fmtL(x.p, 4) };
        }),
        inputs: LM.clone(SS), steps: []
      }, { auto: true });
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
