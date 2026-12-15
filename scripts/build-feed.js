// VV-VERSION 1.15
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
const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'its', 'new', 'now', 'has', 'have', 'will', 'into', 'than', 'how', 'why', 'what', 'india', 'indian', 'says', 'said', 'amid', 'over', 'after', 'before', 'more', 'most', 'best', 'top']);
const tokens = t => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));
function similar(a, b) { let n = 0; a.forEach(w => { if (b.has(w)) n++; }); return n >= 3 && n / Math.min(a.size, b.size) >= 0.6; }
// Groups the same story reported by several outlets. n = how many different outlets, o = their names. The newest item represents the group.
function cluster(items) {
  const groups = [];
  items.slice().sort((a, b) => ((b.d || '') < (a.d || '') ? -1 : 1)).forEach(x => {
    const tk = tokens(x.t), g = groups.find(g => similar(g.tk, tk));
    if (g) { if (!g.o.includes(x.s)) g.o.push(x.s); } else groups.push({ tk, t: x.t, s: x.s, u: x.u, d: x.d, o: [x.s] });
  });
  return groups.map(g => ({ t: g.t.slice(0, 140), s: g.s.slice(0, 40), u: g.u, d: g.d, n: g.o.length, o: g.o.slice(0, 4).map(v => v.slice(0, 30)) }));
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function monthVars(now) { const at = n => { const t = now.getUTCFullYear() * 12 + now.getUTCMonth() - n; return [Math.floor(t / 12), t % 12]; }, [y0, m0] = at(0), [y1, m1] = at(1), [y2, m2] = at(2); return { m0: MONTHS[m0], y0, m1: MONTHS[m1], y1, m2: MONTHS[m2], y2 }; }
const REPORT_WORDS = { cars: /(sales|selling|sold|top ?\d+|best)/i, bikes: /(sales|selling|sold|top ?\d+|best)/i, ev: /(sales|selling|sold|registration|top ?\d+|best)/i, ins: /(claim|settlement|ratio|irdai)/i, launch: /(launch|unveil|debut|upcoming)/i };

async function buildFeed(cfg, fetchText, prev, now, curated, imageExists) {
  const out = { v: 1, updated: now.toISOString(), headlines: {}, trending: {}, reports: {}, sections: {}, images: {} }, report = [];
  const days = cfg.maxAgeDays || 14, per = cfg.maxPerSection || 6, block = (cfg.blockWords || []).map(w => String(w).toLowerCase()), placed = [];
  const rss = q => 'https://news.google.com/rss/search?q=' + encodeURIComponent(q) + '&hl=en-IN&gl=IN&ceid=IN:en';
  const get = async (sec, q, label) => { try { const items = parseRss(await fetchText(rss(q))); report.push([sec, label + q.replace(/ when:\d+d$/, ''), 'ok', String(items.length)]); return items; } catch (e) { report.push([sec, label + q.replace(/ when:\d+d$/, ''), 'FAILED', String(e.message).slice(0, 60)]); return []; } };
  const ok = x => !block.some(w => x.t.toLowerCase().includes(w));
  for (const sec of Object.keys(cfg.queries || {})) {
    let all = [];
    for (const q of cfg.queries[sec]) all = all.concat(await get(sec, q + ' when:' + days + 'd', ''));
    const groups = cluster(all.filter(x => ok(x) && (!x.d || now - Date.parse(x.d) <= days * 864e5))).filter(g => !placed.some(p => similar(p, tokens(g.t))));
    const list = groups.slice(0, per); list.forEach(g => placed.push(tokens(g.t)));
    out.headlines[sec] = list;
    out.trending[sec] = list.slice().sort((a, b) => b.n - a.n || ((b.d || '') < (a.d || '') ? -1 : 1)).slice(0, 5);
  }
  const mv = monthVars(now), monthRe = new RegExp('\\b(' + [mv.m1, mv.m1.slice(0, 3), mv.m2, mv.m2.slice(0, 3), mv.m0, mv.m0.slice(0, 3)].join('|') + ')\\b', 'i');
  for (const sec of Object.keys(cfg.reports || {})) {
    let all = [];
    for (const q of cfg.reports[sec]) all = all.concat(await get(sec, q.replace(/\{(m[012]|y[012])\}/g, (_, k) => mv[k]) + ' when:45d', 'report: '));
    const want = REPORT_WORDS[sec] || /./, needMonth = sec !== 'ins';
    out.reports[sec] = cluster(all.filter(x => ok(x) && want.test(x.t) && (!needMonth || monthRe.test(x.t)) && (!x.d || now - Date.parse(x.d) <= 45 * 864e5))).slice(0, 4);
  }
  const total = Object.values(out.headlines).reduce((a, b) => a + b.length, 0);
  const c = curated || {};
  if (c.sections && typeof c.sections === 'object') out.sections = c.sections;
  Object.entries(c.images || {}).forEach(([k, v]) => { if (imageExists(v)) out.images[k] = v; else report.push(['images', k, 'MISSING', String(v)]); });
  let note = '';
  if (!total && prev && prev.updated) { out.headlines = prev.headlines || {}; out.trending = prev.trending || {}; out.reports = prev.reports || {}; out.updated = prev.updated; note = 'No headlines could be fetched, so the previous headlines were kept.'; }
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
module.exports = { parseRss, buildFeed, toMarkdown, decode, autoImages, cluster, similar, tokens, monthVars };

if (require.main === module) (async () => {
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(feedDir, f), 'utf8')); } catch (e) { return null; } };
  const cfg = read('sources.json') || { queries: {} }, prev = read('feed.json'), curated = read('curated.json') || {};
  curated.images = Object.assign(autoImages(feedDir), curated.images || {});
  const fetchText = async url => { const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (VeloDVault feed builder)' }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); };
  const res = await buildFeed(cfg, fetchText, prev, new Date(), curated, f => /^[a-zA-Z0-9_\-\/]+\.(jpg|jpeg|png|webp)$/.test(f) && fs.existsSync(path.join(feedDir, f)));
  if (!process.argv.includes('--dry') && res.changed) fs.writeFileSync(path.join(feedDir, 'feed.json'), JSON.stringify(res.feed, null, 1) + '\n');
  console.log(toMarkdown(res));
})().catch(e => { console.log('### Discover feed\n\nThe feed builder failed: ' + e.message + '\n\nThe previous feed stays in place.'); });
