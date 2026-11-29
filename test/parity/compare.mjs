// Sends the same requests to the Node website and the PHP website and reports
// every difference in status, headers and body. Usage:
//   node compare.mjs <nodePort> <phpPort> <suite: remote|local>
import { request } from 'node:http';

const [A, B, SUITE] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4] ?? 'remote'];
const HEADERS = ['content-type', 'cache-control', 'location', 'set-cookie', 'content-range', 'accept-ranges',
  'x-content-type-options', 'referrer-policy', 'x-frame-options', 'permissions-policy', 'content-security-policy'];

function kt(dd, mm, yy, century) { // a valid kennitala: DDMMYY + 2 digits + check + century
  for (let r = 20; r < 99; r++) {
    const s = `${dd}${mm}${yy}${r}`;
    const sum = [3, 2, 7, 6, 5, 4, 3, 2].reduce((a, w, i) => a + w * Number(s[i]), 0);
    const c = (11 - (sum % 11)) % 11;
    if (c !== 10) return `${s}${c}${century}`;
  }
}
const ADULT = kt('01', '01', '90', 9), ADULT2 = kt('15', '06', '85', 9), MINOR = kt('03', '04', '15', 0);

function hit(port, { method = 'GET', path, headers = {}, body }, jar) {
  return new Promise((resolve, reject) => {
    const h = { host: `127.0.0.1:${port}`, 'x-real-ip': `ip-${count}`, ...headers };
    if (h.origin) h.origin = h.origin.replace('PORT', port);
    if (jar.cookie) h.cookie = jar.cookie;
    let data = body;
    if (body !== undefined && typeof body !== 'string') { data = JSON.stringify(body); h['content-type'] ??= 'application/json'; }
    if (data !== undefined) h['content-length'] = Buffer.byteLength(data);
    const req = request({ host: '127.0.0.1', port, method, path, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const sc = res.headers['set-cookie'];
        if (sc) { const v = sc[0].split(';')[0]; jar.cookie = v.endsWith('=') ? undefined : v; }
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      });
    });
    req.on('error', reject);
    if (data !== undefined) req.write(data);
    req.end();
  });
}

const norm = (s) => String(s ?? '').replace(/\?v=[0-9a-z]+/g, '?v=V').replace(/spv_session=[0-9a-f]{64}/g, 'spv_session=TOKEN');
const jars = {};
let diffs = 0, count = 0;

async function step(name, req, user = 'anon') {
  jars[user] ??= [{}, {}];
  const [ra, rb] = [await hit(A, req, jars[user][0]), await hit(B, req, jars[user][1])];
  count++;
  const out = [];
  if (ra.status !== rb.status) out.push(`status ${ra.status} ≠ ${rb.status}`);
  for (const h of HEADERS) {
    const [va, vb] = [norm([].concat(ra.headers[h] ?? []).join(' | ')), norm([].concat(rb.headers[h] ?? []).join(' | '))];
    if (va !== vb) out.push(`${h}: «${va}» ≠ «${vb}»`);
  }
  const binary = /^(image|video|font)\//.test(ra.headers['content-type'] ?? '');
  if (binary ? !ra.body.equals(rb.body) : norm(ra.body.toString('utf8')) !== norm(rb.body.toString('utf8'))) {
    out.push(binary ? `body differs (${ra.body.length} vs ${rb.body.length} bytes)` :
      `body:\n    node: ${norm(ra.body.toString('utf8')).slice(0, 400)}\n    php:  ${norm(rb.body.toString('utf8')).slice(0, 400)}`);
  }
  if (out.length) { diffs++; console.log(`✗ ${name} [${ra.status}]\n  ${out.join('\n  ')}`); }
  else console.log(`✓ ${name} [${ra.status}]`);
}

