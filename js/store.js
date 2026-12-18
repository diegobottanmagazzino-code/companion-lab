/* store.js — state, defaults and persistence.
   Everything here is a seed: presets are copied into the user's library and
   can be edited, duplicated, deleted or reset to the original. */
(function (root) {
  'use strict';
  var LM = root.LM = root.LM || {};
  var S = LM.store = {};
  var KEY = 'companionlab.v1';

  /* ---------------- seeds ------------------------------------------ */
  var SEED_REAGENTS = [
    { n: 'NaCl', mw: 58.44, form: 'anh', solv: 'H2O', cas: '7647-14-5' },
    { n: 'KCl', mw: 74.55, form: 'anh', solv: 'H2O' },
    { n: 'Na2HPO4', mw: 141.96, form: 'anh', solv: 'H2O', alt: [{ form: 'hyd', name: 'Na2HPO4·2H2O', mw: 177.99 }, { form: 'hyd', name: 'Na2HPO4·7H2O', mw: 268.07 }] },
    { n: 'KH2PO4', mw: 136.09, form: 'anh', solv: 'H2O' },
    { n: 'Tris base', mw: 121.14, form: 'anh', solv: 'H2O' },
    { n: 'Tris-HCl', mw: 157.60, form: 'anh', solv: 'H2O' },
    { n: 'HEPES', mw: 238.30, form: 'anh', solv: 'H2O' },
    { n: 'EDTA disodico·2H2O', mw: 372.24, form: 'hyd', solv: 'H2O', note: 'Si scioglie solo a pH ≥ 8' },
    { n: 'EGTA', mw: 380.35, form: 'anh', solv: 'H2O' },
    { n: 'Glicina', mw: 75.07, form: 'anh', solv: 'H2O' },
    { n: 'SDS', mw: 288.37, form: 'anh', solv: 'H2O', safety: 'Polvere irritante: pesare sotto cappa' },
    { n: 'Glucosio', mw: 180.16, form: 'anh', solv: 'H2O' },
    { n: 'Saccarosio', mw: 342.30, form: 'anh', solv: 'H2O' },
    { n: 'CaCl2', mw: 110.98, form: 'anh', solv: 'H2O', alt: [{ form: 'hyd', name: 'CaCl2·2H2O', mw: 147.01 }] },
    { n: 'MgCl2·6H2O', mw: 203.30, form: 'hyd', solv: 'H2O' },
    { n: 'MgSO4·7H2O', mw: 246.47, form: 'hyd', solv: 'H2O' },
    { n: 'NaHCO3', mw: 84.01, form: 'anh', solv: 'H2O' },
    { n: 'NaOH', mw: 40.00, form: 'anh', solv: 'H2O', safety: 'Corrosivo' },
    { n: 'DTT', mw: 154.25, form: 'anh', solv: 'H2O', note: 'Aliquotare e tenere a −20 °C' },
    { n: 'β-mercaptoetanolo', mw: 78.13, form: 'liq', dens: 1.114, solv: '—', safety: 'Solo sotto cappa' },
    { n: 'PMSF', mw: 174.19, form: 'anh', solv: 'isopropanolo', note: 'Emivita breve in acqua: aggiungere al momento' },
    { n: 'Sodio deossicolato', mw: 414.55, form: 'anh', solv: 'H2O' },
    { n: 'Triton X-100', mw: 625, form: 'liq', dens: 1.07, solv: 'H2O', note: 'Viscoso: pipettare con puntale tagliato' },
    { n: 'Tween-20', mw: 1228, form: 'liq', dens: 1.095, solv: 'H2O' },
    { n: 'NP-40', mw: 617, form: 'liq', dens: 1.06, solv: 'H2O' },
    { n: 'Glicerolo', mw: 92.09, form: 'liq', dens: 1.261, solv: 'H2O' },
    { n: 'DMSO', mw: 78.13, form: 'liq', dens: 1.10, solv: '—', safety: 'Veicola i soluti attraverso la pelle' },
    { n: 'Paraformaldeide', mw: 30.03, form: 'anh', solv: 'PBS', safety: 'Cancerogeno sospetto: solo sotto cappa' },
    { n: 'Blu di bromofenolo', mw: 669.96, form: 'anh', solv: 'H2O' },
    { n: 'APS', mw: 228.20, form: 'anh', solv: 'H2O', note: 'Preparare fresco' },
    { n: 'TEMED', mw: 116.21, form: 'liq', dens: 0.775, solv: '—' },
    { n: 'Acrilammide/bis 29:1', mw: 71.08, form: 'liq', dens: 1.0, solv: 'H2O', safety: 'Neurotossico da non polimerizzato' },
    { n: 'Sodio azide', mw: 65.01, form: 'anh', solv: 'H2O', safety: 'Molto tossico, mai in acido' },
    { n: 'BSA', mw: 66430, form: 'anh', solv: 'PBS' },
    { n: 'L-glutammina', mw: 146.14, form: 'anh', solv: 'H2O' },
    { n: 'Sodio piruvato', mw: 110.04, form: 'anh', solv: 'H2O' },
    { n: 'Puromicina', mw: 544.43, form: 'anh', solv: 'H2O', note: 'Stock tipico 10 mg/mL' },
    { n: 'Doxiciclina', mw: 444.43, form: 'anh', solv: 'H2O', note: 'Fotosensibile' },
    { n: 'G418 (geneticina)', mw: 692.71, form: 'anh', solv: 'H2O' },
    { n: 'PMA', mw: 616.83, form: 'anh', solv: 'DMSO', note: 'Differenziamento THP-1: 10–100 ng/mL' },
    { n: 'Ionomicina', mw: 747.07, form: 'anh', solv: 'DMSO' },
    { n: 'LPS (E. coli O111:B4)', mw: null, form: 'anh', solv: 'H2O', note: 'Si dosa in ng/mL, niente PM' },
    { n: 'Desametasone', mw: 392.46, form: 'anh', solv: 'DMSO' },
    { n: 'Ciclosporina A', mw: 1202.61, form: 'anh', solv: 'DMSO' },
    { n: 'Azatioprina', mw: 277.26, form: 'anh', solv: 'DMSO' },
    { n: 'Risperidone', mw: 410.48, form: 'anh', solv: 'DMSO' },
    { n: 'Forskolina', mw: 410.50, form: 'anh', solv: 'DMSO' },
    { n: 'ATP disodico', mw: 551.14, form: 'hyd', solv: 'H2O' },
    { n: 'Oligomicina', mw: 791.06, form: 'anh', solv: 'EtOH', note: 'Oroboros: titolazione respirometrica' },
    { n: 'FCCP', mw: 254.17, form: 'anh', solv: 'DMSO', note: 'Titolare a piccoli step' },
    { n: 'Rotenone', mw: 394.42, form: 'anh', solv: 'DMSO' },
    { n: 'Antimicina A', mw: 548.63, form: 'anh', solv: 'EtOH' }
  ];

  var SEED_BUFFERS = [
    {
      n: 'PBS 1X', vol: 1, volU: 'L', solv: 'H2O', note: 'pH 7,4',
      c: [{ r: 'NaCl', c: 137, u: 'mM' }, { r: 'KCl', c: 2.7, u: 'mM' }, { r: 'Na2HPO4', c: 10, u: 'mM' }, { r: 'KH2PO4', c: 1.8, u: 'mM' }]
    },
    {
      n: 'PBS 10X', vol: 1, volU: 'L', solv: 'H2O', note: 'Diluire 1:10 prima dell\'uso',
      c: [{ r: 'NaCl', c: 1370, u: 'mM' }, { r: 'KCl', c: 27, u: 'mM' }, { r: 'Na2HPO4', c: 100, u: 'mM' }, { r: 'KH2PO4', c: 18, u: 'mM' }]
    },
    {
      n: 'TBS-T 1X', vol: 1, volU: 'L', solv: 'H2O', note: 'pH 7,6',
      c: [{ r: 'Tris base', c: 20, u: 'mM' }, { r: 'NaCl', c: 150, u: 'mM' }, { r: 'Tween-20', c: 0.1, u: '%(v/v)' }]
    },
    {
      n: 'RIPA', vol: 50, volU: 'mL', solv: 'H2O', note: 'Aggiungere inibitori al momento',
      c: [{ r: 'Tris-HCl', c: 50, u: 'mM' }, { r: 'NaCl', c: 150, u: 'mM' }, { r: 'NP-40', c: 1, u: '%(v/v)' },
      { r: 'Sodio deossicolato', c: 0.5, u: '%(w/v)' }, { r: 'SDS', c: 0.1, u: '%(w/v)' }, { r: 'EDTA disodico·2H2O', c: 1, u: 'mM' }]
    },
    {
      n: 'Laemmli 4X', vol: 10, volU: 'mL', solv: 'H2O', note: 'β-ME da aggiungere fresco',
      c: [{ r: 'Tris-HCl', c: 250, u: 'mM' }, { r: 'SDS', c: 8, u: '%(w/v)' }, { r: 'Glicerolo', c: 40, u: '%(v/v)' },
      { r: 'β-mercaptoetanolo', c: 20, u: '%(v/v)' }, { r: 'Blu di bromofenolo', c: 0.02, u: '%(w/v)' }]
    },
    {
      n: 'Running buffer 1X (SDS-PAGE)', vol: 1, volU: 'L', solv: 'H2O',
      c: [{ r: 'Tris base', c: 25, u: 'mM' }, { r: 'Glicina', c: 192, u: 'mM' }, { r: 'SDS', c: 0.1, u: '%(w/v)' }]
    },
    {
      n: 'Transfer buffer 1X', vol: 1, volU: 'L', solv: 'H2O', note: 'Con 20% metanolo per trasferimento bagnato',
      c: [{ r: 'Tris base', c: 25, u: 'mM' }, { r: 'Glicina', c: 192, u: 'mM' }]
    },
    {
      n: 'Blocking 5% BSA in TBS-T', vol: 50, volU: 'mL', solv: 'TBS-T',
      c: [{ r: 'BSA', c: 5, u: '%(w/v)' }]
    },
    {
      n: 'FACS buffer', vol: 500, volU: 'mL', solv: 'PBS', note: 'Tenere a 4 °C',
      c: [{ r: 'BSA', c: 0.5, u: '%(w/v)' }, { r: 'EDTA disodico·2H2O', c: 2, u: 'mM' }, { r: 'Sodio azide', c: 0.02, u: '%(w/v)' }]
    },
    {
      n: 'MACS buffer', vol: 500, volU: 'mL', solv: 'PBS', note: 'Degasare prima dell\'uso',
      c: [{ r: 'BSA', c: 0.5, u: '%(w/v)' }, { r: 'EDTA disodico·2H2O', c: 2, u: 'mM' }]
    },
    {
      n: 'Tampone di lisi ipotonico', vol: 10, volU: 'mL', solv: 'H2O',
      c: [{ r: 'HEPES', c: 10, u: 'mM' }, { r: 'KCl', c: 10, u: 'mM' }, { r: 'MgCl2·6H2O', c: 1.5, u: 'mM' }, { r: 'DTT', c: 1, u: 'mM' }]
    },
    {
      n: 'PFA 4% in PBS', vol: 100, volU: 'mL', solv: 'PBS', note: 'Sciogliere a 60 °C sotto cappa',
      c: [{ r: 'Paraformaldeide', c: 4, u: '%(w/v)' }]
    },
    {
      n: 'TAE 50X', vol: 1, volU: 'L', solv: 'H2O',
      c: [{ r: 'Tris base', c: 2, u: 'M' }, { r: 'EDTA disodico·2H2O', c: 50, u: 'mM' }]
    },
    {
      n: 'Mezzo di congelamento 10% DMSO', vol: 10, volU: 'mL', solv: 'FBS',
      c: [{ r: 'DMSO', c: 10, u: '%(v/v)' }]
    }
  ];

  var SEED_VESSELS = [
    { n: 'T25', rows: 1, cols: 1, area: 25, work: 5, shape: 'sq', kind: 'flask' },
    { n: 'T75', rows: 1, cols: 1, area: 75, work: 12, shape: 'sq', kind: 'flask' },
    { n: 'T175', rows: 1, cols: 1, area: 175, work: 25, shape: 'sq', kind: 'flask' },
    { n: 'Petri 35 mm', rows: 1, cols: 1, area: 8, work: 2, shape: 'round', kind: 'dish' },
    { n: 'Petri 60 mm', rows: 1, cols: 1, area: 21, work: 4, shape: 'round', kind: 'dish' },
    { n: 'Petri 100 mm', rows: 1, cols: 1, area: 56, work: 10, shape: 'round', kind: 'dish' },
    { n: 'Petri 150 mm', rows: 1, cols: 1, area: 148, work: 25, shape: 'round', kind: 'dish' },
    { n: 'Multiwell 6', rows: 2, cols: 3, area: 9.6, work: 2, shape: 'round', kind: 'plate' },
    { n: 'Multiwell 12', rows: 3, cols: 4, area: 3.8, work: 1, shape: 'round', kind: 'plate' },
    { n: 'Multiwell 24', rows: 4, cols: 6, area: 1.9, work: 0.5, shape: 'round', kind: 'plate' },
    { n: 'Multiwell 48', rows: 6, cols: 8, area: 0.95, work: 0.3, shape: 'round', kind: 'plate' },
    { n: 'Multiwell 96', rows: 8, cols: 12, area: 0.32, work: 0.1, shape: 'round', kind: 'plate' },
    { n: 'Multiwell 96 fondo piatto (ELISA)', rows: 8, cols: 12, area: 0.32, work: 0.1, shape: 'sq', kind: 'plate' },
    { n: 'Multiwell 384', rows: 16, cols: 24, area: 0.056, work: 0.03, shape: 'sq', kind: 'plate' },
    { n: 'Transwell 24 (inserto)', rows: 4, cols: 6, area: 0.33, work: 0.1, basal: 0.6, shape: 'round', kind: 'transwell' },
    { n: 'Transwell 12 (inserto)', rows: 3, cols: 4, area: 1.12, work: 0.5, basal: 1.5, shape: 'round', kind: 'transwell' },
    { n: 'Transwell 6 (inserto)', rows: 2, cols: 3, area: 4.67, work: 1.5, basal: 2.6, shape: 'round', kind: 'transwell' },
    { n: 'Chamber slide 8 pozzetti', rows: 2, cols: 4, area: 0.8, work: 0.3, shape: 'sq', kind: 'slide' },
    { n: 'Chamber slide 4 pozzetti', rows: 1, cols: 4, area: 1.9, work: 0.5, shape: 'sq', kind: 'slide' },
    { n: 'Piastra qPCR 96', rows: 8, cols: 12, area: 0, work: 0.02, shape: 'sq', kind: 'pcr' },
    { n: 'Strip PCR 8', rows: 1, cols: 8, area: 0, work: 0.02, shape: 'sq', kind: 'pcr' }
  ];

  var SEED_MIX = [
    {
      n: 'RT (retrotrascrizione) 20 µL', rxVol: 20, solvent: 'H2O nuclease-free',
      c: [{ n: 'Buffer 5X', per: 4, u: 'uL' }, { n: 'dNTP 10 mM', per: 1, u: 'uL' },
      { n: 'Random primers', per: 1, u: 'uL' }, { n: 'RNasi inibitore', per: 0.5, u: 'uL' },
      { n: 'Trascrittasi inversa', per: 1, u: 'uL' }, { n: 'RNA + H2O', per: 12.5, u: 'uL', isSample: true }]
    },
    {
      n: 'qPCR SYBR 10 µL', rxVol: 10, solvent: 'H2O nuclease-free',
      c: [{ n: 'Master mix 2X', per: 5, u: 'uL' }, { n: 'Primer Fw 10 µM', per: 0.3, u: 'uL' },
      { n: 'Primer Rv 10 µM', per: 0.3, u: 'uL' }, { n: 'H2O', per: 2.4, u: 'uL' }, { n: 'cDNA', per: 2, u: 'uL', isSample: true }]
    },
    {
      n: 'qPCR TaqMan 20 µL', rxVol: 20, solvent: 'H2O nuclease-free',
      c: [{ n: 'Master mix 2X', per: 10, u: 'uL' }, { n: 'Assay 20X', per: 1, u: 'uL' },
      { n: 'H2O', per: 5, u: 'uL' }, { n: 'cDNA', per: 4, u: 'uL', isSample: true }]
    },
    {
      n: 'PCR Taq 25 µL', rxVol: 25, solvent: 'H2O',
      c: [{ n: 'Buffer 10X', per: 2.5, u: 'uL' }, { n: 'MgCl2 25 mM', per: 1.5, u: 'uL' },
      { n: 'dNTP 10 mM', per: 0.5, u: 'uL' }, { n: 'Primer Fw 10 µM', per: 1, u: 'uL' },
      { n: 'Primer Rv 10 µM', per: 1, u: 'uL' }, { n: 'Taq', per: 0.2, u: 'uL' },
      { n: 'H2O', per: 16.3, u: 'uL' }, { n: 'DNA', per: 2, u: 'uL', isSample: true }]
    },
    {
      n: 'Trasfezione siRNA (pozzetto 12-well)', rxVol: 100, solvent: 'Opti-MEM',
      c: [{ n: 'Opti-MEM', per: 50, u: 'uL' }, { n: 'siRNA 10 µM', per: 1.5, u: 'uL' },
      { n: 'Lipofectamine RNAiMAX', per: 2, u: 'uL' }, { n: 'Opti-MEM (2° tubo)', per: 46.5, u: 'uL' }]
    }
  ];

  var SEED_PANELS = [
    {
      n: 'Immunofenotipo base PBMC', tubes: 10, stainVol: 100,
      ab: [{ n: 'CD3', f: 'FITC', dil: 100 }, { n: 'CD4', f: 'PE', dil: 100 }, { n: 'CD8', f: 'APC', dil: 200 },
      { n: 'CD14', f: 'PerCP-Cy5.5', dil: 100 }, { n: 'CD19', f: 'PE-Cy7', dil: 200 }, { n: 'Live/Dead', f: 'eFluor 506', dil: 1000 }]
    },
    {
      n: 'Polarizzazione macrofagica', tubes: 12, stainVol: 100,
      ab: [{ n: 'CD68', f: 'FITC', dil: 100 }, { n: 'CD80', f: 'PE', dil: 50 }, { n: 'CD86', f: 'PE-Cy7', dil: 100 },
      { n: 'CD163', f: 'APC', dil: 50 }, { n: 'CD206', f: 'BV421', dil: 100 }, { n: 'HLA-DR', f: 'PerCP', dil: 200 }]
    },
    {
      n: 'Immune checkpoint', tubes: 8, stainVol: 100,
      ab: [{ n: 'PD-1', f: 'PE', dil: 50 }, { n: 'PD-L1', f: 'APC', dil: 50 }, { n: 'CTLA-4', f: 'PE-Cy7', dil: 25 },
      { n: 'LAG-3', f: 'BV421', dil: 50 }, { n: 'TIM-3', f: 'FITC', dil: 100 }]
    }
  ];

  var SEED_PROTOCOLS = [
    {
      n: 'Differenziamento THP-1 → M0', steps: [
        { t: 'Semina THP-1 a 5·10⁵ cellule/mL con PMA', s: 0 },
        { t: 'Incuba 24 h a 37 °C', s: 86400 },
        { t: 'Lava 2 volte con PBS e cambia con mezzo senza PMA', s: 0 },
        { t: 'Riposo 24 h prima della polarizzazione', s: 86400 }
      ]
    },
    {
      n: 'Western blot — trasferimento e blocco', steps: [
        { t: 'Monta il sandwich e trasferisci a 100 V', s: 3600 },
        { t: 'Ponceau per verificare il trasferimento', s: 300 },
        { t: 'Lava in TBS-T', s: 300 },
        { t: 'Blocca in BSA 5% a temperatura ambiente', s: 3600 },
        { t: 'Primario over-night a 4 °C', s: 0 }
      ]
    },
    {
      n: 'Isolamento PBMC su Ficoll', steps: [
        { t: 'Diluisci il sangue 1:1 in PBS', s: 0 },
        { t: 'Stratifica delicatamente sul Ficoll', s: 0 },
        { t: 'Centrifuga 400 g, 30 min, freno OFF', s: 1800 },
        { t: 'Raccogli l\'anello di PBMC', s: 0 },
        { t: 'Lava 2 volte con PBS, 300 g 10 min', s: 600 },
        { t: 'Conta e aggiusta la concentrazione', s: 0 }
      ]
    }
  ];

  /* ---------------- default state ----------------------------------- */
  function defaults() {
    return {
      v: 1,
      lang: 'it',
      theme: 'light',
      user: '',
      labName: '',
      settings: {
        excess: 10,
        minVol: 2,
        deadVol: 5,
        autolog: true,
        pipettes: [
          { name: 'P2', min: 0.2, max: 2 },
          { name: 'P10', min: 1, max: 10 },
          { name: 'P20', min: 2, max: 20 },
          { name: 'P200', min: 20, max: 200 },
          { name: 'P1000', min: 100, max: 1000 }
        ],
        modules: {}
      },
      reagents: SEED_REAGENTS.map(function (r) {
        return {
          id: LM.uid('rg'), name: r.n, mw: r.mw, form: r.form || 'anh', density: r.dens || null,
          solvent: r.solv || 'H2O', cas: r.cas || '', note: r.note || '', safety: r.safety || '',
          alt: r.alt || [], stocks: [], scope: 'lab', seed: true, ts: Date.now()
        };
      }),
      buffers: SEED_BUFFERS.map(function (b) {
        return {
          id: LM.uid('bf'), name: b.n, vol: b.vol, volU: b.volU, solvent: b.solv,
          note: b.note || '', scope: 'lab', seed: true,
          comps: b.c.map(function (c) { return { name: c.r, conc: c.c, unit: c.u, from: 'powder' }; }),
          ts: Date.now(), hist: []
        };
      }),
      vessels: SEED_VESSELS.map(function (v) {
        return {
          id: LM.uid('vs'), name: v.n, rows: v.rows, cols: v.cols, area: v.area,
          work: v.work, basal: v.basal || null, shape: v.shape, kind: v.kind, seed: true, scope: 'lab'
        };
      }),
      mixes: SEED_MIX.map(function (m) {
        return {
          id: LM.uid('mx'), name: m.n, rxVol: m.rxVol, solvent: m.solvent, seed: true, scope: 'lab',
          comps: m.c.map(function (c) { return { name: c.n, per: c.per, unit: c.u, isSample: !!c.isSample }; })
        };
      }),
      panels: SEED_PANELS.map(function (p) {
        return {
          id: LM.uid('pn'), name: p.n, tubes: p.tubes, stainVol: p.stainVol, seed: true, scope: 'lab',
          abs: p.ab.map(function (a) { return { name: a.n, fluor: a.f, dil: a.dil }; })
        };
      }),
      protocols: SEED_PROTOCOLS.map(function (p) {
        return {
          id: LM.uid('pr'), name: p.n, seed: true, scope: 'lab',
          steps: p.steps.map(function (s) { return { text: s.t, sec: s.s }; })
        };
      }),
      formulas: [],      // user-defined formulas only; built-ins live in formulas.js
      recipes: [],       // saved calculations
      designs: [],       // plate designs
      notebook: [],      // notebook entries
      history: [],       // chronology
      work: {},          // live working state of each module (survives reload and republish)
      bench: null        // current bench-mode checklist
    };
  }
  S.defaults = defaults;
  S.SEEDS = { reagents: SEED_REAGENTS, buffers: SEED_BUFFERS, vessels: SEED_VESSELS, mixes: SEED_MIX, panels: SEED_PANELS, protocols: SEED_PROTOCOLS };

  /* ---------------- persistence -------------------------------------- */
  var state = null;
  S.load = function () {
    var d = defaults();
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        state = Object.assign(d, parsed);
        state.settings = Object.assign(d.settings, parsed.settings || {});
      } else state = d;
    } catch (e) { state = d; }
    LM.setLang(state.lang);
    return state;
  };
  S.get = function () { return state || S.load(); };
  var saveSoon = null;
  S.save = function (immediate) {
    if (!state) return;
    clearTimeout(saveSoon);
    var doIt = function () {
      try { localStorage.setItem(KEY, JSON.stringify(state)); }
      catch (e) {
        // if the store is full, drop the oldest unpinned history entries and retry once
        try {
          state.history = state.history.filter(function (h) { return h.pinned; }).concat(
            state.history.filter(function (h) { return !h.pinned; }).slice(0, 200));
          localStorage.setItem(KEY, JSON.stringify(state));
        } catch (e2) { /* keep going in memory only */ }
      }
    };
    if (immediate) doIt(); else saveSoon = setTimeout(doIt, 400);
  };
  S.reset = function () {
    try { localStorage.removeItem(KEY); } catch (e) { }
    state = defaults();
    S.save(true);
  };
  S.exportAll = function () { return JSON.stringify(S.get(), null, 2); };
  S.importAll = function (json) {
    var o = JSON.parse(json);
    if (!o || typeof o !== 'object' || !o.settings) throw new Error('bad');
    state = Object.assign(defaults(), o);
    state.settings = Object.assign(defaults().settings, o.settings || {});
    S.save(true);
    LM.setLang(state.lang);
    return state;
  };

  /* ---------------- collection helpers -------------------------------- */
  S.list = function (coll) { return (S.get()[coll] || []); };
  S.byId = function (coll, id) {
    return S.list(coll).filter(function (x) { return x.id === id; })[0] || null;
  };
  S.byName = function (coll, name) {
    var n = String(name || '').toLowerCase().trim();
    return S.list(coll).filter(function (x) { return String(x.name).toLowerCase().trim() === n; })[0] || null;
  };
  S.upsert = function (coll, obj) {
    var st = S.get();
    st[coll] = st[coll] || [];
    var i = st[coll].findIndex(function (x) { return x.id === obj.id; });
    obj.ts = Date.now();
    if (i >= 0) {
      // keep a small version history on editable library objects
      if (['buffers', 'mixes', 'protocols', 'panels', 'recipes'].indexOf(coll) >= 0) {
        obj.hist = (st[coll][i].hist || []).concat([{ ts: Date.now(), by: st.user || '—' }]).slice(-20);
      }
      st[coll][i] = obj;
    } else {
      if (!obj.id) obj.id = LM.uid(coll.slice(0, 2));
      st[coll].unshift(obj);
    }
    S.save();
    return obj;
  };
  S.remove = function (coll, id) {
    var st = S.get();
    st[coll] = (st[coll] || []).filter(function (x) { return x.id !== id; });
    S.save();
  };
  S.duplicate = function (coll, id, suffix) {
    var o = S.byId(coll, id);
    if (!o) return null;
    var c = LM.clone(o);
    c.id = LM.uid(coll.slice(0, 2));
    c.name = o.name + ' ' + (suffix || '(copia)');
    c.seed = false; c.scope = 'me'; c.hist = [];
    S.upsert(coll, c);
    return c;
  };
  S.resetSeed = function (coll, id) {
    var o = S.byId(coll, id);
    if (!o || !o.seed) return null;
    var d = defaults()[coll] || [];
    var fresh = d.filter(function (x) { return x.name === o.name; })[0];
    if (!fresh) return null;
    fresh.id = o.id;
    S.upsert(coll, fresh);
    return fresh;
  };

  /* settings shortcuts */
  S.set = function (path, value) {
    var st = S.get(), parts = path.split('.'), o = st;
    for (var i = 0; i < parts.length - 1; i++) { o[parts[i]] = o[parts[i]] || {}; o = o[parts[i]]; }
    o[parts[parts.length - 1]] = value;
    S.save();
  };
  S.cfg = function () { return S.get().settings; };
  S.pipettes = function () { return S.cfg().pipettes || []; };
  S.minVol = function () { return LM.units.minPipettable(S.pipettes(), S.cfg().minVol); };
  S.reagentByName = function (name) {
    var r = S.byName('reagents', name);
    if (r) return r;
    var n = String(name || '').toLowerCase();
    return S.list('reagents').filter(function (x) {
      return String(x.name).toLowerCase().indexOf(n) === 0 ||
        (x.alt || []).some(function (a) { return String(a.name).toLowerCase() === n; });
    })[0] || null;
  };
})(typeof window !== 'undefined' ? window : globalThis);
