// VV-VERSION 1.14
// Tests the monthly table updater with pretend Google answers (no network). Run: node tests/tables.test.js
const T = require('../scripts/build-tables.js');
let passed = 0, failed = 0;
const t = async (n, f) => { try { await f(); passed++; console.log('  ok  ' + n); } catch (e) { failed++; console.log('FAIL  ' + n + '\n      ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const NOW = new Date('2026-12-06T10:00:00Z');                       // target month is Nov 2026
const chunks = [{ web: { title: 'autopunditz.com', uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc' } }];
const reply = (obj, g, status) => async () => ({ status: status || 200, ok: (status || 200) < 400, json: async () => ({ candidates: [{ content: { parts: [{ text: typeof obj === 'string' ? obj : '```json\n' + JSON.stringify(obj) + '\n```' }] }, groundingMetadata: g === undefined ? { groundingChunks: chunks } : g }] }) });
const SRC = [{ label: 'AutoPunditz: top 10 cars, Nov 2026', url: 'https://www.autopunditz.com/post/top-10-cars-nov-2026' }, { label: 'Insecure', url: 'http://x.example/a' }];
const cars = (month, top) => ({ month: month || 'Nov 2026', items: [['Maruti Suzuki Dzire', top || 17000], ['Tata Nexon', 15900], ['Maruti Suzuki Baleno', '15,100'], ['Maruti Suzuki Brezza', 14000], ['Hyundai Creta', 13500], ['Tata Punch', 13000], ['Maruti Suzuki Swift', 12000]].map(([name, units]) => ({ name, units })), sources: SRC });
const only = sec => async ({ fetchFn, curated, status, now }) => T.run({ key: 'k', now: now || NOW, curated, status, fetchFn, models: ['m1', 'm2'], sleep: null });
const onlyCars = (fetchFn, extra) => T.run(Object.assign({ key: 'k', now: NOW, curated: { v: 1, sections: { bikes: { asof: 'Nov 2026' }, ev: { asof: 'Nov 2026' }, launch: { asof: 'Dec 2026' }, ins: { checked: '2026-12' } }, images: {} }, status: null, fetchFn, models: ['m1', 'm2'] }, extra || {}));

(async () => {
  await t('a good answer becomes a dated table with sorted rows, an honest note and only https sources', async () => {
    const r = await onlyCars(reply(cars())); const s = r.curated.sections.cars;
    ok(r.changed && s.asof === 'Nov 2026' && s.items[0][0] === 'Maruti Suzuki Dzire' && s.items[0][3] === 17000 && s.items[0][1] === 'Best sellers' && s.items[0][2]['Nov 2026 units'] === '17,000', JSON.stringify(s.items[0]));
    ok(s.items[2][3] === 15100, 'comma numbers parsed'); ok(/Compiled automatically/.test(s.note) && /In Nov 2026, Maruti Suzuki Dzire led with 17,000 units/.test(s.ai), s.ai); ok(s.src.length === 1 && /^https:/.test(s.src[0][1]), 'insecure source dropped');
  });
  await t('if the month is not published yet it falls back to the previous month, and never to an older table', async () => {
    let n = 0; const f = async () => (++n === 1 ? reply({ month: 'Nov 2026', items: [], sources: [] })() : reply(cars('Oct 2026'))());
    const r = await onlyCars(f); ok(r.curated.sections.cars.asof === 'Oct 2026' && r.report.some(x => /not published yet/.test(x[2])), JSON.stringify(r.report));
    const r2 = await onlyCars(reply(cars('Oct 2026')), { curated: { v: 1, sections: { cars: { asof: 'Oct 2026' }, bikes: { asof: 'Nov 2026' }, ev: { asof: 'Nov 2026' }, launch: { asof: 'Dec 2026' }, ins: { checked: '2026-12' } } } }); ok(r2.report.some(x => /not newer/.test(x[2])), 'no older table replaces a newer one');
  });
  await t('answers for the wrong month, without web results, or citing sources that were not found are rejected', async () => {
    ok(/different month/.test((await onlyCars(reply(cars('Sep 2026')))).report[0][2]), 'wrong month'); const keep = JSON.stringify((await onlyCars(reply(cars('Sep 2026')))).curated.sections.cars || null); ok(keep === 'null', 'nothing published');
    ok(/not based on web search/.test((await onlyCars(reply(cars(), null))).report[0][2]), 'no grounding'); ok(/not among the search results/.test((await onlyCars(reply(cars(), { groundingChunks: [{ web: { title: 'unrelated.com' } }] }))).report[0][2]), 'foreign source');
    ok(/expected JSON/.test((await onlyCars(reply('I could not find that.'))).report[0][2]), 'prose instead of JSON');
  });
  await t('implausible figures are rejected rather than published', async () => {
    const small = cars(); small.items.forEach((i, k) => { i.units = 900 - k * 10; }); ok(/believable range/.test((await onlyCars(reply(small))).report[0][2]), 'top figure too small'); ok(/believable range/.test((await onlyCars(reply(cars('Nov 2026', 9e5)))).report[0][2]), 'too large');
    const dup = cars(); dup.items = dup.items.slice(0, 3).concat(dup.items.slice(0, 3)); ok(/too few valid rows/.test((await onlyCars(reply(dup))).report[0][2]), 'duplicates do not count'); const frac = cars(); frac.items.forEach(i => { i.units = 123.5; }); ok(/too few|believable/.test((await onlyCars(reply(frac))).report[0][2]), 'fractions rejected');
  });
  await t('quota or search-not-enabled stops the run and keeps the old table', async () => {
    const r = await onlyCars(reply({}, null, 429)); ok(/quota is used up or web search is not enabled/.test(r.report[0][2]) && !r.changed && !r.curated.sections.cars);
  });
  await t('an unavailable model name falls through to the next one', async () => {
    const seen = []; const f = async (u, o) => { seen.push(u); return /m1:/.test(u) ? { status: 404, ok: false, json: async () => ({}) } : reply(cars())(); }; const r = await onlyCars(f); ok(r.changed && seen.length === 2 && /m2:/.test(seen[1]), seen.join());
  });
  await t('requests carry the key in a header, ask for web search, and forbid estimating', async () => {
    let req; await onlyCars(async (u, o) => { req = { u, o }; return reply(cars())(); }); const b = JSON.parse(req.o.body);
    ok(req.o.headers['x-goog-api-key'] === 'k' && !/key=/.test(req.u) && b.tools[0].google_search && b.generationConfig.temperature === 0, 'request shape'); ok(/never estimate/.test(b.contents[0].parts[0].text) && /November 2026/.test(b.contents[0].parts[0].text), 'prompt rules');
  });
  await t('attempts are limited: wait between tries, stop after the maximum, reset in a new month', async () => {
    const c = { v: 1, sections: {}, images: {} }; const r1 = await T.run({ key: 'k', now: NOW, curated: c, status: null, fetchFn: reply('no'), models: ['m1'] }); ok(r1.status.attempts === 1);
    const r2 = await T.run({ key: 'k', now: new Date(NOW.getTime() + 3 * 36e5), curated: c, status: r1.status, fetchFn: reply('no'), models: ['m1'] }); ok(/waiting/.test(r2.report[0].join(' ')) && r2.status.attempts === 1, 'too soon');
    const r3 = await T.run({ key: 'k', now: new Date(NOW.getTime() + 24 * 36e5), curated: c, status: { month: 'Nov 2026', attempts: 8, last: '2026-12-01T00:00:00Z' }, fetchFn: reply('no'), models: ['m1'] }); ok(/paused/.test(r3.report[0].join(' ')), 'max attempts');
    const r4 = await T.run({ key: 'k', now: new Date('2027-01-08T10:00:00Z'), curated: c, status: { month: 'Nov 2026', attempts: 8, last: '2026-12-30T00:00:00Z' }, fetchFn: reply('no'), models: ['m1'] }); ok(r4.status.month === 'Dec 2026' && r4.status.attempts === 1, 'new month starts fresh');
  });
  await t('with no key nothing is asked and nothing changes; when all tables are current nothing is asked either', async () => {
    let called = false; const r = await T.run({ key: '', now: NOW, curated: { v: 1, sections: {} }, status: null, fetchFn: async () => { called = true; }, models: ['m1'] }); ok(!called && !r.changed && /not set/.test(r.report[0][2]));
    const cur = { v: 1, sections: { cars: { asof: 'Nov 2026' }, bikes: { asof: 'Nov 2026' }, ev: { asof: 'Nov 2026' }, launch: { asof: 'Dec 2026' }, ins: { checked: '2026-12' } } }; const r2 = await T.run({ key: 'k', now: NOW, curated: cur, status: null, fetchFn: async () => { called = true; }, models: ['m1'] }); ok(!called && /up to date/.test(r2.report[0].join(' ')));
  });
  await t('bikes, electric and petrol scooters, launches and insurers are shaped for the app', async () => {
    const bikes = { month: 'Nov 2026', items: [['Hero Splendor', 300000, 'Commuter'], ['Honda Shine', 150000, 'Commuter'], ['Bajaj Pulsar', 100000, 'Sport'], ['Royal Enfield Classic 350', 90000, 'Classic'], ['TVS Apache', 80000, 'Sport'], ['Hero HF Deluxe', 70000, 'Weird']].map(([name, units, type]) => ({ name, units, type })), sources: SRC };
    let r = await T.run({ key: 'k', now: NOW, curated: { v: 1, sections: { cars: { asof: 'Nov 2026' }, ev: { asof: 'Nov 2026' }, launch: { asof: 'Dec 2026' }, ins: { checked: '2026-12' } } }, status: null, fetchFn: reply(bikes), models: ['m'] }); const b = r.curated.sections.bikes;
    ok(b.items[0][0] === 'Hero Splendor' && b.items[2][1] === 'Sport' && b.items[5][1] === '', 'bike types, unknown type left blank so it shows only under All');
    const ev = { month: 'Nov 2026', items: [['TVS iQube', 20000, true], ['Bajaj Chetak', 19000, true], ['Ather 450', 15000, true], ['Ola S1', 14000, true], ['Hero Vida', 7000, true], ['Honda Activa', 200000, false], ['TVS Jupiter', 150000, false]].map(([name, units, electric]) => ({ name, units, electric })), sources: SRC };
    r = await T.run({ key: 'k', now: NOW, curated: { v: 1, sections: { cars: { asof: 'Nov 2026' }, bikes: { asof: 'Nov 2026' }, launch: { asof: 'Dec 2026' }, ins: { checked: '2026-12' } } }, status: null, fetchFn: reply(ev), models: ['m'] }); const e = r.curated.sections.ev;
    ok(e.items.filter(i => i[1] === 'Electric').length === 5 && e.items.filter(i => i[1] === 'Petrol').length === 2 && /TVS iQube led/.test(e.ai), 'electric and petrol tagged; the leader is the best ELECTRIC model: ' + e.ai);
    const lau = { month: 'Dec 2026', items: [{ name: 'Mercedes GLC Electric', electric: true, segment: 'Luxury', date: '12 Dec', price: 'Rs 1.3 crore' }, { name: 'Tata Sierra', electric: false, segment: 'SUV', date: 'Mid-Dec', price: 'TBA' }], sources: SRC };
    r = await T.run({ key: 'k', now: NOW, curated: { v: 1, sections: { cars: { asof: 'Nov 2026' }, bikes: { asof: 'Nov 2026' }, ev: { asof: 'Nov 2026' }, ins: { checked: '2026-12' } } }, status: null, fetchFn: reply(lau), models: ['m'] }); const l = r.curated.sections.launch;
    ok(l.items[0][1] === 'Electric,Luxury' && l.items[1][1] === 'SUV' && l.items[0][2]['Expected date'] === '12 Dec', JSON.stringify(l.items[0]));
    const ins = { month: 'FY2024-25', items: [{ name: 'Acko', kind: 'Private', ratio: 99.98 }, { name: 'New India Assurance', kind: 'Private', ratio: 91.75 }, { name: 'Reliance General', kind: 'Private', ratio: 99.32 }, { name: 'United India', kind: 'Public', ratio: 95.26 }, { name: 'Bogus', kind: 'Private', ratio: 140 }], sources: SRC };
    r = await T.run({ key: 'k', now: NOW, curated: { v: 1, sections: { cars: { asof: 'Nov 2026' }, bikes: { asof: 'Nov 2026' }, ev: { asof: 'Nov 2026' }, launch: { asof: 'Dec 2026' } } }, status: null, fetchFn: reply(ins), models: ['m'] }); const s = r.curated.sections.ins;
    ok(s.items.length === 4 && s.items[0][0] === 'Acko' && s.items.find(i => i[0] === 'New India Assurance')[1] === 'Public' && !s.items.some(i => i[0] === 'Bogus') && s.checked === '2026-12', 'insurers sorted, public insurers recognised, impossible ratio dropped');
  });
  await t('every table is built from validated numbers only, and has the shape the app reads', async () => {
    const r = await onlyCars(reply(cars())); r.curated.sections.cars.items.forEach(i => ok(Array.isArray(i) && typeof i[0] === 'string' && typeof i[1] === 'string' && i[2] && typeof i[2] === 'object' && Number.isFinite(i[3]), JSON.stringify(i)));
  });
  await t('JSON is found inside fences and chatter', async () => { ok(T.extractJson('Here you go:\n```json\n{"a":1}\n```\nThanks')?.a === 1 && T.extractJson('nothing') === null && T.extractJson('{broken') === null); });
  console.log('\n' + passed + ' checks passed' + (failed ? ', ' + failed + ' failed' : '')); process.exit(failed ? 1 : 0);
})();
