// A stand-in for the board dashboard's /api/innri/* routes, with fixed answers,
// so the Node and PHP websites can be compared against exactly the same thing.
import { createServer } from 'node:http';

const KEY = process.env.INNRI_LYKILL;
const PORT = Number(process.env.PORT ?? 3399);
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const log = [];

const statusFor = (email) =>
  email.startsWith('member') ? { status: 'member', since: '2026-09-04', name: 'Jón Jónsson' }
  : email.startsWith('pending') ? { status: 'pending' }
  : email.startsWith('declined') ? { status: 'declined' }
  : email.startsWith('broken') ? null
  : { status: 'none' };

createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks).toString('utf8');
  const url = new URL(req.url, 'http://x');
  log.push(`${req.method} ${url.pathname}${url.search} ${body}`);
  const json = (s, d) => { res.writeHead(s, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(d)); };
  if (url.pathname === '/__log') { res.end(log.join('\n')); log.length = 0; return; }
  if (req.headers['x-innri-lykill'] !== KEY) return json(401, { error: 'bad key' });
  const email = url.searchParams.get('email') ?? '';
  switch (`${req.method} ${url.pathname}`) {
    case 'POST /api/innri/umsokn': {
      const b = JSON.parse(body);
      if (b.email.startsWith('dupkt')) return json(409, { field: 'kennitala' });
      if (b.email.startsWith('dup')) return json(409, {});
      if (b.email.startsWith('crashapp')) return json(500, { error: 'x' });
      return json(201, { ok: true });
    }
    case 'GET /api/innri/adild': {
      if (email.startsWith('crashlogin')) return json(502, {});
      const s = statusFor(email);
      return s ? json(200, s) : json(404, {});
    }
    case 'GET /api/innri/yfirlit': {
      const s = statusFor(email);
      if (!s || s.status !== 'member') return json(200, s ?? { status: 'none' });
      return json(200, { ...s, attendance: { total: 2, this_year: 2, recent: [] }, extra: {}, nested: { empty: {}, list: [], n: 1.5, z: 0, u: 'ð “quote” / é   😀' }, tournaments: [], totals: {} });
    }
    case 'POST /api/innri/ursogn': return JSON.parse(body).email.startsWith('gone') ? json(404, {}) : json(200, { ok: true });
    case 'GET /api/innri/frettir': return json(200, [{ slod: 'fyrsta', dags: '2026-11-01', titill: 'Fyrsta frétt / “ný”', efni: ['Halló', { titill: 'Listi', listi: ['a', 'b'] }], mynd: 'api/frettir/mynd/1', tomt: {} }]);
    case 'GET /api/innri/vidburdir': return json(200, [{ dags: '2026-12-03', tegund: 'commander', heiti: 'Commander-kvöld', klukkan: '19:00–22:00', stadur: 'Edinborgarhúsið', texti: '', tengill: '' }]);
    case 'GET /api/innri/frettir/mynd/1': res.writeHead(200, { 'content-type': 'image/png' }); return res.end(PNG);
    case 'GET /api/innri/frettir/mynd/2': res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<p>nope</p>');
    default: return json(404, { error: 'nf' });
  }
}).listen(PORT, '127.0.0.1');
