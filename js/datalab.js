/* datalab.js — straight from the instrument: qPCR export → ΔΔCq with one or
   more reference genes, primer efficiency, reference-gene stability (geNorm M),
   and band densitometry from a photo of a blot or gel. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, M = LM.math, t = LM.t, esc = LM.esc;
  var L = function (it, en) { return LM.lang === 'en' ? en : it; };
  function W() { var s = LM.store.get(); s.work = s.work || {}; s.work.datalab = s.work.datalab || {}; return s.work.datalab; }

  /* ================= instrument export parser ======================== */
  /* Works with QuantStudio / Bio-Rad CFX / LightCycler / StepOne exports:
     finds the header row by name, ignores the preamble lines. */
  var COLS = {
    well: /^(well|pos|position|pozzetto)$/i,
    sample: /^(sample|sample name|campione|name|nome)$/i,
    target: /^(target|target name|detector|gene|assay|fluor)$/i,
    cq: /^(cq|ct|c[tq] mean|cт|cp|crt)$/i
  };
  function splitLine(l) {
    if (l.indexOf('\t') >= 0) return l.split('\t');
    if (l.indexOf(';') >= 0) return l.split(';');
    var out = [], cur = '', q = false;
    for (var i = 0; i < l.length; i++) {
      var ch = l[i];
      if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out;
  }
  function parseExport(text) {
    var lines = String(text || '').split(/\r?\n/);
    for (var i = 0; i < Math.min(lines.length, 80); i++) {
      var cells = splitLine(lines[i]).map(function (c) { return c.replace(/^"|"$/g, '').trim(); });
      var idx = {};
      cells.forEach(function (c, j) { Object.keys(COLS).forEach(function (k) { if (idx[k] === undefined && COLS[k].test(c)) idx[k] = j; }); });
      if (idx.sample !== undefined && idx.target !== undefined && idx.cq !== undefined) {
        var rows = [];
        for (var r = i + 1; r < lines.length; r++) {
          var cc = splitLine(lines[r]).map(function (c) { return c.replace(/^"|"$/g, '').trim(); });
          if (cc.length <= Math.max(idx.sample, idx.target, idx.cq)) continue;
          var s = cc[idx.sample], g = cc[idx.target];
          if (!s || !g) continue;
          var raw = cc[idx.cq], cq = /undetermined|no ct|n\/a|^-$/i.test(raw) ? NaN : LM.num(raw);
          rows.push({ well: idx.well !== undefined ? cc[idx.well] : '', sample: s, gene: g, ct: cq, und: !isFinite(cq) });
        }
        return { rows: rows, header: i };
      }
    }
    return null;
  }
  function summarize(rows) {
    var by = {};
    rows.forEach(function (r) { var k = r.sample + '\u0000' + r.gene; (by[k] = by[k] || { sample: r.sample, gene: r.gene, cts: [], und: 0 }); if (isFinite(r.ct)) by[k].cts.push(r.ct); else by[k].und++; });
    return Object.keys(by).map(function (k) {
      var o = by[k];
      o.mean = M.mean(o.cts); o.sd = o.cts.length > 1 ? M.sd(o.cts) : 0; o.n = o.cts.length;
      return o;
    });
  }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  /* ΔΔCq with several reference genes: ΔCq = Cq(target) − mean Cq(refs)
     (the arithmetic mean of Cq is the geometric mean of quantities). */
  function ddcqMulti(sum, refs, calib, eff) {
    var samples = uniq(sum.map(function (x) { return x.sample; })), genes = uniq(sum.map(function (x) { return x.gene; }));
    var get = function (s, g) { return sum.filter(function (x) { return x.sample === s && x.gene === g; })[0]; };
    var refCq = {};
    samples.forEach(function (s) { var v = refs.map(function (g) { var r = get(s, g); return r ? r.mean : NaN; }); refCq[s] = v.every(isFinite) && v.length ? M.mean(v) : NaN; });
    var base = isFinite(eff) && eff > 0 ? 1 + eff : 2, out = [];
    genes.filter(function (g) { return refs.indexOf(g) < 0; }).forEach(function (g) {
      var cal = get(calib, g), calD = cal ? cal.mean - refCq[calib] : NaN;
      samples.forEach(function (s) {
        var r = get(s, g); if (!r || !r.n) return;
        var d = r.mean - refCq[s], dd = d - calD;
        out.push({ gene: g, sample: s, cq: r.mean, sd: r.sd, n: r.n, und: r.und, ref: refCq[s], dcq: d, ddcq: dd, fold: Math.pow(base, -dd) });
      });
    });
    return out;
  }

  /* geNorm M: for each candidate, the mean SD of its log2 ratios with every
     other candidate across samples; lowest M = most stable. Iterative exclusion. */
  function geNorm(sum, genes) {
    var samples = uniq(sum.map(function (x) { return x.sample; }));
    var cq = {};
    genes.forEach(function (g) { cq[g] = samples.map(function (s) { var r = sum.filter(function (x) { return x.sample === s && x.gene === g; })[0]; return r ? r.mean : NaN; }); });
    var steps = [], cur = genes.slice();
    while (cur.length >= 2) {
      var Ms = cur.map(function (j) {
        var sds = cur.filter(function (k) { return k !== j; }).map(function (k) {
          var diffs = samples.map(function (_, i) { return cq[j][i] - cq[k][i]; }).filter(isFinite);
          return diffs.length > 1 ? M.sd(diffs) : NaN;
        });
        return { gene: j, M: M.mean(sds) };
      }).sort(function (a, b) { return a.M - b.M; });
      steps.push(Ms);
      if (cur.length === 2) break;
      var worst = Ms[Ms.length - 1].gene;
      cur = cur.filter(function (g) { return g !== worst; });
    }
    return { steps: steps, first: steps[0] || [], best: steps.length ? steps[steps.length - 1].map(function (x) { return x.gene; }) : [] };
  }

  /* ================= tab: qPCR import ================================ */
  function renderImport(host) {
    var w = W(); w.q = w.q || { text: '', refs: [], calib: '', eff: '' };
    var s = w.q, parsed = s.text ? parseExport(s.text) : null;
    var sum = parsed ? summarize(parsed.rows) : [];
    var genes = uniq(sum.map(function (x) { return x.gene; })), samples = uniq(sum.map(function (x) { return x.sample; }));
    if (genes.length && !s.refs.length) s.refs = genes.filter(function (g) { return /gapdh|actb|b-?actin|18s|rplp0|hprt|tbp|b2m|ppia|ywhaz|ubc|rpl13/i.test(g); }).slice(0, 2);
    if (samples.length && samples.indexOf(s.calib) < 0) s.calib = samples[0];
    var res = parsed && s.refs.length ? ddcqMulti(sum, s.refs, s.calib, s.eff === '' ? NaN : LM.num(s.eff) / 100) : [];
    var badRep = sum.filter(function (x) { return x.sd > 0.3 && x.n > 1; });
    var und = sum.filter(function (x) { return x.und > 0; });
    var ntc = sum.filter(function (x) { return /ntc|no template|blank|h2o|water/i.test(x.sample) && x.n > 0 && x.mean < 35; });
    host.innerHTML =
      U.card(L('Export dello strumento', 'Instrument export'),
        '<p class="mini">' + esc(L('Carica il file .csv/.txt esportato (QuantStudio, CFX, LightCycler, StepOne) o incolla il testo. Servono le colonne Sample, Target e Cq/Ct: il resto lo ignoro.', 'Upload the exported .csv/.txt (QuantStudio, CFX, LightCycler, StepOne) or paste it. Needs Sample, Target and Cq/Ct columns; the rest is ignored.')) + '</p>' +
        '<div class="row" style="margin-bottom:8px"><label class="btn sm primary"><input type="file" id="qi-file" accept=".csv,.txt,.tsv" hidden>' + esc(L('Carica file', 'Upload file')) + '</label>' +
        '<button class="btn sm ghost" id="qi-demo">' + esc(L('Dati di esempio', 'Example data')) + '</button>' +
        '<span class="mini">' + (parsed ? parsed.rows.length + L(' pozzetti letti · ', ' wells read · ') + samples.length + L(' campioni · ', ' samples · ') + genes.length + L(' geni', ' genes') : '') + '</span></div>' +
        U.field({ id: 'qi-text', type: 'textarea', value: s.text, ph: 'Well,Sample Name,Target Name,CT\nA1,CTRL,GAPDH,18.2\n…' })) +
      (parsed ? U.card(L('Analisi', 'Analysis'),
        '<div class="grid g3"><label class="f"><span class="lb">' + esc(L('Geni di riferimento', 'Reference genes')) + '</span><div class="par-list">' +
        genes.map(function (g) { return '<label class="chip' + (s.refs.indexOf(g) >= 0 ? ' on' : '') + '" data-ref="' + esc(g) + '">' + esc(g) + '</label>'; }).join('') + '</div></label>' +
        U.field({ id: 'qi-cal', label: L('Calibratore', 'Calibrator'), type: 'select', value: s.calib, options: samples }) +
        U.field({ id: 'qi-eff', label: L('Efficienza (%) — vuoto = 100%', 'Efficiency (%) — empty = 100%'), numeric: true, value: s.eff }) + '</div>' +
        (badRep.length ? U.flag('warn', esc(L('Repliche tecniche con SD > 0,3 Cq: ', 'Technical replicates with SD > 0.3 Cq: ') + badRep.map(function (x) { return x.sample + '/' + x.gene + ' (' + LM.fmtL(x.sd, 2) + ')'; }).join(', '))) : '') +
        (und.length ? U.flag('info', esc(L('Pozzetti "Undetermined" esclusi: ', 'Undetermined wells excluded: ') + und.map(function (x) { return x.sample + '/' + x.gene + ' ×' + x.und; }).join(', '))) : '') +
        (ntc.length ? U.flag('err', esc(L('NTC amplificato sotto 35 Cq: possibile contaminazione o dimeri. ', 'NTC amplified below 35 Cq: contamination or dimers. ') + ntc.map(function (x) { return x.gene + ' ' + LM.fmtL(x.mean, 3); }).join(', '))) : '') +
        (!s.refs.length ? U.flag('warn', esc(L('Scegli almeno un gene di riferimento.', 'Pick at least one reference gene.'))) : '') +
        (res.length ? U.table({
          cols: [L('Gene', 'Gene'), L('Campione', 'Sample'), { l: 'Cq', n: true }, { l: 'SD', n: true }, { l: 'Cq ref', n: true }, { l: 'ΔCq', n: true }, { l: 'ΔΔCq', n: true }, { l: L('Fold change', 'Fold change'), n: true }],
          rows: res.map(function (r) { return [esc(r.gene), esc(r.sample), LM.fmtL(r.cq, 4), LM.fmtL(r.sd, 2), LM.fmtL(r.ref, 4), LM.fmtL(r.dcq, 3), LM.fmtL(r.ddcq, 3), '<b>' + LM.fmtL(r.fold, 3) + '</b>']; })
        }) + uniq(res.map(function (r) { return r.gene; })).map(function (g) {
          var rs = res.filter(function (r) { return r.gene === g; });
          return '<div class="mini" style="margin-top:10px"><b>' + esc(g) + '</b></div>' + U.chart.bars({ items: rs.map(function (r, i) { return { k: r.sample, v: r.fold, c: LM.colorAt(i) }; }) });
        }).join('') +
          '<div class="row" style="margin-top:10px"><button class="btn sm" id="qi-csv">CSV</button><button class="btn sm" id="qi-log">' + esc(t('ui.record')) + '</button>' +
          '<button class="btn sm ghost" id="qi-gn">' + esc(L('Stabilità dei riferimenti →', 'Reference stability →')) + '</button></div>' : '')) : '');
    var ta = document.getElementById('qi-text');
    ta.addEventListener('input', LM.debounce(function () { s.text = ta.value; s.refs = []; LM.store.save(); renderImport(host); }, 500));
    document.getElementById('qi-file').onchange = function () {
      var f = this.files[0]; if (!f) return;
      var rd = new FileReader(); rd.onload = function () { s.text = String(rd.result); s.refs = []; LM.store.save(); renderImport(host); }; rd.readAsText(f);
    };
    document.getElementById('qi-demo').onclick = function () {
      var lines = ['Well,Sample Name,Target Name,CT'], k = 0;
      var data = { CTRL: { GAPDH: 18.1, ACTB: 17.4, IL6: 27.9, TNF: 26.2 }, LPS: { GAPDH: 18.3, ACTB: 17.5, IL6: 22.1, TNF: 22.9 }, 'LPS+Risp': { GAPDH: 18.0, ACTB: 17.3, IL6: 24.6, TNF: 24.4 }, NTC: { GAPDH: NaN, ACTB: NaN, IL6: NaN, TNF: NaN } };
      Object.keys(data).forEach(function (sm) { Object.keys(data[sm]).forEach(function (g) { for (var r = 0; r < 3; r++) { k++; var v = data[sm][g]; lines.push('W' + k + ',' + sm + ',' + g + ',' + (isFinite(v) ? (v + (Math.random() - 0.5) * 0.2).toFixed(2) : 'Undetermined')); } }); });
      s.text = lines.join('\n'); s.refs = []; LM.store.save(); renderImport(host);
    };
    if (!parsed) return;
    LM.on(host, '[data-ref]', 'click', function () {
      var g = this.getAttribute('data-ref'), i = s.refs.indexOf(g);
      if (i >= 0) s.refs.splice(i, 1); else s.refs.push(g);
      LM.store.save(); renderImport(host);
    });
    document.getElementById('qi-cal').onchange = function () { s.calib = this.value; LM.store.save(); renderImport(host); };
    document.getElementById('qi-eff').onchange = function () { s.eff = this.value; LM.store.save(); renderImport(host); };
    var g = function (id) { return document.getElementById(id); };
    if (g('qi-csv')) g('qi-csv').onclick = function () {
      LM.deliver('qpcr-ddcq.csv', '\ufeff' + LM.csv([['gene', 'sample', 'Cq', 'SD', 'Cq_ref', 'dCq', 'ddCq', 'fold']].concat(res.map(function (r) { return [r.gene, r.sample, r.cq, r.sd, r.ref, r.dcq, r.ddcq, r.fold]; }))), 'text/csv');
    };
    if (g('qi-log')) g('qi-log').onclick = function () {
      LM.history.log({ module: 'datalab', sub: 'qpcr', title: 'qPCR ΔΔCq', summary: L('Rif: ', 'Ref: ') + s.refs.join('+') + ' · cal ' + s.calib,
        kpis: res.slice(0, 4).map(function (r) { return { k: r.gene + ' ' + r.sample, v: LM.fmtL(r.fold, 3) + '×' }; }), inputs: LM.clone(s), steps: res.map(function (r) { return esc(r.gene + ' ' + r.sample + ': ΔΔCq ' + LM.fmtL(r.ddcq, 3) + ' → ' + LM.fmtL(r.fold, 3) + '×'); }) });
      U.toast(t('ui.recorded'));
    };
    if (g('qi-gn')) g('qi-gn').onclick = function () { U.route('#/datalab/ref'); };
  }

  /* ================= tab: primer efficiency ========================== */
  function renderEff(host) {
    var w = W(); w.e = w.e || { start: 100, factor: 10, rows: '25.1, 25.3, 25.2\n28.5, 28.4, 28.6\n31.9, 31.8, 32.0\n35.2, 35.4, 35.1' };
    var s = w.e;
    var lines = String(s.rows).split(/\n/).filter(function (l) { return l.trim(); });
    var pts = [], xs = [], ys = [];
    lines.forEach(function (l, i) {
      var q = LM.num(s.start) / Math.pow(LM.num(s.factor), i), lg = Math.log10(q);
      l.split(/[,;\t ]+/).map(LM.num).filter(isFinite).forEach(function (c) { pts.push({ x: lg, y: c }); xs.push(lg); ys.push(c); });
    });
    var fit = xs.length >= 3 ? M.linearFit(xs, ys) : null;
    var eff = fit ? M.qpcrEfficiency(fit.m) : null;
    var ok = eff && eff.pct >= 90 && eff.pct <= 110 && fit.r2 >= 0.98;
    host.innerHTML = U.card(L('Efficienza dei primer dalla curva standard', 'Primer efficiency from a standard curve'),
      '<div class="grid g3">' + U.field({ id: 'ef-start', label: L('Quantità del punto più concentrato (ng, copie…)', 'Top standard amount (ng, copies…)'), numeric: true, value: s.start }) +
      U.field({ id: 'ef-factor', label: L('Fattore di diluizione', 'Dilution factor'), numeric: true, value: s.factor, hint: L('10 = seriali 1:10, 4 = 1:4…', '10 = 1:10 series, 4 = 1:4…') }) + '</div>' +
      U.field({ id: 'ef-rows', type: 'textarea', label: L('Cq: una riga per punto, repliche separate da virgola', 'Cq: one line per point, replicates comma-separated'), value: s.rows }) +
      (fit ? U.kpis([{ k: L('Efficienza', 'Efficiency'), v: LM.fmtL(eff.pct, 4), u: '%', hl: true }, { k: L('Pendenza', 'Slope'), v: LM.fmtL(fit.m, 4) }, { k: 'R²', v: LM.fmtL(fit.r2, 4) }, { k: L('Amplificazione', 'Amplification'), v: LM.fmtL(eff.amplification, 4) + '×' }]) +
        (ok ? U.flag('ok', esc(L('Primer validi: efficienza 90–110% e R² ≥ 0,98. Puoi usare il 2^−ΔΔCq.', 'Primers pass: 90–110% and R² ≥ 0.98. 2^−ΔΔCq is fine.')))
          : U.flag('warn', esc(L('Fuori dai criteri (90–110%, R² ≥ 0,98). Usa il metodo Pfaffl con questa efficienza, o riprogetta i primer.', 'Outside criteria (90–110%, R² ≥ 0.98). Use Pfaffl with this efficiency, or redesign.')))) +
        U.chart.xy({ points: pts, curve: fit.f, xlabel: 'log10 ' + L('quantità', 'amount') + ' → Cq' }) +
        '<div class="row" style="margin-top:8px"><button class="btn sm" id="ef-use">' + esc(L('Usa questa efficienza nell\'analisi qPCR', 'Use this efficiency in the qPCR analysis')) + '</button></div>' : ''));
    var re = function () { renderEff(host); };
    document.getElementById('ef-start').onchange = function () { s.start = this.value; LM.store.save(); re(); };
    document.getElementById('ef-factor').onchange = function () { s.factor = this.value; LM.store.save(); re(); };
    document.getElementById('ef-rows').addEventListener('input', LM.debounce(function () { s.rows = this.value; LM.store.save(); re(); }, 500));
    var u = document.getElementById('ef-use');
    if (u) u.onclick = function () { var w2 = W(); w2.q = w2.q || { text: '', refs: [], calib: '' }; w2.q.eff = LM.round(eff.pct, 1); LM.store.save(); U.toast(L('Efficienza impostata: ', 'Efficiency set: ') + LM.fmtL(eff.pct, 4) + '%'); };
  }

  /* ================= tab: reference stability ======================== */
  function renderRef(host) {
    var w = W(), q = w.q || {};
    var parsed = q.text ? parseExport(q.text) : null;
    var sum = parsed ? summarize(parsed.rows).filter(function (x) { return x.n > 0; }) : [];
    var genes = uniq(sum.map(function (x) { return x.gene; }));
    w.rc = w.rc || {};
    var cand = genes.filter(function (g) { return w.rc[g] !== false && (w.rc[g] || /gapdh|actb|b-?actin|18s|rplp0|hprt|tbp|b2m|ppia|ywhaz|ubc|rpl13/i.test(g)); });
    var gn = cand.length >= 2 ? geNorm(sum, cand) : null;
    host.innerHTML = U.card(L('Quale gene di riferimento è davvero stabile', 'Which reference gene is truly stable'),
      (parsed ? '<p class="mini">' + esc(L('Usa i dati caricati nella scheda Import. Seleziona i candidati (almeno 2): calcolo il valore M di geNorm. M < 0,5 = stabile in colture omogenee, < 1 accettabile in tessuti.', 'Uses the data from the Import tab. Pick candidates (2+): geNorm M value. M < 0.5 = stable in homogeneous cultures, < 1 acceptable in tissue.')) + '</p>' +
        '<div class="par-list" style="margin-bottom:10px">' + genes.map(function (g) { return '<label class="chip' + (cand.indexOf(g) >= 0 ? ' on' : '') + '" data-cand="' + esc(g) + '">' + esc(g) + '</label>'; }).join('') + '</div>' +
        (gn ? U.table({
          cols: [L('Gene', 'Gene'), { l: 'M (geNorm)', n: true }, L('Giudizio', 'Verdict')],
          rows: gn.first.map(function (x) { return [esc(x.gene), LM.fmtL(x.M, 3), x.M < 0.5 ? '<span class="st-pill ok">' + esc(L('stabile', 'stable')) + '</span>' : x.M < 1 ? '<span class="st-pill warn">' + esc(L('accettabile', 'acceptable')) + '</span>' : '<span class="st-pill err">' + esc(L('instabile', 'unstable')) + '</span>']; })
        }) + U.chart.bars({ items: gn.first.map(function (x, i) { return { k: x.gene, v: x.M, c: LM.colorAt(i) }; }) }) +
          U.flag('info', esc(L('Coppia più stabile dopo esclusione iterativa: ', 'Most stable pair after iterative exclusion: ') + gn.best.join(' + ') + L('. Usale insieme come riferimento.', '. Use them together as reference.'))) +
          '<div class="row" style="margin-top:8px"><button class="btn sm" id="rc-use">' + esc(L('Imposta come riferimenti nell\'analisi', 'Set as references in the analysis')) + '</button></div>'
          : U.flag('warn', esc(L('Seleziona almeno 2 candidati.', 'Select at least 2 candidates.'))))
        : U.empty(L('Carica prima un export qPCR nella scheda Import.', 'Load a qPCR export in the Import tab first.'))));
    LM.on(host, '[data-cand]', 'click', function () { var g = this.getAttribute('data-cand'); w.rc[g] = cand.indexOf(g) < 0; LM.store.save(); renderRef(host); });
    var u = document.getElementById('rc-use');
    if (u) u.onclick = function () { q.refs = gn.best.slice(); LM.store.save(); U.route('#/datalab/qpcr'); };
  }

  /* ================= tab: densitometry =============================== */
  /* One rectangle per band row (target, loading control…) across all lanes;
     each lane = equal slice. Signal = Σ(darkness) − local background
     (median of the slice's top and bottom pixel rows) × area. */
  var IMG = null;
  function renderDens(host) {
    var w = W(); w.d = w.d || { lanes: 6, rois: [], invert: true, names: '' };
    var s = w.d;
    host.innerHTML = U.card(L('Densitometria da foto', 'Densitometry from a photo'),
      '<p class="mini">' + esc(L('Carica la foto del blot o del gel (non saturata). Trascina un rettangolo sopra una riga di bande che copra tutte le corsie: diventa una "riga" (es. target). Poi un altro per il controllo di caricamento.', 'Upload the blot/gel photo (not saturated). Drag a rectangle over one row of bands spanning every lane: it becomes a "row" (e.g. target). Then another for the loading control.')) + '</p>' +
      '<div class="row" style="margin-bottom:8px"><label class="btn sm primary"><input type="file" id="dn-file" accept="image/*" hidden>' + esc(L('Carica immagine', 'Upload image')) + '</label>' +
      '<label class="row tight mini">' + esc(L('Corsie', 'Lanes')) + ' <input class="inp num" id="dn-lanes" style="width:64px" value="' + s.lanes + '"></label>' +
      '<label class="row tight mini"><input type="checkbox" id="dn-inv"' + (s.invert ? ' checked' : '') + '> ' + esc(L('Bande scure su fondo chiaro', 'Dark bands on light background')) + '</label>' +
      '<button class="btn sm ghost danger" id="dn-clear">' + esc(L('Cancella righe', 'Clear rows')) + '</button></div>' +
      U.field({ id: 'dn-names', label: L('Nomi corsie (separati da virgola, opzionale)', 'Lane names (comma-separated, optional)'), value: s.names }) +
      '<div class="dn-wrap"><canvas id="dn-cv"></canvas>' + (IMG ? '' : '<div class="empty">' + esc(L('Nessuna immagine', 'No image')) + '</div>') + '</div>' +
      '<div id="dn-out"></div>');
    var cv = document.getElementById('dn-cv'), ctx = cv.getContext('2d');
    var draw = function (temp) {
      if (!IMG) { cv.width = 0; cv.height = 0; return; }
      cv.width = IMG.width; cv.height = IMG.height;
      ctx.drawImage(IMG, 0, 0);
      var lanes = Math.max(1, Math.round(LM.num(s.lanes, 1)));
      s.rois.concat(temp ? [temp] : []).forEach(function (r, k) {
        ctx.strokeStyle = k === 0 ? '#2fd3bc' : k === 1 ? '#a58bff' : '#f2b04a'; ctx.lineWidth = Math.max(2, IMG.width / 400);
        ctx.strokeRect(r.x, r.y, r.w, r.h);
        for (var i = 1; i < lanes; i++) { var x = r.x + r.w * i / lanes; ctx.beginPath(); ctx.moveTo(x, r.y); ctx.lineTo(x, r.y + r.h); ctx.stroke(); }
        ctx.fillStyle = ctx.strokeStyle; ctx.font = Math.max(12, IMG.width / 50) + 'px sans-serif';
        ctx.fillText(r.name || ('#' + (k + 1)), r.x + 4, r.y - 6);
      });
    };
    var measure = function () {
      if (!IMG || !s.rois.length) { document.getElementById('dn-out').innerHTML = ''; return; }
      var c2 = document.createElement('canvas'); c2.width = IMG.width; c2.height = IMG.height;
      var x2 = c2.getContext('2d'); x2.drawImage(IMG, 0, 0);
      var lanes = Math.max(1, Math.round(LM.num(s.lanes, 1)));
      var names = String(s.names || '').split(',').map(function (x) { return x.trim(); });
      var res = s.rois.map(function (r) {
        var vals = [];
        for (var i = 0; i < lanes; i++) {
          var x0 = Math.round(r.x + r.w * i / lanes), x1 = Math.round(r.x + r.w * (i + 1) / lanes), y0 = Math.round(r.y), y1 = Math.round(r.y + r.h);
          var wd = Math.max(1, x1 - x0), ht = Math.max(1, y1 - y0);
          var data = x2.getImageData(x0, y0, wd, ht).data, sum = 0, border = [];
          for (var yy = 0; yy < ht; yy++) for (var xx = 0; xx < wd; xx++) {
            var p = (yy * wd + xx) * 4, gray = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
            var v = s.invert ? 255 - gray : gray;
            sum += v;
            if (yy < 2 || yy >= ht - 2) border.push(v);
          }
          var bg = M.median(border);
          vals.push(Math.max(0, sum - bg * wd * ht));
        }
        return { name: r.name, vals: vals };
      });
      var ratio = res.length >= 2 ? res[0].vals.map(function (v, i) { return res[1].vals[i] ? v / res[1].vals[i] : NaN; }) : null;
      var rel = ratio ? ratio.map(function (v) { return v / ratio[0]; }) : res[0].vals.map(function (v) { return v / res[0].vals[0]; });
      var laneName = function (i) { return names[i] || (L('Corsia ', 'Lane ') + (i + 1)); };
      document.getElementById('dn-out').innerHTML =
        U.table({
          cols: [L('Corsia', 'Lane')].concat(res.map(function (r) { return { l: r.name, n: true }; })).concat(ratio ? [{ l: res[0].name + '/' + res[1].name, n: true }] : []).concat([{ l: L('Relativo a corsia 1', 'Relative to lane 1'), n: true }]),
          rows: rel.map(function (v, i) { return [esc(laneName(i))].concat(res.map(function (r) { return LM.fmt(r.vals[i], 4); })).concat(ratio ? [LM.fmtL(ratio[i], 4)] : []).concat(['<b>' + LM.fmtL(v, 3) + '</b>']); })
        }) + U.chart.bars({ items: rel.map(function (v, i) { return { k: laneName(i), v: v, c: LM.colorAt(i) }; }) }) +
        '<div class="mini">' + esc(L('Integrazione con sottrazione del fondo locale. Valido solo se le bande non sono saturate (nessun pixel nero pieno).', 'Integrated with local background subtraction. Valid only for non-saturated bands.')) + '</div>' +
        '<div class="row" style="margin-top:8px"><button class="btn sm" id="dn-csv">CSV</button></div>';
      document.getElementById('dn-csv').onclick = function () {
        LM.deliver('densitometria.csv', '\ufeff' + LM.csv([['lane'].concat(res.map(function (r) { return r.name; })).concat(ratio ? ['ratio'] : []).concat(['relative'])].concat(rel.map(function (v, i) {
          return [laneName(i)].concat(res.map(function (r) { return r.vals[i]; })).concat(ratio ? [ratio[i]] : []).concat([v]);
        }))), 'text/csv');
      };
    };
    draw(); measure();
    var pos = function (e) { var b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * cv.width / b.width, y: (e.clientY - b.top) * cv.height / b.height }; };
    var start = null;
    cv.addEventListener('pointerdown', function (e) { if (!IMG) return; start = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
    cv.addEventListener('pointermove', function (e) { if (!start) return; var p = pos(e); draw({ x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) }); });
    cv.addEventListener('pointerup', function (e) {
      if (!start) return; var p = pos(e);
      var r = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
      start = null;
      if (r.w < 5 || r.h < 3) return draw();
      r.name = s.rois.length === 0 ? 'Target' : s.rois.length === 1 ? L('Caricamento', 'Loading') : 'Riga ' + (s.rois.length + 1);
      s.rois.push(r); LM.store.save(); draw(); measure();
    });
    document.getElementById('dn-file').onchange = function () {
      var f = this.files[0]; if (!f) return;
      var rd = new FileReader(); rd.onload = function () { var im = new Image(); im.onload = function () { IMG = im; s.rois = []; LM.store.save(); renderDens(host); }; im.src = rd.result; }; rd.readAsDataURL(f);
    };
    document.getElementById('dn-lanes').onchange = function () { s.lanes = Math.max(1, Math.round(LM.num(this.value, 1))); LM.store.save(); draw(); measure(); };
    document.getElementById('dn-inv').onchange = function () { s.invert = this.checked; LM.store.save(); measure(); };
    document.getElementById('dn-names').addEventListener('input', LM.debounce(function () { s.names = this.value; LM.store.save(); measure(); }, 400));
    document.getElementById('dn-clear').onclick = function () { s.rois = []; LM.store.save(); draw(); measure(); };
  }

  /* ================= module ========================================== */
  var TABS = {
    qpcr: { label: function () { return L('Import qPCR', 'qPCR import'); }, ic: 'qpcr' },
    eff: { label: function () { return L('Efficienza primer', 'Primer efficiency'); }, ic: 'prot' },
    ref: { label: function () { return L('Geni di riferimento', 'Reference genes'); }, ic: 'stats' },
    dens: { label: function () { return L('Densitometria', 'Densitometry'); }, ic: 'wb' }
  };
  LM.datalab = { TABS: TABS, parseExport: parseExport, geNorm: geNorm, ddcqMulti: ddcqMulti, summarize: summarize };
  LM.mod({
    id: 'datalab',
    render: function (view, c) {
      var tab = TABS[c.sub] ? c.sub : 'qpcr';
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(L('Dati dagli strumenti', 'Instrument data')) + '</h1><p>' +
        esc(L('Export qPCR → ΔΔCq con più riferimenti, efficienza dei primer, stabilità dei riferimenti, densitometria da foto.', 'qPCR export → ΔΔCq with several references, primer efficiency, reference stability, densitometry from a photo.')) + '</p></div></div>' +
        '<div class="tabs">' + Object.keys(TABS).map(function (k) {
          return '<button data-go="#/datalab/' + k + '" class="' + (k === tab ? 'on' : '') + '">' + LM.icon(TABS[k].ic) + '<span>' + esc(TABS[k].label()) + '</span></button>';
        }).join('') + '</div><div id="dl-host"></div>';
      var host = document.getElementById('dl-host');
      ({ qpcr: renderImport, eff: renderEff, ref: renderRef, dens: renderDens })[tab](host);
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
