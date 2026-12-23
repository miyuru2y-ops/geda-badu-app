#!/usr/bin/env node
// පරණ එක-ගෙදර දත්ත (state.json හෝ app එකේ Backup) → public version එකේ එක ගෙදරකට.
//
//   node tools/migrate-legacy.js --from <state.json පිටපත> --home "අපේ ගෙදර" --owner "නම"            ← බලනවා විතරයි (කිසිම දෙයක් ලියන්නේ නැහැ)
//   APP_SECRET=… DATA_DIR=… node tools/migrate-legacy.js --from … --home … --owner … --apply
//
// ආරක්ෂාව: මූලාශ්‍ර file එක කවදාවත් වෙනස් කරන්නේ නැහැ; server එක දුවනවා නම් නවතිනවා; එකම file එක දෙපාරක් දාන්නේ නැහැ;
// බඩුවක් හරි නැති වෙනවා නම් නවතිනවා; ලිව්වාට පස්සේ ආයේ කියවලා ගණන් / ප්‍රමාණ / වියදම් සසඳනවා.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const core = require('../public/core.js');
const { Store, Lock, prepareImport, writeAtomic } = require('../lib/store.js');
const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? '' : process.argv[i + 1] || ''; };
const die = m => { console.error('✋ ' + m); process.exit(1); };
const sum = (st, f) => core.r2(st.items.reduce((a, i) => a + i[f], 0));
const spend = o => core.r2(Object.values(o || {}).reduce((a, b) => a + Number(b || 0), 0));

const from = arg('from'), home = arg('home'), owner = arg('owner'), apply = process.argv.includes('--apply');
if (!from || !home || !owner) die('--from, --home, --owner ඕන');
let text, raw; try { text = fs.readFileSync(from, 'utf8'); raw = JSON.parse(text); } catch (e) { die('මූලාශ්‍රය කියවන්න බැහැ'); }
const digest = crypto.createHash('sha256').update(text).digest('hex'), today = core.localDate();
let prep; try { prep = prepareImport(raw, today); } catch (e) { die('මේක වලංගු දත්ත file එකක් නෙවෙයි (' + (e.code || e.message) + ')'); }
const { state, report } = prep;
console.log(JSON.stringify({ sha256: digest.slice(0, 16), ...report, qtyTotal: sum(state, 'qty'), spendTotal: spend(state.spend) }, null, 1));
if (report.dropped || report.duplicates) die('බඩු ' + report.dropped + 'ක් නැති වෙනවා / duplicate ' + report.duplicates + ' — මූලාශ්‍රය හදලා ආයේ උත්සාහ කරන්න');
const rawSpend = spend(raw.spend); if (rawSpend !== spend(state.spend)) die('වියදම් එකතුව ගැලපෙන්නේ නැහැ');
if (!apply) { console.log('👀 බැලුවා විතරයි. ලියන්න --apply දාන්න.'); process.exit(0); }

const dir = process.env.DATA_DIR || '', secret = (process.env.APP_SECRET || '').trim();
if (!dir) die('DATA_DIR ඕන'); if (secret.length < 32) die('APP_SECRET ඕන (32+)');
fs.mkdirSync(dir, { recursive: true });
const lock = new Lock(dir); if (!lock.acquire()) die('Server එක දුවනවා — මුලින් නවත්තන්න');
process.on('exit', () => lock.release());
const mark = path.join(dir, 'legacy-migrated.json'); let done = [];
if (fs.existsSync(mark)) done = JSON.parse(fs.readFileSync(mark, 'utf8')).runs || [];
if (done.some(d => d.sha256 === digest)) die('මේ file එක දැනටමත් මාරු කරලා');
try {
  const store = new Store({ dir, secret, today: () => today }).open();
  fs.mkdirSync(path.join(dir, 'legacy-backup'), { recursive: true, mode: 0o700 });
  const copy = path.join(dir, 'legacy-backup', digest.slice(0, 16) + '.json'); writeAtomic(copy, text);
  const s = store.create({ homeName: home, who: owner, state, migrated: true });
  const back = JSON.parse(fs.readFileSync(path.join(store.dirOf(s.householdId), 'state.json'), 'utf8'));
  const same = back.items.length === report.itemsOut && sum(back, 'qty') === sum(state, 'qty') && spend(back.spend) === rawSpend && JSON.stringify(back.seenOps) === JSON.stringify(state.seenOps);
  if (!same) { store.destroy({ hid: s.householdId, did: s.deviceId }, home); die('පරීක්ෂාව අසාර්ථකයි — ආපහු හැරෙව්වා'); }
  writeAtomic(mark, JSON.stringify({ runs: done.concat({ sha256: digest, at: new Date().toISOString(), household: s.householdId }) }));
  // තාවකාලික owner device එක තියාගන්නේ නැහැ — ප්‍රතිසාධන කෝඩ් එකෙන් පළවෙනි ෆෝන් එක owner වෙනවා
  store.editMeta(s.householdId, m => { m.devices = []; });
  console.log('✅ මාරු කළා සහ සැසඳුවා. පළවෙනි ෆෝන් එකේ “ප්‍රතිසාධන කෝඩ් එක” තෝරලා මේක දාන්න (එක පාරයි පෙන්නන්නේ):\n' + s.recoveryCode.replace(/(.{4})(?=.)/g, '$1-'));
} catch (e) { die('අසාර්ථකයි: ' + (e.code || e.message)); }
