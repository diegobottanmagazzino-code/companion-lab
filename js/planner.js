/* planner.js — plan backwards from the readout, keep cultures off the weekend,
   and keep a log of every cell line (passages, splits, doubling time). */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, t = LM.t, esc = LM.esc;
  var L = function (it, en) { return LM.lang === 'en' ? en : it; };
  var H = 3600 * 1000;

  function W() { var s = LM.store.get(); s.work = s.work || {}; s.work.planner = s.work.planner || {}; return s.work.planner; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toLocalInput(ts) { var d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function fromLocalInput(v) { var d = new Date(v); return isFinite(d.getTime()) ? d.getTime() : NaN; }
  function fmtWhen(ts) {
    return new Date(ts).toLocaleString(LM.lang === 'en' ? 'en-GB' : 'it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  function isWeekend(ts) { var g = new Date(ts).getDay(); return g === 0 || g === 6; }
  function isNight(ts, s) { var h = new Date(ts).getHours() + new Date(ts).getMinutes() / 60; return h < (s.dayStart || 8) || h >= (s.dayEnd || 19); }
  function nextMorning(ts, s) {
    var d = new Date(ts); d.setMinutes(0, 0, 0);
    d.setHours(s.dayStart || 8);
    if (d.getTime() <= ts) d.setDate(d.getDate() + 1);
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    return d.getTime();
  }

  /* ================= backward planner ================================ */
  var TEMPLATES = [
    { n: 'THP-1 → macrofagi polarizzati', p: [['Semina con PMA', 24], ['Riposo senza PMA', 24], ['Polarizzazione (LPS+IFN-γ / IL-4 / IL-10)', 24], ['Trattamento farmaco', 24]] },
    { n: 'siRNA su C2C12 + differenziamento', p: [['Semina', 24], ['Trasfezione in Opti-MEM', 6], ['Cambio terreno', 42], ['Switch a terreno di differenziamento', 72]] },
    { n: 'Stimolazione PBMC', p: [['Isolamento e semina', 2], ['Pre-trattamento', 1], ['Stimolazione', 24]] },
    { n: 'Western blot', p: [['Corsa SDS-PAGE', 1.5], ['Trasferimento', 1], ['Blocco', 1], ['Primario overnight 4 °C', 16], ['Lavaggi + secondario', 1.5]] }
  ];
  function planState() {
    var w = W();
    if (!w.back) {
      var tgt = nextMorning(Date.now() + 4 * 24 * H, { dayStart: 10 });
      w.back = { target: tgt, phases: TEMPLATES[0].p.map(function (x) { return { name: x[0], h: x[1] }; }), dayStart: 8, dayEnd: 19, name: TEMPLATES[0].n };
    }
    return w.back;
  }
  function computeBack(s) {
    var end = LM.num(s.target), out = [], cur = end;
    for (var i = s.phases.length - 1; i >= 0; i--) {
      var p = s.phases[i], hrs = LM.num(p.h, 0);
      var start = cur - hrs * H;
      out.unshift({ name: p.name, h: hrs, start: start, end: cur, i: i });
      cur = start;
    }
    out.forEach(function (o) {
      o.flags = [];
      if (isWeekend(o.start)) o.flags.push(L('weekend', 'weekend'));
      else if (isNight(o.start, s)) o.flags.push(L('fuori orario', 'off hours'));
    });
    return { rows: out, start: cur, end: end };
  }
  function icsFor(rows, title) {
    var z = function (ts) { return new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); };
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Companion Lab//IT'];
    rows.forEach(function (r) {
      lines.push('BEGIN:VEVENT', 'UID:' + LM.uid('ev') + '@companionlab', 'DTSTAMP:' + z(Date.now()),
        'DTSTART:' + z(r.start), 'DTEND:' + z(Math.max(r.start + 15 * 60000, Math.min(r.end, r.start + 30 * 60000))),
        'SUMMARY:' + (title ? title + ' — ' : '') + r.name, 'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY', 'DESCRIPTION:' + r.name, 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }
  function renderBack(host) {
    var s = planState(), r = computeBack(s);
    var bad = r.rows.filter(function (x) { return x.flags.length; });
    host.innerHTML =
      U.card(L('Obiettivo', 'Goal'),
        '<div class="grid g3">' +
        U.field({ id: 'pb-name', label: L('Esperimento', 'Experiment'), value: s.name }) +
        '<label class="f"><span class="lb">' + esc(L('Lettura / fine esperimento', 'Readout / end')) + '</span><input class="inp" type="datetime-local" id="pb-target" value="' + toLocalInput(s.target) + '"></label>' +
        '<label class="f"><span class="lb">' + esc(L('Modello', 'Template')) + '</span><select class="inp" id="pb-tpl"><option value="">—</option>' +
        TEMPLATES.map(function (x, i) { return '<option value="' + i + '">' + esc(x.n) + '</option>'; }).join('') + '</select></label>' +
        '</div>' +
        '<div class="grid g3">' +
        U.field({ id: 'pb-ds', label: L('Inizio giornata (ora)', 'Day starts (h)'), numeric: true, value: s.dayStart }) +
        U.field({ id: 'pb-de', label: L('Fine giornata (ora)', 'Day ends (h)'), numeric: true, value: s.dayEnd }) +
        '</div>') +
      U.card(L('Fasi (dalla prima all\'ultima)', 'Phases (first to last)'),
        '<div class="tb-wrap"><table class="tb"><thead><tr><th>#</th><th>' + esc(L('Fase', 'Phase')) + '</th><th class="n">' + esc(L('Durata (h)', 'Duration (h)')) + '</th><th>' + esc(L('Inizio', 'Start')) + '</th><th></th><th></th></tr></thead><tbody>' +
        r.rows.map(function (x) {
          return '<tr class="' + (x.flags.length ? 'pl-bad' : '') + '"><td class="num">' + (x.i + 1) + '</td>' +
            '<td><input class="inp" data-pi="' + x.i + '" data-pk="name" value="' + esc(x.name) + '"></td>' +
            '<td class="n" style="max-width:90px"><input class="inp num" data-pi="' + x.i + '" data-pk="h" value="' + esc(x.h) + '"></td>' +
            '<td><b>' + esc(fmtWhen(x.start)) + '</b></td>' +
            '<td>' + x.flags.map(function (f) { return '<span class="tag me">' + esc(f) + '</span>'; }).join('') + '</td>' +
            '<td><button class="btn sm ghost danger" data-prm="' + x.i + '">&times;</button></td></tr>';
        }).join('') +
        '</tbody></table><div class="tb-foot"><button class="btn sm" id="pb-add">' + esc(L('Aggiungi fase', 'Add phase')) + '</button>' +
        '<span class="spacer"></span><span class="mini">' + esc(L('Si parte: ', 'Start: ')) + '<b>' + esc(fmtWhen(r.start)) + '</b></span></div></div>' +
        (bad.length ? U.flag('warn', esc(L(bad.length + ' fasi cadono fuori orario o nel weekend. ', bad.length + ' phases fall off hours or on a weekend. ')) +
          '<em>' + esc(L('Sposta la lettura o accorcia/allunga una fase di attesa (riposo, overnight).', 'Move the readout or stretch a waiting phase (rest, overnight).')) + '</em>') +
          '<div class="row" style="margin-top:8px"><button class="btn sm" id="pb-fix">' + esc(L('Trova la lettura più vicina senza conflitti', 'Find the nearest conflict-free readout')) + '</button></div>'
          : U.flag('ok', esc(L('Tutte le fasi cadono in orario di lavoro, nei giorni feriali.', 'Every phase starts in working hours on a weekday.')))) +
        '<div class="row" style="margin-top:12px"><button class="btn sm primary" id="pb-ics">' + LM.icon('history') + esc(L('Esporta nel calendario (.ics)', 'Export to calendar (.ics)')) + '</button>' +
        '<button class="btn sm" id="pb-log">' + esc(t('ui.record')) + '</button></div>');
    var save = function () { LM.store.save(); };
    document.getElementById('pb-name').oninput = function () { s.name = this.value; save(); };
    document.getElementById('pb-target').onchange = function () { var v = fromLocalInput(this.value); if (isFinite(v)) { s.target = v; save(); renderBack(host); } };
    document.getElementById('pb-ds').onchange = function () { s.dayStart = LM.num(this.value, 8); save(); renderBack(host); };
    document.getElementById('pb-de').onchange = function () { s.dayEnd = LM.num(this.value, 19); save(); renderBack(host); };
    document.getElementById('pb-tpl').onchange = function () {
      var tp = TEMPLATES[Number(this.value)]; if (!tp) return;
      s.phases = tp.p.map(function (x) { return { name: x[0], h: x[1] }; }); s.name = tp.n; save(); renderBack(host);
    };
    LM.on(host, '[data-pk]', 'change', function () {
      var p = s.phases[Number(this.getAttribute('data-pi'))]; p[this.getAttribute('data-pk')] = this.getAttribute('data-pk') === 'h' ? LM.num(this.value, 0) : this.value;
      save(); renderBack(host);
    });
    LM.on(host, '[data-prm]', 'click', function () { s.phases.splice(Number(this.getAttribute('data-prm')), 1); save(); renderBack(host); });
    document.getElementById('pb-add').onclick = function () { s.phases.push({ name: L('Nuova fase', 'New phase'), h: 1 }); save(); renderBack(host); };
    var fix = document.getElementById('pb-fix');
    if (fix) fix.onclick = function () {
      // slide the readout in 1 h steps (up to 10 days) until no phase starts off hours
      var base = s.target;
      for (var k = 1; k <= 240; k++) {
        var cand = Object.assign({}, s, { target: base + k * H });
        if (!computeBack(cand).rows.some(function (x) { return x.flags.length; })) { s.target = cand.target; save(); renderBack(host); return U.toast(L('Lettura spostata a ', 'Readout moved to ') + fmtWhen(s.target)); }
      }
      U.toast(L('Nessuna soluzione entro 10 giorni: cambia una durata', 'No fit within 10 days: change a duration'));
    };
    document.getElementById('pb-ics').onclick = function () { LM.deliver(LM.slug(s.name || 'piano') + '.ics', icsFor(r.rows, s.name), 'text/calendar'); };
    document.getElementById('pb-log').onclick = function () {
      LM.history.log({ module: 'planner', sub: 'back', title: s.name || L('Piano', 'Plan'), summary: fmtWhen(r.start) + ' → ' + fmtWhen(r.end),
        kpis: [], inputs: LM.clone(s), steps: r.rows.map(function (x) { return esc(fmtWhen(x.start)) + ' · ' + esc(x.name); }) });
      U.toast(t('ui.recorded'));
    };
  }

  /* ================= anti-weekend ==================================== */
  /* Exponential growth with a lag: N(t) = N0 · 2^((t − lag)/Td) for t > lag. */
  function growthT(N0, Nt, Td, lag) { return lag + Td * Math.log(Nt / N0) / Math.LN2; }
  function wkState() {
    var w = W();
    if (!w.wk) w.wk = { lineId: '', td: 24, lag: 12, area: 75, confl: 1.2e5, target: 80, seed: 1e4, start: Date.now() };
    return w.wk;
  }
  function renderWk(host) {
    var s = wkState();
    var lines = LM.store.list('lines');
    var sat = LM.num(s.confl) * LM.num(s.area);           // cells at 100 %
    var Nt = sat * LM.num(s.target) / 100;
    var N0 = LM.num(s.seed) * LM.num(s.area);
    var hrs = growthT(N0, Nt, LM.num(s.td), LM.num(s.lag));
    var when = s.start + hrs * H;
    var bad = isWeekend(when) || isNight(when, { dayStart: 8, dayEnd: 19 });
    // densities that land the target on the next working mornings
    var opts = [];
    var d0 = new Date(s.start); d0.setHours(9, 0, 0, 0);
    for (var k = 1; k <= 9 && opts.length < 5; k++) {
      var day = new Date(d0.getTime()); day.setDate(day.getDate() + k);
      if (day.getDay() === 0 || day.getDay() === 6) continue;
      var dt = (day.getTime() - s.start) / H;
      if (dt <= LM.num(s.lag)) continue;
      var n0 = Nt / Math.pow(2, (dt - LM.num(s.lag)) / LM.num(s.td));
      opts.push({ ts: day.getTime(), dens: n0 / LM.num(s.area), split: sat / n0 });
    }
    var pts = [];
    for (var h = 0; h <= Math.max(hrs * 1.15, 24); h += Math.max(1, hrs / 60)) {
      var n = h <= s.lag ? N0 : N0 * Math.pow(2, (h - s.lag) / s.td);
      pts.push({ x: h, y: Math.min(100, n / sat * 100) });
    }
    host.innerHTML =
      U.card(L('La coltura', 'The culture'),
        '<div class="grid g3">' +
        U.field({ id: 'wk-line', label: L('Linea (dal registro)', 'Line (from log)'), type: 'select', value: s.lineId,
          options: [{ v: '', l: L('— manuale —', '— manual —') }].concat(lines.map(function (l) { return { v: l.id, l: l.name + (l.td ? ' · Td ' + LM.fmtL(l.td) + ' h' : '') }; })) }) +
        U.field({ id: 'wk-td', label: L('Tempo di duplicazione (h)', 'Doubling time (h)'), numeric: true, value: s.td }) +
        U.field({ id: 'wk-lag', label: L('Fase lag dopo la semina (h)', 'Lag after seeding (h)'), numeric: true, value: s.lag }) +
        U.field({ id: 'wk-area', label: L('Superficie (cm²)', 'Area (cm²)'), numeric: true, value: s.area, hint: 'T25 = 25 · T75 = 75 · T175 = 175' }) +
        U.field({ id: 'wk-confl', label: L('Cellule/cm² a confluenza', 'Cells/cm² at confluence'), numeric: true, value: s.confl }) +
        U.field({ id: 'wk-target', label: L('Confluenza voluta (%)', 'Target confluence (%)'), numeric: true, value: s.target }) +
        U.field({ id: 'wk-seed', label: L('Densità di semina (cellule/cm²)', 'Seeding density (cells/cm²)'), numeric: true, value: s.seed }) +
        '<label class="f"><span class="lb">' + esc(L('Semina il', 'Seeded at')) + '</span><input class="inp" type="datetime-local" id="wk-start" value="' + toLocalInput(s.start) + '"></label>' +
        '</div>') +
      U.card(L('Quando arriva a confluenza', 'When it reaches confluence'),
        U.kpis([
          { k: L('Target raggiunto', 'Target reached'), v: isFinite(when) ? fmtWhen(when) : '—', hl: true },
          { k: L('Ore dalla semina', 'Hours from seeding'), v: isFinite(hrs) ? LM.fmtL(hrs, 3) : '—', u: 'h' },
          { k: L('Cellule da seminare', 'Cells to seed'), v: LM.fmt(N0, 3) },
          { k: L('Cellule attese', 'Expected cells'), v: LM.fmt(Nt, 3) }
        ]) +
        (isFinite(when) ? (bad ? U.flag('warn', esc(L('Cade nel weekend o fuori orario. Usa una delle densità qui sotto.', 'Lands on a weekend or off hours. Pick a density below.')))
          : U.flag('ok', esc(L('Giorno feriale, in orario: va bene.', 'Weekday, working hours: fine.')))) : '') +
        U.chart.xy({ points: [pts[0], pts[pts.length - 1], { x: hrs, y: LM.num(s.target), kind: 'sample' }].filter(function (q) { return q && isFinite(q.x); }), curve: function (x) { var n = x <= s.lag ? N0 : N0 * Math.pow(2, (x - s.lag) / s.td); return Math.min(100, n / sat * 100); }, xlabel: L('ore → confluenza %', 'hours → confluence %') })) +
      U.card(L('Densità per non lavorare nel weekend', 'Densities that keep your weekend free'),
        U.table({
          cols: [L('Pronta il', 'Ready on'), { l: L('Cellule/cm²', 'Cells/cm²'), n: true }, { l: L('Cellule totali', 'Total cells'), n: true }, { l: L('Split 1:', 'Split 1:'), n: true }, ''],
          rows: opts.map(function (o) {
            return [esc(fmtWhen(o.ts)), LM.fmt(o.dens, 3), LM.fmt(o.dens * s.area, 3), LM.fmtL(o.split, 2),
              '<button class="btn sm" data-wkuse="' + o.dens + '">' + esc(L('Usa', 'Use')) + '</button>'];
          })
        }) + '<div class="mini" style="margin-top:6px">' + esc(L('Il modello è esponenziale con lag: affidabile se Td e lag vengono dalle tue conte reali (registro linee).', 'Exponential model with lag: reliable when Td and lag come from your real counts (line log).')) + '</div>');
    var bind = function (id, k) {
      var el = document.getElementById(id);
      el.onchange = function () { s[k] = LM.num(el.value); LM.store.save(); renderWk(host); };
    };
    bind('wk-td', 'td'); bind('wk-lag', 'lag'); bind('wk-area', 'area'); bind('wk-confl', 'confl'); bind('wk-target', 'target'); bind('wk-seed', 'seed');
    document.getElementById('wk-start').onchange = function () { var v = fromLocalInput(this.value); if (isFinite(v)) { s.start = v; LM.store.save(); renderWk(host); } };
    document.getElementById('wk-line').onchange = function () {
      s.lineId = this.value;
      var l = LM.store.byId('lines', s.lineId);
      if (l) { if (l.td) s.td = l.td; if (l.confl) s.confl = l.confl; }
      LM.store.save(); renderWk(host);
    };
    LM.on(host, '[data-wkuse]', 'click', function () { s.seed = LM.round(Number(this.getAttribute('data-wkuse')), 0); LM.store.save(); renderWk(host); });
  }

  /* ================= cell line log =================================== */
  /* Each split stores cells seeded and, at the next split, cells harvested:
     Td = Δt · ln2 / ln(N_harvest / N_seeded). */
  function lineTd(l) {
    var ev = (l.log || []).filter(function (e) { return e.type === 'split'; });
    var tds = [];
    for (var i = 1; i < ev.length; i++) {
      var a = ev[i - 1], b = ev[i];
      var n0 = LM.num(a.seeded), n1 = LM.num(b.harvested), dt = (b.ts - a.ts) / H;
      if (n0 > 0 && n1 > n0 && dt > 0) tds.push(dt * Math.LN2 / Math.log(n1 / n0));
    }
    if (!tds.length) return null;
    var last = tds.slice(-3);
    return LM.sum(last) / last.length;
  }
  function lineAlerts(l) {
    var out = [], now = Date.now();
    if (LM.num(l.maxP) && LM.num(l.passage) >= LM.num(l.maxP)) out.push({ level: 'err', text: L('Passaggio massimo raggiunto: scongela un vial nuovo', 'Max passage reached: thaw a new vial') });
    else if (LM.num(l.maxP) && LM.num(l.passage) >= LM.num(l.maxP) - 3) out.push({ level: 'warn', text: L('Mancano ' + (l.maxP - l.passage) + ' passaggi al limite', (l.maxP - l.passage) + ' passages left') });
    var myco = (l.log || []).filter(function (e) { return e.type === 'myco'; }).slice(-1)[0];
    if (!myco || now - myco.ts > (LM.num(l.mycoDays) || 30) * 24 * H) out.push({ level: 'warn', text: L('Test micoplasma da fare (ultimo: ', 'Mycoplasma test due (last: ') + (myco ? LM.dt(myco.ts) : '—') + ')' });
    else if (myco && myco.result === 'pos') out.push({ level: 'err', text: L('Ultimo test micoplasma POSITIVO', 'Last mycoplasma test POSITIVE') });
    var last = (l.log || []).filter(function (e) { return e.type === 'split'; }).slice(-1)[0];
    var td = lineTd(l) || LM.num(l.td);
    if (last && td && LM.num(last.ratio) > 1) {
      var due = last.ts + td * Math.log(LM.num(last.ratio)) / Math.LN2 * H;
      out.push({ level: isWeekend(due) ? 'warn' : 'info', text: L('Prossimo split previsto: ', 'Next split expected: ') + fmtWhen(due) + (isWeekend(due) ? L(' (weekend!)', ' (weekend!)') : '') });
    }
    return out;
  }
  function renderLines(host, sub) {
    var lines = LM.store.list('lines');
    var id = sub && sub.indexOf('ln') === 0 ? sub : null;
    var cur = id ? LM.store.byId('lines', id) : null;
    if (!cur) {
      host.innerHTML = U.card(L('Linee cellulari', 'Cell lines'),
        (lines.length ? '<div class="lines-grid">' + lines.map(function (l) {
          var al = lineAlerts(l), td = lineTd(l);
          var worst = al.some(function (a) { return a.level === 'err'; }) ? 'err' : (al.some(function (a) { return a.level === 'warn'; }) ? 'warn' : 'ok');
          return '<button class="line-card ' + worst + '" data-go="#/planner/' + l.id + '"><div class="lc-h"><strong>' + esc(l.name) + '</strong><span class="lc-p">P' + esc(l.passage || 0) + '</span></div>' +
            '<div class="mini">' + esc(l.medium || '') + '</div>' +
            '<div class="lc-k"><span>Td <b>' + (td ? LM.fmtL(td, 3) : (l.td ? LM.fmtL(l.td) : '—')) + ' h</b></span><span>' + al.length + ' ' + esc(L('avvisi', 'alerts')) + '</span></div></button>';
        }).join('') + '</div>' : U.empty(L('Nessuna linea registrata.', 'No lines yet.'))) +
        '<div class="row" style="margin-top:12px"><button class="btn primary" id="ln-new">' + esc(L('Nuova linea', 'New line')) + '</button></div>');
      document.getElementById('ln-new').onclick = function () {
        var l = { id: LM.uid('ln'), name: L('Nuova linea', 'New line'), passage: 1, maxP: 25, td: 24, confl: 1e5, medium: '', mycoDays: 30, log: [], scope: 'me' };
        LM.store.upsert('lines', l); U.route('#/planner/' + l.id);
      };
      return;
    }
    var l = cur, td = lineTd(l);
    var log = (l.log || []).slice().reverse();
    host.innerHTML =
      U.card(l.name,
        '<div class="grid g4">' +
        U.field({ id: 'ln-name', label: L('Nome', 'Name'), value: l.name }) +
        U.field({ id: 'ln-medium', label: L('Terreno', 'Medium'), value: l.medium, ph: 'RPMI + 10% FBS' }) +
        U.field({ id: 'ln-passage', label: L('Passaggio attuale', 'Current passage'), numeric: true, value: l.passage }) +
        U.field({ id: 'ln-maxP', label: L('Passaggio massimo', 'Max passage'), numeric: true, value: l.maxP }) +
        U.field({ id: 'ln-td', label: L('Td di riferimento (h)', 'Reference Td (h)'), numeric: true, value: l.td, hint: td ? L('Misurato: ', 'Measured: ') + LM.fmtL(td, 3) + ' h' : '' }) +
        U.field({ id: 'ln-confl', label: L('Cellule/cm² a confluenza', 'Cells/cm² at confluence'), numeric: true, value: l.confl }) +
        U.field({ id: 'ln-mycoDays', label: L('Test micoplasma ogni (giorni)', 'Mycoplasma test every (days)'), numeric: true, value: l.mycoDays }) +
        '</div>' + U.flags(lineAlerts(l)),
        { tools: '<button class="btn sm ghost" data-go="#/planner/lines">' + esc(t('ui.back')) + '</button>' }) +
      U.card(L('Registra un evento', 'Log an event'),
        '<div class="grid g4">' +
        U.field({ id: 'ev-type', label: L('Tipo', 'Type'), type: 'select', value: 'split', options: [
          { v: 'split', l: L('Split / passaggio', 'Split / passage') }, { v: 'medium', l: L('Cambio terreno', 'Medium change') },
          { v: 'myco', l: L('Test micoplasma', 'Mycoplasma test') }, { v: 'freeze', l: L('Congelamento', 'Freezing') }, { v: 'note', l: L('Nota', 'Note') }] }) +
        U.field({ id: 'ev-harv', label: L('Cellule raccolte (totali)', 'Cells harvested (total)'), numeric: true, ph: '8e6' }) +
        U.field({ id: 'ev-seed', label: L('Cellule riseminate', 'Cells re-seeded'), numeric: true, ph: '1e6' }) +
        U.field({ id: 'ev-via', label: L('Vitalità (%)', 'Viability (%)'), numeric: true, ph: '95' }) +
        U.field({ id: 'ev-res', label: L('Esito test', 'Test result'), type: 'select', value: 'neg', options: [{ v: 'neg', l: L('Negativo', 'Negative') }, { v: 'pos', l: L('Positivo', 'Positive') }] }) +
        '<label class="f"><span class="lb">' + esc(L('Quando', 'When')) + '</span><input class="inp" type="datetime-local" id="ev-ts" value="' + toLocalInput(Date.now()) + '"></label>' +
        U.field({ id: 'ev-note', label: L('Note', 'Notes') }) +
        '</div><div class="row"><button class="btn primary" id="ev-add">' + esc(L('Registra', 'Log it')) + '</button>' +
        '<span class="mini">' + esc(L('Lo split aumenta il passaggio di 1 e alimenta il calcolo del Td.', 'A split adds 1 to the passage and feeds the Td calculation.')) + '</span></div>') +
      U.card(L('Storia della linea', 'Line history'),
        log.length ? U.table({
          cols: [L('Data', 'Date'), L('Evento', 'Event'), 'P', { l: L('Raccolte', 'Harvested'), n: true }, { l: L('Seminate', 'Seeded'), n: true }, { l: '1:', n: true }, { l: L('Vit.', 'Via.'), n: true }, L('Note', 'Notes'), ''],
          rows: log.map(function (e) {
            return [esc(LM.dt(e.ts)), esc({ split: 'Split', medium: L('Terreno', 'Medium'), myco: L('Micoplasma', 'Mycoplasma') + (e.result === 'pos' ? ' ⚠' : ' ✓'), freeze: L('Congelamento', 'Freezing'), note: L('Nota', 'Note') }[e.type] || e.type),
              e.p || '', e.harvested ? LM.fmt(e.harvested, 3) : '', e.seeded ? LM.fmt(e.seeded, 3) : '', e.ratio ? LM.fmtL(e.ratio, 2) : '', e.via ? e.via + '%' : '', esc(e.note || ''),
              '<button class="btn sm ghost danger" data-evrm="' + e.id + '">&times;</button>'];
          })
        }) : U.empty(L('Nessun evento.', 'No events.'))) +
      '<div class="row"><button class="btn ghost danger" id="ln-del">' + esc(t('ui.delete')) + '</button></div>';
    ['name', 'medium', 'passage', 'maxP', 'td', 'confl', 'mycoDays'].forEach(function (k) {
      var el = document.getElementById('ln-' + k);
      el.onchange = function () { l[k] = (k === 'name' || k === 'medium') ? el.value : LM.num(el.value); LM.store.upsert('lines', l); renderLines(host, sub); };
    });
    document.getElementById('ev-add').onclick = function () {
      var type = document.getElementById('ev-type').value;
      var e = { id: LM.uid('ev'), type: type, ts: fromLocalInput(document.getElementById('ev-ts').value) || Date.now(), note: document.getElementById('ev-note').value };
      if (type === 'split') {
        e.harvested = LM.num(document.getElementById('ev-harv').value); e.seeded = LM.num(document.getElementById('ev-seed').value);
        e.via = LM.num(document.getElementById('ev-via').value);
        if (e.harvested > 0 && e.seeded > 0) e.ratio = e.harvested / e.seeded;
        l.passage = (LM.num(l.passage) || 0) + 1; e.p = l.passage;
      }
      if (type === 'myco') e.result = document.getElementById('ev-res').value;
      l.log = (l.log || []).concat([e]).sort(function (a, b) { return a.ts - b.ts; });
      var mt = lineTd(l); if (mt) l.tdMeasured = mt;
      LM.store.upsert('lines', l);
      LM.history.log({ module: 'planner', sub: l.id, title: l.name + ' · ' + type, summary: 'P' + l.passage + (e.ratio ? ' · 1:' + LM.fmtL(e.ratio, 2) : ''), kpis: [], inputs: { id: l.id }, steps: [] }, { auto: true });
      renderLines(host, sub); U.toast(L('Registrato', 'Logged'));
    };
    LM.on(host, '[data-evrm]', 'click', function () {
      var eid = this.getAttribute('data-evrm');
      l.log = l.log.filter(function (e) { return e.id !== eid; }); LM.store.upsert('lines', l); renderLines(host, sub);
    });
    document.getElementById('ln-del').onclick = function () { U.confirm(l.name, function () { LM.store.remove('lines', l.id); U.route('#/planner/lines'); }); };
  }

  /* ================= module ========================================== */
  var TABS = {
    back: { label: function () { return L('A ritroso', 'Backwards'); }, ic: 'history' },
    weekend: { label: function () { return L('Anti-weekend', 'Weekend-free'); }, ic: 'cells' },
    lines: { label: function () { return L('Registro linee', 'Line log'); }, ic: 'protocols' }
  };
  LM.planner = { TABS: TABS, lineAlerts: lineAlerts, lineTd: lineTd };
  LM.mod({
    id: 'planner',
    render: function (view, c) {
      var sub = c.sub || 'back';
      var tab = TABS[sub] ? sub : (sub.indexOf('ln') === 0 ? 'lines' : 'back');
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(L('Pianificazione', 'Planning')) + '</h1><p>' +
        esc(L('Parti dalla lettura e torna indietro; tieni le colture fuori dal weekend; segui ogni linea passaggio per passaggio.',
          'Start from the readout and work back; keep cultures off the weekend; follow every line passage by passage.')) + '</p></div></div>' +
        '<div class="tabs">' + Object.keys(TABS).map(function (k) {
          return '<button data-go="#/planner/' + k + '" class="' + (k === tab ? 'on' : '') + '">' + LM.icon(TABS[k].ic) + '<span>' + esc(TABS[k].label()) + '</span></button>';
        }).join('') + '</div><div id="pl-host"></div>';
      var host = document.getElementById('pl-host');
      if (tab === 'back') renderBack(host);
      else if (tab === 'weekend') renderWk(host);
      else renderLines(host, sub);
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
