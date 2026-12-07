// VV-VERSION 1.12
// Tests the Discover feed builder with sample RSS (no network). Run: node tests/feed.test.js
const { parseRss, buildFeed, toMarkdown, autoImages } = require('../scripts/build-feed.js');
const fs = require('fs'), os = require('os'), path = require('path');
let passed = 0, failed = 0;
const t = async (n, f) => { try { await f(); passed++; console.log('  ok  ' + n); } catch (e) { failed++; console.log('FAIL  ' + n + '\n      ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const rss = items => '<?xml version="1.0"?><rss><channel><title>x</title>' + items.map(i => `<item><title>${i.title}</title><link>${i.link || 'https://news.google.com/rss/articles/' + Math.random().toString(36).slice(2)}</link><pubDate>${i.date}</pubDate>${i.source ? '<source url="https://example.com">' + i.source + '</source>' : ''}</item>`).join('') + '</channel></rss>';
const now = new Date('2026-11-20T10:00:00Z'), hoursAgo = h => new Date(now - h * 36e5).toUTCString();
const cfg = { maxAgeDays: 14, maxPerSection: 3, queries: { launch: ['q1', 'q2'], cars: ['q3'] } };

(async () => {
  await t('parses headline, source and link; removes the " - Source" tail', () => {
    const it = parseRss(rss([{ title: 'Hyundai launches new EV in India - Autocar India', date: hoursAgo(2), source: 'Autocar India' }]));
    ok(it.length === 1 && it[0].t === 'Hyundai launches new EV in India' && it[0].s === 'Autocar India' && /^https:\/\/news\.google\.com/.test(it[0].u) && /^2026-11-20/.test(it[0].d), JSON.stringify(it));
  });
  await t('works without a source tag, and decodes CDATA and entities', () => {
    const it = parseRss(rss([{ title: '<![CDATA[Tata &amp; Mahindra plan price cut for the festive season - Rushlane]]>', date: hoursAgo(5) }]));
    ok(it[0].t === 'Tata & Mahindra plan price cut for the festive season' && it[0].s === 'Rushlane', JSON.stringify(it));
  });
  await t('markup in a headline is stripped, and non-https links are dropped', () => {
    const it = parseRss(rss([{ title: '<b>Bold</b> headline about <script>alert(1)</script> bikes launched this week - Src', date: hoursAgo(1), source: 'Src' }, { title: 'Insecure link headline that should not be kept here', link: 'http://example.com/a', date: hoursAgo(1), source: 'Src' }, { title: 'js link headline that should not be kept either way', link: 'javascript:alert(1)', date: hoursAgo(1), source: 'Src' }]));
    ok(it.length === 1 && !/[<>]/.test(it[0].t), JSON.stringify(it));
  });
  await t('builds sections, newest first, no duplicates, old items dropped, limited per section', async () => {
    const feeds = { q1: rss([{ title: 'Alpha launch news for the new SUV model today - A', date: hoursAgo(30), source: 'A' }, { title: 'Beta launch news for the compact car this month - B', date: hoursAgo(3), source: 'B' }, { title: 'Ancient story about an old launch from last year - C', date: hoursAgo(24 * 40), source: 'C' }]), q2: rss([{ title: 'ALPHA launch news for the new SUV model today! - D', date: hoursAgo(29), source: 'D' }, { title: 'Gamma launch news for the new bike range - E', date: hoursAgo(10), source: 'E' }, { title: 'Delta launch news for the premium sedan range - F', date: hoursAgo(60), source: 'F' }]), q3: rss([{ title: 'Cars sales rise in October for the whole market - G', date: hoursAgo(8), source: 'G' }]) };
    const fetchText = async url => feeds[Object.keys(feeds).find(k => decodeURIComponent(url).includes('?q=' + k + ' ') || decodeURIComponent(url).includes('q=' + k + ' '))];
    const r = await buildFeed(cfg, fetchText, null, now, null, () => true), l = r.feed.headlines.launch;
    ok(l.length === 3 && /Beta/.test(l[0].t) && /Gamma/.test(l[1].t) && /alpha/i.test(l[2].t), 'order and limit: ' + l.map(x => x.t.slice(0, 5)));
    ok(!l.some(x => /Ancient/.test(x.t)) && l.filter(x => /alpha/i.test(x.t)).length === 1, 'old and duplicate removed'); ok(r.feed.headlines.cars.length === 1 && r.changed && r.feed.v === 1);
  });
  await t('if every search fails the previous feed is kept (nothing is wiped)', async () => {
    const prev = { v: 1, updated: '2026-11-19T10:00:00Z', headlines: { launch: [{ t: 'old but good', s: 'S', u: 'https://x.y', d: null }] }, sections: {}, images: {} };
    const r = await buildFeed(cfg, async () => { throw new Error('offline'); }, prev, now, null, () => true); ok(!r.changed && JSON.stringify(r.feed) === JSON.stringify(prev) && /previous headlines were kept/.test(r.note) && r.report.every(x => x[2] === 'FAILED'));
  });
  await t('one failing search does not stop the others', async () => {
    const r = await buildFeed(cfg, async url => { if (/q1/.test(decodeURIComponent(url))) throw new Error('HTTP 429'); return rss([{ title: 'Working search still gives a good headline today - S', date: hoursAgo(2), source: 'S' }]); }, null, now, null, () => true);
    ok(r.report.some(x => x[1] === 'q1' && x[2] === 'FAILED') && r.feed.headlines.launch.length === 1);
  });
  await t('curated tables and images are merged; missing image files are reported and left out', async () => {
    const cur = { sections: { cars: { asof: 'Oct 2026', items: [['Baleno', 'Best sellers', { 'Oct sales': '25,000' }, 25000]] } }, images: { car: 'img/car.jpg', suv: 'img/missing.jpg' } };
    const r = await buildFeed({ queries: {} }, async () => rss([]), { v: 1, updated: 'x' }, now, cur, f => f === 'img/car.jpg');
    ok(r.changed && /previous headlines/.test(r.note), 'curated updates are published even when no headlines could be fetched'); ok(r.feed.sections.cars.asof === 'Oct 2026' && r.feed.images.car === 'img/car.jpg' && !r.feed.images.suv && r.report.some(x => x[0] === 'images' && x[2] === 'MISSING'), JSON.stringify(r));
  });
  await t('pictures are picked up by file name, no editing needed', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-')); fs.mkdirSync(path.join(d, 'img')); ['car.jpg', 'bike.png', 'scooterEv.webp', 'random.jpg', 'suv.gif'].forEach(x => fs.writeFileSync(path.join(d, 'img', x), 'x'));
    ok(JSON.stringify(autoImages(d)) === JSON.stringify({ car: 'img/car.jpg', bike: 'img/bike.png', scooterEv: 'img/scooterEv.webp' }), JSON.stringify(autoImages(d)));
  });
  await t('the run-summary report is readable Markdown', async () => { const r = await buildFeed(cfg, async () => rss([]), null, now, null, () => true); const md = toMarkdown(r); ok(/### Discover feed/.test(md) && /\| launch \| q1 \| ok \| 0 \|/.test(md)); });
  console.log('\n' + passed + ' checks passed' + (failed ? ', ' + failed + ' failed' : '')); process.exit(failed ? 1 : 0);
})();
