// VV-VERSION 1.15
// Updates the Discover tables (best-selling cars, bikes, electric scooters, launches, insurers) by asking Google's AI with web search,
// then checking every answer before it is accepted. Runs inside the feed workflow. Needs the secret GEMINI_API_KEY (a Google AI Studio
// key whose project has billing linked: web-search answers are not part of the plain free key). Without a key it does nothing.
// A failed or doubtful answer never replaces a table: the previous table stays, with its own date.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), feedDir = path.join(root, 'feed');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const label = (y, m) => MON[m] + ' ' + y;                                   // m is 0-11
const parseLabel = s => { const m = /^([A-Za-z]{3})[a-z]* (\d{4})$/.exec(String(s || '').trim()); if (!m) return null; const i = MON.findIndex(x => x.toLowerCase() === m[1].toLowerCase()); return i < 0 ? null : +m[2] * 12 + i; };
const monthsBack = (now, n) => { const t = now.getUTCFullYear() * 12 + now.getUTCMonth() - n; return [Math.floor(t / 12), t % 12]; };
const fmt = n => Number(n).toLocaleString('en-IN');
const clean = (s, n) => String(s == null ? '' : s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 80);
const num = v => { const n = Number(String(v).replace(/[,\s]/g, '')); return isFinite(n) ? n : NaN; };
const httpsUrl = u => { try { const x = new URL(String(u)); return x.protocol === 'https:' ? x.href : ''; } catch (e) { return ''; } };

// Plausible ranges: an answer outside them is treated as a mistake, not published.
const RULES = {
  cars: { min: 6, max: 10, top: [5000, 60000], tag: 'Best sellers', what: 'India PASSENGER VEHICLE (cars and SUVs) model-wise sales ranking, wholesale or dispatch numbers' },
  bikes: { min: 6, max: 10, top: [50000, 700000], what: 'India TWO-WHEELER motorcycle model-wise sales ranking, wholesale or dispatch numbers' },
  ev: { min: 5, max: 10, top: [2000, 60000], what: 'India ELECTRIC TWO-WHEELER model-wise sales or registrations ranking' }
};
const PROVIDERS_PUBLIC = /new india|united india|national insurance|oriental/i;

function prompt(section, monthLabel, now) {
  const [y, m] = [monthLabel.split(' ')[1], FULL[MON.findIndex(x => x === monthLabel.slice(0, 3))]];
  const head = 'Today is ' + now.toISOString().slice(0, 10) + '. Use Google Search. Return ONLY one JSON object, no commentary and no markdown. Use only figures that are printed in a source you found: never estimate, round, add up or invent. ';
  const src = '"sources":[{"label":"Site: article title","url":"https://..."}]';
  if (section === 'launch') return head + 'Find cars that are announced or expected to launch in India in ' + m + ' ' + y + ' from reputable Indian auto news sites. JSON: {"month":"' + monthLabel + '","items":[{"name":"Brand Model","electric":true,"segment":"Luxury|Economy|SUV|Other","date":"expected date as printed, e.g. 12 Dec or Mid-Dec","price":"expected price as printed, e.g. Rs 10 to 12 lakh, or TBA"}],' + src + '} with up to 8 items. If nothing is announced yet return an empty items list.';
  if (section === 'ins') return head + 'Find the latest published motor insurance claim settlement ratios in India for individual insurers (IRDAI data or reputable summaries). JSON: {"month":"FY2024-25","items":[{"name":"Insurer","kind":"Private|Public","ratio":99.98}],' + src + '} with 5 to 8 insurers, highest first, and the financial year in "month" exactly as printed (format FY2024-25).';
  const r = RULES[section];
  const extra = section === 'bikes' ? ' Add "type":"Commuter|Sport|Classic|Offroad" to each item.' : section === 'ev' ? ' Also include up to 5 best-selling PETROL scooters of the same month as items with "electric":false; electric ones have "electric":true.' : '';
  return head + 'Find the published ' + r.what + ' for ' + m + ' ' + y + ' from reputable Indian auto news sites (for example AutoPunditz, Rushlane, Autocar India, Team-BHP, CarDekho, ET Auto).' + extra + ' JSON: {"month":"' + monthLabel + '","items":[{"name":"Brand Model","units":12345}],' + src + '} with up to ' + r.max + ' items, highest first. If the ' + m + ' ' + y + ' ranking has not been published yet return an empty items list.';
}

