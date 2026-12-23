// ගෙදර බඩු — ගෙවල් වෙන වෙනම තියාගන්න ගබඩාව (public version)
//
// DATA_DIR/
//   instance.json                 මේ server එකේ secret එක වෙනස් වුණාද කියලා බලන්න (secret එක නෙවෙයි — HMAC එකක් විතරයි)
//   households/<hid>/meta.json    නම, සාමාජිකයෝ (token වල HMAC විතරයි), ආරාධනා, ප්‍රතිසාධන කෝඩ් එකේ HMAC
//   households/<hid>/state.json   ඒ ගෙදර දත්ත විතරයි
//   households/<hid>/backups/     දවසකට එකක්, උපරිම 30
//
// නීතිය: ගෙදරක දත්ත ගන්න පුළුවන් එකම පාර authenticate() එකෙන් එන hid එක. Client එක එවන hid එකක් කවදාවත් path එකකට යන්නේ නැහැ.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const core = require('../public/core.js');

const DAY = 86400000;
const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32 — I, L, O, U නැහැ
const LIMITS = { devices: 12, invites: 5, items: 1500, stateBytes: 2 * 1024 * 1024, inviteMs: DAY, nonceMs: 10 * 60000, backups: 30, importBackups: 5 };

class Fail extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }

function randomCode(n) { let s = ''; while (s.length < n) for (const b of crypto.randomBytes(n)) { if (s.length < n) s += ALPHA[b & 31]; } return s; }
function normCode(c) { return String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'); }
function name(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }

function writeAtomic(file, text) {
  const tmp = file + '.' + process.pid + '.tmp';
  const fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
  try { const d = fs.openSync(path.dirname(file), 'r'); try { fs.fsyncSync(d); } finally { fs.closeSync(d); } } catch (e) { /* සමහර file systems වල නැහැ */ }
}

// __proto__ වගේ නම් වලින් server එකේ අනිත් ගෙවල් වලට බලපාන්න බැරි වෙන්න
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
function safeJson(v, depth) {
  depth = depth || 0;
  if (depth > 12) return false;
  if (typeof v === 'string') return !BAD.has(v.trim());
  if (typeof v === 'number') return Number.isFinite(v);
  if (!v || typeof v !== 'object') return true;
  if (Array.isArray(v)) return v.every(x => safeJson(x, depth + 1));
  return Object.keys(v).every(k => !BAD.has(k.trim()) && safeJson(v[k], depth + 1));
}

// පරණ backup එකක් දාද්දී, අයින් කරපු කාණ්ඩ වල (එළවළු…) බඩු නැති නොවී "වෙනත්" එකට යන්න
const RETIRED = new Set(['එළවළු', 'කොළ වර්ග', 'පළතුරු']);
function prepareImport(raw, today) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items) || !raw.items.length) throw new Fail(400, 'bad_backup');
  if (!safeJson(raw)) throw new Fail(400, 'bad_backup');
  if (raw.items.length > LIMITS.items) throw new Fail(413, 'too_many_items');
  const src = JSON.parse(JSON.stringify(raw));
  let moved = 0;
  src.items.forEach(i => { if (i && RETIRED.has(i.cat) && !['potato', 'big-onion', 'red-onion'].includes(i.id)) { i.cat = 'වෙනත්'; moved++; } });
  // පරණ v1 විදිහේ කාණ්ඩ (කෑම / එළවළු) නමක් නැතිව id එකෙන් අයින් වෙන ඒවත් බේරගන්නවා
  let st = core.normalize(src, today);
  const kept = new Set(st.items.map(i => i.id));
  const lost = src.items.filter(i => i && i.id != null && !kept.has(String(i.id).slice(0, 60)));
  if (lost.length) { lost.forEach(i => { i.cat = 'වෙනත්'; moved++; }); st = core.normalize(src, today); }
  const keptNow = new Set(st.items.map(i => i.id));
  const dropped = src.items.filter(i => !i || i.id == null || !keptNow.has(String(i.id).slice(0, 60))).length;
  const ids = src.items.filter(i => i && i.id != null).map(i => String(i.id).slice(0, 60));
  const duplicates = ids.length - new Set(ids).size;
  return { state: st, report: { itemsIn: raw.items.length, itemsOut: st.items.length, moved, dropped, duplicates, log: st.log.length, requests: st.requests.length, bills: st.bills.length, recipes: st.recipes.length } };
}

