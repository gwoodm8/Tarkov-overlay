// Run by the Windows build. Shows whether today's live tarkov.dev data has
// anything the app can't use.
//   node test/check-live-data.js <path to cache-regular.json>
//   node test/check-live-data.js --fetch pve     (downloads it here)
const fs = require('fs');
const L = require('../src/logic.js');

function report(label, raw) {
  const { data, dropped } = L.cleanGameData(raw);
  const needs = L.buildNeeds(data, L.normalizeProgress(null));
  const ok = Array.isArray(needs) && data.tasks.length > 0 && data.hideoutStations.length > 0;
  console.log(`${label} hideout modules: ` + data.hideoutStations.map((st) => `${st.name} (${st.levels.length} levels)`).sort().join(', '));
  console.log(`${label} live data: ${data.tasks.length} quests, ${data.hideoutStations.length} hideout modules, ${needs.length} needed items, ${dropped} malformed entries skipped: ${ok ? 'OK' : 'PROBLEM'}`);
}

(async () => {
  try {
    if (process.argv[2] === '--fetch') {
      const mode = process.argv[3] || 'regular';
      const { fetchFromJson } = require('../src/jsondata.js');
      let rawHideout = null;
      const data = await fetchFromJson(mode, (status, label, body) => {
        if (/hideout$/.test(label)) rawHideout = body;
      });
      report(mode.toUpperCase(), data);
      // Modules in the raw file that didn't make it into the app's list.
      if (rawHideout) {
        const raw = JSON.parse(rawHideout).data || {};
        const list = Object.values(raw.stations || raw);
        const kept = new Set(data.hideoutStations.map((s) => s.id));
        const lost = list.filter((s) => s && !kept.has(s.id));
        console.log(`${mode.toUpperCase()} raw file: ${list.length} modules; not shown: ` + (lost.map((s) => `${s.name || s.id} [levels: ${Array.isArray(s.levels) ? 'list' : typeof s.levels}]`).join(', ') || 'none'));
      }
    } else {
      const cached = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
      report('PVP', cached.data || cached);
    }
  } catch (err) {
    console.log(`Live data check failed: ${err.message}`);
  }
})();
