'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const H = require('./helper.js'); const { boot, mk, inv, op, nonce } = H;
let s, A, A2, B; // A, A2 = ගෙදර 1; B = ගෙදර 2
before(async () => { s = await boot({}); A = await mk(s, 'TEST ගෙදර එක', 'Test A'); A2 = await inv(s, A, 'Test A2'); B = await mk(s, 'TEST ගෙදර දෙක', 'Test B'); });
after(() => s.stop());
const item = (st, id) => st.items.find(i => i.id === id);

test('fail closed: secret නැත්නම් / දුර්වල නම් / DATA_DIR නැත්නම් API එක 503, දත්ත හැදෙන්නේ නැහැ', async () => {
  for (const env of [{ APP_SECRET: null }, { APP_SECRET: 'short' }, { APP_SECRET: 'a'.repeat(64) }, { DATA_DIR: null }]) {
    const x = await boot(env);
    assert.equal((await x.get('/api/health')).s, 503);
    for (const [m, p] of [['POST', '/api/household'], ['GET', '/api/state'], ['POST', '/api/ops'], ['POST', '/api/join'], ['GET', '/api/export']]) assert.equal((await x.call(m, p, { body: m === 'POST' ? { homeName: 'x', name: 'y', consent: true } : undefined })).s, 503);
    assert.ok(!fs.existsSync(path.join(x.dir || '/nonexistent', 'households')));
    assert.ok(!JSON.stringify((await x.get('/api/state')).j).includes('SECRET'), 'හේතුව පිටට යන්නේ නැහැ');
    await x.stop();
  }
});
test('fail closed: ALLOW_SIGNUP නැත්නම් අලුත් ගෙවල් නැහැ', async () => { const x = await boot({ ALLOW_SIGNUP: null }); const r = await x.post('/api/household', null, { homeName: 'x', name: 'y', consent: true }); assert.equal(r.s, 403); await x.stop(); });
test('fail closed: secret එක වෙනස් වුණොත් 503 (401 නෙවෙයි), දත්ත එහෙමම', async () => {
  const x = await boot({}); const h = await mk(x, 'TEST', 'T'); await x.stop();
  const y = await boot({ DATA_DIR: x.dir, APP_SECRET: 'another-synthetic-secret-abcdefghijk-123456' }); assert.equal((await y.get('/api/state', h.token)).s, 503); await y.stop();
  const z = await boot({ DATA_DIR: x.dir }); assert.equal((await z.get('/api/state', h.token)).s, 200); await z.stop();
});
test('fail closed: state file එක කැඩුණොත් හිස් ලිස්ට් එකක් දෙන්නේ නැහැ, අනිත් ගෙදර වැඩ', async () => {
  const x = await boot({}); const h = await mk(x, 'TEST bad', 'T'), k = await mk(x, 'TEST good', 'T'); await x.stop();
  const f = path.join(x.dir, 'households', h.householdId, 'state.json'); fs.writeFileSync(f, '{broken');
  const y = await boot({ DATA_DIR: x.dir }); assert.equal((await y.get('/api/state', h.token)).s, 503); assert.equal((await op(y, h.token, { op: 'request', text: 'x' })).s, 503);
  assert.equal(fs.readFileSync(f, 'utf8'), '{broken'); assert.equal((await y.get('/api/state', k.token)).s, 200); await y.stop();
});
test('token නැතුව / වැරදි token / පරණ household key එකකින් කිසිම දත්තයක් නැහැ', async () => {
  for (const p of ['/api/state', '/api/state?v=1', '/api/export', '/api/alerts', '/api/widget', '/api/household', '/api/state?key=' + A.token, '/api/state?token=' + A.token])
    for (const h of [{}, { authorization: 'Bearer gb1_' + 'A'.repeat(43) }, { 'x-household-key': A.token }, { 'x-household': A.householdId }]) assert.equal((await s.get(p, null, h)).s, 401, p);
  for (const p of ['/api/ops', '/api/import', '/api/invite', '/api/leave', '/api/household/delete', '/api/members/remove']) assert.equal((await s.post(p, null, {})).s, 401);
});
test('අලුත් ගෙදරක් පටන් ගන්නේ ප්‍රමාණ / මිල / ඉතිහාසය නැතුව', () => { assert.equal(A.state.items.length, 24); assert.ok(A.state.items.every(i => i.qty === 0 && i.price === 0 && !i.hist.length)); assert.deepEqual(A.state.spend, {}); assert.equal(A.state.recent.length, 0); });

