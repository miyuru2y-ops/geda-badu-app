package lk.gedabaduapp;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

/** Play Store version එක: update එන්නේ Play එකෙන් විතරයි (Google නීතිය). බොත්තම එබුවොත් Play පිටුව අරිනවා. */
public class UpdateChecker {
    static final boolean SELF_UPDATE = false;

    static void check(Activity act) { }

    static void notifyIfNew(Context ctx) { }

    static void check(Activity act, boolean force) {
        if (!force) return;
        try { act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + act.getPackageName()))); }
        catch (Exception e) {
            try { act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + act.getPackageName()))); } catch (Exception ignored) { }
        }
    }
}
