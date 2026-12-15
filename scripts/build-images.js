// VV-VERSION 1.15
// Makes a small AI picture for each top story in feed/feed.json and records it as item.img.
// Uses Cloudflare Workers AI (FLUX.1 schnell): the free plan includes 10,000 "neurons" a day, about 170 pictures, and this uses a handful.
// The prompt describes only the SCENE (for example "electric vehicle at a charging station"). Brand names, model names and
// headline words are never put in the prompt, so pictures cannot show logos or misrepresent a real model. Pictures are cached
// in feed/img/gen so each story is generated once. Without credentials nothing is generated; cached pictures are still used.
// Usage: node scripts/build-images.js
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), feedDir = path.join(root, 'feed'), genDir = path.join(feedDir, 'img', 'gen');
const SECTIONS = ['launch', 'cars', 'bikes', 'ev', 'ins'];

const idFor = url => crypto.createHash('sha1').update(String(url)).digest('hex').slice(0, 10);

// Ordered rules: the first match decides the scene. Only generic words, never brands or models.
const SCENES = [
  [/\b(ev|evs|electric|battery|charging|kwh|range)\b/i, 'an electric car plugged in at a modern charging station'],
  [/\b(scooter|scooty|moped)\b/i, 'a scooter riding through a busy city street'],
  [/\b(motorcycle|motorbike|bike|bikes|cruiser|himalayan|pulsar|splendor)\b/i, 'a motorcycle riding on an open scenic highway'],
  [/\b(suv|crossover|4x4|offroad|off-road)\b/i, 'an SUV driving on a scenic mountain road'],
  [/\b(truck|trucks|commercial|tempo|goods|bus)\b/i, 'a delivery truck on a highway'],
  [/\b(insurance|claim|claims|policy|premium|irdai|accident|court|compensation|liability|renewal)\b/i, 'a large protective shield over a car on a road'],
  [/\b(sales|sold|registrations|market share|record|growth|units)\b/i, 'rising bar charts beside a car showroom'],
  [/\b(luxury|premium|sedan|limousine)\b/i, 'a premium sedan on a city street at night with soft lights'],
  [/\b(launch|launched|unveil|unveiled|reveal|revealed|debut|debuts|showcase|showcases|upcoming|spotted)\b/i, 'a brand new car being unveiled on a stage under soft spotlights']
];
const DEFAULT_SCENE = { launch: 'a brand new car being unveiled on a stage under soft spotlights', cars: 'a hatchback car on a city road', bikes: 'a motorcycle on a road', ev: 'an electric scooter in a city', ins: 'a large protective shield over a car on a road' };
const MOODS = ['at sunrise', 'at golden hour', 'on a clear sunny day', 'at dusk', 'on a fresh rainy morning', 'under a bright blue sky'];
const STYLE = 'flat vector illustration, soft indigo and cyan color palette, clean shapes, wide 16:9 composition, no text, no letters, no logos, no brand names, no license plates, no people, generic unbranded design';

function sceneFor(title, section) { for (const [re, s] of SCENES) if (re.test(title)) return s; return DEFAULT_SCENE[section] || DEFAULT_SCENE.cars; }
function promptFor(item, section) { const id = idFor(item.u), mood = MOODS[parseInt(id.slice(0, 4), 16) % MOODS.length]; return 'An illustration of ' + sceneFor(item.t, section) + ' ' + mood + ', ' + STYLE; }

// Which stories get a picture this run: the top trending ones, the newest reports, then the newest headlines. Skips ones already done.
function pick(feed, have, max) {
  const out = [], seen = new Set();
  const add = (it, section) => { if (!it || !it.u) return; const id = idFor(it.u); if (seen.has(id) || have.has(id)) return; seen.add(id); out.push({ id, item: it, section }); };
  for (const lists of [['trending', 2], ['reports', 2], ['headlines', 2]]) for (const sec of SECTIONS) ((feed[lists[0]] || {})[sec] || []).slice(0, lists[1]).forEach(it => add(it, sec));
  return out.slice(0, max);
}

async function generate(prompt, seed, creds, fetchFn) {
  const r = await fetchFn('https://api.cloudflare.com/client/v4/accounts/' + creds.account + '/ai/run/@cf/black-forest-labs/flux-1-schnell', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + creds.token }, body: JSON.stringify({ prompt, steps: 4, seed }) });
  if (r.status === 401 || r.status === 403) { const e = new Error('AUTH'); e.code = 'AUTH'; throw e; }
  if (r.status === 429) { const e = new Error('QUOTA'); e.code = 'QUOTA'; throw e; }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json(), b64 = (j && j.result && j.result.image) || (j && j.image);
  if (!b64 || typeof b64 !== 'string') throw new Error('no image in the answer');
  const buf = Buffer.from(b64, 'base64'); if (buf.length < 1000 || !(buf[0] === 0xff && buf[1] === 0xd8) && !(buf[0] === 0x89 && buf[1] === 0x50)) throw new Error('the answer was not a picture');
  return buf;
}