test('ගෙවල් දෙක: එකක වෙනස අනිත් එකට පේන්නේ නැහැ (හැම endpoint එකකම)', async () => {
  const mark = 'රහස්-ගෙදර-එක-TEST';
  await op(s, A.token, { op: 'upsert', item: { id: 'secret1', name: mark, qty: 5, cat: 'වෙනත්' } }, { op: 'request', rid: 'rq', text: mark }, { op: 'billUpsert', bill: { bid: 'bx', name: mark, day: 1 } }, { op: 'buy', items: [{ id: 'rice', qty: 5, price: 1000 }] });
  assert.ok((await s.get('/api/state', A2.token)).t.includes(mark), 'එකම ගෙදර අයට පේනවා');
  const before = (await s.get('/api/state', B.token)).j;
  for (const p of ['/api/state', '/api/export', '/api/alerts', '/api/widget', '/api/household']) { const r = await s.get(p, B.token); assert.equal(r.s, 200); assert.ok(!r.t.includes(mark), p); assert.ok(!r.t.includes(A.householdId), p); }
  assert.equal(item(before, 'rice').qty, 0); assert.deepEqual(before.spend, {});
});
test('එකම item id / op uid ගෙවල් දෙකේම තිබුණත් වෙන වෙනම', async () => {
  const u = 'same-uid-1'; const one = { op: 'adjust', uid: u, id: 'sugar', delta: 3, date: H.today() };
  const ra = await s.post('/api/ops', A.token, { ops: [one] }), rb = await s.post('/api/ops', B.token, { ops: [Object.assign({}, one, { delta: 1 })] });
  assert.equal(ra.j.results[0].dup, false); assert.equal(rb.j.results[0].dup, false); assert.equal(item(ra.j.state, 'sugar').qty, 3); assert.equal(item(rb.j.state, 'sugar').qty, 1);
});
test('වෙන ගෙදරක id එකක් header / body එකෙන් දැම්මත් ඒකට යන්න බැහැ', async () => {
  const before = (await s.get('/api/state', A.token)).j.version;
  assert.equal((await s.post('/api/ops', B.token, { ops: [{ op: 'adjust', uid: 'zz1', id: 'rice', delta: 99 }] }, { 'x-household': A.householdId })).s, 409);
  const r = await s.post('/api/ops', B.token, { householdId: A.householdId, hid: A.householdId, ops: [{ op: 'adjust', uid: 'zz2', id: 'rice', delta: 1, householdId: A.householdId }] }); assert.equal(r.s, 200);
  assert.equal((await s.get('/api/state', A.token)).j.version, before);
  assert.equal((await s.post('/api/members/remove', B.token, { id: A2.deviceId })).s, 404); assert.equal((await s.post('/api/members/role', B.token, { id: A2.deviceId, role: 'owner' })).s, 404);
  assert.equal((await s.get('/api/state', A2.token)).s, 200);
});
test('සමාන්තර: ගෙවල් දෙකට එකවර ops 200 — ගණන් හරියටම, මිශ්‍ර වීම් නැහැ', async () => {
  const q = async (t, id) => item((await s.get('/api/state', t)).j, id).qty; const a0 = await q(A.token, 'eggs'), b0 = await q(B.token, 'eggs');
  await Promise.all(Array.from({ length: 200 }, (_, i) => op(s, [A.token, A2.token, B.token, B.token][i % 4], { op: 'adjust', id: 'eggs', delta: i % 4 < 2 ? 1 : 2 })));
  assert.equal(await q(A.token, 'eggs') - a0, 100); assert.equal(await q(B.token, 'eggs') - b0, 200);
});
test('නෙට් කැඩිලා දෙපාරක් යැව්වත් එක පාරයි; server එක restart වුණත්', async () => {
  const x = await boot({}); const h = await mk(x, 'TEST', 'T'); const o = { ops: [{ op: 'adjust', uid: 'retry-1', id: 'rice', delta: 5, date: H.today() }] };
  await x.post('/api/ops', h.token, o); await x.post('/api/ops', h.token, o); await x.stop('SIGKILL');
  await new Promise(r => setTimeout(r, 2200));
  const y = await boot({ DATA_DIR: x.dir }); const r = await y.post('/api/ops', h.token, o); assert.equal(r.j.results[0].dup, true); assert.equal(item(r.j.state, 'rice').qty, 5); await y.stop();
});
test('__proto__ ops වලින් අනිත් ගෙවල් වලට බලපාන්න බැහැ, server එක වැටෙන්නේ නැහැ', async () => {
  const bad = ['{"ops":[{"op":"tick","uid":"p1","key":"__proto__","on":true,"qty":1}]}', '{"ops":[{"op":"upsert","uid":"p2","item":{"id":"__proto__","name":"x"}}]}', '{"ops":[{"op":"aisles","uid":"p3","shop":"constructor","order":["වෙනත්"]}]}', '{"ops":[{"op":"budget","uid":"p4","cats":{"__proto__":{"x":1}}}]}', '{"ops":[null,5,"x",[],{"op":"adjust"},{"op":"nope","uid":"p5"}]}'];
  for (const b of bad) { const r = await s.call('POST', '/api/ops', { token: A.token, body: b }); assert.equal(r.s, 200); assert.ok(r.j.results.every(x => !x.ok), b); }
  assert.equal((await s.get('/api/state', B.token)).s, 200);
});
test('වැරදි ඉල්ලීම් වලින් server එක වැටෙන්නේ නැහැ', async () => {
  for (const p of ['/%E0%A4%A', '/..%2f..%2fserver.js', '/../server.js', '/lib/store.js', '/server.js', '/households', '//evil']) { const r = await s.get(p); assert.ok([400, 404].includes(r.s), p + r.s); assert.ok(!r.t.includes('APP_SECRET')); }
  assert.equal((await s.call('POST', '/api/ops', { token: A.token, body: '{bad' })).s, 400); assert.equal((await s.call('POST', '/api/ops', { token: A.token, body: '[]' })).s, 400);
  assert.equal((await s.call('POST', '/api/ops', { token: A.token, body: JSON.stringify({ x: 'a'.repeat(1100000) }) })).s, 413); assert.equal((await s.call('PUT', '/api/ops', { token: A.token })).s, 405);
  assert.equal((await s.get('/api/state', A.token)).s, 200);
});
test('කවුද කළේ කියන නම server එකෙන් (වෙන නමක් දාන්න බැහැ)', async () => { const r = await op(s, A2.token, { op: 'request', rid: 'imp', text: 'TEST', by: 'Test A' }); assert.equal(r.j.state.requests.find(x => x.rid === 'imp').by, 'Test A2'); });

