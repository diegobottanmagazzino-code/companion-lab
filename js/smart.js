/* smart.js — optimisation: a dilution plan that wastes the least stock,
   a statistics advisor with sample size, and a consumables forecast. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, M = LM.math, UN = LM.units, t = LM.t, esc = LM.esc;
  var L = function (it, en) { return LM.lang === 'en' ? en : it; };
  function W() { var s = LM.store.get(); s.work = s.work || {}; s.work.smart = s.work.smart || {}; return s.work.smart; }

  /* ================= least-waste dilution plan ======================== */
  /* Targets are made from the most dilute source that still gives a pipettable
     volume (≥ min), so the concentrated stock is touched as little as possible.
     When nothing fits, an intermediate is inserted (10× steps above the target).
     Volumes needed by later steps are added back to their source. */
  function plan(o) {
    var minV = LM.num(o.minVol, 2);          // µL
    var stock = { id: 'S', name: L('Stock', 'Stock'), c: LM.num(o.stock), vol: 0, isStock: true };
    var targets = o.targets.map(function (x, i) { return { id: 'T' + i, name: x.name || (LM.fmtL(x.c) + ' ' + o.unit), c: LM.num(x.c), need: LM.num(x.v), take: [] }; })
      .filter(function (x) { return isFinite(x.c) && x.c > 0 && isFinite(x.need) && x.need > 0 && x.c < stock.c; })
      .sort(function (a, b) { return b.c - a.c; });
    var sources = [stock], inter = [], steps = [];
    function pick(target, volNeed) {
      // candidate sources more concentrated than target, from the most dilute up
      var cands = sources.filter(function (s) { return s.c > target.c; }).sort(function (a, b) { return a.c - b.c; });
      for (var i = 0; i < cands.length; i++) {
        var v = volNeed * target.c / cands[i].c;
        if (v >= minV) return { src: cands[i], v: v };
      }
      return null;
    }
    targets.forEach(function (tg) {
      var p = pick(tg, tg.need);
      while (!p) {
        // add an intermediate 10× above the target from the most dilute source that can make it
        var c = tg.c * 10;
        var base = sources.filter(function (s) { return s.c > c; }).sort(function (a, b) { return a.c - b.c; })[0];
        if (!base) { c = Math.sqrt(tg.c * stock.c); base = stock; }
        var im = { id: 'I' + inter.length, name: L('Intermedia ', 'Intermediate ') + LM.fmtL(c, 3) + ' ' + o.unit, c: c, need: 0, isInter: true };
        inter.push(im); sources.push(im);
        p = pick(tg, tg.need);
        if (inter.length > 6) break;
      }
      if (p) { tg.src = p.src; tg.v = p.v; }
      sources.push(tg);
    });
    // volumes: every source must also cover what is taken from it (+ dead volume)
    var dead = LM.num(o.dead, 0);
    var all = inter.concat(targets);
    var demand = function (s) { return LM.sum(all.filter(function (x) { return x.src === s; }).map(function (x) { return x.v; })); };
    // intermediates: make enough for their consumers, at least 2× min to pipette well
    for (var k = 0; k < 4; k++) {
      targets.concat(inter).forEach(function (x) { x.total = (x.isInter ? 0 : x.need) + demand(x) + (demand(x) > 0 ? dead : 0); });
      inter.forEach(function (im) {
        var q = pick(im, im.total);
        if (!q) { var big = Math.ceil(minV * stock.c / im.c); im.total = Math.max(im.total, big); q = pick(im, im.total); }
        if (q) { im.src = q.src; im.v = q.v; }
      });
    }
    var order = inter.concat(targets).slice().sort(function (a, b) { return b.c - a.c; });
    order.forEach(function (x) {
      if (!x.src) return;
      var tot = x.isInter ? x.total : x.total;
      x.vSrc = tot * x.c / x.src.c; x.vDil = tot - x.vSrc;
      steps.push(x);
    });
    var stockUsed = LM.sum(steps.filter(function (x) { return x.src === stock; }).map(function (x) { return x.vSrc; }));
    var naive = LM.sum(targets.map(function (x) { return x.need * x.c / stock.c; }));
    var naiveBad = targets.filter(function (x) { return x.need * x.c / stock.c < minV; }).length;
    return { steps: steps, stockUsed: stockUsed, naive: naive, naiveBad: naiveBad, inter: inter.length, n: targets.length };
  }
  function renderWaste(host) {
    var w = W(); w.ws = w.ws || { name: 'Risperidone', stock: 10000, unit: 'µM', minVol: 2, dead: 5, rows: '100; 1000\n30; 1000\n10; 1000\n3; 1000\n1; 1000\n0.3; 1000\n0.1; 1000' };
    var s = w.ws;
    var targets = String(s.rows).split(/\n/).map(function (l) { var p = l.split(/[;\t]/); return { c: LM.num(p[0]), v: LM.num(p[1]), name: (p[2] || '').trim() }; }).filter(function (x) { return isFinite(x.c); });
    var r = plan({ stock: s.stock, unit: s.unit, minVol: s.minVol, dead: s.dead, targets: targets });
    host.innerHTML = U.card(L('Piano di diluizione a minimo spreco', 'Least-waste dilution plan'),
      '<p class="mini">' + esc(L('Per ogni concentrazione l\'app sceglie la sorgente più diluita che dà comunque un volume pipettabile, e inserisce intermedie solo se servono. Risultato: tocchi il meno possibile lo stock prezioso e non pipetti mai sotto il minimo.', 'Each concentration is made from the most dilute source that still gives a pipettable volume; intermediates only when needed. You touch the precious stock as little as possible and never pipette below the minimum.')) + '</p>' +
      '<div class="grid g4">' + U.field({ id: 'ws-name', label: L('Composto', 'Compound'), value: s.name }) +
      U.field({ id: 'ws-stock', label: L('Stock', 'Stock') + ' (' + s.unit + ')', numeric: true, value: s.stock }) +
      U.field({ id: 'ws-unit', label: L('Unità', 'Unit'), type: 'select', value: s.unit, options: ['M', 'mM', 'µM', 'nM', 'mg/mL', 'µg/mL', 'ng/mL'] }) +
      U.field({ id: 'ws-min', label: L('Volume minimo pipettabile (µL)', 'Min pipettable volume (µL)'), numeric: true, value: s.minVol }) + '</div>' +
      U.field({ id: 'ws-rows', type: 'textarea', label: L('Soluzioni da preparare: concentrazione; volume finale µL (; nome) — una per riga', 'Solutions to make: concentration; final volume µL (; name) — one per line'), value: s.rows }) +
      U.field({ id: 'ws-dead', label: L('Volume morto per ogni tubo usato come sorgente (µL)', 'Dead volume per source tube (µL)'), numeric: true, value: s.dead })) +
      (r.steps.length ? U.card(L('Piano', 'Plan'),
        U.kpis([
          { k: L('Stock consumato', 'Stock used'), v: LM.fmtL(r.stockUsed, 3), u: 'µL', hl: true },
          { k: L('Pipettaggi sotto il minimo (diretti)', 'Sub-minimum pipettings (direct)'), v: String(r.naiveBad) },
          { k: L('Intermedie aggiunte', 'Intermediates added'), v: String(r.inter) },
          { k: L('Passaggi totali', 'Total steps'), v: String(r.steps.length) }
        ]) +
        U.table({
          cols: ['#', L('Prepara', 'Make'), { l: L('Volume totale', 'Total volume'), n: true }, L('Da', 'From'), { l: L('Preleva', 'Take'), n: true }, { l: L('+ diluente', '+ diluent'), n: true }, L('Pipetta', 'Pipette')],
          rows: r.steps.map(function (x, i) {
            var p = LM.units.pickPipette(x.vSrc, LM.store.pipettes());
            return [i + 1, (x.isInter ? '<span class="tag me">' + esc(L('intermedia', 'intermediate')) + '</span> ' : '') + '<b>' + esc(LM.fmtL(x.c, 4) + ' ' + s.unit) + '</b>' + (x.name && !x.isInter && x.name.indexOf(s.unit) < 0 ? ' · ' + esc(x.name) : ''),
              LM.fmtL(x.total, 4) + ' µL', esc(x.src.isStock ? L('stock', 'stock') : LM.fmtL(x.src.c, 4) + ' ' + s.unit),
              '<b>' + LM.fmtL(x.vSrc, 3) + ' µL</b>', LM.fmtL(x.vDil, 4) + ' µL', p && !p.over && !p.under ? esc(p.name) : '⚠'];
          })
        }) +
        '<div class="row" style="margin-top:10px"><button class="btn sm" id="ws-bench">' + esc(t('bench.send')) + '</button><button class="btn sm" id="ws-log">' + esc(t('ui.record')) + '</button></div>') : '');
    var re = function () { renderWaste(host); };
    var bind = function (id, k, deb) { var el = document.getElementById(id); el.addEventListener(deb ? 'input' : 'change', deb ? LM.debounce(function () { s[k] = el.value; LM.store.save(); re(); }, 500) : function () { s[k] = el.value; LM.store.save(); re(); }); };
    bind('ws-name', 'name'); bind('ws-stock', 'stock'); bind('ws-unit', 'unit'); bind('ws-min', 'minVol'); bind('ws-dead', 'dead'); bind('ws-rows', 'rows', true);
    var b = document.getElementById('ws-bench');
    if (b) b.onclick = function () {
      LM.bench.start(r.steps.map(function (x) { return { text: LM.fmtL(x.c, 4) + ' ' + s.unit + ' ← ' + (x.src.isStock ? 'stock' : LM.fmtL(x.src.c, 4) + ' ' + s.unit), value: LM.fmtL(x.vSrc, 3) + ' µL + ' + LM.fmtL(x.vDil, 4) + ' µL' }; }), s.name);
    };
    var lg = document.getElementById('ws-log');
    if (lg) lg.onclick = function () {
      LM.history.log({ module: 'smart', sub: 'waste', title: s.name + ' · ' + L('piano diluizioni', 'dilution plan'), summary: r.steps.length + L(' passaggi · stock ', ' steps · stock ') + LM.fmtL(r.stockUsed, 3) + ' µL',
        kpis: [{ k: L('Stock', 'Stock'), v: LM.fmtL(r.stockUsed, 3) + ' µL' }], inputs: LM.clone(s),
        steps: r.steps.map(function (x) { return esc(LM.fmtL(x.c, 4) + ' ' + s.unit + ': ' + LM.fmtL(x.vSrc, 3) + ' µL + ' + LM.fmtL(x.vDil, 4) + ' µL'); }) });
      U.toast(t('ui.recorded'));
    };
  }

  /* ================= statistics advisor =============================== */
  function zInv(p) { // Acklam
    var a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924],
      b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857],
      c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878],
      d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742], q, r;
    if (p < 0.02425) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - 0.02425) return -zInv(1 - p);
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  function tInv2(alpha, df) { // two-tailed critical t by bisection on M.tP
    var lo = 0, hi = 50;
    for (var i = 0; i < 80; i++) { var mid = (lo + hi) / 2; if (M.tP(mid, df) > alpha) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  /* n per group for a two-sample t-test (or paired), iterated on t quantiles */
  function sampleSize(d, alpha, power, paired) {
    if (!(d > 0)) return NaN;
    var zb = zInv(power), n = 2 * Math.pow((zInv(1 - alpha / 2) + zb) / d, 2);
    if (paired) n = n / 2;
    for (var i = 0; i < 20; i++) {
      var df = paired ? Math.max(1, n - 1) : Math.max(2, 2 * n - 2);
      var ta = tInv2(alpha, df), tb = tInv2(2 * (1 - power), df);
      var nn = (paired ? 1 : 2) * Math.pow((ta + tb) / d, 2);
      if (Math.abs(nn - n) < 0.01) break;
      n = nn;
    }
    return Math.ceil(n);
  }
  function advise(s) {
    var g = s.groups, out = { test: '', post: '', why: [], alt: '' };
    if (s.outcome === 'cat') {
      out.test = g === '2' && s.small ? L('Test esatto di Fisher', 'Fisher\'s exact test') : L('Chi-quadro', 'Chi-square');
      out.why.push(L('Esito a categorie (vivo/morto, positivo/negativo): si confrontano proporzioni.', 'Categorical outcome: you compare proportions.'));
      if (s.paired) { out.test = L('Test di McNemar', 'McNemar\'s test'); out.why.push(L('Misure appaiate sullo stesso soggetto.', 'Paired measures.')); }
      return out;
    }
    if (s.factors === '2') {
      out.test = s.paired ? L('ANOVA a due vie per misure ripetute (o modello misto)', 'Two-way repeated-measures ANOVA (or mixed model)') : L('ANOVA a due vie', 'Two-way ANOVA');
      out.post = L('Post-hoc: Šidák o Tukey sulle interazioni che ti interessano', 'Post-hoc: Šidák or Tukey on the comparisons you care about');
      out.why.push(L('Due fattori (es. trattamento × genotipo, trattamento × tempo): guarda prima l\'interazione.', 'Two factors (e.g. treatment × genotype): check the interaction first.'));
      if (s.normal === 'no') out.alt = L('Dati molto non normali: trasforma (log) prima di procedere; i test non parametrici a due vie sono poco affidabili.', 'Strongly non-normal: log-transform first; two-way non-parametric tests are weak.');
      return out;
    }
    var norm = s.normal !== 'no';
    if (g === '2') {
      if (s.paired) out.test = norm ? L('t-test appaiato', 'Paired t-test') : 'Wilcoxon signed-rank';
      else out.test = norm ? (s.eqvar === 'no' ? L('t-test di Welch', 'Welch\'s t-test') : L('t-test di Welch (consigliato di default)', 'Welch\'s t-test (default choice)')) : 'Mann-Whitney';
    } else {
      if (s.paired) { out.test = norm ? L('ANOVA a una via per misure ripetute', 'One-way repeated-measures ANOVA') : 'Friedman'; out.post = norm ? L('Post-hoc: Šidák/Bonferroni', 'Post-hoc: Šidák/Bonferroni') : 'Dunn'; }
      else {
        out.test = norm ? (s.eqvar === 'no' ? L('ANOVA di Welch (Brown-Forsythe)', 'Welch (Brown-Forsythe) ANOVA') : L('ANOVA a una via', 'One-way ANOVA')) : 'Kruskal-Wallis';
        out.post = norm ? (s.vsCtrl ? L('Post-hoc: Dunnett (tutti contro il controllo)', 'Post-hoc: Dunnett (all vs control)') : L('Post-hoc: Tukey (tutti contro tutti)', 'Post-hoc: Tukey (all vs all)')) + (s.eqvar === 'no' ? L(' — con varianze diverse: Games-Howell / Dunnett T3', ' — unequal variances: Games-Howell / Dunnett T3') : '') : L('Post-hoc: Dunn', 'Post-hoc: Dunn');
      }
    }
    out.why.push(s.paired ? L('Misure appaiate (stesso donatore/animale/esperimento): il test appaiato toglie la variabilità tra soggetti e guadagna potenza.', 'Paired measures: removes between-subject variability, gains power.')
      : L('Gruppi indipendenti.', 'Independent groups.'));
    if (!norm) out.why.push(L('Dati non normali o n molto piccolo: test sui ranghi.', 'Non-normal or very small n: rank-based tests.'));
    if (s.techrep) out.why.push(L('Attenzione: le repliche tecniche (pozzetti dello stesso esperimento) non sono n. Fai la media per esperimento e usa n = esperimenti indipendenti.', 'Careful: technical replicates are not n. Average per experiment; n = independent experiments.'));
    if (s.fold) out.why.push(L('Dati normalizzati al controllo (fold change): il controllo ha varianza zero. Usa i log2 dei fold change, o il t-test a un campione contro 0 (log2) / 1.', 'Data normalised to control: control has zero variance. Use log2 fold changes, or a one-sample test against 0 (log2).'));
    return out;
  }
  function renderStats(host) {
    var w = W(); w.sa = w.sa || { outcome: 'cont', groups: '3', factors: '1', paired: false, normal: 'yes', eqvar: 'yes', vsCtrl: true, techrep: false, fold: false, small: false, diff: 30, sd: 20, alpha: 0.05, power: 0.8 };
    var s = w.sa, a = advise(s);
    var k = s.groups === '2' ? 1 : (s.vsCtrl ? 2 : 3);
    var d = LM.num(s.diff) / LM.num(s.sd);
    var alphaAdj = s.groups === '2' || s.factors === '2' ? LM.num(s.alpha) : LM.num(s.alpha) / k;
    var n = sampleSize(d, alphaAdj, LM.num(s.power), s.paired);
    var sel = function (id, lab, val, opts) { return U.field({ id: id, label: lab, type: 'select', value: val, options: opts }); };
    var chk = function (id, on, lab) { return '<label class="pf-i' + (on ? ' on2' : '') + '"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><span>' + esc(lab) + '</span></label>'; };
    host.innerHTML = U.card(L('Il tuo disegno', 'Your design'),
      '<div class="grid g4">' +
      sel('sa-out', L('Cosa misuri', 'What you measure'), s.outcome, [{ v: 'cont', l: L('Valori continui (espressione, OD, %)', 'Continuous values (expression, OD, %)') }, { v: 'cat', l: L('Categorie / conteggi sì-no', 'Categories / yes-no counts') }]) +
      sel('sa-grp', L('Quanti gruppi', 'How many groups'), s.groups, [{ v: '2', l: '2' }, { v: '3', l: '3+' }]) +
      sel('sa-fac', L('Quanti fattori', 'How many factors'), s.factors, [{ v: '1', l: L('1 (solo trattamento)', '1 (treatment only)') }, { v: '2', l: L('2 (es. trattamento × tempo)', '2 (e.g. treatment × time)') }]) +
      sel('sa-norm', L('Distribuzione', 'Distribution'), s.normal, [{ v: 'yes', l: L('Circa normale / n ≥ 3 per gruppo', 'Roughly normal') }, { v: 'no', l: L('Chiaramente non normale', 'Clearly non-normal') }]) +
      sel('sa-var', L('Varianze tra gruppi', 'Variances between groups'), s.eqvar, [{ v: 'yes', l: L('Simili', 'Similar') }, { v: 'no', l: L('Molto diverse', 'Very different') }]) +
      '</div><div class="pf" style="margin-top:4px">' +
      chk('sa-paired', s.paired, L('Misure appaiate (stesso donatore, animale o esperimento)', 'Paired (same donor, animal or experiment)')) +
      chk('sa-ctrl', s.vsCtrl, L('Mi interessa solo il confronto con il controllo', 'Only comparisons vs control matter')) +
      chk('sa-tech', s.techrep, L('Ho repliche tecniche (più pozzetti per esperimento)', 'I have technical replicates')) +
      chk('sa-fold', s.fold, L('I dati sono normalizzati sul controllo (fold change)', 'Data normalised to control (fold change)')) +
      chk('sa-small', s.small, L('Conteggi piccoli (< 5 per cella)', 'Small counts (< 5 per cell)')) +
      '</div>') +
      U.card(L('Test consigliato', 'Recommended test'),
        '<div class="sa-test">' + esc(a.test) + '</div>' + (a.post ? '<div class="sa-post">' + esc(a.post) + '</div>' : '') +
        a.why.map(function (x) { return U.flag('info', esc(x)); }).join('') + (a.alt ? U.flag('warn', esc(a.alt)) : '')) +
      (s.outcome === 'cont' ? U.card(L('Quante repliche ti servono (power analysis)', 'How many replicates you need (power analysis)'),
        '<div class="grid g4">' +
        U.field({ id: 'sa-diff', label: L('Differenza che vuoi vedere', 'Difference you want to detect'), numeric: true, value: s.diff, hint: L('nelle unità dei dati (es. 30%)', 'in data units (e.g. 30%)') }) +
        U.field({ id: 'sa-sd', label: L('Deviazione standard attesa', 'Expected SD'), numeric: true, value: s.sd, hint: L('da un pilota o dal tuo storico', 'from a pilot or past data') }) +
        U.field({ id: 'sa-alpha', label: 'α', numeric: true, value: s.alpha }) +
        U.field({ id: 'sa-pow', label: L('Potenza', 'Power'), numeric: true, value: s.power }) + '</div>' +
        U.kpis([{ k: L('n per gruppo', 'n per group'), v: isFinite(n) ? String(n) : '—', hl: true }, { k: L('Effect size d', 'Effect size d'), v: LM.fmtL(d, 3) },
          { k: L('α per confronto', 'α per comparison'), v: LM.fmtL(alphaAdj, 3) }, { k: L('Totale', 'Total'), v: isFinite(n) ? String(n * (s.groups === '2' ? 2 : 3)) + (s.groups === '2' ? '' : '+') : '—' }]) +
        '<div class="mini" style="margin-top:8px">' + esc(L('t-test bilaterale (per 3+ gruppi: confronto chiave con correzione di Bonferroni). d = differenza / SD: 0,5 medio, 0,8 grande, ≥ 1,2 tipico delle colture in vitro.', 'Two-sided t-test (3+ groups: key comparison with Bonferroni). d = difference / SD.')) + '</div>' +
        (n > 12 ? U.flag('warn', esc(L('Con questa variabilità servono molte repliche: riduci la SD (stesso passaggio, stessa piastra, normalizzazione) prima di aumentare n.', 'This variability needs many replicates: reduce SD first.'))) : '')) : '');
    var re = function () { renderStats(host); };
    var bs = function (id, k) { document.getElementById(id).onchange = function () { s[k] = this.value; LM.store.save(); re(); }; };
    bs('sa-out', 'outcome'); bs('sa-grp', 'groups'); bs('sa-fac', 'factors'); bs('sa-norm', 'normal'); bs('sa-var', 'eqvar');
    var bc = function (id, k) { document.getElementById(id).onchange = function () { s[k] = this.checked; LM.store.save(); re(); }; };
    bc('sa-paired', 'paired'); bc('sa-ctrl', 'vsCtrl'); bc('sa-tech', 'techrep'); bc('sa-fold', 'fold'); bc('sa-small', 'small');
    ['diff', 'sd', 'alpha', 'pow'].forEach(function (k) { var el = document.getElementById('sa-' + k); if (el) el.onchange = function () { s[k === 'pow' ? 'power' : k] = LM.num(this.value); LM.store.save(); re(); }; });
  }

  /* ================= consumables forecast ============================= */
  function renderStock(host) {
    var w = W(); w.cs = w.cs || { weeks: 6, items: [
      { name: 'FBS', unit: 'mL', have: 400, perWeek: 50, pack: 500, lead: 7 },
      { name: 'RPMI 1640', unit: 'mL', have: 1500, perWeek: 450, pack: 500, lead: 5 },
      { name: L('Puntali 200 µL', 'Tips 200 µL'), unit: 'pz', have: 960, perWeek: 600, pack: 960, lead: 3 },
      { name: L('Piastre 24 pozzetti', '24-well plates'), unit: 'pz', have: 6, perWeek: 4, pack: 50, lead: 10 },
      { name: 'Trizol', unit: 'mL', have: 40, perWeek: 12, pack: 100, lead: 14 }
    ] };
    var s = w.cs, now = Date.now(), DAY = 864e5;
    var rows = s.items.map(function (it) {
      var per = LM.num(it.perWeek), have = LM.num(it.have), weeks = per > 0 ? have / per : Infinity;
      var runOut = now + weeks * 7 * DAY, orderBy = runOut - (LM.num(it.lead, 0) + 3) * DAY;
      var needFor = Math.max(0, per * LM.num(s.weeks) - have), packs = it.pack > 0 ? Math.ceil(needFor / LM.num(it.pack)) : 0;
      return { it: it, weeks: weeks, runOut: runOut, orderBy: orderBy, packs: packs, urgent: orderBy <= now + 2 * DAY };
    });
    var order = rows.filter(function (r) { return r.packs > 0; }).sort(function (a, b) { return a.orderBy - b.orderBy; });
    host.innerHTML = U.card(L('Consumi e scorte', 'Consumption and stock'),
      '<p class="mini">' + esc(L('Quanto hai, quanto usi a settimana, confezione e tempi di consegna: l\'app ti dice quando finisce e quando devi ordinare (consegna + 3 giorni di margine).', 'What you have, weekly use, pack size and lead time: when it runs out and when to order (lead time + 3 days margin).')) + '</p>' +
      '<div class="tb-wrap"><table class="tb"><thead><tr><th>' + esc(L('Articolo', 'Item')) + '</th><th>' + esc(L('Unità', 'Unit')) + '</th><th class="n">' + esc(L('In magazzino', 'On hand')) +
      '</th><th class="n">' + esc(L('Uso/settimana', 'Use/week')) + '</th><th class="n">' + esc(L('Confezione', 'Pack')) + '</th><th class="n">' + esc(L('Consegna (gg)', 'Lead (d)')) +
      '</th><th>' + esc(L('Finisce', 'Runs out')) + '</th><th>' + esc(L('Ordina entro', 'Order by')) + '</th><th></th></tr></thead><tbody>' +
      rows.map(function (r, i) {
        var f = function (k, num) { return '<input class="inp' + (num ? ' num' : '') + '" data-ci="' + i + '" data-ck="' + k + '" value="' + esc(r.it[k]) + '">'; };
        return '<tr class="' + (r.urgent ? 'pl-bad' : '') + '"><td>' + f('name') + '</td><td style="max-width:70px">' + f('unit') + '</td><td class="n" style="max-width:90px">' + f('have', 1) + '</td><td class="n" style="max-width:90px">' + f('perWeek', 1) +
          '</td><td class="n" style="max-width:90px">' + f('pack', 1) + '</td><td class="n" style="max-width:70px">' + f('lead', 1) + '</td>' +
          '<td>' + (isFinite(r.weeks) ? esc(LM.dt(r.runOut).split(' ')[0]) + ' <span class="mini">(' + LM.fmtL(r.weeks, 2) + ' ' + esc(L('sett.', 'wk')) + ')</span>' : '—') + '</td>' +
          '<td>' + (isFinite(r.weeks) ? (r.urgent ? '<span class="st-pill err">' + esc(L('ORA', 'NOW')) + '</span>' : esc(LM.dt(r.orderBy).split(' ')[0])) : '—') + '</td>' +
          '<td><button class="btn sm ghost danger" data-crm="' + i + '">&times;</button></td></tr>';
      }).join('') + '</tbody></table><div class="tb-foot"><button class="btn sm" id="cs-add">' + esc(L('Aggiungi articolo', 'Add item')) + '</button>' +
      '<span class="spacer"></span><label class="row tight mini">' + esc(L('Copri le prossime', 'Cover the next')) + ' <input class="inp num" id="cs-weeks" style="width:56px" value="' + esc(s.weeks) + '"> ' + esc(L('settimane', 'weeks')) + '</label></div></div>') +
      U.card(L('Lista ordini', 'Order list'), order.length ? U.table({
        cols: [L('Articolo', 'Item'), { l: L('Confezioni', 'Packs'), n: true }, { l: L('Quantità', 'Amount'), n: true }, L('Ordina entro', 'Order by')],
        rows: order.map(function (r) { return [esc(r.it.name), '<b>' + r.packs + '</b>', LM.fmtL(r.packs * LM.num(r.it.pack), 4) + ' ' + esc(r.it.unit), r.urgent ? '<span class="st-pill err">' + esc(L('subito', 'now')) + '</span>' : esc(LM.dt(r.orderBy).split(' ')[0])]; })
      }) + '<div class="row" style="margin-top:10px"><button class="btn sm primary" id="cs-copy">' + esc(L('Copia la lista', 'Copy the list')) + '</button><button class="btn sm" id="cs-csv">CSV</button></div>'
        : U.flag('ok', esc(L('Sei coperto per le prossime ' + s.weeks + ' settimane.', 'You are covered for the next ' + s.weeks + ' weeks.'))));
    var re = function () { renderStock(host); };
    LM.on(host, '[data-ck]', 'change', function () { var it = s.items[Number(this.getAttribute('data-ci'))], k = this.getAttribute('data-ck'); it[k] = (k === 'name' || k === 'unit') ? this.value : LM.num(this.value); LM.store.save(); re(); });
    LM.on(host, '[data-crm]', 'click', function () { s.items.splice(Number(this.getAttribute('data-crm')), 1); LM.store.save(); re(); });
    document.getElementById('cs-add').onclick = function () { s.items.push({ name: L('Nuovo articolo', 'New item'), unit: 'pz', have: 0, perWeek: 1, pack: 1, lead: 7 }); LM.store.save(); re(); };
    document.getElementById('cs-weeks').onchange = function () { s.weeks = LM.num(this.value, 6); LM.store.save(); re(); };
    var txt = function () { return order.map(function (r) { return '• ' + r.it.name + ' — ' + r.packs + ' × ' + r.it.pack + ' ' + r.it.unit; }).join('\n'); };
    var c = document.getElementById('cs-copy'); if (c) c.onclick = function () { try { navigator.clipboard.writeText(L('Ordine reagenti:\n', 'Reagent order:\n') + txt()); U.toast(L('Copiata', 'Copied')); } catch (e) { } };
    var v = document.getElementById('cs-csv'); if (v) v.onclick = function () { LM.deliver('ordini.csv', '\ufeff' + LM.csv([['item', 'packs', 'pack_size', 'unit', 'order_by']].concat(order.map(function (r) { return [r.it.name, r.packs, r.it.pack, r.it.unit, new Date(r.orderBy).toISOString().slice(0, 10)]; }))), 'text/csv'); };
  }

  var TABS = {
    waste: { label: function () { return L('Minimo spreco', 'Least waste'); }, ic: 'serial' },
    stats: { label: function () { return L('Consulente statistico', 'Stats advisor'); }, ic: 'stats' },
    stock: { label: function () { return L('Consumi e ordini', 'Stock & orders'); }, ic: 'reagents' }
  };
  LM.smart = { TABS: TABS, plan: plan, sampleSize: sampleSize, advise: advise };
  LM.mod({
    id: 'smart',
    render: function (view, c) {
      var tab = TABS[c.sub] ? c.sub : 'waste';
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(L('Ottimizzazione', 'Optimisation')) + '</h1><p>' +
        esc(L('Meno stock sprecato, il test statistico giusto con le repliche giuste, mai più reagenti finiti.', 'Less stock wasted, the right test with the right n, never run out again.')) + '</p></div></div>' +
        '<div class="tabs">' + Object.keys(TABS).map(function (k) {
          return '<button data-go="#/smart/' + k + '" class="' + (k === tab ? 'on' : '') + '">' + LM.icon(TABS[k].ic) + '<span>' + esc(TABS[k].label()) + '</span></button>';
        }).join('') + '</div><div id="sm-host"></div>';
      ({ waste: renderWaste, stats: renderStats, stock: renderStock })[tab](document.getElementById('sm-host'));
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
