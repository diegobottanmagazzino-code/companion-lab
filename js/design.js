/* design.js — draw the experiment on the real vessel; volumes, mixes and the
   worksheet follow from the layout. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, M = LM.math, UN = LM.units, t = LM.t, esc = LM.esc;
  var D = LM.design = {};
  var d = null;         // current design
  var sel = null;       // selected condition id ('' = eraser)
  var painting = false;
  var tracking = false; // pipetting tracker mode

  function rowName(i) {
    var s = '';
    i = i + 1;
    while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }
  D.rowName = rowName;
  function wellId(r, c) { return rowName(r) + (c + 1); }

  function blank() {
    var v = LM.store.byName('vessels', 'Multiwell 24') || LM.store.list('vessels')[9];
    return {
      id: LM.uid('ds'), name: '', vesselId: v ? v.id : '', volPerWell: v ? v.work * 1000 : 500,
      excess: LM.store.cfg().excess,
      conditions: [
        { id: LM.uid('cd'), name: 'Controllo', color: LM.colorAt(0), dose: '', unit: 'uM', stock: '', stockU: 'mM', vehicle: 'DMSO', vehiclePct: 100, isControl: true },
        { id: LM.uid('cd'), name: 'Trattamento', color: LM.colorAt(1), dose: 10, unit: 'uM', stock: 10, stockU: 'mM', vehicle: 'DMSO', vehiclePct: 100, isControl: false }
      ],
      wells: {}, values: {}, ts: Date.now()
    };
  }
  function vessel() { return LM.store.byId('vessels', d.vesselId) || LM.store.list('vessels')[0]; }
  function cond(id) { return d.conditions.filter(function (c) { return c.id === id; })[0] || null; }

  /* ---------------- computation ------------------------------------ */
  D.compute = function () {
    var v = vessel();
    var volWell = LM.num(d.volPerWell, 0) / 1e6;  // litres
    var exc = LM.num(d.excess, 0) / 100;
    var counts = {};
    Object.keys(d.wells).forEach(function (w) {
      var id = d.wells[w];
      if (id) counts[id] = (counts[id] || 0) + 1;
    });
    var flags = [], steps = [];
    var rows = d.conditions.map(function (c) {
      var n = counts[c.id] || 0;
      var totalVol = n * volWell * (1 + exc);
      var dose = LM.num(c.dose), stock = LM.num(c.stock);
      var stockVol = NaN, mediumVol = totalVol, vehPct = NaN;
      if (isFinite(dose) && isFinite(stock) && stock > 0 && n > 0) {
        var k1 = NaN, k2 = NaN;
        try {
          var dimS = UN.dim(c.stockU), dimD = UN.dim(c.unit);
          if (dimS === dimD) { k1 = UN.toBase(stock, c.stockU); k2 = UN.toBase(dose, c.unit); }
        } catch (e) { }
        if (isFinite(k1) && isFinite(k2) && k1 > 0) {
          stockVol = (k2 / k1) * totalVol;
          mediumVol = totalVol - stockVol;
          vehPct = (stockVol / totalVol) * 100 * (LM.num(c.vehiclePct, 100) / 100);
          steps.push('<b>' + esc(c.name) + '</b> · ' + n + ' ' + (LM.lang === 'en' ? 'wells' : 'pozzetti') + ' \u00d7 ' +
            LM.fmtL(LM.num(d.volPerWell)) + ' \u00b5L + ' + LM.fmtL(LM.num(d.excess)) + '% = ' + UN.showVol(totalVol) +
            ' \u2192 ' + t('sol.take') + ' <b>' + UN.showVol(stockVol) + '</b> ' + (LM.lang === 'en' ? 'of stock' : 'di stock') +
            ' + ' + UN.showVol(mediumVol) + ' ' + (LM.lang === 'en' ? 'of medium' : 'di mezzo'));
          flags = flags.concat(U.checks.volume(stockVol * 1e6, c.name));
          flags = flags.concat(U.checks.vehicle(vehPct, c.vehicle));
        } else if (dose && stock) {
          flags.push({ level: 'warn', text: c.name + ': ' + t('u.badConv') });
        }
      }
      return { c: c, n: n, totalVol: totalVol, stockVol: stockVol, mediumVol: mediumVol, vehPct: vehPct };
    });
    // vehicle controls: the control should carry the highest vehicle % used
    var maxVeh = Math.max.apply(null, rows.map(function (r) { return isFinite(r.vehPct) ? r.vehPct : 0 ; }).concat([0]));
    var ctrl = rows.filter(function (r) { return r.c.isControl && r.n > 0; });
    if (maxVeh > 0 && ctrl.length) {
      ctrl.forEach(function (r) {
        var need = maxVeh / 100 * r.totalVol / (LM.num(r.c.vehiclePct, 100) / 100);
        r.vehicleNeeded = need;
        steps.push('<b>' + esc(r.c.name) + '</b> · ' + t('des.vehicle') + ' ' + LM.fmtL(maxVeh, 3) + '% \u2192 ' +
          (LM.lang === 'en' ? 'add ' : 'aggiungi ') + '<b>' + UN.showVol(need) + '</b> ' + esc(r.c.vehicle || 'DMSO'));
      });
    }
    var used = Object.keys(d.wells).filter(function (w) { return d.wells[w]; }).length;
    var capacity = v ? v.rows * v.cols : 0;
    // stock check against the reagent library
    rows.forEach(function (r) {
      if (!isFinite(r.stockVol)) return;
      var reg = LM.store.reagentByName(r.c.name);
      if (reg && reg.stocks && reg.stocks.length) {
        var st = reg.stocks[0];
        if (isFinite(LM.num(st.amount))) {
          var have = UN.toBase(LM.num(st.amount), st.amountU || 'mL');
          if (have < r.stockVol) flags.push({
            level: 'warn', text: r.c.name + ': ' + t('chk.stockLow', { need: UN.showVol(r.stockVol), have: UN.showVol(have) })
          });
        }
      }
    });
    // pipetting order: medium first, then the lowest dose, then upwards; controls last
    var order = rows.filter(function (r) { return r.n > 0; }).slice().sort(function (a, b) {
      if (a.c.isControl !== b.c.isControl) return a.c.isControl ? -1 : 1;
      return (LM.num(a.c.dose, 0) || 0) - (LM.num(b.c.dose, 0) || 0);
    });
    return { vessel: v, rows: rows, flags: flags, steps: steps, used: used, capacity: capacity, maxVeh: maxVeh, order: order };
  };

  /* ---------------- plate rendering -------------------------------- */
  function plateHTML() {
    var v = vessel();
    if (!v) return '';
    var size = v.cols > 16 ? 20 : (v.cols > 8 ? 30 : 46);
    var html = '<div class="plate-scroll"><div class="plate" style="grid-template-columns:18px repeat(' + v.cols + ',' + size + 'px)">';
    html += '<div></div>';
    for (var c = 0; c < v.cols; c++) html += '<div class="plate-lbl">' + (c + 1) + '</div>';
    for (var r = 0; r < v.rows; r++) {
      html += '<div class="plate-lbl">' + rowName(r) + '</div>';
      for (c = 0; c < v.cols; c++) {
        var id = wellId(r, c);
        var cid = d.wells[id];
        var co = cond(cid);
        var val = d.values[id];
        var trk = tracking ? ((d.done && d.done[id]) ? ' dn' : '') + (id === trackNext() ? ' nx' : '') : '';
        html += '<div class="well' + (v.shape === 'sq' ? ' sq' : '') + (co ? ' has' : '') + trk + '" data-w="' + id + '"' +
          (co ? ' style="background:' + co.color + '"' : '') + ' title="' + esc(id + (co ? ' · ' + co.name : '')) + '">' +
          '<span class="wl">' + (val !== undefined && val !== null && val !== '' ? LM.fmt(val, 3) : (co && v.cols <= 12 ? esc(d.blindOn && d.blind && d.blind[co.id] ? d.blind[co.id] : co.name.slice(0, 3)) : '')) + '</span></div>';
      }
    }
    html += '</div></div>';
    return html;
  }
  function legendHTML() {
    return '<div class="legend">' +
      d.conditions.map(function (c) {
        return '<button class="legend-i' + (sel === c.id ? ' on' : '') + '" data-sel="' + c.id + '">' +
          '<span class="legend-sw" style="background:' + c.color + '"></span>' + esc(d.blindOn && d.blind && d.blind[c.id] ? d.blind[c.id] : c.name) +
          (c.dose !== '' && isFinite(LM.num(c.dose)) ? ' <span class="mini">' + LM.fmtL(LM.num(c.dose)) + ' ' + esc(UN.pretty(c.unit)) + '</span>' : '') +
          '</button>';
      }).join('') +
      '<button class="legend-i' + (sel === '' ? ' on' : '') + '" data-sel="">' +
      '<span class="legend-sw" style="background:var(--line);border:1px solid var(--muted)"></span>' + esc(LM.lang === 'en' ? 'Eraser' : 'Gomma') + '</button>' +
      '</div>';
  }

  /* ---------------- autofill --------------------------------------- */
  function autofill(mode) {
    var v = vessel();
    if (!v) return;
    var active = d.conditions.filter(function (c) { return c.n !== 0; });
    var cs = d.conditions;
    if (!cs.length) return;
    d.wells = {};
    var i, r, c;
    if (mode === 'rows') {
      for (r = 0; r < v.rows; r++) for (c = 0; c < v.cols; c++) d.wells[wellId(r, c)] = cs[r % cs.length].id;
    } else if (mode === 'cols') {
      for (r = 0; r < v.rows; r++) for (c = 0; c < v.cols; c++) d.wells[wellId(r, c)] = cs[c % cs.length].id;
    } else if (mode === 'grad') {
      // one condition per column, replicates down the rows
      for (c = 0; c < v.cols; c++) {
        var cc = cs[Math.min(c, cs.length - 1)];
        for (r = 0; r < v.rows; r++) d.wells[wellId(r, c)] = cc.id;
      }
    } else if (mode === 'repl') {
      var n = Math.max(1, Math.round(LM.num(d.replicates, 3)));
      var k = 0;
      for (r = 0; r < v.rows; r++) {
        for (c = 0; c < v.cols; c++) {
          var idx = Math.floor(k / n);
          if (idx < cs.length) d.wells[wellId(r, c)] = cs[idx].id;
          k++;
        }
      }
    }
    render();
  }

  /* ---------------- plate reader import ----------------------------- */
  function importReader(text) {
    var v = vessel();
    var grid = LM.parseTable(text);
    if (!grid.length) return 0;
    var assigned = 0;
    // shape A: a grid of numbers (optionally with a header row and a row-letter column)
    var first = grid[0];
    var headerRow = first.filter(function (x) { return /^\d+$/.test(x); }).length >= Math.min(v.cols, 3) && isNaN(LM.num(first[0]));
    var body = headerRow ? grid.slice(1) : grid;
    var looksGrid = body.length >= 2 && body[0].length >= 3;
    if (looksGrid) {
      body.forEach(function (rowCells, ri) {
        var offset = 0, rIdx = ri;
        if (/^[A-Za-z]{1,2}$/.test(rowCells[0])) {
          offset = 1;
          rIdx = rowCells[0].toUpperCase().charCodeAt(0) - 65;
        }
        for (var ci = offset; ci < rowCells.length; ci++) {
          var val = LM.num(rowCells[ci]);
          if (!isFinite(val)) continue;
          var id = wellId(rIdx, ci - offset);
          d.values[id] = val; assigned++;
        }
      });
    }
    // shape B: "A1;0.345" pairs
    if (!assigned) {
      grid.forEach(function (cells) {
        if (cells.length < 2) return;
        var w = String(cells[0]).toUpperCase().replace(/\s/g, '');
        if (!/^[A-Z]{1,2}\d{1,2}$/.test(w)) return;
        var val = LM.num(cells[1]);
        if (!isFinite(val)) return;
        d.values[w] = val; assigned++;
      });
    }
    return assigned;
  }

  /* ---------------- worksheet / export ------------------------------ */
  function worksheetRows() {
    var r = D.compute();
    var rows = [[t('des.conditions'), t('cell.wells'), t('des.dose'), t('des.needed') + ' (µL)', t('sol.take') + ' (µL)', t('cell.medium') + ' (µL)', t('ser.vehicle') + ' %']];
    r.rows.forEach(function (x) {
      if (!x.n) return;
      rows.push([x.c.name, x.n, (x.c.dose !== '' ? x.c.dose + ' ' + UN.pretty(x.c.unit) : ''),
      LM.round(x.totalVol * 1e6, 2), isFinite(x.stockVol) ? LM.round(x.stockVol * 1e6, 2) : '',
      isFinite(x.mediumVol) ? LM.round(x.mediumVol * 1e6, 2) : '', isFinite(x.vehPct) ? LM.round(x.vehPct, 3) : '']);
    });
    return rows;
  }
  function mapRows() {
    var v = vessel(), rows = [[''].concat(Array.apply(null, { length: v.cols }).map(function (_, i) { return i + 1; }))];
    for (var r = 0; r < v.rows; r++) {
      var line = [rowName(r)];
      for (var c = 0; c < v.cols; c++) {
        var id = wellId(r, c), co = cond(d.wells[id]);
        var val = d.values[id];
        line.push((co ? co.name : '') + (val !== undefined && val !== '' ? ' [' + val + ']' : ''));
      }
      rows.push(line);
    }
    return rows;
  }

  /* ---------------- render ------------------------------------------ */
  /* ---------------- the senior colleague: layout checks ------------ */
  function isEdge(id, v) {
    var m = id.match(/^([A-Z]+)(\d+)$/); if (!m) return false;
    var r = 0; for (var i = 0; i < m[1].length; i++) r = r * 26 + (m[1].charCodeAt(i) - 64); r -= 1;
    var c = Number(m[2]) - 1;
    return r === 0 || c === 0 || r === v.rows - 1 || c === v.cols - 1;
  }
  function allWells(v) { var a = []; for (var r = 0; r < v.rows; r++) for (var c = 0; c < v.cols; c++) a.push(wellId(r, c)); return a; }
  function edgeOK(v) { return v && v.rows > 2 && v.cols > 2; }
  D.review = function () {
    var v = vessel(), r = D.compute(), out = [];
    var L2 = function (it, en) { return LM.lang === 'en' ? en : it; };
    var used = r.rows.filter(function (x) { return x.n > 0 && !x.c.isEdge; });
    if (!used.length) return out;
    if (!used.some(function (x) { return x.c.isControl; }))
      out.push({ level: 'err', text: L2('Nessun controllo nella piastra.', 'No control on the plate.'), fix: L2('Spunta "controllo" su almeno una condizione.', 'Tick "control" on at least one condition.') });
    used.forEach(function (x) {
      if (x.n < 3) out.push({ level: 'warn', text: x.c.name + ': ' + x.n + L2(' pozzetti', ' wells'), fix: L2('Con meno di 3 repliche la statistica non regge.', 'Fewer than 3 replicates won\'t hold up statistically.') });
    });
    var names = used.map(function (x) { return String(x.c.name).toLowerCase(); }).join(' | ');
    if (/sirna|shrna|\bsi[-\s]/.test(names) && !/(non[-\s]?target|\bntc?\b|scrambl|scr\b|negativ)/.test(names))
      out.push({ level: 'warn', text: L2('Silenziamento senza siRNA non-targeting.', 'Knockdown without a non-targeting siRNA.'), fix: L2('Aggiungi NT e mock (solo reagente di trasfezione).', 'Add NT and mock (transfection reagent only).') });
    if (/sirna|transfe|trasfe|plasmid/.test(names) && !/mock/.test(names))
      out.push({ level: 'info', text: L2('Manca un mock di trasfezione.', 'No transfection mock.'), fix: L2('Serve a separare l\'effetto del reagente da quello del target.', 'It separates reagent effect from target effect.') });
    if (/(lps|ifn|il-?4|il-?10|stimol|pma)/.test(names) && !/(unstim|non stim|basal|m0|ctrl|controllo)/.test(names))
      out.push({ level: 'info', text: L2('Stimolazione senza condizione non stimolata.', 'Stimulation with no unstimulated condition.') });
    if (edgeOK(v)) {
      used.forEach(function (x) {
        var ws = Object.keys(d.wells).filter(function (w) { return d.wells[w] === x.c.id; });
        var e = ws.filter(function (w) { return isEdge(w, v); }).length;
        if (ws.length && e / ws.length > 0.5) out.push({ level: 'warn', text: x.c.name + ': ' + e + '/' + ws.length + L2(' pozzetti sul bordo', ' wells on the edge'), fix: L2('Evaporazione e temperatura falsano il bordo: usa "Bordo con PBS".', 'Evaporation skews the edge: use "PBS border".') });
      });
      var ctl = used.filter(function (x) { return x.c.isControl; }), trt = used.filter(function (x) { return !x.c.isControl; });
      var edgeFrac = function (list) {
        var ws = Object.keys(d.wells).filter(function (w) { return list.some(function (x) { return x.c.id === d.wells[w]; }); });
        return ws.length ? ws.filter(function (w) { return isEdge(w, v); }).length / ws.length : 0;
      };
      if (ctl.length && trt.length && Math.abs(edgeFrac(ctl) - edgeFrac(trt)) > 0.34)
        out.push({ level: 'warn', text: L2('Controlli e trattati hanno esposizioni al bordo diverse.', 'Controls and treated sit on the edge differently.'), fix: L2('Randomizza il layout.', 'Randomize the layout.') });
    }
    return out;
  };

  /* PBS border: perimeter becomes a "barrier" condition, samples move inside */
  function pbsBorder() {
    var v = vessel(); if (!edgeOK(v)) return U.toast(LM.lang === 'en' ? 'Too small for a border' : 'Supporto troppo piccolo per il bordo');
    var b = d.conditions.filter(function (c) { return c.isEdge; })[0];
    if (!b) { b = { id: LM.uid('cd'), name: LM.lang === 'en' ? 'Border (PBS)' : 'Bordo (PBS)', color: '#9aa3ad', dose: '', unit: 'uM', stock: '', stockU: 'mM', vehicle: '', vehiclePct: 100, isControl: false, isEdge: true }; d.conditions.push(b); }
    var moving = [];
    allWells(v).forEach(function (w) { if (isEdge(w, v)) { if (d.wells[w] && d.wells[w] !== b.id) moving.push(d.wells[w]); d.wells[w] = b.id; } });
    var free = allWells(v).filter(function (w) { return !isEdge(w, v) && !d.wells[w]; });
    var lost = 0;
    moving.forEach(function (cid) { var w = free.shift(); if (w) d.wells[w] = cid; else lost++; });
    render();
    U.toast(lost ? (LM.lang === 'en' ? lost + ' wells did not fit inside' : lost + ' pozzetti non stanno dentro') : (LM.lang === 'en' ? 'Border set, samples moved inside' : 'Bordo impostato, campioni spostati all\'interno'));
  }
  /* shuffle the same wells among the same positions (excluding the border) */
  function randomize() {
    var v = vessel();
    var keys = Object.keys(d.wells).filter(function (w) { var c = cond(d.wells[w]); return c && !c.isEdge; });
    var vals = keys.map(function (w) { return d.wells[w]; });
    for (var i = vals.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var tmp = vals[i]; vals[i] = vals[j]; vals[j] = tmp; }
    keys.forEach(function (w, i) { d.wells[w] = vals[i]; });
    d.done = {}; d.doneLog = [];
    d.randomizedAt = Date.now();
    render();
    U.toast(LM.lang === 'en' ? 'Layout randomized (same wells, same counts)' : 'Layout randomizzato (stessi pozzetti, stessi conteggi)');
  }
  /* blind codes: each condition gets a neutral code; the key is kept apart */
  function blindToggle() {
    d.blind = d.blind || {};
    if (!d.blindOn) {
      var pool = 'KQXZJWVHRTMPBLNSDGFC'.split('');
      for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp; }
      d.conditions.forEach(function (c, k) { if (c.isEdge) return; if (!d.blind[c.id]) d.blind[c.id] = pool[k % pool.length] + (k >= pool.length ? k : ''); });
      d.blindOn = true;
    } else d.blindOn = false;
    render();
  }
  function blindKey() {
    return [['Code', 'Condition']].concat(d.conditions.map(function (c) { return [d.blind[c.id] || '', c.name]; }));
  }

  /* pre-flight: what you need on the bench before you start */
  D.preflight = function () {
    var v = vessel(), r = D.compute(), out = [];
    var L2 = function (it, en) { return LM.lang === 'en' ? en : it; };
    var used = r.rows.filter(function (x) { return x.n > 0; });
    var medium = LM.sum(used.filter(function (x) { return !x.c.isEdge; }).map(function (x) { return isFinite(x.mediumVol) ? x.mediumVol : x.totalVol; }));
    var pbs = LM.sum(used.filter(function (x) { return x.c.isEdge; }).map(function (x) { return x.totalVol; }));
    out.push({ id: 'vessel', t: '1 × ' + (v ? v.name : '—') });
    if (medium > 0) out.push({ id: 'medium', t: L2('Terreno: ', 'Medium: ') + UN.showVol(medium * 1.1) + L2(' (con 10% in più)', ' (+10%)') });
    if (pbs > 0) out.push({ id: 'pbs', t: L2('PBS sterile per il bordo: ', 'Sterile PBS for the border: ') + UN.showVol(pbs) });
    used.forEach(function (x) {
      if (isFinite(x.stockVol)) {
        var p = LM.units.pickPipette(x.stockVol * 1e6, LM.store.pipettes());
        out.push({ id: 'st-' + x.c.id, t: x.c.name + ': ' + L2('stock ', 'stock ') + UN.showVol(x.stockVol) + (p && !p.over && !p.under ? ' · ' + p.name : ' · ⚠ ' + L2('fuori range pipette', 'outside pipette range')), warn: !(p && !p.over && !p.under) });
      }
      if (x.vehicleNeeded) out.push({ id: 've-' + x.c.id, t: x.c.name + ': ' + (x.c.vehicle || 'DMSO') + ' ' + UN.showVol(x.vehicleNeeded) });
    });
    var mixes = used.filter(function (x) { return !x.c.isEdge; }).length;
    out.push({ id: 'tubes', t: mixes + L2(' tubi per i mix (uno per condizione)', ' tubes for the mixes (one per condition)') });
    out.push({ id: 'tips', t: '≈ ' + (r.used + mixes * 2) + L2(' puntali (1 per pozzetto + 2 per mix)', ' tips (1 per well + 2 per mix)') });
    out.push({ id: 'warm', t: L2('Terreno a 37 °C, cappa pulita e UV', 'Medium at 37 °C, hood cleaned') });
    return out;
  };
  function reviewHTML() {
    var rv = D.review(), pf = D.preflight();
    d.pre = d.pre || {};
    var ok = pf.filter(function (x) { return d.pre[x.id]; }).length;
    var L2 = function (it, en) { return LM.lang === 'en' ? en : it; };
    return U.card(L2('Il collega anziano', 'The senior colleague'),
      (rv.length ? U.flags(rv) : U.flag('ok', esc(L2('Layout pulito: controlli presenti, repliche sufficienti, niente squilibri sul bordo.', 'Clean layout: controls present, enough replicates, no edge imbalance.')))) +
      '<div class="row" style="margin-top:10px">' +
      '<button class="btn sm" id="de-border">' + esc(L2('Bordo con PBS', 'PBS border')) + '</button>' +
      '<button class="btn sm" id="de-rand">' + esc(L2('Randomizza layout', 'Randomize layout')) + '</button>' +
      '<button class="btn sm' + (d.blindOn ? ' primary' : '') + '" id="de-blind">' + esc(d.blindOn ? L2('Mostra nomi', 'Show names') : L2('Codici in cieco', 'Blind codes')) + '</button>' +
      (d.blind && Object.keys(d.blind).length ? '<button class="btn sm ghost" id="de-key">' + esc(L2('Chiave del cieco (CSV)', 'Blind key (CSV)')) + '</button>' : '') +
      '</div>' +
      (d.randomizedAt ? '<div class="mini" style="margin-top:6px">' + esc(L2('Randomizzato il ', 'Randomized on ') + LM.dt(d.randomizedAt)) + '</div>' : '')) +
      U.card(L2('Pre-flight check', 'Pre-flight check'),
        '<div class="pf">' + pf.map(function (x) {
          return '<label class="pf-i' + (d.pre[x.id] ? ' on' : '') + (x.warn ? ' warn' : '') + '"><input type="checkbox" data-pf="' + x.id + '"' + (d.pre[x.id] ? ' checked' : '') + '><span>' + esc(x.t) + '</span></label>';
        }).join('') + '</div>' +
        '<div class="row" style="margin-top:10px"><div class="bench-prog" style="flex:1;margin:0"><i style="width:' + (ok / pf.length * 100).toFixed(1) + '%"></i></div>' +
        '<span class="mini">' + ok + '/' + pf.length + '</span>' +
        '<button class="btn sm ghost" id="de-pfr">' + esc(L2('Azzera', 'Reset')) + '</button></div>' +
        (ok === pf.length ? U.flag('ok', esc(L2('Tutto pronto. Vai.', 'All set. Go.'))) : ''));
  }
  function wireReview(host, noDelegate) {
    var g = function (id) { return document.getElementById(id); };
    if (g('de-border')) g('de-border').onclick = pbsBorder;
    if (g('de-rand')) g('de-rand').onclick = function () { U.confirm(LM.lang === 'en' ? 'Shuffle the wells?' : 'Rimescolare i pozzetti?', randomize); var y = g('cf-yes'); if (y) y.textContent = 'OK'; };
    if (g('de-blind')) g('de-blind').onclick = blindToggle;
    if (g('de-key')) g('de-key').onclick = function () { LM.deliver(LM.slug(d.name || 'design') + '-chiave-cieco.csv', '\ufeff' + LM.csv(blindKey()), 'text/csv'); };
    if (g('de-pfr')) g('de-pfr').onclick = function () { d.pre = {}; LM.store.save(); render(); };
    if (!noDelegate) LM.on(host, '[data-pf]', 'change', function () { d.pre = d.pre || {}; d.pre[this.getAttribute('data-pf')] = this.checked; LM.store.save(); render(); });
  }

  /* ---------------- pipetting tracker ------------------------------ */
  /* Wells in the order you pipette them: conditions in pipetting order, then
     row by row. Tapping a well (or saying "fatto") marks it as done. */
  function trackSeq() {
    var r = D.compute(), v = vessel(), seq = [];
    if (!v) return seq;
    r.order.forEach(function (x) {
      for (var ri = 0; ri < v.rows; ri++) for (var ci = 0; ci < v.cols; ci++) {
        var w = wellId(ri, ci);
        if (d.wells[w] === x.c.id) seq.push(w);
      }
    });
    return seq;
  }
  function trackNext() {
    var seq = trackSeq();
    d.done = d.done || {};
    for (var i = 0; i < seq.length; i++) if (!d.done[seq[i]]) return seq[i];
    return null;
  }
  function L(it, en) { return LM.lang === 'en' ? en : it; }
  function trackSpeak() {
    var w = trackNext();
    if (!w) return LM.voice.say(L('Piastra completata', 'Plate complete'));
    var c = cond(d.wells[w]);
    LM.voice.say((c ? c.name + ', ' : '') + w.split('').join(' ') + ', ' + LM.voice.speakable(LM.fmtL(LM.num(d.volPerWell)) + ' µL'));
  }
  function trackMark(w, on) {
    d.done = d.done || {}; d.doneLog = d.doneLog || [];
    if (on) { d.done[w] = Date.now(); d.doneLog.push(w); }
    else { delete d.done[w]; d.doneLog = d.doneLog.filter(function (x) { return x !== w; }); }
    LM.store.save();
  }
  function trackCmd(cmd) {
    if (cmd === 'done') { var w = trackNext(); if (w) trackMark(w, true); render(); trackSpeak(); }
    if (cmd === 'back') { var last = (d.doneLog || []).slice(-1)[0]; if (last) trackMark(last, false); render(); trackSpeak(); }
    if (cmd === 'repeat') trackSpeak();
    if (cmd === 'stop') render();
  }
  function trackerHTML() {
    var seq = trackSeq(), done = seq.filter(function (w) { return d.done && d.done[w]; }).length;
    var nxt = trackNext(), c = nxt ? cond(d.wells[nxt]) : null;
    var r = D.compute();
    var per = r.order.map(function (x) {
      var ws = seq.filter(function (w) { return d.wells[w] === x.c.id; });
      var dn = ws.filter(function (w) { return d.done && d.done[w]; }).length;
      return '<span class="trk-chip' + (dn === ws.length ? ' ok' : '') + '"><span class="legend-sw" style="background:' + x.c.color + '"></span>' +
        esc(x.c.name) + ' <b>' + dn + '/' + ws.length + '</b></span>';
    }).join('');
    return '<div class="card trk">' +
      '<div class="trk-top"><div><div class="mini">' + esc(L('Tracker di pipettaggio', 'Pipetting tracker')) + '</div>' +
      '<h2>' + (nxt ? esc(L('Ora: ', 'Now: ')) + '<span class="trk-w">' + nxt + '</span>' : esc(L('Piastra completata ✓', 'Plate complete ✓'))) + '</h2>' +
      (c ? '<div class="trk-what"><span class="legend-sw" style="background:' + c.color + '"></span>' + esc(c.name) + ' · <b>' + esc(LM.fmtL(LM.num(d.volPerWell))) + ' µL</b></div>' : '') +
      '</div><div class="trk-count"><b>' + done + '</b>/' + seq.length + '</div></div>' +
      '<div class="bench-prog"><i style="width:' + (seq.length ? done / seq.length * 100 : 0).toFixed(1) + '%"></i></div>' +
      '<div class="trk-chips">' + per + '</div>' +
      '<div class="row" style="margin-top:12px">' +
      '<button class="btn primary" id="trk-done"' + (nxt ? '' : ' disabled') + '>' + esc(L('Fatto, prossimo', 'Done, next')) + '</button>' +
      '<button class="btn" id="trk-undo">' + esc(L('Annulla ultimo', 'Undo last')) + '</button>' +
      LM.voice.micBtn() + '<span class="spacer"></span>' +
      '<button class="btn ghost danger" id="trk-reset">' + esc(L('Azzera', 'Reset')) + '</button>' +
      '<button class="btn" id="trk-exit">' + esc(L('Esci dal tracker', 'Exit tracker')) + '</button></div>' +
      LM.voice.helpHTML() +
      '<div class="mini" style="margin-top:6px">' + esc(L('Tocca un pozzetto per segnarlo o toglierlo. Il pozzetto che lampeggia è il prossimo.', 'Tap a well to mark or unmark it. The pulsing well is next.')) + '</div>' +
      '</div>';
  }
  function renderTracker(host) {
    host.innerHTML = trackerHTML() + U.card(null, plateHTML() + legendHTML());
    LM.on(host, '.well', 'click', function () {
      var w = this.getAttribute('data-w');
      if (!d.wells[w]) return;
      trackMark(w, !(d.done && d.done[w]));
      render();
    });
    document.getElementById('trk-done').onclick = function () { trackCmd('done'); };
    document.getElementById('trk-undo').onclick = function () { trackCmd('back'); };
    document.getElementById('trk-reset').onclick = function () { d.done = {}; d.doneLog = []; LM.store.save(); render(); };
    document.getElementById('trk-exit').onclick = function () { tracking = false; if (LM.voice.on) LM.voice.stop(); render(); };
    host.querySelector('[data-mic]').onclick = function () { LM.voice.toggle(trackCmd); if (LM.voice.on) trackSpeak(); };
    LM.voice.paint();
    var nx = host.querySelector('.well.nx');
    if (nx && nx.scrollIntoView) try { nx.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { }
  }
  D.isTracking = function () { return tracking; };

  function render() {
    var old = document.getElementById('des-host');
    if (!old) return;
    // replace the node so previously delegated listeners do not stack up
    var host = old.cloneNode(false);
    old.parentNode.replaceChild(host, old);
    if (tracking) return renderTracker(host);
    var v = vessel();
    var r = D.compute();
    var vessels = LM.store.list('vessels').map(function (x) { return { v: x.id, l: x.name }; });

    host.innerHTML =
      U.card(null,
        '<div class="grid g4">' +
        U.field({ label: t('ui.name'), id: 'de-name', value: d.name, ph: LM.lang === 'en' ? 'Dose-response IL-6' : 'Dose-risposta IL-6' }) +
        U.field({ label: t('des.vessel'), id: 'de-vessel', type: 'select', value: d.vesselId, options: vessels }) +
        U.field({ label: t('des.volPerWell') + ' (µL)', id: 'de-vol', numeric: true, value: d.volPerWell, hint: v ? LM.fmt(v.work * 1000) + ' µL ' + t('ui.useDefault') : '' }) +
        U.field({ label: t('set.excess') + ' (%)', id: 'de-exc', numeric: true, value: d.excess }) +
        '</div>' +
        '<div class="row no-print" style="margin-bottom:10px">' +
        '<span class="mini">' + esc(t('des.fill')) + ':</span>' +
        '<button class="btn sm" data-fill="rows">' + esc(t('des.fill.rows')) + '</button>' +
        '<button class="btn sm" data-fill="cols">' + esc(t('des.fill.cols')) + '</button>' +
        '<button class="btn sm" data-fill="grad">' + esc(t('des.fill.grad')) + '</button>' +
        '<button class="btn sm" data-fill="repl">' + esc(t('des.fill.repl')) + '</button>' +
        '<input class="inp num" id="de-repl" style="width:52px" value="' + esc(d.replicates || 3) + '" title="' + esc(t('des.replicates')) + '">' +
        '<span class="spacer"></span>' +
        '<button class="btn sm ghost danger" id="de-clear">' + esc(t('des.clearPlate')) + '</button></div>' +
        plateHTML() + legendHTML() +
        '<div class="mini no-print" style="margin-top:8px">' + esc(t('des.paint')) + '</div>') +

      U.card(t('des.conditions'),
        '<div class="tb-wrap"><table class="tb"><thead><tr><th></th><th>' + esc(t('ui.name')) + '</th>' +
        '<th class="n">' + esc(t('des.dose')) + '</th><th></th><th class="n">' + esc(t('u.stock')) + '</th><th></th>' +
        '<th>' + esc(t('des.vehicle')) + '</th><th>' + esc(t('des.isControl')) + '</th><th class="n">' + esc(t('cell.wells')) + '</th><th></th></tr></thead><tbody>' +
        d.conditions.map(function (c, i) {
          return '<tr><td><input type="color" value="' + esc(c.color) + '" data-i="' + i + '" data-k="color" style="width:28px;height:24px;border:0;background:none;padding:0"></td>' +
            '<td><input class="inp" data-i="' + i + '" data-k="name" value="' + esc(c.name) + '"></td>' +
            '<td class="n" style="max-width:90px"><input class="inp num" data-i="' + i + '" data-k="dose" inputmode="decimal" value="' + esc(c.dose) + '"></td>' +
            '<td>' + '<select class="inp" data-i="' + i + '" data-k="unit">' + UN.CONC.map(function (u) {
              return '<option value="' + u + '"' + (u === c.unit ? ' selected' : '') + '>' + esc(UN.pretty(u)) + '</option>';
            }).join('') + '</select></td>' +
            '<td class="n" style="max-width:90px"><input class="inp num" data-i="' + i + '" data-k="stock" inputmode="decimal" value="' + esc(c.stock) + '"></td>' +
            '<td>' + '<select class="inp" data-i="' + i + '" data-k="stockU">' + UN.CONC.map(function (u) {
              return '<option value="' + u + '"' + (u === c.stockU ? ' selected' : '') + '>' + esc(UN.pretty(u)) + '</option>';
            }).join('') + '</select></td>' +
            '<td style="max-width:90px"><input class="inp" data-i="' + i + '" data-k="vehicle" value="' + esc(c.vehicle || '') + '"></td>' +
            '<td><input type="checkbox" data-i="' + i + '" data-chk="isControl"' + (c.isControl ? ' checked' : '') + '></td>' +
            '<td class="n" data-wellcount="' + i + '">' + (r.rows[i] ? r.rows[i].n : 0) + '</td>' +
            '<td><button class="btn sm ghost danger" data-crm="' + i + '">&times;</button></td></tr>';
        }).join('') +
        '</tbody></table><div class="tb-foot"><button class="btn sm" id="de-addc">' + esc(t('des.addCondition')) + '</button>' +
        '<span class="mini">' + r.used + ' / ' + r.capacity + ' ' + esc(LM.lang === 'en' ? 'wells used' : 'pozzetti usati') + '</span></div></div>') +

      '<div id="des-sum">' + summaryHTML() + '</div>' +
      '<div id="des-rev">' + reviewHTML() + '</div>' +
      (Object.keys(d.values).length ? readerSummary() : '');

    wire();
    wireReview(host);
  }

  function summaryHTML() {
    var r = D.compute();
    return U.card(t('des.summary'),
        U.table({
          cols: [t('des.conditions'), { l: t('cell.wells'), n: true }, { l: t('des.needed'), n: true },
          { l: t('sol.take'), n: true }, { l: t('cell.medium'), n: true }, { l: t('ser.vehicle'), n: true }],
          rows: r.rows.filter(function (x) { return x.n > 0; }).map(function (x) {
            return ['<span class="legend-sw" style="display:inline-block;background:' + x.c.color + '"></span> ' + esc(x.c.name),
              x.n, UN.showVol(x.totalVol),
            isFinite(x.stockVol) ? '<b>' + UN.showVol(x.stockVol) + '</b>' : (x.vehicleNeeded ? '<b>' + UN.showVol(x.vehicleNeeded) + '</b> <span class="mini">' + esc(x.c.vehicle) + '</span>' : '—'),
            isFinite(x.mediumVol) ? UN.showVol(x.mediumVol) : '—',
            isFinite(x.vehPct) ? LM.fmtL(x.vehPct, 3) + '%' : (x.c.isControl && r.maxVeh ? LM.fmtL(r.maxVeh, 3) + '%' : '—')];
          })
        }) +
        (r.order.length ? '<div class="card-sub" style="margin-top:10px"><b>' + esc(t('des.pipOrder')) + ':</b> ' +
          r.order.map(function (x) { return esc(x.c.name); }).join(' \u2192 ') + '</div>' : '') +
        U.flags(r.flags) + U.steps(r.steps) +
        '<div class="row no-print" style="margin-top:10px">' +
        '<button class="btn sm" data-dact="record">' + esc(t('ui.record')) + '</button>' +
        '<button class="btn sm" data-dact="save">' + esc(t('des.saveDesign')) + '</button>' +
        '<button class="btn sm" data-dact="load">' + esc(t('des.designs')) + '</button>' +
        '<button class="btn sm primary" data-dact="track">' + LM.icon('design') + esc(LM.lang === 'en' ? 'Pipetting tracker' : 'Tracker di pipettaggio') + '</button>' +
        '<button class="btn sm" data-dact="bench">' + esc(t('bench.send')) + '</button>' +
        '<button class="btn sm" data-dact="print">' + esc(t('ui.print')) + '</button>' +
        '<button class="btn sm" data-dact="csv">CSV</button>' +
        '<button class="btn sm" data-dact="map">' + esc(t('des.map')) + ' CSV</button>' +
        '<button class="btn sm ghost" data-dact="reader">' + esc(t('des.readerImport')) + '</button>' +
        '</div>');
  }

  function readerSummary() {
    var r = D.compute();
    var byCond = {};
    Object.keys(d.values).forEach(function (w) {
      var cid = d.wells[w];
      if (!cid) return;
      (byCond[cid] = byCond[cid] || []).push(LM.num(d.values[w]));
    });
    var rows = Object.keys(byCond).map(function (cid) {
      var c = cond(cid), vals = byCond[cid].filter(isFinite);
      return [esc(c ? c.name : cid), vals.length, LM.fmtL(M.mean(vals), 5), LM.fmtL(M.sd(vals), 4), LM.fmtL(M.cv(vals), 3) + '%'];
    });
    return U.card(t('des.readerImport'),
      U.table({ cols: [t('des.conditions'), { l: 'n', n: true }, { l: LM.lang === 'en' ? 'Mean' : 'Media', n: true }, { l: 'SD', n: true }, { l: 'CV', n: true }], rows: rows }) +
      U.chart.bars({ items: rows.map(function (x, i) { return { k: x[0], v: LM.num(x[2]), c: (cond(Object.keys(byCond)[i]) || {}).color }; }) } ) +
      '<div class="row no-print" style="margin-top:8px"><button class="btn sm ghost" id="de-clearvals">' + esc(t('ui.clear')) + '</button></div>');
  }

  function wire() {
    var host = document.getElementById('des-host');
    // painting
    var paint = function (el) {
      var w = el.getAttribute('data-w');
      if (!w) return;
      if (sel === '' || sel === null) delete d.wells[w];
      else d.wells[w] = sel;
      var co = cond(d.wells[w]);
      el.className = 'well' + (vessel().shape === 'sq' ? ' sq' : '') + (co ? ' has' : '');
      el.style.background = co ? co.color : '';
      var lab = el.querySelector('.wl');
      if (lab) lab.textContent = (d.values[w] !== undefined && d.values[w] !== '' ? LM.fmt(d.values[w], 3) : (co && vessel().cols <= 12 ? co.name.slice(0, 3) : ''));
      LM.store.save();
    };
    LM.on(host, '.well', 'pointerdown', function (e) {
      if (sel === null) sel = d.conditions.length ? d.conditions[0].id : '';
      painting = true; paint(this); e.preventDefault();
    });
    LM.on(host, '.well', 'pointerenter', function () { if (painting) paint(this); });
    document.addEventListener('pointerup', function () {
      if (painting) { painting = false; refreshSummary(); }
    });
    LM.on(host, '[data-sel]', 'click', function () {
      sel = this.getAttribute('data-sel');
      LM.$$('[data-sel]', host).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-sel') === sel); });
    });
    // fields
    var bindF = function (id, key) {
      var el = document.getElementById(id);
      if (!el) return;
      var set = function () { d[key] = el.value; LM.store.save(); refreshSummary(); };
      el.addEventListener('input', LM.debounce(set, 250));
      el.addEventListener('change', set);
    };
    bindF('de-name', 'name'); bindF('de-vol', 'volPerWell'); bindF('de-exc', 'excess'); bindF('de-repl', 'replicates');
    document.getElementById('de-vessel').onchange = function () {
      d.vesselId = this.value;
      var v = vessel();
      if (v) d.volPerWell = LM.round(v.work * 1000, 2);
      d.wells = {}; d.values = {};
      render();
    };
    LM.on(host, '[data-k]', 'input', function () {
      var c = d.conditions[Number(this.getAttribute('data-i'))];
      if (!c) return;
      c[this.getAttribute('data-k')] = this.value;
      if (this.getAttribute('data-k') === 'color' || this.getAttribute('data-k') === 'name') render();
      else refreshSummary();
    });
    LM.on(host, 'select[data-k]', 'change', function () {
      var c = d.conditions[Number(this.getAttribute('data-i'))];
      c[this.getAttribute('data-k')] = this.value;
      refreshSummary();
    });
    LM.on(host, '[data-chk]', 'change', function () {
      d.conditions[Number(this.getAttribute('data-i'))].isControl = this.checked;
      refreshSummary();
    });
    LM.on(host, '[data-crm]', 'click', function () {
      var i = Number(this.getAttribute('data-crm'));
      var id = d.conditions[i].id;
      d.conditions.splice(i, 1);
      Object.keys(d.wells).forEach(function (w) { if (d.wells[w] === id) delete d.wells[w]; });
      if (sel === id) sel = null;
      render();
    });
    document.getElementById('de-addc').onclick = function () {
      d.conditions.push({
        id: LM.uid('cd'), name: (LM.lang === 'en' ? 'Condition ' : 'Condizione ') + (d.conditions.length + 1),
        color: LM.colorAt(d.conditions.length), dose: '', unit: 'uM', stock: '', stockU: 'mM', vehicle: 'DMSO', vehiclePct: 100, isControl: false
      });
      render();
    };
    document.getElementById('de-clear').onclick = function () { d.wells = {}; d.values = {}; render(); };
    LM.on(host, '[data-fill]', 'click', function () { autofill(this.getAttribute('data-fill')); });
    var cv = document.getElementById('de-clearvals');
    if (cv) cv.onclick = function () { d.values = {}; render(); };

    LM.on(host, '[data-dact]', 'click', function () {
      var a = this.getAttribute('data-dact');
      var r = D.compute();
      var entry = function () {
        return {
          module: 'design', sub: '', title: d.name || t('des.title'),
          summary: (r.vessel ? r.vessel.name + ' · ' : '') + r.used + ' ' + (LM.lang === 'en' ? 'wells' : 'pozzetti') + ' · ' +
            r.rows.filter(function (x) { return x.n; }).map(function (x) { return x.c.name; }).join(', '),
          kpis: r.rows.filter(function (x) { return x.n && isFinite(x.stockVol); }).map(function (x) {
            return { k: x.c.name, v: UN.showVol(x.stockVol) };
          }), inputs: LM.clone(d), steps: r.steps, flags: r.flags
        };
      };
      if (a === 'track') {
        if (!r.used) return U.toast(LM.lang === 'en' ? 'Paint some wells first' : 'Prima colora qualche pozzetto');
        tracking = true; render(); window.scrollTo(0, 0); return;
      }
      if (a === 'record') { LM.history.log(entry()); U.toast(t('ui.recorded')); }
      if (a === 'print') U.printOrCopy();
      if (a === 'csv') LM.deliver(LM.slug(d.name || 'design') + '.csv', '\ufeff' + LM.csv(worksheetRows()), 'text/csv');
      if (a === 'map') LM.deliver(LM.slug(d.name || 'design') + '-mappa.csv', '\ufeff' + LM.csv(mapRows()), 'text/csv');
      if (a === 'bench') {
        LM.bench.start(r.order.map(function (x) {
          return {
            text: x.c.name + ' (' + x.n + ' ' + (LM.lang === 'en' ? 'wells' : 'pozzetti') + ')',
            value: isFinite(x.stockVol) ? UN.showVol(x.stockVol) : (x.vehicleNeeded ? UN.showVol(x.vehicleNeeded) : UN.showVol(x.totalVol))
          };
        }), d.name || t('des.title'));
      }
      if (a === 'save') {
        d.ts = Date.now();
        LM.store.upsert('designs', LM.clone(d));
        LM.history.log(entry());
        U.toast(t('ui.saved'));
      }
      if (a === 'load') {
        var list = LM.store.list('designs');
        if (!list.length) return U.toast(t('ui.noresults'));
        var sheet = U.sheet(t('des.designs'), '<div class="sw-list">' + list.map(function (x) {
          return '<div class="sw-row"><div class="sw-t">' + esc(x.name || t('ui.untitled')) + '<small>' + esc(LM.dt(x.ts)) + '</small></div>' +
            '<button class="btn sm" data-dl="' + x.id + '">' + esc(t('ui.load')) + '</button>' +
            '<button class="btn sm ghost danger" data-dd="' + x.id + '">&times;</button></div>';
        }).join('') + '</div>');
        LM.on(sheet, '[data-dl]', 'click', function () {
          d = LM.clone(LM.store.byId('designs', this.getAttribute('data-dl')));
          U.closeSheet(); render();
        });
        LM.on(sheet, '[data-dd]', 'click', function () {
          LM.store.remove('designs', this.getAttribute('data-dd')); U.closeSheet();
        });
      }
      if (a === 'reader') {
        U.sheet(t('des.readerImport'),
          '<p class="mini">' + esc(t('des.readerPaste')) + '</p>' +
          U.field({ id: 'de-paste', type: 'textarea', ph: 'A\t0.123\t0.456\nB\t0.234\t0.567' }),
          '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button>' +
          '<button class="btn primary" id="de-paste-ok">' + esc(t('ui.import')) + '</button>');
        document.getElementById('de-paste-ok').onclick = function () {
          var n = importReader(document.getElementById('de-paste').value);
          U.closeSheet();
          U.toast(n ? t('des.readerDone') + ' (' + n + ')' : t('ui.noresults'));
          render();
        };
      }
    });
  }

  function refreshSummary() {
    var box = document.getElementById('des-sum');
    if (!box) return render();
    box.innerHTML = summaryHTML();
    var rv = document.getElementById('des-rev');
    if (rv) { rv.innerHTML = reviewHTML(); wireReview(rv, true); }
    var r = D.compute();
    LM.$$('#des-host [data-wellcount]').forEach(function (td, i) {
      td.textContent = r.rows[i] ? r.rows[i].n : 0;
    });
    LM.store.save();
  }

  LM.mod({
    id: 'design',
    render: function (view) {
      var st = LM.store.get();
      st.work = st.work || {};
      var restored = LM.history.takeRestore('design');
      if (restored) d = restored;
      if (!d) d = st.work.design || blank();
      st.work.design = d;
      LM.store.save();
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('des.title')) + '</h1><p>' + esc(t('des.sub')) + '</p></div></div>' +
        '<div id="des-host"></div>';
      render();
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
