package lk.gedabaduapp;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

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
            if (c.getResponseCode() != 200) return null;
            InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096]; int n; while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            return token.equals(p.getString("key", "")) ? out.toString(StandardCharsets.UTF_8.name()) : null;
        } finally { c.disconnect(); }
    }
}
