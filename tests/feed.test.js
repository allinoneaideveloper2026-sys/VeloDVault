// VV-VERSION 1.15
// Tests the Discover feed builder with sample RSS (no network). Run: node tests/feed.test.js
const { parseRss, buildFeed, toMarkdown, autoImages, monthVars } = require('../scripts/build-feed.js');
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
    const prev = { v: 1, updated: '2026-11-19T10:00:00Z', headlines: { launch: [{ t: 'old but good', s: 'S', u: 'https://x.y', d: null }] }, trending: {}, reports: {}, sections: {}, images: {} };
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
  await t('a story appears in only one section, and shopping or non-India items on the block list are dropped', async () => {
    const same = 'Royal Enfield Himalayan 750 launched in India with a 743cc engine today';
    const feeds = { q1: rss([{ title: same + ' - A', date: hoursAgo(3), source: 'A' }, { title: 'Walmart is selling a $410 electric scooter at 54% off today - T', date: hoursAgo(2), source: 'T' }]), q2: rss([]), q3: rss([{ title: same + ' - B', date: hoursAgo(4), source: 'B' }, { title: 'Fresh cars story that belongs only in the cars section here - C', date: hoursAgo(6), source: 'C' }]) };
    const fetchText = async url => feeds[Object.keys(feeds).find(k => decodeURIComponent(url).includes('q=' + k + ' '))];
    const r = await buildFeed(Object.assign({}, cfg, { blockWords: ['$', 'walmart'] }), fetchText, null, now, null, () => true);
    ok(r.feed.headlines.launch.length === 1 && /Himalayan/.test(r.feed.headlines.launch[0].t), 'kept in the first section'); ok(r.feed.headlines.cars.length === 1 && /Fresh cars/.test(r.feed.headlines.cars[0].t), 'not repeated in the next section: ' + JSON.stringify(r.feed.headlines.cars));
    ok(!JSON.stringify(r.feed).includes('Walmart'), 'blocked item dropped');
  });
  await t('the same story from several outlets becomes one item with an outlet count, and trending is ordered by coverage', async () => {
    const f = { q1: rss([{ title: 'Tata Sierra EV launched in India with 500 km range - Rushlane', date: hoursAgo(5), source: 'Rushlane' }, { title: 'Tata Sierra EV launched in India with 500 km range today - Autocar India', date: hoursAgo(4), source: 'Autocar India' }, { title: 'Tata Sierra EV launched with 500 km range in India - ET Auto', date: hoursAgo(3), source: 'ET Auto' }, { title: 'Hyundai Creta facelift spotted testing near Chennai once more - CarDekho', date: hoursAgo(1), source: 'CarDekho' }]), q2: rss([]), q3: rss([]) };
    const r = await buildFeed(cfg, async url => f[Object.keys(f).find(k => decodeURIComponent(url).includes('q=' + k + ' '))] || rss([]), null, now, null, () => true);
    const h = r.feed.headlines.launch, tr = r.feed.trending.launch; ok(h.length === 2, 'two stories, not four rows: ' + h.length); ok(h[0].n === 1 && /Creta/.test(h[0].t), 'newest first'); ok(tr[0].n === 3 && /Sierra/.test(tr[0].t) && tr[0].o.length === 3 && tr[0].o.includes('Rushlane'), 'most covered first: ' + JSON.stringify(tr[0]));
  });
  await t('the newest sales-ranking reports are found with the right month and wording, old or unrelated items left out', async () => {
    const mvv = monthVars(now); ok(mvv.m1 === 'October' && mvv.m2 === 'September' && mvv.m0 === 'November', 'month names for the queries: ' + JSON.stringify(mvv));
    const asked = []; const f = async url => { const q = decodeURIComponent(url); asked.push(q); return rss([{ title: 'Top 10 Best Selling Cars In October 2026 - Dzire, Nexon, Baleno - Rushlane', date: hoursAgo(30), source: 'Rushlane' }, { title: 'Top 10 best selling cars in September 2026 - AutoPunditz', date: hoursAgo(24 * 40), source: 'AutoPunditz' }, { title: 'Car prices rise from January - Mint', date: hoursAgo(10), source: 'Mint' }, { title: 'Top 10 best selling cars in March 2025 - Old', date: hoursAgo(5), source: 'Old' }]); };
    const r = await buildFeed({ queries: {}, reports: { cars: ['top 10 best selling cars India {m1} {y1}'] } }, f, null, now, null, () => true), rp = r.feed.reports.cars;
    ok(asked.some(q => /October 2026/.test(q)), 'the month is filled in: ' + asked[0]); ok(rp.length === 1 && /October 2026/.test(rp[0].t) && rp[0].s === 'Rushlane', 'only the fresh matching ranking report: ' + JSON.stringify(rp.map(x => x.t)));
  });
  await t('the run-summary report is readable Markdown', async () => { const r = await buildFeed(cfg, async () => rss([]), null, now, null, () => true); const md = toMarkdown(r); ok(/### Discover feed/.test(md) && /\| launch \| q1 \| ok \| 0 \|/.test(md)); });
  console.log('\n' + passed + ' checks passed' + (failed ? ', ' + failed + ' failed' : '')); process.exit(failed ? 1 : 0);
})();
