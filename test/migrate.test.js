'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const H = require('./helper.js'); const { boot, mk, nonce } = H;
const run = (args, env) => { const r = spawnSync(process.execPath, ['tools/migrate-legacy.js', ...args], { cwd: H.ROOT, encoding: 'utf8', env: Object.assign({ PATH: process.env.PATH }, env) }); return { c: r.status, o: r.stdout + r.stderr }; };
const src = (dir, d) => { const f = path.join(dir, 'state.json'); fs.writeFileSync(f, JSON.stringify(d || H.legacy())); return f; };
const code = o => (o.match(/[0-9A-Z]{4}(-[0-9A-Z]{4}){4}/) || [])[0];
const base = f => ['--from', f, '--home', 'TEST පරණ ගෙදර', '--owner', 'Test Owner'];

test('පරණ දත්ත තියෙන DATA_DIR එකකට public server එක දැම්මොත්: 503, file එක වෙනස් වෙන්නේ නැහැ', async () => {
  const d = H.tmp(), f = src(d), before = fs.readFileSync(f, 'utf8'); const s = await boot({ DATA_DIR: d });
  assert.equal((await s.get('/api/health')).s, 503); for (const p of ['/api/state', '/api/state?v=0', '/api/export']) { const r = await s.get(p); assert.equal(r.s, 503); assert.ok(!r.t.includes('TEST')); }
  assert.equal((await s.post('/api/ops', null, { ops: [{ op: 'adjust', uid: 'q', id: 'rice', delta: -1 }] })).s, 503, 'පරණ ෆෝන් වල queue එක යැව්වා කියලා හිතෙන්නේ නැහැ'); await s.stop(); assert.equal(fs.readFileSync(f, 'utf8'), before); assert.ok(!fs.existsSync(path.join(d, 'households')));
});
test('dry-run කිසිම දෙයක් ලියන්නේ නැහැ', () => { const d = H.tmp(), out = path.join(H.tmp(), 'new'), f = src(d); const r = run(base(f), { DATA_DIR: out, APP_SECRET: H.SECRET }); assert.equal(r.c, 0, r.o); assert.match(r.o, /"itemsOut": 4/); assert.ok(!fs.existsSync(out)); assert.deepEqual(fs.readdirSync(d), ['state.json']); });
test('සම්පූර්ණ මාරු කිරීම: හැම දත්තයක්ම හරි, මූලාශ්‍රය එහෙමම, වෙන ගෙදරකට පේන්නේ නැහැ, දෙපාරක් බැහැ', async () => {
  const d = H.tmp(), f = src(d), text = fs.readFileSync(f, 'utf8'), env = { DATA_DIR: d, APP_SECRET: H.SECRET }; const r = run([...base(f), '--apply'], env); assert.equal(r.c, 0, r.o);
  assert.equal(fs.readFileSync(f, 'utf8'), text); assert.match(run([...base(f), '--apply'], env).o, /දැනටමත්/);
  const s = await boot({ DATA_DIR: d }); const o = (await s.post('/api/recover', null, { code: code(r.o), name: 'Owner', consent: true, nonce: nonce() })).j; assert.equal(o.role, 'owner'); assert.equal(o.migrated, true);
  const L = H.legacy(), st = o.state, it = id => st.items.find(i => i.id === id); assert.equal(st.items.length, 4); assert.equal(it('rice').qty, 7.25); assert.equal(it('rice').hist.length, 2); assert.equal(it('x-tile').onlyOut, true); assert.equal(it('x-carrot').cat, 'වෙනත්'); assert.equal(it('x-med').doses, undefined); assert.equal(it('x-med').qty, 20);
  assert.deepEqual(st.spend, L.spend); assert.equal(st.bills[0].paid[H.today().slice(0, 7)].amount, 990); assert.equal(st.budget.total, 50000); assert.equal(st.requests[0].text, 'TEST request'); assert.equal(st.recipes[0].rid, 'rc-a'); assert.ok(st.version >= 271);
  // පරණ ෆෝන් එකක නොයැවූ queue: කලින් ගිය එක දෙපාරක් නැහැ, අලුත් එක යනවා
  const q = await s.post('/api/ops', o.token, { ops: [{ op: 'adjust', uid: 'old-op-1', id: 'rice', delta: -5 }, { op: 'adjust', uid: 'old-op-2', id: 'rice', delta: -1 }] }); assert.equal(q.j.results[0].dup, true); assert.equal(q.j.state.items.find(i => i.id === 'rice').qty, 6.25);
  const n = await mk(s, 'TEST වෙන ගෙදරක්', 'X'); assert.ok(!(await s.get('/api/export', n.token)).t.includes('x-tile')); await s.stop();
});
test('Server එක දුවද්දී migrate නවතිනවා', async () => { const s = await boot({}); const f = src(H.tmp()); const r = run([...base(f), '--apply'], { DATA_DIR: s.dir, APP_SECRET: H.SECRET }); assert.equal(r.c, 1); assert.match(r.o, /දුවනවා/); assert.deepEqual(fs.readdirSync(path.join(s.dir, 'households')), []); await s.stop(); });
test('නරක මූලාශ්‍ර: කැඩුණු JSON, හිස්, duplicate, __proto__ — ඔක්කොම නවතිනවා', () => {
  const w = t => { const f = path.join(H.tmp(), 'a.json'); fs.writeFileSync(f, t); return f; }; const L = H.legacy(); L.items.push(Object.assign({}, L.items[0], { qty: 1 }));
  for (const t of ['{bad', '{}', '{"items":[]}', JSON.stringify(L), '{"items":[{"id":"__proto__","name":"x"}]}']) { const out = path.join(H.tmp(), 'n'); assert.equal(run([...base(w(t)), '--apply'], { DATA_DIR: out, APP_SECRET: H.SECRET }).c, 1, t.slice(0, 30)); assert.ok(!fs.existsSync(path.join(out, 'households')) ); }
});
test('App එකෙන් backup දාන එක: මුලින් preview, before-import backup, idempotency තියෙනවා, අනිත් ගෙදර එහෙමම', async () => {
  const s = await boot({}); const a = await mk(s, 'TEST import', 'T'), b = await mk(s, 'TEST other', 'T'); await s.post('/api/ops', a.token, { ops: [{ op: 'adjust', uid: 'pre-1', id: 'rice', delta: 3 }] });
  const p = await s.post('/api/import', a.token, { state: H.legacy() }); assert.equal(p.j.preview.itemsOut, 4); assert.equal(p.j.preview.moved, 1); assert.equal((await s.get('/api/state', a.token)).j.items.length, 24, 'preview එකෙන් වෙනස් වෙන්නේ නැහැ');
  const r = await s.post('/api/import', a.token, { state: H.legacy(), confirm: true }); assert.equal(r.j.state.items.length, 4); assert.ok(fs.readdirSync(path.join(s.dir, 'households', a.householdId, 'backups')).some(n => n.startsWith('before-import-')));
  assert.equal((await s.post('/api/ops', a.token, { ops: [{ op: 'adjust', uid: 'pre-1', id: 'rice', delta: 3 }] })).j.results[0].dup, true); assert.equal((await s.get('/api/state', b.token)).j.items.length, 24);
  const ex = (await s.get('/api/export', a.token)).j; const back = await s.post('/api/import', b.token, { state: ex, confirm: true }); assert.deepEqual(back.j.state.items, r.j.state.items, 'export → import round trip'); await s.stop();
});
