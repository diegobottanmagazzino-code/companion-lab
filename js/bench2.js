/* bench2.js — things for the bench itself: timers that keep running wherever
   you are in the app (and survive a reload), named timer chains, and the
   hands-free "glove mode" (voice commands + read-aloud). */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, t = LM.t, esc = LM.esc;
  var L = function (it, en) { return LM.lang === 'en' ? en : it; };

  /* ================= global timers ================================== */
  /* Each timer stores its end time, not a countdown, so leaving the page,
     locking the phone or reloading never loses time. */
  var T = LM.timers;
  function st() { var s = LM.store.get(); s.timers = s.timers || []; return s; }
  function persist() { st().timers = T.list.map(function (x) { return x; }); LM.store.save(); }
  function now() { return Date.now(); }
  function leftOf(tm) {
    if (tm.running && tm.endAt) return Math.max(0, Math.round((tm.endAt - now()) / 1000));
    return tm.left;
  }
  function alarm() {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 380, 760].forEach(function (d0) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.connect(g); g.connect(ctx.destination);
        o.frequency.value = 880; g.gain.value = 0.22;
        o.start(ctx.currentTime + d0 / 1000);
        o.frequency.setValueAtTime(660, ctx.currentTime + (d0 + 160) / 1000);
        o.stop(ctx.currentTime + (d0 + 320) / 1000);
      });
      setTimeout(function () { try { ctx.close(); } catch (e) { } }, 1500);
    } catch (e) { }
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]); } catch (e) { }
  }
  function notify(title, body) {
    try {
      if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body: body, tag: 'cl-timer' });
    } catch (e) { }
  }
  T.add = function (label, sec, next) {
    var tm = { id: LM.uid('tm'), label: label, total: sec, left: sec, running: false, done: false, endAt: null, next: next || [] };
    T.list.push(tm);
    persist();
    return tm;
  };
  T.startTimer = function (tm) {
    tm.left = leftOf(tm) || tm.total;
    tm.endAt = now() + tm.left * 1000;
    tm.running = true; tm.done = false;
    persist();
    try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { }
  };
  T.pauseTimer = function (tm) { tm.left = leftOf(tm); tm.running = false; tm.endAt = null; persist(); };
  T.resetTimer = function (tm) { tm.left = tm.total; tm.running = false; tm.done = false; tm.endAt = null; persist(); };
  T.remove = function (id) { T.list = T.list.filter(function (x) { return x.id !== id; }); persist(); };
  /* start the next phase of a chain as its own timer */
  T.advance = function (tm) {
    if (!tm.next || !tm.next.length) return null;
    var n = tm.next[0];
    var nt = T.add(n.label, n.sec, tm.next.slice(1));
    T.remove(tm.id);
    T.startTimer(nt);
    LM.voice.say(L('Avvio ', 'Starting ') + n.label);
    return nt;
  };
  T.tick = function () {
    var changed = false;
    T.list.forEach(function (tm) {
      if (!tm.running) return;
      var l = leftOf(tm);
      if (l !== tm.left) { tm.left = l; changed = true; }
      if (l <= 0) {
        tm.running = false; tm.done = true; tm.endAt = null; tm.left = 0; changed = true;
        alarm();
        var nx = tm.next && tm.next.length ? tm.next[0] : null;
        var msg = tm.label + ' — ' + L('finito', 'done') + (nx ? ' · ' + L('poi: ', 'next: ') + nx.label : '');
        U.toast('\u23F0 ' + msg, 6000);
        notify('Companion Lab', msg);
        LM.voice.say(tm.label + L(' finito', ' done') + (nx ? L('. Prossima fase: ', '. Next phase: ') + nx.label : ''));
        if (nx && tm.autoNext) T.advance(tm);
        persist();
      }
    });
    if (changed) { T.draw(); drawDock(); refreshSheet(); }
  };
  /* the protocols page draws its own list into #pr-timers */
  T.draw = function () {
    var box = document.getElementById('pr-timers');
    if (box) box.innerHTML = listHTML();
    drawDock();
  };
  function fmtNext(tm) {
    return tm.next && tm.next.length ? '<small>' + esc(L('poi', 'then')) + ': ' + tm.next.map(function (n) {
      return esc(n.label) + ' ' + LM.hhmmss(n.sec);
    }).join(' \u2192 ') + '</small>' : '';
  }
  function listHTML() {
    if (!T.list.length) return '<div class="mini">' + esc(L('Nessun timer. Creane uno qui sotto.', 'No timers. Create one below.')) + '</div>';
    return T.list.map(function (tm) {
      var l = leftOf(tm), pct = tm.total ? 100 - (l / tm.total * 100) : 0;
      return '<div class="timer' + (tm.running ? ' run' : '') + (tm.done ? ' done' : '') + '" style="--p:' + pct.toFixed(1) + '%">' +
        '<span class="tv">' + esc(LM.hhmmss(l)) + '</span>' +
        '<span class="tlab">' + esc(tm.label) + fmtNext(tm) + '</span>' +
        (tm.done && tm.next && tm.next.length ? '<button class="btn sm primary" data-tm="' + tm.id + '" data-tact="next">' + esc(L('Fase dopo', 'Next phase')) + '</button>' :
          '<button class="btn sm" data-tm="' + tm.id + '" data-tact="toggle">' + esc(tm.running ? t('pro.pause') : t('pro.start')) + '</button>') +
        '<button class="btn sm ghost" data-tm="' + tm.id + '" data-tact="reset">' + esc(t('pro.resetT')) + '</button>' +
        '<button class="btn sm ghost danger" data-tm="' + tm.id + '" data-tact="del">&times;</button></div>';
    }).join('');
  }
  function act(id, a) {
    var tm = T.list.filter(function (x) { return x.id === id; })[0];
    if (!tm) return;
    if (a === 'toggle') { if (tm.running) T.pauseTimer(tm); else T.startTimer(tm); }
    if (a === 'reset') T.resetTimer(tm);
    if (a === 'del') T.remove(id);
    if (a === 'next') T.advance(tm);
    T.draw(); refreshSheet();
  }
  /* one delegated handler for every timer button, wherever it is drawn */
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-tm][data-tact]') : null;
    if (!b) return;
    e.stopImmediatePropagation();
    act(b.getAttribute('data-tm'), b.getAttribute('data-tact'));
  }, true);

  /* parse "Centrifuga 5; Lavaggio 10; Primario 60" → chain of phases (minutes) */
  T.parseChain = function (txt) {
    return String(txt || '').split(/[;\n]+/).map(function (p) {
      p = p.trim(); if (!p) return null;
      var m = p.match(/^(.*?)[\s:]*([\d.,]+)\s*(h|ore|min|m|s|sec)?\s*$/i);
      if (!m) return null;
      var n = LM.num(m[2]), u = (m[3] || 'min').toLowerCase();
      var sec = u === 'h' || u === 'ore' ? n * 3600 : (u === 's' || u === 'sec' ? n : n * 60);
      return { label: (m[1] || '').trim() || L('Fase', 'Phase'), sec: Math.round(sec) };
    }).filter(Boolean);
  };

  /* floating dock: visible on every page while a timer exists */
  function drawDock() {
    var dock = document.getElementById('tdock');
    if (!dock) {
      dock = document.createElement('button');
      dock.id = 'tdock'; dock.className = 'tdock';
      dock.onclick = function () { T.openSheet(); };
      document.body.appendChild(dock);
    }
    var act0 = T.list.filter(function (x) { return x.running || x.done; });
    if (!T.list.length) { dock.hidden = true; return; }
    dock.hidden = false;
    var first = act0.slice().sort(function (a, b) { return (a.done ? -1 : leftOf(a)) - (b.done ? -1 : leftOf(b)); })[0] || T.list[0];
    dock.classList.toggle('ring', T.list.some(function (x) { return x.done; }));
    dock.innerHTML = LM.icon('history') + '<span class="td-v">' + esc(LM.hhmmss(leftOf(first))) + '</span>' +
      '<span class="td-l">' + esc(first.label) + '</span>' + (T.list.length > 1 ? '<span class="td-n">+' + (T.list.length - 1) + '</span>' : '');
  }
  function refreshSheet() {
    var b = document.getElementById('ts-list');
    if (b) b.innerHTML = listHTML();
  }
  T.openSheet = function () {
    U.sheet(L('Timer', 'Timers'),
      '<div id="ts-list">' + listHTML() + '</div>' + T.formHTML('ts'));
    T.wireForm('ts', refreshSheet);
  };
  T.formHTML = function (p) {
    return '<div class="tform">' +
      '<div class="grid g3">' +
      U.field({ id: p + '-name', label: L('Nome', 'Name'), ph: L('Centrifuga, Ab primario…', 'Spin, primary Ab…') }) +
      U.field({ id: p + '-min', label: L('Minuti', 'Minutes'), numeric: true, ph: '10' }) +
      U.field({ id: p + '-chain', label: L('Poi (fasi successive)', 'Then (next phases)'), ph: L('Lavaggio 5; Secondario 60', 'Wash 5; Secondary 60') }) +
      '</div>' +
      '<div class="row"><label class="row tight mini"><input type="checkbox" id="' + p + '-auto" checked> ' +
      esc(L('Avvia da sola la fase successiva', 'Start the next phase automatically')) + '</label><span class="spacer"></span>' +
      [1, 5, 10, 15, 30, 60].map(function (m) { return '<button class="btn sm" data-qmin="' + m + '">' + (m < 60 ? m + ' min' : '1 h') + '</button>'; }).join('') +
      '<button class="btn sm primary" id="' + p + '-go">' + esc(L('Avvia', 'Start')) + '</button></div></div>';
  };
  T.wireForm = function (p, after) {
    var go = function (minOverride) {
      var name = document.getElementById(p + '-name').value.trim();
      var min = minOverride || LM.num(document.getElementById(p + '-min').value);
      if (!isFinite(min) || min <= 0) return U.toast(L('Metti i minuti', 'Enter minutes'));
      var chain = T.parseChain(document.getElementById(p + '-chain').value);
      var tm = T.add(name || ('Timer ' + (T.list.length + 1)), Math.round(min * 60), chain);
      tm.autoNext = document.getElementById(p + '-auto').checked;
      T.startTimer(tm);
      T.draw(); if (after) after();
      document.getElementById(p + '-name').value = '';
      document.getElementById(p + '-chain').value = '';
    };
    document.getElementById(p + '-go').onclick = function () { go(); };
    LM.$$('[data-qmin]', document.getElementById(p + '-go').closest('.tform')).forEach(function (b) {
      b.onclick = function () { go(Number(b.getAttribute('data-qmin'))); };
    });
  };
  /* a protocol becomes a timer chain: every timed step is a phase */
  T.fromProtocol = function (p) {
    var phases = p.steps.filter(function (s) { return s.sec > 0; }).map(function (s) { return { label: s.text || t('pro.step'), sec: s.sec }; });
    if (!phases.length) return U.toast(L('Nessun passaggio con durata', 'No timed steps'));
    var tm = T.add(phases[0].label, phases[0].sec, phases.slice(1));
    tm.autoNext = false;
    T.startTimer(tm); T.draw();
    U.toast(L('Catena avviata: ', 'Chain started: ') + phases.length + L(' fasi', ' phases'));
  };

  /* ================= glove mode: voice ============================== */
  var V = LM.voice = { on: false };
  var SR = root.SpeechRecognition || root.webkitSpeechRecognition;
  var rec = null, handler = null;
  V.supported = !!SR;
  V.say = function (text) {
    try {
      if (!LM.store.get().voiceRead && !V.on) return;
      if (!root.speechSynthesis) return;
      var u = new SpeechSynthesisUtterance(text);
      u.lang = LM.lang === 'en' ? 'en-GB' : 'it-IT';
      u.rate = 1.02;
      root.speechSynthesis.cancel();
      root.speechSynthesis.speak(u);
    } catch (e) { }
  };
  /* spoken numbers: "cento microlitri" stays as the screen shows it, so we
     simply read the display value; µL → microlitri for the synthesizer. */
  V.speakable = function (s) {
    return String(s || '').replace(/µL|\u00b5L/g, L(' microlitri', ' microlitres')).replace(/mL/g, L(' millilitri', ' millilitres'))
      .replace(/nL/g, L(' nanolitri', ' nanolitres')).replace(/µM|\u00b5M/g, L(' micromolare', ' micromolar')).replace(/mM/g, L(' millimolare', ' millimolar'))
      .replace(/ng/g, L(' nanogrammi', ' nanograms')).replace(/mg/g, L(' milligrammi', ' milligrams'));
  };
  var CMDS = {
    done: /(fatto|fatta|ok|avanti|prossim|next|done|vai)/i,
    back: /(indietro|annulla|torna|undo|back)/i,
    repeat: /(ripeti|cosa|dove|repeat|again|what)/i,
    timer: /(timer|minut|minute)/i,
    stop: /(stop|basta|chiudi|esci|exit)/i
  };
  V.parse = function (txt) {
    if (CMDS.timer.test(txt)) {
      var m = txt.match(/([\d.,]+)/);
      var words = { uno: 1, un: 1, due: 2, tre: 3, cinque: 5, dieci: 10, quindici: 15, venti: 20, trenta: 30, one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
      var n = m ? LM.num(m[1]) : NaN;
      if (!isFinite(n)) Object.keys(words).forEach(function (w) { if (new RegExp('\\b' + w + '\\b', 'i').test(txt)) n = words[w]; });
      return { cmd: 'timer', n: n };
    }
    if (CMDS.stop.test(txt)) return { cmd: 'stop' };
    if (CMDS.back.test(txt)) return { cmd: 'back' };
    if (CMDS.repeat.test(txt)) return { cmd: 'repeat' };
    if (CMDS.done.test(txt)) return { cmd: 'done' };
    return null;
  };
  V.start = function (onCmd) {
    handler = onCmd;
    if (!SR) { U.toast(L('Il riconoscimento vocale non è supportato da questo browser (usa Chrome)', 'Speech recognition not supported here (use Chrome)'), 4000); return false; }
    if (rec) { V.on = true; return true; }
    rec = new SR();
    rec.lang = LM.lang === 'en' ? 'en-GB' : 'it-IT';
    rec.continuous = true; rec.interimResults = false;
    rec.onresult = function (e) {
      var txt = e.results[e.results.length - 1][0].transcript;
      var c = V.parse(txt);
      if (!c) return;
      if (c.cmd === 'timer') {
        if (isFinite(c.n) && c.n > 0) {
          var tm = T.add(L('Timer vocale ', 'Voice timer ') + c.n + ' min', Math.round(c.n * 60));
          T.startTimer(tm); T.draw();
          V.say(L('Timer di ', 'Timer for ') + c.n + L(' minuti avviato', ' minutes started'));
        }
        return;
      }
      if (c.cmd === 'stop') { V.stop(); if (handler) handler('stop'); return; }
      if (handler) handler(c.cmd);
    };
    rec.onend = function () { if (V.on) { try { rec.start(); } catch (e) { } } else rec = null; };
    rec.onerror = function (e) {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        V.on = false; U.toast(L('Microfono non consentito', 'Microphone blocked'), 3500); paintMic();
      }
    };
    try { rec.start(); V.on = true; } catch (e) { V.on = false; }
    paintMic();
    return V.on;
  };
  V.stop = function () { V.on = false; try { if (rec) rec.stop(); } catch (e) { } rec = null; paintMic(); };
  V.toggle = function (onCmd) { if (V.on) V.stop(); else V.start(onCmd); paintMic(); };
  function paintMic() { LM.$$('[data-mic]').forEach(function (b) { b.classList.toggle('live', V.on); }); }
  V.paint = paintMic;
  V.micBtn = function () {
    return '<button class="btn mic" data-mic>' + '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>' +
      '<span>' + esc(L('Modalità guanti', 'Glove mode')) + '</span></button>';
  };
  V.helpHTML = function () {
    return '<div class="mini voice-help">' + esc(L('Di\' "fatto" / "avanti", "indietro", "ripeti", "timer 5 minuti", "stop".',
      'Say "done" / "next", "back", "repeat", "timer 5 minutes", "stop".')) + '</div>';
  };

  /* ================= bench mode upgrade: voice + read-aloud ========== */
  var B = LM.bench;
  var oldDraw = B.draw;
  function benchCurrent() {
    var b = LM.store.get().bench; if (!b) return -1;
    for (var i = 0; i < b.lines.length; i++) if (!b.lines[i].done) return i;
    return -1;
  }
  function benchSpeak() {
    var b = LM.store.get().bench, i = benchCurrent();
    if (!b) return;
    if (i < 0) return V.say(L('Tutto fatto', 'All done'));
    var l = b.lines[i];
    V.say((i + 1) + '. ' + l.text + (l.value ? ', ' + V.speakable(l.value) : ''));
  }
  B.voiceCmd = function (cmd) {
    var b = LM.store.get().bench; if (!b) return;
    var i = benchCurrent();
    if (cmd === 'done' && i >= 0) { b.lines[i].done = true; LM.store.save(); B.draw(); benchSpeak(); }
    if (cmd === 'back') {
      for (var j = b.lines.length - 1; j >= 0; j--) if (b.lines[j].done) { b.lines[j].done = false; break; }
      LM.store.save(); B.draw(); benchSpeak();
    }
    if (cmd === 'repeat') benchSpeak();
    if (cmd === 'stop') B.draw();
  };
  B.draw = function () {
    oldDraw();
    var bar = document.querySelector('#bench .bench-bar');
    var b = LM.store.get().bench;
    if (bar && b && b.lines && b.lines.length) {
      var holder = document.createElement('span');
      holder.innerHTML = V.micBtn();
      bar.insertBefore(holder.firstChild, bar.children[1]);
      var h2 = document.querySelector('#bench h2');
      if (h2) h2.insertAdjacentHTML('afterend', V.helpHTML());
      var cur = benchCurrent();
      var el = cur >= 0 ? document.querySelector('#bench [data-bn="' + cur + '"]') : null;
      if (el) el.classList.add('cur');
      var done = b.lines.filter(function (l) { return l.done; }).length;
      bar.insertAdjacentHTML('afterend', '<div class="bench-prog"><i style="width:' + (done / b.lines.length * 100).toFixed(1) + '%"></i></div>');
      document.querySelector('#bench [data-mic]').onclick = function () {
        V.toggle(B.voiceCmd);
        if (V.on) benchSpeak();
      };
      paintMic();
    }
  };
  var oldClose = B.close;
  B.close = function () { if (V.on) V.stop(); oldClose(); };

  /* ================= boot ============================================ */
  function restore() {
    var tb = document.querySelector('.top-tools');
    if (tb && !document.getElementById('btn-timers')) {
      var bt = document.createElement('button');
      bt.className = 'icon-btn'; bt.id = 'btn-timers'; bt.title = L('Timer', 'Timers');
      bt.innerHTML = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13.5" r="7"/><path d="M12 10v3.5l2.3 1.6M9.5 3.5h5M12 3.5v3"/></svg>';
      bt.onclick = function () { T.openSheet(); };
      tb.insertBefore(bt, tb.querySelector('#btn-bench'));
    }
    var saved = st().timers || [];
    T.list = saved.filter(function (x) { return x && x.id; });
    T.list.forEach(function (tm) { if (tm.running && tm.endAt && tm.endAt < now()) { tm.left = 0; } });
    setInterval(T.tick, 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) T.tick(); });
    drawDock();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(restore, 0); });
  else setTimeout(restore, 0);
})(typeof window !== 'undefined' ? window : globalThis);