test('ආරාධනා: එක පාරයි, අවලංගු කරන්න පුළුවන්, owner ට විතරයි, වැරදි කෝඩ් 404', async () => {
  assert.equal((await s.post('/api/invite', A2.token)).s, 403);
  const c = (await s.post('/api/invite', A.token)).j; assert.match(c.code, /^[0-9A-HJKMNP-TV-Z]{12}$/);
  assert.deepEqual((await s.post('/api/invite/preview', null, { code: c.code.toLowerCase().replace(/(.{4})/g, '$1 ') })).j, { homeName: 'TEST ගෙදර එක', members: 2 });
  assert.equal((await s.post('/api/join', null, { code: c.code, name: 'x', nonce: nonce() })).s, 400, 'එකඟතාවය නැතුව බැහැ');
  const two = await Promise.all([1, 2, 3].map(() => s.post('/api/join', null, { code: c.code, name: 'race', consent: true, nonce: nonce() }))); assert.deepEqual(two.map(r => r.s).sort(), [200, 404, 404]);
  const win = two.find(r => r.s === 200).j; assert.equal(win.householdId, A.householdId); assert.equal(win.role, 'member'); assert.equal((await s.post('/api/members/remove', A.token, { id: win.deviceId })).s, 200);
  assert.equal((await s.get('/api/state', win.token)).s, 401, 'අයින් කළ ගමන් වහාම නවතිනවා');
  const d = (await s.post('/api/invite', A.token)).j; await s.post('/api/invite/cancel', A.token); assert.equal((await s.post('/api/invite/preview', null, { code: d.code })).s, 404);
});
test('ආරාධනා පැය 24න් කල් ඉකුත් වෙනවා; 5ට වඩා බැහැ', () => {
  const { Store } = require('../lib/store.js'); let now = Date.now(); const st = new Store({ dir: H.tmp(), secret: H.SECRET, today: H.today, now: () => now }).open();
  const a = st.create({ homeName: 'TEST', who: 'T', starter: false }); const c = st.invite(a.householdId, a.deviceId).code; for (let i = 0; i < 4; i++) st.invite(a.householdId, a.deviceId);
  assert.throws(() => st.invite(a.householdId, a.deviceId), /too_many_invites/); now += 86400000 + 1; assert.throws(() => st.preview(c), /bad_code/); assert.ok(st.invite(a.householdId, a.deviceId).code);
});
test('උත්තරය නැති වෙලා ආයේ උත්සාහ කළත් ගෙවල් / සාමාජිකයෝ දෙගුණ වෙන්නේ නැහැ', async () => {
  const n = nonce(), b = { homeName: 'TEST retry', name: 'T', consent: true, nonce: n }; const r1 = (await s.post('/api/household', null, b)).j, r2 = (await s.post('/api/household', null, b)).j;
  assert.equal(r1.householdId, r2.householdId); assert.equal((await s.get('/api/state', r1.token)).s, 401); assert.equal((await s.get('/api/state', r2.token)).s, 200);
  const c = (await s.post('/api/invite', r2.token)).j.code, jn = { code: c, name: 'M', consent: true, nonce: nonce() }; const j1 = await s.post('/api/join', null, jn), j2 = await s.post('/api/join', null, jn);
  assert.equal(j1.j.deviceId, j2.j.deviceId); assert.equal((await s.get('/api/household', r2.token)).j.members.length, 2);
});
test('ප්‍රතිසාධනය: හරි කෝඩ් එකෙන් owner; කෝඩ් එක මාරු වෙනවා; පරණ එක වැඩ නැහැ', async () => {
  const h = await mk(s, 'TEST rec', 'T'); const r = await s.post('/api/recover', null, { code: h.recoveryCode, name: 'New phone', consent: true, nonce: nonce() }); assert.equal(r.s, 200); assert.equal(r.j.role, 'owner'); assert.equal(r.j.householdId, h.householdId); assert.notEqual(r.j.recoveryCode, h.recoveryCode);
  assert.equal((await s.post('/api/recover', null, { code: h.recoveryCode, name: 'x', consent: true, nonce: nonce() })).s, 404);
});
test('භූමිකා: member ට import / delete / remove බැහැ; අන්තිම owner ට යන්න බැහැ', async () => {
  for (const [p, b] of [['/api/import', { state: H.legacy(), confirm: true }], ['/api/household/delete', { confirm: 'TEST ගෙදර එක' }], ['/api/members/remove', { id: A.deviceId }], ['/api/members/role', { id: A2.deviceId, role: 'owner' }], ['/api/household/recovery', {}], ['/api/household/rename', { homeName: 'x' }]]) assert.equal((await s.post(p, A2.token, b)).s, 403, p);
  assert.equal((await s.post('/api/leave', A.token)).j.error, 'last_owner'); assert.equal((await s.post('/api/members/role', A.token, { id: A.deviceId, role: 'member' })).j.error, 'last_owner');
});
test('ගෙදර මකද්දී: ඒ ගෙදර files + backup ඔක්කොම යනවා, අනිත් ගෙදර එහෙමම', async () => {
  const h = await mk(s, 'TEST delete', 'T'); await op(s, h.token, { op: 'adjust', id: 'rice', delta: 1 }); const d = path.join(s.dir, 'households', h.householdId); assert.ok(fs.existsSync(path.join(d, 'backups')));
  assert.equal((await s.post('/api/household/delete', h.token, { confirm: 'වැරදි නම' })).s, 400); assert.ok(fs.existsSync(d));
  assert.equal((await s.post('/api/household/delete', h.token, { confirm: 'TEST delete' })).s, 200); assert.ok(!fs.existsSync(d)); assert.equal((await s.get('/api/state', h.token)).s, 401); assert.equal((await s.post('/api/recover', null, { code: h.recoveryCode, name: 'x', consent: true, nonce: nonce() })).s, 404);
  assert.equal((await s.get('/api/state', B.token)).s, 200);
});
test('disk එකේ සහ log එකේ token / කෝඩ් plain text නැහැ', async () => {
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]); const all = walk(s.dir).map(f => fs.readFileSync(f, 'utf8')).join('\n') + s.log();
  for (const v of [A.token, A2.token, B.token, A.recoveryCode, B.recoveryCode, H.SECRET]) assert.ok(!all.includes(v));
});
test('කෝඩ් අනුමාන කරන එක නවත්තනවා; X-Forwarded-For බොරු කරලා මඟහරින්න බැහැ', async () => {
  const x = await boot({}); let last; for (let i = 0; i < 25; i++) last = await x.post('/api/invite/preview', null, { code: 'WRONG' + i }, { 'x-forwarded-for': '10.0.0.' + i }); assert.equal(last.s, 429); await x.stop();
  const y = await boot({ TRUST_PROXY: '1' }); for (let i = 0; i < 25; i++) last = await y.post('/api/invite/preview', null, { code: 'W' + i }, { 'x-forwarded-for': i + '.9.9.9, 7.7.7.7' }); assert.equal(last.s, 429); assert.equal((await y.post('/api/invite/preview', null, { code: 'W' }, { 'x-forwarded-for': '8.8.8.8' })).s, 404); await y.stop();
});
test('security headers, CORS නැහැ, AI default OFF', async () => {
  const r = await s.get('/'); assert.match(r.h.get('content-security-policy'), /script-src 'self';/); assert.equal(r.h.get('x-frame-options'), 'DENY'); assert.equal((await s.get('/api/state', A.token, { origin: 'https://evil.example' })).h.get('access-control-allow-origin'), null);
  assert.equal((await s.get('/api/health')).j.ai, false); assert.equal((await s.post('/api/ai/voice', A.token, { text: 'x' })).s, 501);
  const x = await boot({ GEMINI_API_KEY: 'fake-not-a-key' }); assert.equal((await x.get('/api/health')).j.ai, false, 'key එකක් තිබුණත් AI_PUBLIC_ENABLED ඕන'); await x.stop();
});
test('server දෙකක් එකම DATA_DIR එකට එකවර ලියන්නේ නැහැ; පළවෙනි එක නැවතුණාම දෙවෙනි එක ගන්නවා', async () => {
  const x = await boot({}); const h = await mk(x, 'TEST lock', 'T'); const y = await boot({ DATA_DIR: x.dir }); assert.equal((await y.get('/api/health')).j.ready, false); assert.equal((await op(y, h.token, { op: 'adjust', id: 'rice', delta: 1 })).s, 503);
  await op(x, h.token, { op: 'adjust', id: 'rice', delta: 4 }); await x.stop(); await new Promise(r => setTimeout(r, 700)); const r = await y.get('/api/state', h.token); assert.equal(r.s, 200); assert.equal(item(r.j, 'rice').qty, 4); await y.stop();
});
test('බඩු සීමාව: 1500ට වඩා බැහැ, එක op එකක් වැරදුණත් අනිත් ඒවා යනවා', async () => {
  const h = await mk(s, 'TEST big', 'T'); let r; for (let k = 0; k < 8; k++) r = await op(s, h.token, ...Array.from({ length: 200 }, (_, i) => ({ op: 'upsert', item: { id: 'z' + k + '-' + i, name: 'TEST ' + i, qty: 1 } }))); assert.equal(r.s, 200); assert.equal(r.j.state.items.length, 1500); assert.ok(r.j.results.some(x => x.err === 'too_many_items'));
  assert.equal((await op(s, h.token, { op: 'adjust', id: 'z0-0', delta: 1 })).j.results[0].ok, true);
});
test('තියෙන බඩුවකට “ඉවර උනාම විතරයි” දැම්මාම save වෙනවා (පරණ bug එක)', async () => { const r = await op(s, B.token, { op: 'upsert', item: { id: 'rice', onlyOut: true } }); assert.equal(item(r.j.state, 'rice').onlyOut, true); });

