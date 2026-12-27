package app.quickthoughts;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.util.Log;
import java.time.*;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.json.*;

/** The three notifications: the morning brief, sign-ups that close tomorrow, and an evening nudge to write. Each is off until the person turns it on. */
public final class Alerts extends BroadcastReceiver {
  private static final String[] ALL = {"brief", "closing", "nudge"}, NAMES = {"Morning brief", "Registration deadlines", "Evening nudge to write"};

  private static PendingIntent alarm(Context c, String what) {
    return PendingIntent.getBroadcast(c, 0, new Intent(c, Alerts.class).setData(Uri.parse("qt://alert/" + what)), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }
  /** Sets the next time of each one, to the minute where Android allows it. Else it may come up to an hour late. */
  static void set(Context c) {
    AlarmManager m = c.getSystemService(AlarmManager.class);
    boolean exact = Build.VERSION.SDK_INT < 31 || m.canScheduleExactAlarms();
    for (String what : ALL) {
      String at = Core.get(c).alert(what);
      if (at.isEmpty()) { m.cancel(alarm(c, what)); continue; }
      long then = next(at, ZonedDateTime.now());
      if (exact) m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, then, alarm(c, what)); else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, then, alarm(c, what));
    }
  }
  static long next(String at, ZonedDateTime now) {
    ZonedDateTime t = now.toLocalDate().atTime(LocalTime.parse(at)).atZone(now.getZone());
    return (t.isAfter(now) ? t : now.toLocalDate().plusDays(1).atTime(LocalTime.parse(at)).atZone(now.getZone())).toInstant().toEpochMilli();
  }
  static boolean allowed(Context c) {
    return (Build.VERSION.SDK_INT < 33 || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) && c.getSystemService(NotificationManager.class).areNotificationsEnabled();
  }

  @Override public void onReceive(Context c, Intent i) {
    // After a restart, an update or a new time zone, Android has forgotten the times or they are wrong.
    if (i.getData() == null || !"alert".equals(i.getData().getHost())) { set(c); return; }
    String what = i.getData().getLastPathSegment();
    PendingResult hold = goAsync();
    new Thread(() -> {
      try {
        Core core = Core.get(c);
        // The latest from Notion, or from the Mac's file, if it answers soon enough; Android allows a few seconds.
        Runnable read = what.equals("nudge") ? core::look : core::refresh;
        try { Core.WORK.submit(read).get(8, TimeUnit.SECONDS); } catch (Exception e) { Log.w("QuickThoughts", e); }
        show(c, core, what);
        set(c);
      } finally { hold.finish(); }
    }).start();
  }

  private static void show(Context c, Core core, String what) {
    if (core.alert(what).isEmpty()) return;
    switch (what) {
      case "brief" -> { String[] t = Brief.opening(core.brief().optJSONArray("paras")); if (!t[0].isEmpty()) say(c, 0, 0, t[0], t[1], MainActivity.open(c, "today")); }
      case "closing" -> { List<JSONObject> l = core.closing(); for (int k = 0; k < l.size(); k++) say(c, 1, k, "Sign-up for " + l.get(k).optString("name") + " closes tomorrow", "Tap to open the event.", MainActivity.open(c, "event-" + l.get(k).optString("id"))); }
      default -> { if (core.quiet()) say(c, 2, 0, "Nothing written today", "Tap to write or speak.", MainActivity.open(c, "write")); }
    }
  }
  private static void say(Context c, int kind, int n, String title, String text, PendingIntent tap) {
    if (!allowed(c)) return;
    NotificationManager m = c.getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel(ALL[kind], NAMES[kind], NotificationManager.IMPORTANCE_DEFAULT));
    m.notify(kind * 100 + n, new Notification.Builder(c, ALL[kind]).setSmallIcon(R.drawable.icon_note).setColor(c.getColor(R.color.icon_bg)).setContentTitle(title).setContentText(text)
        .setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(tap).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).build());
  }
}
