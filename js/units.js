/* units.js — the unit engine shared by every calculator.
   Dimensions: molar, massconc, volconc(%v/v), volume, mass, ratio, cellconc,
               activityconc, dimensionless, time, length, temperature.
   Cross-dimension conversions go through molecular weight (molar <-> massconc)
   and through density (v/v <-> massconc) when supplied. */
(function (root) {
  'use strict';
  var LM = root.LM = root.LM || {};
  var U = LM.units = {};

  // factor = value of 1 unit expressed in the dimension's base unit
  var TABLE = {
    // molar, base = M (mol/L)
    'M': { d: 'molar', f: 1 }, 'mM': { d: 'molar', f: 1e-3 }, 'uM': { d: 'molar', f: 1e-6 },
    'nM': { d: 'molar', f: 1e-9 }, 'pM': { d: 'molar', f: 1e-12 }, 'fM': { d: 'molar', f: 1e-15 },
    // mass concentration, base = g/L  (note: g/L == mg/mL == ug/uL)
    'g/L': { d: 'massconc', f: 1 }, 'mg/mL': { d: 'massconc', f: 1 }, 'ug/uL': { d: 'massconc', f: 1 },
    'mg/L': { d: 'massconc', f: 1e-3 }, 'ug/mL': { d: 'massconc', f: 1e-3 }, 'ng/uL': { d: 'massconc', f: 1e-3 },
    'ug/L': { d: 'massconc', f: 1e-6 }, 'ng/mL': { d: 'massconc', f: 1e-6 }, 'pg/uL': { d: 'massconc', f: 1e-6 },
    'ng/L': { d: 'massconc', f: 1e-9 }, 'pg/mL': { d: 'massconc', f: 1e-9 },
    'kg/L': { d: 'massconc', f: 1e3 },
    '%(w/v)': { d: 'massconc', f: 10 },      // 1 % w/v = 10 g/L
    'ppm': { d: 'massconc', f: 1e-3 },        // 1 ppm = 1 mg/L (aqueous)
    'ppb': { d: 'massconc', f: 1e-6 },
    // volume concentration, base = % v/v
    '%(v/v)': { d: 'volconc', f: 1 },
    // volume, base = L
    'L': { d: 'volume', f: 1 }, 'mL': { d: 'volume', f: 1e-3 }, 'uL': { d: 'volume', f: 1e-6 },
    'nL': { d: 'volume', f: 1e-9 }, 'dL': { d: 'volume', f: 1e-1 },
    // mass, base = g
    'kg': { d: 'mass', f: 1e3 }, 'g': { d: 'mass', f: 1 }, 'mg': { d: 'mass', f: 1e-3 },
    'ug': { d: 'mass', f: 1e-6 }, 'ng': { d: 'mass', f: 1e-9 }, 'pg': { d: 'mass', f: 1e-12 },
    // amount of substance, base = mol
    'mol': { d: 'amount', f: 1 }, 'mmol': { d: 'amount', f: 1e-3 }, 'umol': { d: 'amount', f: 1e-6 },
    'nmol': { d: 'amount', f: 1e-9 }, 'pmol': { d: 'amount', f: 1e-12 }, 'fmol': { d: 'amount', f: 1e-15 },
    // cells, base = cells/mL
    'cells/mL': { d: 'cellconc', f: 1 }, 'cells/uL': { d: 'cellconc', f: 1e3 }, 'cells/L': { d: 'cellconc', f: 1e-3 },
    'cells/cm2': { d: 'celldens', f: 1 },
    'cells': { d: 'cells', f: 1 },
    // activity, base = U/mL
    'U/mL': { d: 'activityconc', f: 1 }, 'U/uL': { d: 'activityconc', f: 1e3 }, 'U/L': { d: 'activityconc', f: 1e-3 },
    'mU/mL': { d: 'activityconc', f: 1e-3 },
    'U': { d: 'activity', f: 1 },
    // plain ratio / factor
    'x': { d: 'ratio', f: 1 }, 'fold': { d: 'ratio', f: 1 },
    // misc
    's': { d: 'time', f: 1 }, 'min': { d: 'time', f: 60 }, 'h': { d: 'time', f: 3600 },
    'cm': { d: 'length', f: 1 }, 'mm': { d: 'length', f: 0.1 }, 'm': { d: 'length', f: 100 },
    'cm2': { d: 'area', f: 1 },
    'bp': { d: 'bp', f: 1 }, 'kb': { d: 'bp', f: 1e3 }
  };
  U.TABLE = TABLE;

  // display spelling (µ instead of u)
  var PRETTY = { 'uM': 'µM', 'ug/uL': 'µg/µL', 'ug/mL': 'µg/mL', 'ug/L': 'µg/L', 'ng/uL': 'ng/µL', 'pg/uL': 'pg/µL', 'uL': 'µL', 'ug': 'µg', 'umol': 'µmol', 'cells/uL': 'cellule/µL', 'U/uL': 'U/µL', 'cells/cm2': 'cellule/cm²', 'cells/mL': 'cellule/mL', 'cells/L': 'cellule/L', 'cells': 'cellule', 'cm2': 'cm²', '%(w/v)': '% p/v', '%(v/v)': '% v/v' };
  var PRETTY_EN = { 'uM': 'µM', 'ug/uL': 'µg/µL', 'ug/mL': 'µg/mL', 'ug/L': 'µg/L', 'ng/uL': 'ng/µL', 'pg/uL': 'pg/µL', 'uL': 'µL', 'ug': 'µg', 'umol': 'µmol', 'cells/uL': 'cells/µL', 'U/uL': 'U/µL', 'cells/cm2': 'cells/cm²', 'cm2': 'cm²', '%(w/v)': '% w/v', '%(v/v)': '% v/v' };
  U.pretty = function (u) {
    if (!u) return '';
    return (LM.lang === 'en' ? (PRETTY_EN[u] || u) : (PRETTY[u] || PRETTY_EN[u] || u));
  };

  // normalise user spelling to a table key
  U.norm = function (u) {
    if (!u) return '';
    var s = String(u).trim()
      .replace(/µ|μ/g, 'u')
      .replace(/\s/g, '')
      .replace(/litri?|liter|litre/ig, 'L')
      .replace(/cellule|cell[s]?/ig, 'cells')
      .replace(/²/g, '2');
    if (/^%$/.test(s)) return '%(w/v)';
    if (/^%?\(?w\/?v\)?%?$/i.test(s)) return '%(w/v)';
    if (/^%?\(?v\/?v\)?%?$/i.test(s)) return '%(v/v)';
    if (TABLE[s]) return s;
    // case-insensitive match on mass/molar prefixes
    var keys = Object.keys(TABLE);
    for (var i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === s.toLowerCase()) return keys[i];
    return s;
  };
  U.dim = function (u) { var k = U.norm(u); return TABLE[k] ? TABLE[k].d : null; };
  U.listFor = function (dim) { return Object.keys(TABLE).filter(function (k) { return TABLE[k].d === dim; }); };

  // Units offered where a concentration is expected
  U.CONC = ['M', 'mM', 'uM', 'nM', 'pM', 'mg/mL', 'ug/mL', 'ng/uL', 'ng/mL', 'ug/uL', 'g/L', '%(w/v)', '%(v/v)', 'ppm', 'U/mL', 'cells/mL'];
  U.VOL = ['uL', 'mL', 'L', 'nL'];
  U.MASS = ['ug', 'mg', 'g', 'ng', 'kg'];

  /* ---------- quantity parsing -------------------------------------- */
  // "10 mM", "1:200", "2.5", "1e6 cells/mL"
  U.parse = function (txt, fallbackUnit) {
    if (txt === null || txt === undefined) return null;
    var s = String(txt).trim();
    if (!s) return null;
    var m = s.match(/^1\s*[:\/]\s*([\d.,eE+\-]+)$/);
    if (m) { var d = LM.num(m[1]); return isFinite(d) && d > 0 ? { v: 1 / d, u: 'x', d: 'ratio', ratio: d } : null; }
    m = s.match(/^([\d.,\-+eE^x\u00d7*]+?)\s*([a-zA-Zµμ%()\/0-9²]*)$/);
    if (!m) return null;
    var v = LM.num(m[1]);
    if (!isFinite(v)) return null;
    var u = U.norm(m[2] || fallbackUnit || '');
    return { v: v, u: u, d: U.dim(u) };
  };

  /* ---------- conversion -------------------------------------------- */
  /* opts: { mw: g/mol, density: g/mL (for v/v <-> w/v) } */
  U.convert = function (value, from, to, opts) {
    opts = opts || {};
    var f = U.norm(from), t = U.norm(to);
    if (!TABLE[f] || !TABLE[t]) throw new Error('unknown unit: ' + (!TABLE[f] ? from : to));
    if (f === t) return value;
    var df = TABLE[f].d, dt = TABLE[t].d;
    var base = value * TABLE[f].f;           // in the source dimension's base
    if (df === dt) return base / TABLE[t].f;

    // molar <-> mass concentration via MW
    if (df === 'molar' && dt === 'massconc') {
      if (!opts.mw) throw new Error('needMw');
      return (base * opts.mw) / TABLE[t].f;   // mol/L * g/mol = g/L
    }
    if (df === 'massconc' && dt === 'molar') {
      if (!opts.mw) throw new Error('needMw');
      return (base / opts.mw) / TABLE[t].f;
    }
    // mass <-> amount via MW
    if (df === 'mass' && dt === 'amount') {
      if (!opts.mw) throw new Error('needMw');
      return (base / opts.mw) / TABLE[t].f;
    }
    if (df === 'amount' && dt === 'mass') {
      if (!opts.mw) throw new Error('needMw');
      return (base * opts.mw) / TABLE[t].f;
    }
    // %v/v <-> mass conc via density
    if (df === 'volconc' && dt === 'massconc') {
      if (!opts.density) throw new Error('needDensity');
      return (base / 100 * opts.density * 1000) / TABLE[t].f; // g/L
    }
    if (df === 'massconc' && dt === 'volconc') {
      if (!opts.density) throw new Error('needDensity');
      return (base / (opts.density * 1000) * 100) / TABLE[t].f;
    }
    throw new Error('badConv');
  };
  U.canConvert = function (from, to, opts) {
    try { U.convert(1, from, to, opts); return true; } catch (e) { return false; }
  };
  // convert to the dimension's base unit
  U.toBase = function (value, unit) {
    var k = U.norm(unit);
    if (!TABLE[k]) throw new Error('unknown unit: ' + unit);
    return value * TABLE[k].f;
  };
  U.fromBase = function (value, unit) {
    var k = U.norm(unit);
    return value / TABLE[k].f;
  };

  /* Pick a readable unit for a volume in litres, mass in grams, etc. */
  U.autoVol = function (litres) {
    var a = Math.abs(litres);
    if (a >= 1) return { v: litres, u: 'L' };
    if (a >= 1e-3) return { v: litres / 1e-3, u: 'mL' };
    if (a >= 1e-6) return { v: litres / 1e-6, u: 'uL' };
    return { v: litres / 1e-9, u: 'nL' };
  };
  U.autoMass = function (grams) {
    var a = Math.abs(grams);
    if (a >= 1e3) return { v: grams / 1e3, u: 'kg' };
    if (a >= 1) return { v: grams, u: 'g' };
    if (a >= 1e-3) return { v: grams / 1e-3, u: 'mg' };
    if (a >= 1e-6) return { v: grams / 1e-6, u: 'ug' };
    if (a >= 1e-9) return { v: grams / 1e-9, u: 'ng' };
    return { v: grams / 1e-12, u: 'pg' };
  };
  // Format a value+unit pair for display
  U.show = function (value, unit, sig) {
    return LM.fmtL(value, sig) + ' ' + U.pretty(unit);
  };
  U.showVol = function (litres, sig) { var a = U.autoVol(litres); return U.show(a.v, a.u, sig); };
  U.showMass = function (grams, sig) { var a = U.autoMass(grams); return U.show(a.v, a.u, sig); };

  /* ---------- pipetting rules --------------------------------------- */
  /* pipettes: [{name, min, max}] in µL */
  U.pickPipette = function (volUL, pipettes) {
    if (!pipettes || !pipettes.length) return null;
    var fit = pipettes.filter(function (p) { return volUL >= p.min && volUL <= p.max; });
    if (fit.length) {
      // the most precise pipette that still fits = the one with smallest max
      fit.sort(function (a, b) { return a.max - b.max; });
      return fit[0];
    }
    var biggest = pipettes.slice().sort(function (a, b) { return b.max - a.max; })[0];
    if (volUL > biggest.max) return { over: true, name: biggest.name, max: biggest.max };
    var smallest = pipettes.slice().sort(function (a, b) { return a.min - b.min; })[0];
    return { under: true, name: smallest.name, min: smallest.min };
  };
  /* Smallest reliably pipettable volume given the pipette set and the user floor */
  U.minPipettable = function (pipettes, floorUL) {
    var m = isFinite(floorUL) ? floorUL : 2;
    if (pipettes && pipettes.length) {
      var s = Math.min.apply(null, pipettes.map(function (p) { return p.min; }));
      m = Math.max(m, s);
    }
    return m;
  };
})(typeof window !== 'undefined' ? window : globalThis);
