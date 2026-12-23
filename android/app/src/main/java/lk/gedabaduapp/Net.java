package lk.gedabaduapp;

import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/** Background ඉල්ලීම් (notification, widget): server එකක් සහ සාමාජික token එකක් දෙකම නැත්නම් කිසිම දෙයක් යවන්නේ නැහැ. */
class Net {
    static final boolean CONFIGURED = BuildConfig.SERVER_URL.startsWith("https://");
    /** Bundle කරපු වෙබ් app එකේ origin එක. Server එකක් නැත්නම් කවදාවත් resolve නොවෙන .invalid එකක්. */
    static final String ORIGIN = (CONFIGURED ? BuildConfig.SERVER_URL : "https://unconfigured.invalid") + "/";

    /** @return body, නැත්නම් null (server නැහැ / token නැහැ / 200 නෙවෙයි / අතරේ ගෙදර මාරු වුණා) */
    static String get(Context ctx, String path) throws Exception {
        SharedPreferences p = ctx.getSharedPreferences(AlertScheduler.PREFS, Context.MODE_PRIVATE);
        String token = p.getString("key", "");
        if (!CONFIGURED || token.isEmpty()) return null;
        HttpURLConnection c = (HttpURLConnection) new URL(ORIGIN + path).openConnection();
        c.setInstanceFollowRedirects(false);   // token එක වෙන තැනකට යන්නේ නැහැ
        c.setConnectTimeout(10000); c.setReadTimeout(10000);
        c.setRequestProperty("Authorization", "Bearer " + token);
        try {
            int code = c.getResponseCode();
            if (code != 200 && code != 401) return null;
            InputStream in = code == 200 ? c.getInputStream() : c.getErrorStream(); if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096]; int n; while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            String body = out.toString(StandardCharsets.UTF_8.name());
            if (!token.equals(p.getString("key", ""))) return null;
            if (code == 401) { gone(ctx, p, body); return null; }
            return body;
        } finally { c.disconnect(); }
    }

    /** App එක වහලා තියෙද්දී ගෙදර මැකුවා / මේ ෆෝන් එක අයින් කළා: widget, notification, alarm වහාම හිස්. නොයැවූ වෙනස්කම් තියාගන්නවා — මකන්නේ user විතරයි. */
    private static void gone(Context ctx, SharedPreferences p, String body) {
        try {
            if (!"auth".equals(new JSONObject(body).optString("error"))) return; // Wi-Fi login පිටුවක් / proxy එකක්
            String s = p.getString("session", null);
            wipe(ctx, s == null || s.isEmpty() ? s : new JSONObject(s).put("leaving", "gone").toString(), true);
        } catch (Exception ignored) { }
    }

    /** ගෙදර දත්ත මකනවා. Session සලකුණ, මැකීම දෙකම එකම ලිවීමකින් (commit). */
    static boolean wipe(Context ctx, String session, boolean keepQueue) {
        SharedPreferences p = ctx.getSharedPreferences(AlertScheduler.PREFS, Context.MODE_PRIVATE);
        SharedPreferences.Editor e = p.edit().clear();
        if (session != null) e.putString("session", session);
        if (keepQueue) for (Map.Entry<String, ?> x : p.getAll().entrySet()) if (x.getKey().startsWith("queue:")) e.putString(x.getKey(), (String) x.getValue());
        boolean ok = e.commit();
        DoseScheduler.scheduleAll(ctx);
        GedaWidget.refresh(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE); if (nm != null) nm.cancelAll();
        return ok;
    }
}
