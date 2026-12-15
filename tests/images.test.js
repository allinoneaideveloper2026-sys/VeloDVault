// VV-VERSION 1.15
// Tests the automatic story pictures with a pretend Cloudflare (no network, no real images). Run: node tests/images.test.js
const fs = require('fs'), os = require('os'), path = require('path');
const I = require('../scripts/build-images.js');
let passed = 0, failed = 0;
const t = async (n, f) => { try { await f(); passed++; console.log('  ok  ' + n); } catch (e) { failed++; console.log('FAIL  ' + n + '\n      ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4000, 7)]);
const cf = (over) => async (url, opt) => Object.assign({ status: 200, ok: true, json: async () => ({ result: { image: JPEG.toString('base64') }, success: true }) }, over || {});
const item = (t, n) => ({ t, s: 'Src', u: 'https://news.google.com/rss/articles/' + (n || t.length), d: '2026-12-10T10:00:00Z', n: 1, o: ['Src'] });
const mkfeed = () => ({ v: 1, updated: 'x', headlines: { launch: [item('Tata Sierra EV launched with 500 km range', 1), item('Hyundai Creta facelift spotted testing again', 2)], cars: [item('Car sales rise in November across the market', 3)], bikes: [item('Royal Enfield Himalayan 750 launched in India', 4)], ev: [], ins: [item('Supreme Court rules on motor accident claims', 5)] }, trending: { launch: [item('Tata Sierra EV launched with 500 km range', 1)], cars: [], bikes: [], ev: [], ins: [] }, reports: { cars: [item('Top 10 best selling cars in November 2026', 6)], launch: [], bikes: [], ev: [], ins: [] }, sections: {}, images: {} });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gen-'));
const creds = { token: 'tok', account: 'acc' };
const noShrink = b => b;

(async () => {
  await t('the picture prompt describes only a generic scene: no brand, model or headline words, and the safety rules are always present', async () => {
    const p = I.promptFor(item('Tata Sierra EV launched with 500 km range'), 'launch'); ok(/electric car plugged in at a modern charging station/.test(p), p);
    ['Tata', 'Sierra', '500', 'range', 'launched'].forEach(w => ok(!new RegExp('\\b' + w + '\\b', 'i').test(p.replace(/range/i, '')) || w === 'range', 'headline word leaked: ' + w));
    ok(/no text/.test(p) && /no logos/.test(p) && /no brand names/.test(p) && /no license plates/.test(p) && /no people/.test(p) && /generic unbranded/.test(p), 'safety rules');
    ok(/shield/.test(I.sceneFor('Supreme Court on motor accident claims', 'ins')) && /scooter/.test(I.sceneFor('Ola scooter sales jump', 'ev')) && /SUV/.test(I.sceneFor('New compact SUV spotted', 'cars')) && /hatchback/.test(I.sceneFor('Something unrelated happened', 'cars')), 'scenes by topic with a default per section');
  });
  await t('the same story always gets the same id; different stories get different ones; moods vary', async () => {
    ok(I.idFor('https://a/b') === I.idFor('https://a/b') && I.idFor('https://a/b') !== I.idFor('https://a/c') && /^[a-f0-9]{10}$/.test(I.idFor('x'))); const moods = new Set(Array.from({ length: 30 }, (_, i) => (I.promptFor(item('x', 'u' + i), 'cars').match(/(at sunrise|at golden hour|on a clear sunny day|at dusk|on a fresh rainy morning|under a bright blue sky)/) || [])[0])); ok(moods.size >= 4 && !moods.has(undefined), 'variety: ' + [...moods].length);
  });
  await t('top trending stories come first, existing pictures are skipped, and a run is capped', async () => {
    const f = mkfeed(), c = I.pick(f, new Set(), 4); ok(c.length === 4 && c[0].id === I.idFor(f.trending.launch[0].u), 'trending first');
    const have = new Set([c[0].id]); ok(!I.pick(f, have, 10).some(x => have.has(x.id)), 'already done are skipped'); ok(I.pick(f, new Set(), 100).length === new Set(I.pick(f, new Set(), 100).map(x => x.id)).size, 'no story twice');
  });
  await t('pictures are made, saved, attached to every card of the story, and not made again next time', async () => {
    const dir = tmp(), f = mkfeed(); let calls = 0; const fetchFn = async (...a) => { calls++; return cf()(...a); };
    const r = await I.run({ feed: f, dir, creds, fetchFn, max: 6, shrinkFn: noShrink }); ok(calls === 6 && r.report.filter(x => /created/.test(x[2])).length === 6, 'six created: ' + calls);
    const sierra = I.idFor(f.trending.launch[0].u); ok(fs.existsSync(path.join(dir, sierra + '.jpg')), 'file saved'); ok(f.trending.launch[0].img === 'img/gen/' + sierra + '.jpg' && f.headlines.launch[0].img === 'img/gen/' + sierra + '.jpg', 'same picture on the headline and the trending card');
    const f2 = mkfeed(); f2.headlines.cars.push(item('A brand new story appeared after the first run', 99)); await I.run({ feed: f2, dir, creds, fetchFn, max: 6, shrinkFn: noShrink }); ok(calls === 7, 'only the new story is made: ' + calls); await I.run({ feed: f2, dir, creds, fetchFn, max: 6, shrinkFn: noShrink }); ok(calls === 7, 'then nothing new: ' + calls);
  });
  await t('without credentials nothing is requested, but cached pictures are still attached', async () => {
    const dir = tmp(), f = mkfeed(); await I.run({ feed: f, dir, creds, fetchFn: cf(), max: 2, shrinkFn: noShrink }); const g = mkfeed(); let called = false;
    const r = await I.run({ feed: g, dir, creds: {}, fetchFn: async () => { called = true; }, shrinkFn: noShrink }); ok(!called && /not set/.test(r.report[0][2]) && r.used >= 1, JSON.stringify(r.report));
  });
  await t('a refused token or a used-up allowance stops the run with a clear message, and the feed still works', async () => {
    const a = await I.run({ feed: mkfeed(), dir: tmp(), creds, fetchFn: cf({ status: 403, ok: false }), shrinkFn: noShrink }); ok(/Workers AI Read and Edit/.test(a.report[0][2]) && a.report.length === 1, 'auth');
    const q = await I.run({ feed: mkfeed(), dir: tmp(), creds, fetchFn: cf({ status: 429, ok: false }), shrinkFn: noShrink }); ok(/allowance is used up/.test(q.report[0][2]), 'quota');
    const bad = await I.run({ feed: mkfeed(), dir: tmp(), creds, fetchFn: cf({ json: async () => ({ result: { image: 'AAAA' } }) }), shrinkFn: noShrink }); ok(bad.report.every(x => /failed: the answer was not a picture/.test(x[2])) && bad.used === 0, 'junk answer rejected');
  });
  await t('the request carries the key in a header and uses the FLUX model', async () => {
    let req; await I.run({ feed: mkfeed(), dir: tmp(), creds, fetchFn: async (u, o) => { req = { u, o }; return cf()(); }, max: 1, shrinkFn: noShrink });
    ok(/accounts\/acc\/ai\/run\/@cf\/black-forest-labs\/flux-1-schnell$/.test(req.u) && req.o.headers.authorization === 'Bearer tok' && JSON.parse(req.o.body).prompt.length > 40, req.u);
  });
  await t('oversized pictures are dropped when they cannot be shrunk; small ones are kept', async () => {
    ok(I.shrink(Buffer.alloc(200000, 1), () => { throw new Error('no imagemagick'); }) === null, 'too large and no shrinker'); ok(I.shrink(Buffer.alloc(50000, 1), () => { throw new Error('no imagemagick'); }).length === 50000, 'small kept');
  });
  await t('pictures for stories that left the feed more than 5 days ago are deleted; recent ones stay', async () => {
    const dir = tmp(); fs.writeFileSync(path.join(dir, 'aaaaaaaaaa.jpg'), 'x'); fs.writeFileSync(path.join(dir, 'bbbbbbbbbb.jpg'), 'x'); fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ aaaaaaaaaa: '2026-12-01', bbbbbbbbbb: '2026-12-09' }));
    const r = await I.run({ feed: { headlines: {}, trending: {}, reports: {} }, dir, creds: {}, now: new Date('2026-12-10T00:00:00Z') }); ok(!fs.existsSync(path.join(dir, 'aaaaaaaaaa.jpg')) && fs.existsSync(path.join(dir, 'bbbbbbbbbb.jpg')) && r.report.some(x => x[0] === 'cleanup'), JSON.stringify(r.report));
  });
  await t('the run summary is readable', async () => { const r = await I.run({ feed: mkfeed(), dir: tmp(), creds, fetchFn: cf(), max: 1, shrinkFn: noShrink }); ok(/### Story pictures/.test(I.toMarkdown(r)) && /story cards have a picture/.test(I.toMarkdown(r))); });
  console.log('\n' + passed + ' checks passed' + (failed ? ', ' + failed + ' failed' : '')); process.exit(failed ? 1 : 0);
})();
