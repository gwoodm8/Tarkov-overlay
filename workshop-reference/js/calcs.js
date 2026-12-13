/*
 * Workshop Reference: calculators.
 * Each calculator has a title, an HTML form and an init(root) function that
 * wires it up. Sections include one with { t: 'calc', name: '<key>' }.
 */
window.WR = window.WR || {};
(function (WR) {
  'use strict';
  const { IN } = WR.util;
  const PI = Math.PI, RAD = PI / 180;

  /* ---------- helpers ---------- */
  // Accepts 12, 12.5, 12,5, 1/4, 1-1/4, 1 1/4
  function parseNum(s) {
    s = String(s).trim().replace(',', '.');
    if (!s) return NaN;
    let m = s.match(/^(\d+)[\s-]+(\d+)\/(\d+)$/);
    if (m) return +m[1] + m[2] / m[3];
    m = s.match(/^(-?\d*\.?\d+)\/(\d*\.?\d+)$/);
    if (m) return m[1] / m[2];
    const v = Number(s);
    return Number.isFinite(v) ? v : NaN;
  }
  function fmt(x, sig = 6) {
    if (!Number.isFinite(x)) return '—';
    if (x === 0) return '0';
    const a = Math.abs(x);
    if (a >= 1e9 || a < 1e-5) return x.toExponential(4).replace('e', ' × 10^');
    return (+x.toPrecision(sig)).toLocaleString('en-GB', { maximumFractionDigits: 8 });
  }
  const fx = (x, d) => (Number.isFinite(x) ? x.toFixed(d) : '—');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const field = (label, name, val = '', hint = '') =>
    `<label class="f"><span>${label}</span><input name="${name}" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="${val}"${hint ? ` placeholder="${hint}"` : ''}></label>`;
  const select = (label, name, opts, val) =>
    `<label class="f"><span>${label}</span><select name="${name}">${opts.map(o => {
      const [v, t] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(t)}</option>`;
    }).join('')}</select></label>`;
  const out = '<div class="out" aria-live="polite"></div>';
  const row = (label, value, big) => `<div${big ? ' class="big"' : ''}><span>${label}</span><b>${value}</b></div>`;
  const get = (root, n) => root.querySelector(`[name="${n}"]`);
  const val = (root, n) => parseNum(get(root, n).value);
  const live = (root, fn) => { root.addEventListener('input', fn); root.addEventListener('change', fn); fn(); };
  const show = (root, html) => { root.querySelector('.out').innerHTML = html; };
  const hint = msg => `<p class="hint">${msg}</p>`;

  const C = {};

  /* ---------- unit converter ---------- */
  const tempToK = { C: v => v + 273.15, F: v => (v - 32) * 5 / 9 + 273.15, K: v => v, R: v => v * 5 / 9 };
  const tempFromK = { C: k => k - 273.15, F: k => (k - 273.15) * 9 / 5 + 32, K: k => k, R: k => k * 9 / 5 };
  function convert(cat, v, from, to) {
    const U = WR.units[cat];
    if (cat === 'Temperature') return tempFromK[U[to]](tempToK[U[from]](v));
    return v * U[from] / U[to];
  }
  WR.convert = convert;
  C.convert = {
    title: 'Unit converter',
    html: `<div class="fields">
      ${select('Quantity', 'cat', Object.keys(WR.units), 'Length')}
      ${field('Value', 'v', '1')}
      ${select('From', 'from', [])}
      <button type="button" class="btn swap" aria-label="Swap units">⇄</button>
      ${select('To', 'to', [])}
    </div>${out}<details class="all"><summary>Show in every unit</summary><div class="alllist"></div></details>`,
    init(root) {
      const defaults = { Length: ['mm', 'in'], Area: ['mm²', 'in²'], Volume: ['litre', 'US gallon'], Mass: ['kg', 'lb'], Force: ['N', 'lbf'],
        Pressure: ['bar', 'psi'], Torque: ['N·m', 'lbf·ft'], 'Speed / feed': ['m/min', 'ft/min (SFM)'], Power: ['kW', 'hp (mechanical)'],
        Energy: ['kWh', 'J'], Angle: ['degree (°)', 'radian'], Density: ['g/cm³', 'lb/in³'], Temperature: ['°C', '°F'] };
      const fill = () => {
        const cat = get(root, 'cat').value, keys = Object.keys(WR.units[cat]);
        const opts = keys.map(k => `<option>${esc(k)}</option>`).join('');
        get(root, 'from').innerHTML = opts; get(root, 'to').innerHTML = opts;
        const d = defaults[cat] || keys;
        get(root, 'from').value = d[0]; get(root, 'to').value = d[1] || keys[1];
      };
      fill();
      get(root, 'cat').addEventListener('change', fill);
      root.querySelector('.swap').addEventListener('click', () => {
        const a = get(root, 'from'), b = get(root, 'to'); [a.value, b.value] = [b.value, a.value]; calc();
      });
      const calc = () => {
        const cat = get(root, 'cat').value, v = val(root, 'v'), from = get(root, 'from').value, to = get(root, 'to').value;
        if (!Number.isFinite(v)) { show(root, hint('Enter a number. Fractions such as 3/8 or 1-1/4 work too.')); return; }
        show(root, row(`${fmt(v)} ${esc(from)} =`, `${fmt(convert(cat, v, from, to))} ${esc(to)}`, true));
        root.querySelector('.alllist').innerHTML = Object.keys(WR.units[cat])
          .map(u => row(esc(u), fmt(convert(cat, v, from, u)))).join('');
      };
      live(root, calc);
    }
  };

  /* ---------- RPM & feed ---------- */
  C.rpm = {
    title: 'Spindle speed and feed rate',
    html: `<div class="fields">
      ${select('Units', 'sys', [['m', 'Metric (m/min, mm)'], ['i', 'Inch (SFM, in)']], 'm')}
      ${select('Material preset', 'mat', [['', 'Custom'], ...WR.speeds.map((s, i) => [i, s.m])], '')}
      ${select('Tool', 'tool', [['hss', 'HSS'], ['carb', 'Carbide']], 'carb')}
      ${field('<span class="u-vc">Surface speed Vc (m/min)</span>', 'vc', '100')}
      ${field('<span class="u-d">Tool or work Ø (mm)</span>', 'd', '10')}
      ${field('Teeth (milling)', 'z', '4', 'blank for turning / drilling')}
      ${field('<span class="u-fz">Feed per tooth or per rev (mm)</span>', 'fz', '0.05')}
    </div>${out}`,
    init(root) {
      let sys = 'm';
      const setLabels = () => {
        const m = sys === 'm';
        root.querySelector('.u-vc').textContent = m ? 'Surface speed Vc (m/min)' : 'Surface speed (SFM)';
        root.querySelector('.u-d').textContent = m ? 'Tool or work Ø (mm)' : 'Tool or work Ø (in)';
        root.querySelector('.u-fz').textContent = m ? 'Feed per tooth or per rev (mm)' : 'Feed per tooth or per rev (in)';
      };
      const preset = () => {
        const i = get(root, 'mat').value; if (i === '') return;
        const s = WR.speeds[+i], r = s[get(root, 'tool').value], mid = (r[0] + r[1]) / 2;
        get(root, 'vc').value = sys === 'm' ? Math.round(mid) : Math.round(mid * 3.2808 / 5) * 5;
      };
      get(root, 'mat').addEventListener('change', preset);
      get(root, 'tool').addEventListener('change', preset);
      get(root, 'sys').addEventListener('change', () => {
        const to = get(root, 'sys').value; if (to === sys) return;
        const k = to === 'i' ? 1 / IN : IN, vk = to === 'i' ? 3.2808 : 1 / 3.2808;
        const conv = (n, factor, dp) => { const v = val(root, n); if (Number.isFinite(v)) get(root, n).value = +(v * factor).toFixed(dp); };
        conv('vc', vk, 0); conv('d', k, 4); conv('fz', k, 4);
        sys = to; setLabels();
      });
      live(root, () => {
        const vc = val(root, 'vc'), d = val(root, 'd'), z = val(root, 'z'), fz = val(root, 'fz'), m = sys === 'm';
        if (!(vc > 0 && d > 0)) { show(root, hint('Enter a surface speed and a diameter.')); return; }
        const n = m ? 1000 * vc / (PI * d) : 12 * vc / (PI * d);
        let h = row('Spindle speed', `${Math.round(n).toLocaleString('en-GB')} rpm`, true);
        if (fz > 0) {
          const teeth = z > 0 ? z : 1, vf = n * teeth * fz;
          h += row(z > 0 ? 'Table feed' : 'Feed rate', m ? `${fmt(vf, 4)} mm/min` : `${fmt(vf, 4)} in/min`, true);
          h += row('Feed per rev', m ? `${fmt(teeth * fz, 4)} mm/rev` : `${fmt(teeth * fz, 4)} in/rev`);
        }
        const i = get(root, 'mat').value;
        if (i !== '') { const s = WR.speeds[+i]; if (s.note) h += hint(esc(s.note)); }
        show(root, h);
      });
    }
  };

  /* ---------- drill speed & feed ---------- */
  C.drillspeed = {
    title: 'Drill speed and feed',
    html: `<div class="fields">
      ${field('Drill Ø', 'd', '8.5', 'e.g. 8.5, 0.257, 17/64')}
      ${select('Units', 'u', [['mm', 'mm'], ['in', 'inch']], 'mm')}
      ${select('Material', 'mat', WR.drillSpeeds.map((s, i) => [i, s.m]), 5)}
      ${select('Drill type', 'tool', [['hss', 'HSS'], ['co', 'Cobalt HSS (HSS-Co)'], ['carb', 'Solid carbide']], 'hss')}
      ${field('Hole depth', 'depth', '20', 'optional')}
      ${field('Spindle max rpm', 'max', '', 'optional')}
    </div>${out}`,
    init(root) {
      // Switching units converts the diameter and depth already entered
      let unit = 'mm';
      get(root, 'u').addEventListener('change', () => {
        const to = get(root, 'u').value; if (to === unit) return;
        const k = to === 'in' ? 1 / IN : IN;
        for (const n of ['d', 'depth']) { const v = val(root, n); if (Number.isFinite(v)) get(root, n).value = +(v * k).toFixed(to === 'in' ? 4 : 2); }
        unit = to;
      });
      live(root, () => {
        const inch = get(root, 'u').value === 'in', k = inch ? IN : 1;
        const D = val(root, 'd') * k; // mm
        if (!(D > 0 && D <= 80)) { show(root, hint('Enter a drill diameter (up to 80 mm or about 3 in).')); return; }
        const s = WR.drillSpeeds[+get(root, 'mat').value], tool = get(root, 'tool').value;
        const depth = val(root, 'depth') * k, ratio = depth > 0 ? depth / D : 0;
        const [, sf, ff, advice] = WR.drillDepth.find(r => ratio <= r[0]);

        // Surface speed range, reduced for deep holes
        const vr = (tool === 'carb' ? s.carb : s.hss.map(v => v * (tool === 'co' ? 1.2 : 1))).map(v => v * sf);
        const nr = vr.map(v => 1000 * v / (PI * D));
        // Feed per rev: about 1.2–2% of Ø in plain steel, scaled by material, drill type and depth
        const fr = [0.012 * D, 0.02 * D].map(x => Math.max(0.005, Math.min(x, 0.45) * s.ff * (tool === 'carb' ? 1.2 : 1) * ff));
        let n = (nr[0] + nr[1]) / 2;
        const max = val(root, 'max'), capped = max > 0 && n > max;
        if (capped) n = max;
        const f = (fr[0] + fr[1]) / 2, vf = n * f, vc = PI * D * n / 1000;

        const L = inch ? (x, dp = 4) => `${(x / IN).toFixed(dp)} in` : (x, dp = 2) => `${fmt(+x.toFixed(dp))} mm`;
        const rpm = x => Math.round(x).toLocaleString('en-GB');
        let h = row('Spindle speed', `${rpm(n)} rpm <small>range ${rpm(nr[0])}–${rpm(nr[1])} rpm</small>`, true) +
          row('Feed rate', inch ? `${fmt(vf / IN, 3)} in/min <small>${fmt(vf, 3)} mm/min</small>` : `${fmt(vf, 3)} mm/min <small>${fmt(vf / IN, 3)} in/min</small>`, true) +
          row('Feed per rev', inch ? `${(f / IN).toFixed(4)} in/rev <small>range ${(fr[0] / IN).toFixed(4)}–${(fr[1] / IN).toFixed(4)}</small>`
            : `${f.toFixed(3)} mm/rev <small>range ${fr[0].toFixed(3)}–${fr[1].toFixed(3)}</small>`) +
          row('Surface speed', `${fmt(vc, 3)} m/min <small>${Math.round(vc * 3.2808)} SFM</small>`);
        const pk = D * s.pk;
        if (depth > 0) {
          const t = (depth + 0.3 * D + 1) / vf * 60; // + 118° point length and 1 mm approach
          h += row('Depth', `${fmt(ratio, 2)} × D`) +
            row('Drilling time per hole', t < 90 ? `${fmt(t, 2)} s` : `${fmt(t / 60, 2)} min`);
          if (ratio > 3) h += row('Peck depth', L(pk));
        }
        // Suggested canned cycle, in the units the user chose
        if (depth > 0) {
          const z = inch ? (depth / IN).toFixed(4) : fmt(+depth.toFixed(2)), r = inch ? '0.1' : '2.';
          const fv = inch ? (vf / IN).toFixed(2) : Math.round(vf);
          const cyc = ratio > 3 ? `G98 G83 Z-${z} R${r} Q${inch ? (pk / IN).toFixed(3) : fmt(+pk.toFixed(1))} F${fv}` : `G98 G81 Z-${z} R${r} F${fv}`;
          h += `<pre class="gline"><code>S${Math.round(n)} M03\n${cyc}</code></pre>`;
        }
        const notes = [];
        if (ratio > 3) notes.push(`${advice}. Speed and feed are reduced to ${Math.round(sf * 100)}% and ${Math.round(ff * 100)}% for this depth.`);
        if (capped) notes.push('Spindle speed is capped at your machine’s maximum; the feed per rev is kept, so the feed rate drops with it.');
        if (D < 3) notes.push('Small drills break easily: peck often and feed gently by hand on manual machines.');
        if (D > 13 && tool !== 'carb') notes.push('Above about 13 mm (1/2″), drill a pilot hole slightly larger than the web of the big drill first.');
        if (tool === 'carb') notes.push('Solid carbide needs a rigid machine and runout under 0.02 mm. Not for hand drills or worn drill presses.');
        if (s.note) notes.push(esc(s.note));
        h += notes.map(hint).join('');
        h += hint('Starting values: adjust by chip shape, sound and drill wear. Always check the drill maker’s data.');
        show(root, h);
      });
    }
  };

  /* ---------- nearest drill ---------- */
  C.drillfind = {
    title: 'Nearest drill finder',
    html: `<div class="fields">
      ${field('Size', 'v', '6.5', 'e.g. 6.5, 0.257, 17/64')}
      ${select('Units', 'u', [['mm', 'mm'], ['in', 'inch']], 'mm')}
      ${select('Series', 's', [['', 'All series'], ['Metric', 'Metric'], ['Fractional', 'Fractional'], ['Number', 'Number'], ['Letter', 'Letter'], ['Fractional,Number,Letter', 'All inch']], '')}
    </div>${out}`,
    init(root) {
      live(root, () => {
        const v = val(root, 'v'); if (!(v > 0)) { show(root, hint('Enter a diameter.')); return; }
        const inch = get(root, 'u').value === 'mm' ? v / IN : v, s = get(root, 's').value;
        const list = WR.drills.filter(d => !s || s.split(',').includes(d.series))
          .map(d => ({ d, e: d.inch - inch })).sort((a, b) => Math.abs(a.e) - Math.abs(b.e)).slice(0, 8);
        if (!list.length) { show(root, hint('No drills in that series.')); return; }
        const b = list[0].d;
        show(root, row('Closest', `${esc(b.name)} <small>${b.series}</small>`, true) +
          `<div class="tw"><table><thead><tr><th>Drill</th><th>Series</th><th>Inch</th><th>mm</th><th>Difference</th></tr></thead><tbody>${
            list.map(({ d, e }) => `<tr><td>${esc(d.name)}</td><td>${d.series}</td><td class="n">${d.inch.toFixed(4)}</td><td class="n">${(d.inch * IN).toFixed(3)}</td><td class="n">${e >= 0 ? '+' : '−'}${Math.abs(e * IN).toFixed(3)} mm</td></tr>`).join('')
          }</tbody></table></div>`);
      });
    }
  };

  /* ---------- tap drill ---------- */
  C.tapdrill = {
    title: 'Tap drill for any thread percentage',
    html: `<div class="fields">
      ${select('Thread system', 'sys', [['m', 'Metric (pitch in mm)'], ['i', 'Inch (TPI)']], 'm')}
      ${field('<span class="u-d">Major Ø (mm)</span>', 'd', '10')}
      ${field('<span class="u-p">Pitch (mm)</span>', 'p', '1.5')}
      ${field('Thread engagement %', 'pct', '75')}
    </div>${out}`,
    init(root) {
      get(root, 'sys').addEventListener('change', () => {
        const m = get(root, 'sys').value === 'm';
        root.querySelector('.u-d').textContent = m ? 'Major Ø (mm)' : 'Major Ø (in)';
        root.querySelector('.u-p').textContent = m ? 'Pitch (mm)' : 'Threads per inch';
        get(root, 'd').value = m ? '10' : '1/4'; get(root, 'p').value = m ? '1.5' : '20';
      });
      live(root, () => {
        const m = get(root, 'sys').value === 'm', D = val(root, 'd'), p0 = val(root, 'p'), pct = val(root, 'pct');
        if (!(D > 0 && p0 > 0 && pct > 0)) { show(root, hint('Enter diameter, pitch and percentage.')); return; }
        const Dmm = m ? D : D * IN, P = m ? p0 : IN / p0;
        const drill = Dmm - 0.01299 * pct * P;
        const minor = Dmm - 1.082532 * P;
        const pctOf = dmm => (Dmm - dmm) / (0.01299 * P);
        const near = WR.drills.map(d => ({ d, mm: d.inch * IN })).sort((a, b) => Math.abs(a.mm - drill) - Math.abs(b.mm - drill)).slice(0, 4);
        let h = row('Tap drill', `${drill.toFixed(3)} mm <small>${(drill / IN).toFixed(4)}″</small>`, true) +
          row('Basic minor Ø (internal)', `${minor.toFixed(3)} mm`) +
          `<div class="tw"><table><thead><tr><th>Nearest drill</th><th>mm</th><th>Thread %</th></tr></thead><tbody>${
            near.map(({ d, mm }) => `<tr><td>${esc(d.name)}</td><td class="n">${mm.toFixed(3)}</td><td class="n">${Math.round(pctOf(mm))}%</td></tr>`).join('')
          }</tbody></table></div>`;
        if (pct > 85) h += hint('Above about 85% adds little strength but greatly raises tapping torque and tap breakage.');
        if (pct < 55) h += hint('Below about 55% the thread may strip; acceptable only in very tough materials or thin sheet.');
        show(root, h);
      });
    }
  };

  /* ---------- right triangle ---------- */
  C.triangle = {
    title: 'Right-triangle solver',
    html: `<p class="hint">Fill in any two values (at least one side). Angle A is opposite side a.</p>
    <div class="tri-wrap"><svg viewBox="0 0 220 130" class="tri" aria-hidden="true">
      <path d="M20 110 H200 V20 Z" fill="none" stroke="currentColor" stroke-width="2"/>
      <path d="M188 110 V98 H200" fill="none" stroke="currentColor"/>
      <text x="105" y="126" text-anchor="middle">b (adjacent)</text>
      <text x="206" y="70">a</text>
      <text x="95" y="56" text-anchor="end">c (hyp.)</text>
      <text x="46" y="104" class="acc">A</text>
      <text x="186" y="36" class="acc">B</text>
    </svg>
    <div class="fields">
      ${field('Side a (opposite)', 'a')}
      ${field('Side b (adjacent)', 'b')}
      ${field('Hypotenuse c', 'c')}
      ${field('Angle A (degrees)', 'A')}
    </div></div>
    <button type="button" class="btn clear">Clear</button>${out}`,
    init(root) {
      root.querySelector('.clear').addEventListener('click', () => {
        ['a', 'b', 'c', 'A'].forEach(n => { get(root, n).value = ''; }); show(root, hint('Enter two values.'));
      });
      live(root, () => {
        let a = val(root, 'a'), b = val(root, 'b'), c = val(root, 'c'), A = val(root, 'A');
        const has = x => Number.isFinite(x) && x > 0;
        const n = [a, b, c, A].filter(has).length;
        if (n !== 2) { show(root, hint(n < 2 ? 'Enter two values.' : 'Enter only two values; clear the others.')); return; }
        let ar;
        if (has(a) && has(b)) { c = Math.hypot(a, b); ar = Math.atan2(a, b); }
        else if (has(a) && has(c)) { if (a >= c) return show(root, hint('The hypotenuse must be the longest side.')); b = Math.sqrt(c * c - a * a); ar = Math.asin(a / c); }
        else if (has(b) && has(c)) { if (b >= c) return show(root, hint('The hypotenuse must be the longest side.')); a = Math.sqrt(c * c - b * b); ar = Math.acos(b / c); }
        else if (has(A)) {
          if (A >= 90) return show(root, hint('Angle A must be under 90°.'));
          ar = A * RAD;
          if (has(a)) { b = a / Math.tan(ar); c = a / Math.sin(ar); }
          else if (has(b)) { a = b * Math.tan(ar); c = b / Math.cos(ar); }
          else { a = c * Math.sin(ar); b = c * Math.cos(ar); }
        }
        const Ad = ar / RAD;
        show(root, row('Side a', fmt(a)) + row('Side b', fmt(b)) + row('Hypotenuse c', fmt(c)) +
          row('Angle A', `${fmt(Ad, 6)}° <small>${WR.util.dms(Ad)}</small>`) + row('Angle B', `${fmt(90 - Ad, 6)}° <small>${WR.util.dms(90 - Ad)}</small>`) +
          row('Area', fmt(a * b / 2)));
      });
    }
  };

  /* ---------- bolt circle ---------- */
  C.boltcircle = {
    title: 'Bolt-hole circle (PCD) coordinates',
    html: `<div class="fields">
      ${field('Pitch circle Ø', 'pcd', '100')}
      ${field('Number of holes', 'n', '6')}
      ${field('First hole angle (° from +X)', 'a0', '0')}
      ${field('Centre X', 'cx', '0')}
      ${field('Centre Y', 'cy', '0')}
    </div>${out}`,
    init(root) {
      live(root, () => {
        const pcd = val(root, 'pcd'), n = Math.round(val(root, 'n')), a0 = val(root, 'a0') || 0, cx = val(root, 'cx') || 0, cy = val(root, 'cy') || 0;
        if (!(pcd > 0 && n >= 2 && n <= 72)) { show(root, hint('Enter a diameter and 2–72 holes.')); return; }
        const r = pcd / 2, rows = [];
        for (let i = 0; i < n; i++) {
          const t = (a0 + 360 * i / n) * RAD;
          rows.push(`<tr><td>${i + 1}</td><td class="n">${fmt(a0 + 360 * i / n, 6)}°</td><td class="n">${(cx + r * Math.cos(t)).toFixed(3)}</td><td class="n">${(cy + r * Math.sin(t)).toFixed(3)}</td></tr>`);
        }
        show(root, row('Spacing between holes (chord)', (pcd * Math.sin(PI / n)).toFixed(3)) +
          `<div class="tw"><table><thead><tr><th>Hole</th><th>Angle</th><th>X</th><th>Y</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`);
      });
    }
  };

  /* ---------- sine bar ---------- */
  C.sinebar = {
    title: 'Sine bar',
    html: `<div class="fields">
      ${field('Sine bar length (roller centres)', 'L', '100', '100, 200, 5, 10')}
      ${field('Angle (degrees)', 'ang', '15')}
      ${field('or: gauge block height', 'h', '', 'to find the angle')}
    </div>${out}`,
    init(root) {
      live(root, () => {
        const L = val(root, 'L'), ang = val(root, 'ang'), h = val(root, 'h');
        if (!(L > 0)) { show(root, hint('Enter the sine bar length.')); return; }
        let s = '';
        if (Number.isFinite(ang) && ang > 0 && ang < 90) s += row(`Gauge stack for ${fmt(ang)}°`, (L * Math.sin(ang * RAD)).toFixed(4), true);
        if (h > 0 && h < L) { const a = Math.asin(h / L) / RAD; s += row(`Angle for ${fmt(h)} stack`, `${a.toFixed(4)}° <small>${WR.util.dms(a)}</small>`, true); }
        show(root, s || hint('Enter an angle under 90°, or a height less than the bar length.'));
      });
    }
  };

  /* ---------- weight ---------- */
  const SHAPES = {
    round: { name: 'Round bar', dims: ['Diameter'], area: ([d]) => PI * d * d / 4 },
    square: { name: 'Square bar', dims: ['Side'], area: ([a]) => a * a },
    hex: { name: 'Hexagon bar', dims: ['Across flats'], area: ([s]) => 0.8660254 * s * s },
    flat: { name: 'Flat bar or plate', dims: ['Width', 'Thickness'], area: ([w, t]) => w * t },
    tube: { name: 'Round tube', dims: ['Outside Ø', 'Wall thickness'], area: ([d, t]) => (t * 2 < d ? PI / 4 * (d * d - (d - 2 * t) ** 2) : NaN) },
    rtube: { name: 'Square or rectangular tube', dims: ['Width', 'Height', 'Wall thickness'], area: ([w, h, t]) => (t * 2 < Math.min(w, h) ? w * h - (w - 2 * t) * (h - 2 * t) : NaN) }
  };
  C.weight = {
    title: 'Weight calculator',
    html: `<div class="fields">
      ${select('Material', 'mat', WR.materials.map(([m, d], i) => [i, `${m} (${d})`]), 11)}
      ${select('Shape', 'shape', Object.entries(SHAPES).map(([k, s]) => [k, s.name]), 'round')}
      ${select('Units', 'u', [['mm', 'mm'], ['in', 'inch']], 'mm')}
      <label class="f d0"><span>Diameter</span><input name="d0" type="text" inputmode="decimal" value="50"></label>
      <label class="f d1"><span>—</span><input name="d1" type="text" inputmode="decimal" value="5"></label>
      <label class="f d2"><span>—</span><input name="d2" type="text" inputmode="decimal" value="3"></label>
      ${field('Length', 'len', '1000')}
      ${field('Quantity', 'q', '1')}
    </div>${out}`,
    init(root) {
      const setDims = () => {
        const s = SHAPES[get(root, 'shape').value];
        [0, 1, 2].forEach(i => {
          const lab = root.querySelector('.d' + i);
          lab.hidden = i >= s.dims.length;
          if (i < s.dims.length) lab.querySelector('span').textContent = s.dims[i];
        });
      };
      get(root, 'shape').addEventListener('change', setDims);
      setDims();
      live(root, () => {
        const s = SHAPES[get(root, 'shape').value], k = get(root, 'u').value === 'in' ? IN : 1;
        const dims = s.dims.map((_, i) => val(root, 'd' + i) * k), len = val(root, 'len') * k, q = val(root, 'q') || 1;
        const rho = WR.materials[+get(root, 'mat').value][1];
        const area = s.area(dims); // mm²
        if (!(area > 0 && len > 0)) { show(root, hint('Enter the dimensions and length.')); return; }
        const kg = area * len * rho / 1e6 * q, kgm = area * rho / 1000;
        show(root, row(`Total weight${q > 1 ? ` (${q} off)` : ''}`, `${fmt(kg, 4)} kg <small>${fmt(kg / 0.45359237, 4)} lb</small>`, true) +
          row('Per metre', `${fmt(kgm, 4)} kg/m`) + row('Per foot', `${fmt(kgm * 0.3048 / 0.45359237, 4)} lb/ft`) +
          row('Cross-section', `${fmt(area, 5)} mm²`));
      });
    }
  };

  /* ---------- taper ---------- */
  C.taper = {
    title: 'Taper calculator',
    html: `<div class="fields">
      ${field('Large Ø D', 'D', '20')}
      ${field('Small Ø d', 'd', '18')}
      ${field('Taper length', 'L', '40')}
      ${field('Total work length (for set-over)', 'W', '', 'optional')}
    </div><p class="hint">Use any one unit for all lengths.</p>${out}`,
    init(root) {
      live(root, () => {
        const D = val(root, 'D'), d = val(root, 'd'), L = val(root, 'L'), W = val(root, 'W');
        if (!(D > 0 && d >= 0 && L > 0 && D > d)) { show(root, hint('Enter D larger than d, and the length.')); return; }
        const t = (D - d) / L, half = Math.atan(t / 2) / RAD;
        let h = row('Included angle', `${half * 2 >= 0.01 ? (half * 2).toFixed(4) : fmt(half * 2)}° <small>${WR.util.dms(half * 2)}</small>`, true) +
          row('Half angle (compound setting)', `${half.toFixed(4)}° <small>${WR.util.dms(half)}</small>`, true) +
          row('Ratio', `1 : ${fmt(1 / t, 5)}`) + row('Taper per unit length', fmt(t, 5)) + row('Taper per foot (if inches)', fmt(t * 12, 5));
        if (W > 0) h += row('Tailstock set-over', fmt((D - d) / 2 * W / L, 5));
        show(root, h);
      });
    }
  };

  /* ---------- bend allowance ---------- */
  C.bend = {
    title: 'Bend allowance',
    html: `<div class="fields">
      ${field('Thickness T', 't', '2')}
      ${field('Inside radius R', 'r', '2')}
      ${field('Bend angle (°)', 'a', '90')}
      ${field('K-factor', 'k', '0.42')}
    </div><p class="hint">Use any one unit. The bend angle is the angle bent through (90 for a right-angle bend).</p>${out}`,
    init(root) {
      live(root, () => {
        const t = val(root, 't'), r = val(root, 'r'), a = val(root, 'a'), k = val(root, 'k');
        if (!(t > 0 && r >= 0 && a > 0 && a < 180 && k >= 0 && k <= 0.5)) { show(root, hint('Enter thickness, radius, angle (0–180) and K (0–0.5).')); return; }
        const ba = PI / 180 * a * (r + k * t), ossb = (r + t) * Math.tan(a * RAD / 2), bd = 2 * ossb - ba;
        show(root, row('Bend allowance BA', fmt(ba, 5), true) + row('Bend deduction BD', fmt(bd, 5), true) +
          row('Outside setback', fmt(ossb, 5)) + hint('Flat length = sum of outside flange lengths − BD for each bend.'));
      });
    }
  };

  /* ---------- torque ---------- */
  C.torque = {
    title: 'Bolt torque estimate',
    html: `<div class="fields">
      ${select('Thread', 'th', [
        ...WR.metricCoarse.filter(t => t.d >= 3 && t.d <= 36).map(t => [`m:${t.d}:${t.p}`, `M${t.d} × ${t.p}`]),
        ...WR.unified.UNC.filter(t => t[1] >= .25).map(t => [`i:${t[1]}:${t[2]}`, `${t[0]}-${t[2]} UNC`]),
        ...WR.unified.UNF.filter(t => t[1] >= .25).map(t => [`i:${t[1]}:${t[2]}`, `${t[0]}-${t[2]} UNF`])
      ], 'm:10:1.5')}
      ${select('Strength class', 'cls', WR.classes.map(c => c[0]), 'ISO 8.8')}
      ${select('Thread condition (nut factor K)', 'k', [['0.20', 'Plain or black oxide, as received (0.20)'], ['0.18', 'Zinc plated, dry (0.18)'], ['0.15', 'Lightly oiled (0.15)'], ['0.12', 'Anti-seize or moly paste (0.12)']], '0.20')}
      ${field('Preload, % of proof load', 'pct', '75')}
    </div>${out}`,
    init(root) {
      live(root, () => {
        const [sys, a, b] = get(root, 'th').value.split(':'), K = +get(root, 'k').value, pct = val(root, 'pct');
        let dmm, As;
        if (sys === 'm') { const d = +a, p = +b; dmm = d; const d2 = d - 0.649519 * p, d3 = d - 1.226869 * p; As = PI / 4 * ((d2 + d3) / 2) ** 2; }
        else { const D = +a, n = +b; dmm = D * IN; As = WR.unified.unAs(D, n) * 645.16; }
        const sp = WR.proof(get(root, 'cls').value, dmm);
        if (!(pct > 0 && pct <= 100)) { show(root, hint('Enter a preload between 1 and 100%.')); return; }
        const F = sp * As * pct / 100, T = K * F * dmm / 1000;
        show(root, row('Tightening torque', `${fmt(T, 3)} N·m <small>${fmt(T / 1.3558179, 3)} lbf·ft · ${fmt(T / 0.112984829, 3)} lbf·in</small>`, true) +
          row('Preload (clamp force)', `${fmt(F / 1000, 3)} kN <small>${fmt(F / 4.4482216, 3)} lbf</small>`) +
          row('Stress area', `${fmt(As, 4)} mm²`) + row('Proof strength used', `${sp} MPa`) +
          hint('T = K × F × d. An estimate: friction varies widely, so verify against the manufacturer’s figure.'));
      });
    }
  };

  WR.calcs = C;
  WR.util.parseNum = parseNum;
})(window.WR);
