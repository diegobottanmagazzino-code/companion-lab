/* formulas.js — expression engine + interactive formulary.
   Every formula solves for whichever variable is left empty. */
(function (root) {
  'use strict';
  var LM = root.LM, U = LM.ui, M = LM.math, t = LM.t, esc = LM.esc;
  var F = LM.formulas = {};

  /* ---------------- expression parser ------------------------------ */
  var FUNCS = {
    log10: Math.log10, log: Math.log10, ln: Math.log, exp: Math.exp, sqrt: Math.sqrt,
    abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin,
    acos: Math.acos, atan: Math.atan, log2: Math.log2, round: Math.round,
    floor: Math.floor, ceil: Math.ceil, sign: Math.sign
  };
  var CONSTS = { pi: Math.PI, e: Math.E, NA: 6.02214076e23, R: 8.314462618 };

  F.tokenize = function (src) {
    var s = String(src).replace(/\u00b7/g, '*').replace(/\u00d7/g, '*').replace(/\u2212/g, '-').replace(/,/g, '.');
    var out = [], i = 0;
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        var j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        if (s[j] === 'e' || s[j] === 'E') {
          var k = j + 1;
          if (s[k] === '+' || s[k] === '-') k++;
          if (/[0-9]/.test(s[k] || '')) { j = k; while (j < s.length && /[0-9]/.test(s[j])) j++; }
        }
        out.push({ t: 'num', v: parseFloat(s.slice(i, j)) }); i = j; continue;
      }
      if (/[A-Za-z_\u0391-\u03c9]/.test(c)) {
        var j2 = i;
        while (j2 < s.length && /[A-Za-z0-9_\u0391-\u03c9]/.test(s[j2])) j2++;
        out.push({ t: 'id', v: s.slice(i, j2) }); i = j2; continue;
      }
      if ('+-*/^()'.indexOf(c) >= 0) { out.push({ t: 'op', v: c }); i++; continue; }
      throw new Error('char: ' + c);
    }
    return out;
  };
  F.toRPN = function (tokens) {
    var out = [], ops = [];
    var prec = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 4, 'u-': 3 };
    var rightAssoc = { '^': true, 'u-': true };
    var prevType = null;
    tokens.forEach(function (tk) {
      if (tk.t === 'num') { out.push(tk); prevType = 'val'; return; }
      if (tk.t === 'id') {
        if (FUNCS[tk.v]) { ops.push({ t: 'fn', v: tk.v }); prevType = 'fn'; }
        else { out.push(tk); prevType = 'val'; }
        return;
      }
      if (tk.v === '(') { ops.push(tk); prevType = '('; return; }
      if (tk.v === ')') {
        while (ops.length && !(ops[ops.length - 1].t === 'op' && ops[ops.length - 1].v === '(')) out.push(ops.pop());
        if (!ops.length) throw new Error('paren');
        ops.pop();
        if (ops.length && ops[ops.length - 1].t === 'fn') out.push(ops.pop());
        prevType = 'val'; return;
      }
      var op = tk.v;
      if ((op === '-' || op === '+') && (prevType === null || prevType === 'op' || prevType === '(' || prevType === 'fn')) {
        if (op === '-') { ops.push({ t: 'op', v: 'u-' }); prevType = 'op'; return; }
        prevType = 'op'; return;
      }
      while (ops.length) {
        var top = ops[ops.length - 1];
        if (top.t === 'fn') { out.push(ops.pop()); continue; }
        if (top.t === 'op' && top.v !== '(' &&
          (prec[top.v] > prec[op] || (prec[top.v] === prec[op] && !rightAssoc[op]))) { out.push(ops.pop()); continue; }
        break;
      }
      ops.push({ t: 'op', v: op });
      prevType = 'op';
    });
    while (ops.length) {
      var o = ops.pop();
      if (o.t === 'op' && o.v === '(') throw new Error('paren');
      out.push(o);
    }
    return out;
  };
  F.evalRPN = function (rpn, vars) {
    var st = [];
    for (var i = 0; i < rpn.length; i++) {
      var tk = rpn[i];
      if (tk.t === 'num') { st.push(tk.v); continue; }
      if (tk.t === 'id') {
        var v = (vars && vars[tk.v] !== undefined) ? vars[tk.v] : CONSTS[tk.v];
        if (v === undefined || !isFinite(v)) return NaN;
        st.push(Number(v)); continue;
      }
      if (tk.t === 'fn') { var a = st.pop(); st.push(FUNCS[tk.v](a)); continue; }
      if (tk.v === 'u-') { st.push(-st.pop()); continue; }
      var b = st.pop(), aa = st.pop();
      switch (tk.v) {
        case '+': st.push(aa + b); break;
        case '-': st.push(aa - b); break;
        case '*': st.push(aa * b); break;
        case '/': st.push(aa / b); break;
        case '^': st.push(Math.pow(aa, b)); break;
        default: return NaN;
      }
    }
    return st.length === 1 ? st[0] : NaN;
  };
  F.compile = function (expr) {
    var rpn = F.toRPN(F.tokenize(expr));
    var fn = function (vars) { return F.evalRPN(rpn, vars); };
    fn.vars = rpn.filter(function (tk) { return tk.t === 'id' && CONSTS[tk.v] === undefined; })
      .map(function (tk) { return tk.v; })
      .filter(function (v, i, a) { return a.indexOf(v) === i; });
    return fn;
  };
  /* Split "a = b" into both sides */
  F.parseEquation = function (src) {
    var parts = String(src).split('=');
    if (parts.length === 1) return { lhs: null, rhs: F.compile(parts[0]), lhsName: null, src: src };
    if (parts.length !== 2) throw new Error('eq');
    var lhsRaw = parts[0].trim();
    var lhsIsVar = /^[A-Za-z_\u0391-\u03c9][A-Za-z0-9_\u0391-\u03c9]*$/.test(lhsRaw);
    return {
      lhs: F.compile(parts[0]), rhs: F.compile(parts[1]),
      lhsName: lhsIsVar ? lhsRaw : null, src: src
    };
  };
  F.varsOf = function (src) {
    var eq = F.parseEquation(src);
    var v = (eq.lhs ? eq.lhs.vars : []).concat(eq.rhs.vars);
    return v.filter(function (x, i, a) { return a.indexOf(x) === i; });
  };

  /* ---------------- solving ---------------------------------------- */
  /* Solve an equation for `target` given the other variables.
     Direct when target is the whole left side, numeric otherwise. */
  F.solve = function (src, values, target) {
    var eq = F.parseEquation(src);
    if (!eq.lhs) {
      // plain expression: the result IS the value
      return { value: eq.rhs(values), direct: true };
    }
    if (eq.lhsName === target && eq.rhs.vars.indexOf(target) < 0) {
      return { value: eq.rhs(values), direct: true };
    }
    var g = function (x) {
      var v = Object.assign({}, values);
      v[target] = x;
      return eq.lhs(v) - eq.rhs(v);
    };
    var r = F.root(g, values[target]);
    return r === null ? { value: NaN, direct: false, failed: true } : { value: r, direct: false };
  };
  /* bracket + bisection + secant polish; tries positive range first (lab values) */
  F.root = function (g, hint) {
    var seeds = [];
    if (isFinite(hint) && hint !== 0) seeds.push(hint);
    seeds = seeds.concat([1, 10, 0.1, 100, 1e3, 1e-3, 1e6, 1e-6, 1e9, 1e-9]);
    var a = null, b = null, ga, gb;
    for (var s = 0; s < seeds.length && a === null; s++) {
      var base = Math.abs(seeds[s]);
      var lo = base / 1e4, hi = base * 1e4;
      var n = 60, prevX = lo, prevG = g(lo);
      for (var i = 1; i <= n; i++) {
        var x = lo * Math.pow(hi / lo, i / n);
        var gx = g(x);
        if (isFinite(prevG) && isFinite(gx) && prevG === 0) { return prevX; }
        if (isFinite(prevG) && isFinite(gx) && prevG * gx < 0) { a = prevX; b = x; ga = prevG; gb = gx; break; }
        prevX = x; prevG = gx;
      }
    }
    if (a === null) {
      // try the negative half-line
      var lo2 = -1e9, hi2 = -1e-9, pX = lo2, pG = g(lo2);
      for (var k = 1; k <= 120; k++) {
        var xx = -Math.pow(10, -9 + 18 * (1 - k / 120));
        var gg = g(xx);
        if (isFinite(pG) && isFinite(gg) && pG * gg < 0) { a = pX; b = xx; ga = pG; gb = gg; break; }
        pX = xx; pG = gg;
      }
    }
    if (a === null) return null;
    for (var it = 0; it < 200; it++) {
      var m = (a + b) / 2, gm = g(m);
      if (!isFinite(gm)) break;
      if (Math.abs(b - a) <= Math.abs(m) * 1e-12 + 1e-15 || gm === 0) return m;
      if (ga * gm < 0) { b = m; gb = gm; } else { a = m; ga = gm; }
    }
    return (a + b) / 2;
  };

  /* ---------------- built-in catalogue ------------------------------ */
  /* cat: chem | bio | stat | phys */
  F.BUILTIN = [
    {
      id: 'c1v1', cat: 'chem', name: ['C1·V1 = C2·V2', 'C1·V1 = C2·V2'],
      expr: 'C1*V1 = C2*V2',
      vars: [{ s: 'C1', l: ['Concentrazione stock', 'Stock concentration'] }, { s: 'V1', l: ['Volume di stock', 'Stock volume'] },
      { s: 'C2', l: ['Concentrazione finale', 'Final concentration'] }, { s: 'V2', l: ['Volume finale', 'Final volume'] }],
      about: ['La diluizione di base: la quantità di soluto non cambia, cambia solo il volume.', 'The basic dilution: the amount of solute does not change, only the volume does.'],
      pitfalls: ['C1 e C2 devono essere nella stessa unità, V1 e V2 pure. Il solvente da aggiungere è V2 − V1, non V2.',
        'C1 and C2 must share a unit, and so must V1 and V2. The solvent to add is V2 − V1, not V2.'],
      ex: ['Da uno stock 100 mM a 10 mL di 2 mM servono 0,2 mL di stock e 9,8 mL di solvente.',
        'From a 100 mM stock to 10 mL of 2 mM you need 0.2 mL of stock and 9.8 mL of solvent.']
    },
    {
      id: 'molarity', cat: 'chem', name: ['Molarità da massa', 'Molarity from mass'],
      expr: 'M = m / (PM * V)',
      vars: [{ s: 'M', l: ['Molarità (mol/L)', 'Molarity (mol/L)'] }, { s: 'm', l: ['Massa (g)', 'Mass (g)'] },
      { s: 'PM', l: ['Peso molecolare (g/mol)', 'Molecular weight (g/mol)'] }, { s: 'V', l: ['Volume (L)', 'Volume (L)'] }],
      about: ['Converte una pesata in concentrazione molare.', 'Turns a weighing into a molar concentration.'],
      pitfalls: ['Usa il PM della forma che hai in mano: anidro e idrato pesano diverso.', 'Use the MW of the form you actually have: anhydrous and hydrate differ.'],
      ex: ['5,844 g di NaCl (PM 58,44) in 1 L danno 0,1 M.', '5.844 g of NaCl (MW 58.44) in 1 L give 0.1 M.']
    },
    {
      id: 'massconc', cat: 'chem', name: ['Massa da concentrazione', 'Mass from concentration'],
      expr: 'm = C * V',
      vars: [{ s: 'm', l: ['Massa (mg)', 'Mass (mg)'] }, { s: 'C', l: ['Concentrazione (mg/mL)', 'Concentration (mg/mL)'] }, { s: 'V', l: ['Volume (mL)', 'Volume (mL)'] }],
      about: ['Quanto pesare per un volume dato, in unità di massa.', 'How much to weigh for a given volume, in mass units.'],
      pitfalls: ['mg/mL = g/L = µg/µL: sono la stessa cosa.', 'mg/mL = g/L = µg/µL: they are the same number.'],
      ex: ['10 mg/mL in 5 mL: pesare 50 mg.', '10 mg/mL in 5 mL: weigh 50 mg.']
    },
    {
      id: 'percent', cat: 'chem', name: ['Percentuale p/v', 'Percent w/v'],
      expr: 'P = (m / V) * 100',
      vars: [{ s: 'P', l: ['% p/v', '% w/v'] }, { s: 'm', l: ['Massa (g)', 'Mass (g)'] }, { s: 'V', l: ['Volume (mL)', 'Volume (mL)'] }],
      about: ['1% p/v = 1 g in 100 mL = 10 mg/mL.', '1% w/v = 1 g in 100 mL = 10 mg/mL.'],
      pitfalls: ['Non confondere p/v con v/v: per i liquidi (Triton, Tween) di solito si intende v/v.', 'Do not mix up w/v with v/v: for liquids (Triton, Tween) v/v is usually meant.'],
      ex: ['4% PFA = 4 g in 100 mL = 40 mg/mL.', '4% PFA = 4 g in 100 mL = 40 mg/mL.']
    },
    {
      id: 'hh', cat: 'chem', name: ['Henderson-Hasselbalch', 'Henderson-Hasselbalch'],
      expr: 'pH = pKa + log10(base / acido)',
      vars: [{ s: 'pH', l: ['pH', 'pH'] }, { s: 'pKa', l: ['pKa', 'pKa'] },
      { s: 'base', l: ['Forma basica (M)', 'Basic form (M)'] }, { s: 'acido', l: ['Forma acida (M)', 'Acidic form (M)'] }],
      about: ['Dà il pH di un tampone dal rapporto tra le due forme, o il rapporto necessario per un pH voluto.',
        'Gives the pH of a buffer from the ratio of the two forms, or the ratio needed for a target pH.'],
      pitfalls: ['Vale vicino al pKa (±1 unità). Il pKa dipende dalla temperatura: il Tris si sposta di −0,028/°C.',
        'Valid near the pKa (±1 unit). The pKa is temperature-dependent: Tris shifts by −0.028/°C.'],
      ex: ['Fosfato pKa2 7,2: per pH 7,4 il rapporto base/acido è 1,58.', 'Phosphate pKa2 7.2: for pH 7.4 the base/acid ratio is 1.58.']
    },
    {
      id: 'beer', cat: 'chem', name: ['Lambert-Beer', 'Beer-Lambert'],
      expr: 'A = eps * c * l',
      vars: [{ s: 'A', l: ['Assorbanza', 'Absorbance'] }, { s: 'eps', l: ['Coefficiente ε (M⁻¹cm⁻¹)', 'Coefficient ε (M⁻¹cm⁻¹)'] },
      { s: 'c', l: ['Concentrazione (M)', 'Concentration (M)'] }, { s: 'l', l: ['Cammino ottico (cm)', 'Path length (cm)'] }],
      about: ['Concentrazione da assorbanza quando conosci ε.', 'Concentration from absorbance when ε is known.'],
      pitfalls: ['Lineare solo entro circa A = 1. Sopra, diluisci invece di estrapolare.', 'Linear only up to about A = 1. Above that, dilute instead of extrapolating.'],
      ex: ['A = 0,5, ε = 50000, l = 1 cm → 10 µM.', 'A = 0.5, ε = 50000, l = 1 cm → 10 µM.']
    },
    {
      id: 'dilfactor', cat: 'chem', name: ['Fattore di diluizione', 'Dilution factor'],
      expr: 'DF = Vf / Vi',
      vars: [{ s: 'DF', l: ['Fattore', 'Factor'] }, { s: 'Vf', l: ['Volume finale', 'Final volume'] }, { s: 'Vi', l: ['Volume iniziale', 'Initial volume'] }],
      about: ['Una diluizione 1:10 significa DF = 10: 1 parte su 10 totali.', 'A 1:10 dilution means DF = 10: 1 part in 10 total.'],
      pitfalls: ['"1:10" in alcuni laboratori significa 1 + 10 (DF = 11). Mettersi d\'accordo prima.', '"1:10" in some labs means 1 + 10 (DF = 11). Agree on it first.'],
      ex: ['10 µL portati a 200 µL: DF = 20.', '10 µL brought to 200 µL: DF = 20.']
    },
    {
      id: 'ionic', cat: 'chem', name: ['Forza ionica (1 sale)', 'Ionic strength (single salt)'],
      expr: 'I = 0.5 * c * (z1^2 + z2^2)',
      vars: [{ s: 'I', l: ['Forza ionica (M)', 'Ionic strength (M)'] }, { s: 'c', l: ['Concentrazione (M)', 'Concentration (M)'] },
      { s: 'z1', l: ['Carica del catione', 'Cation charge'] }, { s: 'z2', l: ['Carica dell\'anione', 'Anion charge'] }],
      about: ['Per un sale che si dissocia 1:1. Per miscele, somma i contributi.', 'For a salt dissociating 1:1. For mixtures, sum the contributions.'],
      pitfalls: ['Per CaCl2 vanno contati due Cl⁻: usa il modulo soluzioni per le miscele.', 'For CaCl2 two Cl⁻ must be counted: use the solutions module for mixtures.'],
      ex: ['NaCl 150 mM → I = 0,15 M.', 'NaCl 150 mM → I = 0.15 M.']
    },
    {
      id: 'osmol', cat: 'chem', name: ['Osmolarità', 'Osmolarity'],
      expr: 'Osm = C * i',
      vars: [{ s: 'Osm', l: ['Osmolarità (Osm/L)', 'Osmolarity (Osm/L)'] }, { s: 'C', l: ['Concentrazione (M)', 'Concentration (M)'] },
      { s: 'i', l: ['Particelle per molecola', 'Particles per molecule'] }],
      about: ['Il numero di particelle in soluzione, non di molecole.', 'The number of particles in solution, not of molecules.'],
      pitfalls: ['NaCl ha i = 2, glucosio i = 1, CaCl2 i = 3.', 'NaCl has i = 2, glucose i = 1, CaCl2 i = 3.'],
      ex: ['NaCl 0,15 M → 0,30 Osm/L, vicino all\'isotonia.', 'NaCl 0.15 M → 0.30 Osm/L, close to isotonic.']
    },
    {
      id: 'rcf', cat: 'phys', name: ['RPM → RCF', 'RPM → RCF'],
      expr: 'RCF = 1.118e-5 * r * RPM^2',
      vars: [{ s: 'RCF', l: ['Forza relativa (×g)', 'Relative force (×g)'] }, { s: 'r', l: ['Raggio del rotore (cm)', 'Rotor radius (cm)'] },
      { s: 'RPM', l: ['Giri al minuto', 'Revolutions per minute'] }],
      about: ['I protocolli danno i g, le centrifughe spesso i giri: serve il raggio del rotore.',
        'Protocols give g, centrifuges often give rpm: the rotor radius is what links them.'],
      pitfalls: ['Usa il raggio massimo o quello medio in modo coerente con il protocollo.', 'Use the maximum or the average radius consistently with the protocol.'],
      ex: ['r = 8 cm, 3000 rpm → circa 805 ×g.', 'r = 8 cm, 3000 rpm → about 805 ×g.']
    },
    {
      id: 'doubling', cat: 'bio', name: ['Doubling time', 'Doubling time'],
      expr: 'Td = h * 0.6931471805599453 / ln(N1 / N0)',
      vars: [{ s: 'Td', l: ['Doubling time (h)', 'Doubling time (h)'] }, { s: 'h', l: ['Ore trascorse', 'Hours elapsed'] },
      { s: 'N0', l: ['Cellule iniziali', 'Initial cells'] }, { s: 'N1', l: ['Cellule finali', 'Final cells'] }],
      about: ['Quanto tempo impiega la popolazione a raddoppiare, in fase esponenziale.', 'How long the population takes to double, in exponential phase.'],
      pitfalls: ['Vale solo in fase esponenziale: se le cellule erano confluenti il valore è sottostimato.',
        'Only valid in exponential phase: if the cells were confluent the value is underestimated.'],
      ex: ['Da 1·10⁵ a 4·10⁵ in 24 h → Td = 12 h.', 'From 1·10⁵ to 4·10⁵ in 24 h → Td = 12 h.']
    },
    {
      id: 'moi', cat: 'bio', name: ['MOI', 'MOI'],
      expr: 'MOI = PFU / cellule',
      vars: [{ s: 'MOI', l: ['MOI', 'MOI'] }, { s: 'PFU', l: ['Unità infettanti totali', 'Total infectious units'] },
      { s: 'cellule', l: ['Numero di cellule', 'Number of cells'] }],
      about: ['Particelle infettanti per cellula. Da qui si ricava il volume di inoculo.', 'Infectious particles per cell. The inoculum volume follows from it.'],
      pitfalls: ['Conta le cellule al momento dell\'infezione, non quelle seminate il giorno prima.',
        'Count the cells at the time of infection, not the ones seeded the day before.'],
      ex: ['2·10⁵ cellule a MOI 0,1 → 2·10⁴ PFU.', '2·10⁵ cells at MOI 0.1 → 2·10⁴ PFU.']
    },
    {
      id: 'chamber', cat: 'bio', name: ['Conta in camera', 'Chamber count'],
      expr: 'C = (n / q) * f * 10000 * d',
      vars: [{ s: 'C', l: ['Cellule/mL', 'Cells/mL'] }, { s: 'n', l: ['Cellule contate', 'Cells counted'] },
      { s: 'q', l: ['Quadrati contati', 'Squares counted'] }, { s: 'f', l: ['Fattore del quadrato (1 = grande)', 'Square factor (1 = large)'] },
      { s: 'd', l: ['Fattore di diluizione', 'Dilution factor'] }],
      about: ['Il 10⁴ viene dal volume del quadrato grande della Bürker/Neubauer (0,1 mm³).',
        'The 10⁴ comes from the volume of the large Bürker/Neubauer square (0.1 mm³).'],
      pitfalls: ['Conta almeno 100 cellule su 4 quadrati, e ricordati il Trypan (di solito d = 2).',
        'Count at least 100 cells over 4 squares, and remember Trypan blue (usually d = 2).'],
      ex: ['120 cellule su 4 quadrati, diluizione 1:2 → 6·10⁵ cellule/mL.', '120 cells over 4 squares, 1:2 dilution → 6·10⁵ cells/mL.']
    },
    {
      id: 'a260', cat: 'bio', name: ['A260 → concentrazione', 'A260 → concentration'],
      expr: 'C = A * k * d',
      vars: [{ s: 'C', l: ['Concentrazione (ng/µL)', 'Concentration (ng/µL)'] }, { s: 'A', l: ['A260', 'A260'] },
      { s: 'k', l: ['Fattore (50 dsDNA, 40 RNA, 33 ssDNA)', 'Factor (50 dsDNA, 40 RNA, 33 ssDNA)'] },
      { s: 'd', l: ['Diluizione', 'Dilution'] }],
      about: ['La conversione standard da assorbanza a 260 nm.', 'The standard conversion from absorbance at 260 nm.'],
      pitfalls: ['Controlla sempre 260/280 (≈1,8 DNA, ≈2,0 RNA) e 260/230 (>2,0).', 'Always check 260/280 (≈1.8 DNA, ≈2.0 RNA) and 260/230 (>2.0).'],
      ex: ['A260 = 0,4 per RNA → 16 ng/µL.', 'A260 = 0.4 for RNA → 16 ng/µL.']
    },
    {
      id: 'qpcreff', cat: 'bio', name: ['Efficienza qPCR', 'qPCR efficiency'],
      expr: 'E = (10^(-1/slope) - 1) * 100',
      vars: [{ s: 'E', l: ['Efficienza (%)', 'Efficiency (%)'] }, { s: 'slope', l: ['Pendenza Ct vs log quantità', 'Slope of Ct vs log quantity'] }],
      about: ['Dalla curva standard: una pendenza di −3,32 è il 100%.', 'From the standard curve: a slope of −3.32 means 100%.'],
      pitfalls: ['Accettabile tra 90% e 110% (pendenza −3,6 … −3,1) con R² > 0,99.', 'Acceptable between 90% and 110% (slope −3.6 … −3.1) with R² > 0.99.'],
      ex: ['Pendenza −3,45 → 95%.', 'Slope −3.45 → 95%.']
    },
    {
      id: 'ddct', cat: 'bio', name: ['2^−ΔΔCt', '2^−ΔΔCt'],
      expr: 'FC = 2^(-((Ct_target - Ct_ref) - (Ct_target_c - Ct_ref_c)))',
      vars: [{ s: 'FC', l: ['Fold change', 'Fold change'] }, { s: 'Ct_target', l: ['Ct gene nel campione', 'Ct target in sample'] },
      { s: 'Ct_ref', l: ['Ct housekeeping nel campione', 'Ct reference in sample'] },
      { s: 'Ct_target_c', l: ['Ct gene nel controllo', 'Ct target in control'] },
      { s: 'Ct_ref_c', l: ['Ct housekeeping nel controllo', 'Ct reference in control'] }],
      about: ['Il metodo di Livak per l\'espressione relativa.', 'The Livak method for relative expression.'],
      pitfalls: ['Presuppone efficienze simili tra i due geni: verificale con la curva standard.',
        'It assumes similar efficiencies for the two genes: check them with a standard curve.'],
      ex: ['ΔΔCt = −2 → fold change 4.', 'ΔΔCt = −2 → fold change 4.']
    },
    {
      id: 'tm', cat: 'bio', name: ['Tm primer (regola base)', 'Primer Tm (basic rule)'],
      expr: 'Tm = 64.9 + 41 * (nGC - 16.4) / n',
      vars: [{ s: 'Tm', l: ['Tm (°C)', 'Tm (°C)'] }, { s: 'nGC', l: ['Numero di G + C', 'Number of G + C'] }, { s: 'n', l: ['Lunghezza (nt)', 'Length (nt)'] }],
      about: ['Stima rapida per primer da 14 a 30 nt.', 'Quick estimate for primers of 14 to 30 nt.'],
      pitfalls: ['Per il disegno vero usa il nearest-neighbour: questa è una stima da bancone.', 'For real design use nearest-neighbour: this is a bench estimate.'],
      ex: ['20 nt con 10 GC → circa 62 °C.', '20 nt with 10 GC → about 62 °C.']
    },
    {
      id: 'pmol', cat: 'bio', name: ['DNA: µg → pmol', 'DNA: µg → pmol'],
      expr: 'pmol = (ug / (bp * 660)) * 1e6',
      vars: [{ s: 'pmol', l: ['pmol', 'pmol'] }, { s: 'ug', l: ['Massa (µg)', 'Mass (µg)'] }, { s: 'bp', l: ['Lunghezza (bp)', 'Length (bp)'] }],
      about: ['660 g/mol è il peso medio di una coppia di basi.', '660 g/mol is the average weight of a base pair.'],
      pitfalls: ['Per ssDNA usa 330 g/mol per base.', 'For ssDNA use 330 g/mol per base.'],
      ex: ['1 µg di un frammento da 1000 bp = 1,52 pmol.', '1 µg of a 1000 bp fragment = 1.52 pmol.']
    },
    {
      id: 'ligation', cat: 'bio', name: ['Rapporto di ligazione', 'Ligation ratio'],
      expr: 'ins_ng = vec_ng * (ins_bp / vec_bp) * ratio',
      vars: [{ s: 'ins_ng', l: ['Inserto da usare (ng)', 'Insert to use (ng)'] }, { s: 'vec_ng', l: ['Vettore (ng)', 'Vector (ng)'] },
      { s: 'ins_bp', l: ['Inserto (bp)', 'Insert (bp)'] }, { s: 'vec_bp', l: ['Vettore (bp)', 'Vector (bp)'] },
      { s: 'ratio', l: ['Rapporto molare inserto:vettore', 'Insert:vector molar ratio'] }],
      about: ['Converte un rapporto molare in nanogrammi da pipettare.', 'Turns a molar ratio into nanograms to pipette.'],
      pitfalls: ['3:1 è il punto di partenza; per inserti grandi prova anche 1:1.', '3:1 is the starting point; for large inserts try 1:1 too.'],
      ex: ['50 ng di vettore 5000 bp con inserto 1000 bp a 3:1 → 30 ng.', '50 ng of a 5000 bp vector with a 1000 bp insert at 3:1 → 30 ng.']
    },
    {
      id: 'transf', cat: 'bio', name: ['Efficienza di trasformazione', 'Transformation efficiency'],
      expr: 'eff = colonie / (ng / 1000) / frazione',
      vars: [{ s: 'eff', l: ['CFU/µg', 'CFU/µg'] }, { s: 'colonie', l: ['Colonie contate', 'Colonies counted'] },
      { s: 'ng', l: ['DNA usato (ng)', 'DNA used (ng)'] }, { s: 'frazione', l: ['Frazione piastrata', 'Fraction plated'] }],
      about: ['Il metro di qualità delle cellule competenti.', 'The quality metric of competent cells.'],
      pitfalls: ['Conta solo piastre con 30–300 colonie.', 'Only count plates with 30–300 colonies.'],
      ex: ['200 colonie da 1 ng, piastrato 1/10 → 2·10⁶ CFU/µg.', '200 colonies from 1 ng, 1/10 plated → 2·10⁶ CFU/µg.']
    },
    {
      id: 'od600', cat: 'bio', name: ['OD600 → cellule', 'OD600 → cells'],
      expr: 'cellule = OD * k',
      vars: [{ s: 'cellule', l: ['Cellule/mL', 'Cells/mL'] }, { s: 'OD', l: ['OD600', 'OD600'] }, { s: 'k', l: ['Fattore (E. coli ≈ 8·10⁸)', 'Factor (E. coli ≈ 8·10⁸)'] }],
      about: ['Stima della densità batterica dalla torbidità.', 'Estimate of bacterial density from turbidity.'],
      pitfalls: ['Il fattore cambia con il ceppo e con lo spettrofotometro: taralo una volta.', 'The factor depends on strain and instrument: calibrate it once.'],
      ex: ['OD 0,5 → 4·10⁸ cellule/mL.', 'OD 0.5 → 4·10⁸ cells/mL.']
    },
    {
      id: 'cv', cat: 'stat', name: ['Coefficiente di variazione', 'Coefficient of variation'],
      expr: 'CV = (sd / media) * 100',
      vars: [{ s: 'CV', l: ['CV (%)', 'CV (%)'] }, { s: 'sd', l: ['Deviazione standard', 'Standard deviation'] }, { s: 'media', l: ['Media', 'Mean'] }],
      about: ['La dispersione relativa: utile per confrontare repliche tecniche.', 'Relative dispersion: useful to compare technical replicates.'],
      pitfalls: ['Sopra il 15% su repliche tecniche di ELISA c\'è qualcosa che non va nel pipettaggio.',
        'Above 15% on ELISA technical replicates something is wrong with the pipetting.'],
      ex: ['media 100, sd 8 → CV 8%.', 'mean 100, sd 8 → CV 8%.']
    },
    {
      id: 'sem', cat: 'stat', name: ['Errore standard', 'Standard error'],
      expr: 'SEM = sd / sqrt(n)',
      vars: [{ s: 'SEM', l: ['SEM', 'SEM'] }, { s: 'sd', l: ['Deviazione standard', 'Standard deviation'] }, { s: 'n', l: ['Numero di repliche', 'Number of replicates'] }],
      about: ['Quanto è precisa la media, non quanto variano i dati.', 'How precise the mean is, not how much the data vary.'],
      pitfalls: ['Nei grafici scrivi sempre se la barra è SD o SEM, e con che n.', 'In figures always state whether the bar is SD or SEM, and with what n.'],
      ex: ['sd 8 con n = 4 → SEM 4.', 'sd 8 with n = 4 → SEM 4.']
    },
    {
      id: 'zscore', cat: 'stat', name: ['Z-score', 'Z-score'],
      expr: 'z = (x - media) / sd',
      vars: [{ s: 'z', l: ['Z', 'Z'] }, { s: 'x', l: ['Valore', 'Value'] }, { s: 'media', l: ['Media', 'Mean'] }, { s: 'sd', l: ['Deviazione standard', 'Standard deviation'] }],
      about: ['Quante deviazioni standard dista un valore dalla media.', 'How many standard deviations a value sits from the mean.'],
      pitfalls: ['Con poche repliche usa il test di Grubbs invece di una soglia fissa su z.', 'With few replicates use the Grubbs test instead of a fixed z cut-off.'],
      ex: ['x = 120, media 100, sd 10 → z = 2.', 'x = 120, mean 100, sd 10 → z = 2.']
    },
    {
      id: 'dose', cat: 'bio', name: ['Dose da stock in pozzetto', 'Dose from stock in a well'],
      expr: 'V_stock = (C_fin * V_pozzetto) / C_stock',
      vars: [{ s: 'V_stock', l: ['Volume di stock da aggiungere', 'Stock volume to add'] },
      { s: 'C_fin', l: ['Concentrazione finale voluta', 'Target final concentration'] },
      { s: 'V_pozzetto', l: ['Volume nel pozzetto', 'Volume in the well'] },
      { s: 'C_stock', l: ['Concentrazione dello stock', 'Stock concentration'] }],
      about: ['Il calcolo più frequente al bancone quando si trattano cellule.', 'The most frequent bench calculation when treating cells.'],
      pitfalls: ['Se il volume da aggiungere supera il 1% del pozzetto, considera il veicolo.',
        'If the volume to add exceeds 1% of the well, account for the vehicle.'],
      ex: ['10 µM finali in 2 mL da uno stock 10 mM → 2 µL.', '10 µM final in 2 mL from a 10 mM stock → 2 µL.']
    }
  ];

  F.all = function () {
    var user = LM.store.list('formulas').map(function (f) {
      return {
        id: f.id, cat: 'mine', name: [f.name, f.name], expr: f.expr,
        vars: (f.vars || []).map(function (v) { return { s: v, l: [v, v] }; }),
        about: [f.about || '', f.about || ''], pitfalls: ['', ''], ex: ['', ''], user: true
      };
    });
    return F.BUILTIN.concat(user);
  };
  F.get = function (id) { return F.all().filter(function (f) { return f.id === id; })[0]; };
  var nm = function (f) { return LM.lang === 'en' ? f.name[1] : f.name[0]; };
  var lb = function (v) { return LM.lang === 'en' ? v.l[1] : v.l[0]; };
  var tx = function (a) { return a ? (LM.lang === 'en' ? a[1] : a[0]) : ''; };
  F.label = nm;

  /* ---------------- module ----------------------------------------- */
  var vals = {};
  var curId = null, solveFor = null;

  function solveAndRender() {
    var f = F.get(curId);
    if (!f) return;
    var box = document.getElementById('f-out');
    if (!box) return;
    var known = {}, missing = [];
    f.vars.forEach(function (v) {
      var el = document.getElementById('fv-' + v.s);
      var raw = el ? el.value : '';
      var n = LM.num(raw);
      if (raw !== '' && isFinite(n)) known[v.s] = n; else missing.push(v.s);
    });
    var target = solveFor || (missing.length === 1 ? missing[0] : null);
    if (!target) {
      box.innerHTML = U.flag('info', esc(missing.length > 1
        ? (LM.lang === 'en' ? 'Fill in all but one field, or choose what to solve for.' : 'Compila tutti i campi tranne uno, oppure scegli cosa risolvere.')
        : t('form.noSolution')));
      return;
    }
    delete known[target];
    var res;
    try { res = F.solve(f.expr, known, target); }
    catch (e) { box.innerHTML = U.flag('err', esc(t('form.badExpr'))); return; }
    if (!isFinite(res.value)) { box.innerHTML = U.flag('warn', esc(t('form.noSolution'))); return; }
    var tv = f.vars.filter(function (v) { return v.s === target; })[0];
    var subst = f.expr;
    Object.keys(known).forEach(function (k) {
      subst = subst.replace(new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g'), LM.fmt(known[k]));
    });
    box.innerHTML = U.kpis([{ k: lb(tv), v: LM.fmtL(res.value, 6), hl: true }]) +
      U.steps(['<b class="eq">' + esc(f.expr) + '</b>',
      LM.lang === 'en' ? 'solving for <b>' + esc(target) + '</b>' : 'risolvo per <b>' + esc(target) + '</b>',
      esc(subst),
      '<b>' + esc(target) + ' = ' + LM.fmtL(res.value, 8) + '</b>' +
      (res.direct ? '' : (LM.lang === 'en' ? ' (numerically)' : ' (per via numerica)'))], true) +
      '<div class="row no-print" style="margin-top:10px">' +
      '<button class="btn sm" id="f-rec">' + esc(t('ui.record')) + '</button>' +
      '<button class="btn sm ghost" id="f-copy">' + esc(t('ui.copy')) + '</button></div>';
    document.getElementById('f-rec').onclick = function () {
      LM.history.log({
        module: 'formulary', sub: f.id, title: nm(f),
        summary: target + ' = ' + LM.fmtL(res.value, 6),
        kpis: [{ k: lb(tv), v: LM.fmtL(res.value, 6) }],
        inputs: { id: f.id, vals: known, target: target },
        steps: [esc(f.expr), esc(subst)]
      });
      U.toast(t('ui.recorded'));
    };
    document.getElementById('f-copy').onclick = function () {
      try { navigator.clipboard.writeText(LM.fmt(res.value, 8)); U.toast(t('ui.copied')); } catch (e) { }
    };
    LM.history.log({
      module: 'formulary', sub: f.id, title: nm(f),
      summary: target + ' = ' + LM.fmtL(res.value, 6),
      kpis: [{ k: lb(tv), v: LM.fmtL(res.value, 6) }],
      inputs: { id: f.id, vals: known, target: target },
      steps: [esc(f.expr), esc(subst)]
    }, { auto: true });
  }

  function renderFormula(host, f) {
    curId = f.id;
    var missing = f.vars.map(function (v) { return v.s; });
    host.innerHTML = U.card(nm(f),
      '<div class="steps" style="margin-bottom:12px"><b class="eq">' + esc(f.expr) + '</b></div>' +
      '<div class="grid g3">' + f.vars.map(function (v) {
        return U.field({ label: lb(v), id: 'fv-' + v.s, numeric: true, value: (vals[f.id] && vals[f.id][v.s] !== undefined ? vals[f.id][v.s] : ''), ph: v.s });
      }).join('') + '</div>' +
      U.field({
        label: t('form.solveFor'), id: 'f-target', type: 'select', value: solveFor || '',
        options: [{ v: '', l: LM.lang === 'en' ? 'the empty field' : 'il campo vuoto' }].concat(
          f.vars.map(function (v) { return { v: v.s, l: lb(v) + ' (' + v.s + ')' }; }))
      }) +
      '<div id="f-out"></div>',
      { tools: '<button class="btn sm ghost" data-go="#/formulary">' + esc(t('ui.back')) + '</button>' }) +
      (tx(f.about) ? U.card(t('form.when'), '<p>' + esc(tx(f.about)) + '</p>' +
        (tx(f.pitfalls) ? '<div class="card-sub" style="margin:8px 0 0"><b>' + esc(t('form.pitfalls')) + ':</b> ' + esc(tx(f.pitfalls)) + '</div>' : '') +
        (tx(f.ex) ? '<div class="flag info" style="margin-top:8px"><span class="fi">i</span><span><b>' + esc(t('form.example')) + ':</b> ' + esc(tx(f.ex)) + '</span></div>' : '')) : '');

    f.vars.forEach(function (v) {
      var el = document.getElementById('fv-' + v.s);
      el.addEventListener('input', LM.debounce(function () {
        vals[f.id] = vals[f.id] || {};
        vals[f.id][v.s] = el.value;
        solveAndRender();
      }, 220));
    });
    document.getElementById('f-target').onchange = function () { solveFor = this.value; solveAndRender(); };
    solveAndRender();
  }

  LM.mod({
    id: 'formulary',
    render: function (view, c) {
      var restored = LM.history.takeRestore('formulary');
      if (restored && restored.id) {
        vals[restored.id] = restored.vals || {};
        solveFor = restored.target || null;
        return U.route('#/formulary/' + restored.id, true);
      }
      if (c.sub) {
        var f = F.get(c.sub);
        if (f) return renderFormula(view, f);
      }
      var cats = [{ id: 'chem', l: t('form.cat.chem') }, { id: 'bio', l: t('form.cat.bio') },
      { id: 'stat', l: t('form.cat.stat') }, { id: 'phys', l: t('form.cat.phys') }, { id: 'mine', l: t('form.cat.mine') }];
      var all = F.all();
      view.innerHTML = '<div class="page-head"><div class="ph-txt"><h1>' + esc(t('form.title')) + '</h1><p>' + esc(t('form.sub')) + '</p></div>' +
        '<button class="btn primary no-print" id="f-new">' + esc(t('form.newFormula')) + '</button></div>' +
        cats.map(function (cat) {
          var list = all.filter(function (f) { return f.cat === cat.id; });
          if (!list.length && cat.id !== 'mine') return '';
          return U.card(cat.l, list.length ? '<div class="sw-list">' + list.map(function (f) {
            return '<div class="sw-row"><div class="sw-t">' + esc(nm(f)) + '<small class="num">' + esc(f.expr) + '</small></div>' +
              (f.user ? '<button class="btn sm ghost danger" data-fdel="' + esc(f.id) + '">&times;</button>' : '') +
              '<button class="btn sm" data-go="#/formulary/' + esc(f.id) + '">' + esc(t('ui.open')) + '</button></div>';
          }).join('') + '</div>' : U.empty(t('ui.noresults')));
        }).join('');

      document.getElementById('f-new').onclick = function () {
        var sheet = U.sheet(t('form.newFormula'),
          U.field({ label: t('ui.name'), id: 'nf-name', ph: 'Resa di estrazione' }) +
          U.field({ label: t('form.expr'), id: 'nf-expr', ph: 'resa = (ottenuto / atteso) * 100', hint: t('form.expr.h') }) +
          U.field({ label: t('ui.notes'), id: 'nf-about', type: 'textarea' }) +
          '<div id="nf-vars" class="mini"></div>',
          '<button class="btn" data-sheet-close>' + esc(t('ui.cancel')) + '</button>' +
          '<button class="btn primary" id="nf-ok">' + esc(t('ui.save')) + '</button>');
        var show = function () {
          try {
            var vs = F.varsOf(document.getElementById('nf-expr').value || '0');
            document.getElementById('nf-vars').innerHTML = vs.length ? t('form.vars') + ': ' + vs.map(esc).join(', ') : '';
          } catch (e) { document.getElementById('nf-vars').innerHTML = '<span style="color:var(--danger)">' + esc(t('form.badExpr')) + '</span>'; }
        };
        document.getElementById('nf-expr').oninput = LM.debounce(show, 250);
        document.getElementById('nf-ok').onclick = function () {
          var expr = document.getElementById('nf-expr').value;
          var name = document.getElementById('nf-name').value || t('ui.untitled');
          try {
            var vs = F.varsOf(expr);
            LM.store.upsert('formulas', {
              id: LM.uid('uf'), name: name, expr: expr, vars: vs,
              about: document.getElementById('nf-about').value, scope: 'me'
            });
            U.closeSheet(); U.render(); U.toast(t('ui.saved'));
          } catch (e) { U.toast(t('form.badExpr')); }
        };
      };
      LM.on(view, '[data-fdel]', 'click', function () {
        var id = this.getAttribute('data-fdel');
        U.confirm(t('ui.confirmDelete'), function () { LM.store.remove('formulas', id); U.render(); });
      });
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