// Crops to 16:9 and shrinks for mobile data using ImageMagick (present on GitHub runners). Falls back to the original if it is already small.
function shrink(buf, run) {
  const tmp = path.join(require('os').tmpdir(), 'vv-' + crypto.randomBytes(4).toString('hex')), a = tmp + '-in', b = tmp + '-out.jpg';
  try { fs.writeFileSync(a, buf); (run || ((cmd, args) => execFileSync(cmd, args, { stdio: 'ignore' })))('convert', [a, '-resize', '640x360^', '-gravity', 'center', '-extent', '640x360', '-quality', '72', '-strip', b]); const o = fs.readFileSync(b); return o.length > 1000 ? o : (buf.length <= 150000 ? buf : null); }
  catch (e) { return buf.length <= 150000 ? buf : null; }
  finally { [a, b].forEach(f => { try { fs.unlinkSync(f); } catch (e) { /* ignore */ } }); }
}

// Adds item.img for every item whose picture exists. Returns how many items now have one.
function apply(feed, have) { let n = 0; for (const key of ['headlines', 'trending', 'reports']) for (const sec of Object.keys(feed[key] || {})) (feed[key][sec] || []).forEach(it => { const id = idFor(it.u), f = have.get(id); if (f) { it.img = 'img/gen/' + f; n++; } else delete it.img; }); return n; }

async function run({ feed, dir, creds, fetchFn, max, now, shrinkFn }) {
  const report = [], man = (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')); } catch (e) { return {}; } })();
  fs.mkdirSync(dir, { recursive: true });
  const have = new Map(fs.readdirSync(dir).filter(f => /^[a-f0-9]{10}\.(jpg|png)$/.test(f)).map(f => [f.slice(0, 10), f]));
  if (!creds || !creds.token || !creds.account) report.push(['all', 'skipped', 'CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID is not set: no new pictures (cached ones are still used)']);
  else {
    for (const c of pick(feed, have, max || 6)) {
      try { const raw = await generate(promptFor(c.item, c.section), parseInt(c.id.slice(0, 6), 16), creds, fetchFn), img = (shrinkFn || shrink)(raw); if (!img) { report.push([c.section, c.id, 'skipped: picture too large']); continue; }
        fs.writeFileSync(path.join(dir, c.id + '.jpg'), img); have.set(c.id, c.id + '.jpg'); report.push([c.section, c.id, 'created (' + Math.round(img.length / 1024) + ' KB)']); }
      catch (e) { if (e.code === 'AUTH') { report.push(['all', 'stopped', 'Cloudflare refused the token. Give it the permissions Workers AI Read and Edit (see docs/AI-IMAGES.md)']); break; } if (e.code === 'QUOTA') { report.push(['all', 'stopped', 'today\u2019s free allowance is used up; the rest will be made in later runs']); break; } report.push([c.section, c.id, 'failed: ' + String(e.message).slice(0, 60)]); }
    }
  }
  const used = apply(feed, have), today = (now || new Date()).toISOString().slice(0, 10);
  const live = new Set(); for (const key of ['headlines', 'trending', 'reports']) for (const sec of Object.keys(feed[key] || {})) (feed[key][sec] || []).forEach(it => live.add(idFor(it.u)));
  live.forEach(id => { if (have.has(id)) man[id] = today; });
  for (const [id, f] of have) { const seen = man[id] || today; if (!live.has(id) && (Date.parse(today) - Date.parse(seen)) / 864e5 > 5) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* ignore */ } have.delete(id); delete man[id]; report.push(['cleanup', id, 'removed (not in the feed for 5 days)']); } else if (!man[id]) man[id] = today; }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(man, null, 1) + '\n');
  return { feed, report, used, files: have.size };
}

function toMarkdown(res) { return ['### Story pictures', '', '| Section | Story | Result |', '|---|---|---|'].concat(res.report.map(r => '| ' + r.join(' | ') + ' |')).concat(['', '**' + res.used + ' story cards have a picture; ' + res.files + ' pictures are stored.**']).join('\n'); }
module.exports = { idFor, sceneFor, promptFor, pick, generate, shrink, apply, run, toMarkdown };

if (require.main === module) (async () => {
  const fp = path.join(feedDir, 'feed.json'); let feed; try { feed = JSON.parse(fs.readFileSync(fp, 'utf8')); } catch (e) { console.log('### Story pictures\n\nNo feed file to work on.'); return; }
  const res = await run({ feed, dir: genDir, creds: { token: process.env.CLOUDFLARE_API_TOKEN, account: process.env.CLOUDFLARE_ACCOUNT_ID }, fetchFn: (u, o) => fetch(u, Object.assign({ signal: AbortSignal.timeout(60000) }, o)) });
  fs.writeFileSync(fp, JSON.stringify(res.feed, null, 1) + '\n'); console.log(toMarkdown(res));
})().catch(e => console.log('### Story pictures\n\nThe picture step failed: ' + e.message + '\n\nThe feed is published without new pictures.'));
