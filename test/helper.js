'use strict';
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
const ROOT = path.join(__dirname, '..'), SECRET = 'synthetic-test-secret-0123456789abcdef-NOT-REAL';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gb-'));
const port = () => new Promise(r => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
async function boot(env, opt = {}) {
  const p = await port(), dir = env.DATA_DIR === undefined ? tmp() : env.DATA_DIR;
  const e = Object.assign({ PATH: process.env.PATH, PORT: String(p), APP_SECRET: SECRET, DATA_DIR: dir, ALLOW_SIGNUP: '1', CREATE_PER_HOUR: '1000', LOCK_STALE_MS: '2000' }, env);
  Object.keys(e).forEach(k => e[k] === null && delete e[k]);
  const c = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: e }); let log = ''; c.stdout.on('data', d => log += d); c.stderr.on('data', d => log += d);
  const url = 'http://127.0.0.1:' + p; for (let i = 0; i < 100; i++) { try { await fetch(url + '/api/health'); break; } catch (x) { await new Promise(r => setTimeout(r, 50)); } }
  if (c.exitCode !== null) throw Error('test server did not start (port in use?): ' + log.slice(0, 300)); // වෙන test server එකකට කතා කරන්නේ නැහැ
  const call = async (m, pth, { token, body, headers } = {}) => {
    const r = await fetch(url + pth, { method: m, headers: Object.assign({}, token ? { authorization: 'Bearer ' + token } : {}, body !== undefined ? { 'content-type': 'application/json' } : {}, headers), body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (x) { /* */ } return { s: r.status, j, t, h: r.headers };
  };
  return { url, dir, call, get: (p2, token, headers) => call('GET', p2, { token, headers }), post: (p2, token, body, headers) => call('POST', p2, { token, body: body || {}, headers }), log: () => log, child: c,
    stop: sig => new Promise(r => { if (c.exitCode !== null || c.signalCode) return r(); c.on('exit', r); c.kill(sig || 'SIGTERM'); }) };
}
let n = 0; const uid = () => 'u' + (++n) + '-' + Math.random().toString(36).slice(2), nonce = () => 'nonce_' + (++n) + '_' + 'x'.repeat(24);
const mk = async (s, homeName, name) => (await s.post('/api/household', null, { homeName, name, consent: true, nonce: nonce() })).j;
const inv = async (s, owner, name) => { const c = (await s.post('/api/invite', owner.token)).j.code; return (await s.post('/api/join', null, { code: c, name, consent: true, nonce: nonce() })).j; };
const op = (s, token, ...ops) => s.post('/api/ops', token, { ops: ops.map(o => Object.assign({ uid: uid(), date: today(), ts: Date.now() }, o)) });
const today = () => require('../public/core.js').localDate();
const legacy = () => { // සම්පූර්ණයෙන්ම හදපු (ඇත්ත නොවන) පවුලක්
  const d = today(), m = d.slice(0, 7);
  return { schema: 3, version: 271, monthKey: m, shopDay: 25, monthStart: { rice: 9 }, spend: { [m]: 12345.5, '2025-12': 777.25 },
    items: [{ id: 'rice', name: 'හාල්', cat: 'ධාන්‍ය වර්ග', unit: 'kg', qty: 7.25, monthly: 10, price: 230, hist: [{ d: '2026-01-02', p: 220 }, { d: '2026-02-02', p: 230 }] },
      { id: 'x-tile', name: 'ටයිල් ක්ලීනර් TEST', cat: 'පිරිසිදු කරන ද්‍රව්‍ය', unit: 'බෝතල්', qty: 1, onlyOut: true },
      { id: 'x-carrot', name: 'කැරට් TEST', cat: 'එළවළු', unit: 'kg', qty: 0.5 },
      { id: 'x-med', name: 'TEST බෙහෙත', cat: 'බෙහෙත්', qty: 20, doses: [{ time: '08:00', qty: 1, who: 'TEST' }] }],
    log: [{ d, id: 'rice', n: 'හාල්', delta: -1, why: 'use', by: 'TEST' }], requests: [{ rid: 'r1', text: 'TEST request', by: 'TEST', ts: 1, done: false }], ticks: {}, recipes: [{ rid: 'rc-a', name: 'TEST බත්', items: [{ id: 'rice', qty: 0.5 }] }],
    bills: [{ bid: 'b1', name: 'TEST බිල', day: 10, amount: 1000, paid: { [m]: { amount: 990 } } }], gas: { history: ['2026-01-01'], days: 45, spend: {} }, budget: { total: 50000, cats: {} }, plan: {}, doseLog: {}, aisles: {}, waste: [], seenOps: ['old-op-1'] };
};
module.exports = { ROOT, SECRET, tmp, boot, mk, inv, op, uid, nonce, today, legacy };
