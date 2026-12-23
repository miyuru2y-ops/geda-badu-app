# Emulator test (local QA විතරයි)

RC2 `server.js` 127.0.0.1 එකේ දුවනවා; emulator එකේ `https://rc2.test` ඒකට යනවා. ඇත්ත server එකක්, ගිණුමක් නැහැ. Root කරන්න පුළුවන් emulator එකක් විතරයි (ඇත්ත ෆෝන් එකක දුවවන්න එපා: app එක uninstall කරනවා).

1. Throwaway CA එකක් සහ `rc2.test` cert එකක් හදන්න (`ca.pem` → `<subject_hash_old>.0`, `s.pem`, `s.key`) එක folder එකක.
2. `gradle assembleDebug -PgedaServerUrl=https://rc2.test` (RC1 source එකෙනුත් එකක්, update test එකට).
3. `ADB=adb TLS=<folder> APK=<rc2.apk> APK_RC1=<rc1.apk> node device-rc2.js`
