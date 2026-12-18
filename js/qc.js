/* qc.js — Quality: lots and their genealogy, an append-only audit trail with
   an integrity chain, second-person verification, deviations, shift handover. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, t = LM.t, esc = LM.esc;
  var L = function (it, en) { return LM.lang === 'en' ? en : it; };
  var DAY = 864e5;
  function st() { return LM.store.get(); }
  function me() { return st().user || L('operatore', 'operator'); }
  function pad(n, w) { n = String(n); while (n.length < (w || 2)) n = '0' + n; return n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dateOf(v) { var x = new Date(v); return isFinite(x.getTime()) ? x.getTime() : NaN; }

  /* ================= audit trail ===================================== */
  /* Every change to the library and every logged calculation is appended with
     who/when/what. Each record carries a hash of the previous one, so editing
     or deleting a line in the saved file breaks the chain and is detected. */
  function fnv(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function body(a) { return [a.ts, a.user, a.act, a.coll, a.ref, a.what, a.prev].join('|'); }
  var A = LM.audit = {};
  A.add = function (act, coll, ref, what) {
    var s = st(); s.audit = s.audit || [];
    var last = s.audit[s.audit.length - 1];
    // repeated edits of the same object by the same person within a minute fold into one record
    if (last && act === 'update' && last.act === 'update' && last.coll === coll && last.ref === ref && last.user === me() && Date.now() - last.ts < 60000) {
      last.ts = Date.now(); last.what = String(what || '').slice(0, 240); last.h = fnv(body(last)); LM.store.save(); return last;
    }
    var prev = last ? last.h : '00000000';
    var a = { ts: Date.now(), user: me(), act: act, coll: coll || '', ref: ref || '', what: String(what || '').slice(0, 240), prev: prev };
    a.h = fnv(body(a));
    s.audit.push(a);
    LM.store.save();
    return a;
  };
  A.verify = function () {
    var list = st().audit || [], prev = '00000000';
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (a.prev !== prev || fnv(body(a)) !== a.h) return { ok: false, at: i, rec: a };
      prev = a.h;
    }
    return { ok: true, n: list.length };
  };
  var COLL_NAME = { reagents: ['Reagente', 'Reagent'], buffers: ['Buffer', 'Buffer'], vessels: ['Supporto', 'Vessel'], mixes: ['Mix', 'Mix'], panels: ['Pannello', 'Panel'],
    protocols: ['Protocollo', 'Protocol'], recipes: ['Ricetta', 'Recipe'], designs: ['Design', 'Design'], notebook: ['Quaderno', 'Notebook'], lines: ['Linea', 'Line'],
    lots: ['Lotto', 'Lot'], deviations: ['Deviazione', 'Deviation'], history: ['Calcolo', 'Calculation'] };
  // wrap the store so nothing escapes the trail
  var up0 = LM.store.upsert, rm0 = LM.store.remove;
  LM.store.upsert = function (coll, obj) {
    var existed = !!(obj && obj.id && LM.store.byId(coll, obj.id));
    var r = up0.apply(this, arguments);
    if (coll !== 'audit') A.add(existed ? 'update' : 'create', coll, r.id, r.name || r.title || r.code || '');
    return r;
  };
  LM.store.remove = function (coll, id) {
    var o = LM.store.byId(coll, id);
    rm0.apply(this, arguments);
    A.add('delete', coll, id, o ? (o.name || o.title || o.code || '') : '');
  };
  var log0 = LM.history.log;
  LM.history.log = function (entry, opts) {
    var r = log0.apply(this, arguments);
    if (r) { r.by = r.by || me(); A.add('record', 'history', r.id, (r.title || '') + (r.summary ? ' · ' + r.summary : '')); }
    return r;
  };

  /* ================= lots & genealogy ================================ */
  function lots() { return LM.store.list('lots'); }
  function nextCode(prefix, coll, field) {
    var y = new Date().getFullYear(), n = LM.store.list(coll).filter(function (x) { return String(x[field] || '').indexOf(prefix + '-' + y) === 0; }).length + 1;
    return prefix + '-' + y + '-' + pad(n, 3);
  }
  function lotById(id) { return LM.store.byId('lots', id); }
  function children(id) { return lots().filter(function (l) { return (l.parents || []).indexOf(id) >= 0; }); }
  function descendants(id, seen) {
    seen = seen || {};
    children(id).forEach(function (c) { if (!seen[c.id]) { seen[c.id] = true; descendants(c.id, seen); } });
    return Object.keys(seen).map(lotById).filter(Boolean);
  }
  function ancestors(id, seen) {
    seen = seen || {};
    var l = lotById(id); if (!l) return [];
    (l.parents || []).forEach(function (p) { if (!seen[p]) { seen[p] = true; ancestors(p, seen); } });
    return Object.keys(seen).map(lotById).filter(Boolean);
  }
  function lotState(l) {
    if (l.status === 'contaminated') return { c: 'err', t: L('Contaminato / bloccato', 'Contaminated / blocked') };
    var bad = ancestors(l.id).filter(function (a) { return a.status === 'contaminated'; });
    if (bad.length) return { c: 'err', t: L('Derivato da un lotto bloccato: ', 'Derived from a blocked lot: ') + bad.map(function (b) { return b.code; }).join(', ') };
    if (l.status === 'quarantine') return { c: 'warn', t: L('In quarantena', 'In quarantine') };
    var ex = dateOf(l.expiry);
    if (isFinite(ex) && ex < Date.now()) return { c: 'err', t: L('Scaduto', 'Expired') };
    if (isFinite(ex) && ex < Date.now() + 14 * DAY) return { c: 'warn', t: L('Scade il ', 'Expires ') + LM.dt(ex).split(' ')[0] };
    return { c: 'ok', t: L('Utilizzabile', 'Released') };
  }
  var KINDS = { raw: ['Materia prima', 'Raw material'], stock: ['Stock', 'Stock'], working: ['Soluzione di lavoro', 'Working solution'], medium: ['Terreno completo', 'Complete medium'], cells: ['Cellule / banca', 'Cells / bank'] };
  function kindName(k) { var x = KINDS[k] || KINDS.raw; return LM.lang === 'en' ? x[1] : x[0]; }
  function treeHTML(l, depth, seen) {
    seen = seen || {}; depth = depth || 0;
    if (seen[l.id] || depth > 8) return '';
    seen[l.id] = true;
    var s = lotState(l);
    var kids = children(l.id);
    return '<div class="tree-n" style="--d:' + depth + '"><button class="tree-b ' + s.c + '" data-go="#/qc/' + l.id + '"><b>' + esc(l.code) + '</b> ' + esc(l.name) +
      ' <span class="mini">' + esc(kindName(l.kind)) + '</span></button></div>' +
      kids.map(function (k) { return treeHTML(k, depth + 1, seen); }).join('');
  }
  function renderLots(host, sub) {
    var cur = sub && sub.indexOf('lt') === 0 ? lotById(sub) : null;
    if (cur) return renderLot(host, cur);
    var q = (st().work && st().work.lotQ) || '';
    var list = lots().filter(function (l) { return !q || (l.code + ' ' + l.name + ' ' + (l.supplierLot || '')).toLowerCase().indexOf(q.toLowerCase()) >= 0; });
    var roots = lots().filter(function (l) { return !(l.parents || []).length; });
    host.innerHTML =
      U.card(L('Lotti', 'Lots'),
        '<div class="row" style="margin-bottom:10px"><input class="inp" id="lt-q" placeholder="' + esc(L('Cerca codice, nome, lotto fornitore…', 'Search code, name, supplier lot…')) + '" value="' + esc(q) + '" style="max-width:340px">' +
        '<span class="spacer"></span><button class="btn primary" id="lt-new">' + esc(L('Nuovo lotto', 'New lot')) + '</button></div>' +
        (list.length ? U.table({
          cols: [L('Codice', 'Code'), L('Nome', 'Name'), L('Tipo', 'Type'), L('Lotto fornitore', 'Supplier lot'), L('Scadenza', 'Expiry'), L('Stato', 'Status')],
          rows: list.map(function (l) {
            var s = lotState(l);
            return ['<a href="#" data-go="#/qc/' + l.id + '"><b>' + esc(l.code) + '</b></a>', esc(l.name), esc(kindName(l.kind)), esc(l.supplierLot || ''),
              esc(l.expiry || ''), '<span class="st-pill ' + s.c + '">' + esc(s.t) + '</span>'];
          })
        }) : U.empty(L('Nessun lotto. Registra il primo: una materia prima, uno stock, una soluzione.', 'No lots yet. Register the first: a raw material, a stock, a solution.')))) +
      (roots.length ? U.card(L('Genealogia', 'Genealogy'), '<div class="tree">' + roots.map(function (r) { return treeHTML(r); }).join('') + '</div>',
        { sub: L('Ogni lotto discende da quelli usati per farlo. Un lotto bloccato fa diventare rossi tutti i suoi discendenti.', 'Each lot descends from the ones used to make it. A blocked lot turns all of its descendants red.') }) : '');
    document.getElementById('lt-q').addEventListener('input', LM.debounce(function () { st().work.lotQ = this.value; renderLots(host, sub); var el = document.getElementById('lt-q'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }, 250));
    document.getElementById('lt-new').onclick = function () { lotForm(null, host, sub); };
  }
  function lotForm(l, host, sub) {
    var isNew = !l;
    l = l || { id: LM.uid('lt'), code: nextCode('LOT', 'lots', 'code'), name: '', kind: 'stock', supplierLot: '', expiry: '', made: today(), by: me(), parents: [], volume: '', status: 'ok', note: '', uses: [] };
    var opts = lots().filter(function (x) { return x.id !== l.id; });
    var sheet = U.sheet(isNew ? L('Nuovo lotto', 'New lot') : l.code,
      '<div class="grid g2">' +
      U.field({ id: 'lf-code', label: L('Codice interno', 'Internal code'), value: l.code }) +
      U.field({ id: 'lf-name', label: L('Nome', 'Name'), value: l.name, ph: L('PBS 10X, FBS, DMSO stock 10 mM…', 'PBS 10X, FBS, DMSO stock 10 mM…') }) +
      U.field({ id: 'lf-kind', label: L('Tipo', 'Type'), type: 'select', value: l.kind, options: Object.keys(KINDS).map(function (k) { return { v: k, l: kindName(k) }; }) }) +
      U.field({ id: 'lf-sup', label: L('Lotto fornitore / catalogo', 'Supplier lot / catalogue'), value: l.supplierLot }) +
      '<label class="f"><span class="lb">' + esc(L('Preparato / aperto il', 'Made / opened on')) + '</span><input class="inp" type="date" id="lf-made" value="' + esc(l.made || '') + '"></label>' +
      '<label class="f"><span class="lb">' + esc(L('Scadenza', 'Expiry')) + '</span><input class="inp" type="date" id="lf-exp" value="' + esc(l.expiry || '') + '"></label>' +
      U.field({ id: 'lf-vol', label: L('Quantità', 'Amount'), value: l.volume, ph: '50 mL' }) +
      U.field({ id: 'lf-by', label: L('Preparato da', 'Made by'), value: l.by }) +
      '</div>' +
      '<label class="f"><span class="lb">' + esc(L('Fatto a partire da (lotti genitori)', 'Made from (parent lots)')) + '</span>' +
      '<div class="par-list">' + (opts.length ? opts.map(function (o) {
        return '<label class="chip' + ((l.parents || []).indexOf(o.id) >= 0 ? ' on' : '') + '"><input type="checkbox" data-par="' + o.id + '"' + ((l.parents || []).indexOf(o.id) >= 0 ? ' checked' : '') + ' hidden>' + esc(o.code + ' · ' + o.name) + '</label>';
      }).join('') : '<span class="mini">' + esc(L('Nessun altro lotto ancora', 'No other lots yet')) + '</span>') + '</div></label>' +
      U.field({ id: 'lf-note', label: L('Note', 'Notes'), type: 'textarea', value: l.note }),
      '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button><button class="btn primary" id="lf-ok">' + esc(t('ui.save') || 'Salva') + '</button>');
    LM.$$('[data-par]', sheet).forEach(function (cb) {
      cb.parentNode.onclick = function (e) { e.preventDefault(); cb.checked = !cb.checked; cb.parentNode.classList.toggle('on', cb.checked); };
    });
    document.getElementById('lf-ok').onclick = function () {
      var g = function (id) { return document.getElementById(id).value; };
      l.code = g('lf-code').trim() || l.code; l.name = g('lf-name').trim(); l.kind = g('lf-kind'); l.supplierLot = g('lf-sup'); l.made = g('lf-made');
      l.expiry = g('lf-exp'); l.volume = g('lf-vol'); l.by = g('lf-by'); l.note = g('lf-note');
      l.parents = LM.$$('[data-par]', sheet).filter(function (c) { return c.checked; }).map(function (c) { return c.getAttribute('data-par'); });
      if (!l.name) return U.toast(L('Dai un nome al lotto', 'Name the lot'));
      LM.store.upsert('lots', l); U.closeSheet();
      if (isNew) U.route('#/qc/' + l.id); else renderLots(host, sub);
    };
  }
  function renderLot(host, l) {
    var s = lotState(l), anc = ancestors(l.id), desc = descendants(l.id);
    var uses = (l.uses || []).slice().reverse();
    host.innerHTML =
      U.card(l.code + ' · ' + l.name,
        '<div class="st-pill big ' + s.c + '">' + esc(s.t) + '</div>' +
        U.kpis([
          { k: L('Tipo', 'Type'), v: kindName(l.kind) }, { k: L('Lotto fornitore', 'Supplier lot'), v: l.supplierLot || '—' },
          { k: L('Preparato', 'Made'), v: l.made || '—' }, { k: L('Scadenza', 'Expiry'), v: l.expiry || '—' },
          { k: L('Da', 'By'), v: l.by || '—' }, { k: L('Quantità', 'Amount'), v: l.volume || '—' }
        ]) + (l.note ? '<p class="mini" style="margin-top:10px">' + esc(l.note) + '</p>' : '') +
        '<div class="row" style="margin-top:12px">' +
        '<button class="btn sm" id="lt-edit">' + esc(L('Modifica', 'Edit')) + '</button>' +
        '<button class="btn sm" id="lt-child">' + esc(L('Prepara un derivato', 'Make a derived lot')) + '</button>' +
        '<button class="btn sm" id="lt-use">' + esc(L('Registra un uso', 'Log a use')) + '</button>' +
        (l.status === 'contaminated' ? '<button class="btn sm" id="lt-release">' + esc(L('Sblocca', 'Unblock')) + '</button>'
          : '<button class="btn sm danger" id="lt-block">' + esc(L('Blocca: contaminato / non conforme', 'Block: contaminated / non-conforming')) + '</button>') +
        '<button class="btn sm ghost" id="lt-quar">' + esc(l.status === 'quarantine' ? L('Togli dalla quarantena', 'Release from quarantine') : L('Quarantena', 'Quarantine')) + '</button>' +
        '<span class="spacer"></span><button class="btn sm ghost" data-go="#/qc/lots">' + esc(t('ui.back')) + '</button></div>') +
      '<div class="grid g2">' +
      U.card(L('Da cosa viene', 'Where it comes from'), anc.length ? '<div class="tree">' + anc.map(function (a) {
        var sa = lotState(a);
        return '<div class="tree-n"><button class="tree-b ' + sa.c + '" data-go="#/qc/' + a.id + '"><b>' + esc(a.code) + '</b> ' + esc(a.name) + '</button></div>';
      }).join('') + '</div>' : U.empty(L('Nessun genitore: è una materia prima.', 'No parents: raw material.'))) +
      U.card(L('Cosa ne è stato fatto', 'What was made from it'), desc.length ? '<div class="tree">' + children(l.id).map(function (c) { return treeHTML(c); }).join('') + '</div>' +
        (l.status === 'contaminated' ? U.flag('err', esc(L(desc.length + ' lotti derivati coinvolti. Controlla gli usi registrati qui sotto.', desc.length + ' derived lots affected. Check the logged uses below.'))) : '')
        : U.empty(L('Nessun derivato.', 'Nothing derived yet.'))) +
      '</div>' +
      U.card(L('Usi registrati (esperimenti, colture, test)', 'Logged uses (experiments, cultures, tests)'),
        uses.length ? U.table({ cols: [L('Quando', 'When'), L('Per cosa', 'What for'), L('Chi', 'Who')], rows: uses.map(function (u) { return [esc(LM.dt(u.ts)), esc(u.what), esc(u.by || '')]; }) })
          : U.empty(L('Nessun uso registrato.', 'No uses logged.')) +
          (desc.length ? '' : ''));
    var all = [l].concat(desc);
    if (l.status === 'contaminated') {
      var hit = [];
      all.forEach(function (x) { (x.uses || []).forEach(function (u) { hit.push(x.code + ' → ' + u.what + ' (' + LM.dt(u.ts) + ')'); }); });
      if (hit.length) host.insertAdjacentHTML('beforeend', U.card(L('Impatto del blocco', 'Impact of the block'), '<div class="steps">' + hit.map(esc).join('<br>') + '</div>'));
    }
    var g = function (id) { return document.getElementById(id); };
    g('lt-edit').onclick = function () { lotForm(LM.clone(l), host, l.id); };
    g('lt-child').onclick = function () {
      var c = { id: LM.uid('lt'), code: nextCode('LOT', 'lots', 'code'), name: '', kind: l.kind === 'raw' ? 'stock' : 'working', supplierLot: '', expiry: '', made: today(), by: me(), parents: [l.id], volume: '', status: 'ok', note: '', uses: [] };
      lotForm(c, host, l.id);
    };
    g('lt-use').onclick = function () {
      U.sheet(L('Registra un uso', 'Log a use'), U.field({ id: 'lu-what', label: L('Per cosa', 'What for'), ph: L('Design dose-risposta IL-6, piastra 2', 'IL-6 dose-response design, plate 2') }),
        '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button><button class="btn primary" id="lu-ok">OK</button>');
      g('lu-ok').onclick = function () {
        var w = g('lu-what').value.trim(); if (!w) return;
        l.uses = (l.uses || []).concat([{ ts: Date.now(), what: w, by: me() }]);
        LM.store.upsert('lots', l); U.closeSheet(); renderLot(host, l);
      };
    };
    var setStatus = function (stt, why) { l.status = stt; if (why) l.note = (l.note ? l.note + '\n' : '') + LM.dt(Date.now()) + ' · ' + why; LM.store.upsert('lots', l); renderLot(host, l); };
    if (g('lt-block')) g('lt-block').onclick = function () {
      U.sheet(L('Blocca il lotto', 'Block the lot'), U.field({ id: 'lb-why', label: L('Motivo', 'Reason'), ph: L('Contaminazione batterica in coltura', 'Bacterial contamination in culture') }) +
        '<label class="row tight mini"><input type="checkbox" id="lb-dev" checked> ' + esc(L('Apri anche una deviazione', 'Also open a deviation')) + '</label>',
        '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button><button class="btn danger" id="lb-ok">' + esc(L('Blocca', 'Block')) + '</button>');
      g('lb-ok').onclick = function () {
        var why = g('lb-why').value.trim() || L('non conforme', 'non-conforming');
        var dev = g('lb-dev').checked;
        U.closeSheet(); setStatus('contaminated', why);
        if (dev) newDeviation({ title: l.code + ' · ' + why, lots: [l.id].concat(descendants(l.id).map(function (x) { return x.id; })), category: 'major' });
      };
    };
    if (g('lt-release')) g('lt-release').onclick = function () { setStatus('ok', L('sbloccato', 'unblocked')); };
    g('lt-quar').onclick = function () { setStatus(l.status === 'quarantine' ? 'ok' : 'quarantine'); };
  }

  /* ================= deviations ====================================== */
  function newDeviation(seed) {
    var d = Object.assign({ id: LM.uid('dv'), code: nextCode('DEV', 'deviations', 'code'), ts: Date.now(), by: me(), title: '', category: 'minor', status: 'open',
      desc: '', action: '', cause: '', capa: '', lots: [] }, seed || {});
    LM.store.upsert('deviations', d);
    U.route('#/qc/' + d.id);
  }
  var DCAT = { minor: ['Minore', 'Minor'], major: ['Maggiore', 'Major'], critical: ['Critica', 'Critical'] };
  var DST = { open: ['Aperta', 'Open'], inv: ['In indagine', 'Under investigation'], capa: ['CAPA in corso', 'CAPA in progress'], closed: ['Chiusa', 'Closed'] };
  function nm(o, k) { var x = o[k] || ['', '']; return LM.lang === 'en' ? x[1] : x[0]; }
  function renderDevs(host, sub) {
    var cur = sub && sub.indexOf('dv') === 0 ? LM.store.byId('deviations', sub) : null;
    if (cur) return renderDev(host, cur);
    var list = LM.store.list('deviations');
    host.innerHTML = U.card(L('Deviazioni', 'Deviations'),
      '<div class="row" style="margin-bottom:10px"><span class="mini">' + list.filter(function (d) { return d.status !== 'closed'; }).length + ' ' + esc(L('aperte', 'open')) + '</span><span class="spacer"></span>' +
      '<button class="btn primary" id="dv-new">' + esc(L('Nuova deviazione', 'New deviation')) + '</button></div>' +
      (list.length ? U.table({
        cols: [L('Codice', 'Code'), L('Titolo', 'Title'), L('Classe', 'Class'), L('Stato', 'Status'), L('Aperta il', 'Opened'), L('Età', 'Age')],
        rows: list.map(function (d) {
          var age = Math.floor((Date.now() - d.ts) / DAY);
          return ['<a href="#" data-go="#/qc/' + d.id + '"><b>' + esc(d.code) + '</b></a>', esc(d.title), '<span class="st-pill ' + (d.category === 'critical' ? 'err' : d.category === 'major' ? 'warn' : 'info') + '">' + esc(nm(DCAT, d.category)) + '</span>',
            '<span class="st-pill ' + (d.status === 'closed' ? 'ok' : 'warn') + '">' + esc(nm(DST, d.status)) + '</span>', esc(LM.dt(d.ts)), age + ' g' + (d.status !== 'closed' && age > 30 ? ' ⚠' : '')];
        })
      }) : U.empty(L('Nessuna deviazione. Meglio così.', 'No deviations. Good.'))));
    document.getElementById('dv-new').onclick = function () { newDeviation(); };
  }
  function renderDev(host, d) {
    var F = function (id, k, lab, ta) { return U.field({ id: id, label: lab, value: d[k], type: ta ? 'textarea' : undefined }); };
    host.innerHTML = U.card(d.code,
      '<div class="grid g3">' + F('dv-title', 'title', L('Titolo', 'Title')) +
      U.field({ id: 'dv-cat', label: L('Classe', 'Class'), type: 'select', value: d.category, options: Object.keys(DCAT).map(function (k) { return { v: k, l: nm(DCAT, k) }; }) }) +
      U.field({ id: 'dv-st', label: L('Stato', 'Status'), type: 'select', value: d.status, options: Object.keys(DST).map(function (k) { return { v: k, l: nm(DST, k) }; }) }) + '</div>' +
      F('dv-desc', 'desc', L('Cosa è successo (fatti, quando, dove, chi)', 'What happened (facts, when, where, who)'), true) +
      F('dv-action', 'action', L('Azione immediata / contenimento', 'Immediate action / containment'), true) +
      F('dv-cause', 'cause', L('Causa radice (5 perché, Ishikawa)', 'Root cause (5 whys, Ishikawa)'), true) +
      F('dv-capa', 'capa', L('CAPA: azioni correttive e preventive, responsabile, scadenza', 'CAPA: corrective and preventive actions, owner, due date'), true) +
      (d.lots && d.lots.length ? '<div class="mini">' + esc(L('Lotti coinvolti: ', 'Lots involved: ')) + d.lots.map(function (id) { var l = lotById(id); return l ? '<a href="#" data-go="#/qc/' + l.id + '">' + esc(l.code) + '</a>' : ''; }).join(', ') + '</div>' : '') +
      '<div class="mini" style="margin-top:8px">' + esc(L('Aperta da ', 'Opened by ') + d.by + ' · ' + LM.dt(d.ts)) + (d.closedAt ? esc(' · ' + L('chiusa da ', 'closed by ') + d.closedBy + ' · ' + LM.dt(d.closedAt)) : '') + '</div>' +
      '<div class="row" style="margin-top:12px"><button class="btn primary" id="dv-save">' + esc(L('Salva', 'Save')) + '</button>' +
      '<button class="btn" id="dv-txt">' + esc(L('Esporta report', 'Export report')) + '</button><span class="spacer"></span>' +
      '<button class="btn ghost" data-go="#/qc/devs">' + esc(t('ui.back')) + '</button></div>');
    var g = function (id) { return document.getElementById(id).value; };
    document.getElementById('dv-save').onclick = function () {
      var wasClosed = d.status === 'closed';
      d.title = g('dv-title'); d.category = g('dv-cat'); d.status = g('dv-st'); d.desc = g('dv-desc'); d.action = g('dv-action'); d.cause = g('dv-cause'); d.capa = g('dv-capa');
      if (d.status === 'closed' && !wasClosed) {
        if (!d.cause.trim() || !d.capa.trim()) { d.status = 'capa'; U.toast(L('Per chiudere servono causa radice e CAPA', 'Closing needs a root cause and CAPA'), 3500); }
        else { d.closedAt = Date.now(); d.closedBy = me(); }
      }
      LM.store.upsert('deviations', d); renderDev(host, d); U.toast(t('ui.saved'));
    };
    document.getElementById('dv-txt').onclick = function () {
      var txt = [d.code + ' — ' + d.title, L('Classe: ', 'Class: ') + nm(DCAT, d.category) + ' · ' + L('Stato: ', 'Status: ') + nm(DST, d.status),
        L('Aperta da ', 'Opened by ') + d.by + ' · ' + LM.dt(d.ts), '', L('DESCRIZIONE', 'DESCRIPTION'), d.desc, '', L('AZIONE IMMEDIATA', 'IMMEDIATE ACTION'), d.action, '',
        L('CAUSA RADICE', 'ROOT CAUSE'), d.cause, '', 'CAPA', d.capa].join('\n');
      LM.deliver(d.code + '.txt', txt, 'text/plain');
    };
  }

  /* ================= second-person verification ====================== */
  function renderVerify(host) {
    var hist = st().history.slice(0, 120);
    var pend = hist.filter(function (h) { return !h.verify; }), done = hist.filter(function (h) { return h.verify; });
    host.innerHTML = U.card(L('Da verificare', 'To verify'),
      '<p class="mini">' + esc(L('Un secondo operatore ricontrolla input, passaggi e risultato, poi firma. Chi ha fatto il calcolo non può verificarlo.', 'A second operator re-checks inputs, steps and result, then signs. Whoever did the calculation cannot verify it.')) + '</p>' +
      (pend.length ? '<div class="vf-list">' + pend.slice(0, 40).map(function (h) {
        return '<div class="vf-i"><div class="vf-t"><strong>' + esc(h.title) + '</strong><span class="mini">' + esc(LM.dt(h.ts) + ' · ' + (h.by || '—')) + '</span>' +
          (h.summary ? '<div class="tl-s">' + esc(h.summary) + '</div>' : '') + '</div>' +
          '<button class="btn sm" data-vfopen="' + h.id + '">' + esc(L('Rivedi', 'Review')) + '</button>' +
          '<button class="btn sm primary" data-vf="' + h.id + '">' + esc(L('Verifica e firma', 'Verify & sign')) + '</button></div>';
      }).join('') + '</div>' : U.empty(L('Niente da verificare.', 'Nothing to verify.')))) +
      U.card(L('Verificati', 'Verified'), done.length ? U.table({
        cols: [L('Calcolo', 'Calculation'), L('Eseguito da', 'Done by'), L('Verificato da', 'Verified by'), L('Quando', 'When'), L('Esito', 'Outcome')],
        rows: done.map(function (h) { return [esc(h.title), esc(h.by || '—'), '<b>' + esc(h.verify.by) + '</b>', esc(LM.dt(h.verify.ts)), h.verify.ok ? '✓' : '✗ ' + esc(h.verify.note || '')]; })
      }) : U.empty('—'));
    LM.on(host, '[data-vfopen]', 'click', function () { LM.history.reopen(this.getAttribute('data-vfopen')); });
    LM.on(host, '[data-vf]', 'click', function () {
      var h = LM.store.byId('history', this.getAttribute('data-vf'));
      U.sheet(L('Verifica: ', 'Verify: ') + h.title,
        '<div class="steps">' + (h.steps || []).join('<br>') + '</div>' +
        '<div class="grid g2" style="margin-top:10px">' + U.field({ id: 'vf-by', label: L('Verificatore (nome e cognome)', 'Verifier (full name)'), value: '' }) +
        U.field({ id: 'vf-ok', label: L('Esito', 'Outcome'), type: 'select', value: 'ok', options: [{ v: 'ok', l: L('Conforme', 'Correct') }, { v: 'ko', l: L('Errore trovato', 'Error found') }] }) + '</div>' +
        U.field({ id: 'vf-note', label: L('Note', 'Notes') }),
        '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button><button class="btn primary" id="vf-sign">' + esc(L('Firma', 'Sign')) + '</button>');
      document.getElementById('vf-sign').onclick = function () {
        var by = document.getElementById('vf-by').value.trim();
        if (!by) return U.toast(L('Serve il nome del verificatore', 'Verifier name required'));
        if (h.by && by.toLowerCase() === String(h.by).toLowerCase()) return U.toast(L('Non puoi verificare un tuo calcolo', 'You cannot verify your own calculation'), 3500);
        h.verify = { by: by, ts: Date.now(), ok: document.getElementById('vf-ok').value === 'ok', note: document.getElementById('vf-note').value };
        A.add('verify', 'history', h.id, h.title + ' · ' + (h.verify.ok ? 'OK' : 'KO') + ' · ' + by);
        LM.store.save(); U.closeSheet(); renderVerify(host);
      };
    });
  }

  /* ================= audit viewer ==================================== */
  function renderAudit(host) {
    var list = (st().audit || []).slice().reverse();
    var v = A.verify();
    var ACT = { create: L('creato', 'created'), update: L('modificato', 'edited'), delete: L('eliminato', 'deleted'), record: L('registrato', 'recorded'), verify: L('verificato', 'verified') };
    host.innerHTML = U.card(L('Audit trail', 'Audit trail'),
      (v.ok ? U.flag('ok', esc(L('Catena integra: ' + v.n + ' registrazioni, nessuna alterazione.', 'Chain intact: ' + v.n + ' records, no tampering.')))
        : U.flag('err', esc(L('Catena interrotta alla registrazione ' + (v.at + 1) + ': il file è stato modificato a mano.', 'Chain broken at record ' + (v.at + 1) + ': the file was edited by hand.')))) +
      '<p class="mini" style="margin-top:8px">' + esc(L('Chi, cosa, quando: ogni creazione, modifica, eliminazione, calcolo registrato e verifica. Solo aggiunta, niente cancellazioni (ALCOA+).', 'Who, what, when: every create, edit, delete, recorded calculation and verification. Append-only (ALCOA+).')) + '</p>' +
      '<div class="row" style="margin:8px 0"><button class="btn sm" id="au-csv">CSV</button></div>' +
      (list.length ? U.table({
        cols: [L('Quando', 'When'), L('Chi', 'Who'), L('Azione', 'Action'), L('Oggetto', 'Object'), L('Dettaglio', 'Detail'), '#'],
        rows: list.slice(0, 300).map(function (a) {
          return [esc(LM.dt(a.ts)), esc(a.user), esc(ACT[a.act] || a.act), esc(COLL_NAME[a.coll] ? (LM.lang === 'en' ? COLL_NAME[a.coll][1] : COLL_NAME[a.coll][0]) : a.coll), esc(a.what), '<span class="mini num">' + a.h + '</span>'];
        })
      }) : U.empty(L('Ancora vuoto: si riempie da solo mentre lavori.', 'Empty for now: it fills itself as you work.'))));
    document.getElementById('au-csv').onclick = function () {
      LM.deliver('audit-trail-' + today() + '.csv', '\ufeff' + LM.csv([['ts', 'iso', 'user', 'action', 'object', 'ref', 'detail', 'prev', 'hash']].concat((st().audit || []).map(function (a) {
        return [a.ts, new Date(a.ts).toISOString(), a.user, a.act, a.coll, a.ref, a.what, a.prev, a.h];
      }))), 'text/csv');
    };
  }

  /* ================= shift handover ================================== */
  function handoverText() {
    var s = st(), out = [], now = Date.now();
    var hd = function (x) { out.push('', '■ ' + x); };
    out.push(L('CONSEGNA TURNO', 'SHIFT HANDOVER') + ' — ' + LM.dt(now) + ' — ' + me());
    hd(L('Timer in corso', 'Running timers'));
    var tm = (LM.timers && LM.timers.list) || [];
    if (tm.length) tm.forEach(function (x) { out.push('• ' + x.label + ' — ' + (x.done ? L('FINITO', 'DONE') : LM.hhmmss(x.running && x.endAt ? Math.max(0, Math.round((x.endAt - now) / 1000)) : x.left)) + (x.next && x.next.length ? ' → ' + x.next.map(function (n) { return n.label; }).join(' → ') : '')); });
    else out.push('—');
    hd(L('Linee cellulari: avvisi', 'Cell lines: alerts'));
    var ln = LM.store.list('lines'), anyL = false;
    ln.forEach(function (l) { (LM.planner ? LM.planner.lineAlerts(l) : []).forEach(function (a) { anyL = true; out.push('• ' + l.name + ' (P' + l.passage + '): ' + a.text); }); });
    if (!anyL) out.push('—');
    hd(L('Lotti bloccati, in quarantena o in scadenza (14 gg)', 'Lots blocked, quarantined or expiring (14 d)'));
    var lt = lots().filter(function (l) { return lotState(l).c !== 'ok'; });
    if (lt.length) lt.forEach(function (l) { out.push('• ' + l.code + ' ' + l.name + ': ' + lotState(l).t); }); else out.push('—');
    hd(L('Deviazioni aperte', 'Open deviations'));
    var dv = LM.store.list('deviations').filter(function (d) { return d.status !== 'closed'; });
    if (dv.length) dv.forEach(function (d) { out.push('• ' + d.code + ' [' + nm(DCAT, d.category) + '] ' + d.title + ' — ' + nm(DST, d.status)); }); else out.push('—');
    hd(L('Calcoli da verificare', 'Calculations to verify'));
    var pv = s.history.filter(function (h) { return !h.verify && now - h.ts < 2 * DAY; });
    if (pv.length) pv.slice(0, 15).forEach(function (h) { out.push('• ' + h.title + ' (' + LM.dt(h.ts) + ')'); }); else out.push('—');
    hd(L('Fatto nelle ultime 12 ore', 'Done in the last 12 hours'));
    var rec = s.history.filter(function (h) { return now - h.ts < 12 * 3600e3; });
    if (rec.length) rec.slice(0, 25).forEach(function (h) { out.push('• ' + LM.dt(h.ts).split(' ').pop() + ' ' + h.title + (h.summary ? ' — ' + h.summary : '')); }); else out.push('—');
    var note = (s.work && s.work.handoverNote) || '';
    if (note.trim()) { hd(L('Note per chi arriva', 'Notes for the next shift')); out.push(note); }
    return out.join('\n');
  }
  function renderHandover(host) {
    var s = st(); s.work = s.work || {};
    host.innerHTML = U.card(L('Consegna turno', 'Shift handover'),
      '<p class="mini">' + esc(L('Si compone da solo: timer, linee, lotti, deviazioni, verifiche e lavoro delle ultime 12 ore. Aggiungi le tue note e passalo a chi arriva.', 'Builds itself: timers, lines, lots, deviations, verifications and the last 12 hours. Add notes and hand it over.')) + '</p>' +
      U.field({ id: 'ho-note', label: L('Note per chi arriva', 'Notes for the next shift'), type: 'textarea', value: s.work.handoverNote || '', ph: L('Incubatore 3 allarme CO2 alle 14, controllato e rientrato…', 'Incubator 3 CO2 alarm at 14:00, checked and recovered…') }) +
      '<pre class="steps ho" id="ho-pre"></pre>' +
      '<div class="row" style="margin-top:10px"><button class="btn primary" id="ho-copy">' + esc(L('Copia', 'Copy')) + '</button>' +
      '<button class="btn" id="ho-dl">' + esc(L('Scarica .txt', 'Download .txt')) + '</button>' +
      '<button class="btn" id="ho-log">' + esc(t('ui.record')) + '</button></div>');
    var pre = document.getElementById('ho-pre');
    var draw = function () { pre.textContent = handoverText(); };
    draw();
    document.getElementById('ho-note').addEventListener('input', LM.debounce(function () { s.work.handoverNote = this.value; LM.store.save(); draw(); }, 300));
    document.getElementById('ho-copy').onclick = function () { try { navigator.clipboard.writeText(handoverText()); U.toast(L('Copiato', 'Copied')); } catch (e) { } };
    document.getElementById('ho-dl').onclick = function () { LM.deliver('consegna-turno-' + today() + '.txt', handoverText(), 'text/plain'); };
    document.getElementById('ho-log').onclick = function () {
      LM.history.log({ module: 'qc', sub: 'handover', title: L('Consegna turno', 'Shift handover'), summary: me(), kpis: [], inputs: {}, steps: handoverText().split('\n').map(esc) });
      U.toast(t('ui.recorded'));
    };
  }

  /* ================= module ========================================== */
  var TABS = {
    lots: { label: function () { return L('Lotti e genealogia', 'Lots & genealogy'); }, ic: 'reagents' },
    devs: { label: function () { return L('Deviazioni', 'Deviations'); }, ic: 'spark' },
    verify: { label: function () { return L('Seconda verifica', 'Second check'); }, ic: 'protocols' },
    audit: { label: function () { return 'Audit trail'; }, ic: 'history' },
    handover: { label: function () { return L('Consegna turno', 'Handover'); }, ic: 'notebook' }
  };
  LM.qc = { TABS: TABS, lotState: lotState };
  LM.mod({
    id: 'qc',
    render: function (view, c) {
      var sub = c.sub || 'lots';
      var tab = TABS[sub] ? sub : (sub.indexOf('lt') === 0 ? 'lots' : sub.indexOf('dv') === 0 ? 'devs' : 'lots');
      if (!st().user) U.toast(L('Imposta il tuo nome in Impostazioni: firma ogni registrazione', 'Set your name in Settings: it signs every record'), 4000);
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(L('Qualità (GMP)', 'Quality (GMP)')) + '</h1><p>' +
        esc(L('Lotti tracciati, audit trail inalterabile, seconda verifica, deviazioni con CAPA e consegna turno.', 'Traced lots, tamper-evident audit trail, second-person check, deviations with CAPA, shift handover.')) + '</p></div></div>' +
        '<div class="tabs">' + Object.keys(TABS).map(function (k) {
          return '<button data-go="#/qc/' + k + '" class="' + (k === tab ? 'on' : '') + '">' + LM.icon(TABS[k].ic) + '<span>' + esc(TABS[k].label()) + '</span></button>';
        }).join('') + '</div><div id="qc-host"></div>';
      var host = document.getElementById('qc-host');
      ({ lots: renderLots, devs: renderDevs, verify: renderVerify, audit: renderAudit, handover: renderHandover })[tab](host, sub);
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
