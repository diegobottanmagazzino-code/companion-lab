/* mathlib.js — pure maths used by the quantification and formulary modules.
   No DOM here, so it can be tested on its own. */
(function (root) {
  'use strict';
  var LM = root.LM = root.LM || {};
  var M = LM.math = {};

  /* ---------- descriptive statistics -------------------------------- */
  M.mean = function (a) { a = a.filter(isFinite); return a.length ? LM.sum(a) / a.length : NaN; };
  M.sd = function (a) {
    a = a.filter(isFinite); if (a.length < 2) return NaN;
    var m = M.mean(a);
    return Math.sqrt(a.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) / (a.length - 1));
  };
  M.sem = function (a) { a = a.filter(isFinite); return M.sd(a) / Math.sqrt(a.length); };
  M.cv = function (a) { var m = M.mean(a); return m ? (M.sd(a) / Math.abs(m)) * 100 : NaN; };
  M.median = function (a) {
    a = a.filter(isFinite).slice().sort(function (x, y) { return x - y; });
    if (!a.length) return NaN;
    var h = Math.floor(a.length / 2);
    return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
  };
  // Grubbs test for a single outlier (alpha 0.05, two-sided, critical values table)
  var GRUBBS = { 3: 1.155, 4: 1.481, 5: 1.715, 6: 1.887, 7: 2.020, 8: 2.126, 9: 2.215, 10: 2.290, 11: 2.355, 12: 2.412, 13: 2.462, 14: 2.507, 15: 2.549, 16: 2.585, 17: 2.620, 18: 2.651, 19: 2.681, 20: 2.709, 25: 2.822, 30: 2.908, 40: 3.036, 50: 3.128 };
  M.grubbs = function (a) {
    a = a.filter(isFinite); var n = a.length;
    if (n < 3) return null;
    var m = M.mean(a), s = M.sd(a);
    if (!s) return null;
    var best = null;
    a.forEach(function (v, i) {
      var g = Math.abs(v - m) / s;
      if (!best || g > best.g) best = { g: g, i: i, v: v };
    });
    var keys = Object.keys(GRUBBS).map(Number).sort(function (x, y) { return x - y; });
    var crit = GRUBBS[keys[keys.length - 1]];
    for (var i = 0; i < keys.length; i++) if (keys[i] >= n) { crit = GRUBBS[keys[i]]; break; }
    best.crit = crit; best.outlier = best.g > crit;
    return best;
  };
  // Student t two-sample (Welch) — returns t and df; p via approximation
  M.tTest = function (a, b) {
    a = a.filter(isFinite); b = b.filter(isFinite);
    if (a.length < 2 || b.length < 2) return null;
    var ma = M.mean(a), mb = M.mean(b), va = Math.pow(M.sd(a), 2), vb = Math.pow(M.sd(b), 2);
    var se = Math.sqrt(va / a.length + vb / b.length);
    var t = (ma - mb) / se;
    var df = Math.pow(va / a.length + vb / b.length, 2) /
      (Math.pow(va / a.length, 2) / (a.length - 1) + Math.pow(vb / b.length, 2) / (b.length - 1));
    return { t: t, df: df, p: M.tP(Math.abs(t), df), meanA: ma, meanB: mb };
  };
  /* --- incomplete beta, shared by the t, F and correlation tests --- */
  M.gammaln = function (x) {
    var cof = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, tmp = x + 5.5; tmp -= (x + 0.5) * Math.log(tmp);
    var ser = 1.000000000190015;
    for (var j = 0; j < 6; j++) ser += cof[j] / ++y;
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  };
  M.betacf = function (a, b, x) {
    var MAXIT = 300, EPS = 3e-12, FPMIN = 1e-300;
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d; var h = d;
    for (var m = 1; m <= MAXIT; m++) {
      var m2 = 2 * m;
      var aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  };
  M.betai = function (a, b, x) {
    if (!isFinite(a) || !isFinite(b) || !isFinite(x)) return NaN;
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(M.gammaln(a + b) - M.gammaln(a) - M.gammaln(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * M.betacf(a, b, x) / a : 1 - bt * M.betacf(b, a, 1 - x) / b;
  };
  /* one-way ANOVA. groups: [[...numbers], [...]] */
  M.anova = function (groups) {
    var gs = groups.map(function (g) { return g.filter(isFinite); }).filter(function (g) { return g.length >= 2; });
    if (gs.length < 2) return null;
    var all = [].concat.apply([], gs);
    var grand = M.mean(all), k = gs.length, N = all.length;
    var ssB = 0, ssW = 0;
    gs.forEach(function (g) {
      var m = M.mean(g);
      ssB += g.length * Math.pow(m - grand, 2);
      g.forEach(function (v) { ssW += Math.pow(v - m, 2); });
    });
    var df1 = k - 1, df2 = N - k;
    if (df2 <= 0) return null;
    var msB = ssB / df1, msW = ssW / df2;
    var F = msW > 0 ? msB / msW : Infinity;
    var p = isFinite(F) ? M.betai(df2 / 2, df1 / 2, df2 / (df2 + df1 * F)) : 0;
    return { F: F, df1: df1, df2: df2, p: p, ssB: ssB, ssW: ssW, msB: msB, msW: msW, k: k, n: N, grand: grand, groups: gs };
  };
  /* Pearson correlation with its p value */
  M.pearson = function (xs, ys) {
    var px = [], py = [];
    for (var i = 0; i < Math.min(xs.length, ys.length); i++) {
      if (isFinite(xs[i]) && isFinite(ys[i])) { px.push(xs[i]); py.push(ys[i]); }
    }
    var n = px.length;
    if (n < 3) return null;
    var mx = M.mean(px), my = M.mean(py), sxy = 0, sxx = 0, syy = 0;
    for (i = 0; i < n; i++) { sxy += (px[i] - mx) * (py[i] - my); sxx += Math.pow(px[i] - mx, 2); syy += Math.pow(py[i] - my, 2); }
    var r = sxy / Math.sqrt(sxx * syy);
    var df = n - 2;
    var tv = r * Math.sqrt(df / (1 - r * r));
    return { r: r, r2: r * r, n: n, df: df, t: tv, p: M.tP(Math.abs(tv), df), fit: M.linearFit(px, py) };
  };
  // two-sided p from t (continued fraction for the incomplete beta)
  M.tP = function (t, df) {
    function betacf(a, b, x) {
      var MAXIT = 200, EPS = 3e-12, FPMIN = 1e-300;
      var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      d = 1 / d; var h = d;
      for (var m = 1; m <= MAXIT; m++) {
        var m2 = 2 * m;
        var aa = m * (b - m) * x / ((qam + m2) * (a + m2));
        d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
        c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
        d = 1 / d; h *= d * c;
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
        d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
        c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
        d = 1 / d; var del = d * c; h *= del;
        if (Math.abs(del - 1) < EPS) break;
      }
      return h;
    }
    function gammaln(x) {
      var cof = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
      var y = x, tmp = x + 5.5; tmp -= (x + 0.5) * Math.log(tmp);
      var ser = 1.000000000190015;
      for (var j = 0; j < 6; j++) ser += cof[j] / ++y;
      return -tmp + Math.log(2.5066282746310005 * ser / x);
    }
    function betai(a, b, x) {
      if (x <= 0) return 0; if (x >= 1) return 1;
      var bt = Math.exp(gammaln(a + b) - gammaln(a) - gammaln(b) + a * Math.log(x) + b * Math.log(1 - x));
      return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
    }
    if (!isFinite(t) || !isFinite(df) || df <= 0) return NaN;
    return betai(df / 2, 0.5, df / (df + t * t));
  };

  /* ---------- regression -------------------------------------------- */
  M.linearFit = function (xs, ys) {
    var n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (var i = 0; i < xs.length; i++) {
      if (!isFinite(xs[i]) || !isFinite(ys[i])) continue;
      n++; sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i];
    }
    if (n < 2) return null;
    var den = n * sxx - sx * sx;
    if (!den) return null;
    var m = (n * sxy - sx * sy) / den, q = (sy - m * sx) / n;
    var my = sy / n, ssTot = 0, ssRes = 0;
    for (i = 0; i < xs.length; i++) {
      if (!isFinite(xs[i]) || !isFinite(ys[i])) continue;
      ssTot += Math.pow(ys[i] - my, 2); ssRes += Math.pow(ys[i] - (m * xs[i] + q), 2);
    }
    return {
      type: 'linear', m: m, q: q, r2: ssTot ? 1 - ssRes / ssTot : 1, n: n,
      f: function (x) { return m * x + q; },
      inv: function (y) { return m ? (y - q) / m : NaN; },
      eq: function () { return 'y = ' + LM.fmt(m) + 'x ' + (q >= 0 ? '+ ' : '\u2212 ') + LM.fmt(Math.abs(q)); }
    };
  };
  // Quadratic via normal equations (3x3 solve)
  M.quadFit = function (xs, ys) {
    var pts = [];
    for (var i = 0; i < xs.length; i++) if (isFinite(xs[i]) && isFinite(ys[i])) pts.push([xs[i], ys[i]]);
    if (pts.length < 3) return null;
    var S = [0, 0, 0, 0, 0], T = [0, 0, 0];
    pts.forEach(function (p) {
      var x = p[0], y = p[1];
      S[0] += 1; S[1] += x; S[2] += x * x; S[3] += x * x * x; S[4] += x * x * x * x;
      T[0] += y; T[1] += x * y; T[2] += x * x * y;
    });
    var A = [[S[0], S[1], S[2]], [S[1], S[2], S[3]], [S[2], S[3], S[4]]];
    var c = M.solve3(A, T);
    if (!c) return null;
    var a = c[2], b = c[1], k = c[0];
    var my = M.mean(pts.map(function (p) { return p[1]; })), ssTot = 0, ssRes = 0;
    pts.forEach(function (p) { ssTot += Math.pow(p[1] - my, 2); ssRes += Math.pow(p[1] - (a * p[0] * p[0] + b * p[0] + k), 2); });
    return {
      type: 'quadratic', a: a, b: b, c: k, r2: ssTot ? 1 - ssRes / ssTot : 1, n: pts.length,
      f: function (x) { return a * x * x + b * x + k; },
      inv: function (y) {
        if (Math.abs(a) < 1e-14) return b ? (y - k) / b : NaN;
        var disc = b * b - 4 * a * (k - y);
        if (disc < 0) return NaN;
        var r1 = (-b + Math.sqrt(disc)) / (2 * a), r2 = (-b - Math.sqrt(disc)) / (2 * a);
        var cands = [r1, r2].filter(function (r) { return r >= 0; });
        if (!cands.length) return Math.max(r1, r2);
        return Math.min.apply(null, cands);
      },
      eq: function () { return 'y = ' + LM.fmt(a) + 'x² + ' + LM.fmt(b) + 'x + ' + LM.fmt(k); }
    };
  };
  M.solve3 = function (A, b) {
    var m = [[A[0][0], A[0][1], A[0][2], b[0]], [A[1][0], A[1][1], A[1][2], b[1]], [A[2][0], A[2][1], A[2][2], b[2]]];
    for (var i = 0; i < 3; i++) {
      var piv = i;
      for (var r = i + 1; r < 3; r++) if (Math.abs(m[r][i]) > Math.abs(m[piv][i])) piv = r;
      if (Math.abs(m[piv][i]) < 1e-14) return null;
      var tmp = m[i]; m[i] = m[piv]; m[piv] = tmp;
      for (r = 0; r < 3; r++) {
        if (r === i) continue;
        var f = m[r][i] / m[i][i];
        for (var c2 = i; c2 < 4; c2++) m[r][c2] -= f * m[i][c2];
      }
    }
    return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
  };

  /* ---------- Nelder-Mead (for 4PL / 5PL) ---------------------------- */
  M.nelderMead = function (fn, x0, opts) {
    opts = opts || {};
    var n = x0.length, step = opts.step || 0.12, maxIter = opts.maxIter || 3000, tol = opts.tol || 1e-12;
    var simplex = [x0.slice()];
    for (var i = 0; i < n; i++) {
      var p = x0.slice();
      p[i] = p[i] !== 0 ? p[i] * (1 + step) : step;
      simplex.push(p);
    }
    var vals = simplex.map(fn);
    function order() {
      var idx = simplex.map(function (_, i) { return i; });
      idx.sort(function (a, b) { return vals[a] - vals[b]; });
      simplex = idx.map(function (i) { return simplex[i]; });
      vals = idx.map(function (i) { return vals[i]; });
    }
    for (var it = 0; it < maxIter; it++) {
      order();
      if (Math.abs(vals[n] - vals[0]) < tol * (Math.abs(vals[0]) + tol)) break;
      var centroid = new Array(n).fill(0);
      for (i = 0; i < n; i++) for (var j = 0; j < n; j++) centroid[j] += simplex[i][j] / n;
      var worst = simplex[n];
      var refl = centroid.map(function (c, j) { return c + (c - worst[j]); });
      var fr = fn(refl);
      if (fr < vals[0]) {
        var exp = centroid.map(function (c, j) { return c + 2 * (c - worst[j]); });
        var fe = fn(exp);
        if (fe < fr) { simplex[n] = exp; vals[n] = fe; } else { simplex[n] = refl; vals[n] = fr; }
      } else if (fr < vals[n - 1]) {
        simplex[n] = refl; vals[n] = fr;
      } else {
        var con = centroid.map(function (c, j) { return c + 0.5 * (worst[j] - c); });
        var fc = fn(con);
        if (fc < vals[n]) { simplex[n] = con; vals[n] = fc; }
        else {
          for (i = 1; i <= n; i++) {
            simplex[i] = simplex[i].map(function (v, j) { return simplex[0][j] + 0.5 * (v - simplex[0][j]); });
            vals[i] = fn(simplex[i]);
          }
        }
      }
    }
    order();
    return { x: simplex[0], f: vals[0] };
  };

  /* 4PL:  y = d + (a - d) / (1 + (x/c)^b)
     a = response at x=0 (bottom when b>0 … kept as "a"), d = plateau, c = EC50, b = slope */
  M.fit4PL = function (xs, ys, opts) {
    opts = opts || {};
    var pts = [];
    for (var i = 0; i < xs.length; i++) if (isFinite(xs[i]) && isFinite(ys[i]) && xs[i] > 0) pts.push([xs[i], ys[i]]);
    if (pts.length < 4) return null;
    var X = pts.map(function (p) { return p[0]; }), Y = pts.map(function (p) { return p[1]; });
    var ymin = Math.min.apply(null, Y), ymax = Math.max.apply(null, Y);
    var xmin = Math.min.apply(null, X), xmax = Math.max.apply(null, X);
    var five = !!opts.fivePL;
    function model(p, x) {
      var a = p[0], b = p[1], c = Math.exp(p[2]), d = p[3], g = five ? Math.exp(p[4]) : 1;
      return d + (a - d) / Math.pow(1 + Math.pow(x / c, b), g);
    }
    function err(p) {
      var s = 0;
      for (var i = 0; i < pts.length; i++) {
        var yy = model(p, X[i]);
        if (!isFinite(yy)) return 1e18;
        var r = yy - Y[i];
        if (opts.weighted) { var w = Math.abs(Y[i]) > 1e-12 ? 1 / (Y[i] * Y[i]) : 1; s += r * r * w; }
        else s += r * r;
      }
      return s;
    }
    var best = null;
    var cGuesses = [Math.sqrt(xmin * xmax), M.median(X), (xmin + xmax) / 2];
    var bGuesses = [1, -1, 2, -2, 0.6];
    cGuesses.forEach(function (c0) {
      bGuesses.forEach(function (b0) {
        var p0 = five ? [ymin, b0, Math.log(Math.max(c0, 1e-12)), ymax, 0] : [ymin, b0, Math.log(Math.max(c0, 1e-12)), ymax];
        var r = M.nelderMead(err, p0, { maxIter: 4000 });
        // polish
        r = M.nelderMead(err, r.x, { maxIter: 4000, step: 0.03 });
        if (!best || r.f < best.f) best = r;
      });
    });
    if (!best) return null;
    var p = best.x;
    var a = p[0], b = p[1], c = Math.exp(p[2]), d = p[3], g = five ? Math.exp(p[4]) : 1;
    var my = M.mean(Y), ssTot = 0, ssRes = 0;
    pts.forEach(function (pt) { ssTot += Math.pow(pt[1] - my, 2); ssRes += Math.pow(model(p, pt[0]) - pt[1], 2); });
    return {
      type: five ? '5pl' : '4pl', a: a, b: b, c: c, d: d, g: g,
      r2: ssTot ? 1 - ssRes / ssTot : 1, n: pts.length,
      xmin: xmin, xmax: xmax, ymin: ymin, ymax: ymax,
      f: function (x) { return model(p, x); },
      inv: function (y) {
        // x = c * ((((a-d)/(y-d))^(1/g)) - 1)^(1/b)
        var inner = (a - d) / (y - d);
        if (!isFinite(inner) || inner <= 0) return NaN;
        var t = Math.pow(inner, 1 / g) - 1;
        if (t <= 0) return NaN;
        return c * Math.pow(t, 1 / b);
      },
      eq: function () {
        return 'y = ' + LM.fmt(d) + ' + (' + LM.fmt(a) + ' \u2212 ' + LM.fmt(d) + ') / (1 + (x/' + LM.fmt(c) + ')^' + LM.fmt(b) + ')' + (five ? '^' + LM.fmt(g) : '');
      }
    };
  };
  M.fitAuto = function (xs, ys, kind, opts) {
    if (kind === 'quad') return M.quadFit(xs, ys);
    if (kind === '4pl') return M.fit4PL(xs, ys, opts);
    if (kind === '5pl') return M.fit4PL(xs, ys, Object.assign({}, opts, { fivePL: true }));
    return M.linearFit(xs, ys);
  };

  /* ---------- virology ---------------------------------------------- */
  /* rows: [{logDil: -1, pos: 4, n: 4}] ordered from least to most diluted.
     Returns log10 TCID50 per inoculum volume. */
  M.spearmanKarber = function (rows, stepLog) {
    var r = rows.filter(function (x) { return x.n > 0; });
    if (r.length < 2) return null;
    r = r.slice().sort(function (a, b) { return b.logDil - a.logDil; }); // -1, -2, -3 ...
    var d = Math.abs(stepLog || 1);
    var p = r.map(function (x) { return x.pos / x.n; });
    // x0 = log of the highest dilution with 100% positive; if none, use the first row
    var i0 = 0;
    for (var i = 0; i < p.length; i++) if (p[i] >= 1) i0 = i;
    var x0 = r[i0].logDil;
    var sum = 0;
    for (i = i0; i < p.length; i++) sum += p[i];
    var logTiter = x0 + d / 2 - d * sum;
    return { log10: logTiter, method: 'sk', x0: x0, sumP: sum, d: d, used: r.slice(i0) };
  };
  M.reedMuench = function (rows, stepLog) {
    var r = rows.filter(function (x) { return x.n > 0; })
      .slice().sort(function (a, b) { return b.logDil - a.logDil; }); // least diluted first
    if (r.length < 2) return null;
    var d = Math.abs(stepLog || 1);
    // cumulative positives downwards, negatives upwards
    var cumPos = [], cumNeg = [], acc = 0;
    for (var i = r.length - 1; i >= 0; i--) { acc += r[i].pos; cumPos[i] = acc; }
    acc = 0;
    for (i = 0; i < r.length; i++) { acc += (r[i].n - r[i].pos); cumNeg[i] = acc; }
    var pct = r.map(function (_, i) {
      var t = cumPos[i] + cumNeg[i];
      return t ? (cumPos[i] / t) * 100 : 0;
    });
    var iAbove = -1;
    for (i = 0; i < pct.length; i++) if (pct[i] >= 50) iAbove = i;
    if (iAbove < 0 || iAbove >= pct.length - 1) {
      if (iAbove < 0) return { log10: r[0].logDil, method: 'rm', note: 'below50', pct: pct, cumPos: cumPos, cumNeg: cumNeg };
      return { log10: r[iAbove].logDil, method: 'rm', note: 'above50', pct: pct, cumPos: cumPos, cumNeg: cumNeg };
    }
    var A = pct[iAbove], B = pct[iAbove + 1];
    var pd = (A - 50) / (A - B);
    var logTiter = r[iAbove].logDil - pd * d;
    return { log10: logTiter, method: 'rm', pd: pd, A: A, B: B, pct: pct, cumPos: cumPos, cumNeg: cumNeg, d: d, dilAbove: r[iAbove].logDil };
  };
  // TCID50 -> PFU (Poisson): PFU ≈ 0.7 × TCID50
  M.tcidToPfu = function (tcid) { return tcid * 0.7; };

  /* ---------- qPCR ---------------------------------------------------- */
  M.qpcrEfficiency = function (slope) {
    // slope of Ct vs log10(quantity)
    var e = Math.pow(10, -1 / slope) - 1;
    return { eff: e, pct: e * 100, amplification: e + 1 };
  };
  /* rows: [{sample, group, gene, ct}] */
  M.ddct = function (rows, hk, calibGroup, eff) {
    var byKey = {};
    rows.forEach(function (r) {
      if (!isFinite(r.ct)) return;
      var k = r.sample + '\u0000' + r.gene;
      (byKey[k] = byKey[k] || { sample: r.sample, group: r.group || '', gene: r.gene, cts: [] }).cts.push(r.ct);
    });
    var recs = Object.keys(byKey).map(function (k) {
      var o = byKey[k];
      return { sample: o.sample, group: o.group, gene: o.gene, ct: M.mean(o.cts), sd: M.sd(o.cts), n: o.cts.length };
    });
    var hkBySample = {};
    recs.forEach(function (r) { if (r.gene === hk) hkBySample[r.sample] = r.ct; });
    var out = recs.filter(function (r) { return r.gene !== hk; }).map(function (r) {
      var h = hkBySample[r.sample];
      var dct = (isFinite(h) ? r.ct - h : NaN);
      return { sample: r.sample, group: r.group, gene: r.gene, ct: r.ct, sd: r.sd, n: r.n, hkCt: h, dct: dct };
    });
    // mean ΔCt of the calibrator group, per gene
    var calByGene = {};
    out.forEach(function (r) {
      if (r.group === calibGroup && isFinite(r.dct)) (calByGene[r.gene] = calByGene[r.gene] || []).push(r.dct);
    });
    Object.keys(calByGene).forEach(function (g) { calByGene[g] = M.mean(calByGene[g]); });
    var base = (isFinite(eff) && eff > 0) ? (1 + eff) : 2;
    out.forEach(function (r) {
      var c = calByGene[r.gene];
      r.calDct = c;
      r.ddct = (isFinite(c) && isFinite(r.dct)) ? r.dct - c : NaN;
      r.fold = isFinite(r.ddct) ? Math.pow(base, -r.ddct) : NaN;
      r.log2fold = isFinite(r.fold) ? Math.log2(r.fold) : NaN;
    });
    return { rows: out, calByGene: calByGene, base: base, genes: Object.keys(calByGene) };
  };

  /* ---------- small lab formulas -------------------------------------- */
  M.rcf = function (rpm, radiusCm) { return 1.118e-5 * radiusCm * rpm * rpm; };
  M.rpm = function (rcf, radiusCm) { return Math.sqrt(rcf / (1.118e-5 * radiusCm)); };
  M.gcPct = function (seq) {
    var s = String(seq).toUpperCase().replace(/[^ACGTU]/g, '');
    if (!s.length) return NaN;
    var gc = (s.match(/[GC]/g) || []).length;
    return gc / s.length * 100;
  };
  // Wallace rule (<14 nt) and the salt-adjusted basic formula otherwise
  M.primerTm = function (seq, saltMm, primerNm) {
    var s = String(seq).toUpperCase().replace(/[^ACGTU]/g, '');
    var n = s.length;
    if (!n) return null;
    var gc = (s.match(/[GC]/g) || []).length, at = n - gc;
    if (n < 14) return { tm: 2 * at + 4 * gc, n: n, gc: gc / n * 100, rule: 'wallace' };
    var Na = (saltMm || 50) / 1000;
    var tm = 81.5 + 16.6 * Math.log10(Na) + 0.41 * (gc / n * 100) - 675 / n;
    return { tm: tm, n: n, gc: gc / n * 100, rule: 'salt' };
  };
  // dsDNA: pmol from µg
  M.dnaMassToPmol = function (ug, bp) { return (ug / (bp * 660)) * 1e6; };       // µg -> pmol
  M.dnaPmolToMass = function (pmol, bp) { return (pmol * bp * 660) / 1e6; };     // pmol -> µg
  M.dnaCopies = function (ng, bp) { return (ng * 1e-9 / (bp * 660)) * 6.02214076e23; };
  // Nucleic-acid concentration from A260
  M.a260 = function (a260, factor, dilution) { return a260 * (factor || 50) * (dilution || 1); }; // ng/µL
  M.od600Cells = function (od, factor) { return od * (factor || 8e8); };
  M.beerConc = function (A, eps, pathCm) { return A / (eps * (pathCm || 1)); }; // mol/L if eps in M-1cm-1
  M.hendersonHasselbalch = function (pKa, base, acid) { return pKa + Math.log10(base / acid); };
  M.hhRatio = function (pH, pKa) { return Math.pow(10, pH - pKa); };
  M.doublingTime = function (n0, n1, hours) { return hours * Math.LN2 / Math.log(n1 / n0); };
  M.growthFrom = function (n0, hours, td) { return n0 * Math.pow(2, hours / td); };
  M.ligationMass = function (vectorNg, insertBp, vectorBp, molarRatio) {
    return vectorNg * (insertBp / vectorBp) * molarRatio;
  };
  M.transformationEfficiency = function (colonies, dnaNg, platedFraction) {
    return colonies / (dnaNg / 1000) / (platedFraction || 1);
  };
  M.ionicStrength = function (species) { // [{c: mol/L, z: charge}]
    return 0.5 * species.reduce(function (s, x) { return s + x.c * x.z * x.z; }, 0);
  };
  // Gel migration: log(bp) vs distance is roughly linear — interpolate against a ladder
  M.gelEstimate = function (ladder, distance) { // ladder: [{bp, dist}]
    var pts = ladder.filter(function (l) { return isFinite(l.bp) && isFinite(l.dist) && l.bp > 0; });
    if (pts.length < 2) return null;
    var fit = M.linearFit(pts.map(function (p) { return p.dist; }), pts.map(function (p) { return Math.log10(p.bp); }));
    if (!fit) return null;
    return { bp: Math.pow(10, fit.f(distance)), r2: fit.r2, fit: fit };
  };

  /* ---------- serial dilution planner ---------------------------------- */
  /* Returns a plan where every transfer is >= minVol.
     opts: { start, target|fold, points, volEach (µL), minVol (µL) } in consistent conc units */
  M.serialPlan = function (o) {
    var start = o.start, points = Math.max(1, Math.round(o.points || 1));
    var volEach = o.volEach, minVol = o.minVol || 2;
    var fold = o.fold;
    if (!isFinite(fold) && isFinite(o.target) && points > 1) {
      fold = Math.pow(start / o.target, 1 / (points - 1));
    }
    if (!isFinite(fold) || fold <= 1) fold = 10;
    var steps = [], conc = start, warnings = [];
    steps.push({ i: 0, conc: conc, source: 'stock', transfer: null, diluent: null, fold: 1, final: volEach });
    for (var i = 1; i < points; i++) {
      var transfer = volEach / fold;
      var sub = 1;
      if (transfer < minVol) {
        // split the jump into k sub-steps so each transfer stays pipettable
        var maxFoldPerStep = volEach / minVol;
        sub = Math.max(2, Math.ceil(Math.log(fold) / Math.log(Math.max(maxFoldPerStep, 1.0001))));
        warnings.push({ step: i, sub: sub });
      }
      var perFold = Math.pow(fold, 1 / sub);
      for (var k = 0; k < sub; k++) {
        var t = volEach / perFold;
        conc = conc / perFold;
        steps.push({
          i: i, sub: sub > 1 ? (k + 1) : 0, conc: conc, source: 'previous',
          transfer: t, diluent: volEach - t, fold: perFold, final: volEach,
          intermediate: sub > 1 && k < sub - 1
        });
      }
    }
    return { fold: fold, steps: steps, warnings: warnings, points: points };
  };
})(typeof window !== 'undefined' ? window : globalThis);
