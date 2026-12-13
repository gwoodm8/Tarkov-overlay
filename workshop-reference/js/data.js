/*
 * Workshop Reference: reference data.
 *
 * Everything the site shows lives in this file. Each entry in WR.sections is
 * one section of the page, made of "blocks" (paragraphs, tables, lists,
 * calculators, code). See README.md for the block format.
 *
 * Values are approximate starting points compiled from widely published
 * engineering practice. Always verify against current standards and
 * manufacturer data before relying on them.
 */
window.WR = window.WR || {};
(function (WR) {
  'use strict';

  const IN = 25.4;
  const f = (x, d) => Number(x).toFixed(d);
  const trim = (x, d = 3) => String(+Number(x).toFixed(d)); // 6.80 -> "6.8"
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  function frac(n, d) {
    const w = Math.floor(n / d), r = n % d;
    if (!r) return String(w);
    const g = gcd(r, d), s = `${r / g}/${d / g}`;
    return w ? `${w}-${s}` : s;
  }
  function dms(deg) {
    let d = Math.floor(deg), m = Math.round((deg - d) * 60);
    if (m === 60) { d += 1; m = 0; }
    return `${d}° ${String(m).padStart(2, '0')}′`;
  }
  WR.util = { IN, f, trim, frac, dms };

  /* Small helpers to keep the section definitions short */
  const T = (id, title, cols, rows, o = {}) => Object.assign({ t: 'table', id, title, cols, rows }, o);
  const P = html => ({ t: 'p', html });
  const NOTE = html => ({ t: 'note', html });
  const L = (title, items) => ({ t: 'list', title, items });
  const C = name => ({ t: 'calc', name });

  /* =====================================================================
   * UNITS (factor = value of one unit in the SI base unit)
   * ===================================================================== */
  WR.units = {
    Length: { mm: 1e-3, cm: 1e-2, m: 1, km: 1e3, 'µm': 1e-6, in: 0.0254, 'thou (0.001 in)': 2.54e-5, ft: 0.3048, yd: 0.9144, mile: 1609.344 },
    Area: { 'mm²': 1e-6, 'cm²': 1e-4, 'm²': 1, hectare: 1e4, 'in²': 6.4516e-4, 'ft²': 0.09290304, 'yd²': 0.83612736, acre: 4046.8564224 },
    Volume: { 'mm³': 1e-9, 'cm³ (mL)': 1e-6, litre: 1e-3, 'm³': 1, 'in³': 1.6387064e-5, 'ft³': 0.028316846592, 'US gallon': 3.785411784e-3, 'UK gallon': 4.54609e-3, 'US fl oz': 2.95735295625e-5, 'UK pint': 5.6826125e-4 },
    Mass: { g: 1e-3, kg: 1, 'tonne': 1e3, oz: 0.028349523125, lb: 0.45359237, 'US ton (short)': 907.18474, 'UK ton (long)': 1016.0469088 },
    Force: { N: 1, kN: 1e3, kgf: 9.80665, lbf: 4.4482216152605, ozf: 0.27801385095, 'kip (1000 lbf)': 4448.2216152605 },
    Pressure: { Pa: 1, kPa: 1e3, MPa: 1e6, 'N/mm²': 1e6, bar: 1e5, mbar: 100, psi: 6894.757293168, ksi: 6894757.293168, atm: 101325, 'kgf/cm²': 98066.5, inHg: 3386.389, mmHg: 133.322387 },
    Torque: { 'N·m': 1, 'N·cm': 0.01, 'kgf·m': 9.80665, 'kgf·cm': 0.0980665, 'lbf·ft': 1.3558179483314, 'lbf·in': 0.1129848290276, 'ozf·in': 0.0070615518142 },
    'Speed / feed': { 'm/s': 1, 'm/min': 1 / 60, 'mm/min': 1 / 60000, 'km/h': 1 / 3.6, 'ft/min (SFM)': 0.00508, 'in/min': 0.0254 / 60, mph: 0.44704 },
    Power: { W: 1, kW: 1e3, 'hp (mechanical)': 745.69987158, 'PS (metric hp)': 735.49875, 'ft·lbf/s': 1.3558179483 },
    Energy: { J: 1, kJ: 1e3, kWh: 3.6e6, 'ft·lbf': 1.3558179483, BTU: 1055.05585, 'cal (thermochemical)': 4.184 },
    Angle: { 'degree (°)': 1, 'minute (′)': 1 / 60, 'second (″)': 1 / 3600, radian: 180 / Math.PI, gradian: 0.9, revolution: 360 },
    Density: { 'g/cm³': 1000, 'kg/m³': 1, 'lb/in³': 27679.9047, 'lb/ft³': 16.0184634 },
    Temperature: { '°C': 'C', '°F': 'F', K: 'K', '°R (Rankine)': 'R' }
  };

  /* =====================================================================
   * DRILLS
   * ===================================================================== */
  const NUM = [ // #1 … #80, inches
    .2280, .2210, .2130, .2090, .2055, .2040, .2010, .1990, .1960, .1935,
    .1910, .1890, .1850, .1820, .1800, .1770, .1730, .1695, .1660, .1610,
    .1590, .1570, .1540, .1520, .1495, .1470, .1440, .1405, .1360, .1285,
    .1200, .1160, .1130, .1110, .1100, .1065, .1040, .1015, .0995, .0980,
    .0960, .0935, .0890, .0860, .0820, .0810, .0785, .0760, .0730, .0700,
    .0670, .0635, .0595, .0550, .0520, .0465, .0430, .0420, .0410, .0400,
    .0390, .0380, .0370, .0360, .0350, .0330, .0320, .0310, .0292, .0280,
    .0260, .0250, .0240, .0225, .0210, .0200, .0180, .0160, .0145, .0135
  ];
  const LET = [.234, .238, .242, .246, .250, .257, .261, .266, .272, .277, .281, .290, .295,
    .302, .316, .323, .332, .339, .348, .358, .368, .377, .386, .397, .404, .413];

  const drills = [];
  for (let i = 1; i <= 96; i++) drills.push({ name: frac(i, 64) + '″', series: 'Fractional', inch: i / 64 });
  NUM.forEach((v, i) => drills.push({ name: '#' + (i + 1), series: 'Number', inch: v }));
  LET.forEach((v, i) => drills.push({ name: String.fromCharCode(65 + i), series: 'Letter', inch: v }));
  for (let t = 3; t <= 130; t++) drills.push({ name: trim(t / 10, 1) + ' mm', series: 'Metric', inch: t / 10 / IN });
  for (let t = 135; t <= 320; t += 5) drills.push({ name: trim(t / 10, 1) + ' mm', series: 'Metric', inch: t / 10 / IN });
  WR.drills = drills;

  function nearest(inch, series) {
    let best = null;
    for (const d of drills) {
      if (series && !series.includes(d.series)) continue;
      if (!best || Math.abs(d.inch - inch) < Math.abs(best.inch - inch)) best = d;
    }
    return best;
  }
  WR.util.nearestDrill = nearest;
  const signed = (x, d) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(d);
  const nearMetric = inch => { const d = nearest(inch, ['Metric']); return [d.name, signed((d.inch - inch) * IN, 3) + ' mm']; };
  const nearInch = mm => { const d = nearest(mm / IN, ['Fractional', 'Number', 'Letter']); return [d.name, signed((d.inch - mm / IN) * 1000, 1) + ' thou']; };

  const fracRows = [];
  for (let i = 1; i <= 64; i++) fracRows.push([frac(i, 64) + '″', f(i / 64, 4), f(i / 64 * IN, 3), nearMetric(i / 64)]);
  const numRows = drills.filter(d => d.series === 'Number' || d.series === 'Letter')
    .map(d => [d.name, f(d.inch, 4), f(d.inch * IN, 3), nearMetric(d.inch)]);
  const metRows = [];
  for (let t = 10; t <= 130; t += 5) metRows.push([trim(t / 10, 1), f(t / 10 / IN, 4), nearInch(t / 10)]);
  for (let mm = 14; mm <= 25; mm++) metRows.push([String(mm), f(mm / IN, 4), nearInch(mm)]);

  /* =====================================================================
   * THREADS
   * ===================================================================== */
  const MC = [[1, .25], [1.2, .25], [1.4, .3], [1.6, .35], [2, .4], [2.5, .45], [3, .5], [3.5, .6], [4, .7], [5, .8], [6, 1], [8, 1.25], [10, 1.5], [12, 1.75], [14, 2], [16, 2], [18, 2.5], [20, 2.5], [22, 2.5], [24, 3], [27, 3], [30, 3.5], [33, 3.5], [36, 4], [42, 4.5], [48, 5]];
  const MF = [[4, .5], [5, .5], [6, .75], [8, .75], [8, 1], [10, .75], [10, 1], [10, 1.25], [12, 1], [12, 1.25], [12, 1.5], [14, 1.5], [16, 1.5], [18, 1.5], [20, 1.5], [20, 2], [22, 1.5], [24, 1.5], [24, 2], [27, 2], [30, 2], [36, 3]];
  const CLR = { 1: [1.1, 1.2, 1.3], 1.2: [1.3, 1.4, 1.5], 1.4: [1.5, 1.6, 1.8], 1.6: [1.7, 1.8, 2], 2: [2.2, 2.4, 2.6], 2.5: [2.7, 2.9, 3.1], 3: [3.2, 3.4, 3.6], 3.5: [3.7, 3.9, 4.2], 4: [4.3, 4.5, 4.8], 5: [5.3, 5.5, 5.8], 6: [6.4, 6.6, 7], 8: [8.4, 9, 10], 10: [10.5, 11, 12], 12: [13, 13.5, 14.5], 14: [15, 15.5, 16.5], 16: [17, 17.5, 18.5], 18: [19, 20, 21], 20: [21, 22, 24], 22: [23, 24, 26], 24: [25, 26, 28], 27: [28, 30, 32], 30: [31, 33, 35], 33: [34, 36, 38], 36: [37, 39, 42], 42: [43, 45, 48], 48: [50, 52, 56] };
  const mName = (d, p) => `M${d} × ${p}`;
  const isoGeom = (d, p) => {
    const d2 = d - 0.649519 * p, d3 = d - 1.226869 * p, D1 = d - 1.082532 * p;
    return { d2, d3, D1, As: Math.PI / 4 * ((d2 + d3) / 2) ** 2 };
  };
  WR.metricCoarse = MC.map(([d, p]) => ({ d, p, As: isoGeom(d, p).As }));

  // [size, major (in), TPI, tap drill, drill decimal (in), metric alternative (mm)]
  const UNC = [
    ['#1', .073, 64, '#53', .0595, '1.5'], ['#2', .086, 56, '#50', .0700, '1.8'], ['#3', .099, 48, '#47', .0785, '2.0'],
    ['#4', .112, 40, '#43', .0890, '2.3'], ['#5', .125, 40, '#38', .1015, '2.6'], ['#6', .138, 32, '#36', .1065, '2.7'],
    ['#8', .164, 32, '#29', .1360, '3.5'], ['#10', .190, 24, '#25', .1495, '3.8'], ['#12', .216, 24, '#16', .1770, '4.5'],
    ['1/4', .25, 20, '#7', .2010, '5.1'], ['5/16', .3125, 18, 'F', .2570, '6.6'], ['3/8', .375, 16, '5/16', .3125, '8.0'],
    ['7/16', .4375, 14, 'U', .3680, '9.4'], ['1/2', .5, 13, '27/64', .4219, '10.8'], ['9/16', .5625, 12, '31/64', .4844, '12.3'],
    ['5/8', .625, 11, '17/32', .5312, '13.5'], ['3/4', .75, 10, '21/32', .6562, '16.5'], ['7/8', .875, 9, '49/64', .7656, '19.5'],
    ['1', 1, 8, '7/8', .875, '22.25'], ['1-1/8', 1.125, 7, '63/64', .9844, '25.0'], ['1-1/4', 1.25, 7, '1-7/64', 1.1094, '28.0'],
    ['1-1/2', 1.5, 6, '1-11/32', 1.3438, '34.0']
  ];
  const UNF = [
    ['#0', .060, 80, '3/64', .0469, '1.2'], ['#1', .073, 72, '#53', .0595, '1.5'], ['#2', .086, 64, '#50', .0700, '1.8'],
    ['#3', .099, 56, '#45', .0820, '2.1'], ['#4', .112, 48, '#42', .0935, '2.4'], ['#5', .125, 44, '#37', .1040, '2.65'],
    ['#6', .138, 40, '#33', .1130, '2.9'], ['#8', .164, 36, '#29', .1360, '3.5'], ['#10', .190, 32, '#21', .1590, '4.1'],
    ['#12', .216, 28, '#14', .1820, '4.6'], ['1/4', .25, 28, '#3', .2130, '5.5'], ['5/16', .3125, 24, 'I', .2720, '6.9'],
    ['3/8', .375, 24, 'Q', .3320, '8.5'], ['7/16', .4375, 20, '25/64', .3906, '9.9'], ['1/2', .5, 20, '29/64', .4531, '11.5'],
    ['9/16', .5625, 18, '33/64', .5156, '13.0'], ['5/8', .625, 18, '37/64', .5781, '14.5'], ['3/4', .75, 16, '11/16', .6875, '17.5'],
    ['7/8', .875, 14, '13/16', .8125, '20.5'], ['1', 1, 12, '59/64', .9219, '23.5']
  ];
  const unAs = (D, n) => 0.7854 * (D - 0.9743 / n) ** 2; // in²
  WR.unified = { UNC, UNF, unAs };

  // [size, TPI, major Ø mm, tap drill G (parallel), tap drill Rc (taper) approx]
  const BSP = [['1/16', 28, 7.723, 6.8, 6.6], ['1/8', 28, 9.728, 8.8, 8.4], ['1/4', 19, 13.157, 11.8, 11.2], ['3/8', 19, 16.662, 15.25, 14.75],
    ['1/2', 14, 20.955, 19.0, 18.25], ['5/8', 14, 22.911, 21.0, null], ['3/4', 14, 26.441, 24.5, 23.75], ['7/8', 14, 30.201, 28.25, null],
    ['1', 11, 33.249, 30.75, 30.0], ['1-1/4', 11, 41.910, 39.5, 38.5], ['1-1/2', 11, 47.803, 45.25, 44.5], ['2', 11, 59.614, 57.0, 56.0]];
  // [size, TPI, OD (in), tap drill without reamer]
  const NPT = [['1/16', 27, .3125, '1/4'], ['1/8', 27, .405, '11/32'], ['1/4', 18, .540, '7/16'], ['3/8', 18, .675, '37/64'],
    ['1/2', 14, .840, '23/32'], ['3/4', 14, 1.050, '59/64'], ['1', 11.5, 1.315, '1-5/32'], ['1-1/4', 11.5, 1.660, '1-1/2'],
    ['1-1/2', 11.5, 1.900, '1-47/64'], ['2', 11.5, 2.375, '2-7/32']];

  /* =====================================================================
   * SPEEDS & FEEDS (surface speed ranges, m/min)
   * ===================================================================== */
  WR.speeds = [
    { m: 'Aluminium alloys (6061, 6082)', hss: [75, 150], carb: [250, 600], note: 'Sharp, polished, high-helix tools. Avoid built-up edge.' },
    { m: 'Free-cutting brass (CZ121, C360)', hss: [60, 100], carb: [150, 350], note: 'Use zero or slightly negative rake on drills to stop them grabbing.' },
    { m: 'Bronze (phosphor)', hss: [25, 50], carb: [90, 200], note: 'Aluminium bronze is tougher: treat it like alloy steel.' },
    { m: 'Copper', hss: [30, 60], carb: [100, 250], note: 'Gummy: sharp, positive tools and plenty of lubricant.' },
    { m: 'Grey cast iron', hss: [20, 35], carb: [80, 150], note: 'Usually cut dry. Get under the casting skin on the first pass.' },
    { m: 'Low-carbon / free-cutting steel (1018, 12L14, 230M07)', hss: [25, 40], carb: [120, 250], note: '' },
    { m: 'Medium-carbon steel (1045, EN8)', hss: [20, 30], carb: [100, 180], note: '' },
    { m: 'Alloy steel, annealed (4140, EN19)', hss: [15, 25], carb: [80, 150], note: 'Pre-hardened (28–32 HRC): reduce by about 30%.' },
    { m: 'Tool steel, annealed (O1, D2)', hss: [10, 18], carb: [50, 100], note: '' },
    { m: 'Austenitic stainless (304, 316)', hss: [10, 18], carb: [70, 140], note: 'Keep the tool cutting: rubbing work-hardens the surface.' },
    { m: 'Titanium alloy (Ti-6Al-4V)', hss: [6, 12], carb: [30, 60], note: 'Low speed, steady feed, flood coolant. Fine chips are a fire risk.' },
    { m: 'Nickel alloy (Inconel 718)', hss: [3, 8], carb: [20, 40], note: 'Rigid setup, sharp tools, never dwell.' },
    { m: 'Acetal, nylon', hss: [60, 150], carb: [150, 300], note: 'Sharp tools, clear chips, avoid melting.' },
    { m: 'Acrylic, polycarbonate', hss: [30, 60], carb: [100, 200], note: 'Single-flute or O-flute cutters, air blast.' }
  ];
  const sfm = r => r.map(v => Math.round(v * 3.2808 / 5) * 5).join('–');

  /* Drilling surface speeds (m/min) for twist drills. Lower than turning and milling
   * because the chisel edge cuts at almost zero speed and chips are trapped in the flutes.
   * ff = feed factor against plain steel; pk = peck depth as a multiple of drill Ø. */
  WR.drillSpeeds = [
    { m: 'Aluminium alloys (6061, 6082)', hss: [60, 100], carb: [120, 250], ff: 1.3, pk: 1.5, note: 'Polished flutes and plenty of coolant stop chips welding to the drill.' },
    { m: 'Free-cutting brass (CZ121, C360)', hss: [45, 75], carb: [100, 200], ff: 1.2, pk: 1.5, note: 'Stone a small flat on the cutting lips (zero rake) so the drill does not grab and pull through.' },
    { m: 'Bronze (phosphor)', hss: [20, 40], carb: [60, 120], ff: 1.0, pk: 1, note: '' },
    { m: 'Copper', hss: [25, 45], carb: [60, 120], ff: 1.0, pk: 0.5, note: 'Gummy and stringy: sharp drill, lubricant, frequent pecks.' },
    { m: 'Grey cast iron', hss: [18, 30], carb: [70, 120], ff: 1.2, pk: 1.5, note: 'Usually dry with air blast. Chips break into powder.' },
    { m: 'Low-carbon / free-cutting steel (1018, 12L14, 230M07)', hss: [22, 32], carb: [70, 110], ff: 1.0, pk: 1, note: '' },
    { m: 'Medium-carbon steel (1045, EN8)', hss: [18, 25], carb: [60, 90], ff: 0.9, pk: 1, note: '' },
    { m: 'Alloy steel, annealed (4140, EN19)', hss: [12, 20], carb: [50, 80], ff: 0.85, pk: 1, note: 'Pre-hardened (28–32 HRC): reduce speed by about 30% and use cobalt or carbide.' },
    { m: 'Tool steel, annealed (O1, D2)', hss: [8, 14], carb: [40, 60], ff: 0.75, pk: 0.75, note: '' },
    { m: 'Austenitic stainless (304, 316)', hss: [8, 14], carb: [35, 60], ff: 0.75, pk: 0.5, note: 'Keep the feed up so the drill always cuts: dwelling or rubbing work-hardens the hole. Cobalt drills recommended.' },
    { m: 'Titanium alloy (Ti-6Al-4V)', hss: [5, 10], carb: [25, 45], ff: 0.7, pk: 0.5, note: 'Low speed, steady feed, flood coolant. Never let the drill rub.' },
    { m: 'Nickel alloy (Inconel 718)', hss: [3, 6], carb: [15, 25], ff: 0.6, pk: 0.5, note: 'Rigid setup and sharp carbide; HSS wears very quickly.' },
    { m: 'Acetal, nylon', hss: [30, 60], carb: [60, 120], ff: 1.3, pk: 1, note: 'Clear chips often so they do not melt and weld in the flutes. Holes may close up slightly as they cool.' },
    { m: 'Acrylic, polycarbonate', hss: [20, 40], carb: [40, 80], ff: 1.0, pk: 0.5, note: 'Use a drill ground to zero rake (or a plastics drill) to stop cracking on breakthrough.' }
  ];
  // Deep holes: [depth up to × D, speed factor, feed factor, advice]
  WR.drillDepth = [
    [3, 1, 1, 'Standard jobber drill; peck optional'],
    [4, 0.9, 0.9, 'Peck to clear chips'],
    [5, 0.8, 0.8, 'Peck often; flood coolant'],
    [6, 0.7, 0.75, 'Consider a parabolic-flute drill'],
    [Infinity, 0.6, 0.65, 'Long-series or parabolic drill, through-coolant if available; spot first']
  ];

  /* =====================================================================
   * MATERIALS [name, density g/cm³]
   * ===================================================================== */
  WR.materials = [
    ['Aluminium, pure (1050)', 2.70], ['Aluminium 6061 / 6082', 2.70], ['Aluminium 2024', 2.78], ['Aluminium 7075', 2.81], ['Aluminium, cast (A356 / LM25)', 2.68],
    ['Brass, free-cutting (CZ121 / C360)', 8.50], ['Bronze, phosphor (PB102)', 8.80], ['Bronze, aluminium (CA104)', 7.60], ['Copper (C101 / C110)', 8.94],
    ['Cast iron, grey', 7.20], ['Cast iron, ductile', 7.10], ['Steel, mild / carbon', 7.85], ['Steel, alloy (4140)', 7.85], ['Tool steel (O1, D2)', 7.70],
    ['Stainless 303 / 304', 8.00], ['Stainless 316', 8.00], ['Stainless 410 / 420', 7.75], ['Titanium, grade 2', 4.51], ['Titanium Ti-6Al-4V', 4.43],
    ['Magnesium AZ31', 1.77], ['Nickel 200', 8.89], ['Inconel 718', 8.19], ['Lead', 11.34], ['Zinc', 7.14], ['Tin', 7.29], ['Silver', 10.49],
    ['Gold', 19.32], ['Tungsten', 19.25], ['Tungsten carbide (cemented)', 14.5],
    ['Acetal (POM)', 1.41], ['Nylon 6/6', 1.14], ['PTFE', 2.20], ['HDPE', 0.95], ['UHMW-PE', 0.93], ['Acrylic (PMMA)', 1.19],
    ['Polycarbonate', 1.20], ['PEEK', 1.30], ['PVC, rigid', 1.40], ['Glass, soda-lime', 2.50], ['Water (reference)', 1.00]
  ];

  /* =====================================================================
   * TAPERS
   * ===================================================================== */
  const MORSE = [['MT0', 9.045, 19.212], ['MT1', 12.065, 20.047], ['MT2', 17.780, 20.020], ['MT3', 23.825, 19.922],
    ['MT4', 31.267, 19.254], ['MT5', 44.399, 19.002], ['MT6', 63.348, 19.180], ['MT7', 83.058, 19.231]];
  const incl = ratio => 2 * Math.atan(1 / (2 * ratio)) * 180 / Math.PI;

  /* =====================================================================
   * HARDNESS (steel, approximate; after ASTM E140-style tables)
   * [HRC, HV, HB]
   * ===================================================================== */
  const HARD = [[68, 940, null], [65, 832, null], [62, 746, null], [60, 697, 654], [58, 653, 615], [55, 595, 560], [52, 544, 512], [50, 513, 481],
    [48, 484, 456], [45, 446, 421], [42, 412, 390], [40, 392, 371], [38, 372, 353], [35, 345, 327], [32, 318, 301], [30, 302, 286],
    [28, 286, 271], [25, 266, 253], [22, 248, 237], [20, 238, 226]];
  // [HRB, HV, HB]
  const SOFT = [[100, 240, 240], [95, 210, 207], [90, 188, 185], [85, 167, 164], [80, 150, 150], [75, 137, 135], [70, 125, 125], [60, 107, 107]];
  const uts = hb => (hb ? '≈ ' + Math.round(3.45 * hb / 10) * 10 : '—');

  /* =====================================================================
   * SHEET & WIRE GAUGES (inches)
   * ===================================================================== */
  const MSG = { 3: .2391, 4: .2242, 5: .2092, 6: .1943, 7: .1793, 8: .1644, 9: .1495, 10: .1345, 11: .1196, 12: .1046, 13: .0897, 14: .0747, 15: .0673, 16: .0598, 17: .0538, 18: .0478, 19: .0418, 20: .0359, 21: .0329, 22: .0299, 23: .0269, 24: .0239, 25: .0209, 26: .0179, 27: .0164, 28: .0149, 29: .0135, 30: .0120 };
  const GALV = { 8: .1681, 9: .1532, 10: .1382, 11: .1233, 12: .1084, 13: .0934, 14: .0785, 15: .0710, 16: .0635, 17: .0575, 18: .0516, 19: .0456, 20: .0396, 21: .0366, 22: .0336, 23: .0306, 24: .0276, 25: .0247, 26: .0217, 27: .0202, 28: .0187, 29: .0172, 30: .0157 };
  const SS = { 7: .1875, 8: .1719, 9: .1563, 10: .1406, 11: .1250, 12: .1094, 13: .0938, 14: .0781, 15: .0703, 16: .0625, 17: .0563, 18: .0500, 19: .0438, 20: .0375, 21: .0344, 22: .0313, 23: .0281, 24: .0250, 25: .0219, 26: .0188, 27: .0172, 28: .0156, 29: .0141, 30: .0125 };
  const SWG = { 3: .252, 4: .232, 5: .212, 6: .192, 7: .176, 8: .160, 9: .144, 10: .128, 11: .116, 12: .104, 13: .092, 14: .080, 15: .072, 16: .064, 17: .056, 18: .048, 19: .040, 20: .036, 21: .032, 22: .028, 23: .024, 24: .022, 25: .020, 26: .018, 27: .0164, 28: .0148, 29: .0136, 30: .0124 };
  const awg = n => 0.005 * Math.pow(92, (36 - n) / 39);
  const g = v => (v ? [f(v, 4), f(v * IN, 2) + ' mm'] : '—');
  const gaugeRows = [];
  for (let n = 3; n <= 30; n++) gaugeRows.push([String(n), g(MSG[n]), g(GALV[n]), g(SS[n]), g(awg(n)), g(SWG[n])]);

  /* =====================================================================
   * TORQUE: computed from T = K · F · d, F = 75% of proof load
   * ===================================================================== */
  WR.classes = [ // [label, proof strength MPa (or 0.2% yield for stainless), proof above M16 / 1 in]
    ['ISO 4.6', 225], ['ISO 5.8', 380], ['ISO 8.8', 580, 600], ['ISO 10.9', 830], ['ISO 12.9', 970],
    ['Stainless A2-70 / A4-70', 450], ['Stainless A4-80', 600],
    ['SAE Grade 2', 379, 228], ['SAE Grade 5', 586, 510], ['SAE Grade 8', 827]
  ];
  WR.proof = (cls, dmm) => {
    const c = WR.classes.find(x => x[0] === cls);
    if (!c) return NaN;
    if (cls === 'ISO 8.8' && dmm > 16) return c[2];
    if (cls === 'SAE Grade 2' && dmm > 19.05) return c[2];
    if (cls === 'SAE Grade 5' && dmm > 25.4) return c[2];
    return c[1];
  };
  const tqM = (d, p, cls) => 0.2 * 0.75 * WR.proof(cls, d) * isoGeom(d, p).As * d / 1e3; // N·m
  const tqIn = (D, n, ksi) => 0.2 * 0.75 * ksi * 1000 * unAs(D, n) * D / 12; // lbf·ft
  const gradeKsi = (D, grade) => grade === 2 ? (D > 0.75 ? 33 : 55) : grade === 5 ? (D > 1 ? 74 : 85) : 120;
  const r0 = x => (x < 10 ? trim(x, 1) : String(Math.round(x)));
  const torqueM = MC.filter(([d]) => d >= 3 && d <= 36).map(([d, p]) =>
    [mName(d, p), f(isoGeom(d, p).As, 1), r0(tqM(d, p, 'ISO 8.8')), r0(tqM(d, p, 'ISO 10.9')), r0(tqM(d, p, 'ISO 12.9')), r0(tqM(d, p, 'Stainless A2-70 / A4-70'))]);
  const torqueI = list => list.filter(r => r[1] >= .25).map(([s, D, n]) =>
    [`${s}-${n}`, f(unAs(D, n), 4), r0(tqIn(D, n, gradeKsi(D, 2))), r0(tqIn(D, n, gradeKsi(D, 5))), r0(tqIn(D, n, 120)), r0(tqIn(D, n, gradeKsi(D, 5)) * 1.3558179)]);

  /* =====================================================================
   * SECTIONS
   * ===================================================================== */
  WR.sections = [
    {
      id: 'units', title: 'Unit conversions', keywords: 'convert metric imperial length area volume mass force pressure torque temperature psi bar inch mm',
      summary: 'Convert between metric and imperial units, with the everyday factors worth knowing by heart.',
      blocks: [
        C('convert'),
        T('units-quick', 'Factors worth knowing', ['Unit', 'Equals'], [
          ['1 in', '25.4 mm (exact)'], ['1 mm', '0.03937 in = 39.37 thou'], ['1 thou (0.001 in)', '0.0254 mm = 25.4 µm'],
          ['1 ft', '304.8 mm'], ['1 m', '3.2808 ft = 39.370 in'], ['1 mile', '1.6093 km'],
          ['1 in²', '645.16 mm²'], ['1 in³', '16.387 cm³'], ['1 litre', '61.024 in³ = 0.2642 US gal = 0.2200 UK gal'],
          ['1 US gallon', '3.7854 litres'], ['1 UK gallon', '4.5461 litres'],
          ['1 kg', '2.2046 lb'], ['1 lb', '0.45359 kg (exact)'], ['1 oz', '28.350 g'],
          ['1 lbf', '4.4482 N'], ['1 kgf', '9.80665 N (exact)'], ['1 kN', '224.81 lbf'],
          ['1 N·m', '0.7376 lbf·ft = 8.851 lbf·in'], ['1 lbf·ft', '1.3558 N·m'], ['1 lbf·in', '0.1130 N·m'],
          ['1 bar', '14.504 psi = 100 kPa'], ['1 psi', '6.8948 kPa = 0.06895 bar'], ['1 MPa', '1 N/mm² = 145.04 psi'], ['1 ksi', '6.8948 MPa'],
          ['1 hp (mechanical)', '0.7457 kW'], ['1 kW', '1.3410 hp'],
          ['1 m/min', '3.2808 ft/min (SFM)'], ['1 ft/min', '0.3048 m/min'], ['1 in/min', '25.4 mm/min'],
          ['1 g/cm³', '0.036127 lb/in³ = 62.428 lb/ft³'],
          ['°C → °F', '°F = °C × 9/5 + 32'], ['°F → °C', '°C = (°F − 32) × 5/9'], ['°C → K', 'K = °C + 273.15']
        ])
      ]
    },
    {
      id: 'drills', title: 'Drill sizes & decimal equivalents', keywords: 'drill size fractional number letter wire gauge decimal equivalent metric inch nearest',
      summary: 'Fractional, number, letter and metric drills with decimal and metric equivalents. Use the finder for the closest drill in any series.',
      blocks: [
        C('drillfind'),
        NOTE('Need a spindle speed? The <a href="#calc-drillspeed">drill speed and feed calculator</a> in Speeds &amp; feeds gives RPM, feed and peck depth for any drill and material.'),
        T('drills-frac', 'Fractional drills (1/64″ to 1″)', ['Fraction', 'Inch', 'mm', 'Nearest metric drill'], fracRows),
        T('drills-numlet', 'Number and letter drills', ['Drill', 'Inch', 'mm', 'Nearest metric drill'], numRows,
          { note: 'Number drills run from #80 (smallest) to #1 (largest); letter drills from A to Z continue upward from #1.' }),
        T('drills-metric', 'Metric drills with nearest inch drill', ['mm', 'Inch', 'Nearest inch drill'], metRows,
          { note: 'Metric jobber sets usually go in 0.1 mm steps to 13 mm, then 0.5 mm steps.' })
      ]
    },
    {
      id: 'tap-drills', title: 'Tap drill charts', keywords: 'tap drill tapping size metric coarse fine unc unf bsp bspt npt pipe clearance hole',
      summary: 'Tap drills for about 75% thread engagement, plus clearance holes for metric bolts.',
      blocks: [
        C('tapdrill'),
        NOTE('Rule of thumb: <b>metric tap drill ≈ major diameter − pitch</b> (M10 × 1.5 → 8.5 mm). For inch threads, <b>drill ≈ major diameter − 1/TPI</b>. For hard or tough materials, or for form (roll) taps, check the tap maker’s chart: form taps need a larger drill.'),
        T('tap-mc', 'ISO metric coarse', ['Thread', 'Tap drill mm', 'Tap drill in', 'Clearance fine / medium / coarse mm'],
          MC.map(([d, p]) => [mName(d, p), trim(Math.round((d - p) * 20) / 20, 2), f((d - p) / IN, 4), CLR[d] ? CLR[d].join(' / ') : '—']),
          { note: 'Clearance holes follow ISO 273 fine, medium and coarse series. Medium is the usual choice.' }),
        T('tap-mf', 'ISO metric fine', ['Thread', 'Tap drill mm', 'Tap drill in'],
          MF.map(([d, p]) => [mName(d, p), trim(d - p, 2), f((d - p) / IN, 4)])),
        T('tap-unc', 'Unified coarse (UNC)', ['Thread', 'Tap drill', 'Decimal in', 'Metric alternative mm'],
          UNC.map(([s, D, n, dr, dd, mm]) => [`${s}-${n} UNC`, dr, f(dd, 4), mm])),
        T('tap-unf', 'Unified fine (UNF)', ['Thread', 'Tap drill', 'Decimal in', 'Metric alternative mm'],
          UNF.map(([s, D, n, dr, dd, mm]) => [`${s}-${n} UNF`, dr, f(dd, 4), mm])),
        T('tap-bsp', 'British pipe (BSP), G parallel and R/Rc taper', ['Size', 'TPI', 'Major Ø mm', 'Tap drill G (parallel) mm', 'Tap drill Rc (taper) mm'],
          BSP.map(([s, n, D, gd, rd]) => [`${s} BSP`, String(n), f(D, 3), trim(gd, 2), rd ? '≈ ' + trim(rd, 2) : '—']),
          { note: 'Taper drill sizes are approximate. Many shops use the parallel size for both and ream taper threads with a taper pipe reamer.' }),
        T('tap-npt', 'American pipe (NPT)', ['Size', 'TPI', 'Pipe OD in', 'Tap drill (no reamer)'],
          NPT.map(([s, n, od, dr]) => [`${s} NPT`, String(n), f(od, 3), dr + '″']),
          { note: 'With a taper pipe reamer, drill one size smaller.' })
      ]
    },
    {
      id: 'threads', title: 'Thread data', keywords: 'thread pitch diameter minor major stress area metric unified bsp whitworth acme trapezoidal tolerance class 6h 6g 2a 2b three wire',
      summary: 'Basic dimensions for ISO metric, Unified and BSP threads, calculated from the basic profile, with thread forms and tolerance classes.',
      blocks: [
        T('thread-forms', 'Thread forms at a glance', ['Thread', 'Flank angle', 'Example', 'Typical use'], [
          ['ISO metric (M)', '60°', 'M10 × 1.5-6H/6g', 'General-purpose metric fasteners'],
          ['Unified (UNC, UNF, UNEF)', '60°', '1/4-20 UNC-2A', 'Inch fasteners'],
          ['British Standard Whitworth (BSW / BSF)', '55°, rounded', '1/4 BSW', 'Older British machinery'],
          ['BSP parallel (G)', '55°', 'G 1/2', 'Pipe fittings sealed by washer or O-ring'],
          ['BSP taper (R external, Rc internal)', '55°, taper 1:16', 'R 1/2', 'Pressure-tight joints made on the thread'],
          ['NPT', '60°, taper 1:16', '1/2-14 NPT', 'American pipe threads'],
          ['Metric trapezoidal (Tr)', '30°', 'Tr 20 × 4', 'Lead screws, vices, jacks'],
          ['Acme', '29°', '1/2-10 ACME-2G', 'Inch lead screws'],
          ['Buttress', '45° / 7° (varies)', '—', 'Heavy one-direction loads'],
          ['Square', '0°', '—', 'Power transmission (rarely made now)']
        ], { stack: true }),
        T('thread-mc', 'ISO metric coarse: basic dimensions (mm)', ['Thread', 'Pitch', 'Pitch Ø d2', 'Minor Ø ext d3', 'Minor Ø int D1', 'Stress area mm²'],
          MC.map(([d, p]) => { const q = isoGeom(d, p); return [mName(d, p), String(p), f(q.d2, 3), f(q.d3, 3), f(q.D1, 3), f(q.As, 1)]; })),
        T('thread-mf', 'ISO metric fine: basic dimensions (mm)', ['Thread', 'Pitch', 'Pitch Ø d2', 'Minor Ø ext d3', 'Minor Ø int D1', 'Stress area mm²'],
          MF.map(([d, p]) => { const q = isoGeom(d, p); return [mName(d, p), String(p), f(q.d2, 3), f(q.d3, 3), f(q.D1, 3), f(q.As, 1)]; })),
        T('thread-unc', 'UNC: basic dimensions (in)', ['Thread', 'Major Ø', 'Pitch Ø', 'Minor Ø int', 'Stress area in²'],
          UNC.map(([s, D, n]) => [`${s}-${n} UNC`, [f(D, 4), f(D * IN, 2) + ' mm'], f(D - 0.649519 / n, 4), f(D - 1.082532 / n, 4), f(unAs(D, n), 4)])),
        T('thread-unf', 'UNF: basic dimensions (in)', ['Thread', 'Major Ø', 'Pitch Ø', 'Minor Ø int', 'Stress area in²'],
          UNF.map(([s, D, n]) => [`${s}-${n} UNF`, [f(D, 4), f(D * IN, 2) + ' mm'], f(D - 0.649519 / n, 4), f(D - 1.082532 / n, 4), f(unAs(D, n), 4)])),
        T('thread-bsp', 'BSP (Whitworth form): basic dimensions (mm)', ['Size', 'TPI', 'Pitch', 'Major Ø', 'Pitch Ø', 'Minor Ø'],
          BSP.map(([s, n, D]) => { const p = IN / n; return [`${s} BSP`, String(n), f(p, 3), f(D, 3), f(D - 0.640327 * p, 3), f(D - 1.280654 * p, 3)]; })),
        L('Tolerance classes', [
          '<b>Metric:</b> 6H (nut) / 6g (bolt) is the normal medium fit. 4H5H / 4h is fine; 7H / 8g is coarse. Capital letters are internal threads.',
          '<b>Unified:</b> 2B / 2A is the normal fit. 3B / 3A is close (precision screws); 1B / 1A is loose (easy assembly, dirty conditions).',
          '<b>BSP:</b> parallel G threads have class A (closer) and B for external threads. Taper R threads seal on the thread with sealant or tape.'
        ]),
        NOTE('<b>Three-wire measurement (60° threads):</b> best wire size W = 0.57735 × P. Measurement over wires M = E + 3W − 0.86603 × P, where E is the pitch diameter.')
      ]
    },
    {
      id: 'speeds', title: 'Speeds & feeds', keywords: 'cutting speed surface speed rpm feed rate chip load feed per tooth sfm hss carbide cobalt milling turning drilling drill speed peck',
      summary: 'Starting surface speeds for HSS and carbide, chip loads and feed rates. Start in the lower half of each range and adjust by sound, chip colour and finish.',
      blocks: [
        C('rpm'),
        C('drillspeed'),
        T('speeds-table', 'Surface speed by material', ['Material', 'HSS m/min', 'Carbide m/min', 'HSS SFM', 'Carbide SFM', 'Notes'],
          WR.speeds.map(s => [s.m, s.hss.join('–'), s.carb.join('–'), sfm(s.hss), sfm(s.carb), s.note || '—']),
          { stack: true, note: 'For turning and milling with uncoated tools. Coated carbide often runs 20–50% faster. Drilling with HSS: use the low end. Reaming: about half the drilling speed.' }),
        T('feeds-endmill', 'End mill chip load (feed per tooth)', ['Cutter Ø', 'Steel mm/tooth', 'Aluminium mm/tooth', 'Steel in/tooth', 'Aluminium in/tooth'], [
          [['3 mm', '≈ 1/8″'], '0.010–0.020', '0.015–0.030', '.0004–.0008', '.0006–.0012'],
          [['6 mm', '≈ 1/4″'], '0.020–0.040', '0.030–0.060', '.0008–.0016', '.0012–.0024'],
          [['10 mm', '≈ 3/8″'], '0.030–0.060', '0.050–0.100', '.0012–.0024', '.0020–.0040'],
          [['12 mm', '≈ 1/2″'], '0.040–0.070', '0.060–0.120', '.0016–.0028', '.0024–.0047'],
          [['16 mm', '≈ 5/8″'], '0.050–0.080', '0.080–0.150', '.0020–.0031', '.0031–.0059'],
          [['20 mm', '≈ 3/4″'], '0.060–0.100', '0.100–0.180', '.0024–.0039', '.0039–.0071']
        ], { note: 'Solid carbide, side milling. For HSS use about 50–70% of these. When the radial width of cut is under half the diameter, chip thinning lets you raise the feed.' }),
        T('feeds-drill', 'Drill feed per revolution (HSS, steel)', ['Drill Ø', 'mm/rev', 'in/rev'], [
          ['1–3 mm (to 1/8″)', '0.02–0.05', '.001–.002'], ['3–6 mm (1/8–1/4″)', '0.05–0.10', '.002–.004'],
          ['6–10 mm (1/4–3/8″)', '0.10–0.18', '.004–.007'], ['10–16 mm (3/8–5/8″)', '0.15–0.25', '.006–.010'],
          ['16–25 mm (5/8–1″)', '0.20–0.35', '.008–.014']
        ], { note: 'Peck when the hole is deeper than about 3 × D. Carbide drills on a rigid machine can usually take more.' }),
        T('drill-speeds', 'Drilling surface speed by material', ['Material', 'HSS m/min', 'Carbide m/min', 'HSS SFM', 'Carbide SFM', 'Notes'],
          WR.drillSpeeds.map(s => [s.m, s.hss.join('–'), s.carb.join('–'), sfm(s.hss), sfm(s.carb), s.note || '—']),
          { stack: true, note: 'For twist drills, which run slower than turning or milling tools in the same material. Cobalt HSS (HSS-Co) can run about 20% faster than plain HSS. Solid carbide needs a rigid machine and low runout: not for hand drills or worn drill presses.' }),
        T('drill-depth', 'Deep holes: reduce speed and feed', ['Hole depth', 'Speed', 'Feed', 'Advice'],
          WR.drillDepth.map(([d, sp, fd, a], i) => [i === 0 ? 'Up to 3 × D' : d === Infinity ? `Over ${WR.drillDepth[i - 1][0]} × D` : `${WR.drillDepth[i - 1][0]}–${d} × D`, Math.round(sp * 100) + '%', Math.round(fd * 100) + '%', a]),
          { stack: true }),
        T('feeds-turn', 'Turning with carbide inserts (steel)', ['Operation', 'Feed mm/rev', 'Depth of cut mm', 'Feed in/rev'], [
          ['Finishing', '0.05–0.15', '0.2–1.0', '.002–.006'], ['General purpose', '0.15–0.35', '1–4', '.006–.014'], ['Roughing', '0.30–0.60', '3–8', '.012–.024']
        ], { note: 'For finishing, keep the feed below about half the insert nose radius.' }),
        T('speeds-formulae', 'Formulae', ['Quantity', 'Metric', 'Inch'], [
          ['Spindle speed', 'n = 1000 × Vc ÷ (π × D)', 'RPM = 12 × SFM ÷ (π × D) ≈ 3.82 × SFM ÷ D'],
          ['Surface speed', 'Vc = π × D × n ÷ 1000', 'SFM = π × D × RPM ÷ 12'],
          ['Table feed (milling)', 'Vf = n × z × fz', 'IPM = RPM × z × IPT'],
          ['Feed (turning, drilling)', 'Vf = n × f', 'IPM = RPM × IPR'],
          ['Tapping feed', 'Vf = n × P', 'IPM = RPM ÷ TPI'],
          ['Metal removal rate', 'Q = ap × ae × Vf ÷ 1000 (cm³/min)', 'Q = DOC × WOC × IPM (in³/min)'],
          ['Turning time', 't = L ÷ (f × n)', 't = L ÷ (IPR × RPM)'],
          ['Theoretical finish', 'Ra ≈ f² ÷ (32 × r) × 1000 µm', 'f and nose radius r in mm']
        ], { stack: true, note: 'D = tool or work diameter, z = number of teeth, fz = feed per tooth, f = feed per rev, P = pitch.' })
      ]
    },
    {
      id: 'geometry', title: 'Geometry & trigonometry', keywords: 'trig triangle sine cosine tangent pythagoras circle chord arc bolt circle pcd sine bar hexagon countersink drill point',
      summary: 'Triangle and circle formulae for the workshop, with solvers for right triangles, bolt-hole circles and sine bars.',
      blocks: [
        C('triangle'),
        C('boltcircle'),
        C('sinebar'),
        T('geo-formulae', 'Workshop formulae', ['Item', 'Formula', 'Notes'], [
          ['Right triangle', 'sin A = opp ÷ hyp, cos A = adj ÷ hyp, tan A = opp ÷ adj', 'SOH CAH TOA'],
          ['Pythagoras', 'c² = a² + b²', 'c = hypotenuse'],
          ['Sine rule', 'a ÷ sin A = b ÷ sin B = c ÷ sin C', 'Any triangle'],
          ['Cosine rule', 'a² = b² + c² − 2bc × cos A', 'Any triangle'],
          ['Triangle area', '½ × base × height = ½ × a × b × sin C', ''],
          ['Circle', 'C = π × D, A = π × D² ÷ 4', ''],
          ['Arc length', 's = r × θ (radians) = π × D × θ° ÷ 360', ''],
          ['Chord length', 'c = 2 × r × sin(θ ÷ 2)', 'θ = angle subtended'],
          ['Chord height (sagitta)', 'h = r − √(r² − (c ÷ 2)²)', ''],
          ['Radius from chord and height', 'r = c² ÷ (8h) + h ÷ 2', 'Measuring a broken arc'],
          ['Sector area', 'A = π × r² × θ° ÷ 360', ''],
          ['Hexagon', 'across corners = 1.1547 × across flats; area = 0.8660 × AF²', ''],
          ['Square', 'across corners = 1.4142 × side', ''],
          ['Octagon', 'across corners = 1.0824 × across flats; area = 0.8284 × AF²', ''],
          ['Regular polygon on a circle', 'side = D × sin(180° ÷ n)', 'n = number of sides'],
          ['Bolt circle hole', 'x = r × cos θ, y = r × sin θ', 'θ from +X, counter-clockwise'],
          ['Sine bar', 'H = L × sin θ', 'L = roller centres'],
          ['Countersink depth', 'depth = (D − d) ÷ (2 × tan(α ÷ 2))', 'α = included angle; for 90°, depth = (D − d) ÷ 2'],
          ['Drill point length', '118°: 0.300 × D; 135°: 0.207 × D; 140°: 0.182 × D', 'Add to depth for full-diameter holes'],
          ['Cylinder volume', 'V = π × D² × L ÷ 4', ''],
          ['Cone volume', 'V = π × r² × h ÷ 3', '']
        ], { stack: true })
      ]
    },
    {
      id: 'keys', title: 'Keys & keyways', keywords: 'key keyway keyseat parallel key din 6885 iso 773 ansi b17.1 square key shaft hub depth',
      summary: 'Standard parallel key sizes for metric and inch shafts, with keyway depths.',
      blocks: [
        T('keys-metric', 'Metric parallel keys (ISO 773 / DIN 6885-1)', ['Shaft Ø over – up to mm', 'Key b × h', 'Shaft depth t1', 'Hub depth t2'], [
          ['6 – 8', '2 × 2', '1.2', '1.0'], ['8 – 10', '3 × 3', '1.8', '1.4'], ['10 – 12', '4 × 4', '2.5', '1.8'], ['12 – 17', '5 × 5', '3.0', '2.3'],
          ['17 – 22', '6 × 6', '3.5', '2.8'], ['22 – 30', '8 × 7', '4.0', '3.3'], ['30 – 38', '10 × 8', '5.0', '3.3'], ['38 – 44', '12 × 8', '5.0', '3.3'],
          ['44 – 50', '14 × 9', '5.5', '3.8'], ['50 – 58', '16 × 10', '6.0', '4.3'], ['58 – 65', '18 × 11', '7.0', '4.4'], ['65 – 75', '20 × 12', '7.5', '4.9'],
          ['75 – 85', '22 × 14', '9.0', '5.4'], ['85 – 95', '25 × 14', '9.0', '5.4'], ['95 – 110', '28 × 16', '10.0', '6.4'], ['110 – 130', '32 × 18', '11.0', '7.4'],
          ['130 – 150', '36 × 20', '12.0', '8.4'], ['150 – 170', '40 × 22', '13.0', '9.4']
        ], { note: 'Depths are measured from the shaft surface and the hub bore at the keyway centreline. Key width tolerance h9. Keyway width: normal fit N9 (shaft) / JS9 (hub); close fit P9 / P9; free fit H9 / D10.' }),
        T('keys-inch', 'Inch keys (ANSI B17.1)', ['Shaft Ø over – up to in', 'Square key', 'Rectangular key w × h'], [
          ['5/16 – 7/16', '3/32', '—'], ['7/16 – 9/16', '1/8', '1/8 × 3/32'], ['9/16 – 7/8', '3/16', '3/16 × 1/8'], ['7/8 – 1-1/4', '1/4', '1/4 × 3/16'],
          ['1-1/4 – 1-3/8', '5/16', '5/16 × 1/4'], ['1-3/8 – 1-3/4', '3/8', '3/8 × 1/4'], ['1-3/4 – 2-1/4', '1/2', '1/2 × 3/8'], ['2-1/4 – 2-3/4', '5/8', '5/8 × 7/16'],
          ['2-3/4 – 3-1/4', '3/4', '3/4 × 1/2'], ['3-1/4 – 3-3/4', '7/8', '7/8 × 5/8'], ['3-3/4 – 4-1/2', '1', '1 × 3/4'], ['4-1/2 – 5-1/2', '1-1/4', '1-1/4 × 7/8'],
          ['5-1/2 – 6-1/2', '1-1/2', '1-1/2 × 1']
        ], { note: 'Keyseat depth in the shaft is nominally half the key height, measured at the side of the keyseat.' }),
        NOTE('<b>Chordal height:</b> the curve of the shaft lifts the edge of a keyseat. Y = (D − √(D² − W²)) ÷ 2, where D = shaft Ø and W = key width. Add Y to the side depth to get the depth from the top of the shaft.')
      ]
    },
    {
      id: 'materials', title: 'Metal weights & densities', keywords: 'density weight mass kg per metre lb per foot steel aluminium brass copper stainless titanium plastic bar plate tube',
      summary: 'Densities of common metals and plastics, and a calculator for the weight of bar, tube and plate.',
      blocks: [
        C('weight'),
        T('density', 'Densities (typical)', ['Material', 'g/cm³', 'kg/m³', 'lb/in³', 'lb/ft³'],
          WR.materials.map(([m, d]) => [m, f(d, 2), String(Math.round(d * 1000)), f(d * 0.036127, 4), f(d * 62.428, 1)]),
          { note: 'Alloys vary by a few per cent. For quotes and lifting plans, use the supplier’s figure.' }),
        T('bar-weights', 'Mild steel round bar, kg per metre', ['Diameter', 'kg/m', 'lb/ft'],
          [6, 8, 10, 12, 16, 20, 25, 30, 40, 50, 60, 75, 100].map(d => { const kg = Math.PI / 4 * d * d * 7.85 / 1000; return [d + ' mm', f(kg, 3), f(kg * 0.67197, 3)]; }),
          { note: 'Quick check: steel round bar ≈ 0.00617 × D² kg/m (D in mm). Aluminium is about one third of steel; brass about 8% heavier.' })
      ]
    },
    {
      id: 'tapers', title: 'Tapers & angles', keywords: 'taper morse mt r8 iso bt cat 7:24 jarno brown sharpe taper pin countersink drill point angle tailstock set-over',
      summary: 'Machine tapers, taper calculations and the angles you meet every day.',
      blocks: [
        C('taper'),
        T('morse', 'Morse tapers', ['Taper', 'Gauge Ø mm', 'Gauge Ø in', 'Ratio', 'Taper per foot in', 'Included angle'],
          MORSE.map(([n, D, r]) => [n, f(D, 3), f(D / IN, 4), '1 : ' + f(r, 3), f(12 / r, 4), dms(incl(r))]),
          { note: 'Gauge diameter is the large end of the taper at the gauge line. Morse tapers are self-holding.' }),
        T('taper-systems', 'Other taper systems', ['Taper', 'Taper', 'Included angle', 'Typical use'], [
          ['Metric (ME 4, 6, 80, 100 …)', '1 : 20', dms(incl(20)), 'Metric spindle and tailstock bores'],
          ['Jarno', '0.600 in/ft (1 : 20)', dms(incl(20)), 'Some lathes and reamer shanks'],
          ['Brown & Sharpe', '≈ 0.500 in/ft (≈ 1 : 24)', dms(incl(24)), 'Older milling and grinding spindles'],
          ['Steep taper: ISO / SK / CAT / BT', '7 : 24', dms(2 * Math.atan(7 / 48) * 180 / Math.PI), 'Milling tool holders (self-releasing)'],
          ['R8', '—', '16° 51′', 'Turret-mill collets and holders'],
          ['HSK', '1 : 10', dms(incl(10)), 'Hollow taper shank, high-speed spindles'],
          ['Taper pins (inch)', '1/4 in/ft (1 : 48)', dms(incl(48)), 'Locating and fixing pins'],
          ['Taper pins (metric, ISO 2339)', '1 : 50', dms(incl(50)), 'Locating and fixing pins'],
          ['Pipe threads (NPT, BSPT)', '1 : 16 (3/4 in/ft)', dms(incl(16)), 'Sealing pipe threads'],
          ['Jacobs (JT)', 'varies by size', '—', 'Drill chuck to arbor']
        ], { stack: true }),
        T('angles', 'Common workshop angles', ['Feature', 'Angle', 'Notes'], [
          ['Twist drill point, general', '118°', 'Mild steel, general work'],
          ['Twist drill point, hard materials', '135°', 'Often split point; self-centring'],
          ['Carbide drill point', '140°', ''],
          ['Centre drill', '60°', 'Matches lathe centres'],
          ['Lathe centres', '60°', '75° or 90° for heavy work'],
          ['Spot drill', '90° / 120° / 142°', '90° also chamfers for 90° countersinks'],
          ['Countersink, inch flat-head screws', '82°', ''],
          ['Countersink, metric (ISO 10642, ISO 7046)', '90°', ''],
          ['Countersink, aerospace rivets', '100°', ''],
          ['Countersink, sheet metal / deburring', '120°', ''],
          ['Dovetail', '45°, 55°, 60°', '60° most common on machine slides'],
          ['Thread angle: metric, UN, NPT', '60°', ''],
          ['Thread angle: Whitworth, BSP', '55°', ''],
          ['Thread angle: Acme / trapezoidal', '29° / 30°', '']
        ], { stack: true }),
        NOTE('<b>Turning a taper:</b> set the compound slide to the half angle. Tailstock set-over = (D − d) ÷ 2 × (total work length ÷ taper length).')
      ]
    },
    {
      id: 'coolants', title: 'Coolants, lubricants & machining tips', keywords: 'coolant cutting fluid lubricant soluble oil tapping paste mist flood dry refractometer tips work holding chatter',
      summary: 'Which fluid suits which material, coolant care, and habits that save parts and tools.',
      blocks: [
        T('coolant-table', 'Cutting fluid by material', ['Material', 'Fluid', 'Notes'], [
          ['Mild and carbon steel', 'Soluble oil 5–10%, or semi-synthetic', 'Sulphurised oil or tapping paste for tapping and reaming'],
          ['Alloy and tool steel', 'Soluble oil 8–10% or neat cutting oil', 'Neat oil for broaching, threading and gear cutting'],
          ['Stainless steel', 'High-concentration soluble (8–12%), flood', 'EP (extreme-pressure) oil for tapping; never let the tool rub'],
          ['Cast iron', 'Usually dry, with air blast', 'Graphite lubricates; extract the dust. Soluble oil for grinding'],
          ['Aluminium', 'Soluble oil, mist, or paraffin / WD-type for hand work', 'Stops chips welding to the tool. Avoid sulphur oils on some alloys'],
          ['Brass and bronze', 'Dry or light soluble oil', 'Free-cutting brass machines well dry'],
          ['Copper', 'Soluble oil or lard oil', 'Sharp tools; copper is gummy'],
          ['Titanium', 'Flood, high-pressure if possible', 'Keep it cool; fine chips can ignite'],
          ['Magnesium', 'Dry, or neat mineral oil. Never water-based fluid', 'Fire risk: keep chips coarse, have a Class D extinguisher'],
          ['Plastics', 'Air blast or water mist', 'Some fluids craze polycarbonate and acrylic; test first']
        ], { stack: true }),
        L('Coolant care', [
          'Check concentration with a refractometer: concentration % ≈ Brix reading × the maker’s factor (often about 1).',
          'Always add concentrate to water, never water to concentrate.',
          'Skim tramp oil, keep the sump topped up and the fluid circulating; stagnant coolant goes rancid.',
          'Use barrier cream and gloves where skin contact is frequent; soluble oils can cause dermatitis.'
        ]),
        L('Machining habits that pay off', [
          'Rigidity first: shortest tool stick-out, shortest workpiece overhang, lock axes that are not moving.',
          'Set lathe tools on centre height; check with a rule pinched against the work or a height gauge.',
          'Centre drill or spot drill before drilling to stop the drill wandering.',
          'Peck deep holes (over about 3 × D) and clear chips often.',
          'Climb milling gives a better finish and tool life on rigid CNC machines; conventional milling is safer on manual machines with backlash.',
          'Chatter: reduce speed, increase feed, shorten the tool, or change the number of flutes before reducing depth of cut.',
          'Blue chips on steel are fine with carbide; blue or smoking chips with HSS mean too much speed.',
          'Deburr every edge before measuring; a burr reads as size.',
          'Measure at the temperature the part will be inspected at; steel grows about 11 µm per metre per °C.',
          'Never leave a chuck key in the chuck. Never clear chips by hand while the spindle turns.'
        ])
      ]
    },
    {
      id: 'gcode', title: 'G-code quick reference', keywords: 'g-code gcode cnc program m-code fanuc haas linuxcnc g00 g01 g02 g03 g41 g43 g54 g81 g83 g84 canned cycle',
      summary: 'The common G and M codes for mills and lathes, in Fanuc-style syntax. Controls differ: always check your machine’s manual.',
      blocks: [
        T('gcodes', 'G codes', ['Code', 'Function', 'Notes'], [
          ['G00', 'Rapid move', 'Maximum traverse; never for cutting. Some controls move each axis independently (dog-leg).'],
          ['G01', 'Linear feed move', 'Straight line at feed rate F'],
          ['G02', 'Arc, clockwise', 'Centre by I, J, K (incremental from start) or radius R'],
          ['G03', 'Arc, counter-clockwise', 'As G02'],
          ['G04', 'Dwell', 'P or X — units (ms or s) vary by control'],
          ['G17 / G18 / G19', 'Plane: XY / ZX / YZ', 'G17 default on mills, G18 on lathes'],
          ['G20 / G21', 'Inch / metric units', 'Set at the start of every program'],
          ['G28', 'Return to reference via a point', 'G91 G28 Z0 is the usual safe Z return'],
          ['G40', 'Cutter compensation off', ''],
          ['G41 / G42', 'Cutter compensation left / right', 'Radius from D register; make a lead-in move'],
          ['G43 / G49', 'Tool length offset on / off', 'G43 H.. uses the length in register H'],
          ['G53', 'Move in machine coordinates', 'Non-modal'],
          ['G54 – G59', 'Work offsets 1 – 6', 'Part zero positions'],
          ['G73', 'High-speed peck drilling', 'Short retract to break chips'],
          ['G76', 'Threading cycle (lathe) / fine boring (mill)', 'Meaning differs between machine types'],
          ['G80', 'Cancel canned cycle', ''],
          ['G81', 'Drilling cycle', 'Feed to Z, rapid out'],
          ['G82', 'Spot drill / counterbore with dwell', 'P = dwell'],
          ['G83', 'Peck drilling, full retract', 'Q = peck depth'],
          ['G84', 'Tapping cycle', 'Feed must equal RPM × pitch'],
          ['G85', 'Boring, feed in and out', ''],
          ['G90 / G91', 'Absolute / incremental', ''],
          ['G94 / G95', 'Feed per minute / per revolution', 'Lathes with Fanuc system A use G98 / G99'],
          ['G96 / G97', 'Constant surface speed / constant RPM', 'Lathe; clamp maximum RPM (G50 or G92 S..) before G96'],
          ['G98 / G99', 'Cycle return to initial level / R level', 'Mills']
        ], { stack: true }),
        T('mcodes', 'M codes', ['Code', 'Function', 'Notes'], [
          ['M00', 'Program stop', 'Press cycle start to continue'], ['M01', 'Optional stop', 'Only if optional stop is switched on'],
          ['M02', 'End of program', ''], ['M03', 'Spindle on, clockwise', 'S sets speed'], ['M04', 'Spindle on, counter-clockwise', ''],
          ['M05', 'Spindle stop', ''], ['M06', 'Tool change', 'T selects tool'], ['M07', 'Mist coolant on', ''], ['M08', 'Flood coolant on', ''],
          ['M09', 'Coolant off', ''], ['M19', 'Spindle orient', ''], ['M30', 'End of program and rewind', ''],
          ['M98', 'Call subprogram', 'P = program number'], ['M99', 'Return from subprogram', '']
        ], { stack: true }),
        T('gletters', 'Address letters', ['Letter', 'Meaning'], [
          ['N', 'Block (line) number'], ['O', 'Program number'], ['X, Y, Z', 'Linear axes'], ['A, B, C', 'Rotary axes about X, Y, Z'],
          ['U, W', 'Incremental X, Z (lathe)'], ['I, J, K', 'Arc centre offsets'], ['R', 'Arc radius or cycle retract plane'],
          ['F', 'Feed rate'], ['S', 'Spindle speed'], ['T', 'Tool number'], ['H', 'Tool length offset register'],
          ['D', 'Cutter radius offset register'], ['P', 'Dwell, subprogram number or parameter'], ['Q', 'Peck depth']
        ]),
        { t: 'code', title: 'Example: face and drill three holes (mill, metric)', code:
`%
O1001 (FACE AND DRILL EXAMPLE)
G21 G17 G40 G49 G80 G90   (SAFE START)
T1 M06                    (50 MM FACE MILL)
G54 G00 X-30. Y0.
S1200 M03
G43 H01 Z25. M08
Z2.
G01 Z0. F300.
X130.
G00 Z25. M09
M05
G91 G28 Z0.
T2 M06                    (6.8 MM DRILL FOR M8)
G90 G54 G00 X20. Y20.
S1400 M03
G43 H02 Z25. M08
G98 G83 X20. Y20. Z-18. R2. Q4. F140.
X60.
X100.
G80 G00 Z25. M09
M05
G91 G28 Z0.
M30
%` }
      ]
    },
    {
      id: 'hardness', title: 'Hardness & heat treatment', keywords: 'hardness rockwell hrc hrb brinell hb vickers hv tensile strength heat treatment anneal normalise harden temper case hardening nitriding temper colours tool steel o1 a2 d2',
      summary: 'Approximate conversions between hardness scales for steel, and an overview of common heat treatments.',
      blocks: [
        T('hardness-hard', 'Hardened steel: HRC, HV, HB', ['HRC', 'HV', 'HB', 'Approx. UTS MPa'],
          HARD.map(([c, v, b]) => [String(c), String(v), b ? String(b) : '—', uts(b)]),
          { note: 'Conversions are approximate and apply to carbon and alloy steels only. Tensile strength from UTS ≈ 3.45 × HB is a rough estimate.' }),
        T('hardness-soft', 'Softer materials: HRB, HV, HB', ['HRB', 'HV', 'HB', 'Approx. UTS MPa'],
          SOFT.map(([c, v, b]) => [String(c), String(v), String(b), uts(b)])),
        L('Hardness tests', [
          '<b>Rockwell C (HRC):</b> diamond cone, 150 kgf. Hardened steel, about 20–70 HRC.',
          '<b>Rockwell B (HRB):</b> 1/16″ ball, 100 kgf. Soft steel, brass, aluminium.',
          '<b>Brinell (HB):</b> 10 mm ball, 3000 kgf for steel. Castings and forgings; averages coarse structure.',
          '<b>Vickers (HV):</b> diamond pyramid. Any hardness; thin sections and case depth.',
          '<b>File test:</b> a new file skates on steel above about 58–60 HRC.'
        ]),
        T('heat-treat', 'Heat treatment of plain carbon steel', ['Process', 'Temperature', 'Cooling', 'Purpose'], [
          ['Annealing', '30–50 °C above upper critical (≈ 800–900 °C)', 'Slowly, in the furnace', 'Softest state; best machinability for medium and high carbon steel'],
          ['Normalising', '30–50 °C above upper critical (≈ 830–950 °C)', 'Still air', 'Refines grain, evens out structure after forging or welding'],
          ['Stress relieving', '550–650 °C', 'Slowly', 'Removes stress from welding or heavy roughing'],
          ['Hardening', '≈ 780–860 °C, by carbon content', 'Quench in water, brine, oil or air to suit the grade', 'Martensite: hard and brittle. Temper straight away'],
          ['Tempering', '150–650 °C', 'Air', 'Trades hardness for toughness'],
          ['Case hardening (carburising)', '880–950 °C in a carbon-rich medium', 'Quench, then temper at low temperature', 'Hard skin on a tough core; low-carbon steels'],
          ['Nitriding', '500–550 °C', 'Slowly; no quench', 'Very hard thin case with little distortion; nitriding steels'],
          ['Induction or flame hardening', 'Surface to hardening temperature', 'Quench', 'Local surface hardening of medium-carbon steels'],
          ['Aluminium solution and ageing (6061-T6)', '≈ 530 °C, then ≈ 160–175 °C', 'Water quench, then age 8–18 h', 'Precipitation hardening to T6']
        ], { stack: true }),
        T('tool-steels', 'Common tool steels (typical values)', ['Grade', 'Harden °C', 'Quench', 'Temper °C', 'Typical HRC'], [
          ['O1 (oil hardening)', '790–815', 'Oil', '175–260', '57–62'], ['A2 (air hardening)', '925–980', 'Air', '175–540', '57–62'],
          ['D2 (high carbon, high chromium)', '1000–1040', 'Air', '200–540', '54–61'], ['W1 (water hardening)', '760–815', 'Water or brine', '175–345', '58–64'],
          ['S7 (shock resisting)', '925–955', 'Air or oil', '200–315', '54–58'], ['H13 (hot work)', '995–1040', 'Air', '540–650', '40–53'],
          ['4140 / EN19 (alloy)', '830–870', 'Oil', '200–650', '≈ 28–54'], ['4340 / EN24 (alloy)', '830–850', 'Oil', '200–650', '≈ 30–54']
        ], { note: 'Follow the steel supplier’s data sheet: soak times, protective atmosphere and double tempering matter as much as temperature.' }),
        T('temper-colours', 'Temper colours on bright steel', ['Colour', '°C', '°F', 'Typical use'], [
          [{ sw: '#f0d58c', t: 'Light straw' }, '205', '400', 'Scrapers, scribers, lathe tools'],
          [{ sw: '#d9a74a', t: 'Dark straw' }, '240', '465', 'Taps, dies, punches, reamers'],
          [{ sw: '#a86a2c', t: 'Brown' }, '255', '490', 'Twist drills, wood chisels, shear blades'],
          [{ sw: '#7a3d79', t: 'Purple' }, '270', '520', 'Cold chisels, axes, press tools'],
          [{ sw: '#2c3f8f', t: 'Dark blue' }, '295', '565', 'Springs, screwdrivers, saws'],
          [{ sw: '#5c8fc8', t: 'Light blue' }, '315', '600', 'Springs needing extra toughness'],
          [{ sw: '#8a8f96', t: 'Grey' }, '330+', '625+', 'Beyond most tool tempering']
        ], { note: 'Oxide colours depend on time at temperature and the steel; treat them as a guide, not a measurement.' })
      ]
    },
    {
      id: 'gauges', title: 'Sheet metal & wire gauges', keywords: 'gauge gage sheet metal thickness swg awg b&s msg galvanised stainless aluminium wire bend allowance k factor',
      summary: 'Gauge numbers mean different thicknesses in different materials. Each cell shows inches, with millimetres beneath.',
      blocks: [
        T('gauge-table', 'Gauge thickness (in, with mm)', ['Gauge', 'Steel (MSG)', 'Galvanised steel', 'Stainless', 'Aluminium / copper (AWG, B&S)', 'SWG (British)'], gaugeRows,
          { note: 'AWG is also the American wire gauge for copper wire diameter. SWG is the British Imperial Standard Wire Gauge, used for both wire and sheet in the UK. When ordering, give the thickness in mm or inches, not just a gauge.' }),
        C('bend'),
        L('Bending notes', [
          'K-factor is where the neutral axis sits as a fraction of thickness: about 0.33 when the inside radius is under T, 0.40–0.45 for radius 1–3 × T, up to 0.50 for large radii.',
          'Minimum inside bend radius is roughly 1 × T for mild steel and 5052 aluminium, 1.5–2 × T for stainless, and 2–4 × T or more for 6061-T6.',
          'Bend across the rolling direction (grain) where possible to avoid cracking.',
          'Bend allowance BA = π/180 × angle × (R + K × T); bend deduction BD = 2 × (R + T) × tan(angle/2) − BA.'
        ])
      ]
    },
    {
      id: 'torque', title: 'Fastener torque guide', keywords: 'torque tightening bolt screw preload clamp load 8.8 10.9 12.9 grade 5 grade 8 a2-70 stainless n·m lbf·ft k factor nut factor',
      summary: 'Approximate starting values only. Use the joint designer’s or manufacturer’s figures where they exist.',
      blocks: [
        NOTE('<b>Approximate starting values.</b> Tables assume clean, plain-finish or lightly oiled steel threads, nut factor K = 0.20 and a preload of 75% of the proof load. Lubricated, plated or anti-seize threads need 20–40% less torque for the same preload. Never apply these to critical joints (cylinder heads, wheels, structures, lifting gear) without the specified value.'),
        C('torque'),
        T('torque-metric', 'Metric coarse bolts (N·m)', ['Thread', 'Stress area mm²', 'Class 8.8', 'Class 10.9', 'Class 12.9', 'A2-70 stainless'], torqueM,
          { note: 'Stainless fasteners gall easily: use anti-seize and reduce the torque to suit.' }),
        T('torque-unc', 'UNC bolts (lbf·ft)', ['Thread', 'Stress area in²', 'SAE Grade 2', 'SAE Grade 5', 'SAE Grade 8', 'Grade 5 in N·m'], torqueI(UNC)),
        T('torque-unf', 'UNF bolts (lbf·ft)', ['Thread', 'Stress area in²', 'SAE Grade 2', 'SAE Grade 5', 'SAE Grade 8', 'Grade 5 in N·m'], torqueI(UNF)),
        L('Thread engagement and good practice', [
          'Minimum length of thread engagement: about 1 × D in steel, 1.5 × D in cast iron and brass, 2 × D in aluminium (or use thread inserts).',
          'Tighten in stages and in a cross pattern on flanges and covers.',
          'Torque is a poor measure of preload: friction can vary it by ±25% or more. Use angle or tension methods where it matters.',
          'Do not reuse torque-to-yield bolts.',
          'Calibrate torque wrenches regularly and store click-type wrenches at their lowest setting.'
        ])
      ]
    }
  ];

})(window.WR);