function starterState(starter, today) {
  if (!starter) return core.normalize({ version: 1, items: [], recipes: [] }, today);
  return core.normalize(require('../starter.json'), today);
}

class Store {
  constructor(opts) {
    this.dir = opts.dir; this.secret = opts.secret; this.today = opts.today; this.now = opts.now || Date.now;
    this.maxHouseholds = opts.maxHouseholds || 500;
    this.root = path.join(this.dir, 'households');
    this.metas = new Map(); this.tokens = new Map(); this.invites = new Map(); this.recovery = new Map(); this.states = new Map(); this.nonces = new Map();
    this.corrupt = [];
  }
  mac(kind, v) { return crypto.createHmac('sha256', this.secret).update(kind + ':' + v).digest('hex'); }

  open() {
    fs.mkdirSync(this.root, { recursive: true, mode: 0o700 });
    const f = path.join(this.dir, 'instance.json'), check = this.mac('instance', 'v1');
    if (fs.existsSync(f)) {
      let j; try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Fail(503, 'instance_corrupt'); }
      if (j.check !== check) throw new Fail(503, 'secret_mismatch'); // වැරදි secret එකකින් හැමෝවම එළියට දාන්නේ නැහැ
    } else {
      if (fs.readdirSync(this.root).length) throw new Fail(503, 'instance_missing');
      writeAtomic(f, JSON.stringify({ v: 1, check }));
    }
    // ගෙදරක් මකද්දී (user තහවුරු කරලා, folder එක අයින් කරලා) server එක නැවතුණොත් ඉතුරු කෑලි. තනියම මකන්නේ නැහැ, කියනවා.
    const left = fs.readdirSync(this.root).filter(n => n.startsWith('.del-')).length; if (left) console.error('unfinished household deletion folders:', left, '- remove .del-* by hand');
    for (const hid of fs.readdirSync(this.root)) {
      if (!/^h[0-9a-f]{32}$/.test(hid)) continue;
      try { const m = JSON.parse(fs.readFileSync(path.join(this.root, hid, 'meta.json'), 'utf8')); if (m.id !== hid || !Array.isArray(m.devices)) throw new Error('shape'); this.index(m); }
      catch (e) { this.corrupt.push(hid); console.error('household meta unreadable', hid.slice(0, 7)); }
    }
    return this;
  }
  index(m) {
    this.metas.set(m.id, m);
    m.devices.forEach(d => this.tokens.set(d.hash, { hid: m.id, did: d.id }));
    m.invites.forEach(i => this.invites.set(i.hash, m.id));
    if (m.recovery) this.recovery.set(m.recovery, m.id);
  }
  unindex(m) {
    m.devices.forEach(d => this.tokens.delete(d.hash)); m.invites.forEach(i => this.invites.delete(i.hash));
    if (m.recovery) this.recovery.delete(m.recovery);
  }
  dirOf(hid) { if (!/^h[0-9a-f]{32}$/.test(hid)) throw new Fail(500, 'bad_id'); return path.join(this.root, hid); }
  // meta වෙනසක්: පිටපතක හදලා, disk එකට ලිව්වාට පස්සේ විතරයි මතකයේ මාරු වෙන්නේ
  editMeta(hid, fn) {
    const old = this.metas.get(hid); if (!old) throw new Fail(404, 'no_household');
    const m = JSON.parse(JSON.stringify(old)); const out = fn(m);
    writeAtomic(path.join(this.dirOf(hid), 'meta.json'), JSON.stringify(m));
    this.unindex(old); this.index(m);
    return out;
  }

  newDevice(m, who, role) {
    const token = 'gb1_' + crypto.randomBytes(32).toString('base64url');
    const d = { id: 'd' + crypto.randomBytes(8).toString('hex'), hash: this.mac('token', token), name: name(who, 30) || 'සාමාජිකයෙක්', role, created: this.now(), seen: this.now() };
    m.devices.push(d);
    return { token, d };
  }

  authenticate(token) {
    if (typeof token !== 'string' || !/^gb1_[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const t = this.tokens.get(this.mac('token', token)); if (!t) { if (this.corrupt.length) throw new Fail(503, 'degraded'); return null; }
    const m = this.metas.get(t.hid), d = m && m.devices.find(x => x.id === t.did);
    if (!d) return null;
    if (this.now() - (d.seen || 0) > DAY) { try { this.editMeta(m.id, x => { const y = x.devices.find(z => z.id === d.id); if (y) y.seen = this.now(); }); } catch (e) { /* වැදගත් නැහැ */ } }
    return { hid: t.hid, did: t.did, role: d.role, name: d.name };
  }

  // නෙට් කැඩිලා උත්තරය නොලැබුණොත් එකම nonce එකෙන් ආයේ ඉල්ලුවාම: අලුත් ගෙයක්/සාමාජිකයෙක් හැදෙන්නේ නැහැ, token එක විතරක් අලුත් වෙනවා
  replay(kind, nonce) {
    if (typeof nonce !== 'string' || !/^[A-Za-z0-9_-]{20,80}$/.test(nonce)) throw new Fail(400, 'bad_nonce');
    const k = this.mac('nonce', kind + ':' + nonce);
    for (const [key, v] of this.nonces) if (this.now() - v.t > LIMITS.nonceMs) this.nonces.delete(key);
    return { k, hit: this.nonces.get(k) || null };
  }
  reissue(hit) {
    const token = 'gb1_' + crypto.randomBytes(32).toString('base64url');
    this.editMeta(hit.hid, m => { const d = m.devices.find(x => x.id === hit.did); if (!d) throw new Fail(410, 'expired'); d.hash = this.mac('token', token); });
    return token;
  }

  create({ homeName, who, starter, nonce, state, migrated }) {
    const r = nonce ? this.replay('create', nonce) : null;
    if (r && r.hit) {
      const token = this.reissue(r.hit), rec = this.newRecovery(r.hit.hid);
      return Object.assign({ token, recoveryCode: rec }, this.session(r.hit));
    }
    if (this.metas.size >= this.maxHouseholds) throw new Fail(503, 'full');
    const hn = name(homeName, 40); if (!hn) throw new Fail(400, 'home_name');
    const hid = 'h' + crypto.randomBytes(16).toString('hex');
    const m = { v: 1, id: hid, name: hn, created: this.now(), migrated: !!migrated, devices: [], invites: [], recovery: '' };
    const { token, d } = this.newDevice(m, who, 'owner');
    const recoveryCode = randomCode(20); m.recovery = this.mac('recovery', recoveryCode);
    const st = state || starterState(starter, this.today());
    // තාවකාලික folder එකක සම්පූර්ණයෙන්ම හදලා අන්තිමට rename — බාගෙට හැදුණු ගෙවල් නැහැ
    const tmp = path.join(this.root, '.new-' + hid); fs.mkdirSync(path.join(tmp, 'backups'), { recursive: true, mode: 0o700 });
    try {
      writeAtomic(path.join(tmp, 'state.json'), JSON.stringify(st)); writeAtomic(path.join(tmp, 'meta.json'), JSON.stringify(m));
      fs.renameSync(tmp, this.dirOf(hid));
    } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
    this.index(m); this.states.set(hid, { s: st, t: this.now() });
    if (r) this.nonces.set(r.k, { t: this.now(), hid, did: d.id });
    return Object.assign({ token, recoveryCode }, this.session({ hid, did: d.id }));
  }
  session({ hid, did }) {
    const m = this.metas.get(hid), d = m.devices.find(x => x.id === did);
    return { householdId: hid, homeName: m.name, deviceId: did, role: d.role, name: d.name, migrated: !!m.migrated };
  }
  newRecovery(hid) { const c = randomCode(20); this.editMeta(hid, m => { m.recovery = this.mac('recovery', c); }); return c; }

  invite(hid, did) {
    const code = randomCode(12), exp = this.now() + LIMITS.inviteMs;
    this.editMeta(hid, m => {
      m.invites = m.invites.filter(i => i.exp > this.now());
      if (m.invites.length >= LIMITS.invites) throw new Fail(409, 'too_many_invites');
      if (m.devices.length >= LIMITS.devices) throw new Fail(409, 'home_full');
      m.invites.push({ id: 'i' + crypto.randomBytes(6).toString('hex'), hash: this.mac('invite', code), exp, by: did });
    });
    return { code, expires: exp };
  }
  cancelInvites(hid) { this.editMeta(hid, m => { m.invites = []; }); }
  findInvite(code) {
    const h = this.mac('invite', normCode(code)), hid = this.invites.get(h), m = hid && this.metas.get(hid);
    const inv = m && m.invites.find(i => i.hash === h);
    if (!inv || inv.exp <= this.now()) throw new Fail(404, 'bad_code');
    return { m, h };
  }
  preview(code) { const { m } = this.findInvite(code); return { homeName: m.name, members: m.devices.length }; }
  join({ code, who, nonce }) {
    const r = this.replay('join:' + normCode(code), nonce);
    if (r.hit) return Object.assign({ token: this.reissue(r.hit) }, this.session(r.hit));
    const { m: cur, h } = this.findInvite(code);
    const out = this.editMeta(cur.id, m => {
      if (m.devices.length >= LIMITS.devices) throw new Fail(409, 'home_full');
      m.invites = m.invites.filter(i => i.hash !== h); // එක පාරයි
      return this.newDevice(m, who, 'member');
    });
    this.nonces.set(r.k, { t: this.now(), hid: cur.id, did: out.d.id });
    return Object.assign({ token: out.token }, this.session({ hid: cur.id, did: out.d.id }));
  }
  recover({ code, who, nonce }) {
    const c = normCode(code), r = this.replay('recover:' + c, nonce);
    if (r.hit) { const token = this.reissue(r.hit); return Object.assign({ token, recoveryCode: this.newRecovery(r.hit.hid) }, this.session(r.hit)); }
    const hid = this.recovery.get(this.mac('recovery', c)); if (!hid) throw new Fail(404, 'bad_code');
    const next = randomCode(20);
    const out = this.editMeta(hid, m => {
      if (m.devices.length >= LIMITS.devices) { // පරණම ෆෝන් එක අයින් කරලා ඉඩ හදනවා — නැතිවුණු ෆෝන් වලින් ගෙදර හිරවෙන්නේ නැහැ
        m.devices.sort((a, b) => (a.seen || 0) - (b.seen || 0)); m.devices.shift();
      }
      m.recovery = this.mac('recovery', next);
      return this.newDevice(m, who, 'owner');
    });
    this.nonces.set(r.k, { t: this.now(), hid, did: out.d.id });
    return Object.assign({ token: out.token, recoveryCode: next }, this.session({ hid, did: out.d.id }));
  }

  info(a) {
    const m = this.metas.get(a.hid);
    return Object.assign(this.session(a), { members: m.devices.map(d => ({ id: d.id, name: d.name, role: d.role, me: d.id === a.did, seen: d.seen })), invites: a.role === 'owner' ? m.invites.filter(i => i.exp > this.now()).length : undefined });
  }
  rename(a, { homeName, who }) {
    this.editMeta(a.hid, m => {
      if (homeName !== undefined) { if (a.role !== 'owner') throw new Fail(403, 'owner_only'); const n = name(homeName, 40); if (!n) throw new Fail(400, 'home_name'); m.name = n; }
      if (who !== undefined) { const n = name(who, 30); if (!n) throw new Fail(400, 'who'); m.devices.find(d => d.id === a.did).name = n; }
    });
  }
  setRole(a, id, role) {
    if (!['owner', 'member'].includes(role)) throw new Fail(400, 'role');
    this.editMeta(a.hid, m => {
      const d = m.devices.find(x => x.id === id); if (!d) throw new Fail(404, 'no_member');
      d.role = role; if (!m.devices.some(x => x.role === 'owner')) throw new Fail(409, 'last_owner');
    });
  }
  removeMember(a, id) {
    if (id === a.did) throw new Fail(400, 'use_leave');
    this.editMeta(a.hid, m => { const n = m.devices.length; m.devices = m.devices.filter(d => d.id !== id); if (m.devices.length === n) throw new Fail(404, 'no_member'); });
  }
  leave(a) {
    this.editMeta(a.hid, m => {
      if (m.devices.length === 1) throw new Fail(409, 'last_member'); // අන්තිම කෙනා නම් "ගෙදර මකන්න" ඕන
      m.devices = m.devices.filter(d => d.id !== a.did);
      if (!m.devices.some(d => d.role === 'owner')) throw new Fail(409, 'last_owner');
    });
  }
  destroy(a, confirm) {
    const m = this.metas.get(a.hid); if (name(confirm, 40) !== m.name) throw new Fail(400, 'confirm');
    const dead = path.join(this.root, '.del-' + a.hid);
    fs.renameSync(this.dirOf(a.hid), dead);
    this.unindex(m); this.metas.delete(a.hid); this.states.delete(a.hid);
    fs.rmSync(dead, { recursive: true, force: true });
  }

  // ---------- state ----------
  state(hid) {
    const c = this.states.get(hid); if (c) { c.t = this.now(); return c.s; }
    let raw; try { raw = JSON.parse(fs.readFileSync(path.join(this.dirOf(hid), 'state.json'), 'utf8')); if (!Array.isArray(raw.items)) throw new Error('shape'); }
    catch (e) { console.error('household state unreadable', hid.slice(0, 7)); throw new Fail(503, 'data_error'); } // හිස් ලිස්ට් එකකින් වහන්නේ නැහැ
    const s = core.normalize(raw, this.today());
    this.states.set(hid, { s, t: this.now() });
    return s;
  }
  // fn(copy) → changed? — disk එකට ලිව්වොත් විතරයි client එකට "හරි" කියන්නේ
  mutate(hid, fn) {
    const cur = this.state(hid), next = JSON.parse(JSON.stringify(cur));
    core.rollover(next, this.today());
    const out = fn(next);
    if (out && out.changed === false) return out;
    if (next.items.length > LIMITS.items) throw new Fail(413, 'too_many_items');
    next.version = (cur.version || 0) + 1; core.pruneLog(next, this.today());
    const text = JSON.stringify(next); if (Buffer.byteLength(text) > LIMITS.stateBytes) throw new Fail(413, 'home_too_big');
    this.backup(hid);
    writeAtomic(path.join(this.dirOf(hid), 'state.json'), text);
    this.states.set(hid, { s: next, t: this.now() });
    return out;
  }
  // දවසේ පළවෙනි වෙනසට කලින් තිබුණු එක backup වෙනවා
  backup(hid) {
    const dir = path.join(this.dirOf(hid), 'backups'), f = path.join(dir, 'state-' + this.today() + '.json');
    if (fs.existsSync(f)) return;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.copyFileSync(path.join(this.dirOf(hid), 'state.json'), f);
    const all = fs.readdirSync(dir).filter(n => /^state-/.test(n)).sort(); all.slice(0, Math.max(0, all.length - LIMITS.backups)).forEach(n => fs.unlinkSync(path.join(dir, n)));
  }
  importState(hid, raw) {
    const { state, report } = prepareImport(raw, this.today());
    const dir = path.join(this.dirOf(hid), 'backups'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.copyFileSync(path.join(this.dirOf(hid), 'state.json'), path.join(dir, 'before-import-' + String(this.now()).padStart(15, '0') + '.json'));
    const all = fs.readdirSync(dir).filter(n => /^before-import-/.test(n)).sort(); all.slice(0, Math.max(0, all.length - LIMITS.importBackups)).forEach(n => fs.unlinkSync(path.join(dir, n)));
    this.mutate(hid, s => {
      const seen = s.seenOps; Object.keys(s).forEach(k => delete s[k]); Object.assign(s, state);
      s.seenOps = Array.from(new Set(seen.concat(state.seenOps))).slice(-2000); core.rollover(s, this.today());
      return { changed: true };
    });
    return report;
  }
  evict(ms) { for (const [k, v] of this.states) if (this.now() - v.t > ms) this.states.delete(k); }
}

// එකම DATA_DIR එකට server දෙකක් එකවර ලියන්නේ නැති වෙන්න (deploy එකක් අතරේ)
class Lock {
  constructor(dir, stale) { this.f = path.join(dir, '.lock'); this.id = crypto.randomBytes(8).toString('hex'); this.stale = stale || 20000; }
  read() { try { return JSON.parse(fs.readFileSync(this.f, 'utf8')); } catch (e) { return fs.existsSync(this.f) ? { id: '?', t: fs.statSync(this.f).mtimeMs } : null; } }
  acquire() {
    const cur = this.read();
    if (cur && cur.id !== this.id) { if (Date.now() - cur.t < this.stale) return false; try { fs.unlinkSync(this.f); } catch (e) { return false; } }
    try { fs.writeFileSync(this.f, JSON.stringify({ id: this.id, t: Date.now() }), { flag: cur && cur.id === this.id ? 'w' : 'wx', mode: 0o600 }); } catch (e) { return false; }
    return true;
  }
  beat() { const c = this.read(); if (!c || c.id !== this.id) return false; fs.writeFileSync(this.f, JSON.stringify({ id: this.id, t: Date.now() })); return true; }
  release() { const c = this.read(); if (c && c.id === this.id) try { fs.unlinkSync(this.f); } catch (e) { /* */ } }
}

module.exports = { Store, Lock, Fail, LIMITS, safeJson, prepareImport, normCode, writeAtomic, name };
