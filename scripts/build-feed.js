// VV-VERSION 1.12
// Builds feed/feed.json for the Discover tab: live headlines (title, source, link only) plus the curated tables.
// Free: runs on GitHub Actions. Headlines come from Google News RSS searches; every item links to its original source.
// Usage: node scripts/build-feed.js [--dry]    Prints a Markdown report for the run summary.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), feedDir = path.join(root, 'feed');

function decode(s) { return String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&'); }
function strip(s) { return decode(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); }
function parseRss(xml) {
  const items = [], re = /<item>([\s\S]*?)<\/item>/g; let m;
  while ((m = re.exec(String(xml)))) {
    const b = m[1], g = tag => { const x = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>').exec(b); return x ? strip(x[1]) : ''; };
    let title = g('title'), source = g('source'); const link = g('link'), d = Date.parse(g('pubDate'));
    if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
    else if (!source) { const i = title.lastIndexOf(' - '); if (i > 20) { source = title.slice(i + 3); title = title.slice(0, i); } }
    if (title && /^https:\/\//.test(link)) items.push({ t: title, s: source || 'News', u: link, d: isNaN(d) ? null : new Date(d).toISOString() });
  }
  return items;
}
const norm = t => t.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);

async function buildFeed(cfg, fetchText, prev, now, curated, imageExists) {
  const out = { v: 1, updated: now.toISOString(), headlines: {}, sections: {}, images: {} }, report = [];
  const days = cfg.maxAgeDays || 14, per = cfg.maxPerSection || 6;
  for (const sec of Object.keys(cfg.queries || {})) {
    let all = [];
    for (const q of cfg.queries[sec]) {
      const url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:' + days + 'd') + '&hl=en-IN&gl=IN&ceid=IN:en';
      try { const items = parseRss(await fetchText(url)); report.push([sec, q, 'ok', String(items.length)]); all = all.concat(items); }
      catch (e) { report.push([sec, q, 'FAILED', String(e.message).slice(0, 60)]); }
    }
    const seen = new Set(), keep = [];
    all.sort((a, b) => ((b.d || '') < (a.d || '') ? -1 : 1)).forEach(x => {
      if (seen.has(norm(x.t))) return; if (x.d && now - Date.parse(x.d) > days * 864e5) return;
      seen.add(norm(x.t)); keep.push({ t: x.t.slice(0, 140), s: x.s.slice(0, 40), u: x.u, d: x.d });
    });
    out.headlines[sec] = keep.slice(0, per);
  }
  const total = Object.values(out.headlines).reduce((a, b) => a + b.length, 0);
  const c = curated || {};
  if (c.sections && typeof c.sections === 'object') out.sections = c.sections;
  Object.entries(c.images || {}).forEach(([k, v]) => { if (imageExists(v)) out.images[k] = v; else report.push(['images', k, 'MISSING', String(v)]); });
  let note = '';
  if (!total && prev && prev.updated) { out.headlines = prev.headlines || {}; out.updated = prev.updated; note = 'No headlines could be fetched, so the previous headlines were kept.'; }
  return { feed: out, changed: JSON.stringify(out) !== JSON.stringify(prev || null), report, note };
}

function toMarkdown(res) {
  const L = ['### Discover feed', '', '| Section | Search | Result | Items |', '|---|---|---|---|'];
  res.report.forEach(r => L.push('| ' + r.join(' | ') + ' |'));
  L.push('', res.note ? '**' + res.note + '**' : '**Feed updated** ' + res.feed.updated, '', Object.keys(res.feed.headlines || {}).map(k => k + ': ' + res.feed.headlines[k].length).join(' · '));
  return L.join('\n');
}
// Pictures are found by file name, so nothing needs to be edited: feed/img/car.jpg, suv, carEv, bike, scooter, scooterEv, shield (.jpg .jpeg .png .webp).
const IMG_KEYS = ['car', 'suv', 'carEv', 'bike', 'scooter', 'scooterEv', 'shield'];
function autoImages(dir) { const out = {}; IMG_KEYS.forEach(k => { for (const e of ['jpg', 'jpeg', 'png', 'webp']) if (fs.existsSync(path.join(dir, 'img', k + '.' + e))) { out[k] = 'img/' + k + '.' + e; break; } }); return out; }
module.exports = { parseRss, buildFeed, toMarkdown, decode, autoImages };

if (require.main === module) (async () => {
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(feedDir, f), 'utf8')); } catch (e) { return null; } };
  const cfg = read('sources.json') || { queries: {} }, prev = read('feed.json'), curated = read('curated.json') || {};
  curated.images = Object.assign(autoImages(feedDir), curated.images || {});
  const fetchText = async url => { const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (VeloDVault feed builder)' }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); };
  const res = await buildFeed(cfg, fetchText, prev, new Date(), curated, f => /^[a-zA-Z0-9_\-\/]+\.(jpg|jpeg|png|webp)$/.test(f) && fs.existsSync(path.join(feedDir, f)));
  if (!process.argv.includes('--dry') && res.changed) fs.writeFileSync(path.join(feedDir, 'feed.json'), JSON.stringify(res.feed, null, 1) + '\n');
  console.log(toMarkdown(res));
})().catch(e => { console.log('### Discover feed\n\nThe feed builder failed: ' + e.message + '\n\nThe previous feed stays in place.'); });
