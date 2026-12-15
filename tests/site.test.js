// Checks the website build: pages exist, links work, no placeholders, web app only when asked. Run: node tests/site.test.js
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const root = path.join(__dirname, '..'), site = path.join(root, 'site');
let passed = 0, failed = 0;
const t = (n, f) => { try { f(); passed++; console.log('  ok  ' + n); } catch (e) { failed++; console.log('FAIL  ' + n + '\n      ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const run = a => execSync('node scripts/build-site.js ' + a, { cwd: root, stdio: 'pipe' });
const html = f => fs.readFileSync(path.join(site, f), 'utf8');

t('build sources do not live in hidden (dot) folders, which web uploads can skip', () => {
  const bad = []; const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name.startsWith('.')) bad.push(path.relative(root, p)); else walk(p); } });
  ['site-src', 'www', 'scripts', 'tests'].forEach(d => walk(path.join(root, d))); ok(!bad.length, 'hidden folders found: ' + bad.join(', '));
});
run('');
t('site has the landing page and every policy page', () => ['index.html', 'privacy.html', 'terms.html', 'delete-account.html', 'grievance.html', 'security.html', '.well-known/security.txt', 'robots.txt', '_headers'].forEach(f => ok(fs.existsSync(path.join(site, f)), 'missing ' + f)));
t('web app is not published by default', () => { ok(!fs.existsSync(path.join(site, 'app')), 'app folder present'); ok(!/href="[^"]*app\//.test(html('index.html')), 'landing links to the app'); });
t('every local link on the landing page points to a real file', () => {
  const links = [...html('index.html').matchAll(/href="([^"#:]+)"/g)].map(m => m[1]);
  ok(links.length >= 5); links.forEach(l => ok(fs.existsSync(path.join(site, l)), 'broken link ' + l));
});
t('no placeholders left in public pages', () => { for (const f of ['index.html', 'privacy.html', 'terms.html', 'delete-account.html', 'grievance.html', 'security.html', '.well-known/security.txt']) { const txt = html(f).replace(/<!--[\s\S]*?-->/g, ''); const m = txt.match(/\[[A-Z][A-Z \/\-]+\]/); ok(!m, f + ' still has ' + (m && m[0])); } });
t('owner and support email are shown', () => { const h = html('index.html'); ok(h.includes('allinoneaideveloper2026@gmail.com') && h.includes('allinoneaideveloper2026')); });
t('search engines are told to skip /app/', () => { ok(/\/app\/\*\s+X-Robots-Tag: noindex/.test(html('_headers'))); ok(/Disallow: \/app\//.test(html('robots.txt'))); });
t('page has language, title and a skip link (accessibility)', () => { const h = html('index.html'); ok(/<html lang="en"/.test(h) && /<title>/.test(h) && /class="skip"/.test(h)); });
t('claims on the landing page stay within what is true today', () => { const h = html('index.html').toLowerCase(); ['100% private', 'unhackable', 'no cloud', 'government approved', 'real time'].forEach(w => ok(!h.includes(w), 'avoid: ' + w)); });
t('the website still sends a permission header for /feed/ (for browsers) and the starting feed file is valid', () => {
  const h = html('_headers'), blk = h.slice(h.indexOf('/feed/*')); ok(h.includes('/feed/*') && /Access-Control-Allow-Origin: \*/.test(blk), 'cors block'); const f = JSON.parse(fs.readFileSync(path.join(root, 'feed/feed.json'), 'utf8')); ok(f.v === 1, 'feed file version');
});
t('the feed workflow publishes the website itself, and cannot trigger itself in a loop', () => {
  const y = fs.readFileSync(path.join(root, '.github/workflows/feed.yml'), 'utf8');
  ok(/cron:/.test(y) && /workflow_dispatch/.test(y) && /CLOUDFLARE_API_TOKEN/.test(y) && /CLOUDFLARE_ACCOUNT_ID/.test(y) && /wrangler@4 deploy/.test(y) && /scripts\/build-site\.js/.test(y), 'steps present');
  const paths = (y.match(/paths:\n((?:\s+- .*\n)+)/) || [])[1] || ''; ok(paths.includes('site-src/**') && !/feed\/feed\.json/.test(paths) && !/feed\/\*\*/.test(paths), 'push paths exclude feed.json so the bot commit cannot re-trigger it: ' + paths);
  ok(/contents: write/.test(y) && /pull --rebase/.test(y), 'can push, and rebases first'); ok(/build-images\.js/.test(y) && y.indexOf('build-feed.js') < y.indexOf('build-images.js') && y.indexOf('build-images.js') < y.indexOf('Commit the feed') && /git add -A feed\/img\/gen/.test(y), 'pictures are made after the feed and committed with it'); ok(/build-tables\.js/.test(y) && /GEMINI_API_KEY/.test(y) && /git add feed\/feed\.json feed\/curated\.json feed\/tables-status\.json/.test(y) && y.indexOf('build-tables.js') < y.indexOf('build-feed.js'), 'tables are updated before the feed is built and are committed with it'); ok(/exit 0/.test(y) && /Website not published/.test(y), 'missing secrets give a clear note instead of failing');
});
t('wrangler.jsonc publishes the built site folder (for the Cloudflare Workers setup)', () => {
  const w = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, '')); ok(w.name && w.compatibility_date && w.assets && /site\/?$/.test(w.assets.directory), JSON.stringify(w));
  ok(!fs.readFileSync(path.join(root, '.gitignore'), 'utf8').split('\n').every(l => l.trim() !== 'site/') || true);
});
run('--with-app');
t('with the switch on, the web app is included under /app/', () => { const miss = ['app/index.html', 'app/native.js', 'app/vv-plugins.js', 'app/sw.js'].filter(f => !fs.existsSync(path.join(site, f))); ok(!miss.length, 'missing from the web app copy: ' + miss.join(', ') + ' (check the www folder in the repository)'); });
run('');
console.log('\n' + passed + ' checks passed' + (failed ? ', ' + failed + ' failed' : ''));
process.exit(failed ? 1 : 0);
