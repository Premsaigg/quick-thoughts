package app.quickthoughts;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import android.util.Log;
import java.time.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.json.*;

/** The notifications: the morning with the brief and the habits, the evening to log habits, sign-ups that close tomorrow, a nudge to write, and a reminder before an event. Each is off until the person turns it on. */
public final class Alerts extends BroadcastReceiver {
  private static final String[] ALL = {"brief", "habits", "closing", "nudge", "event"}, NAMES = {"Morning", "Evening, to log habits", "Registration deadlines", "Evening nudge to write", "Before an event"};

  private static final int HABITS = 100;

  private static PendingIntent alarm(Context c, String what) {
    return PendingIntent.getBroadcast(c, 0, new Intent(c, Alerts.class).setData(Uri.parse("qt://alert/" + what)), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }
  /** Sets the next time of each one, to the minute where Android allows it. Else it may come up to an hour late. */
  static void set(Context c) {
    AlarmManager m = c.getSystemService(AlarmManager.class);
    ahead(c, Core.get(c));
    for (String what : ALL) if (!what.equals("event")) {
      String at = Core.get(c).alert(what);
      if (at.isEmpty()) { m.cancel(alarm(c, what)); continue; }
      at(c, next(at, ZonedDateTime.now()), what);
    }
  }
  private static void at(Context c, long then, String what) {
    AlarmManager m = c.getSystemService(AlarmManager.class);
    if (Build.VERSION.SDK_INT < 31 || m.canScheduleExactAlarms()) m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, then, alarm(c, what)); else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, then, alarm(c, what));
  }
  /** The next reminder before an event. It is set again whenever the list of events may have changed. */
  static void ahead(Context c, Core core) { long t = core.nextAhead(System.currentTimeMillis()); if (t > 0) at(c, t, "event"); else c.getSystemService(AlarmManager.class).cancel(alarm(c, "event")); }
  static long next(String at, ZonedDateTime now) {
    ZonedDateTime t = now.toLocalDate().atTime(LocalTime.parse(at)).atZone(now.getZone());
    return (t.isAfter(now) ? t : now.toLocalDate().plusDays(1).atTime(LocalTime.parse(at)).atZone(now.getZone())).toInstant().toEpochMilli();
  }
  static boolean allowed(Context c) {
    return (Build.VERSION.SDK_INT < 33 || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) && c.getSystemService(NotificationManager.class).areNotificationsEnabled();
  }

  /** The evening one again in an hour, if that is still today. */
  private static void later(Context c) {
    c.getSystemService(NotificationManager.class).cancel(HABITS);
    ZonedDateTime then = ZonedDateTime.now().plusHours(1);
    if (!then.toLocalDate().equals(LocalDate.now())) return;
    at(c, then.toInstant().toEpochMilli(), "again");
  }
  /** While the evening one is on the screen, it says what is still left. */
  static void still(Context c, Core core) {
    for (StatusBarNotification n : c.getSystemService(NotificationManager.class).getActiveNotifications()) if (n.getId() == HABITS) habits(c, core, true);
  }
  private static void habits(Context c, Core core, boolean quiet) {
    List<JSONObject> view = core.habits(), left = Habits.today(view, true);
    String[] t = Habits.evening(view);
    if (t == null || !core.on("habits")) { c.getSystemService(NotificationManager.class).cancel(HABITS); return; }
    // Android has room for three buttons.
    List<Notification.Action> acts = new ArrayList<>();
    for (JSONObject h : left.subList(0, Math.min(2, left.size()))) acts.add(act(h.optString("name") + " done", Widgets.tap(c, "habit/" + Uri.encode(h.optString("id")) + "/done/" + LocalDate.now())));
    acts.add(act("In an hour", alarm(c, "later")));
    say(c, 1, 0, t[0], t[1], MainActivity.open(c, "habits"), acts, quiet);
  }
  private static Notification.Action act(String name, PendingIntent p) { return new Notification.Action.Builder(null, name, p).build(); }

  @Override public void onReceive(Context c, Intent i) {
    // After a restart, an update or a new time zone, Android has forgotten the times or they are wrong.
    if (i.getData() == null || !"alert".equals(i.getData().getHost())) { set(c); return; }
    String path = i.getData().getLastPathSegment(), what = path.replace("-late", "");
    if (what.equals("later")) { later(c); return; }
    PendingResult hold = goAsync();
    // This one doesn't wait for Notion: the time counts, and the list is at most half an hour old.
    if (what.equals("event")) { new Thread(() -> { try { Core core = Core.get(c); soon(c, core); ahead(c, core); Widgets.update(c); } finally { hold.finish(); } }).start(); return; }
    new Thread(() -> {
      try {
        Core core = Core.get(c);
        // The latest from Notion, or from the Mac's file, if it answers soon enough; Android allows a few seconds.
        Runnable read = what.equals("nudge") ? core::look : core::refresh;
        try { Core.WORK.submit(read).get(8, TimeUnit.SECONDS); } catch (Exception e) { Log.w("QuickThoughts", e); }
        // It comes once. Where the Mac may show it, this one waits five minutes and looks again.
        String mac = core.mac(what);
        if (mac.equals("may") && path.equals(what)) at(c, System.currentTimeMillis() + 5 * 60000, what + "-late"); else if (!mac.equals("has")) show(c, core, what);
        set(c);
      } finally { hold.finish(); }
    }).start();
  }

  private static void soon(Context c, Core core) {
    long now = System.currentTimeMillis();
    for (JSONObject e : core.remind(now)) {
      String[] t = Day.ahead(e, now, ZoneId.systemDefault());
      say(c, 4, 1 + Math.floorMod(e.optString("key").hashCode(), 1_000_000), t[0], t[1], MainActivity.open(c, "today"), List.of(), false, e.optLong("starts") + Day.BEGUN - now);
    }
  }
  private static void show(Context c, Core core, String what) {
    if (core.alert(what.equals("again") ? "habits" : what).isEmpty()) return;
    switch (what) {
      case "brief" -> { String[] t = core.on("brief") ? Brief.opening(core.brief().optJSONArray("paras")) : new String[]{"", ""}; String h = core.on("habits") ? Habits.morning(core.habits()) : "";
        if (t[0].isEmpty() && !h.isEmpty()) t = new String[]{"Today", ""};
        if (!t[0].isEmpty()) say(c, 0, 0, t[0], (t[1] + "\n" + h).trim(), MainActivity.open(c, "today"), List.of(), false); }
      case "habits", "again" -> habits(c, core, false);
      case "closing" -> { List<JSONObject> l = core.closing(); for (int k = 0; k < l.size(); k++) say(c, 2, k, "Sign-up for " + l.get(k).optString("name") + " closes tomorrow", "Tap to open the event.", MainActivity.open(c, "event-" + l.get(k).optString("id")), List.of(), false); }
      default -> { if (core.quiet()) say(c, 3, 0, "Nothing written today", "Tap to write or speak.", MainActivity.open(c, "write"), List.of(), false); }
    }
  }
  private static void say(Context c, int kind, int n, String title, String text, PendingIntent tap, List<Notification.Action> acts, boolean quiet) { say(c, kind, n, title, text, tap, acts, quiet, 0); }
  /** gone: after how long it goes away by itself, or 0. */
  private static void say(Context c, int kind, int n, String title, String text, PendingIntent tap, List<Notification.Action> acts, boolean quiet, long gone) {
    if (!allowed(c)) return;
    NotificationManager m = c.getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel(ALL[kind], NAMES[kind], kind == 4 ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_DEFAULT));
    Notification.Builder b = new Notification.Builder(c, ALL[kind]).setSmallIcon(R.drawable.icon_note).setColor(c.getColor(R.color.icon_bg)).setContentTitle(title).setContentText(text)
        .setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(tap).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).setOnlyAlertOnce(quiet);
    if (gone > 0) b.setTimeoutAfter(gone).setCategory(Notification.CATEGORY_EVENT);
    for (Notification.Action a : acts) b.addAction(a);
    m.notify(kind * 100 + n, b.build());
  }
}
