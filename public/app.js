'use strict';
(function(){
const C = window.GedaCore;
const CATALOG = window.GEDA_CATALOG || [];
const APP_VERSION = '4.0 RC3';
const NATIVE = window.GedaNative || null; // අලුත් APK (v2.1+) එකේ විතරයි
const CAT_ORDER = ['සියල්ල'].concat(C.CATS);
const CAT_EMOJI = {'සියල්ල': '🏠', 'එළවළු': '🥦', 'කොළ වර්ග': '🥬', 'පළතුරු': '🍎', 'ධාන්‍ය වර්ග': '🌾', 'කුළුබඩු': '🌶️', 'මස් මාලු බිත්තර': '🥚', 'කිරි නිෂ්පාදන': '🥛', 'කුස්සියේ බඩු': '🥫', 'බීම වර්ග': '🥤', 'බිස්කට් සහ කෑම': '🍪', 'පිරිසිදු කරන ද්‍රව්‍ය': '🧹', 'පුද්ගලික සනීපාරක්ෂක': '🧴', 'ළදරු': '🍼', 'බෙහෙත්': '💊', 'වෙනත්': '📦'};
const THEMES = ['#0e7a4b','#1565c0','#6a1b9a','#b45309','#be123c','#334155'];
const WHY = {waste:'🗑️ විසි කළා',use:'පාවිච්චි',add:'එකතු',cook:'🍳 ඉව්වා',buy:'🛒 ගත්තා',set:'✏️ හැදුවා',new:'➕ අලුත්'};
const MONTHS = ['ජන','පෙබ','මාර්','අප්‍රේ','මැයි','ජූනි','ජූලි','අගෝ','සැප්','ඔක්','නොවැ','දෙසැ'];

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => { if (n == null || n === '') return ''; return (Math.round(Number(n)*100)/100).toString(); };
const rs = n => 'රු. ' + Math.round(Number(n) || 0).toLocaleString('en-US');
const unitTxt = it => it.unit ? ' ' + esc(it.unit) : '';
const today = () => C.localDate();
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

// ---------- local storage (try/catch — සමහර ෆෝන්වල වැඩ නොකරන්න පුළුවන්) ----------
const LS = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } },
  del(k){ try{ localStorage.removeItem(k); }catch(e){} }
};

// ---------- state ----------
// base  = server එකෙන් අන්තිමට ආපු state එක
// queue = තාම server එකට නොගිය වෙනස්කම් (offline වුණත් නැතිවෙන්නේ නැහැ)
// S     = base + queue (තිරයේ පේන්නේ මේක)
// ses   = මේ ෆෝන් එක අයිති ගෙදර {hid, did, token, role, name, home}. ගෙදරකට වෙනම base / queue — ගෙවල් දෙකක දත්ත කවදාවත් මිශ්‍ර වෙන්නේ නැහැ.
let ses = LS.get('gb4_session', null);
// localStorage මැකීමත් disk එකට යන්නේ පස්සේ: ගෙදරින් අයින් වුණු / මාරු වුණු ගමන් process එක මැරුණොත් පරණ ගෙදර ආපහු මතු වෙනවා.
// ඒ නිසා APK එකේ සලකුණ තමයි හරි: '' = අයින් වුණා, JSON = දැන් ඉන්න ගෙදර, null = දන්නේ නැහැ (RC1 එකෙන් update වුණු ෆෝන් එකක්) → localStorage එක.
(function(){
  let k = null; try { if (NATIVE && NATIVE.keptSession) k = NATIVE.keptSession(); if (k) k = JSON.parse(k); } catch (e) { return; }
  if (k == null) return;
  const keep = k ? 'gb4:' + k.hid + ':' : null;
  try { Object.keys(localStorage).forEach(x => { if (x.startsWith('gb4:') && !(keep && x.startsWith(keep))) LS.del(x); }); } catch (e) {}
  if (!k) { ses = null; LS.del('gb4_session'); LS.del('gb4_rec'); }
  else if (!ses || ses.did !== k.did || ses.leaving !== k.leaving) { ses = k; LS.set('gb4_session', ses); }
})();
// ses.leaving — දත්ත හංගලා තියෙන හේතුව: 1 = ගෙදරින් අයින් වෙමින්, 'delete' = ගෙදර මකන්න කිව්වා, තහවුරු නැහැ, 'gone' = server එක මේ ෆෝන් එක පිළිගන්නේ නැහැ
function keepSession(){ try { if (NATIVE && NATIVE.keepSession) NATIVE.keepSession(ses ? JSON.stringify(ses) : ''); } catch (e) {} }
if (ses && (!ses.token || !/^h[0-9a-f]{32}$/.test(ses.hid || ''))) ses = null;
const kBase = () => 'gb4:' + ses.hid + ':base', kQueue = () => 'gb4:' + ses.hid + ':queue';
let base = ses && !ses.leaving ? LS.get(kBase(), null) : null; // leaving = අයින් වෙන්න තීරණය කළා, server එක තාම තහවුරු කළේ නැහැ → දත්ත පෙන්නන්නේ නැහැ
// localStorage එක disk එකට යන්නේ තත්පර කීපයකට පස්සේ. ඒ අතරේ process එක මැරුණොත් නොයැවූ වෙනස නැති වෙනවා → APK එකේ දෙවෙනි පිටපතක් (uid එකම නිසා server එකේ දෙගුණ වෙන්නේ නැහැ)
function loadQueue(){
  const q = LS.get(kQueue(), []);
  try { if (NATIVE && NATIVE.keptQueue) JSON.parse(NATIVE.keptQueue(ses.hid)).forEach(op => { if (!q.some(x => x.uid === op.uid)) q.push(op); }); } catch (e) {}
  return q;
}
let queue = ses ? loadQueue() : [];
let S = null;
let epoch = 0;          // ගෙදර මාරු වුණාම වැඩි වෙනවා — පරණ ගෙදරට යවපු ඉල්ලීමක උත්තරයක් අලුත් එකට වැටෙන්නේ නැහැ
let revoked = false;    // server එක මේ ෆෝන් එක පිළිගන්නේ නැහැ (අයින් කරලා)
let myName = ses ? ses.name : '';
function saveQueue(){ try { if (ses && NATIVE && NATIVE.keepQueue) NATIVE.keepQueue(ses.hid, JSON.stringify(queue)); } catch (e) {}
  if (ses && !LS.set(kQueue(), queue)) toast('⚠️ ෆෝන් එකේ ඉඩ මදි — නෙට් එක දාලා sync කරන්න, නැත්නම් මේ වෙනස්කම් නැති වෙන්න පුළුවන්'); }
let density = LS.get('geda2_density', false);
let simple = LS.get('geda2_simple', false);
let theme = LS.get('geda2_theme', '') || (function(){ try{ return localStorage.getItem('geda_theme') || ''; }catch(e){ return ''; } })();
let tab = 'list', cat = 'සියල්ල', place = '', shopFilter = '', searchText = '', catSearchText = '', sortLowFirst = LS.get('geda2_sort', false);
let editingId = null, buyingId = null, online = true, lastOk = 0, lastTry = 0, inflight = false, dirty = true;

function rebuild(){
  if (!base) { S = null; return; }
  const st = C.normalize(clone(base), today());
  queue.forEach(op => C.apply(st, clone(op)));
  S = Object.assign({}, base, { items: st.items, lastCookDate: st.lastCookDate, monthStart: st.monthStart, ticks: st.ticks, requests: st.requests, spend: st.spend, shopDay: st.shopDay, recipes: st.recipes, bills: st.bills, gas: st.gas, budget: st.budget, plan: st.plan, doseLog: st.doseLog, aisles: st.aisles, waste: st.waste, log: base.paidLog || [] });
  // offline වෙනස්කම් එක්ක "තව දවස්" ගණන ආයේ හදනවා
  const rates = {}; Object.keys(base.rates || {}).forEach(id => { const it = S.items.find(i => i.id === id); const r = base.rates[id]; if (it && r.rate > 0) rates[id] = { rate: r.rate, daysLeft: Math.floor(it.qty / r.rate) }; });
  S.items.forEach(it => { const pd = (it.doses || []).reduce((x, d) => x + d.qty, 0); if (pd > 0) rates[it.id] = { rate: pd, daysLeft: Math.floor(it.qty / pd) }; });
  S.rates = rates;
  S.planNeeds = C.planNeeds(S, today());
  try { pushDoses(); } catch (e) {}
}
rebuild();

