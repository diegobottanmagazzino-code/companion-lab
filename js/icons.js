/* icons.js — line icons and the colour of every section.
   Each icon is drawn on a 24×24 grid with a 1.7 stroke so they read the same at
   16 px in the sidebar and at 28 px on the home tiles. */
(function (root) {
  'use strict';
  var LM = root.LM = root.LM || {};

  var P = {
    home: '<path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10v9h11v-9"/><path d="M10 19v-5h4v5"/>',
    calc: '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><rect x="8" y="6.5" width="8" height="3.5" rx="1"/><path d="M8.5 13.5h.01M12 13.5h.01M15.5 13.5h.01M8.5 17h.01M12 17h.01M15.5 17h.01"/>',
    formulary: '<path d="M14.5 4.5c-2.2-.6-3.6.4-4 2.6L8.6 18c-.4 2.2-1.8 3-4 2.4"/><path d="M7 10h7"/><path d="m14.5 13 5 6M19.5 13l-5 6"/>',
    tools: '<path d="M4 8h13l-3.5-3.5"/><path d="M20 16H7l3.5 3.5"/>',
    design: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="8" cy="9.5" r="1.4"/><circle cx="12" cy="9.5" r="1.4"/><circle cx="16" cy="9.5" r="1.4"/><circle cx="8" cy="14.5" r="1.4"/><circle cx="12" cy="14.5" r="1.4"/><circle cx="16" cy="14.5" r="1.4"/>',
    protocols: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="m3.8 6.4 1.3 1.3 2.2-2.4M3.8 11.9l1.3 1.3 2.2-2.4"/><circle cx="5.3" cy="17.5" r="1.3"/>',
    flow: '<path d="M4 4v16h16"/><circle cx="8.5" cy="14.5" r=".9"/><circle cx="10" cy="12" r=".9"/><circle cx="8" cy="11" r=".9"/><circle cx="15.5" cy="8.5" r=".9"/><circle cx="17" cy="10.5" r=".9"/><circle cx="14.5" cy="11" r=".9"/><ellipse cx="15.8" cy="9.8" rx="3.2" ry="2.6"/>',
    quant: '<path d="M4 4v16h16"/><path d="M6.5 17c2.5-.2 3.6-2 5-5.2 1.3-3 2.8-4.6 6.5-4.8"/><circle cx="9" cy="15" r="1"/><circle cx="13" cy="10" r="1"/><circle cx="17" cy="7.4" r="1"/>',
    stats: '<path d="M3 19h18"/><path d="M4 18.5c3.2 0 4.2-12 8-12s4.8 12 8 12"/><path d="M12 6.5V19" stroke-dasharray="2 2"/>',
    history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4 4.5v3.8h3.8"/><path d="M12 8v4.3l2.8 1.8"/>',
    notebook: '<rect x="5" y="3.5" width="13" height="17" rx="2"/><path d="M8.5 3.5v17"/><path d="M11.5 8h3.5M11.5 11.5h3.5"/>',
    reagents: '<path d="M9.5 3.5h5"/><path d="M10.5 3.5v5.3L5.2 18.2A1.6 1.6 0 0 0 6.6 20.5h10.8a1.6 1.6 0 0 0 1.4-2.3L13.5 8.8V3.5"/><path d="M7.6 14h8.8"/>',
    buffers: '<path d="M6 4.5h12"/><path d="M7 4.5v13a3 3 0 0 0 3 3h4a3 3 0 0 0 3-3v-13"/><path d="M7 11c1.7-1 3.3 1 5 0s3.3 1 5 0"/>',
    vessels: '<ellipse cx="12" cy="12" rx="8.5" ry="4"/><path d="M3.5 12v2.5c0 2.2 3.8 4 8.5 4s8.5-1.8 8.5-4V12"/><circle cx="10" cy="11.5" r=".9"/><circle cx="13.6" cy="12.6" r=".9"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6"/>',
    planner: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/>',
    qc: '<path d="M12 3.5 5 6.5v5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9v-5l-7-3Z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
    datalab: '<path d="M4 20V9M9 20V4M14 20v-8M19 20v-5"/><path d="M3 20h18"/>',
    smart: '<path d="M12 3.5a5.5 5.5 0 0 0-3.2 10l.7 2.5h5l.7-2.5A5.5 5.5 0 0 0 12 3.5Z"/><path d="M9.8 19h4.4M10.5 21.2h3"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
    bench: '<rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/><path d="M7.5 10.5h3M7.5 8h6"/>',
    theme: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    spark: '<path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.6 2.6M15.4 15.4 18 18M6 18l2.6-2.6M15.4 8.6 18 6"/>',
    /* calculators */
    solution: '<path d="M8 3.5h8"/><path d="M9 3.5v4.8L4.8 17.7A2 2 0 0 0 6.6 20.5h10.8a2 2 0 0 0 1.8-2.8L15 8.3V3.5"/><circle cx="10" cy="15.5" r="1"/><circle cx="13.5" cy="13" r=".8"/><circle cx="14" cy="17" r="1.1"/>',
    dilution: '<path d="m14 4 6 6"/><path d="m17 7-9.5 9.5-3 1 1-3L15 5"/><path d="M5 19c0 .9-.6 1.5-1 1.5S3 19.9 3 19c0-.8 1-2 1-2s1 1.2 1 2Z"/>',
    serial: '<path d="M4.5 5v11a2 2 0 0 0 4 0V5M10 5v11a2 2 0 0 0 4 0V5M15.5 5v11a2 2 0 0 0 4 0V5"/><path d="M3.5 5h6M9 5h6M14.5 5h6"/><path d="M5 12h3M10.5 14h3M16 16h3"/>',
    powder: '<path d="M4 20h16"/><path d="M12 20V9"/><path d="M5 9h14"/><path d="M5 9 3 14h4L5 9ZM19 9l-2 5h4l-2-5Z"/><path d="M10 5.5c0-1.2 4-1.2 4 0"/>',
    cells: '<circle cx="9" cy="10" r="5.5"/><circle cx="9.5" cy="10.5" r="1.9"/><circle cx="17" cy="16" r="3.5"/><circle cx="17" cy="16" r="1.1"/>',
    tcid: '<circle cx="12" cy="12" r="4.5"/><path d="M12 3.5v3.3M12 17.2v3.3M3.5 12h3.3M17.2 12h3.3M6 6l2.3 2.3M15.7 15.7 18 18M6 18l2.3-2.3M15.7 8.3 18 6"/>',
    mix: '<path d="M7 3.5v11.5a2.5 2.5 0 0 0 5 0V3.5"/><path d="M6 3.5h7"/><path d="M7 10h5"/><path d="M15.5 8.5h4M17.5 6.5v4"/><path d="M15.5 17h4"/>',
    /* quantifications */
    rt: '<path d="M5 6c3 0 3 3 7 3s4-3 7-3M5 12c3 0 3 3 7 3s4-3 7-3"/><path d="M5 18h14"/>',
    prot: '<path d="M4 4v16h16"/><path d="M6 17 18 7"/><circle cx="8" cy="15.3" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="16" cy="8.7" r="1"/>',
    wb: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M7 8.5h3M14 8.5h3M7 12.5h3M14 12.5h3M7 16h3"/>',
    elisa: '<path d="M4 4v16h16"/><path d="M6 17.5c4 0 4-.3 6-5.5s2-5.5 6-5.5"/>',
    qpcr: '<path d="M4 4v16h16"/><path d="M6 17.5h3c3 0 3-9 6-10.5h4"/><path d="M4 12.5h16" stroke-dasharray="2 2"/>'
  };

  LM.icon = function (name, cls) {
    var body = P[name] || P.spark;
    return '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  };
  LM.hasIcon = function (name) { return !!P[name]; };

  /* One hue per area of work: calculations teal, experiment violet, data amber,
     history blue, library rose. Used by nav badges, page heads, tiles and tabs. */
  var HUE = {
    home: 'teal', calc: 'teal', smart: 'teal', formulary: 'teal', tools: 'teal',
    planner: 'violet', design: 'violet', protocols: 'violet', flow: 'violet',
    quant: 'amber', datalab: 'amber', stats: 'amber', notebook: 'blue', history: 'blue',
    reagents: 'rose', buffers: 'rose', vessels: 'rose', settings: 'slate', qc: 'blue'
  };
  LM.hue = function (mod) { return HUE[mod] || 'teal'; };
})(typeof window !== 'undefined' ? window : globalThis);