function extractJson(text) {
  const t = String(text || '').replace(/```json|```/g, ''), i = t.indexOf('{'), j = t.lastIndexOf('}');
  if (i < 0 || j <= i) return null; try { return JSON.parse(t.slice(i, j + 1)); } catch (e) { return null; }
}

// Returns { ok, section, reason }. Every rule here exists to stop a wrong table being published.
function validate(section, j, grounding, monthLabel) {
  const fail = reason => ({ ok: false, reason });
  if (!j || typeof j !== 'object' || !Array.isArray(j.items)) return fail('the answer was not the expected JSON');
  if (!j.items.length) return fail('not published yet');
  if (section !== 'ins' && parseLabel(j.month) !== parseLabel(monthLabel)) return fail('the answer was for a different month (' + clean(j.month, 20) + ')');
  if (section === 'ins' && !/^FY\s?20\d{2}-\d{2}$/.test(String(j.month || '').trim())) return fail('no financial year given');
  const srcs = (Array.isArray(j.sources) ? j.sources : []).map(s => ({ label: clean(s && s.label, 80), url: httpsUrl(s && s.url) })).filter(s => s.label && s.url).slice(0, 5);
  if (!srcs.length) return fail('no https source links');
  const chunks = ((grounding && grounding.groundingChunks) || []).map(c => String((c.web && (c.web.title || c.web.uri)) || '').toLowerCase()).filter(Boolean);
  if (!chunks.length) return fail('the answer was not based on web search results');
  if (!srcs.some(s => { const h = new URL(s.url).hostname.replace(/^www\./, '').toLowerCase(); return chunks.some(c => c.includes(h) || h.includes(c.replace(/^www\./, ''))); })) return fail('the named sources were not among the search results');
  const seen = new Set(); let items = [];
  if (section === 'launch') {
    j.items.forEach(x => { const name = clean(x && x.name, 60), k = name.toLowerCase(); if (!name || seen.has(k)) return; seen.add(k); const tags = []; if (x.electric === true) tags.push('Electric'); if (['Luxury', 'Economy', 'SUV'].includes(x.segment)) tags.push(x.segment); items.push({ name, tags: tags.join(','), date: clean(x.date, 30) || 'TBA', price: clean(x.price, 40) || 'TBA' }); });
    if (items.length < 2) return fail('too few launches');
    return { ok: true, section: { month: monthLabel, items: items.slice(0, 8), srcs } };
  }
  if (section === 'ins') {
    j.items.forEach(x => { const name = clean(x && x.name, 50), r = num(x && x.ratio), k = name.toLowerCase(); if (!name || seen.has(k) || !(r >= 60 && r <= 100)) return; seen.add(k); items.push({ name, kind: PROVIDERS_PUBLIC.test(name) ? 'Public' : (x.kind === 'Public' ? 'Public' : 'Private'), ratio: r }); });
    if (items.length < 4) return fail('too few insurers with believable ratios');
    items.sort((a, b) => b.ratio - a.ratio); return { ok: true, section: { month: String(j.month).trim(), items: items.slice(0, 8), srcs } };
  }
  const R = RULES[section];
  j.items.forEach(x => { const name = clean(x && x.name, 60), u = num(x && x.units), k = name.toLowerCase(); if (!name || seen.has(k) || !(u > 0 && u < 1e6) || Math.round(u) !== u) return; seen.add(k); items.push({ name, units: u, type: clean(x.type, 12), electric: x.electric !== false }); });
  if (items.length < R.min) return fail('too few valid rows (' + items.length + ')');
  items.sort((a, b) => b.units - a.units);
  const top = section === 'ev' ? Math.max(...items.filter(i => i.electric).map(i => i.units), 0) : items[0].units;
  if (top < R.top[0] || top > R.top[1]) return fail('the top figure (' + fmt(top) + ') is outside the believable range');
  return { ok: true, section: { month: monthLabel, items: items.slice(0, section === 'ev' ? 15 : R.max), srcs } };
}

