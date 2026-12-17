// Run by the Windows build on the data the installed app just downloaded from
// tarkov.dev: shows whether today's live data has anything the app can't use.
// Usage: node test/check-live-data.js <path to cache-regular.json>
const fs = require('fs');
const L = require('../src/logic.js');

const file = process.argv[2];
try {
  const cached = JSON.parse(fs.readFileSync(file, 'utf8'));
  const raw = cached.data || cached;
  const { data, dropped } = L.cleanGameData(raw);
  const needs = L.buildNeeds(data, L.normalizeProgress(null));
  const ok = Array.isArray(needs) && data.tasks.length > 0 && data.hideoutStations.length > 0;
  console.log('Hideout modules: ' + data.hideoutStations.map((st) => `${st.name} (${st.levels.length} levels)`).sort().join(', '));
  console.log(`Live data: ${data.tasks.length} quests, ${data.hideoutStations.length} hideout modules, ${needs.length} needed items, ${dropped} malformed entries skipped: ${ok ? 'OK' : 'PROBLEM'}`);
} catch (err) {
  console.log(`Live data check failed: ${err.message}`);
}
