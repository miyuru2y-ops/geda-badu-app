// ගෙදර බඩු — public server (v4): ගෙවල් ගොඩක්, එකින් එකට සම්පූර්ණයෙන්ම වෙන් වෙලා.
// Node විතරයි, npm packages නැහැ.
//
// Environment variables (නැත්නම් server එක දත්ත දෙන්නේ නැහැ — fail closed):
//   APP_SECRET        අනිවාර්යයි. අහඹු අකුරු 32+ (openssl rand -hex 32). වෙනස් කළොත් දැනට ඉන්න කාටවත් ඇතුළු වෙන්න බැහැ.
//   DATA_DIR          අනිවාර්යයි. Persistent volume එකක්.
//   ALLOW_SIGNUP=1    නැත්නම් අලුත් ගෙවල් හදන්න බැහැ (ඉන්න ගෙවල් වැඩ කරනවා).
//   TRUST_PROXY       ඉස්සරහ තියෙන reverse proxy ගණන (Coolify/Traefik = 1). default 0.
//   MAX_HOUSEHOLDS    default 500
//   AI_PUBLIC_ENABLED=1 + GEMINI_API_KEY/ANTHROPIC_API_KEY   default OFF. ගෙදරකට AI_HOUSEHOLD_LIMIT (default 10), ඔක්කොටම AI_DAILY_LIMIT (60).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const core = require('./public/core.js');
const { Store, Lock, Fail, safeJson } = require('./lib/store.js');

const env = process.env;
const PORT = env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const TZ = env.TZ_NAME || core.TZ;
const HOPS = Math.max(0, parseInt(env.TRUST_PROXY || '0', 10) || 0);
const LOCK_STALE = Math.max(1000, parseInt(env.LOCK_STALE_MS || '20000', 10) || 20000);
const today = () => core.localDate(new Date(), TZ);
const VERSION = require('./package.json').version;

// ---------- configuration: එකක් හරි අඩු නම් API එක 503 ----------
let store = null, ai = null, lock = null, problem = '';
function configProblem() {
  const s = (env.APP_SECRET || '').trim();
  if (!s) return 'APP_SECRET_missing';
  if (s.length < 32 || new Set(s).size < 8) return 'APP_SECRET_weak';
  if (!(env.DATA_DIR || '').trim()) return 'DATA_DIR_missing';
  try { fs.mkdirSync(env.DATA_DIR, { recursive: true }); fs.accessSync(env.DATA_DIR, fs.constants.W_OK); } catch (e) { return 'DATA_DIR_not_writable'; }
  // පරණ (එක ගෙදරක) දත්ත හම්බුණොත්: ඒවා පෙන්නන්නෙත් නැහැ, වෙනස් කරන්නෙත් නැහැ — tools/migrate-legacy.js මුලින් දුවන්න ඕන
  if (fs.existsSync(path.join(env.DATA_DIR, 'state.json')) && !fs.existsSync(path.join(env.DATA_DIR, 'legacy-migrated.json'))) return 'legacy_data_needs_migration';
  return '';
}
function start() {
  problem = configProblem(); if (problem) return;
  lock = lock || new Lock(env.DATA_DIR, LOCK_STALE);
  if (!lock.acquire()) { problem = 'waiting_for_lock'; setTimeout(start, LOCK_STALE / 10).unref(); return; }
  try {
    store = new Store({ dir: env.DATA_DIR, secret: env.APP_SECRET.trim(), today, maxHouseholds: parseInt(env.MAX_HOUSEHOLDS || '500', 10) || 500 }).open();
    problem = '';
  } catch (e) { store = null; problem = e.code || 'open_failed'; lock.release(); return; }
  setInterval(() => { if (store && !lock.beat()) { console.error('lock lost — stopping'); process.exit(1); } }, LOCK_STALE / 4).unref();
  setInterval(() => store && store.evict(10 * 60000), 60000).unref();
}
start();
if (env.AI_PUBLIC_ENABLED === '1') ai = require('./ai.js');
const aiOn = () => !!(ai && ai.enabled);
if (problem && problem !== 'waiting_for_lock') console.error('NOT READY — ' + problem);

