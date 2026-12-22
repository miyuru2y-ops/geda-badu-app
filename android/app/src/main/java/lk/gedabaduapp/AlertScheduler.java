package lk.gedabaduapp;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

import java.util.Calendar;
import java.util.TimeZone;

/** දවසට දෙපාරක් (උදේ 8, හවස 6 — ලංකාවේ වෙලාවට) server එකෙන් alerts බලන්න alarm එක. */
public class AlertScheduler {
    static final String PREFS = "geda";

    static void schedule(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, AlertReceiver.class).setAction(AlertReceiver.ACTION_CHECK);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("Asia/Colombo"));
        int h = c.get(Calendar.HOUR_OF_DAY);
        int next = h < 8 ? 8 : (h < 18 ? 18 : 8 + 24);
        c.set(Calendar.HOUR_OF_DAY, 0); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
        c.add(Calendar.HOUR_OF_DAY, next);
        am.setInexactRepeating(AlarmManager.RTC_WAKEUP, c.getTimeInMillis(), AlarmManager.INTERVAL_HALF_DAY, pi);
        scheduleUpdateCheck(ctx, am);
    }

    /** අලුත් APK update එකක් තියෙනවද — පැයෙන් පැය (app එක වහලා තිබුණත්) */
    static void scheduleUpdateCheck(Context ctx, AlarmManager am) {
        Intent i = new Intent(ctx, AlertReceiver.class).setAction(AlertReceiver.ACTION_UPDATE);
        if (!UpdateChecker.SELF_UPDATE) {   // Play version — පරණ alarm එකක් තිබුණොත් නවත්තනවා
            PendingIntent old = PendingIntent.getBroadcast(ctx, 2, i, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (old != null) { am.cancel(old); old.cancel(); }
            return;
        }
        // දැනටමත් දාලා නම් ආයේ දාන්නේ නැහැ (app එක අරින හැම පාරම පැය ගණන මුල ඉඳන් පටන් ගන්න එක නවත්තනවා)
        if (PendingIntent.getBroadcast(ctx, 2, i, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE) != null) return;
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 2, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        long every = AlarmManager.INTERVAL_HOUR;   // පැයෙන් පැය
        am.setInexactRepeating(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + every, every, pi);
    }
}