// Turns a validated answer into the table format the app reads. The summary sentence is written here from the numbers, not by the AI.
function toSection(sec, v, now) {
  const L = v.month, note = ' Compiled automatically on ' + now.toISOString().slice(0, 10) + ' from the linked reports; sources differ in method, so check them.', src = v.srcs.map(s => [s.label, s.url]);
  if (sec === 'launch') return { asof: L, ai: 'Launches expected in ' + L + ': ' + v.items.slice(0, 3).map(i => i.name).join(', ') + ' and more. Dates and prices are expectations and can move, so confirm with the brand.', note: 'Dates and prices are as printed by the sources and can change.' + note, src, items: v.items.map(i => [i.name, i.tags, { 'Expected date': i.date, 'Expected price': i.price }]) };
  if (sec === 'ins') return { asof: L, ai: 'On this ' + L + ' list, ' + v.items[0].name + ' has the highest claim settlement ratio (' + v.items[0].ratio + '%). A high ratio is one signal; also compare cashless garages and add-ons.', note: 'Ratios differ by source, year and method; the regulator\u2019s published data is the final reference.' + note, src, items: v.items.map(i => [i.name, i.kind, { ['Claim settlement ratio (' + L + ')']: i.ratio + '%' }, i.ratio]) };
  const a = v.items, tag = sec === 'cars' ? RULES.cars.tag : '';
  const row = i => [i.name, sec === 'ev' ? (i.electric ? 'Electric' : 'Petrol') : sec === 'bikes' ? (['Commuter', 'Sport', 'Classic', 'Offroad'].includes(i.type) ? i.type : '') : tag, { [L + ' units']: fmt(i.units) }, i.units];
  const lead = (sec === 'ev' ? a.filter(i => i.electric) : a), n3 = lead.slice(0, 3);
  return { asof: L, empty: 'This view is not part of the automatic monthly update.', ai: 'In ' + L + ', ' + n3[0].name + ' led with ' + fmt(n3[0].units) + ' units' + (n3[1] ? ', followed by ' + n3[1].name + ' (' + fmt(n3[1].units) + ')' : '') + (n3[2] ? ' and ' + n3[2].name + ' (' + fmt(n3[2].units) + ')' : '') + '.', note: (sec === 'ev' ? 'Electric figures may be registrations rather than dispatches.' : 'Figures are wholesale dispatches as reported.') + note, src, items: a.map(row) };
}

async function askGoogle(key, models, text, fetchFn) {
  let last = '';
  for (const model of models) {
    const r = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0 } }) });
    if (r.status === 429) { const e = new Error('QUOTA'); e.code = 'QUOTA'; throw e; }
    if (r.status === 404 || r.status === 400) { last = 'model ' + model + ' answered ' + r.status; continue; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(), c = j.candidates && j.candidates[0];
    if (!c) { last = 'empty answer from ' + model; continue; }
    return { text: ((c.content && c.content.parts) || []).map(p => p.text || '').join(''), grounding: c.groundingMetadata || c.grounding_metadata || null, model };
  }
  throw new Error(last || 'no model answered');
}

