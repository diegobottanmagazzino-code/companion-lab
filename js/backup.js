/* backup.js — backup reminder and one-tap backup.
   A web page cannot write files on its own, so "automatic" means: the app
   asks the browser to protect its storage, reminds you on schedule, and makes
   the backup a single tap (share sheet on phones → Drive, WhatsApp, email). */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, esc = LM.esc;
  var L = function (it, en) { return LM.lang === 'en' ? en : it; };
  var DAY = 864e5;
  function cfg() { var s = LM.store.get(); s.backup = s.backup || { lastAt: 0, everyDays: 7, snoozeUntil: 0 }; return s.backup; }
  function fname() { return 'companion-lab-backup-' + LM.dayKey(Date.now()) + '.json'; }

  var B = LM.backup = {};
  B.due = function () {
    var c = cfg();
    if (!c.everyDays) return false;
    if (Date.now() < (c.snoozeUntil || 0)) return false;
    var hasData = (LM.store.get().history || []).length > 0;
    return hasData && Date.now() - (c.lastAt || 0) > c.everyDays * DAY;
  };
  B.mark = function () { var c = cfg(); c.lastAt = Date.now(); c.snoozeUntil = 0; LM.store.save(); };
  B.run = function () {
    var json = LM.store.exportAll();
    var done = function () { B.mark(); U.toast(L('Backup fatto', 'Backup done')); paint(); };
    try {
      var file = new File([json], fname(), { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'Companion Lab backup' }).then(done).catch(function (e) {
          if (e && e.name === 'AbortError') return; // user closed the sheet: not a backup
          LM.deliver(fname(), json, 'application/json'); done();
        });
        return;
      }
    } catch (e) { }
    LM.deliver(fname(), json, 'application/json');
    done();
  };
  B.snooze = function () { cfg().snoozeUntil = Date.now() + DAY; LM.store.save(); paint(); };
  B.ago = function () {
    var c = cfg();
    if (!c.lastAt) return L('mai', 'never');
    var d = Math.floor((Date.now() - c.lastAt) / DAY);
    return d === 0 ? L('oggi', 'today') : d === 1 ? L('ieri', 'yesterday') : L(d + ' giorni fa', d + ' days ago');
  };

  /* banner on the home page */
  function paint() {
    var old = document.getElementById('bk-banner'); if (old) old.remove();
    var cur = U.current();
    if (cur.mod !== 'home' || !B.due()) return;
    var view = document.getElementById('view');
    var el = document.createElement('div');
    el.id = 'bk-banner'; el.className = 'bk-banner';
    el.innerHTML = '<div class="bk-t"><strong>' + esc(L('È ora di fare il backup', 'Time for a backup')) + '</strong><span>' +
      esc(L('Ultimo: ', 'Last: ') + B.ago() + L('. Un tocco e lo salvi su Drive, WhatsApp o email.', '. One tap to save it to Drive, WhatsApp or email.')) + '</span></div>' +
      '<button class="btn primary" id="bk-go">' + esc(L('Backup ora', 'Back up now')) + '</button>' +
      '<button class="btn ghost" id="bk-later">' + esc(L('Domani', 'Tomorrow')) + '</button>';
    view.insertBefore(el, view.firstChild);
    document.getElementById('bk-go').onclick = B.run;
    document.getElementById('bk-later').onclick = B.snooze;
  }
  B.paint = paint;

  /* settings: frequency + status, placed under the Data card */
  B.settingsHTML = function () {
    var c = cfg();
    return '<div class="bk-set"><div class="grid g2">' +
      U.field({ id: 'bk-every', label: L('Promemoria backup', 'Backup reminder'), type: 'select', value: String(c.everyDays), options: [
        { v: '0', l: L('Mai', 'Never') }, { v: '1', l: L('Ogni giorno', 'Every day') }, { v: '3', l: L('Ogni 3 giorni', 'Every 3 days') },
        { v: '7', l: L('Ogni settimana', 'Every week') }, { v: '14', l: L('Ogni 2 settimane', 'Every 2 weeks') }, { v: '30', l: L('Ogni mese', 'Every month') }] }) +
      '<div class="f"><span class="lb">' + esc(L('Ultimo backup', 'Last backup')) + '</span><div class="row"><b>' + esc(B.ago()) + '</b>' +
      '<button class="btn sm primary" id="bk-now">' + esc(L('Backup ora', 'Back up now')) + '</button></div></div>' +
      '</div></div>';
  };
  B.wireSettings = function () {
    var e = document.getElementById('bk-every');
    if (e) e.onchange = function () { cfg().everyDays = Number(this.value); LM.store.save(); };
    var n = document.getElementById('bk-now');
    if (n) n.onclick = function () { B.run(); setTimeout(function () { U.render(); }, 300); };
  };

  /* a manual "Export all" also counts as a backup */
  var ex0 = LM.store.exportAll;
  LM.store.exportAll = function () { var r = ex0.apply(this, arguments); var c = cfg(); c.lastAt = Date.now(); c.snoozeUntil = 0; return r; };

  /* after every render: banner on home, controls in settings */
  var render0 = U.render;
  U.render = function () {
    render0.apply(this, arguments);
    paint();
    if (U.current().mod === 'settings') {
      var ex = document.getElementById('se-export');
      var card = ex && ex.closest('.card');
      if (card && !document.getElementById('bk-every')) { card.insertAdjacentHTML('beforeend', B.settingsHTML()); B.wireSettings(); }
    }
  };

  /* ask the browser not to clear our storage when space runs low */
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
})(typeof window !== 'undefined' ? window : globalThis);
