package lk.gedabaduapp;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;

import androidx.core.content.FileProvider;

import java.io.File;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import java.util.Locale;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.widget.Toast;

import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanner;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;

/** ගෙදර බඩු (public) — වෙබ් app එක APK එක ඇතුළෙන්, දත්ත විතරක් HTTPS API එකෙන්. */
public class MainActivity extends Activity {
    static final String SERVER = Net.ORIGIN;
    private WebView webView;
    private ValueCallback<Uri[]> fileCallback;
    static final int REQ_FILE = 11, REQ_VOICE = 12, REQ_CAMERA = 13;
    private Uri cameraUri;
    private TextToSpeech tts;
    private boolean ttsReady = false, ttsWarned = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#f2f5f2"));
        // Android 15+ edge-to-edge: status bar / navigation bar / keyboard එකට යට නොවෙන්න ඉඩ තියනවා
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#f2f5f2"));
        root.addView(webView, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 30) root.setOnApplyWindowInsetsListener((v, in) -> {
            android.graphics.Insets b = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(b.left, b.top, b.right, b.bottom);
            return WindowInsets.CONSUMED;
        });
        else root.setFitsSystemWindows(true);
        setContentView(root);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new Bridge(), "GedaNative");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith(SERVER)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) { }
                return true;
            }

            // UI files හැම වෙලාවෙම APK එක ඇතුළෙන් (offline වුණත් එකම origin → එකම දත්ත). /api/ විතරයි නෙට් එකට යන්නේ.
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (!u.toString().startsWith(SERVER)) return null;
                String path = u.getPath() == null ? "/" : u.getPath();
                if (path.startsWith("/api/")) return null;
                String f = path.equals("/") ? "index.html" : path.substring(1);
                String mime = f.endsWith(".html") ? "text/html" : f.endsWith(".js") ? "text/javascript" : f.endsWith(".json") ? "application/json" : f.endsWith(".png") ? "image/png" : "application/octet-stream";
                Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-store"); h.put("X-Content-Type-Options", "nosniff");
                try { return new WebResourceResponse(mime, "UTF-8", 200, "OK", h, getAssets().open(f)); }
                catch (Exception e) { return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0])); }
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            // බිල් photo එක ගන්න (input type=file)
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                // <input capture> නම් කෙලින්ම camera එක, නැත්නම් gallery / files
                if (params.isCaptureEnabled() && startCamera()) return true;
                try { startActivityForResult(params.createIntent(), REQ_FILE); }
                catch (Exception e) { fileCallback = null; return false; }
                return true;
            }
        });

        if (savedInstanceState != null) webView.restoreState(savedInstanceState);
        else webView.loadUrl(SERVER);

        // Android 13+ — notifications වලට අවසර ඉල්ලනවා
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7);
        }
        AlertScheduler.schedule(this);
        DoseScheduler.scheduleAll(this);
    }

    /** Camera app එක අරිනවා — photo එක app එකේ cache එකේ (gallery එකට යන්නේ නැහැ) */
    private boolean startCamera() {
        try {
            File dir = new File(getCacheDir(), "photos");
            if (!dir.exists()) dir.mkdirs();
            File[] old = dir.listFiles();   // පරණ photo අයින් (දවසකට වඩා පරණ)
            if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 86400000L) f.delete();
            File f = new File(dir, "p" + System.currentTimeMillis() + ".jpg");
            cameraUri = FileProvider.getUriForFile(this, getPackageName() + ".files", f);
            Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(MediaStore.EXTRA_OUTPUT, cameraUri)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(i, REQ_CAMERA);
            return true;
        } catch (Exception e) { cameraUri = null; return false; }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_CAMERA && fileCallback != null) {
            fileCallback.onReceiveValue(resultCode == RESULT_OK && cameraUri != null ? new Uri[]{cameraUri} : null);
            fileCallback = null;
        } else if (requestCode == REQ_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            fileCallback = null;
        } else if (requestCode == REQ_VOICE && resultCode == RESULT_OK && data != null) {
            ArrayList<String> r = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (r != null && !r.isEmpty()) webView.evaluateJavascript("window.gedaOnVoice && window.gedaOnVoice(" + JSONObject.quote(r.get(0)) + ")", null);
        }
    }

    /** web app එකට පේන native functions: window.GedaNative.* */
    class Bridge {
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }

        @JavascriptInterface public void setConfig(String key, String name) {
            getSharedPreferences(AlertScheduler.PREFS, Context.MODE_PRIVATE).edit()
                .putString("key", key == null ? "" : key).putString("name", name == null ? "" : name).apply();
        }

        /** නොයැවූ වෙනස්කම්: commit() = disk එකට ලිව්වට පස්සේ විතරයි ආපහු යන්නේ (process එක මැරුණත් තියෙනවා). clearAll() එකෙන් මැකෙනවා */
        @JavascriptInterface public boolean keepQueue(String hid, String json) {
            return getSharedPreferences(AlertScheduler.PREFS, Context.MODE_PRIVATE).edit().putString("queue:" + hid, json).commit();
        }

        @JavascriptInterface public String keptQueue(String hid) {
            return getSharedPreferences(AlertScheduler.PREFS, Context.MODE_PRIVATE).getString("queue:" + hid, "[]");
        }

        /** දැන් ඉන්න ගෙදර ("" = අයින් වුණා). නැත්නම් null */
        @JavascriptInterface public boolean keepSession(String json) {
            return getSharedPreferences(AlertScheduler.PREFS, Context.MODE_PRIVATE).edit().putString("session", json).commit();
        }

        @JavascriptInterface public String keptSession() {
            return getSharedPreferences(AlertScheduler.PREFS, Context.MODE_PRIVATE).getString("session", null);
        }

        @JavascriptInterface public String notifStatus() {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            boolean on = nm != null && nm.areNotificationsEnabled();
 return on ? "✅ ON — උදේ 8ට, හවස 6ට, බෙහෙත් වෙලාවට" : "⛔ OFF — ෆෝන් Settings → Apps → ගෙදර බඩු → Notifications";
        }

        @JavascriptInterface public void scan() { runOnUiThread(MainActivity.this::startScan); }

        @JavascriptInterface public boolean hasFileChooser() { return true; }

        @JavascriptInterface public void listen() { runOnUiThread(MainActivity.this::startVoice); }

        @JavascriptInterface public void setDoses(String json) {
            getSharedPreferences(AlertScheduler.PREFS, Context.MODE_PRIVATE).edit().putString("doses", json == null ? "[]" : json).apply();
            DoseScheduler.scheduleAll(MainActivity.this);
        }

        @JavascriptInterface public void refreshWidget() { GedaWidget.refresh(MainActivity.this); }

        @JavascriptInterface public void speak(String text) { runOnUiThread(() -> say(text)); }

        /** build එකේදී server එකක් දුන්නද */
        @JavascriptInterface public boolean configured() { return Net.CONFIGURED; }

        /** ගෙදරින් අයින් වුණාම: token, alarm, widget, photo ඔක්කොම */
        @JavascriptInterface public void clearAll() { wipe("", false); }

        /** අයින් වෙන්න තීරණය කළා, server එක තාම දන්නේ නැහැ: නොයැවූ queue එක හැර ඔක්කොම මකනවා */
        @JavascriptInterface public boolean hideHome(String session) { return wipe(session, true); }

        private boolean wipe(String session, boolean keepQueue) {
            android.content.SharedPreferences p = getSharedPreferences(AlertScheduler.PREFS, Context.MODE_PRIVATE);
            android.content.SharedPreferences.Editor e = p.edit().clear().putString("session", session); // මැකීම සහ සලකුණ එකම ලිවීමකින්
            if (keepQueue) for (Map.Entry<String, ?> x : p.getAll().entrySet()) if (x.getKey().startsWith("queue:")) e.putString(x.getKey(), (String) x.getValue());
            boolean ok = e.commit();
            DoseScheduler.scheduleAll(MainActivity.this);
            GedaWidget.refresh(MainActivity.this);
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE); if (nm != null) nm.cancelAll();
            File[] old = new File(getCacheDir(), "photos").listFiles(); if (old != null) for (File f : old) f.delete();
            return ok;
        }
    }

    private void startScan() {
        GmsBarcodeScanner scanner = GmsBarcodeScanning.getClient(this);
        scanner.startScan()
            .addOnSuccessListener(barcode -> {
                String raw = barcode.getRawValue();
                if (raw != null) webView.evaluateJavascript("window.gedaOnScan && window.gedaOnScan(" + JSONObject.quote(raw) + ")", null);
            })
            .addOnFailureListener(e -> Toast.makeText(this, "Scan කරන්න බැරි වුණා — Google Play services update කරලා ආයේ බලන්න", Toast.LENGTH_LONG).show());
    }

    /** 🗣️ සිංහලෙන් කියනවා (Google TTS එකේ සිංහල කටහඬ) */
    private void say(String text) {
        if (text == null || text.trim().isEmpty()) return;
        if (tts == null) {
            tts = new TextToSpeech(this, status -> {
                if (status != TextToSpeech.SUCCESS) return;
                int r = tts.setLanguage(new Locale("si", "LK"));
                ttsReady = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED;
                if (!ttsReady && !ttsWarned) {
                    ttsWarned = true;
                    Toast.makeText(this, "සිංහල කටහඬ නැහැ — Settings → Text-to-speech → Google → සිංහල install කරන්න", Toast.LENGTH_LONG).show();
                }
                if (ttsReady) tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "geda");
            });
            return;
        }
        if (ttsReady) tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "geda");
    }

    @Override protected void onDestroy() { if (tts != null) tts.shutdown(); super.onDestroy(); }

    private void startVoice() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "si-LK")
            .putExtra(RecognizerIntent.EXTRA_PROMPT, "කතා කරන්න — උදා: හාල් කිලෝ පහක් ගත්තා");
        try { startActivityForResult(i, REQ_VOICE); }
        catch (Exception e) { Toast.makeText(this, "මේ ෆෝන් එකේ voice typing නැහැ — Google app එක install කරන්න", Toast.LENGTH_LONG).show(); }
    }

    @Override protected void onResume() { super.onResume(); if (webView != null) webView.onResume(); }
    @Override protected void onPause() { if (webView != null) webView.onPause(); super.onPause(); }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
}