test('ගෙදර මකද්දී server එක නැවතුණා: ගෙදර ආපහු එන්නේ නැහැ, අනිත් ගෙදර හරි, ඉතුරු folder එක ගැන කියනවා, තනියම මකන්නේ නැහැ', async () => {
  const fs = require('fs'), path = require('path'); const s1 = await H.boot({}), a = await H.mk(s1, 'TEST del A', 'T'), b = await H.mk(s1, 'TEST del B', 'T'); await s1.stop();
  const root = path.join(s1.dir, 'households'); fs.renameSync(path.join(root, a.householdId), path.join(root, '.del-' + a.householdId));
  const s2 = await H.boot({ DATA_DIR: s1.dir }); assert.equal((await s2.get('/api/state', a.token)).s, 401); assert.equal((await s2.get('/api/state', b.token)).s, 200); assert.match(s2.log(), /unfinished household deletion folders: 1/); assert.ok(!s2.log().includes(a.householdId)); assert.ok(fs.existsSync(path.join(root, '.del-' + a.householdId))); await s2.stop();
});

test('public version: බෙහෙත් වෙලාවල් තියාගන්නේ නැහැ (පරණ client එකක් / import එකක් එව්වත්)', async () => {
  const h = await mk(s, 'TEST no-med', 'T'); const r = await op(s, h.token, { op: 'upsert', item: { id: 'm1', name: 'x', qty: 5, cat: 'බෙහෙත්', doses: [{ time: '08:00', qty: 1, who: 'WHO-X' }] } }, { op: 'dose', id: 'm1', time: '08:00', taken: true });
  assert.equal(r.j.results[1].ok, false); const t = await s.get('/api/export', h.token); assert.ok(!/doses|doseLog|WHO-X/.test(t.t)); assert.equal(item(t.j, 'm1').cat, 'වෙනත්'); assert.equal(item(t.j, 'm1').qty, 5); assert.equal((await s.get('/api/doses', h.token)).s, 404);
});