// Decides what to ask, asks, validates, and returns the changes. `fetchFn` is injectable so the logic can be tested without the network.
async function run({ key, now, curated, status, fetchFn, models, maxAttempts, sleep }) {
  const report = [], out = { curated: JSON.parse(JSON.stringify(curated || { v: 1, sections: {}, images: {} })), status: Object.assign({ month: '', attempts: 0, last: '' }, status || {}), changed: false };
  out.curated.sections = out.curated.sections || {};
  if (!key) { report.push(['all', 'skipped', 'GEMINI_API_KEY is not set, so the tables are not updated automatically']); return Object.assign(out, { report }); }
  const [ty, tm] = monthsBack(now, 1), target = label(ty, tm), tIdx = parseLabel(target);
  if (out.status.month !== target) out.status = { month: target, attempts: 0, last: '' };
  const ym = x => { const m = /^(\d{4})-(\d{2})$/.exec(String(x || '')); return m ? +m[1] * 12 + (+m[2] - 1) : null; };
  const want = s => { if (s === 'ins') { const c = ym((out.curated.sections.ins || {}).checked); return c === null || (now.getUTCFullYear() * 12 + now.getUTCMonth()) - c >= 3; } const cur = parseLabel((out.curated.sections[s] || {}).asof); return !cur || cur < tIdx; };
  const todo = ['cars', 'bikes', 'ev', 'launch', 'ins'].filter(want);
  if (!todo.length) { report.push(['all', 'up to date', 'every table is already for ' + target]); return Object.assign(out, { report }); }
  const hrs = out.status.last ? (now - Date.parse(out.status.last)) / 36e5 : 99;
  if (out.status.attempts >= (maxAttempts || 8)) { report.push(['all', 'paused', 'already tried ' + out.status.attempts + ' times for ' + target + '; the previous tables stay']); return Object.assign(out, { report }); }
  if (hrs < 11) { report.push(['all', 'waiting', 'last attempt was ' + hrs.toFixed(1) + ' hours ago']); return Object.assign(out, { report }); }
  out.status.attempts++; out.status.last = now.toISOString();
  for (const sec of todo) {
    const months = sec === 'launch' ? [label(...monthsBack(now, -1)), label(now.getUTCFullYear(), now.getUTCMonth())] : sec === 'ins' ? ['FY'] : [target, label(...monthsBack(now, 2))];
    let done = false;
    for (const mo of months) {
      if (sec !== 'launch' && sec !== 'ins' && parseLabel(mo) <= parseLabel((out.curated.sections[sec] || {}).asof || '')) { report.push([sec, mo, 'skipped: not newer than the current table']); continue; }
      try {
        const a = await askGoogle(key, models || [process.env.GEMINI_MODEL, 'gemini-2.5-flash', 'gemini-flash-latest'].filter(Boolean), prompt(sec, mo === 'FY' ? 'FY2024-25' : mo, now), fetchFn);
        const v = validate(sec, extractJson(a.text), a.grounding, mo === 'FY' ? 'FY' : mo);
        if (!v.ok) { report.push([sec, mo, 'rejected: ' + v.reason]); continue; }
        const s = toSection(sec, v.section, now); if (sec === 'ins') s.checked = now.toISOString().slice(0, 7);
        if (JSON.stringify(out.curated.sections[sec]) !== JSON.stringify(s)) { out.curated.sections[sec] = s; out.changed = true; }
        report.push([sec, mo, 'updated (' + v.section.items.length + ' rows, model ' + a.model + ')']); done = true; break;
      } catch (e) {
        if (e.code === 'QUOTA') { report.push([sec, mo, 'stopped: Google says the quota is used up or web search is not enabled for this key. Link billing to the AI Studio project (see docs/AUTO-TABLES.md)']); return Object.assign(out, { report }); }
        report.push([sec, mo, 'failed: ' + String(e.message).slice(0, 80)]);
      }
      if (sleep) await sleep(1500);
    }
    if (!done && !report.some(r => r[0] === sec && /updated/.test(r[2]))) report.push([sec, '-', 'kept the previous table']);
  }
  return Object.assign(out, { report });
}

function toMarkdown(res) {
  const L = ['### Discover tables', '', '| Table | Month | Result |', '|---|---|---|'].concat(res.report.map(r => '| ' + r.join(' | ') + ' |'));
  L.push('', res.changed ? '**Tables updated.** They are published with this run.' : '**No table changed.** The previous tables stay, each with its own date.'); return L.join('\n');
}

module.exports = { run, validate, toSection, extractJson, prompt, askGoogle, parseLabel, label, monthsBack, toMarkdown };

if (require.main === module) (async () => {
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(feedDir, f), 'utf8')); } catch (e) { return null; } };
  const res = await run({ key: process.env.GEMINI_API_KEY, now: new Date(), curated: read('curated.json'), status: read('tables-status.json'), fetchFn: (u, o) => fetch(u, Object.assign({ signal: AbortSignal.timeout(90000) }, o)), sleep: ms => new Promise(r => setTimeout(r, ms)) });
  if (res.changed) fs.writeFileSync(path.join(feedDir, 'curated.json'), JSON.stringify(res.curated, null, 1) + '\n');
  if (JSON.stringify(res.status) !== JSON.stringify(read('tables-status.json'))) fs.writeFileSync(path.join(feedDir, 'tables-status.json'), JSON.stringify(res.status, null, 1) + '\n');
  console.log(toMarkdown(res));
})().catch(e => { console.log('### Discover tables\n\nThe table updater failed: ' + e.message + '\n\nThe previous tables stay in place.'); });