const form = (o) => ({ headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
const app = (email, extra = {}) => ({ name: 'Jón Jónsson', kennitala: ADULT, email, password: 'langtlykilord1', consent: true, interests: ['magic', 'x', 'bordspil'], phone: '8881234', message: 'Halló', ...extra });

if (SUITE === 'remote' || SUITE === 'local') {
  // Pages and files
  for (const p of ['/', '/en', '/frettir', '/en/news', '/ganga-i-felagid', '/en/join', '/personuvernd', '/en/privacy', '/innskraning', '/en/login',
    '/felagar', '/en/members', '/felagar/', '/index.html', '/styles.css', '/site.js', '/efni.json', '/favicon.svg', '/robots.txt',
    '/sitemap.xml', '/nope', '/img', '/img/', '/img/hero.jpg', '/img/fjord.svg', '/fonts/inter-latin-400-normal.woff2', '/skjol/samthykktir-spilafelag-vestfjarda.pdf',
    '/../package.json', '/%2e%2e/package.json', '/%E0%A4%A', '/%zz', '/server.js', '/app/db.php', '/data/vefur.db', '/en/', '/?x=1', '/frettir?a=b#c',
    '/%C3%BE', '/a/../frettir', '/en/./news', '/img/../../../etc/passwd', '/..', '/img/..'])
    await step(`GET ${p}`, { path: p });
  await step('HEAD /', { method: 'HEAD', path: '/' });
  await step('POST / → 405', { method: 'POST', path: '/', body: {} });
  await step('video range 0-1', { path: '/img/hero.mp4', headers: { range: 'bytes=0-1' } });
  await step('video range suffix', { path: '/img/hero.mp4', headers: { range: 'bytes=-10' } });
  await step('video range bad', { path: '/img/hero.mp4', headers: { range: 'bytes=999999999-' } });

  // API, signed out
  for (const p of ['/api/frettir', '/api/vidburdir', '/api/frettir/mynd/1', '/api/frettir/mynd/2', '/api/frettir/mynd/abc', '/api/nope', '/api/eg', '/api/yfirlit', '/api/frettir/'])
    await step(`GET ${p}`, { path: p });
  await step('GET /api/eg (en)', { path: '/api/eg', headers: { 'x-lang': 'en' } });
  await step('POST bad origin', { method: 'POST', path: '/api/innskraning', headers: { origin: 'https://evil.example' }, body: {} });
  await step('POST good origin, nope', { method: 'POST', path: '/api/nope', headers: { origin: 'http://127.0.0.1:PORT' }, body: {} });
  await step('POST origin null', { method: 'POST', path: '/api/innskraning', headers: { origin: 'null' }, body: {} });

  // Applications
  await step('umsokn {}', { method: 'POST', path: '/api/umsokn', body: {} });
  await step('umsokn {} en', { method: 'POST', path: '/api/umsokn', headers: { 'x-lang': 'en' }, body: {} });
  await step('umsokn []', { method: 'POST', path: '/api/umsokn', body: '[]', headers: { 'content-type': 'application/json' } });
  await step('umsokn null', { method: 'POST', path: '/api/umsokn', body: 'null', headers: { 'content-type': 'application/json' } });
  await step('umsokn bad json', { method: 'POST', path: '/api/umsokn', body: '{nope', headers: { 'content-type': 'application/json' } });
  await step('umsokn too large', { method: 'POST', path: '/api/umsokn', body: JSON.stringify({ x: 'a'.repeat(40000) }), headers: { 'content-type': 'application/json' } });
  await step('umsokn honeypot', { method: 'POST', path: '/api/umsokn', body: app('bot@x.is', { website: 'http://spam' }) });
  await step('umsokn bad kt, bad email, short pw', { method: 'POST', path: '/api/umsokn', body: app('nope', { kennitala: '0101901234', password: 'short' }) });
  await step('umsokn minor w/o guardian', { method: 'POST', path: '/api/umsokn', body: app('minor@x.is', { kennitala: MINOR }) });
  await step('umsokn types', { method: 'POST', path: '/api/umsokn', body: app('  Types@X.is ', { name: 123, consent: 'on', phone: true, message: ['a', null, 'b'], interests: 'magic' }) });
  await step('umsokn padded unicode', { method: 'POST', path: '/api/umsokn', body: app('member1@x.is', { name: '  Þóra Ðoe ﻿', kennitala: ADULT.slice(0, 6) + '-' + ADULT.slice(6) }) });
  await step('umsokn same email again', { method: 'POST', path: '/api/umsokn', body: app('MEMBER1@x.is', { kennitala: ADULT2 }) });
  await step('umsokn minor ok', { method: 'POST', path: '/api/umsokn', body: app('pending1@x.is', { kennitala: MINOR, guardian_name: 'Mamma', guardian_contact: '5551234' }) });
  await step('umsokn member2', { method: 'POST', path: '/api/umsokn', body: app('member2@x.is', { kennitala: ADULT2 }) });
  if (SUITE === 'remote') {
    await step('umsokn dup (remote)', { method: 'POST', path: '/api/umsokn', body: app('dup@x.is', { kennitala: kt('20', '02', '80', 9) }) });
    await step('umsokn dupkt (remote)', { method: 'POST', path: '/api/umsokn', body: app('dupkt@x.is', { kennitala: kt('21', '02', '80', 9) }) });
    await step('umsokn crash (remote)', { method: 'POST', path: '/api/umsokn', body: app('crashapp@x.is', { kennitala: kt('22', '02', '80', 9) }) });
    await step('umsokn declined', { method: 'POST', path: '/api/umsokn', body: app('declined@x.is', { kennitala: kt('23', '02', '80', 9) }) });
    await step('umsokn crashlogin', { method: 'POST', path: '/api/umsokn', body: app('crashlogin@x.is', { kennitala: kt('24', '02', '80', 9) }) });
    await step('umsokn gone', { method: 'POST', path: '/api/umsokn', body: app('member-gone@x.is', { kennitala: kt('25', '02', '80', 9) }) });
  } else {
    await step('umsokn same kt (local)', { method: 'POST', path: '/api/umsokn', body: app('other@x.is', { kennitala: ADULT2 }) });
  }
  await step('form umsokn ok en', { method: 'POST', path: '/api/umsokn', ...form({ name: 'Form Person', kennitala: kt('26', '02', '80', 9), email: 'member3@x.is', password: 'langtlykilord1', password2: 'langtlykilord1', consent: 'on', interests: 'magic', lang: 'en' }) });
  await step('form umsokn bad', { method: 'POST', path: '/api/umsokn', ...form({ name: 'F', email: 'x', password: 'a', password2: 'b' }) });
  await step('form umsokn bad en', { method: 'POST', path: '/api/umsokn', ...form({ name: 'F', email: 'x', password: 'a', lang: 'en' }) });

  if (SUITE === 'local') {
    const { DatabaseSync } = await import('node:sqlite');
    for (const f of process.env.DBS.split(',')) new DatabaseSync(f).exec("UPDATE members SET status='approved', approved_at='2026-11-29 10:00:00' WHERE email IN ('member1@x.is','member2@x.is','member3@x.is')");
  }

  // Logins
  await step('login unknown', { method: 'POST', path: '/api/innskraning', body: { email: 'nobody@x.is', password: 'x' } });
  await step('login wrong pw', { method: 'POST', path: '/api/innskraning', body: { email: 'member1@x.is', password: 'wrongwrong' } });
  await step('login pending', { method: 'POST', path: '/api/innskraning', body: { email: 'pending1@x.is', password: 'langtlykilord1' } });
  if (SUITE === 'remote') {
    await step('login declined', { method: 'POST', path: '/api/innskraning', body: { email: 'declined@x.is', password: 'langtlykilord1' } });
    await step('login crash', { method: 'POST', path: '/api/innskraning', body: { email: 'crashlogin@x.is', password: 'langtlykilord1' } });
  }
  await step('login member1 (caps)', { method: 'POST', path: '/api/innskraning', body: { email: ' Member1@X.is ', password: 'langtlykilord1' } }, 'm1');
  await step('eg', { path: '/api/eg' }, 'm1');
  await step('yfirlit', { path: '/api/yfirlit' }, 'm1');
  await step('felagar page', { path: '/felagar' }, 'm1');
  await step('innskraning → felagar', { path: '/innskraning' }, 'm1');
  await step('en/login → en/members', { path: '/en/login' }, 'm1');
  await step('logout', { method: 'POST', path: '/api/utskraning' }, 'm1');
  await step('eg after logout', { path: '/api/eg' }, 'm1');
  await step('form login en', { method: 'POST', path: '/api/innskraning', ...form({ email: 'member2@x.is', password: 'langtlykilord1', lang: 'en' }) }, 'm2');
  await step('form login bad', { method: 'POST', path: '/api/innskraning', ...form({ email: 'member2@x.is', password: 'nope' }) });
  await step('ursogn wrong pw', { method: 'POST', path: '/api/ursogn', body: { password: 'nope' } }, 'm2');
  await step('ursogn ok', { method: 'POST', path: '/api/ursogn', body: { password: 'langtlykilord1' } }, 'm2');
  await step('eg after ursogn', { path: '/api/eg' }, 'm2');
  await step('ursogn signed out', { method: 'POST', path: '/api/ursogn', body: { password: 'x' } });
  // Throttle: login + leaving share 10 tries per 15 min per IP; we've used some already.
  for (let i = 0; i < 12; i++) await step(`login flood ${i}`, { method: 'POST', path: '/api/innskraning', headers: { 'x-real-ip': 'flood' }, body: { email: 'nobody@x.is', password: 'x' } });
  // Applications: 10 per hour.
  for (let i = 0; i < 12; i++) await step(`umsokn flood ${i}`, { method: 'POST', path: '/api/umsokn', headers: { 'x-real-ip': 'flood2' }, body: {} });
}

console.log(`\n${count} requests, ${diffs} with differences`);
process.exit(diffs ? 1 : 0);