// ---------- network ----------
async function api(path, opts){
  opts = opts || {};
  if (ses && ses.leaving && !opts.leaving && !opts.anon) throw new Error('leaving'); // අයින් වෙමින් ඉද්දී ගෙදර දත්ත ඉල්ලන්නේ නැහැ (settings, backup…)
  const headers = Object.assign({}, opts.headers || {});
  if (ses && !opts.anon) { headers['Authorization'] = 'Bearer ' + ses.token; headers['X-Household'] = ses.hid; }
  const ep = epoch;
  if (opts.body) headers['Content-Type'] = 'application/json';
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = setTimeout(() => ctrl && ctrl.abort(), path.startsWith('/api/ai/') ? 95000 : 15000);
  try {
    const r = await fetch(path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined, cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
    if (ep !== epoch) throw Object.assign(new Error('switched'), { stale: true });
    if (r.status === 401 && !opts.anon && !opts.leaving && await isAuth(r)) { revoked = true; showRevoked(); throw Object.assign(new Error('auth'), { auth: true }); }
    return r;
  } finally { clearTimeout(t); }
}

function setBase(view){
  dirty = true;
  if (!ses || (view.home && view.home.householdId !== ses.hid)) return; // වෙන ගෙදරක දත්ත කවදාවත් ගන්නේ නැහැ
  base = view; LS.set(kBase(), base);
  if (view.home && (view.home.role !== ses.role || view.home.homeName !== ses.home || view.home.name !== ses.name)) { ses.role = view.home.role; ses.home = view.home.homeName; ses.name = myName = view.home.name; LS.set('gb4_session', ses); }
}

async function sync(){
  if (ses && ses.leaving) return finishLeave();
  if (inflight || !ses || revoked) return; inflight = true; lastTry = Date.now();
  const ep = epoch;
  const wasOnline = online;
  try {
    if (queue.length) {
      const sending = queue.slice(0, 200);
      const r = await api('/api/ops', { method: 'POST', body: { ops: sending } });
      if (!r.ok) throw new Error('ops ' + r.status);
      const j = await r.json();
      if (ep !== epoch) return;
      const done = new Set(j.results.map(x => x.uid));
      queue = queue.filter(op => !done.has(op.uid)); saveQueue();
      setBase(j.state);
      const bad = j.results.filter(x => !x.ok).length;
      if (bad) toast('⚠️ වෙනස්කම් ' + bad + 'ක් දාන්න බැරි වුණා — වෙන කෙනෙක් ඒ බඩුව අයින් කරලා වෙන්න පුළුවන්');
      try { if (NATIVE && NATIVE.refreshWidget) NATIVE.refreshWidget(); } catch (e) {}
    } else {
      const r = await api('/api/state?v=' + encodeURIComponent(base && base.tag ? base.tag : '0'));
      if (r.status === 200) { const v = await r.json(); if (ep !== epoch) return; setBase(v); }
      else if (r.status !== 204) throw new Error('state ' + r.status);
    }
    online = true; lastOk = Date.now();
  } catch (e) {
    if (e.stale) return;
    if (!e.auth) online = false;
  } finally {
    inflight = false;
    if (ep !== epoch) { flushSoon(); return; }
    if (dirty || wasOnline !== online) { dirty = false; rebuild(); render(); } else renderHeader();
    if (queue.length && online) setTimeout(sync, 300);
  }
}

let flushTimer = null;
function flushSoon(){ clearTimeout(flushTimer); flushTimer = setTimeout(sync, 250); }

// හැම වෙනස්කමක්ම මෙතනින්
function doOp(op){
  op.uid = uid(); op.date = today(); op.by = myName || ''; op.ts = Date.now();
  if (!S) return;
  const st = C.normalize(clone({ items: S.items, monthStart: S.monthStart, lastCookDate: S.lastCookDate, monthKey: S.monthKey, version: S.version, ticks: S.ticks, requests: S.requests, spend: S.spend, recipes: S.recipes, bills: S.bills, gas: S.gas, budget: S.budget }), today());
  const res = C.apply(st, clone(op));
  queue.push(op); saveQueue();
  rebuild(); render(); flushSoon();
  return res;
}

// ---------- toast with undo ----------
let toastTimer = null, toastUndo = null;
function toast(msg, undoFn){
  $('toastMsg').textContent = msg;
  try { speak(msg); } catch (e) {}
  toastUndo = undoFn || null;
  $('toastBtn').style.display = undoFn ? 'block' : 'none';
  $('toast').style.display = 'flex';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').style.display = 'none'; toastUndo = null; }, undoFn ? 6000 : 3000);
}
$('toastBtn').onclick = () => { const f = toastUndo; $('toast').style.display = 'none'; toastUndo = null; if (f) f(); };
function undoable(res, of, extra){
  if (!res || !res.ok || ((!res.changes || !res.changes.length) && !res.spent)) return null;
  return () => { doOp(Object.assign({ op: 'undo', changes: res.changes, of, spent: res.spent || 0 }, extra || {})); toast('↩️ අහෝසි කළා'); };
}

// ---------- helpers ----------
const item = id => S && S.items.find(i => i.id === id);
const need = it => C.shopNeeded(it, S && S.planNeeds ? S.planNeeds[it.id] : 0, today());
var lastDosesJson = ''; // var — rebuild() එක මේකට කලින් call වෙනවා (APK එකේ crash එක)
function pushDoses(){
  // APK එකට බෙහෙත් වෙලාවල් දෙනවා — alarm දාන්න
  if (!NATIVE || !NATIVE.setDoses || !S) return;
  const list = []; S.items.forEach(it => (it.doses || []).forEach(d => list.push({ id: it.id, name: it.name, unit: it.unit, time: d.time, qty: d.qty, who: d.who })));
  const j = JSON.stringify(list); if (j === lastDosesJson) return; lastDosesJson = j;
  try { NATIVE.setDoses(j); } catch (e) {}
}
function priceCompare(it){
  const ps = Object.keys(it.prices || {}).map(k => ({ shop: k, price: it.prices[k].price })).sort((a, b) => a.price - b.price);
  if (ps.length < 2) return '';
  return '<p class="muted" style="margin:0 0 6px">🏪 ' + ps.map((x, i) => `${esc(x.shop)} ${rs(x.price)}${i === 0 ? ' <b style="color:var(--main)">✓ ලාබම</b>' : ''}`).join(' • ') + '</p>';
}
function histChart(it){
  const h = (it.hist || []).filter(x => x.p > 0); if (h.length < 2) return '';
  const W = 280, H = 56, P = 6, ps = h.map(x => x.p), mn = Math.min(...ps), mx = Math.max(...ps), rng = mx - mn || 1;
  const pts = h.map((x, i) => [P + i * (W - 2 * P) / (h.length - 1), H - P - (x.p - mn) / rng * (H - 2 * P)]);
  const first = h[0], last = h[h.length - 1], diff = last.p - first.p;
  const col = diff > 0 ? 'var(--red)' : 'var(--main)';
  return `<div class="card" style="padding:8px 10px;margin:0 0 8px"><b style="font-size:13px">📊 මිල ඉතිහාසය</b>
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="මිල ඉතිහාසය"><polyline fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round" points="${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}"/>${pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="${col}"/>`).join('')}</svg>
    <p class="muted" style="margin:2px 0 0">${esc(first.d)} ${rs(first.p)} → ${esc(last.d)} <b>${rs(last.p)}</b> ${diff ? (diff > 0 ? '<span class="low">↑ ' + rs(diff) + '</span>' : '<span style="color:var(--main)">↓ ' + rs(-diff) + '</span>') : ''} • අඩුම ${rs(mn)} • වැඩිම ${rs(mx)}</p></div>`;
}
function daysLeftTxt(it){
  const r = S.rates && S.rates[it.id]; if (!r || it.qty <= 0) return '';
  const d = r.daysLeft;
  const cls = d <= 3 ? 'red' : d <= 7 ? 'amber' : '';
  const txt = d >= 60 ? '⏳ මාස ' + Math.floor(d / 30) + '+' : d === 0 ? '⏳ අදින් ඉවරයි' : '⏳ තව දවස් ' + d;
  return `<span class="tag ${cls}">${txt}</span>`;
}
function expiryTxt(it){
  const e = C.expiryStatus(it, today()); if (!e || e.level === 'ok') return '';
  return e.level === 'expired' ? '<span class="tag red">⛔ කල් ඉකුත්</span>' : `<span class="tag amber">⏰ දවස් ${e.left}න් කල් ඉකුත්</span>`;
}
function priceTxt(it){
  if (!it.price) return '';
  let s = rs(it.price) + (it.unit ? '/' + esc(it.unit) : '');
  if (it.prevPrice && it.prevPrice !== it.price) s += it.price > it.prevPrice ? ' <span class="low">↑</span>' : ' <span style="color:var(--main)">↓</span>';
  return s;
}
function usedShops(){ const set = new Set(C.SHOPS); S.items.forEach(i => i.shop && set.add(i.shop)); return [...set]; }
function usedPlaces(){ const set = new Set(); S.items.forEach(i => i.place && set.add(i.place)); return [...set]; }

// ---------- actions ----------
function adjust(id, dir){
  const it = item(id); if (!it) return;
  const step = C.stepFor(it);
  if (dir < 0 && it.qty <= 0) return toast(it.name + ' දැනටමත් 0යි');
  const res = doOp({ op: 'adjust', id, delta: dir * step, why: dir < 0 ? 'use' : 'add' });
  toast((dir < 0 ? '➖ ' : '➕ ') + it.name + ' ' + fmt(step) + (it.unit ? ' ' + it.unit : ''), undoable(res, dir < 0 ? 'use' : 'add'));
}
function finishItem(id){
  const it = item(id); if (!it || it.qty <= 0) return toast('දැනටමත් ඉවරයි');
  const res = doOp({ op: 'adjust', id, delta: -it.qty, why: 'use' });
  closeSheets(); toast('🚫 ' + it.name + ' ඉවරයි — සාප්පු ලිස්ට් එකට වැටුණා', undoable(res, 'use'));
}
function cook(){
  if (!S) return;
  const cookItems = S.items.filter(i => i.daily > 0);
  if (!cookItems.length) return toast('“දවසට උයන්න” ප්‍රමාණයක් දාපු බඩු නැහැ — බඩුවක් ✏️ කරලා දාන්න');
  if (S.lastCookDate === today() && !confirm('අද දැනටමත් උයන්න අඩු කළා. ආයෙත් අඩු කරන්නද?')) return;
  const prev = S.lastCookDate;
  const res = doOp({ op: 'cook' });
  toast('🍳 අද උයන ප්‍රමාණය අඩු කළා (බඩු ' + cookItems.length + ')', undoable(res, 'cook', { prevCookDate: prev }));
}

// ⬅️ බැක් බටන් එක: ඇරිලා තියෙන කොටස වහනවා / ලිස්ට් එකට එනවා — ඇප් එක වහන්නේ ඒ දෙකම නැති වෙලාවට විතරයි
let guard = false, ignorePop = false;
const sheetOpen = () => [...document.querySelectorAll('.sheet')].some(x => x.style.display === 'block');
function syncGuard(){
  const need = sheetOpen() || tab !== 'list';
  try {
    if (need && !guard) { history.pushState({ g: 1 }, ''); guard = true; }
    else if (!need && guard) { guard = false; ignorePop = true; history.back(); }
  } catch (e) {}
}
window.addEventListener('popstate', () => {
  if (ignorePop) { ignorePop = false; return; }
  guard = false;
  if (sheetOpen()) closeSheets();
  else if (tab !== 'list') { tab = 'list'; render(); window.scrollTo(0, 0); }
  syncGuard();
});
function openSheet(id){ setTimeout(syncGuard, 0); $('sheetBack').style.display = 'block'; $(id).style.display = 'block'; }
function closeSheets(){ setTimeout(syncGuard, 0); editingId = null; buyingId = null; stopScan(); $('sheetBack').style.display = 'none'; document.querySelectorAll('.sheet').forEach(s => s.style.display = 'none'); }
$('sheetBack').onclick = closeSheets;
document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheets);

$('e-cat').innerHTML = C.CATS.map(c => `<option>${esc(c)}</option>`).join('');
function fillLists(){
  $('shops').innerHTML = usedShops().map(s => `<option value="${esc(s)}">`).join('');
  const pl = new Set(C.PLACES.concat(usedPlaces()));
  $('placesList').innerHTML = [...pl].map(s => `<option value="${esc(s)}">`).join('');
}
function openEdit(id, opts){
  opts = opts || {};
  const it = id ? item(id) : null;
  editingId = id || 'new';
  fillLists();
  $('editTitle').textContent = it ? (opts.fromCatalog ? '➕ ' + it.name + ' — ප්‍රමාණය දාන්න' : C.iconFor(it) + ' ' + it.name) : '➕ අලුත් බඩුවක්';
  $('itemQuick').innerHTML = it && !opts.fromCatalog ? `<div class="quick">
      <button data-act="minus" data-id="${esc(it.id)}"><b>−</b>${fmt(C.stepFor(it))}</button>
      <button data-act="plus" data-id="${esc(it.id)}"><b>+</b>${fmt(C.stepFor(it))}</button>
      <button data-act="finish" data-id="${esc(it.id)}"><b>🚫</b>ඉවරයි</button>
      <button data-act="buy1" data-id="${esc(it.id)}"><b>🛒</b>ගත්තා</button></div>
      <p class="muted" style="margin:0 0 6px">දැන් <b>${fmt(it.qty)}${unitTxt(it)}</b> ${daysLeftTxt(it)} ${expiryTxt(it)} ${it.price ? '• ' + priceTxt(it) : ''}</p>${priceCompare(it)}${histChart(it)}${it.qty > 0 ? `<div class="row"><button class="btn danger" data-act="wasteItem" data-id="${esc(it.id)}" style="flex:1">🗑️ විසි කළා (නරක් වුණා / කල් ඉකුත්)</button></div>` : ''}` : '';
  $('e-icon').value = it ? (it.icon || '') : '';
  $('e-icon').placeholder = it ? C.iconFor(it) : '📦';
  $('e-name').value = it ? it.name : (opts.name || '');
  $('e-cat').value = it ? it.cat : (cat !== 'සියල්ල' ? cat : 'වෙනත්');
  $('e-unit').value = it ? it.unit : '';
  $('e-qty').value = it ? fmt(it.qty) : '';
  $('e-monthly').value = it && it.monthly ? fmt(it.monthly) : '';
  $('e-daily').value = it && it.daily ? fmt(it.daily) : '';
  $('e-low').value = it && it.low ? fmt(it.low) : '';
  $('e-price').value = it && it.price ? fmt(it.price) : '';
  $('e-expiry').value = it ? it.expiry : '';
  $('e-shop').value = it ? it.shop : '';
  $('e-place').value = it ? it.place : '';
  $('e-barcode').value = it ? it.barcode : (opts.barcode || '');
  $('e-del').style.display = it ? '' : 'none';
  $('e-doses').innerHTML = (it && it.doses ? it.doses : []).map(doseRow).join('');
  $('e-repeat').value = it && it.repeat ? String(it.repeat.days) : '0';
  if (!$('e-repeat').value) { $('e-repeat').insertAdjacentHTML('beforeend', `<option value="${it.repeat.days}">දවස් ${it.repeat.days}කට</option>`); $('e-repeat').value = String(it.repeat.days); }
  $('e-repeatQty').value = it && it.repeat ? fmt(it.repeat.qty) : '';
  $('e-onlyOut').checked = !!(it && it.onlyOut);
  showDoseBox();
  openSheet('editSheet');
  if (!it && !opts.name) setTimeout(() => $('e-name').focus(), 50);
}
function doseRow(d){
  return `<div class="rrow" style="grid-template-columns:110px 70px 1fr 40px"><input class="d-time" type="time" value="${d ? esc(d.time) : '08:00'}"><input class="d-qty" type="number" step="any" min="0" inputmode="decimal" value="${d ? fmt(d.qty) : 1}" placeholder="ප්‍රමාණය"><input class="d-who" maxlength="30" placeholder="කාටද (උදා: සීයා)" value="${d ? esc(d.who) : ''}"><button class="mini danger" data-act="rrowdel">✕</button></div>`;
}
function showDoseBox(){ $('doseBox').style.display = ($('e-cat').value === 'බෙහෙත්' || document.querySelector('#e-doses .rrow')) ? '' : 'none'; }
$('e-cat').addEventListener('change', showDoseBox);
$('e-addDose').onclick = () => $('e-doses').insertAdjacentHTML('beforeend', doseRow(null));
function numVal(id){ const v = parseFloat($(id).value); return isFinite(v) && v >= 0 ? v : 0; }
$('e-save').onclick = () => {
  const name = $('e-name').value.trim(); if (!name) { $('e-name').focus(); return toast('නම දාන්න'); }
  const isNew = editingId === 'new';
  const it = {
    id: isNew ? 'x' + uid() : editingId, name, cat: $('e-cat').value, unit: $('e-unit').value.trim(), icon: $('e-icon').value.trim(),
    onlyOut: $('e-onlyOut').checked, monthly: numVal('e-monthly'), daily: numVal('e-daily'), low: numVal('e-low'), price: numVal('e-price'),
    expiry: $('e-expiry').value || '', shop: $('e-shop').value.trim(), place: $('e-place').value.trim(), barcode: $('e-barcode').value.trim(),
    repeat: Number($('e-repeat').value) > 0 ? { days: Number($('e-repeat').value), qty: numVal('e-repeatQty') || C.stepFor({ unit: $('e-unit').value, daily: 0, monthly: 0 }) || 1 } : null,
    doses: [...document.querySelectorAll('#e-doses .rrow')].map(r => ({ time: r.querySelector('.d-time').value, qty: parseFloat(r.querySelector('.d-qty').value) || 1, who: r.querySelector('.d-who').value.trim() })).filter(d => d.time)
  };
  const q = $('e-qty').value.trim();
  if (q !== '' || isNew) it.qty = numVal('e-qty');
  doOp({ op: 'upsert', item: it });
  closeSheets(); toast('✅ ' + name + (isNew ? ' එකතු කළා' : ' තියාගත්තා'));
};
$('e-del').onclick = () => {
  const it = item(editingId); if (!it) return;
  if (!confirm('“' + it.name + '” ලිස්ට් එකෙන් අයින් කරන්නද?')) return;
  const copy = clone(it);
  doOp({ op: 'delete', id: it.id }); closeSheets();
  toast('🗑️ ' + copy.name + ' අයින් කළා', () => { doOp({ op: 'upsert', item: copy }); toast('↩️ ආපහු දැම්මා'); });
};

// තනි බඩුවක් "ගත්තා" — ප්‍රමාණය + මිල + කල් ඉකුත් දිනය
function openBuy(id){
  const it = item(id); if (!it) return;
  closeSheets(); buyingId = id;
  $('buyTitle').textContent = '🛒 ' + it.name + ' ගත්තා';
  $('b-qty').value = fmt(need(it) || C.stepFor(it) || 1);
  $('b-price').value = ''; $('b-price').placeholder = it.price ? 'අන්තිම මිල ' + rs(it.price) + '/' + (it.unit || 'එකක්') : 'නොදන්නවා නම් හිස්';
  $('b-expiry').value = ''; $('b-shop').value = it.shop || ''; fillLists();
  openSheet('buySheet');
}
$('b-save').onclick = () => {
  const it = item(buyingId); if (!it) return closeSheets();
  const qty = numVal('b-qty'), price = numVal('b-price'), exp = $('b-expiry').value;
  if (!qty) return toast('ප්‍රමාණය දාන්න');
  const res = doOp({ op: 'buy', items: [{ id: it.id, qty, price }], shop: $('b-shop').value.trim() });
  if (exp) doOp({ op: 'upsert', item: { id: it.id, expiry: exp } });
  closeSheets(); toast('✅ ' + it.name + ' +' + fmt(qty) + (price ? ' • ' + rs(price) : ''), undoable(res, 'buy'));
};

function addCatalog(id){
  const x = CATALOG.find(c => c.id === id); if (!x || inList(x)) return;
  doOp({ op: 'upsert', item: { id: x.id, name: x.name, cat: x.cat, unit: x.unit, icon: x.icon || '', qty: 0, monthly: 0, daily: 0, low: 0 } });
  openEdit(x.id, { fromCatalog: true });
}

// ---------- requests ----------
$('reqAdd').onclick = () => {
  const t = $('reqText').value.trim(); if (!t) return $('reqText').focus();
  doOp({ op: 'request', rid: 'r' + uid(), text: t }); $('reqText').value = '';
  toast('📝 ඉල්ලීම දැම්මා — ෆෝන් ඔක්කොටම පේනවා');
};
$('reqText').addEventListener('keydown', e => { if (e.key === 'Enter') $('reqAdd').click(); });

// ---------- shopping (ticks ෆෝන් ඔක්කොටම එකයි) ----------
function shopRows(){
  return S.items.map(it => ({ it, need: need(it), tick: S.ticks[it.id] })).filter(x => x.need > 0 || x.tick);
}
function openReqs(){ return (S.requests || []).filter(r => !r.done); }
function rowQty(id){ const el = document.querySelector(`.shopq[data-id="${CSS.escape(id)}"]`); const v = el ? parseFloat(el.value) : NaN; return isFinite(v) && v > 0 ? v : null; }
function toggleTick(key){
  const t = S.ticks[key];
  if (t) return doOp({ op: 'tick', key, on: false });
  if (key.startsWith('r:')) return doOp({ op: 'tick', key, on: true, qty: 1 });
  const it = item(key); if (!it) return;
  doOp({ op: 'tick', key, on: true, qty: rowQty(key) || need(it) || 1 });
}
function finishShopping(){
  const items = [], reqs = [];
  Object.keys(S.ticks).forEach(k => {
    const t = S.ticks[k];
    if (k.startsWith('r:')) reqs.push(k.slice(2));
    else if (item(k)) items.push({ id: k, qty: t.qty || 0, price: t.price || 0 });
  });
  const extra = parseFloat(($('extraSpent') || {}).value) || 0;
  if (!items.length && !reqs.length && !extra) return toast('මුලින් ගත්තු බඩු ටික ☐ tap කරන්න');
  const shop = ($('shopWhere') || {}).value || '';
  const res = doOp({ op: 'buy', items, requests: reqs, extraSpent: extra, shop });
  const total = items.reduce((a, b) => a + (b.price || 0), 0) + extra;
  toast('✅ බඩු ' + items.length + 'ක් තොගයට දැම්මා' + (total ? ' • ' + rs(total) : ''), undoable(res, 'buy'));
}
function shopText(){
  const rows = S.items.map(it => ({ it, need: need(it) })).filter(x => x.need > 0);
  const reqs = openReqs();
  let txt = '🛒 සාප්පු ලිස්ට් (' + today() + ')\n';
  if (reqs.length) { txt += '\n📝 ඉල්ලීම්:\n'; reqs.forEach(r => txt += '• ' + r.text + (r.by ? ' (' + r.by + ')' : '') + '\n'); }
  const groups = {};
  rows.forEach(x => { const s = x.it.shop || 'වෙනත්'; (groups[s] = groups[s] || []).push(x); });
  Object.keys(groups).forEach(s => { txt += '\n🏪 ' + s + ':\n'; groups[s].forEach(x => { txt += '• ' + x.it.name + ' — ' + fmt(x.need) + (x.it.unit ? ' ' + x.it.unit : '') + '\n'; }); });
  return rows.length || reqs.length ? txt : '';
}
async function copyText(txt){
  try { await navigator.clipboard.writeText(txt); return true; }
  catch (e) { const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (er) {} ta.remove(); return ok; }
}

// ---------- barcode ----------
const canWebScan = 'BarcodeDetector' in window && navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
const canScan = !!(NATIVE && NATIVE.scan) || canWebScan;
let scanStream = null, scanTimer = null, scanTarget = null;
document.querySelectorAll('#scanBtn, #e-scan').forEach(b => b.style.display = canScan ? '' : 'none');
async function startScan(target){
  scanTarget = target || null;
  if (NATIVE && NATIVE.scan) { NATIVE.scan(); return; }
  if (!canWebScan) return toast('මේ ෆෝන් එකේ scan කරන්න බැහැ');
  if (!target) closeSheets();
  $('scanMsg').textContent = 'කැමරාව barcode එකට අල්ලන්න…';
  $('scanSheet').style.display = 'block'; $('sheetBack').style.display = 'block';
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const v = $('scanVideo'); v.srcObject = scanStream; await v.play();
    const det = new BarcodeDetector();
    scanTimer = setInterval(async () => {
      try { const codes = await det.detect(v); if (codes.length) { const c = codes[0].rawValue; stopScan(); $('scanSheet').style.display = 'none'; onScan(c); } } catch (e) {}
    }, 300);
  } catch (e) { $('scanMsg').textContent = '⚠️ කැමරාව අරින්න බැරි වුණා — permission දෙන්න'; }
}
function stopScan(){ clearInterval(scanTimer); scanTimer = null; if (scanStream) { scanStream.getTracks().forEach(t => t.stop()); scanStream = null; } }
function onScan(code){
  code = String(code || '').trim(); if (!code) return;
  if (scanTarget === 'edit') { $('e-barcode').value = code; scanTarget = null; return; }
  const it = S && S.items.find(i => i.barcode === code);
  if (it) { closeSheets(); openEdit(it.id); return; }
  closeSheets();
  $('linkCode').textContent = code;
  $('linkSel').innerHTML = '<option value="">— බඩුවක් තෝරන්න —</option>' + S.items.slice().sort((a, b) => a.name.localeCompare(b.name, 'si')).map(i => `<option value="${esc(i.id)}">${esc(i.name)}</option>`).join('');
  $('linkSheet').dataset.code = code;
  openSheet('linkSheet');
}
window.gedaOnScan = onScan; // APK එකෙන් scan result එක මෙතනට එනවා
$('scanBtn').onclick = () => startScan();
$('e-scan').onclick = () => startScan('edit');
$('linkNew').onclick = () => { const code = $('linkSheet').dataset.code; closeSheets(); openEdit(null, { barcode: code }); };
$('linkSave').onclick = () => {
  const id = $('linkSel').value, code = $('linkSheet').dataset.code; if (!id) return toast('බඩුවක් තෝරන්න');
  doOp({ op: 'upsert', item: { id, barcode: code } }); closeSheets(); toast('🔗 Barcode එක සම්බන්ධ කළා'); openEdit(id);
};

// ---------- render ----------
function render(){
  setTimeout(syncGuard, 0);
  const y = window.scrollY;
  renderHeader();
  const views = ['list','low','shop','req','pay','month','catalog'];
  if (!S) { views.forEach(v => $('view-' + v).style.display = 'none'); return; }
  if (simple && (tab === 'low' || tab === 'month' || tab === 'catalog' || tab === 'pay')) tab = 'list';
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  views.forEach(v => $('view-' + v).style.display = v === tab ? 'block' : 'none');
  const lows = S.items.filter(C.isLow);
  const exp = S.items.filter(it => { const e = C.expiryStatus(it, today()); return e && e.level !== 'ok'; });
  const shopN = S.items.filter(it => need(it) > 0).length + openReqs().length;
  const reqN = openReqs().length;
  const T = $('tabs').children;
  T[1].innerHTML = '<span class="ic">⚠️</span>අඩු' + (lows.length + exp.length ? `<span class="cnt">${lows.length + exp.length}</span>` : '');
  T[2].innerHTML = '<span class="ic">🛒</span>සාප්පු' + (shopN ? `<span class="cnt" style="background:#1c2b22">${shopN}</span>` : '');
  T[3].innerHTML = '<span class="ic">📝</span>ඉල්ලීම්' + (reqN ? `<span class="cnt">${reqN}</span>` : '');
  const billN = C.billsStatus(S, today()).filter(b => !b.paid && b.left <= 3).length;
  T[4].innerHTML = '<span class="ic">💡</span>ගෙවීම්' + (billN ? `<span class="cnt">${billN}</span>` : '');
  renderAlerts();
  if (tab === 'list') renderList();
  if (tab === 'low') renderLow(lows);
  if (tab === 'shop') renderShop();
  if (tab === 'req') renderReq();
  if (tab === 'pay') renderPay();
  if (tab === 'month') renderMonth();
  if (tab === 'catalog') renderCatalog();
  requestAnimationFrame(() => window.scrollTo(0, y));
}

function renderHeader(){
  let s;
  if (!ses) s = 'ආයුබෝවන්';
  else if (revoked) s = '🔐 මේ ෆෝන් එක ගෙදරින් අයින් කරලා';
  else if (!online) s = '📴 ඕෆ්ලයින්' + (queue.length ? ` — වෙනස්කම් ${queue.length}ක් නෙට් ආපුවාම යනවා` : '');
  else if (queue.length) s = '⏳ යවනවා…';
  else if (lastOk) s = '✅ ෆෝන් ඔක්කොටම එකයි · ' + new Date(lastOk).toLocaleTimeString('si-LK', { hour: '2-digit', minute: '2-digit' });
  else s = 'පූරණය වෙනවා…';
  $('syncLine').textContent = s;
}

function renderAlerts(){
  const al = C.alerts(S, today(), S.rates).filter(a => a.kind !== 'requests' || tab !== 'req');
  const go = { expired: 'low', expiry: 'low', ending: 'low', finished: 'shop', requests: 'req', shopday: 'shop', bill: 'pay', billLate: 'pay', gas: 'pay', budget: 'pay', budgetOver: 'pay', summary: 'month' };
  const red = { expired: 1, finished: 1, billLate: 1, budgetOver: 1 };
  $('alerts').innerHTML = tab === 'list' || tab === 'shop' ? al.slice(0, 4).map(a => `<div class="alert ${red[a.kind] ? 'red' : ''}" data-act="gotab" data-id="${go[a.kind] || 'list'}">${esc(a.text)}</div>`).join('') : '';
}

function itemRow(it){
  const low = C.isLow(it);
  const pct = it.monthly > 0 ? Math.min(100, it.qty / it.monthly * 100) : 0;
  const sub = [daysLeftTxt(it), expiryTxt(it), it.place ? `<span class="tag">📍 ${esc(it.place)}</span>` : ''].join('');
  return `<div class="itemrow"><span class="ico" data-act="edit" data-id="${esc(it.id)}">${esc(C.iconFor(it))}</span><div class="ri-info" data-act="edit" data-id="${esc(it.id)}"><div class="ri-name">${esc(it.name)} ${low ? '<span class="low">• අඩුයි</span>' : ''}</div>`
    + (sub ? `<div class="ri-sub">${sub}</div>` : '')
    + (it.monthly > 0 ? `<div class="ri-sub hide-simple">මාසෙට ${fmt(it.monthly)}${unitTxt(it)}<div class="bar"><i class="${low ? 'lowc' : ''}" style="width:${pct}%"></i></div></div>` : '')
    + `</div><div class="ri-side${low ? ' low' : ''}">${fmt(it.qty)}${unitTxt(it)}</div>`
    + `<div class="ri-actions"><button class="mini" data-act="minus" data-id="${esc(it.id)}" aria-label="අඩු කරන්න">−</button><button class="mini" data-act="plus" data-id="${esc(it.id)}" aria-label="වැඩි කරන්න">+</button></div></div>`;
}

function renderList(){
  const cookItems = S.items.filter(i => i.daily > 0);
  $('cookNote').textContent = S.lastCookDate === today()
    ? '✅ අද උයන්න අඩු කළා. (' + cookItems.length + ' බඩු)'
    : 'එක ටැප් එකෙන් දවසට උයන ප්‍රමාණය අඩු වෙනවා: ' + cookItems.slice(0, 5).map(i => i.name).join(', ') + (cookItems.length > 5 ? '…' : '');
  const todayPlan = (S.plan || {})[today()] || [];
  const rs2 = (S.recipes || []).slice().sort((a, b) => (todayPlan.includes(b.rid) ? 1 : 0) - (todayPlan.includes(a.rid) ? 1 : 0));
  renderDoses();
  $('recipeChips').innerHTML = rs2.map(r => `<button class="${todayPlan.includes(r.rid) ? 'planned' : ''}" data-act="cookr" data-id="${esc(r.rid)}"><b>${esc(r.icon)}</b>${esc(r.name)}${todayPlan.includes(r.rid) ? ' 📅' : ''}</button>`).join('') || '<span class="muted">වට්ටෝරු නැහැ — ⚙️ වට්ටෝරු එකෙන් දාන්න</span>';
  const cats = CAT_ORDER.filter(c => c === 'සියල්ල' || S.items.some(i => i.cat === c));
  if (!cats.includes(cat)) cat = 'සියල්ල';
  $('cats').innerHTML = cats.map(c => {
    const list = c === 'සියල්ල' ? S.items : S.items.filter(i => i.cat === c);
    const lowN = list.filter(C.isLow).length;
    return `<button class="${c === cat ? 'on' : ''}" data-act="cat" data-id="${esc(c)}">${CAT_EMOJI[c] || '📦'} ${esc(c)}<small>${list.length} බඩු${lowN ? ' • ⚠️ ' + lowN : ''}</small></button>`;
  }).join('');
  const pls = usedPlaces();
  if (place && !pls.includes(place)) place = '';
  $('places').innerHTML = pls.length ? `<button class="${place ? '' : 'on'}" data-act="place" data-id="">📍 ඕනම තැනක්</button>` + pls.map(p => `<button class="${p === place ? 'on' : ''}" data-act="place" data-id="${esc(p)}">${esc(p)}</button>`).join('') : '';
  const q = searchText.toLowerCase();
  let shown = q ? S.items.filter(i => (i.name + ' ' + i.place + ' ' + i.shop).toLowerCase().includes(q)) : S.items.filter(i => (cat === 'සියල්ල' || i.cat === cat) && (!place || i.place === place));
  shown = shown.slice().sort((a, b) => (sortLowFirst ? (C.isLow(a) ? 0 : 1) - (C.isLow(b) ? 0 : 1) : 0) || (CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat)) || a.name.localeCompare(b.name, 'si'));
  $('sortBtn').textContent = sortLowFirst ? '🔀 අඩු ඒවා උඩට: ON' : '🔀 අඩු ඒවා උඩට: OFF';
  $('items').innerHTML = shown.length ? `<div class="list">${shown.map(itemRow).join('')}</div>`
    : `<div class="card">${q ? '“' + esc(searchText) + '” නමින් බඩුවක් නැහැ. <button class="btn" data-act="addnamed">➕ ඒක එකතු කරන්න</button>' : 'මේ කාණ්ඩයේ බඩු නැහැ.'}</div>`;
}

function renderLow(lows){
  const t = today();
  const exp = S.items.map(it => ({ it, e: C.expiryStatus(it, t) })).filter(x => x.e && x.e.level !== 'ok').sort((a, b) => a.e.left - b.e.left);
  const ending = S.items.filter(it => { const r = S.rates[it.id]; return r && it.qty > 0 && r.daysLeft <= 7 && !C.isLow(it); }).sort((a, b) => S.rates[a.id].daysLeft - S.rates[b.id].daysLeft);
  let h = '';
  if (exp.length) h += `<div class="cathead"><span>⏰ කල් ඉකුත් / ළඟදීම</span><span>${exp.length}</span></div><div class="list">${exp.map(x => itemRow(x.it)).join('')}</div>`;
  if (ending.length) h += `<div class="cathead"><span>⏳ සතියකින් ඉවර වෙන</span><span>${ending.length}</span></div><div class="list">${ending.map(itemRow).join('')}</div>`;
  h += `<div class="cathead"><span>⚠️ අඩු බඩු</span><span>${lows.length}</span></div>`;
  h += lows.length ? `<div class="list">${lows.sort((a, b) => a.qty - b.qty).map(itemRow).join('')}</div>` : '<div class="card">👍 අඩු බඩු නැහැ!</div>';
  $('view-low').innerHTML = `<div class="card"><h3>⚠️ අවධානය ඕන බඩු</h3><p class="muted">කල් ඉකුත් වෙන, ඉක්මනින් ඉවර වෙන, අඩු වෙලා තියෙන ඒවා. "අඩුයි" සීමාව සහ කල් ඉකුත් දිනය බඩුවේ නම tap කරලා දාන්න.</p></div>` + h;
}

function renderShop(){
  const rows = shopRows();
  const reqs = openReqs();
  const shops = [...new Set(rows.map(x => x.it.shop || ''))];
  if (shopFilter && !shops.includes(shopFilter === '-' ? '' : shopFilter)) shopFilter = '';
  const vis = rows.filter(x => !shopFilter || (x.it.shop || '-') === shopFilter);
  const ticked = Object.keys(S.ticks).length;
  const total = rows.length + reqs.length;
  const est = vis.filter(x => !x.tick).reduce((a, x) => a + (x.it.price || 0) * x.need, 0);
  const paid = Object.values(S.ticks).reduce((a, t) => a + (t.price || 0), 0);
  const pct = total ? Math.round(ticked / total * 100) : 100;
  let h = `<div class="card"><h3>🛒 සාප්පු ලිස්ට්</h3><p class="muted hide-simple">ගත්තාම ☐ tap කරන්න — ෆෝන් ඔක්කොටම පේනවා, ඒ නිසා එකම දේ දෙපාරක් ගන්නේ නැහැ. ගෙවපු ගණනත් දාන්න පුළුවන්.</p>`
    + `<div class="bar"><i style="width:${pct}%"></i></div><p style="margin:8px 0 0"><b>${ticked} / ${total} ගත්තා</b>${est ? ` <span class="muted">• ඉතිරි ඇස්තමේන්තුව ${rs(est)}</span>` : ''}${paid ? ` <span class="muted">• ගෙවපු ${rs(paid)}</span>` : ''}</p>`
    + `<div class="hide-simple"><label for="extraSpent" style="font-weight:400" class="muted">ලිස්ට් එකේ නැති දේවල් වලට ගෙවපු ගණන (රු.)</label><input id="extraSpent" type="number" min="0" inputmode="decimal" placeholder="0"></div>`
    + `<div class="hide-simple"><label for="shopWhere" style="font-weight:400" class="muted">ගත්තේ කොහෙන්ද (මිල සංසන්දනයට)</label><input id="shopWhere" list="shops" maxlength="30" placeholder="පොළ, සුපර්මාර්කට්…"></div>`
    + `<div class="row"><button class="btn primary" data-act="finishShop" style="flex:1">✅ සාප්පු ඉවරයි — තොගයට දාන්න</button></div>`
    + `<div class="row"><button class="btn" data-act="copyshop">📋 කොපි</button><button class="btn" data-act="wa">💬 WhatsApp</button><button class="btn hide-simple" data-act="aisleOpen">🗺️ කඩේ පිළිවෙළ</button></div></div>`;
  if (shops.length > 1 || (shops.length === 1 && shops[0])) {
    h += `<div class="chips"><button class="${shopFilter ? '' : 'on'}" data-act="shopf" data-id="">🏪 ඔක්කොම</button>` + shops.map(s => `<button class="${(s || '-') === shopFilter ? 'on' : ''}" data-act="shopf" data-id="${esc(s || '-')}">${esc(s || 'නොදන්න')}</button>`).join('') + '</div>';
  }
  if (reqs.length && !shopFilter) {
    h += `<div class="cathead"><span>📝 ඉල්ලීම්</span><span>${reqs.length}</span></div><div class="list">` + reqs.map(r => {
      const t = S.ticks['r:' + r.rid];
      return `<div class="itemrow${t ? ' done' : ''}"><button class="mini" data-act="tick" data-id="r:${esc(r.rid)}">${t ? '☑' : '☐'}</button><div class="ri-info" data-act="tick" data-id="r:${esc(r.rid)}"><div class="ri-name">${esc(r.text)}</div><div class="ri-sub">${r.by ? esc(r.by) + ' ඉල්ලුවා' : ''}${t && t.by ? ' • ✓ ' + esc(t.by) : ''}</div></div></div>`;
    }).join('') + '</div>';
  }
  if (!vis.length && !reqs.length) h += '<div class="card">👍 ගන්න දෙයක් නැහැ — හැමදේම තියෙනවා!</div>';
  else {
    vis.sort((a, b) => ((!!a.tick) - (!!b.tick)) || (a.it.shop || '').localeCompare(b.it.shop || '') || (aisleIdx(a.it.shop, a.it.cat) - aisleIdx(b.it.shop, b.it.cat)) || a.it.name.localeCompare(b.it.name, 'si'));
    let cur = null, open = false, curCat = null;
    vis.forEach(x => {
      const done = !!x.tick;
      const g = done ? '✅ ගත්තා' : '🏪 ' + (x.it.shop || 'කොහෙන්ද කියලා නැහැ');
      if (g !== cur) { if (open) h += '</div>'; cur = g; curCat = null; h += `<div class="cathead"><span>${esc(g)}</span></div><div class="list">`; open = true; }
      if (!done && x.it.cat !== curCat) { curCat = x.it.cat; h += `<div class="aisle">${CAT_EMOJI[curCat] || '📦'} ${esc(curCat)}</div>`; }
      const id = esc(x.it.id);
      h += `<div class="itemrow${done ? ' done' : ''}"><button class="mini" data-act="tick" data-id="${id}" aria-label="ගත්තා">${done ? '☑' : '☐'}</button>`
        + `<div class="ri-info"><div class="ri-name" data-act="tick" data-id="${id}">${esc(C.iconFor(x.it))} ${esc(x.it.name)}</div><div class="ri-sub">${S.planNeeds[x.it.id] > x.it.qty && !done ? '<span class="tag amber">📅 සැලැස්මට</span>' : ''}${!done && C.repeatDue(x.it, today()) ? '<span class="tag">🔄 පුරුද්ද</span>' : ''}දැන් ${fmt(x.it.qty)}${unitTxt(x.it)}${x.it.price && !done ? ' • ~' + rs(x.it.price * x.need) : ''}${done && x.tick.by ? ' • ✓ ' + esc(x.tick.by) : ''}</div>`
        + (done ? `<input class="pricein" type="number" min="0" inputmode="decimal" data-price="${id}" placeholder="රු. ගෙවපු" value="${x.tick.price ? fmt(x.tick.price) : ''}">` : '')
        + `</div><input class="shopq" type="number" step="any" min="0" inputmode="decimal" data-id="${id}" value="${fmt(done ? x.tick.qty : x.need)}" aria-label="ප්‍රමාණය"><span class="muted" style="min-width:24px">${esc(x.it.unit)}</span></div>`;
    });
    if (open) h += '</div>';
  }
  const extraVal = $('extraSpent') ? $('extraSpent').value : '', whereVal = $('shopWhere') ? $('shopWhere').value : (shopFilter && shopFilter !== '-' ? shopFilter : '');
  $('view-shop').innerHTML = h;
  if ($('extraSpent')) $('extraSpent').value = extraVal;
  if ($('shopWhere')) $('shopWhere').value = whereVal;
  fillLists();
}

function renderReq(){
  const all = (S.requests || []).slice().sort((a, b) => (a.done - b.done) || (b.ts - a.ts));
  if (!all.length) { $('reqList').innerHTML = '<div class="card muted">තාම ඉල්ලීම් නැහැ.</div>'; return; }
  $('reqList').innerHTML = '<div class="list">' + all.map(r => {
    const t = r.ts ? new Date(r.ts).toLocaleString('si-LK', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    return `<div class="itemrow${r.done ? ' done' : ''}"><button class="mini" data-act="reqdone" data-id="${esc(r.rid)}">${r.done ? '☑' : '☐'}</button><div class="ri-info"><div class="ri-name">${esc(r.text)}</div><div class="ri-sub">${r.by ? esc(r.by) + ' • ' : ''}${esc(t)}${r.done ? ' • ✓ ගත්තා' + (r.doneBy ? ' (' + esc(r.doneBy) + ')' : '') : ''}</div></div><button class="mini danger" data-act="reqdel" data-id="${esc(r.rid)}" aria-label="අයින් කරන්න">🗑</button></div>`;
  }).join('') + '</div>';
}

function renderMonth(){
  const sum = S.summary || {};
  const mk = S.monthKey || today().slice(0, 7);
  const spend = S.spend || {};
  const thisM = C.monthTotal(S, mk);
  // අන්තිම මාස 6
  const ms = []; let y = Number(mk.slice(0, 4)), m = Number(mk.slice(5, 7));
  for (let i = 0; i < 6; i++) { ms.unshift(y + '-' + String(m).padStart(2, '0')); m--; if (!m) { m = 12; y--; } }
  const mt = k => C.monthTotal(S, k);
  const max = Math.max(1, ...ms.map(mt));
  let h = `<div class="card"><h3>💰 මේ මාසේ වියදම</h3><div class="big">${rs(thisM)}</div>`;
  const prevM = mt(ms[4]);
  if (prevM && thisM) h += `<p class="muted" style="margin:0 0 8px">පහුගිය මාසේ ${rs(prevM)} — ${thisM > prevM ? '<span class="low">↑ ' + rs(thisM - prevM) + ' වැඩියි</span>' : '<span style="color:var(--main)">↓ ' + rs(prevM - thisM) + ' අඩුයි</span>'}</p>`;
  h += ms.map(k => `<div class="mbar"><span>${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(2, 4)}</span><div class="bar"><i style="width:${mt(k) / max * 100}%"></i></div><b>${mt(k) ? rs(mt(k)) : '—'}</b></div>`).join('');
  const bt = C.billsTotal(S, mk); if (bt) h += `<p class="muted" style="margin:8px 0 0">💡 බිල්පත් වලට තවත් ${rs(bt)} • එකතුව ${rs(thisM + bt)}</p>`;
  if (!thisM) h += '<p class="muted">“ගත්තා” කරනකොට ගෙවපු ගණනත් දැම්මාම වියදම මෙතන පේනවා.</p>';
  h += '</div>';
  // 📆 අවුරුද්දේ වියදම (මාස 12)
  const ys = []; { let yy = Number(mk.slice(0, 4)), mm = Number(mk.slice(5, 7)); for (let i = 0; i < 12; i++) { ys.unshift(yy + '-' + String(mm).padStart(2, '0')); mm--; if (!mm) { mm = 12; yy--; } } }
  const yv = k => C.monthTotal(S, k) + C.billsTotal(S, k), yTot = ys.reduce((a, k) => a + yv(k), 0), yMax = Math.max(1, ...ys.map(yv));
  const used = ys.filter(k => yv(k) > 0), best = used.slice().sort((a, b) => yv(b) - yv(a))[0];
  h += `<div class="card"><h3>📆 අවුරුද්දේ වියදම (බඩු + බිල්පත්)</h3><div class="big">${rs(yTot)}</div>`
    + (used.length ? `<p class="muted" style="margin:0 0 8px">මාසෙකට සාමාන්‍යයෙන් ${rs(yTot / used.length)} • වැඩිම මාසය ${MONTHS_FULL[Number(best.slice(5)) - 1]} (${rs(yv(best))})</p>` : '<p class="muted">ගෙවපු ගණන් දාන්න පටන් ගත්තාම මෙතන මාසෙන් මාසෙට පේනවා.</p>')
    + ys.map(k => `<div class="mbar"><span>${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(2, 4)}</span><div class="bar"><i style="width:${yv(k) / yMax * 100}%"></i></div><b>${yv(k) ? rs(yv(k)) : '—'}</b></div>`).join('')
    + (used.length ? '<div class="row"><button class="btn" data-act="yearShare">💬 අවුරුදු සාරාංශය WhatsApp</button></div>' : '') + '</div>';
  const day = Number(today().slice(8));
  h += `<div class="card"><h3>📊 මාසික සාරාංශය</h3><p class="muted">වියදම, කාණ්ඩ, බිල්පත්, ඊළඟට ගන්න ඕන දේවල් — ගෙදර WhatsApp group එකට යවන්න.</p>`
    + `<div class="row"><button class="btn primary" data-act="report" data-id="${mk}" style="flex:1">💬 ${MONTHS_FULL[Number(mk.slice(5)) - 1]} සාරාංශය WhatsApp</button><button class="btn" data-act="reportCopy" data-id="${mk}">📋</button></div>`
    + (day <= 7 ? `<div class="row"><button class="btn" data-act="report" data-id="${C.prevMonth(mk)}" style="flex:1">💬 පහුගිය මාසේ (${MONTHS_FULL[Number(C.prevMonth(mk).slice(5)) - 1]}) සාරාංශය</button></div>` : '') + '</div>';
  h += `<div class="card"><h3>🗑️ නාස්තිය</h3>${wasteCard(mk)}<div class="row"><button class="btn" data-act="wasteOpen">🗑️ බඩු විසි කළා කියලා සටහන් කරන්න</button></div></div>`;
  const top = S.items.filter(it => sum[it.id] && sum[it.id].spent).sort((a, b) => sum[b.id].spent - sum[a.id].spent).slice(0, 8);
  if (top.length) h += `<div class="card"><h3>🏷️ වැඩියෙන්ම වියදම් වුණ බඩු</h3>${top.map(it => `<div class="hist"><div style="flex:1">${esc(C.iconFor(it))} ${esc(it.name)}</div><b>${rs(sum[it.id].spent)}</b></div>`).join('')}</div>`;
  const cmp = S.items.filter(it => Object.keys(it.prices || {}).length >= 2).map(it => { const ps = Object.keys(it.prices).map(k => ({ k, p: it.prices[k].price })).sort((a, b) => a.p - b.p); return { it, best: ps[0], worst: ps[ps.length - 1] }; }).filter(x => x.worst.p > x.best.p);
  if (cmp.length) h += `<div class="card"><h3>🏪 ලාබම කඩ</h3>${cmp.map(x => `<div class="hist"><div style="flex:1">${esc(x.it.name)}</div><div><b style="color:var(--main)">${esc(x.best.k)} ${rs(x.best.p)}</b> <span class="muted">(${esc(x.worst.k)} ${rs(x.worst.p)})</span></div></div>`).join('')}</div>`;
  const up = S.items.filter(it => it.price && it.prevPrice && it.price !== it.prevPrice);
  if (up.length) h += `<div class="card"><h3>📈 මිල වෙනස් වුණ බඩු</h3>${up.map(it => `<div class="hist"><div style="flex:1">${esc(it.name)}</div><div>${rs(it.prevPrice)} → <b class="${it.price > it.prevPrice ? 'low' : ''}">${rs(it.price)}</b></div></div>`).join('')}</div>`;
  h += `<div class="card" style="overflow-x:auto"><h3>📅 ${esc(mk)} — බඩු</h3><table><tr><th>බඩුව</th><th class="n">මුල</th><th class="n">ගත්තා</th><th class="n">පාවිච්චි</th><th class="n">ඉතිරි</th></tr>`;
  S.items.slice().sort((a, b) => (CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat)) || a.name.localeCompare(b.name, 'si')).forEach(it => {
    const s = sum[it.id] || {}; const start = S.monthStart && S.monthStart[it.id] != null ? S.monthStart[it.id] : null;
    h += `<tr><td>${esc(it.name)}</td><td class="n">${start == null ? '—' : fmt(start)}</td><td class="n">${s.bought ? fmt(s.bought) : '—'}</td><td class="n">${s.used > 0 ? fmt(s.used) : '—'}</td><td class="n"><b class="${C.isLow(it) ? 'low' : ''}">${fmt(it.qty)}${unitTxt(it)}</b></td></tr>`;
  });
  h += '</table></div>';
  const rec = S.recent || [];
  h += `<div class="card"><h3>📜 අන්තිම වෙනස්කම්</h3>${rec.length ? '' : '<p class="muted">තාම නැහැ.</p>'}`;
  rec.forEach(l => {
    const w = l.why.indexOf('undo:') === 0 ? '↩️ අහෝසි' : (WHY[l.why] || l.why);
    const t = l.ts ? new Date(l.ts).toLocaleString('si-LK', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : l.d;
    h += `<div class="hist"><div style="flex:1"><b>${esc(l.n)}</b> ${l.delta > 0 ? '+' : ''}${fmt(l.delta)}${l.p ? ' • ' + rs(l.p) : ''} <span class="pill">${esc(w)}</span>${l.by ? ' <span class="muted">— ' + esc(l.by) + '</span>' : ''}</div><div class="t">${esc(t)}</div></div>`;
  });
  h += '</div>';
  $('view-month').innerHTML = h;
}

// ---------- 💊 බෙහෙත් ----------
function renderDoses(){
  const ds = C.dosesToday(S, today());
  if (!ds.length) { $('doseCard').style.display = 'none'; return; }
  const hm = C.nowHM();
  $('doseCard').style.display = 'block';
  $('doseCard').innerHTML = '<h3>💊 අද බෙහෙත්</h3>' + ds.map(d => {
    const late = !d.taken && hm > d.time;
    return `<div class="dose${d.taken ? ' taken' : ''}"><button class="mini" data-act="dose" data-id="${esc(d.id)}" data-time="${esc(d.time)}">${d.taken ? '☑' : '☐'}</button><div class="ri-info"><div class="ri-name">${esc(d.time)} — ${esc(d.name)} ${fmt(d.qty)}${d.unit ? ' ' + esc(d.unit) : ''}</div><div class="ri-sub">${d.who ? esc(d.who) + ' • ' : ''}${d.taken ? '✓ බිව්වා' + (d.taken.by ? ' (' + esc(d.taken.by) + ')' : '') : late ? '<span class="low">⏰ වෙලාව පැනලා</span>' : 'ඉතිරි ' + fmt(d.stock)}</div></div></div>`;
  }).join('');
}

// ---------- 📅 සතියේ කෑම ----------
const DAYS = ['ඉරිදා','සඳුදා','අඟහරුවාදා','බදාදා','බ්‍රහස්පතින්දා','සිකුරාදා','සෙනසුරාදා'];
function renderPlan(){
  const t = today(); let h = '';
  for (let i = 0; i < 7; i++) {
    const d = C.addDays(t, i), wd = new Date(d + 'T12:00:00Z').getUTCDay(), sel = (S.plan || {})[d] || [];
    h += `<div class="plan-day"><b>${i === 0 ? 'අද' : i === 1 ? 'හෙට' : DAYS[wd]} <span class="muted">${d.slice(5)}</span></b><div class="chips">`
      + (S.recipes || []).map(r => `<button class="${sel.includes(r.rid) ? 'on' : ''}" data-act="planToggle" data-id="${esc(r.rid)}" data-day="${d}">${esc(r.icon)} ${esc(r.name)}</button>`).join('') + '</div></div>';
  }
  const pn = S.planNeeds || {}, short = Object.keys(pn).filter(id => item(id) && pn[id] > item(id).qty).map(id => item(id).name);
  h += `<p class="muted" style="margin-top:10px">${short.length ? '🛒 සැලැස්මට මදි, සාප්පු ලිස්ට් එකට දැම්මා: <b>' + short.map(esc).join(', ') + '</b>' : '👍 සැලැස්මට ඕන බඩු ඔක්කොම ගෙදර තියෙනවා'}</p>`;
  $('planDays').innerHTML = h;
}
$('planBtn').onclick = () => { renderPlan(); openSheet('planSheet'); };
function planToggle(rid, day){
  const cur = ((S.plan || {})[day] || []).slice(), i = cur.indexOf(rid);
  if (i >= 0) cur.splice(i, 1); else cur.push(rid);
  doOp({ op: 'plan', day, rids: cur }); renderPlan();
}

// ---------- 🧾 බිල් photo (AI) ----------
let aiOn = false, signupOpen = true, srvReady = true;
const isWebView = /; wv\)/.test(navigator.userAgent);
async function checkAI(){
  try { const r = await api('/api/health', { anon: true }); const j = await r.json(); aiOn = !!j.ai; signupOpen = !!j.signup; srvReady = !!j.ready; } catch (e) {}
  const camOk = aiOn && (!isWebView || (NATIVE && NATIVE.hasFileChooser));
  $('receiptBtn').style.display = camOk ? '' : 'none';
  $('photoAdd').style.display = camOk ? '' : 'none';
}
$('receiptBtn').onclick = () => { closeSheets(); openSheet('receiptPick'); };
$('rcCam').onclick = () => { closeSheets(); $('receiptFile').click(); };
$('rcGal').onclick = () => { closeSheets(); $('receiptGallery').click(); };
function shrinkImage(file){
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { const sc = Math.min(1, 1600 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.8)); };
    img.onerror = reject; img.src = url;
  });
}
let rcData = null;
$('receiptGallery').onchange = e => $('receiptFile').onchange(e);
$('receiptFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  toast('🧾 බිල කියවනවා… (තත්පර 10-20ක් යයි)');
  try {
    const image = await shrinkImage(f);
    const r = await api('/api/ai/receipt', { method: 'POST', body: { image, mediaType: 'image/jpeg' } });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || 'error');
    rcData = j; openReceipt();
  } catch (er) { toast('⚠️ බිල කියවන්න බැරි වුණා — ' + (er.message || 'නෙට් එක බලන්න')); }
};
function openReceipt(){
  closeSheets();
  const lines = rcData.lines || [];
  const opts = id => '<option value="">— ලිස්ට් එකේ නැහැ —</option>' + S.items.slice().sort((a, b) => a.name.localeCompare(b.name, 'si')).map(i => `<option value="${esc(i.id)}" ${i.id === id ? 'selected' : ''}>${esc(i.name)}</option>`).join('');
  $('rcMsg').textContent = 'බඩු ' + lines.length + 'ක් හම්බුණා' + (rcData.total ? ' • බිලේ එකතුව ' + rs(rcData.total) : '') + '. බලලා වැරදි ඒවා හදන්න.';
  $('rcRows').innerHTML = lines.map((l, i) => `<div class="rcrow"><input type="checkbox" class="rc-on" ${l.itemId ? 'checked' : ''} style="width:22px;height:22px"><select class="rc-item">${opts(l.itemId)}</select><input class="rc-qty" type="number" step="any" min="0" value="${fmt(l.qty)}" placeholder="ප්‍ර."><input class="rc-price" type="number" min="0" value="${fmt(l.price)}" placeholder="රු."><div class="txt">${esc(l.text)}</div></div>`).join('');
  $('rc-shop').value = rcData.shop || ''; fillLists();
  openSheet('receiptSheet');
}
$('rc-save').onclick = () => {
  const items = []; let extra = 0;
  document.querySelectorAll('#rcRows .rcrow').forEach(row => {
    const id = row.querySelector('.rc-item').value, q = parseFloat(row.querySelector('.rc-qty').value) || 0, p = parseFloat(row.querySelector('.rc-price').value) || 0;
    if (row.querySelector('.rc-on').checked && id && item(id)) items.push({ id, qty: q, price: p }); else extra += p;
  });
  const res = doOp({ op: 'buy', items, extraSpent: extra, shop: $('rc-shop').value.trim() });
  closeSheets(); toast('✅ බඩු ' + items.length + 'ක් තොගයට • ' + rs(items.reduce((a, b) => a + b.price, 0) + extra), undoable(res, 'buy'));
};

// ---------- 📸 Photo එකෙන් බඩුවක් හඳුනගන්න (AI) ----------
let idData = null;
$('photoAdd').onclick = () => $('photoFile').click();
$('id-again').onclick = () => { closeSheets(); $('photoFile').click(); };
$('id-gallery').onclick = () => { closeSheets(); $('photoGallery').click(); };
$('photoGallery').onchange = e => $('photoFile').onchange(e);
$('id-cat').innerHTML = C.CATS.map(c => `<option>${esc(c)}</option>`).join('');
$('photoFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  closeSheets();
  let image;
  try { image = await shrinkImage(f); } catch (er) { return toast('⚠️ Photo එක අරින්න බැරි වුණා'); }
  $('idImg').src = image; $('idMsg').textContent = '🔍 හඳුනගන්නවා… (තත්පර 5-10ක්)';
  $('idForm').style.display = 'none'; $('idMatch').innerHTML = '';
  openSheet('identSheet');
  try {
    const r = await api('/api/ai/identify', { method: 'POST', body: { image, mediaType: 'image/jpeg' } });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || 'error');
    idData = j; showIdent();
  } catch (er) { $('idMsg').textContent = '⚠️ හඳුනගන්න බැරි වුණා — ' + (er.message || 'නෙට් එක බලන්න') + '. ආයේ photo එකක් ගන්න, නැත්නම් ➕ අලුත් බඩුවක් එකෙන් දාන්න.'; }
};
function showIdent(){
  const d = idData, conf = { high: '✅ හොඳටම විශ්වාසයි', medium: '🤔 බොහෝවිට', low: '❓ හරියටම විශ්වාස නැහැ — බලලා හදන්න' }[d.confidence] || '';
  $('idMsg').innerHTML = `<b style="font-size:17px">${esc(d.icon)} ${esc(d.name)}</b>${d.nameEn ? '<br>' + esc(d.nameEn) : ''}<br>${conf}`;
  const m = d.matchId && item(d.matchId);
  if (m) {
    $('idMatch').innerHTML = `<div class="card" style="background:var(--soft);margin:10px 0"><b>✓ මේක ලිස්ට් එකේ දැනටමත් තියෙනවා:</b><div class="ri-name" style="margin:6px 0">${esc(C.iconFor(m))} ${esc(m.name)} — ${fmt(m.qty)}${unitTxt(m)}</div>`
      + `<div class="row" style="margin:0"><button class="btn primary" data-act="idBuy" style="flex:1">🛒 ගත්තා +${fmt(d.qty || 1)}${unitTxt(m)}</button><button class="btn" data-act="idOpen">↗ අරින්න</button></div>`
      + `<p class="muted" style="margin:8px 0 0">වෙනම බඩුවක් නම් පහළින් අලුතෙන් එකතු කරන්න.</p></div>`;
  }
  $('id-icon').value = d.icon || ''; $('id-name').value = d.name || '';
  $('id-cat').value = C.CATS.includes(d.cat) ? d.cat : 'වෙනත්';
  $('id-unit').value = d.unit || ''; $('id-qty').value = fmt(d.qty || 1); $('id-barcode').value = d.barcode || '';
  $('idAlts').innerHTML = (d.alternatives || []).map(a => `<button data-act="idAlt" data-id="${esc(a)}">${esc(a)}</button>`).join('');
  $('idForm').style.display = '';
}
$('id-save').onclick = () => {
  const name = $('id-name').value.trim(); if (!name) return toast('නම දාන්න');
  const same = S.items.find(i => i.name.trim() === name);
  if (same) { closeSheets(); toast('ඒ නමින් බඩුවක් දැනටමත් තියෙනවා'); return openEdit(same.id); }
  const id = idData && idData.catalogId && !item(idData.catalogId) ? idData.catalogId : 'x' + uid();
  doOp({ op: 'upsert', item: { id, name, icon: $('id-icon').value.trim(), cat: $('id-cat').value, unit: $('id-unit').value.trim(), qty: parseFloat($('id-qty').value) || 0, barcode: $('id-barcode').value.trim() } });
  closeSheets(); toast('✅ ' + name + ' ලිස්ට් එකට දැම්මා');
};

// ---------- 🎤 කතා කරලා දාන්න ----------
const WebSR = window.SpeechRecognition || window.webkitSpeechRecognition;
const canVoice = !!(NATIVE && NATIVE.listen) || (!!WebSR && !isWebView);
$('voiceBtn').style.display = canVoice ? '' : 'none';
function listen(){
  if (NATIVE && NATIVE.listen) { NATIVE.listen(); return; }
  try {
    const r = new WebSR(); r.lang = 'si-LK'; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = e => onVoice(e.results[0][0].transcript);
    r.onerror = () => toast('🎤 ඇහුණේ නැහැ — ආයේ උත්සාහ කරන්න');
    r.start(); toast('🎤 කතා කරන්න… (උදා: “හාල් කිලෝ පහක් ගත්තා”)');
  } catch (e) { toast('මේ ෆෝන් එකේ කතා කරලා දාන්න බැහැ'); }
}
$('voiceBtn').onclick = listen;
$('vc-again').onclick = () => { closeSheets(); listen(); };
const SI_NUM = { 'එක': 1, 'එකක්': 1, 'දෙක': 2, 'දෙකක්': 2, 'තුන': 3, 'තුනක්': 3, 'හතර': 4, 'හතරක්': 4, 'පහ': 5, 'පහක්': 5, 'හය': 6, 'හයක්': 6, 'හත': 7, 'හතක්': 7, 'අට': 8, 'අටක්': 8, 'නවය': 9, 'නවයක්': 9, 'දහය': 10, 'දහයක්': 10, 'බාගයක්': 0.5, 'බාගය': 0.5, 'කාලක්': 0.25 };
function localParse(text){
  // AI නැතිව සරල තේරුම් ගැනීම
  const t = text.toLowerCase().trim(); const acts = [];
  const r = (S.recipes || []).find(x => t.includes(x.name.toLowerCase()));
  if (r && /(ඉව්වා|උයනවා|ඉයුවා|උයන්නම්|හැදුවා)/.test(t)) return [{ type: 'cook', recipeId: r.rid }];
  const it = S.items.slice().sort((a, b) => b.name.length - a.name.length).find(x => t.includes(x.name.toLowerCase()));
  if (!it) return [{ type: 'request', text }];
  let qty = 0; const m = t.match(/(\d+(?:\.\d+)?)/); if (m) qty = parseFloat(m[1]); else Object.keys(SI_NUM).forEach(w => { if (t.split(/\s+/).some(x => x.startsWith(w))) qty = qty || SI_NUM[w]; });
  if (/(ග්‍රෑම්|gram|g\b)/.test(t) && (it.unit || '').toLowerCase() === 'kg') qty = qty / 1000;
  const price = (t.match(/(?:රු|rs\.?|රුපියල්)\s*(\d+)/) || [])[1];
  if (/(ඉවරයි|ඉවර වුණා|නැහැ)/.test(t)) acts.push({ type: 'finish', itemId: it.id });
  else if (/(ගත්තා|ගෙනාවා|බඩු ආවා|bought)/.test(t)) acts.push({ type: 'buy', itemId: it.id, qty: qty || C.stepFor(it), price: price ? Number(price) : 0 });
  else if (/(පාවිච්චි|ගත්තා අඩු|අඩු කරන්න|ගියා)/.test(t)) acts.push({ type: 'use', itemId: it.id, qty: qty || C.stepFor(it) });
  else if (/(තියෙනවා|ඉතිරි)/.test(t) && qty) acts.push({ type: 'set', itemId: it.id, qty });
  else acts.push({ type: 'use', itemId: it.id, qty: qty || C.stepFor(it) });
  return acts;
}
let vcActions = [];
function actText(a){
  const it = a.itemId ? item(a.itemId) : null, u = it && it.unit ? ' ' + esc(it.unit) : '';
  if (a.type === 'buy') return `🛒 ${esc(it.name)} +${fmt(a.qty)}${u}${a.price ? ' • ' + rs(a.price) : ''}`;
  if (a.type === 'use') return `➖ ${esc(it.name)} −${fmt(a.qty)}${u}`;
  if (a.type === 'finish') return `🚫 ${esc(it.name)} ඉවරයි`;
  if (a.type === 'set') return `✏️ ${esc(it.name)} = ${fmt(a.qty)}${u}`;
  if (a.type === 'cook') { const r = S.recipes.find(x => x.rid === a.recipeId); return `🍳 ${esc(r ? r.name : '')} ඉව්වා`; }
  if (a.type === 'request') return `📝 ඉල්ලීමක්: ${esc(a.text)}`;
  return '';
}
async function onVoice(text){
  text = String(text || '').trim(); if (!text) return;
  closeSheets();
  $('vcText').textContent = '“' + text + '”'; $('vcReply').textContent = 'තේරුම් ගන්නවා…'; $('vcActions').innerHTML = '';
  openSheet('voiceSheet');
  vcActions = [];
  if (aiOn) {
    try { const r = await api('/api/ai/voice', { method: 'POST', body: { text } }); const j = await r.json(); if (r.ok) { vcActions = j.actions || []; $('vcReply').textContent = j.reply || ''; } } catch (e) {}
  }
  if (!vcActions.length) { vcActions = localParse(text); $('vcReply').textContent = aiOn ? '' : 'මෙහෙම තේරුණා:'; }
  $('vcActions').innerHTML = '<div class="list">' + vcActions.map(a => `<div class="itemrow"><div class="ri-name">${actText(a)}</div></div>`).join('') + '</div>';
}
window.gedaOnVoice = onVoice; // APK එකෙන් කතා කරපු text එක
$('vc-apply').onclick = () => {
  const buys = []; let done = 0;
  vcActions.forEach(a => {
    if (a.type === 'buy') buys.push({ id: a.itemId, qty: a.qty, price: a.price || 0 });
    else if (a.type === 'use' && item(a.itemId)) { doOp({ op: 'adjust', id: a.itemId, delta: -a.qty, why: 'use' }); done++; }
    else if (a.type === 'finish' && item(a.itemId)) { doOp({ op: 'adjust', id: a.itemId, delta: -item(a.itemId).qty, why: 'use' }); done++; }
    else if (a.type === 'set' && item(a.itemId)) { doOp({ op: 'upsert', item: { id: a.itemId, qty: a.qty } }); done++; }
    else if (a.type === 'cook') { doOp({ op: 'cookRecipe', rid: a.recipeId }); done++; }
    else if (a.type === 'request' && a.text) { doOp({ op: 'request', rid: 'r' + uid(), text: a.text }); done++; }
  });
  if (buys.length) { doOp({ op: 'buy', items: buys }); done += buys.length; }
  closeSheets(); toast(done ? '✅ කළා' : 'කරන්න දෙයක් තේරුණේ නැහැ');
};

// ---------- 🗺️ කඩේ ඇතුළේ පිළිවෙළ ----------
function aisleOrder(shop){ const a = S.aisles || {}; return (shop && a[shop]) || a['*'] || C.DEFAULT_AISLE; }
function aisleIdx(shop, cat){ const o = aisleOrder(shop), i = o.indexOf(cat); return i < 0 ? 99 : i; }
let aisleKey = '*', aisleDraft = [];
function openAisle(){
  aisleKey = shopFilter && shopFilter !== '-' ? shopFilter : '*';
  const base = aisleOrder(aisleKey === '*' ? '' : aisleKey);
  aisleDraft = base.concat(C.CATS.filter(c => !base.includes(c)));
  $('aisleTitle').textContent = '🗺️ ' + (aisleKey === '*' ? 'කඩවල ඇතුළේ පිළිවෙළ (ඔක්කොම කඩ)' : aisleKey + ' ඇතුළේ පිළිවෙළ');
  renderAisle(); openSheet('aisleSheet');
}
function renderAisle(){
  $('aisleList').innerHTML = aisleDraft.map((c, i) => `<div class="itemrow"><span class="ico">${CAT_EMOJI[c] || '📦'}</span><div class="ri-info"><div class="ri-name" style="font-size:15px">${i + 1}. ${esc(c)}</div></div><button class="mini" data-act="aisleUp" data-id="${i}" ${i === 0 ? 'disabled' : ''}>↑</button><button class="mini" data-act="aisleDown" data-id="${i}" ${i === aisleDraft.length - 1 ? 'disabled' : ''}>↓</button></div>`).join('');
}
function aisleMove(i, d){ const j = i + d; if (j < 0 || j >= aisleDraft.length) return; [aisleDraft[i], aisleDraft[j]] = [aisleDraft[j], aisleDraft[i]]; renderAisle(); }
$('aisleSave').onclick = () => { doOp({ op: 'aisles', shop: aisleKey, order: aisleDraft }); closeSheets(); toast('✅ කඩේ පිළිවෙළ තියාගත්තා'); };
$('aisleReset').onclick = () => { doOp({ op: 'aisles', shop: aisleKey, order: [] }); closeSheets(); toast('↺ මුල් පිළිවෙළට හැරෙව්වා'); };

// ---------- 💡 ගෙදර තියෙන දේවල් වලින් මොනවද උයන්නේ ----------
function recipeFit(r){
  // කොච්චර බඩු ගෙදර තියෙනවද, කල් ඉකුත් වෙන බඩු පාවිච්චි වෙනවද
  const t = today(); let have = 0, soon = 0; const missing = [];
  r.items.forEach(x => { const it = item(x.id); if (it && it.qty >= x.qty) { have++; const e = C.expiryStatus(it, t); if (e && e.level !== 'ok') soon++; } else missing.push(it ? it.name : ((CATALOG.find(c => c.id === x.id) || {}).name || '?')); });
  return { r, have, soon, missing, ok: !missing.length };
}
let aiIdeas = [];
async function openIdeas(){
  closeSheets();
  const fits = (S.recipes || []).map(recipeFit).sort((a, b) => (b.ok - a.ok) || (b.soon - a.soon) || (a.missing.length - b.missing.length));
  const ready = fits.filter(f => f.ok), almost = fits.filter(f => !f.ok && f.missing.length <= 2).slice(0, 5);
  const row = f => `<div class="itemrow"><span class="ico">${esc(f.r.icon)}</span><div class="ri-info"><div class="ri-name">${esc(f.r.name)}${f.soon ? ' <span class="tag amber">⏰ කල් ඉකුත් වෙන බඩු පාවිච්චි වෙනවා</span>' : ''}</div>${f.missing.length ? `<div class="ri-sub">මදි: ${f.missing.map(esc).join(', ')}</div>` : ''}</div><button class="btn ${f.ok ? 'primary' : ''}" data-act="ideaCook" data-id="${esc(f.r.rid)}">🍳</button></div>`;
  let h = `<div class="cathead"><span>✅ දැන්ම හදන්න පුළුවන් (${ready.length})</span></div>` + (ready.length ? `<div class="list">${ready.map(row).join('')}</div>` : '<p class="muted">ඔයාගේ වට්ටෝරු වලට ඕන හැම බඩුවක්ම ගෙදර නැහැ.</p>');
  if (almost.length) h += `<div class="cathead"><span>🟡 එක දෙකක් මදි</span></div><div class="list">${almost.map(row).join('')}</div>`;
  h += `<div id="aiIdeas">${aiOn ? '<div class="cathead"><span>🤖 AI යෝජනා</span></div><p class="muted">ගෙදර තියෙන බඩු බලලා යෝජනා හදනවා…</p>' : ''}</div>`;
  $('ideasList').innerHTML = h; openSheet('ideasSheet');
  if (!aiOn) return;
  try {
    const r = await api('/api/ai/cook', { method: 'POST', body: {} }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'error');
    aiIdeas = j.ideas || [];
    $('aiIdeas').innerHTML = '<div class="cathead"><span>🤖 AI යෝජනා</span></div><div class="list">' + aiIdeas.map((x, i) => `<div class="itemrow"><span class="ico">${esc(x.icon)}</span><div class="ri-info"><div class="ri-name">${esc(x.name)}</div><div class="ri-sub">${esc(x.why)}${x.missing.length ? '<br>මදි: ' + x.missing.map(esc).join(', ') : ''}</div></div>`
      + (x.recipeId ? `<button class="btn primary" data-act="ideaCook" data-id="${esc(x.recipeId)}">🍳</button>` : `<button class="btn" data-act="ideaSave" data-id="${i}">➕</button>`) + '</div>').join('') + '</div><p class="muted">➕ = වට්ටෝරුවක් ලෙස තියාගන්න, 🍳 = ඉව්වා (බඩු අඩු වෙනවා)</p>';
  } catch (e) { $('aiIdeas').innerHTML = '<p class="muted">🤖 AI යෝජනා දැන් ගන්න බැරි වුණා.</p>'; }
}
$('ideasBtn').onclick = openIdeas;
function ideaSave(i){
  const x = aiIdeas[i]; if (!x || !x.items.length) return toast('මේකට ඕන බඩු ලිස්ට් එකේ නැහැ');
  doOp({ op: 'recipeUpsert', recipe: { rid: 'rc' + uid(), name: x.name, icon: x.icon, items: x.items } });
  toast('✅ ' + x.name + ' වට්ටෝරු වලට දැම්මා — බොත්තම් ලිස්ට් එකේ පේනවා'); openIdeas();
}

// ---------- 🗣️ කටහඬින් කියන්න ----------
let speakOn = LS.get('geda2_speak', false);
function speak(text){
  if (!speakOn) return;
  const t = String(text || '').replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}•✓☑☐↩️]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return;
  try {
    if (NATIVE && NATIVE.speak) return NATIVE.speak(t);
    if (window.speechSynthesis) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'si-LK'; const v = speechSynthesis.getVoices().find(x => /^si/i.test(x.lang)); if (v) u.voice = v; speechSynthesis.speak(u); }
  } catch (e) {}
}
$('speakBtn').onclick = () => { speakOn = !speakOn; LS.set('geda2_speak', speakOn); $('speakBtn').textContent = speakOn ? 'ON' : 'OFF'; if (speakOn) speak('ගෙදර බඩු කටහඬින් කියනවා'); };

// ---------- 🍳 වට්ටෝරු ----------
function cookRecipe(rid){
  const r = (S.recipes || []).find(x => x.rid === rid); if (!r) return;
  const missing = r.items.filter(x => { const it = item(x.id); return !it || it.qty < x.qty; }).map(x => (item(x.id) || {}).name).filter(Boolean);
  const res = doOp({ op: 'cookRecipe', rid });
  toast(r.icon + ' ' + r.name + ' — බඩු ' + r.items.length + 'ක් අඩු කළා' + (missing.length ? ' ⚠️ මදි: ' + missing.join(', ') : ''), undoable(res, 'cook'));
}
let editingRecipe = null;
function openRecipes(){
  const mine = new Set((S.recipes || []).map(r => r.name.trim()));
  $('recipeCatalog').innerHTML = '<div class="list">' + (window.GEDA_RECIPES || []).map(r => {
    const has = mine.has(r.name.trim());
    return `<div class="itemrow"><span class="ico">${esc(r.icon)}</span><div class="ri-info"><div class="ri-name">${esc(r.name)}</div><div class="ri-sub">${r.items.map(x => { const c = CATALOG.find(k => k.id === x.id); return c ? esc(c.name) : ''; }).filter(Boolean).join(', ')}</div></div><button class="btn ${has ? '' : 'primary'}" ${has ? 'disabled' : ''} data-act="addrx" data-id="${esc(r.rid)}">${has ? '✓' : '+ එකතු'}</button></div>`;
  }).join('') + '</div>';
  $('recipesList').innerHTML = '<div class="list">' + (S.recipes || []).map(r => `<div class="itemrow" data-act="editr" data-id="${esc(r.rid)}"><span class="ico">${esc(r.icon)}</span><div class="ri-info"><div class="ri-name">${esc(r.name)}</div><div class="ri-sub">${r.items.map(x => { const it = item(x.id); return it ? esc(it.name) + ' ' + fmt(x.qty) + unitTxt(it) : ''; }).filter(Boolean).join(', ')}</div></div><span class="muted">✏️</span></div>`).join('') + '</div>';
  openSheet('recipesSheet');
}
function addRecipeFromCatalog(rid){
  const r = (window.GEDA_RECIPES || []).find(x => x.rid === rid); if (!r) return;
  // ලිස්ට් එකේ නැති බඩු — නමින් හරි id එකෙන් හරි හොයලා, නැත්නම් කැටලොග් එකෙන් එකතු කරනවා
  const items = [], added = [];
  r.items.forEach(x => {
    const c = CATALOG.find(k => k.id === x.id) || {};
    let it = item(x.id) || S.items.find(i => i.name.trim() === (c.name || '').trim());
    if (!it && c.id) { doOp({ op: 'upsert', item: { id: c.id, name: c.name, cat: c.cat, unit: c.unit, icon: c.icon || '', qty: 0 } }); it = item(c.id); added.push(c.name); }
    if (it) items.push({ id: it.id, qty: x.qty });
  });
  doOp({ op: 'recipeUpsert', recipe: { rid: 'rc' + uid(), name: r.name, icon: r.icon, items } });
  toast('✅ ' + r.name + ' වට්ටෝරු වලට දැම්මා' + (added.length ? ' • අලුත් බඩු ' + added.length + 'ක් ලිස්ට් එකට' : ''));
  openRecipes();
}
function recipeRow(x){
  const opts = S.items.slice().sort((a, b) => a.name.localeCompare(b.name, 'si')).map(i => `<option value="${esc(i.id)}" ${x && x.id === i.id ? 'selected' : ''}>${esc(i.name)}${i.unit ? ' (' + esc(i.unit) + ')' : ''}</option>`).join('');
  return `<div class="rrow"><select class="r-item"><option value="">— බඩුව —</option>${opts}</select><input class="r-qty" type="number" step="any" min="0" inputmode="decimal" placeholder="ප්‍රමාණය" value="${x ? fmt(x.qty) : ''}"><button class="mini danger" data-act="rrowdel">✕</button></div>`;
}
function openRecipe(rid){
  const r = rid ? (S.recipes || []).find(x => x.rid === rid) : null;
  editingRecipe = r ? r.rid : null;
  closeSheets();
  $('recipeTitle').textContent = r ? '✏️ ' + r.name : '➕ අලුත් කෑමක්';
  $('r-icon').value = r ? r.icon : ''; $('r-name').value = r ? r.name : '';
  $('r-items').innerHTML = (r ? r.items : [null, null, null]).map(recipeRow).join('');
  $('r-del').style.display = r ? '' : 'none';
  openSheet('recipeSheet');
}
$('recipesBtn').onclick = openRecipes;
$('recipeNew').onclick = () => openRecipe(null);
$('r-addRow').onclick = () => $('r-items').insertAdjacentHTML('beforeend', recipeRow(null));
$('r-save').onclick = () => {
  const name = $('r-name').value.trim(); if (!name) return toast('කෑමේ නම දාන්න');
  const items = [...document.querySelectorAll('#r-items .rrow')].map(row => ({ id: row.querySelector('.r-item').value, qty: parseFloat(row.querySelector('.r-qty').value) || 0 })).filter(x => x.id && x.qty > 0);
  if (!items.length) return toast('අඩුම තරමේ එක බඩුවක් සහ ප්‍රමාණය දාන්න');
  doOp({ op: 'recipeUpsert', recipe: { rid: editingRecipe || 'rc' + uid(), name, icon: $('r-icon').value.trim() || '🍛', items } });
  closeSheets(); toast('✅ ' + name + ' තියාගත්තා');
};
$('r-del').onclick = () => { if (!editingRecipe || !confirm('මේ වට්ටෝරුව අයින් කරන්නද?')) return; doOp({ op: 'recipeDel', rid: editingRecipe }); closeSheets(); toast('🗑️ අයින් කළා'); };

// ---------- 💡 ගෙවීම් (බිල්පත්, ගෑස්, budget) ----------
let amountAction = null;
function askAmount(title, label, value, onOk, extraHtml){
  closeSheets();
  $('amountTitle').textContent = title; $('amountLabel').textContent = label;
  $('am-value').value = value ? fmt(value) : '';
  $('amountExtra').innerHTML = extraHtml || '';
  amountAction = onOk; openSheet('amountSheet');
  setTimeout(() => $('am-value').focus(), 50);
}
$('am-save').onclick = () => { const v = parseFloat($('am-value').value) || 0; const f = amountAction; closeSheets(); if (f) f(v); };

function renderPay(){
  const t = today(), mk = t.slice(0, 7);
  let h = '';
  // budget
  const total = C.monthTotal(S, mk), bud = S.budget || { total: 0, cats: {} }, byCat = C.spendByCat(S, mk);
  const pct = bud.total ? Math.round(total / bud.total * 100) : 0;
  const cls = p => p >= 100 ? 'over' : p >= 80 ? 'near' : '';
  h += `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><h3>💵 මේ මාසේ budget</h3><button class="btn" data-act="budget" style="padding:6px 10px;font-size:13px">✏️</button></div>`;
  if (bud.total) {
    h += `<div class="big">${rs(total)} <span class="muted" style="font-size:15px">/ ${rs(bud.total)}</span></div><div class="bar" style="height:12px"><i class="${cls(pct)}" style="width:${Math.min(100, pct)}%"></i></div>`
      + `<p class="muted" style="margin:6px 0 0">${pct >= 100 ? '<span class="low">⛔ budget එක ' + rs(total - bud.total) + 'කින් පැනලා</span>' : 'ඉතිරි ' + rs(bud.total - total) + ' • ' + pct + '% ගියා'}</p>`;
  } else h += `<div class="big">${rs(total)}</div><p class="muted">Budget එකක් දාලා නැහැ. ✏️ ඔබලා මාසෙට සීමාවක් දාන්න — 80% ගියාම මතක් කරනවා.</p>`;
  const cats = Object.keys(Object.assign({}, byCat, bud.cats || {}));
  if (cats.length) h += '<div style="margin-top:10px">' + cats.map(c => { const sp = byCat[c] || 0, b = (bud.cats || {})[c] || 0, p = b ? Math.round(sp / b * 100) : 0;
    return `<div class="cbar"><div><span>${CAT_EMOJI[c] || (c === 'ගෑස්' ? '🔥' : '📦')} ${esc(c)}</span><b>${rs(sp)}${b ? ' / ' + rs(b) : ''}</b></div>${b ? `<div class="bar"><i class="${cls(p)}" style="width:${Math.min(100, p)}%"></i></div>` : ''}</div>`; }).join('') + '</div>';
  h += '</div>';
  // gas
  const g = C.gasStatus(S, t);
  h += `<div class="card"><h3>🔥 ගෑස් සිලින්ඩරය</h3>`;
  if (g) {
    const gp = Math.max(0, Math.min(100, g.left / g.avg * 100));
    h += `<p style="margin:4px 0">අන්තිමට මාරු කළේ <b>${esc(g.last)}</b> (${g.used === 0 ? 'අද' : 'දවස් ' + g.used + 'කට කලින්'})</p><div class="bar" style="height:12px"><i class="${g.left <= 5 ? 'over' : g.left <= 10 ? 'near' : ''}" style="width:${gp}%"></i></div>`
      + `<p class="muted" style="margin:6px 0 0">${g.left > 0 ? '⏳ තව දවස් ' + g.left + ' විතර' : '⚠️ ඕනම වෙලාවක ඉවර වෙන්න පුළුවන්'} • සාමාන්‍යයෙන් දවස් ${g.avg}${g.learned ? ' (ගෙදර පාවිච්චියෙන් ඉගෙනගත්තා)' : ''} • ඊළඟට ~${esc(g.next)}</p>`;
  } else h += '<p class="muted">ගෑස් සිලින්ඩරය මාරු කරන දවසට පහළ බොත්තම ඔබන්න. දෙපාරක් ඔබලා ඉවර වුණාම ගෙදරට කොච්චර කාලයක් යනවද කියලා app එක ඉගෙනගන්නවා.</p>';
  h += `<div class="row"><button class="btn primary" data-act="gasChanged" style="flex:1">🔥 අද ගෑස් මාරු කළා</button><button class="btn" data-act="gasDays">⚙️</button></div></div>`;
  // bills
  const bs = C.billsStatus(S, t);
  h += `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><h3>💡 බිල්පත් (${MONTHS_FULL[Number(mk.slice(5)) - 1]})</h3><button class="btn" data-act="billNew" style="padding:6px 10px;font-size:13px">➕</button></div>`;
  if (!bs.length) h += '<p class="muted">කරන්ට් බිල, වතුර බිල, කුලිය වගේ හැම මාසෙම ගෙවන ඒවා ➕ එකෙන් දාන්න. ගෙවන දවසට දවස් 3කට කලින් මතක් කරනවා.</p>';
  bs.forEach(b => {
    const st = b.paid ? `<span style="color:var(--main)">✅ ගෙව්වා ${b.paid.amount ? rs(b.paid.amount) : ''}${b.paid.by ? ' — ' + esc(b.paid.by) : ''}</span>`
      : b.left < 0 ? `<span class="low">⛔ ${b.due} වෙනිදා ගෙවන්න තිබුණා</span>` : b.left <= 3 ? `<span class="warn">⏰ ${b.left === 0 ? 'අද' : 'දවස් ' + b.left + 'කින්'} (${b.due} වෙනිදා)</span>` : `<span class="muted">${b.due} වෙනිදා</span>`;
    h += `<div class="bill"><span class="ico">${esc(b.icon)}</span><div class="ri-info" data-act="billEdit" data-id="${esc(b.bid)}"><div class="ri-name">${esc(b.name)}</div><div class="ri-sub">${st}${!b.paid && b.amount ? ' • ~' + rs(b.amount) : ''}</div></div>`
      + `<button class="btn ${b.paid ? '' : 'primary'}" data-act="billPay" data-id="${esc(b.bid)}" style="padding:9px 12px">${b.paid ? '↩️' : '✓ ගෙව්වා'}</button></div>`;
  });
  const bt = C.billsTotal(S, mk); if (bt) h += `<p class="muted" style="margin:8px 0 0">මේ මාසේ බිල්පත් වලට ගෙවපු මුළු ගණන: <b>${rs(bt)}</b></p>`;
  h += '</div>';
  $('view-pay').innerHTML = h;
}
const MONTHS_FULL = ['ජනවාරි','පෙබරවාරි','මාර්තු','අප්‍රේල්','මැයි','ජූනි','ජූලි','අගෝස්තු','සැප්තැම්බර්','ඔක්තෝබර්','නොවැම්බර්','දෙසැම්බර්'];

let editingBill = null;
function openBill(bid, sug){
  const b = bid ? (S.bills || []).find(x => x.bid === bid) : null;
  editingBill = b ? b.bid : null; closeSheets();
  $('billTitle').textContent = b ? '✏️ ' + b.name : '➕ අලුත් බිලක්';
  $('billSuggest').innerHTML = b ? '' : C.BILL_SUGGEST.map((x, i) => (S.bills || []).some(y => y.name === x.name) ? '' : `<button data-act="billSug" data-id="${i}">${x.icon} ${esc(x.name)}</button>`).join('');
  const v = b || sug || {};
  $('bl-icon').value = v.icon || ''; $('bl-name').value = v.name || ''; $('bl-day').value = v.day || ''; $('bl-amount').value = v.amount ? fmt(v.amount) : '';
  $('bl-del').style.display = b ? '' : 'none';
  openSheet('billSheet');
}
$('bl-save').onclick = () => {
  const name = $('bl-name').value.trim(); if (!name) return toast('බිලේ නම දාන්න');
  const day = parseInt($('bl-day').value, 10); if (!day || day < 1 || day > 31) return toast('ගෙවන දවස 1–31 අතර දාන්න');
  doOp({ op: 'billUpsert', bill: { bid: editingBill || 'b' + uid(), name, icon: $('bl-icon').value.trim() || '🧾', day, amount: parseFloat($('bl-amount').value) || 0 } });
  closeSheets(); toast('✅ ' + name + ' තියාගත්තා');
};
$('bl-del').onclick = () => { if (!editingBill || !confirm('මේ බිල අයින් කරන්නද?')) return; doOp({ op: 'billDel', bid: editingBill }); closeSheets(); };
function payBill(bid){
  const b = (S.bills || []).find(x => x.bid === bid); if (!b) return;
  const mk = today().slice(0, 7);
  if (b.paid[mk]) { if (confirm(b.name + ' “ගෙව්වා” අයින් කරන්නද?')) doOp({ op: 'billPaid', bid, month: mk, paid: false }); return; }
  askAmount(b.icon + ' ' + b.name + ' ගෙව්වා', 'ගෙවපු ගණන (රු.)', b.amount, v => { doOp({ op: 'billPaid', bid, month: mk, paid: true, amount: v }); toast('✅ ' + b.name + ' ගෙව්වා' + (v ? ' • ' + rs(v) : '')); });
}
function gasChanged(){
  const g = C.gasStatus(S, today());
  if (g && g.last === today()) return toast('අද දැනටමත් සටහන් කළා');
  askAmount('🔥 අද ගෑස් මාරු කළා', 'අලුත් සිලින්ඩරයට ගෙවපු ගණන (රු.) — නොදන්නවා නම් හිස්', 0, v => {
    doOp({ op: 'gas', action: 'changed', price: v });
    toast('🔥 සටහන් කළා' + (v ? ' • ' + rs(v) : ''), () => { doOp({ op: 'gas', action: 'undo', day: today(), price: v }); toast('↩️ අහෝසි කළා'); });
  });
}
function gasDays(){
  askAmount('⚙️ සිලින්ඩරයක් යන දවස් ගණන', 'දවස් කීයක් යනවද? (0 = ගෙදර පාවිච්චියෙන් ඉගෙනගන්න)', (S.gas || {}).days || 0, v => doOp({ op: 'gas', action: 'setDays', days: v }));
}
function openBudget(){
  const b = S.budget || { total: 0, cats: {} };
  $('bg-total').value = b.total ? fmt(b.total) : '';
  $('bg-cats').innerHTML = C.CATS.concat(['ගෑස්']).map(c => `<div><label style="font-weight:400;font-size:13px">${CAT_EMOJI[c] || '🔥'} ${esc(c)}</label><input class="bg-cat" data-cat="${esc(c)}" type="number" min="0" inputmode="decimal" value="${b.cats && b.cats[c] ? fmt(b.cats[c]) : ''}"></div>`).join('');
  openSheet('budgetSheet');
}
$('bg-save').onclick = () => {
  const cats = {}; document.querySelectorAll('.bg-cat').forEach(i => { const v = parseFloat(i.value) || 0; if (v) cats[i.dataset.cat] = v; });
  doOp({ op: 'budget', total: parseFloat($('bg-total').value) || 0, cats }); closeSheets(); toast('✅ Budget එක තියාගත්තා');
};

// ---------- 📊 මාසික සාරාංශය (WhatsApp) ----------
function reportText(mk){
  const r = C.monthReport(S, mk, today());
  const mName = MONTHS_FULL[Number(mk.slice(5)) - 1] + ' ' + mk.slice(0, 4);
  let t = '📊 ගෙදර බඩු — ' + mName + '\n\n';
  t += '💰 මුළු වියදම: ' + rs(r.total) + (r.budget ? ' (budget ' + rs(r.budget) + ' — ' + Math.round(r.total / r.budget * 100) + '%)' : '') + '\n';
  if (r.prevTotal) t += (r.total >= r.prevTotal ? '   ↑ පහුගිය මාසෙට වඩා ' + rs(r.total - r.prevTotal) + ' වැඩියි' : '   ↓ පහුගිය මාසෙට වඩා ' + rs(r.prevTotal - r.total) + ' අඩුයි') + '\n';
  const cats = Object.keys(r.byCat).sort((a, b) => r.byCat[b] - r.byCat[a]);
  if (cats.length) { t += '\n🗂️ කාණ්ඩ අනුව:\n'; cats.forEach(c => t += '• ' + c + ': ' + rs(r.byCat[c]) + '\n'); }
  if (r.top.length) { t += '\n🏷️ වැඩියෙන්ම වියදම් වුණේ:\n'; r.top.forEach(x => t += '• ' + x.name + ': ' + rs(x.spent) + '\n'); }
  if (r.billList.length || r.unpaid.length) {
    t += '\n💡 බිල්පත්: ' + rs(r.bills) + '\n'; r.billList.forEach(b => t += '• ' + b.name + ': ' + rs(b.amount) + '\n');
    if (r.unpaid.length) t += '⚠️ තාම නොගෙවපු: ' + r.unpaid.join(', ') + '\n';
  }
  if (r.gasChanges) t += '\n🔥 ගෑස් සිලින්ඩර ' + r.gasChanges + 'ක් මාරු කළා\n';
  if (r.total || r.bills) t += '\n💵 බඩු + බිල්පත් එකතුව: ' + rs(r.total + r.bills) + '\n';
  if (r.toBuy.length) t += '\n🛒 ඊළඟට ගන්න ඕන (' + r.toBuy.length + '): ' + r.toBuy.slice(0, 15).join(', ') + (r.toBuy.length > 15 ? '…' : '') + '\n';
  return t;
}
async function shareYear(){
  const mk = today().slice(0, 7); const ys = []; let yy = Number(mk.slice(0, 4)), mm = Number(mk.slice(5, 7));
  for (let i = 0; i < 12; i++) { ys.unshift(yy + '-' + String(mm).padStart(2, '0')); mm--; if (!mm) { mm = 12; yy--; } }
  const yv = k => C.monthTotal(S, k) + C.billsTotal(S, k), used = ys.filter(k => yv(k) > 0), tot = used.reduce((a, k) => a + yv(k), 0);
  let t = '📆 ගෙදර බඩු — අන්තිම මාස 12\n\n💰 මුළු වියදම (බඩු + බිල්පත්): ' + rs(tot) + '\n';
  if (used.length) t += '📊 මාසෙකට සාමාන්‍යයෙන්: ' + rs(tot / used.length) + '\n\n';
  used.forEach(k => t += '• ' + MONTHS_FULL[Number(k.slice(5)) - 1] + ' ' + k.slice(0, 4) + ': ' + rs(yv(k)) + '\n');
  const up = S.items.filter(it => it.price && it.prevPrice && it.price > it.prevPrice);
  if (up.length) { t += '\n📈 මිල වැඩි වුණ බඩු:\n'; up.slice(0, 10).forEach(it => t += '• ' + it.name + ': ' + rs(it.prevPrice) + ' → ' + rs(it.price) + '\n'); }
  await copyText(t); location.href = 'https://wa.me/?text=' + encodeURIComponent(t);
}
async function sendReport(mk, how){
  const t = reportText(mk);
  if (how === 'copy') return toast(await copyText(t) ? '📋 සාරාංශය කොපි කළා' : 'කොපි කරන්න බැරි වුණා');
  await copyText(t); location.href = 'https://wa.me/?text=' + encodeURIComponent(t);
}

let catalogCat = '';
function inList(x){ return !!item(x.id) || S.items.some(i => i.name.trim() === x.name.trim()); }
function renderCatalog(){
  const q = catSearchText.toLowerCase();
  const shown = CATALOG.filter(c => (!q || c.name.toLowerCase().includes(q)) && (q || !catalogCat || c.cat === catalogCat));
  let h = `<div class="chips"><button class="${catalogCat ? '' : 'on'}" data-act="catc" data-id="">📚 ඔක්කොම (${CATALOG.length})</button>` + C.CATS.filter(c => CATALOG.some(x => x.cat === c)).map(c => `<button class="${c === catalogCat ? 'on' : ''}" data-act="catc" data-id="${esc(c)}">${CAT_EMOJI[c] || '📦'} ${esc(c)}</button>`).join('') + '</div>';
  C.CATS.forEach(c => {
    const g = shown.filter(x => x.cat === c); if (!g.length) return;
    h += `<div class="cathead"><span>${CAT_EMOJI[c] || '📦'} ${esc(c)}</span><span>${g.length}</span></div><div class="list">`;
    g.forEach(x => { const has = inList(x); h += `<div class="itemrow"><span class="ico">${esc(x.icon || CAT_EMOJI[x.cat] || '📦')}</span><div class="ri-info"><div class="ri-name">${esc(x.name)}</div><div class="ri-sub">${esc(x.unit || '—')}</div></div><button class="btn ${has ? '' : 'primary'}" ${has ? 'disabled' : ''} data-act="addcat" data-id="${esc(x.id)}">${has ? '✓ තියෙනවා' : '+ එකතු'}</button></div>`; });
    h += '</div>';
  });
  $('catalogList').innerHTML = shown.length ? h : h + '<div class="card">හොයපු නමින් කැටලොග් බඩු නැහැ. <button class="btn" data-act="addnamedc">➕ “' + esc(catSearchText) + '” එකතු කරන්න</button></div>';
}

// ---------- 🎉 උත්සව ලිස්ට් ----------
let festKey = '';
function openFest(key){
  festKey = key || '';
  const F = window.GEDA_FESTIVALS || [];
  const f = F.find(x => x.key === key);
  const yr = today().slice(0, 4);
  if (!f) {
    $('festTitle').textContent = '🎉 උත්සව සාප්පු ලිස්ට්';
    $('festBody').innerHTML = '<p class="muted">උත්සවයක් තෝරන්න — ඕන දේවල් ටික සාප්පු ලිස්ට් එකට දාගන්න පුළුවන්.</p><div class="list">' + F.map(x => `<div class="itemrow"><span class="ico">${x.icon}</span><div class="ri-info"><div class="ri-name">${esc(x.name)}</div><div class="ri-sub">${x.items.length} දේවල්</div></div><button class="btn primary" data-act="festOpen" data-id="${x.key}">තෝරන්න</button></div>`).join('') + '</div>';
  } else {
    const have = new Set((S.requests || []).map(r => r.rid));
    $('festTitle').textContent = f.icon + ' ' + f.name;
    $('festBody').innerHTML = '<p class="muted">ඕන නැති ඒවා untick කරන්න. ලිස්ට් එකට දැම්මාම “ඉල්ලීම්” විදිහට සාප්පු ලිස්ට් එකේ පේනවා.</p><div class="list">' + f.items.map((t, i) => { const rid = 'fest-' + f.key + '-' + i + '-' + yr; const on = have.has(rid); return `<label class="itemrow" style="gap:10px"><input type="checkbox" class="festck" data-i="${i}" ${on ? 'checked disabled' : 'checked'} style="width:22px;height:22px"><div class="ri-info"><div class="ri-name" style="font-size:15px">${esc(t)}${on ? ' <span class="pill">✓ දාලා</span>' : ''}</div></div></label>`; }).join('') + '</div><div class="row"><button class="btn" data-act="festBack">← ආපහු</button><button class="btn primary" data-act="festAdd" style="flex:1">🛒 ලිස්ට් එකට දාන්න</button></div>';
  }
  openSheet('festSheet');
}
function festAdd(){
  const f = (window.GEDA_FESTIVALS || []).find(x => x.key === festKey); if (!f) return;
  const yr = today().slice(0, 4); let n = 0;
  document.querySelectorAll('#festBody .festck').forEach(c => {
    if (!c.checked || c.disabled) return;
    const i = Number(c.dataset.i);
    doOp({ op: 'request', rid: 'fest-' + f.key + '-' + i + '-' + yr, text: f.icon + ' ' + f.items[i] }); n++;
  });
  closeSheets(); toast(n ? '🛒 ' + n + ' දේවල් සාප්පු ලිස්ට් එකට දැම්මා' : 'අලුතින් දාන්න දෙයක් නැහැ');
}
$('festBtn').onclick = () => openFest('');

// ---------- 🧮 මිල සංසන්දනය ----------
const CMP_UNITS = [['g', 'g'], ['kg', 'kg'], ['ml', 'ml'], ['l', 'L'], ['pcs', 'ගණන']];
let cmpState = null;
function cmpInit(){ cmpState = [{ qty: '', unit: 'g', price: '' }, { qty: '', unit: 'g', price: '' }, { qty: '', unit: 'g', price: '' }]; }
function cmpRender(){
  $('cmpRows').innerHTML = cmpState.map((r, i) => `<div class="rrow" style="grid-template-columns:28px 1fr 78px 1fr"><b>${'ABC'[i]}</b><input type="number" inputmode="decimal" min="0" step="any" data-cmp="${i}" data-f="qty" placeholder="ප්‍රමාණය" value="${esc(r.qty)}"><select data-cmp="${i}" data-f="unit">${CMP_UNITS.map(u => `<option value="${u[0]}" ${r.unit === u[0] ? 'selected' : ''}>${u[1]}</option>`).join('')}</select><input type="number" inputmode="decimal" min="0" step="any" data-cmp="${i}" data-f="price" placeholder="මිල (රු.)" value="${esc(r.price)}"></div>`).join('');
  cmpResult();
}
function cmpResult(){
  const res = C.comparePrices(cmpState), out = $('cmpOut');
  const lbl = { kg: 'කිලෝවකට', l: 'ලීටරයකට', pcs: 'එකකට' };
  const filled = cmpState.filter(r => C.unitPrice(r)).length;
  if (filled < 2) { out.innerHTML = '<span class="muted">අඩුම තරමින් පැකට් දෙකක ප්‍රමාණය සහ මිල දාන්න.</span>'; return; }
  if (!res.ok) { out.innerHTML = '<span class="low">⚠️ ඒකක ගැලපෙන්නේ නැහැ (g/kg එක්ක g/kg, ml/L එක්ක ml/L බලන්න).</span>'; return; }
  out.innerHTML = res.rows.map(x => `<div class="hist"><div style="flex:1">${'ABC'[x.i]} — ${rs(x.price)}</div><b class="${x.i === res.best && !res.tie ? '' : ''}" style="${x.i === res.best && !res.tie ? 'color:var(--main)' : ''}">${rs(Math.round(x.per * 100) / 100)} ${lbl[res.base]}${x.i === res.best && !res.tie ? ' ✓' : ''}</b></div>`).join('')
    + (res.tie ? '<p style="margin:8px 0 0"><b>එකම මිලයි.</b></p>' : `<p style="margin:8px 0 0"><b style="color:var(--main)">${'ABC'[res.best]} ලාබයි</b> — අනිත් එකට වඩා ${res.savePct}% දක්වා ලාබයි.</p>`);
}
$('cmpRows').addEventListener('input', e => { const t = e.target; if (t.dataset.cmp == null) return; cmpState[Number(t.dataset.cmp)][t.dataset.f] = t.value; cmpResult(); });
$('cmpRows').addEventListener('change', e => { const t = e.target; if (t.dataset.cmp == null) return; cmpState[Number(t.dataset.cmp)][t.dataset.f] = t.value; cmpResult(); });
$('cmpBtn').onclick = () => { if (!cmpState) cmpInit(); cmpRender(); openSheet('cmpSheet'); };
$('cmpClear').onclick = () => { cmpInit(); cmpRender(); };

// ---------- 🗑️ නාස්ති ----------
function wasteCard(mk){
  const w = C.wasteReport(S, mk);
  if (!w.count) return '<p class="muted">මේ මාසේ විසි කරපු බඩු නැහැ 👍</p>';
  return `<p style="margin:0 0 6px">මේ මාසේ විසි කළේ <b>${w.count}ක්</b>${w.total ? ' • නාස්ති වුණේ <b class="low">' + rs(w.total) + '</b>' : ''}</p>` + w.list.slice(0, 6).map(x => `<div class="hist"><div style="flex:1">${esc(x.name)} <span class="muted">${x.times} වතාවක්</span></div><div>${fmt(x.qty)}${x.unit ? ' ' + esc(x.unit) : ''}${x.cost ? ' • ' + rs(x.cost) : ''}</div></div>`).join('');
}
function openWaste(){
  const t = today();
  const cand = S.items.filter(it => it.qty > 0).map(it => ({ it, e: C.expiryStatus(it, t) })).filter(x => x.e && x.e.level !== 'ok');
  let h = '<div class="card"><h3 style="margin-top:0">📅 ' + esc(t.slice(0, 7)) + '</h3>' + wasteCard(t.slice(0, 7)) + '</div>';
  h += '<div class="card"><h3 style="margin-top:0">⏰ කල් ඉකුත් වෙන / වෙච්ච බඩු</h3>' + (cand.length ? cand.map(x => `<div class="itemrow"><span class="ico">${esc(C.iconFor(x.it))}</span><div class="ri-info"><div class="ri-name" style="font-size:15px">${esc(x.it.name)}</div><div class="ri-sub">${fmt(x.it.qty)}${unitTxt(x.it)} ${expiryTxt(x.it)}</div></div><button class="btn danger" data-act="wasteItem" data-id="${esc(x.it.id)}">🗑️ විසි කළා</button></div>`).join('') : '<p class="muted">කල් ඉකුත් වෙන බඩු නැහැ.</p>') + '<p class="muted" style="margin:8px 0 0">වෙනත් බඩුවක් නරක් වුණා නම්, ඒ බඩුවේ නම tap කරලා “🗑️ විසි කළා” ඔබන්න.</p></div>';
  $('wasteBody').innerHTML = h; openSheet('wasteSheet');
}
function wasteItem(id){
  const it = item(id); if (!it || it.qty <= 0) return;
  if (!confirm('“' + it.name + '” ' + fmt(it.qty) + unitTxt(it) + ' විසි කළා කියලා සටහන් කරන්නද?')) return;
  const res = doOp({ op: 'waste', id, qty: it.qty, why: 'expired' });
  const open = $('wasteSheet').style.display === 'block';
  closeSheets(); toast('🗑️ ' + it.name + ' විසි කළා කියලා සටහන් කළා', undoable(res, 'waste'));
  if (open) setTimeout(openWaste, 0);
}
$('wasteBtn').onclick = openWaste;

// ---------- events (එක තැනකින් — inline onclick නැහැ) ----------
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const id = el.dataset.id, act = el.dataset.act;
  if (act === 'cat') { cat = id; searchText = ''; $('searchBox').value = ''; render(); }
  else if (act === 'place') { place = id; render(); }
  else if (act === 'shopf') { shopFilter = id; render(); }
  else if (act === 'gotab') { tab = id; render(); window.scrollTo(0, 0); }
  else if (act === 'back') { tab = 'list'; render(); }
  else if (act === 'edit') openEdit(id);
  else if (act === 'minus') { adjust(id, -1); if (editingId) openEdit(id); }
  else if (act === 'plus') { adjust(id, 1); if (editingId) openEdit(id); }
  else if (act === 'finish') finishItem(id);
  else if (act === 'buy1') openBuy(id);
  else if (act === 'tick') toggleTick(id);
  else if (act === 'finishShop') finishShopping();
  else if (act === 'addcat') addCatalog(id);
  else if (act === 'addnamed') openEdit(null, { name: searchText });
  else if (act === 'cookr') cookRecipe(id);
  else if (act === 'aisleOpen') openAisle();
  else if (act === 'festOpen') openFest(id);
  else if (act === 'festBack') openFest('');
  else if (act === 'festAdd') festAdd();
  else if (act === 'wasteItem') wasteItem(id);
  else if (act === 'wasteOpen') openWaste();
  else if (act === 'aisleUp') aisleMove(Number(id), -1);
  else if (act === 'aisleDown') aisleMove(Number(id), 1);
  else if (act === 'ideaCook') { closeSheets(); cookRecipe(id); }
  else if (act === 'ideaSave') ideaSave(Number(id));
  else if (act === 'yearShare') shareYear();
  else if (act === 'idAlt') $('id-name').value = id;
  else if (act === 'idOpen') { const mid = idData.matchId; closeSheets(); openEdit(mid); }
  else if (act === 'idBuy') { const m = item(idData.matchId); if (m) { const q = idData.qty || 1; const res = doOp({ op: 'buy', items: [{ id: m.id, qty: q, price: 0 }] }); closeSheets(); toast('✅ ' + m.name + ' +' + fmt(q), undoable(res, 'buy')); } }
  else if (act === 'catc') { catalogCat = id; render(); }
  else if (act === 'addnamedc') openEdit(null, { name: catSearchText });
  else if (act === 'addrx') addRecipeFromCatalog(id);
  else if (act === 'planToggle') planToggle(id, el.dataset.day);
  else if (act === 'dose') { const d = C.dosesToday(S, today()).find(x => x.id === id && x.time === el.dataset.time); if (d) { doOp({ op: 'dose', id, time: d.time, taken: !d.taken }); toast(d.taken ? '↩️ අයින් කළා' : '💊 ' + d.name + ' බිව්වා'); } }
  else if (act === 'editr') openRecipe(id);
  else if (act === 'rrowdel') el.closest('.rrow').remove();
  else if (act === 'budget') openBudget();
  else if (act === 'gasChanged') gasChanged();
  else if (act === 'gasDays') gasDays();
  else if (act === 'billNew') openBill(null);
  else if (act === 'billSug') { const sg = C.BILL_SUGGEST[Number(id)]; $('bl-icon').value = sg.icon; $('bl-name').value = sg.name; $('bl-day').value = sg.day; }
  else if (act === 'billEdit') openBill(id);
  else if (act === 'billPay') payBill(id);
  else if (act === 'report') sendReport(id, 'wa');
  else if (act === 'reportCopy') sendReport(id, 'copy');
  else if (act === 'reqdone') { const r = S.requests.find(x => x.rid === id); if (r) doOp({ op: 'requestDone', rid: id, done: !r.done }); }
  else if (act === 'reqdel') { if (confirm('මේ ඉල්ලීම අයින් කරන්නද?')) doOp({ op: 'requestDel', rid: id }); }
  else if (act === 'copyshop') { const t = shopText(); if (!t) return toast('ගන්න දෙයක් නැහැ'); toast(await copyText(t) ? '📋 කොපි කළා — WhatsApp එකට paste කරන්න' : 'කොපි කරන්න බැරි වුණා'); }
  else if (act === 'wa') { const t = shopText(); if (!t) return toast('ගන්න දෙයක් නැහැ'); await copyText(t); location.href = 'https://wa.me/?text=' + encodeURIComponent(t); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.classList.contains('shopq')) {
    const id = t.dataset.id, v = parseFloat(t.value);
    const tick = S.ticks[id];
    if (tick && isFinite(v) && v > 0) doOp({ op: 'tick', key: id, on: true, qty: v, price: tick.price || 0 });
  }
  if (t.classList.contains('pricein')) {
    const id = t.dataset.price, v = parseFloat(t.value) || 0, tick = S.ticks[id];
    if (tick) doOp({ op: 'tick', key: id, on: true, qty: tick.qty, price: v });
  }
});
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); window.scrollTo(0, 0); });
$('searchBox').oninput = e => { searchText = e.target.value.trim(); render(); };
$('catSearchBox').oninput = e => { catSearchText = e.target.value.trim(); render(); };
$('cookBtn').onclick = cook;
$('addOpen').onclick = () => openEdit(null);
$('catOpen').onclick = () => { tab = 'catalog'; render(); window.scrollTo(0, 0); };
$('sortBtn').onclick = () => { sortLowFirst = !sortLowFirst; LS.set('geda2_sort', sortLowFirst); render(); };
$('syncBtn').onclick = () => { toast('🔄 Sync කරනවා…'); sync(); };

// ---------- settings ----------
let mode = LS.get('geda2_mode', 'auto');
$('modeSel').value = mode;
$('modeSel').onchange = e => { mode = e.target.value; LS.set('geda2_mode', mode); applyLook(); };
function applyLook(){
  document.documentElement.dataset.mode = mode;
  if (theme) { document.documentElement.style.setProperty('--main', theme); document.querySelector('meta[name=theme-color]').content = theme; }
  document.body.classList.toggle('compact', !!density && !simple);
  document.body.classList.toggle('simple', !!simple);
  $('densBtn').textContent = density ? 'ON' : 'OFF';
  $('simpleBtn').textContent = simple ? 'ON' : 'OFF';
}
function pushNative(){ try { if (NATIVE && NATIVE.setConfig) NATIVE.setConfig(ses && !revoked && !ses.leaving ? ses.token : '', myName || ''); } catch (e) {} }
$('swatches').innerHTML = THEMES.map(c => `<button class="swatch" data-theme="${c}" style="background:${c}" aria-label="පාට"></button>`).join('');
$('swatches').onclick = e => { const b = e.target.closest('[data-theme]'); if (!b) return; theme = b.dataset.theme; LS.set('geda2_theme', theme); applyLook(); };
$('densBtn').onclick = () => { density = !density; LS.set('geda2_density', density); applyLook(); render(); };
$('simpleBtn').onclick = () => { simple = !simple; LS.set('geda2_simple', simple); applyLook(); render(); };
$('setBtn').onclick = () => {
  $('s-name').value = myName; $('s-shopday').value = S ? S.shopDay || 25 : 25; $('impBox').style.display = 'none';
  $('diag').textContent = 'App v' + APP_VERSION + (NATIVE ? ' • APK ' + (NATIVE.version ? NATIVE.version() : '') : '') + ' • දත්ත version ' + (base ? base.version : '—') + ' • යවන්න ඉතිරි ' + queue.length;
  if (NATIVE && NATIVE.notifStatus) { $('notifRow').style.display = 'flex'; $('notifState').textContent = NATIVE.notifStatus(); }
  $('speakBtn').textContent = speakOn ? 'ON' : 'OFF';
  $('homeTitle').textContent = ses && !ses.leaving ? ses.home : '';
  $('impOpen').style.display = ses && ses.role === 'owner' ? '' : 'none';
  openSheet('setSheet');
};
$('s-save').onclick = () => {
  const nn = $('s-name').value.trim();
  if (nn && nn !== myName) post('/api/household/rename', { name: nn }).then(() => { myName = ses.name = nn; LS.set('gb4_session', ses); pushNative(); toast('✅ නම මාරු කළා'); }).catch(e => toast(errTxt(e)));
  const sd = parseInt($('s-shopday').value, 10);
  if (S && sd && sd !== S.shopDay) doOp({ op: 'settings', shopDay: sd });
  pushNative();
  closeSheets(); toast('✅ තියාගත්තා'); sync();
};
$('expBtn').onclick = async () => {
  try { const r = await api('/api/export'); if (!r.ok) throw 0; const t = await r.text(); toast(await copyText(t) ? '📤 Backup කොපි කළා — WhatsApp එකේ ඔයාටම යවලා තියාගන්න' : 'කොපි කරන්න බැරි වුණා'); }
  catch (e) { toast('⚠️ නෙට් නැහැ — පස්සේ උත්සාහ කරන්න'); }
};
$('impOpen').onclick = () => { $('impBox').style.display = 'block'; };
$('impBtn').onclick = async () => {
  let d; try { d = JSON.parse($('impText').value.trim()); } catch (e) { return toast('කෝඩ් එක හරි නැහැ — සම්පූර්ණ එකම paste කරන්න'); }
  if (!d || !Array.isArray(d.items) || !d.items.length) return toast('කෝඩ් එකේ බඩු ලිස්ට් එකක් නැහැ');
  const ep = epoch;
  try {
    const pv = (await post('/api/import', { state: d })).preview;
    if (!confirm('⚠️ දැන් තියෙන ලිස්ට් එක වෙනුවට මේ backup එක දානවා:\n\n• බඩු ' + pv.itemsOut + (pv.dropped + pv.duplicates ? ' (' + (pv.dropped + pv.duplicates) + 'ක් කියවන්න බැහැ)' : '') + (pv.moved ? '\n• “වෙනත්” කාණ්ඩයට යන බඩු ' + pv.moved : '') + '\n• බිල්පත් ' + pv.bills + ', වට්ටෝරු ' + pv.recipes + '\n\nගෙදර හැමෝටම බලපානවා. දැන් තියෙන එකේ backup එකක් server එකේ තියෙනවා.')) return;
    if (queue.length) { await sync(); if (queue.length) return toast('⚠️ මුලින් යවන්න ඉතිරි වෙනස්කම් යවන්න ඕන — නෙට් එක බලන්න'); }
    const j = await post('/api/import', { state: d, confirm: true }); if (ep !== epoch) return;
    setBase(j.state); rebuild(); render(); closeSheets(); toast('✅ Backup එක දැම්මා — බඩු ' + j.report.itemsOut);
  } catch (e) { toast(errTxt(e)); }
};

// ---------- 👨‍👩‍👧 ගෙදර: පටන් ගන්න, ආරාධනා, සාමාජිකයෝ ----------
const ERR = {
  not_ready: 'Server එක තාම සූදානම් නැහැ — ටිකකින් ආයේ උත්සාහ කරන්න', signup_closed: 'දැනට අලුත් ගෙවල් හදන්න බැහැ. ආරාධනා කෝඩ් එකක් තියෙනවා නම් එකතු වෙන්න පුළුවන්.', full: 'දැනට අලුත් ගෙවල් හදන්න බැහැ — පස්සේ උත්සාහ කරන්න',
  bad_code: 'කෝඩ් එක වැරදියි, පාවිච්චි කරලා, නැත්නම් කල් ඉකුත් වෙලා', slow_down: 'උත්සාහයන් වැඩියි — ටික වෙලාවක් ඉඳලා ආයේ බලන්න', home_full: 'මේ ගෙදර ෆෝන් 12 සීමාවට ඇවිත්', too_many_invites: 'පාවිච්චි නොකළ ආරාධනා 5ක් තියෙනවා — ඒවා අවලංගු කරලා අලුත් එකක් හදන්න',
  owner_only: 'මේක කරන්න පුළුවන් ගෙදර ප්‍රධානියාට විතරයි', last_owner: 'මුලින් වෙන කෙනෙක්ව ප්‍රධානියා කරන්න', last_member: 'ඔයා අන්තිම කෙනා — “ගෙදර සම්පූර්ණයෙන්ම මකන්න” පාවිච්චි කරන්න', confirm: 'ගෙදර නම හරියටම ගහන්න', home_name: 'ගෙදරට නමක් දාන්න',
  bad_backup: 'Backup එක කියවන්න බැහැ', too_many_items: 'බඩු ගාණ වැඩියි (උපරිම 1500)', home_too_big: 'දත්ත වැඩියි', consent: 'කොටුව tick කරන්න', data_error: 'Server එකේ දත්ත කියවන්න බැහැ — දත්ත වෙනස් කළේ නැහැ. ටිකකින් බලන්න', wrong_household: 'ගෙදර ගැලපෙන්නේ නැහැ'
};
function errTxt(e){ return '⚠️ ' + (ERR[e && e.code] || (e && e.code ? 'වැරදීමක් වුණා (' + e.code + ')' : 'නෙට් එක බලලා ආයේ උත්සාහ කරන්න')); }
async function post(path, body, anon){
  const r = await api(path, { method: 'POST', body: body || {}, anon });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'http'), { code: j.error || 'http' + r.status });
  return j;
}
function nonce(){ const a = new Uint8Array(24); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_'); }
const pretty = c => String(c).replace(/(.{4})(?=.)/g, '$1-');
function pickCode(t){ // WhatsApp පණිවිඩේම paste කළත් කෝඩ් එක විතරක් ගන්නවා
  t = String(t || '').toUpperCase(); const m = t.match(/[0-9A-Z]{4}(?:-[0-9A-Z]{4}){2,4}/); return (m ? m[0] : t).replace(/[^0-9A-Z]/g, '');
}
const ob = $('ob');
let obNonce = '', obCode = '';
function obShow(html){ ob.innerHTML = '<div class="card">' + html + '<p class="low" id="obErr" role="alert"></p></div>'; ob.style.display = 'block'; ob.scrollTop = 0; }
function obShowNote(t){ const p = document.createElement('p'); p.className = 'low'; p.id = 'obNote'; p.setAttribute('role', 'status'); p.textContent = t; ob.firstChild.prepend(p); }
function obHide(){ ob.style.display = 'none'; ob.innerHTML = ''; }
const obErr = t => { const e = $('obErr'); if (e) e.textContent = t; };
async function obBusy(btn, fn){ if (btn.disabled) return; btn.disabled = true; const t = btn.textContent; btn.textContent = '⏳ පොඩ්ඩක් ඉන්න…'; obErr(''); try { await fn(); } catch (e) { obErr(errTxt(e)); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = t; } } }
const CONSENT = '<label class="ck"><input type="checkbox" id="obOk"><span><a href="privacy.html" target="_blank" rel="noopener" style="color:var(--main)">පෞද්ගලිකත්ව ප්‍රතිපත්තිය</a> බැලුවා. මම දාන දත්ත (බෙහෙත් වෙලාවල් දැම්මොත් ඒවත්) ගෙදර අයට පේන්න server එකේ තියාගන්න එකඟයි.</span></label>';
const YOU = '<label for="obWho">ඔයාගේ නම (ගෙදර අයට පේනවා)</label><input id="obWho" maxlength="30" autocomplete="off" placeholder="උදා: අම්මා, තාත්තා, නංගි">';

function obWelcome(){
  obShow(`<h2>🏠 ගෙදර බඩු</h2><p>ගෙදර බඩු, සාප්පු ලිස්ට්, බිල්පත් — ගෙදර හැමෝගෙම ෆෝන් වල එකම ලිස්ට් එක.</p>
    <p class="muted">🔒 ඔයාගේ ලිස්ට් එක පේන්නේ ඔයා ආරාධනා කරන අයට විතරයි. Email / phone number ඕන නැහැ.</p>
    <button class="btn primary" data-ob="create">➕ අලුත් ගෙදරක් හදන්න</button>
    <button class="btn" data-ob="join">🎟️ ආරාධනා කෝඩ් එකක් තියෙනවා</button>
    <button class="btn" data-ob="recover">♻️ ප්‍රතිසාධන කෝඩ් එකෙන් ආපහු එන්න</button>`);
  if (!LS.set('gb4_test', 1)) obErr('⚠️ මේ ෆෝන් එකේ / browser එකේ දත්ත තියාගන්න බැහැ (private mode?). එතකොට app එක වැඩ කරන්නේ නැහැ.');
  else LS.del('gb4_test');
}
function obCreate(){
  obNonce = nonce();
  obShow(`<h2>➕ අලුත් ගෙදරක්</h2><label for="obHome">ගෙදරට නමක්</label><input id="obHome" maxlength="40" autocomplete="off" placeholder="උදා: අපේ ගෙදර">${YOU}
    <label class="ck"><input type="checkbox" id="obStart" checked><span>සාමාන්‍ය බඩු 24ක ලිස්ට් එකකින් පටන් ගන්න (ප්‍රමාණ ඔක්කොම 0)</span></label>${CONSENT}
    <button class="btn primary" data-ob="doCreate">✅ ගෙදර හදන්න</button><button class="btn" data-ob="back">← ආපහු</button>`);
}
function obJoin(code){
  obNonce = nonce();
  obShow(`<h2>🎟️ ගෙදරකට එකතු වෙන්න</h2><p class="muted">ගෙදර ප්‍රධානියා එවපු කෝඩ් එක (හෝ පණිවිඩේම) මෙතන දාන්න. කෝඩ් එක පැය 24යි, එක පාරයි.</p>
    <label for="obCode">ආරාධනා කෝඩ් එක</label><input id="obCode" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX" value="${esc(code ? pretty(code) : '')}">
    <button class="btn primary" data-ob="preview">ඊළඟට →</button><button class="btn" data-ob="back">← ආපහු</button>`);
}
function obRecover(){
  obNonce = nonce();
  obShow(`<h2>♻️ ප්‍රතිසාධනය</h2><p class="muted">ෆෝන් එක නැති වුණාම / අලුත් ෆෝන් එකකට: ගෙදර හදද්දී ලියාගත්ත අකුරු 20 කෝඩ් එක දාන්න. ඊට පස්සේ අලුත් කෝඩ් එකක් ලැබෙනවා, පරණ එක වැඩ කරන්නේ නැහැ.</p>
    <label for="obCode">ප්‍රතිසාධන කෝඩ් එක</label><input id="obCode" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX">${YOU}${CONSENT}
    <button class="btn primary" data-ob="doRecover">✅ ආපහු එන්න</button><button class="btn" data-ob="back">← ආපහු</button>`);
}
function showCode(code, done){
  obShow(`<h2>🔑 මේක දැන්ම ලියාගන්න</h2><p>ෆෝන් එක නැති වුණොත්, ගෙදරට ආපහු එන්න පුළුවන් <b>එකම</b> පාර මේ කෝඩ් එක. ආයේ පෙන්නන්නේ නැහැ. මේක දන්න කෙනෙක්ට ගෙදර පාලනය කරන්න පුළුවන්, ඒ නිසා group එකකට දාන්න එපා.</p>
    <div class="code" id="recCode">${esc(pretty(code))}</div><button class="btn" data-ob="copyRec">📋 කොපි කරන්න</button>
    <label class="ck"><input type="checkbox" id="obSaved"><span>මම මේක ආරක්ෂිත තැනක ලියාගත්තා</span></label><button class="btn primary" data-ob="recDone">ඉදිරියට →</button>`);
  recDone = done;
}
let recDone = null;
const need1 = (id, msg) => { const v = $(id).value.trim(); if (!v) { $(id).focus(); throw Object.assign(new Error(msg), { say: msg }); } return v; };
function guardForm(fn){ try { return fn(); } catch (e) { if (e.say) { obErr(e.say); return null; } throw e; } }

ob.addEventListener('click', e => {
  const b = e.target.closest('[data-ob]'); if (!b) return; const a = b.dataset.ob;
  if (a === 'create') return obCreate(); if (a === 'join') return obJoin(''); if (a === 'recover') return obRecover(); if (a === 'back') return obWelcome();
  if (a === 'copyRec') { copyText($('recCode').textContent).then(ok => { b.textContent = ok ? '✅ කොපි කළා' : 'කොපි කරන්න බැරි වුණා — ලියාගන්න'; }); return; }
  if (a === 'recDone') { if (!$('obSaved').checked) return obErr('මුලින් කෝඩ් එක ලියාගෙන කොටුව tick කරන්න'); obHide(); const f = recDone; recDone = null; LS.del('gb4_rec'); if (f) f(); return; }
  if (a === 'retry') return void obBusy(b, () => { leaveGone = false; return finishLeave(); });
  if (a === 'delAgain') return void askDelete(true);
  if (a === 'wipe') { if (!confirm('මේ ෆෝන් එකේ තියෙන ලිස්ට් එකේ පිටපත' + (queue.length ? ' සහ නොයැවූ වෙනස්කම් ' + queue.length : '') + ' මකන්නද?')) return; endSession(); return; }
  if (a === 'leaveRetry') return void obBusy(b, finishLeave);
  if (a === 'stay') { if (leaveBusy) return obErr('⏳ පොඩ්ඩක් ඉඳලා ආයේ ඔබන්න'); leaveBusy = true; obBusy(b, stayHome).then(() => { leaveBusy = false; }); return; }
  if (a === 'leaveWipe') { endSession(); return; }
  if (a === 'reload') return location.reload();
  const consent = () => { if (!$('obOk').checked) throw Object.assign(new Error(), { say: 'ඉදිරියට යන්න කොටුව tick කරන්න' }); return true; };
  if (a === 'doCreate') { const v = guardForm(() => ({ homeName: need1('obHome', 'ගෙදරට නමක් දාන්න'), name: need1('obWho', 'ඔයාගේ නම දාන්න'), starter: $('obStart').checked, consent: consent(), nonce: obNonce })); if (v) obBusy(b, async () => begin(await post('/api/household', v, true))); return; }
  if (a === 'preview') { const c = guardForm(() => need1('obCode', 'කෝඩ් එක දාන්න')); if (!c) return; obCode = pickCode(c);
    obBusy(b, async () => { const p = await post('/api/invite/preview', { code: obCode }, true);
      obShow(`<h2>🏠 “${esc(p.homeName)}”</h2><p>මේ ගෙදරට එකතු වෙනවද? දැනට ෆෝන් ${p.members}ක් ඉන්නවා. එකතු වුණාම ගෙදර බඩු, වියදම්, බෙහෙත් වෙලාවල් ඔයාටත් පේනවා, ඔයා කරන වෙනස්කම් ඒ අයටත් පේනවා.</p>${YOU}${CONSENT}<button class="btn primary" data-ob="doJoin">✅ එකතු වෙන්න</button><button class="btn" data-ob="back">❌ මේක අපේ ගෙදර නෙවෙයි</button>`); }); return; }
  if (a === 'doJoin') { const v = guardForm(() => ({ code: obCode, name: need1('obWho', 'ඔයාගේ නම දාන්න'), consent: consent(), nonce: obNonce })); if (v) obBusy(b, async () => begin(await post('/api/join', v, true))); return; }
  if (a === 'doRecover') { const v = guardForm(() => ({ code: pickCode(need1('obCode', 'කෝඩ් එක දාන්න')), name: need1('obWho', 'ඔයාගේ නම දාන්න'), consent: consent(), nonce: obNonce })); if (v) obBusy(b, async () => begin(await post('/api/recover', v, true))); return; }
});

function begin(j){
  const n = { hid: j.householdId, did: j.deviceId, token: j.token, role: j.role, name: j.name, home: j.homeName };
  if (!LS.set('gb4_session', n)) throw Object.assign(new Error(), { code: 'storage' });
  epoch++; ses = n; revoked = false; myName = n.name; base = null; queue = loadQueue(); lastOk = Date.now(); online = true; keepSession();
  tab = 'list'; cat = 'සියල්ල'; place = ''; searchText = ''; $('searchBox').value = '';
  setBase(j.state); rebuild(); pushNative(); render(); checkAI();
  const after = () => { offerLegacy(j.migrated); toast('🏠 “' + n.home + '” ගෙදරට සාදරයෙන් පිළිගන්නවා'); flushSoon(); };
  if (j.recoveryCode) { LS.set('gb4_rec', { hid: n.hid, code: j.recoveryCode }); showCode(j.recoveryCode, after); } else { obHide(); after(); }
}
// පරණ app එකේ (එකම server ලිපිනයේ) නොයැවූ වෙනස්කම්: මාරු කරපු ගෙදරට විතරයි, අහලා විතරයි. uid එකම නිසා කලින් ගිය ඒවා දෙපාරක් වැටෙන්නේ නැහැ.
function offerLegacy(migrated){
  const old = LS.get('geda2_queue', []); if (!migrated || !Array.isArray(old) || !old.length) return;
  if (!confirm('පරණ app එකේ server එකට නොගිය වෙනස්කම් ' + old.length + 'ක් මේ ෆෝන් එකේ තියෙනවා.\n\nඒවා “' + ses.home + '” ගෙදරට දාන්නද?')) return;
  queue = queue.concat(old.filter(o => o && o.uid && !queue.some(q => q.uid === o.uid))); saveQueue();
  LS.set('geda2_queue_moved', old); LS.del('geda2_queue'); rebuild(); render();
}
function endSession(){
  if (ses) { LS.del(kBase()); LS.del(kQueue()); } LS.del('gb4_session'); LS.del('gb4_rec');
  epoch++; ses = null; base = null; queue = []; S = null; revoked = false; myName = ''; lastDosesJson = '';
  try { if (NATIVE && NATIVE.clearAll) NATIVE.clearAll(); else pushNative(); } catch (e) {}
  clearViews();
  render(); obWelcome();
}
function clearViews(){
  closeSheets(); $('alerts').innerHTML = ''; ['list','low','shop','req','pay','month'].forEach(v => { const el = $('view-' + v); if (!['list','req'].includes(v)) el.innerHTML = ''; }); $('items').innerHTML = ''; $('reqList').innerHTML = '';
}

// ---------- ගෙදරින් අයින් වීම: තීරණය disk එකේ → දත්ත හංගනවා → network ----------
// උත්තරය නැති වුණත් / app එක මැරුණත් ආපහු ඇරියම දත්ත පේන්නේ නැහැ; ඉතිරි ටික තනියම ඉවර කරනවා. නොයැවූ වෙනස්කම් ඒ ගෙදරටම යවනකල් තියාගන්නවා.
let leaveBusy = false, leaveGone = false;
function hideHome(){
  let kept = false; try { if (NATIVE && NATIVE.hideHome) kept = NATIVE.hideHome(JSON.stringify(ses)); else { keepSession(); pushNative(); if (NATIVE && NATIVE.setDoses) NATIVE.setDoses('[]'); } } catch (e) {}
  if (!LS.set('gb4_session', ses) && !kept) return false;
  LS.del(kBase()); LS.del('gb4_rec'); epoch++; homeInfo = null; base = null; S = null; myName = ''; lastDosesJson = ''; leaveGone = false;
  clearViews(); render();
  if (ses.leaving === 'delete') showUnsure(); else if (ses.leaving === 'gone') showGone(); else
  obShow(`<h2>🚪 ගෙදරින් අයින් වෙමින්…</h2><p>ලිස්ට් එක මේ ෆෝන් එකේ දැන් පේන්නේ නැහැ. නෙට් තියෙන වෙලාවක app එක ඇරලා තිබ්බම මේක තනියම ඉවර වෙනවා.</p>${queue.length ? `<p class="low">නොයැවූ වෙනස්කම් ${queue.length}ක් මුලින් ගෙදරට යවනවා.</p>` : ''}
    <button class="btn primary" data-ob="leaveRetry">🔄 දැන් ආයේ උත්සාහ කරන්න</button><button class="btn" data-ob="stay">↩️ අයින් වෙන්නේ නැහැ (නෙට් ඕන)</button>`);
  return true;
}
// 401 එකක් වුණත් අපේ server එකෙන්ම ආපු එකක් නම් විතරයි විශ්වාස කරන්නේ (Wi-Fi login පිටුවක් / proxy එකක් නෙවෙයි)
async function isAuth(r){ if (r.status !== 401) return false; const j = await r.clone().json().catch(() => null); if (j && j.error === 'auth') return true; throw new Error('401?'); }
async function homeView(r){ const v = await r.json(); if (!v || !v.home || v.home.householdId !== ses.hid) throw new Error('not our server'); return v; }

// ---------- ගෙදර සම්පූර්ණයෙන්ම මැකීම ----------
// මැකීමේ ඉල්ලීම යන්නේ user නම ගහලා තහවුරු කළ වෙලාවට, එක පාරයි. උත්තරය නැති වුණොත් / app එක මැරුණොත් කවදාවත් තනියම ආයේ මකන්නේ නැහැ:
// දත්ත හංගගෙන, කියවන ඉල්ලීමකින් (/api/state) විතරක් තත්ත්වය බලනවා.
function showUnsure(exists){
  obShow(exists ? `<h2>🏠 ගෙදර තාම මැකිලා නැහැ</h2><p>Server එකේ ගෙදර සහ දත්ත තියෙනවා. මොකද කරන්නේ?</p><button class="btn primary" data-ob="stay">↩️ ගෙදරට ආපහු යන්න</button><button class="btn danger" data-ob="delAgain">🗑️ ආයේ මකන්න (නම ආයේ ගහන්න ඕන)</button>`
    : `<h2>⏳ ගෙදර මැකුණද කියලා තහවුරු නැහැ</h2><p>Server එකෙන් උත්තරයක් ලැබුණේ නැහැ. ලිස්ට් එක මේ ෆෝන් එකේ දැන් පේන්නේ නැහැ. නෙට් ආවම තත්ත්වය බලනවා — තනියම ආයේ මකන්නේ නැහැ.</p><button class="btn primary" data-ob="retry">🔄 දැන් බලන්න</button>`);
}
async function askDelete(again){
  const n = prompt('⚠️ බඩු, වියදම්, බෙහෙත්, backup ඔක්කොම හැමෝටම සදහටම මැකෙනවා. ආපහු ගන්න බැහැ.\n\nමකන්න නම් ගෙදර නම ගහන්න' + (again ? '' : ': ' + ses.home));
  if (n == null) return;
  if (n.trim() !== ses.home) { obErr(errTxt({ code: 'confirm' })); return toast(errTxt({ code: 'confirm' })); } // වැරදි නමකට ඉල්ලීමක්වත් යන්නේ නැහැ; server එකත් ආයේ බලනවා
  if (leaveBusy) return; leaveBusy = true; const did = ses.did;
  try {
    ses.leaving = 'delete'; if (!hideHome()) { delete ses.leaving; return toast('⚠️ ෆෝන් එකේ ඉඩ මදි — ඉඩ හදලා ආයේ උත්සාහ කරන්න'); }
    let code = '';
    try {
      const r = await api('/api/household/delete', { method: 'POST', body: { confirm: n }, leaving: true });
      if (r.ok && (await r.json()).ok === true) return endHidden('deleted');
      if ([400, 403, 409, 429].includes(r.status)) code = (await r.json()).error || ''; // පැහැදිලි "බැහැ" එකක්: මැකිලා නැහැ
    } catch (e) { if (e.stale) return; }
    if (code && ses && ses.did === did) { try { return await stayHome(code); } catch (e) { /* තහවුරු නැහැ */ } }
    guard = false; tab = 'list'; location.reload(); // තහවුරු නැහැ: හැංගිච්ච තිරවල ඉතුරුත් යනවා, boot() එකෙන් තත්ත්වය බලනවා
  } finally { leaveBusy = false; }
}
function endHidden(note){ endSession(); LS.set('gb4_note', note); guard = false; tab = 'list'; location.reload(); }
function resolvedGone(){
  if (ses.leaving === 'delete') return endHidden('unsure'); // මැකිලා, නැත්නම් මේ ෆෝන් එක අයින් කරලා: server එක වෙනස කියන්නේ නැහැ, ඒ නිසා අපිත් එහෙම කියනවා
  revoked = true; leaveGone = true; showGone(); renderHeader();
}
// කියවනවා විතරයි — මේකෙන් server එකේ කිසිම දෙයක් වෙනස් වෙන්නේ නැහැ
async function resolveHidden(){
  if (leaveBusy || leaveGone) return; leaveBusy = true; lastTry = Date.now(); obErr('');
  try {
    if (ses.leaving === 'gone') return await stayHome();
    const r = await api('/api/state?v=0', { leaving: true });
    if (await isAuth(r)) return resolvedGone();
    if (!r.ok) throw new Error('state ' + r.status);
    await homeView(r);
    online = true; leaveGone = true; showUnsure(true); // තියෙනවා: දත්ත පෙන්නන්නේ නැහැ, user තෝරනවා
  } catch (e) { online = false; if (!e.stale) obErr('⚠️ තාම server එකෙන් අහන්න බැරි වුණා — නෙට් ආවම ආයේ බලනවා'); }
  finally { leaveBusy = false; }
}
function leaveDone(){
  if (!queue.length) { endSession(); toast('🚪 ගෙදරින් අයින් වුණා'); return; }
  leaveGone = true; // වෙන කෙනෙක් මේ ෆෝන් එක කලින්ම අයින් කරලා: යවන්න තැනක් නැහැ, ඒත් නිහඬව මකන්නේ නැහැ
  obShow(`<h2>🚪 මේ ෆෝන් එක දැනටමත් අයින් කරලා</h2><p class="low">නොයැවූ වෙනස්කම් ${queue.length}ක් ගෙදරට යවන්න බැරි වුණා.</p><button class="btn danger" data-ob="leaveWipe">🗑️ ඒවා මකලා ඉවර කරන්න</button>`);
}
async function finishLeave(){
  if (ses && ses.leaving && ses.leaving !== 1) return resolveHidden();
  if (leaveBusy || leaveGone || !ses || !ses.leaving) return; leaveBusy = true; lastTry = Date.now(); obErr('');
  try {
    while (queue.length) {
      const r = await api('/api/ops', { method: 'POST', body: { ops: queue.slice(0, 200) }, leaving: true });
      if (await isAuth(r)) return leaveDone();
      if (!r.ok) throw new Error('ops ' + r.status);
      const done = new Set((await r.json()).results.map(x => x.uid)), n = queue.length;
      queue = queue.filter(op => !done.has(op.uid)); saveQueue(); if (queue.length === n) throw new Error('ops');
    }
    const r = await api('/api/leave', { method: 'POST', body: {}, leaving: true });
    if (r.ok && (await r.json()).ok === true) return leaveDone(); // 200 එකක් මදි: Wi-Fi login පිටුවකුත් 200 දෙනවා
    if (await isAuth(r)) return leaveDone(); // 401 = කලින් උත්සාහය server එකේ ඉවරයි, උත්තරය විතරයි නැති වුණේ
    if (r.status === 400 || r.status === 409) return await stayHome((await r.json().catch(() => ({}))).error || 'http' + r.status);
    throw new Error('leave ' + r.status);
  } catch (e) { online = false; if (!e.stale) obErr('⚠️ තාම server එකට කියන්න බැරි වුණා — තනියම ආයේ උත්සාහ කරනවා'); }
  finally { leaveBusy = false; }
}
// ආපහු පෙන්නන්නේ server එක "තාම සාමාජිකයෙක්" කිව්වොත් විතරයි — offline කාටවත් මේකෙන් දත්ත ආපහු ගන්න බැහැ
async function stayHome(code){
  const r = await api('/api/state?v=0', { leaving: true });
  if (await isAuth(r)) return ses.leaving === 1 ? leaveDone() : resolvedGone();
  if (!r.ok) throw new Error('state ' + r.status);
  const v = await homeView(r);
  delete ses.leaving; keepSession(); LS.set('gb4_session', ses); myName = ses.name; revoked = false; online = true; lastOk = Date.now();
  setBase(v); pushNative(); obHide(); rebuild(); render(); flushSoon(); toast(code ? errTxt({ code }) : '🏠 ගෙදරම ඉන්නවා');
  try { if (NATIVE && NATIVE.refreshWidget) NATIVE.refreshWidget(); } catch (e) {}
}
function showRevoked(){ // තාම "අයින් වුණා" නෙවෙයි: නොයැවූ වෙනස්කම් මකන්නේ user කිව්වොත් විතරයි. ලිස්ට් එක නම් දැන්ම හංගනවා, offline ආයේ ඇරියත්
  ses.leaving = 'gone'; hideHome(); revoked = true; leaveGone = true; renderHeader();
  guard = false; tab = 'list'; location.reload(); // හැංගිච්ච තිරවල ඉතුරුත් යනවා
}
function showGone(){
  obShow(`<h2>🔐 මේ ෆෝන් එකට දැන් අවසර නැහැ</h2><p>ගෙදරින් මේ ෆෝන් එක අයින් කරලා, නැත්නම් ගෙදර මකලා.</p>${queue.length ? `<p class="low">නොයැවූ වෙනස්කම් ${queue.length}ක් මේ ෆෝන් එකේ තියෙනවා.</p>` : ''}
    <button class="btn primary" data-ob="retry">🔄 ආයේ බලන්න</button><button class="btn danger" data-ob="wipe">🗑️ මේ ෆෝන් එකේ පිටපත මකලා අලුතෙන් පටන් ගන්න</button>`);
}

let homeInfo = null;
async function openHome(){
  if (!ses || ses.leaving) return;
  closeSheets(); $('homeH').textContent = '👥 ' + ses.home; $('homeBody').innerHTML = '<p class="muted">පූරණය වෙනවා…</p>'; openSheet('homeSheet');
  try { homeInfo = await (async () => { const r = await api('/api/household'); if (!r.ok) throw new Error(); return r.json(); })(); renderHome(); } catch (e) { $('homeBody').innerHTML = '<p class="low">' + esc(errTxt(e)) + '</p>'; }
}
function renderHome(){
  const h = homeInfo, own = h.role === 'owner'; ses.role = h.role; ses.home = h.homeName; LS.set('gb4_session', ses); $('homeH').textContent = '👥 ' + h.homeName;
  $('homeBody').innerHTML = `<div class="card">${h.members.map(m => `<div class="mem"><b>${esc(m.name)}${m.me ? ' (මේ ෆෝන් එක)' : ''}</b><span class="pill">${m.role === 'owner' ? '👑 ප්‍රධානියා' : 'සාමාජික'}</span>${own && !m.me ? `<button class="btn" data-h="role" data-id="${esc(m.id)}" data-r="${m.role === 'owner' ? 'member' : 'owner'}">${m.role === 'owner' ? '👑 අයින්' : '👑 කරන්න'}</button><button class="btn danger" data-h="remove" data-id="${esc(m.id)}" data-n="${esc(m.name)}">❌ ගෙදරින් අයින්</button>` : ''}</div>`).join('')}</div>`
    + (own ? `<div class="card"><b>🎟️ අලුත් කෙනෙක්ව ගන්න</b><p class="muted" style="margin:4px 0">පැය 24ක්, එක පාරක් වැඩ කරන කෝඩ් එකක්. ඔයා දන්න කෙනෙක්ට විතරක් යවන්න.</p><div id="invOut"></div><button class="btn primary" data-h="invite" style="width:100%">➕ ආරාධනා කෝඩ් එකක් හදන්න</button>${h.invites ? `<button class="btn" data-h="cancel" style="width:100%;margin-top:8px">🚫 පාවිච්චි නොකළ ආරාධනා ${h.invites} අවලංගු කරන්න</button>` : ''}</div>
      <div class="card"><button class="btn" data-h="rename" style="width:100%">✏️ ගෙදර නම මාරු කරන්න</button><button class="btn" data-h="rec" style="width:100%;margin-top:8px">🔑 අලුත් ප්‍රතිසාධන කෝඩ් එකක්</button></div>` : '<p class="muted">අය එකතු කරන්න / අයින් කරන්න පුළුවන් 👑 ප්‍රධානියාට.</p>')
    + `<div class="card"><button class="btn danger" data-h="leave" style="width:100%">🚪 මේ ගෙදරින් අයින් වෙන්න</button>${own ? '<button class="btn danger" data-h="destroy" style="width:100%;margin-top:8px">🗑️ ගෙදර සහ දත්ත සම්පූර්ණයෙන්ම මකන්න</button>' : ''}</div>`;
}
$('homeBtn').onclick = openHome;
$('homeBody').addEventListener('click', async e => {
  const b = e.target.closest('[data-h]'); if (!b || b.disabled) return; const a = b.dataset.h;
  const set = j => { homeInfo = j; renderHome(); };
  b.disabled = true;
  try {
    if (a === 'invite') {
      const j = await post('/api/invite'), code = pretty(j.code);
      $('invOut').innerHTML = `<div class="code" id="invCode">${esc(code)}</div><p class="muted">වලංගු: ${esc((d => MONTHS[Number(d.slice(5, 7)) - 1] + ' ' + Number(d.slice(8)) + ', ' + C.nowHM(new Date(j.expires)))(C.localDate(new Date(j.expires))))} වෙනකම්</p><div class="row" style="margin:0 0 10px"><button class="btn" data-h="copyInv">📋 කොපි</button><button class="btn" data-h="waInv" style="flex:1">💬 WhatsApp</button></div>`;
    } else if (a === 'copyInv' || a === 'waInv') {
      const txt = '🏠 “ගෙදර බඩු” app එකේ “' + ses.home + '” ගෙදරට එකතු වෙන්න.\nApp එක ඇරලා “ආරාධනා කෝඩ් එකක් තියෙනවා” ඔබලා මේක දාන්න:\n\n' + $('invCode').textContent + '\n\n(පැය 24යි, එක පාරයි)';
      if (a === 'waInv') location.href = 'https://wa.me/?text=' + encodeURIComponent(txt); else toast(await copyText(txt) ? '📋 කොපි කළා' : 'කොපි කරන්න බැරි වුණා');
    } else if (a === 'cancel') set(await post('/api/invite/cancel'));
    else if (a === 'role') set(await post('/api/members/role', { id: b.dataset.id, role: b.dataset.r }));
    else if (a === 'remove') { if (confirm('“' + b.dataset.n + '” ගෙදරින් අයින් කරන්නද? ඒ ෆෝන් එකට ලිස්ට් එක පේන එක වහාම නවතිනවා.')) set(await post('/api/members/remove', { id: b.dataset.id })); }
    else if (a === 'rename') { const n = prompt('ගෙදර නම', ses.home); if (n && n.trim()) set(await post('/api/household/rename', { homeName: n.trim() })); }
    else if (a === 'rec') { if (confirm('අලුත් කෝඩ් එකක් හැදුවම පරණ එක වැඩ කරන්නේ නැහැ. හදන්නද?')) { const j = await post('/api/household/recovery'); LS.set('gb4_rec', { hid: ses.hid, code: j.recoveryCode }); closeSheets(); showCode(j.recoveryCode, null); } }
    else if (a === 'leave') {
      if (!confirm((queue.length ? '⏳ නොයැවූ වෙනස්කම් ' + queue.length + 'ක් මුලින් ගෙදරට යවනවා.\n\n' : '') + '“' + ses.home + '” ගෙදරින් අයින් වෙන්නද? ආයේ එන්න අලුත් ආරාධනා කෝඩ් එකක් ඕන.')) return;
      ses.leaving = 1; if (!hideHome()) { delete ses.leaving; return toast('⚠️ ෆෝන් එකේ ඉඩ මදි — ඉඩ හදලා ආයේ උත්සාහ කරන්න'); }
      guard = false; tab = 'list'; // නැත්නම් syncGuard() එකේ history.back() එක reload එක අවලංගු කරනවා
      location.reload(); // හැංගිච්ච කොටස් වල / memory එකේ ඉතිරි දත්තත් යනවා. /api/leave යවන්නේ boot() එකෙන්, ඊට පස්සේ
    } else if (a === 'destroy') {
      await askDelete();
    }
  } catch (er) { if (!er.auth) toast(errTxt(er)); } finally { b.disabled = false; }
});

async function boot(){
  if (NATIVE && NATIVE.configured && !NATIVE.configured()) return obShow('<h2>⚙️ තාම සූදානම් නැහැ</h2><p>මේ build එක server එකකට සම්බන්ධ කරලා නැහැ, ඒ නිසා කිසිම දත්තයක් යවන්නෙත් ගන්නෙත් නැහැ.</p><p class="muted">Release build එකක් හදද්දී GEDA_SERVER_URL දෙන්න ඕන.</p>');
  const m = location.hash.match(/invite=([0-9A-Za-z-]+)/); if (m) history.replaceState(null, '', location.pathname);
  const rec = LS.get('gb4_rec', null);
  if (ses && ses.leaving) { hideHome(); finishLeave(); return; }
  if (ses) {
    keepSession(); // පරණ version එකකින් update වුණු ෆෝන් එකකටත් native පිටපතක්
    if (rec && rec.hid === ses.hid) showCode(rec.code, null); else if (rec) LS.del('gb4_rec'); // කෝඩ් එක ලියාගන්න කලින් app එක වැහුණා නම්
    if (m) toast('දැනටමත් “' + ses.home + '” ගෙදරේ ඉන්නවා. වෙන ගෙදරකට යන්න මුලින් මේකෙන් අයින් වෙන්න.');
    sync(); checkAI(); return;
  }
  if (m) obJoin(pickCode(m[1])); else obWelcome();
  const note = LS.get('gb4_note', ''); LS.del('gb4_note');
  if (note) obShowNote(note === 'deleted' ? '🗑️ ගෙදර සහ දත්ත server එකෙන් මැකුවා.' : 'ℹ️ මේ ෆෝන් එකට ඒ ගෙදරට තව අවසර නැහැ: ගෙදර මැකිලා, නැත්නම් වෙන ප්‍රධානියෙක් මේ ෆෝන් එක අයින් කරලා. සැක නම් ගෙදර අයගෙන් අහන්න.');
  await checkAI(); if (!srvReady) obErr(ERR.not_ready);
}

// ---------- polling ----------
function tick(){
  if (document.hidden || !ses || revoked) return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== 'searchBox' && a.id !== 'catSearchBox') return; // type කරන අතරේ තිරය වෙනස් කරන්නේ නැහැ
  if (!online && Date.now() - lastTry < 6000) return;
  sync();
}
setInterval(tick, 4000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
window.addEventListener('online', () => sync());

if (!NATIVE && 'serviceWorker' in navigator && location.protocol === 'https:') { navigator.serviceWorker.register('sw.js').catch(() => {}); }

// ඇඟිලි 2කින් zoom වෙන එක නවත්තනවා (අකුරු ලොකු කරන්න ⚙️ → සරල mode)
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('touchmove', e => { if (e.touches && e.touches.length > 1) e.preventDefault(); }, { passive: false });
applyLook(); pushNative(); render(); boot();
})();
