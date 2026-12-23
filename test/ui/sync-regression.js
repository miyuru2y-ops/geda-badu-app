// ගෙදර බඩු — "sync නොවුණු බඩුව" regression test. හදපු දත්ත විතරයි, නෙට් නැහැ (127.0.0.1 විතරයි).
//   TARGET=demo APK=<DEMO.apk>      node sync-regression.js     demo APK එකේ files + එකේම බොරු server එක
//   (default) SRC=<source>            node sync-regression.js     public/ + server.js එකම (synthetic ගෙදරක්)
//   DURABLE=1 (rc1 විතරයි)         → C1 එකත්: localStorage disk එකට යන්න කලින් process එක මැරුණා වගේ. මුල් RC1 එක = FAIL, patch එක දාපු එක = PASS
//   MUTATE=nopersist|dropearly|nodedupe(demo විතරයි)  → code එක හිතාමතා කඩනවා; එතකොට මේ test එක fail වෙන්න ඕන (test එකට ඇත්ත loss එකක් අහුවෙනවද?)
// PLAYWRIGHT=<module path>  CHROME=<chrome path>. Delay හදන්නේ load එකෙන් නෙවෙයි, gate එකකින්: ඒ නිසා ප්‍රතිඵලය deterministic.
'use strict';
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const TARGET = process.env.TARGET || 'rc1', RC1 = TARGET === 'rc1', tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gbsync-')), wait = ms => new Promise(r => setTimeout(r, ms));
const MUT = { nopersist: ['if (ses && !LS.set(kQueue(), queue))', 'if (false)'],                                             // queue එක disk එකට යන්නේ නැහැ
  dropearly: ["const r = await api('/api/ops'", "queue = []; saveQueue(); const r = await api('/api/ops'"],                 // උත්තරය එන්න කලින් queue එක මකනවා
  nodedupe: ['if (op.uid && state.seenOps.indexOf(op.uid) >= 0)', 'if (false)', 'core.js'] }[process.env.MUTATE]; 
const SI = 'ක්‍රීම් ක්‍රැකර් — ශ්‍රී ලංකා “විශේෂ” ඥාති ළූණු & <b>';

// app එකට කලින් page එකට යන probe එක: /api/ops ඉල්ලීම / උත්තරය gate එකක නවත්තනවා; 50ms focus සහ 15s timeout timers අතින් දුවවනවා
function probe() {
  let real = window.fetch; const st = window.setTimeout.bind(window), g = window.__g = { mode: localStorage.getItem('probe:mode') || '', ev: [], open: null, hold50: false, t50: [], t15: [] };
  window.setTimeout = (f, ms, ...a) => { if (ms === 50 && g.hold50) { g.t50.push(f); return 0; } if (ms === 15000) g.t15.push(f); return st(f, ms, ...a); };
  const gate = sig => new Promise((r, j) => { g.open = r; if (sig) sig.addEventListener('abort', () => j(new DOMException('aborted', 'AbortError'))); });
  const w = async (u, o) => { if (!String(u).startsWith('/api/ops')) return real.call(window, u, o); const m = g.mode; g.ev.push('send');
    if (m === 'req') { g.ev.push('held-before-backend'); await gate(o && o.signal); } const r = await real.call(window, u, o); g.ev.push('backend-answered');
    if (m === 'res') { g.ev.push('answer-held'); await gate(o && o.signal); } return r; };
  Object.defineProperty(window, 'fetch', { configurable: true, get: () => w, set: f => { real = f; } });
}