// ---------- helpers ----------
const SEC = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000', 'Permissions-Policy': 'geolocation=(), payment=()',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; media-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};
function send(res, code, obj, extra) {
  if (res.headersSent) return;
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC, extra || {}));
  res.end(obj === undefined ? '' : JSON.stringify(obj));
}
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = []; let over = false;
    req.on('data', c => { size += c.length; if (size > max) { if (!over) { over = true; reject(new Fail(413, 'too_big')); } return; } chunks.push(c); });
    req.on('end', () => { if (over) return; let v; try { v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch (e) { return reject(new Fail(400, 'bad_json')); } if (!v || typeof v !== 'object' || Array.isArray(v)) return reject(new Fail(400, 'bad_json')); resolve(v); });
    req.on('error', reject);
  });
}
function clientIp(req) {
  if (HOPS) { const l = String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean); if (l.length >= HOPS) return l[l.length - HOPS]; }
  return req.socket.remoteAddress || '?';
}
const buckets = new Map();
function limit(key, max, ms) {
  const now = Date.now(); let b = buckets.get(key);
  if (!b || now > b.reset) { if (buckets.size > 50000) buckets.clear(); b = { n: 0, reset: now + ms }; buckets.set(key, b); }
  if (++b.n > max) throw Object.assign(new Fail(429, 'slow_down'), { retry: Math.ceil((b.reset - now) / 1000) });
}
setInterval(() => { const n = Date.now(); for (const [k, b] of buckets) if (n > b.reset) buckets.delete(k); }, 60000).unref();

function view(a) {
  const t = today(), st = store.state(a.hid);
  return Object.assign(core.publicView(st, t), { tag: st.version + '_' + t, today: t, home: store.session(a) });
}
const OWNER = a => { if (a.role !== 'owner') throw new Fail(403, 'owner_only'); };
const aiUse = new Map();
function aiAllow(hid) {
  const t = today(), k = hid + t; if (aiUse.size > 20000) aiUse.clear();
  const n = aiUse.get(k) || 0; if (n >= (parseInt(env.AI_HOUSEHOLD_LIMIT || '10', 10) || 10) || !ai.allow(t)) throw new Fail(429, 'ai_limit');
  aiUse.set(k, n + 1);
}

