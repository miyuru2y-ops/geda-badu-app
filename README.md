# ගෙදර බඩු — public version (4.0.0-rc.2)

පවුල් ගොඩකට එක server එකක්; හැම ගෙදරකම දත්ත වෙන වෙනම. මූලාශ්‍රය: `main` `0cc978e` (v3.6 / web v22). මේක release candidate එකක් — publish කරලා නැහැ.

## වැඩ කරන විදිහ
- `server.js` + `lib/store.js` — npm packages නැහැ. ගෙදරකට folder එකක්: `DATA_DIR/households/<id>/`.
- ෆෝන් එකකට token එකක් (server එකේ HMAC එක විතරයි). ගෙදර තෝරන්නේ token එකෙන්; client එවන id එකකින් කවදාවත් නෙවෙයි.
- ආරාධනා කෝඩ්: අකුරු 12, පැය 24, එක පාරයි. ප්‍රතිසාධන කෝඩ්: අකුරු 20, පාවිච්චි කළාම මාරු වෙනවා.
- 👑 ප්‍රධානියා: ආරාධනා, අයින් කිරීම, backup දැමීම, ගෙදර මැකීම. සාමාජික: ලිස්ට් එකේ හැම දෙයක්ම.
- වෙනස්කම් "ops" විදිහට; offline queue ගෙදරකට වෙනම; uid එකෙන් දෙගුණ වීම නවත්තනවා. APK එකේ queue එකයි session එකයි SharedPreferences එකේත් (`commit()`), localStorage එක disk එකට යන්න කලින් process එක මැරුණත් නැති නොවෙන්න.
- APK එකේ වෙබ් UI එක ඇතුළේම. `/api/` විතරයි නෙට් එකට.

## Server එක
| Variable | |
|---|---|
| `APP_SECRET` | අනිවාර්යයි, 32+ (`openssl rand -hex 32`). නැති කරගත්තොත් කාටවත් ඇතුළු වෙන්න බැහැ — ආරක්ෂිතව තියාගන්න |
| `DATA_DIR` | අනිවාර්යයි (Docker: `/app/data`), persistent volume |
| `ALLOW_SIGNUP=1` | නැත්නම් අලුත් ගෙවල් හදන්න බැහැ |
| `TRUST_PROXY=1` | Coolify/Traefik එකක් පිටිපස්සේ නම් අනිවාර්යයි (නැත්නම් හැමෝටම එකම rate limit එක) |
| `MAX_HOUSEHOLDS`, `CREATE_PER_HOUR` | 500, 10 |
| `AI_PUBLIC_ENABLED` | default OFF. දාන්න කලින් privacy policy + Data safety වෙනස් කරන්න |

Config එකක් අඩු / වැරදි නම් හැම API එකක්ම 503; හේතුව server log එකේ. Instance එකයි දුවන්න ඕන (lock එකක් තියෙනවා).

## Tests
```
npm test                                   # server, isolation, migration
PLAYWRIGHT=<playwright path> node test/ui/ui.js            # browser: ගෙවල් / ෆෝන් කීපයක්
PLAYWRIGHT=… CHROME=… node test/ui/durable.js            # queue / logout / switch: process එක මැරුණත්
PLAYWRIGHT=… CHROME=… node test/ui/sync-regression.js    # පරක්කු / නැති වුණු උත්තර
# Android emulator: test/android/README-SI.md
```

## Build
```
cd android
gradle assembleDebug bundleRelease                                        # server නැති → "සූදානම් නැහැ"
gradle bundleRelease -PgedaServerUrl=https://… [-PgedaAppId=…]            # GEDA_KEYSTORE… env තිබුණොත් signed
```
Application id: `lk.gedabadu.home` (පවුලේ `lk.gedabaduapp` එකට උඩින් යන්නේ නැහැ). Play එකට දැම්මාට පස්සේ මේක වෙනස් කරන්න බැහැ.

## පවුලේ දත්ත මාරු කිරීම
`docs/MIGRATION-SI.md` බලන්න. පරණ `state.json` එකක් තියෙන `DATA_DIR` එකකට මේ server එක දැම්මොත් migrate කරනකම් 503.