(async () => {
  let assets, origin, H, srv, sess, ctx, p; const prof = path.join(tmp, 'profile'), outside = [], errs = [];
  if (RC1) { const SRC = path.resolve(process.env.SRC || path.join(__dirname, '../..')); assets = path.join(SRC, 'public'); H = require(path.join(SRC, 'test/helper.js')); srv = await H.boot({}); origin = srv.url;
    const m = await H.mk(srv, 'TEST ගෙදර', 'Test අම්මා'); sess = { hid: m.householdId, did: m.deviceId, token: m.token, role: m.role, name: m.name, home: m.homeName }; assert.ok(sess.token && sess.hid);
    await H.op(srv, sess.token, { op: 'upsert', item: { id: 'demo-sugar', name: 'සීනි TEST', cat: 'කුස්සියේ බඩු', unit: 'kg', qty: 1, monthly: 4 } });
  } else { execFileSync('unzip', ['-q', process.env.APK, 'assets/*', '-d', tmp]); assets = path.join(tmp, 'assets'); origin = 'https://unconfigured.invalid'; }
  const type = f => ({ html: 'text/html', js: 'text/javascript', json: 'application/json', png: 'image/png' }[f.split('.').pop()] || 'application/octet-stream');
  const body = f => { let b = fs.readFileSync(f); if (MUT && f.endsWith('/' + (MUT[2] || 'app.js'))) { const s = b.toString(); assert.equal(s.split(MUT[0]).length, 2, 'mutation target'); b = Buffer.from(s.replace(MUT[0], () => MUT[1])); } return b; };
  const open = async () => {
    ctx = await chromium.launchPersistentContext(prof, { executablePath: process.env.CHROME || undefined, viewport: { width: 400, height: 820 }, serviceWorkers: 'block', args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] });
    await ctx.route('**/*', r => { const u = new URL(r.request().url()); if (u.origin !== origin) { outside.push(u.href); return r.abort(); } if (RC1 && !(MUT && u.pathname === '/app.js')) return r.continue();
      const f = path.join(assets, u.pathname === '/' ? 'index.html' : u.pathname); return !u.pathname.startsWith('/api/') && fs.existsSync(f) ? r.fulfill({ status: 200, contentType: type(f) + '; charset=utf-8', body: body(f) }) : r.fulfill({ status: 404, body: '' }); });
    await ctx.addInitScript(probe); if (RC1) await ctx.addInitScript(s => { if (!localStorage.getItem('gb4_session')) localStorage.setItem('gb4_session', JSON.stringify(s)); }, sess);
    p = ctx.pages()[0] || await ctx.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(origin + '/'); await p.waitForSelector('#items .itemrow'); };
  const poll = async (f, v, ms = 12000) => { const end = Date.now() + ms; let x; do { x = await f(); if (JSON.stringify(x) === JSON.stringify(v)) return; await wait(60); } while (Date.now() < end); assert.deepEqual(x, v); };

  // ---- තැන් 4: UI, disk එකේ queue, backend, (restart එකෙන් පස්සේ ආයේ ඒ 3ම) ----
  const queue = () => p.evaluate(() => JSON.parse(localStorage['gb4:' + JSON.parse(localStorage.gb4_session).hid + ':queue'] || '[]').length);
  const items = async () => RC1 ? (await srv.get('/api/state', sess.token)).j.items : p.evaluate(() => JSON.parse(localStorage['gbdemo:server']).items);
  const back = async n => (await items()).filter(i => i.name === n).length, sugar = async () => (await items()).find(i => i.id === 'demo-sugar').qty;
  const ui = n => p.locator('#items .ri-name').evaluateAll((e, n) => e.filter(x => x.textContent.includes(n)).length, n);
  const uiSugar = async () => parseFloat(await p.locator('#items .itemrow:has([data-id=demo-sugar]) .ri-side').textContent());
  const look = async n => ({ ui: await ui(n), queue: await queue(), backend: await back(n) });
  const mode = m => p.evaluate(m => { __g.mode = m; if (m) __g.ev = []; m ? localStorage.setItem('probe:mode', m) : localStorage.removeItem('probe:mode'); }, m), release = async () => { await mode(''); await p.evaluate(() => __g.open()); };
  const held = e => poll(() => p.evaluate(e => __g.ev.includes(e), e), true), idle = () => poll(queue, 0);
  const restart = async () => { await ctx.close(); await open(); };
  const add = async (name) => { await p.click('#addOpen'); await p.waitForFunction(() => document.activeElement.id === 'e-name'); /* ← test fix: focus timer එක ඉවර වෙනකල් */ await p.fill('#e-name', name); await p.fill('#e-unit', 'පැකට්'); await p.fill('#e-qty', '2'); await p.fill('#e-price', '125.75'); await p.click('#e-save'); };
  const plus = () => p.click('#items [data-act=plus][data-id=demo-sugar]');

  const rows = []; let ok = 0, bad = 0; const step = async (id, title, f) => { const t = Date.now(); let r; try { r = await f(); ok++; rows.push({ id, pass: true, title, seen: r }); console.log(`✔ ${id} ${title} (${((Date.now() - t) / 1000).toFixed(1)}s)` + (r ? '\n     ' + Object.entries(r).map(([k, v]) => k + ': ' + JSON.stringify(v)).join('\n     ') : '')); }
    catch (e) { bad++; rows.push({ id, pass: false, title, err: String(e.message).slice(0, 300) }); console.log(`✖ ${id} ${title}\n   ` + String(e.stack || e).split('\n').slice(0, 6).join('\n   ')); try { await ctx.close(); } catch (x) { /* */ } await open(); await mode(''); await p.reload(); await p.waitForSelector('#items .itemrow'); await wait(800); } };
  await open(); await idle();

  await step('A1', 'මුල් fail එක ආයේ හදනවා: focus timer එක fill() එකක් මැදට වැටෙනවා → නම වෙනස්, ඒත් sync වෙලා', async () => {
    const before = (await items()).map(i => i.id); await p.evaluate(() => { __g.hold50 = true; }); await p.click('#addOpen'); await p.fill('#e-name', SI); await p.fill('#e-unit', 'පැකට්');
    await p.evaluate(() => { const e = document.querySelector('#e-qty'); e.focus(); e.select(); __g.hold50 = false; __g.t50.splice(0).forEach(f => f()); }); await p.keyboard.insertText('2'); // = Playwright fill() එකේ පියවර දෙක, මැදට timer එක
    await p.fill('#e-price', '125.75'); await p.click('#e-save'); await idle(); await poll(async () => (await items()).length, before.length + 1);
    const it = (await items()).find(i => !before.includes(i.id)); assert.equal(it.name, SI + '2'); assert.equal(it.qty, 0); assert.equal(await back(SI), 0); assert.equal(await ui(SI), 1); await restart(); assert.equal(await ui(SI + '2'), 1);
    return { 'පරණ test එක හොයපු නම backend එකේ': await back(SI), 'ඇත්තටම ගිය නම': it.name, queue: await queue() }; });
  await step('A2', 'හරි ගැස්සුවට පස්සේ (focus එක එනකල් ඉඳලා) පිරෙව්වම: නම, ප්‍රමාණය, මිල හරි', async () => { const n = 'A2 ශ්‍රී TEST & <b>'; await add(n); await idle(); const it = (await items()).find(i => i.name === n); assert.deepEqual([it.unit, it.qty, it.price], ['පැකට්', 2, 125.75]); });
  await step('A3', 'මිනිහෙක්ගේ වේගයෙන් (250ms) ප්‍රමාණය කොටුවට ගිහින් type කළාම focus එක පනින්නේ නැහැ', async () => { const n = 'A3 TEST'; await p.click('#addOpen'); await wait(250); await p.keyboard.type(n); await p.click('#e-qty'); await p.keyboard.type('7'); await p.click('#e-save'); await idle(); const it = (await items()).find(i => i.name === n); assert.equal(it.qty, 7); });

  await step('B1', 'ඉල්ලීම තත්පර 12.5ක් පරක්කුයි: පරණ test එකේ 12s සීමාවේදී "නැහැ", ඒත් queue එකේ තියෙනවා, පස්සේ යනවා', async () => { const n = 'B1 TEST'; await mode('req'); await add(n); await held('held-before-backend'); await wait(12500); const a = await look(n); assert.deepEqual(a, { ui: 1, queue: 1, backend: 0 }); await release(); await idle(); const b = await look(n); assert.deepEqual(b, { ui: 1, queue: 0, backend: 1 }); return { '12.5s': a, 'පස්සේ': b }; });
  await step('B2', 'ඉල්ලීම backend එකට යන්න කලින් restart: queue එකෙන් ආයේ යනවා, එක පාරයි', async () => { const n = 'B2 TEST', s = await sugar(); await mode('req'); await add(n); await plus(); await held('held-before-backend'); const a = await look(n); assert.deepEqual(a, { ui: 1, queue: 2, backend: 0 }); await restart(); const b = await look(n); assert.deepEqual(b, { ui: 1, queue: 2, backend: 0 }); assert.equal(await uiSugar(), s + 1); await held('held-before-backend'); await release(); await idle(); const c = await look(n); assert.deepEqual(c, { ui: 1, queue: 0, backend: 1 }); assert.equal(await sugar(), s + 1); await restart(); assert.deepEqual(await look(n), c); return { 'restart ට කලින්': a, 'restart ට පස්සේ': b, 'යැව්වට පස්සේ': c, 'සීනි': `${s} → ${await sugar()}` }; });
  await step('B3', 'Backend එක save කළා, උත්තරය පරක්කුයි, එතකොට restart: ආයේ යැව්වත් දෙගුණ නැහැ', async () => { const n = 'B3 TEST', s = await sugar(); await mode('res'); await add(n); await plus(); await held('answer-held'); await poll(() => back(n), 1); const a = await look(n); assert.equal(a.ui, 1); assert.equal(a.queue, 2); await restart(); const b = await look(n); assert.equal(b.ui, 1); assert.equal(b.queue, 2); assert.equal(b.backend, 1); await held('answer-held'); await release(); await idle(); const c = await look(n); assert.deepEqual(c, { ui: 1, queue: 0, backend: 1 }); assert.equal(await sugar(), s + 1); assert.equal(await uiSugar(), s + 1); return { 'උත්තරය එනකල්': a, 'restart ට පස්සේ': b, 'අන්තිමට': c, 'සීනි': `${s} → ${await sugar()}` }; });
  await step('B4', 'උත්තරය නැති වෙලා 15s timeout: "ඕෆ්ලයින්" කියනවා, තියාගන්නවා, තනියම ආයේ යවනවා, දෙගුණ නැහැ', async () => { const s = await sugar(); await mode('res'); await plus(); await held('answer-held'); assert.equal(await sugar(), s + 1); await mode(''); await p.evaluate(() => __g.t15.splice(0).forEach(f => f())); await p.waitForFunction(() => /ඕෆ්ලයින්/.test(document.querySelector('#syncLine').textContent)); assert.equal(await queue(), 1); assert.equal(await uiSugar(), s + 1); await poll(queue, 0, 16000); assert.equal(await sugar(), s + 1); assert.equal(await uiSugar(), s + 1); });
  await step('B5', 'එකක් යන අතරේ තව බඩුවක්: දෙවෙනි එක අතරමං වෙන්නේ නැහැ', async () => { await mode('res'); await add('B5a TEST'); await held('answer-held'); await add('B5b TEST'); await wait(400); assert.equal(await queue(), 2); assert.equal(await back('B5b TEST'), 0); await release(); await idle(); assert.equal(await back('B5a TEST'), 1); assert.equal(await back('B5b TEST'), 1); });
  if (process.env.DURABLE && RC1) await step('C1', 'localStorage එකේ අන්තිම ලිවීම disk එකට ගියේ නැතුව process එක මැරෙනවා: නොයැවූ වෙනස ආපහු එනවා, එක පාරයි', async () => { // Android bridge එකේ SharedPreferences වෙනුවට වෙනම key එකක්
    await ctx.addInitScript(() => { window.GedaNative = { configured: () => true, keepQueue: (h, j) => { localStorage.setItem('mock:' + h, j); return true; }, keptQueue: h => localStorage.getItem('mock:' + h) || '[]' }; }); await p.reload(); await p.waitForSelector('#items .itemrow'); await idle();
    const s = await sugar(); await mode('req'); await plus(); await held('held-before-backend'); assert.equal(await queue(), 1); await p.evaluate(() => { localStorage.setItem('gb4:' + JSON.parse(localStorage.gb4_session).hid + ':queue', '[]'); __g.mode = ''; localStorage.removeItem('probe:mode'); }); // = disk එකේ ඉතිරි වෙන පරණ තත්ත්වය
    await p.reload(); await p.waitForSelector('#items .itemrow'); await wait(1500); await idle(); assert.equal(await sugar(), s + 1); assert.equal(await uiSugar(), s + 1); await p.reload(); await p.waitForSelector('#items .itemrow'); await wait(1500); assert.equal(await sugar(), s + 1); });
  await step('Z', 'පිටත network ඉල්ලීම් 0, JS errors 0', async () => { assert.deepEqual(outside, []); assert.deepEqual(errs, []); });
  console.log(`\n${TARGET.toUpperCase()}${process.env.MUTATE ? ' [MUTATE=' + process.env.MUTATE + ']' : ''}: ${ok} pass, ${bad} fail`); if (process.env.JSON_OUT) fs.writeFileSync(process.env.JSON_OUT, JSON.stringify(rows, null, 1));
  await ctx.close(); if (srv) { await srv.stop(); fs.rmSync(srv.dir, { recursive: true, force: true }); } fs.rmSync(tmp, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