// ---------- API ----------
async function api(req, res, p, url) {
  const m = req.method;
  if (p === '/api/health') return send(res, problem && problem !== 'waiting_for_lock' ? 503 : 200, { ok: !problem, ready: !!store && !problem, signup: env.ALLOW_SIGNUP === '1', ai: aiOn(), version: VERSION });
  if (problem || !store) return send(res, 503, { error: 'not_ready' }); // හේතුව log එකේ විතරයි
  const ip = clientIp(req);

  // --- කෝඩ් එකක් නැතුව පුළුවන් ඒවා හතර විතරයි ---
  if (m === 'POST' && p === '/api/household') {
    if (env.ALLOW_SIGNUP !== '1') throw new Fail(403, 'signup_closed');
    limit('create:' + ip, parseInt(env.CREATE_PER_HOUR || '10', 10) || 10, 3600000);
    const b = await readBody(req, 8192);
    if (b.consent !== true) throw new Fail(400, 'consent');
    const s = store.create({ homeName: b.homeName, who: b.name, starter: b.starter !== false, nonce: b.nonce || '' });
    return send(res, 201, Object.assign(s, { state: view({ hid: s.householdId, did: s.deviceId }) }));
  }
  if (m === 'POST' && ['/api/invite/preview', '/api/join', '/api/recover'].includes(p)) {
    limit('code:' + ip, 20, 15 * 60000);
    const b = await readBody(req, 8192);
    if (p === '/api/invite/preview') return send(res, 200, store.preview(b.code));
    if (b.consent !== true) throw new Fail(400, 'consent');
    const s = p === '/api/join' ? store.join({ code: b.code, who: b.name, nonce: b.nonce }) : store.recover({ code: b.code, who: b.name, nonce: b.nonce });
    return send(res, 200, Object.assign(s, { state: view({ hid: s.householdId, did: s.deviceId }) }));
  }

  // --- මෙතනින් පස්සේ හැම දේකටම සාමාජික token එකක් ඕන ---
  const h = String(req.headers.authorization || ''), a = store.authenticate(h.startsWith('Bearer ') ? h.slice(7) : '');
  if (!a) { limit('auth:' + ip, 300, 10 * 60000); return send(res, 401, { error: 'auth' }); }
  // ෆෝන් එකේ හිතන ගෙදරයි token එකේ ගෙදරයි වෙනස් නම් කිසිම දෙයක් ලියන්නේ නැහැ
  const claimed = req.headers['x-household']; if (claimed && claimed !== a.hid) throw new Fail(409, 'wrong_household');
  limit('dev:' + a.did, 240, 60000);
  { const st = store.state(a.hid); if (st.monthKey < today().slice(0, 7)) store.mutate(a.hid, () => ({ changed: true })); }

  if (m === 'GET') {
    if (p === '/api/state') { const st = store.state(a.hid); if (url.searchParams.get('v') === st.version + '_' + today()) { res.writeHead(204, Object.assign({ 'Cache-Control': 'no-store' }, SEC)); return res.end(); } return send(res, 200, view(a)); }
    if (p === '/api/household') return send(res, 200, store.info(a));
    const st = store.state(a.hid), t = today();
    if (p === '/api/doses') { const list = []; st.items.forEach(it => (it.doses || []).forEach(d => list.push({ id: it.id, name: it.name, unit: it.unit, time: d.time, qty: d.qty, who: d.who }))); return send(res, 200, { doses: list }); }
    if (p === '/api/widget') {
      const pn = core.planNeeds(st, t), low = st.items.filter(core.isLow).sort((x, y) => x.qty - y.qty).map(i => core.iconFor(i) + ' ' + i.name);
      const shop = st.items.filter(i => core.shopNeeded(i, pn[i.id], t) > 0).length + st.requests.filter(r => !r.done).length;
      return send(res, 200, { low: low.slice(0, 6), lowCount: low.length, shop, alerts: core.alerts(st, t).filter(x => x.kind !== 'requests' && x.kind !== 'dose' && x.kind !== 'medLow').map(x => x.text).slice(0, 2) });
    }
    if (p === '/api/alerts') return send(res, 200, { date: t, alerts: core.alerts(st, t, null, core.nowHM()) });
    if (p === '/api/export') { const out = Object.assign({}, st); delete out.seenOps; return send(res, 200, out, { 'Content-Disposition': 'attachment; filename="geda-badu-' + t + '.json"' }); }
    throw new Fail(404, 'not_found');
  }
  if (m !== 'POST') throw new Fail(405, 'method');

  if (p === '/api/ops') {
    const b = await readBody(req, 1024 * 1024), ops = Array.isArray(b.ops) ? b.ops.slice(0, 200) : [];
    if (!store.authenticate(h.slice(7))) return send(res, 401, { error: 'auth' }); // body එක එනකල් අයින් කළා නම්
    const results = [];
    store.mutate(a.hid, st => {
      let changed = false;
      for (const op of ops) {
        const uid = op && typeof op.uid === 'string' ? op.uid.slice(0, 60) : '';
        if (!uid || !safeJson(op)) { results.push({ uid: op && op.uid, ok: false, err: 'bad_op', changes: [] }); continue; }
        if (op.op === 'upsert' && op.item && st.items.length >= 1500 && !st.items.some(i => i.id === op.item.id)) { results.push({ uid, ok: false, err: 'too_many_items', changes: [] }); continue; }
        op.by = a.name; // කවුද කළේ කියන එක server එකෙන් — client එකට වෙන නමක් දාන්න බැහැ
        let r; try { r = core.applyOnce(st, op); } catch (e) { r = { ok: false, err: 'bad_op' }; }
        results.push({ uid: op.uid, ok: !!r.ok, dup: !!r.dup, err: r.err, changes: r.changes || [] });
        if (r.ok && !r.dup) changed = true;
      }
      return { changed };
    });
    return send(res, 200, { results, state: view(a) });
  }
  if (p === '/api/import') {
    OWNER(a); limit('import:' + a.hid, 10, 3600000);
    const b = await readBody(req, 3 * 1024 * 1024);
    if (b.confirm !== true) { const { prepareImport } = require('./lib/store.js'); return send(res, 200, { preview: prepareImport(b.state, today()).report }); }
    const report = store.importState(a.hid, b.state);
    return send(res, 200, { ok: true, report, state: view(a) });
  }
  if (p.startsWith('/api/ai/')) {
    if (!aiOn()) throw new Fail(501, 'ai_off');
    const b = await readBody(req, 6 * 1024 * 1024); const st = store.state(a.hid), t = today();
    const img = String(b.image || '').replace(/^data:[^,]+,/, ''), needImg = p === '/api/ai/receipt' || p === '/api/ai/identify';
    if (needImg && img.length < 1000) throw new Fail(400, 'no_image');
    if (!['/api/ai/receipt', '/api/ai/identify', '/api/ai/voice', '/api/ai/cook'].includes(p)) throw new Fail(404, 'not_found');
    aiAllow(a.hid);
    try {
      if (p === '/api/ai/receipt') return send(res, 200, await ai.readReceipt(st, img, 'image/jpeg'));
      if (p === '/api/ai/identify') return send(res, 200, await ai.identifyItem(st, img, 'image/jpeg'));
      if (p === '/api/ai/voice') return send(res, 200, await ai.parseVoice(st, String(b.text || '')));
      const soon = {}; st.items.forEach(i => { const e = core.expiryStatus(i, t); if (e && e.level !== 'ok') soon[i.id] = 1; });
      return send(res, 200, await ai.cookIdeas(st, t, soon));
    } catch (e) { console.error('AI error'); throw new Fail(502, 'ai_failed'); }
  }

  const b = await readBody(req, 8192);
  switch (p) {
    case '/api/invite': OWNER(a); limit('invite:' + a.hid, 20, 3600000); return send(res, 201, store.invite(a.hid, a.did));
    case '/api/invite/cancel': OWNER(a); store.cancelInvites(a.hid); return send(res, 200, store.info(a));
    case '/api/household/rename': store.rename(a, { homeName: b.homeName, who: b.name }); return send(res, 200, store.info(a));
    case '/api/household/recovery': OWNER(a); return send(res, 200, { recoveryCode: store.newRecovery(a.hid) });
    case '/api/members/role': OWNER(a); store.setRole(a, b.id, b.role); return send(res, 200, store.info(store.authenticate(h.slice(7))));
    case '/api/members/remove': OWNER(a); store.removeMember(a, b.id); return send(res, 200, store.info(a));
    case '/api/leave': store.leave(a); return send(res, 200, { ok: true });
    case '/api/household/delete': OWNER(a); store.destroy(a, b.confirm); return send(res, 200, { ok: true });
  }
  throw new Fail(404, 'not_found');
}

// ---------- static files (public/ එකේ ලිස්ට් කළ ඒවා විතරයි) ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png' };
const FILES = new Map(fs.readdirSync(PUBLIC).filter(f => MIME[path.extname(f)]).map(f => ['/' + f, path.join(PUBLIC, f)]));
FILES.set('/', path.join(PUBLIC, 'index.html')); FILES.set('/privacy', path.join(PUBLIC, 'privacy.html'));
function files(req, res, p) {
  const f = FILES.get(p); if (!f || (req.method !== 'GET' && req.method !== 'HEAD')) { res.writeHead(404, Object.assign({ 'Content-Type': 'text/plain' }, SEC)); return res.end('not found'); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404, SEC); return res.end(); }
    res.writeHead(200, Object.assign({ 'Content-Type': MIME[path.extname(f)], 'Cache-Control': path.extname(f) === '.png' ? 'public, max-age=86400' : 'no-cache' }, SEC));
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

const server = http.createServer((req, res) => {
  let url; try { if (req.url[0] !== '/') throw 0; url = new URL('http://x' + req.url); } catch (e) { res.writeHead(400); return res.end(); }
  if (!url.pathname.startsWith('/api/')) return files(req, res, url.pathname);
  api(req, res, url.pathname, url).catch(e => {
    if (e instanceof Fail) return send(res, e.status, { error: e.code }, e.retry ? { 'Retry-After': String(e.retry) } : undefined);
    console.error('error', url.pathname, e.code || e.name); // දත්ත / token log වෙන්නේ නැහැ
    send(res, 500, { error: 'server' });
  });
});
server.requestTimeout = 60000; server.headersTimeout = 15000;
server.listen(PORT, () => console.log('Geda Badu public ' + VERSION + ' on ' + PORT + ' | ' + (problem || 'ready') + ' | signup ' + (env.ALLOW_SIGNUP === '1' ? 'ON' : 'OFF') + ' | AI ' + (aiOn() ? 'ON' : 'OFF')));
function stop() { try { if (lock && store) lock.release(); } catch (e) { /* */ } process.exit(0); }
process.on('SIGTERM', stop); process.on('SIGINT', stop);
