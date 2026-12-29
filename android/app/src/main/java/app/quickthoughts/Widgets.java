package app.quickthoughts;

import android.app.*;
import android.appwidget.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.util.*;
import org.json.JSONObject;

/** The two widgets. One with room for the names at the top can show the other view. A short one only captures. */
final class Widgets {
  public static final class Capture extends Provider { }
  public static final class Today extends Provider { }

  abstract static class Provider extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) draw(c, m, id, getClass()); SyncJob.often(c); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { draw(c, m, id, getClass()); }
    @Override public void onDeleted(Context c, int[] ids) { SharedPreferences.Editor e = views(c).edit(); for (int id : ids) e.remove("" + id); e.apply(); }
  }

  public static final class Taps extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
      Uri u = i.getData();
      if (u == null) return;
      List<String> p = u.getPathSegments();
      if ("view".equals(u.getHost())) { views(c).edit().putBoolean(p.get(0), p.get(1).equals("today")).apply(); update(c); }
      if ("task".equals(u.getHost())) Core.get(c).finish(p.get(0), p.get(1).equals("done"));
      if ("event".equals(u.getHost())) Core.get(c).attend(p.get(0), p.get(2), p.get(1).equals("done"));
      if ("turn".equals(u.getHost())) update(c);
    }
  }

  private static SharedPreferences views(Context c) { return c.getSharedPreferences("widgets", Context.MODE_PRIVATE); }

  static void update(Context c) {
    AppWidgetManager m = AppWidgetManager.getInstance(c);
    if (m == null) return;
    boolean any = false;
    for (Class<?> k : new Class<?>[]{Capture.class, Today.class}) for (int id : m.getAppWidgetIds(new ComponentName(c, k))) { draw(c, m, id, k); any = true; }
    // What comes first changes with the time of day.
    long at = any ? Core.get(c).turn() : 0;
    AlarmManager a = c.getSystemService(AlarmManager.class);
    if (at > 0) a.setWindow(AlarmManager.RTC, at, 600_000, tap(c, "turn/now")); else a.cancel(tap(c, "turn/now"));
  }
  // Heights in dp from which a taller layout fits.
  private static final int KEYS = 112, NAMES = 200, TALL = 300;
  private static void draw(Context c, AppWidgetManager m, int id, Class<?> k) {
    boolean today = views(c).getBoolean("" + id, k == Today.class);
    int h = m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 480);
    m.updateAppWidget(id, h >= NAMES && today ? today(c, id, h) : capture(c, id, h));
  }

  // One of each for the four backgrounds, and one for each folder colour: the eight to choose from, and four that match each background.
  static final int[] COVER = {R.color.cover0, R.color.cover1, R.color.cover2, R.color.cover3}, PAPER = {R.color.page0, R.color.page1, R.color.page2, R.color.page3};
  private static final int[] LAB = {R.color.lab0, R.color.lab1, R.color.lab2, R.color.lab3}, DIM = {R.color.dim0, R.color.dim1, R.color.dim2, R.color.dim3}, WORDS = {R.color.ink0, R.color.ink1, R.color.ink2, R.color.ink3},
      SOFT = {R.color.soft0, R.color.soft1, R.color.soft2, R.color.soft3}, ON = {R.color.on0, R.color.on1, R.color.on2, R.color.on3},
      BACK = {R.drawable.w_cover0, R.drawable.w_cover1, R.drawable.w_cover2, R.drawable.w_cover3}, PAGE = {R.drawable.w_page0, R.drawable.w_page1, R.drawable.w_page2, R.drawable.w_page3}, SHEET = {R.drawable.w_short0, R.drawable.w_short1, R.drawable.w_short2, R.drawable.w_short3},
      FIELD = {R.drawable.w_box0, R.drawable.w_box1, R.drawable.w_box2, R.drawable.w_box3}, DO = {R.drawable.w_do0, R.drawable.w_do1, R.drawable.w_do2, R.drawable.w_do3}, LINE = {R.drawable.line0, R.drawable.line1, R.drawable.line2, R.drawable.line3},
      BOX = {R.drawable.box0, R.drawable.box1, R.drawable.box2, R.drawable.box3}, TICKED = {R.drawable.ticked0, R.drawable.ticked1, R.drawable.ticked2, R.drawable.ticked3}, MIC = {R.drawable.mic0, R.drawable.mic1, R.drawable.mic2, R.drawable.mic3},
      INK = {R.color.x0, R.color.x1, R.color.x2, R.color.x3, R.color.x4, R.color.x5, R.color.x6, R.color.x7,
          R.color.x8, R.color.x9, R.color.x10, R.color.x11, R.color.x12, R.color.x13, R.color.x14, R.color.x15,
          R.color.x16, R.color.x17, R.color.x18, R.color.x19, R.color.x20, R.color.x21, R.color.x22, R.color.x23},
      FOLDER = {R.drawable.w_f0, R.drawable.w_f1, R.drawable.w_f2, R.drawable.w_f3, R.drawable.w_f4, R.drawable.w_f5, R.drawable.w_f6, R.drawable.w_f7,
          R.drawable.w_f8, R.drawable.w_f9, R.drawable.w_f10, R.drawable.w_f11, R.drawable.w_f12, R.drawable.w_f13, R.drawable.w_f14, R.drawable.w_f15,
          R.drawable.w_f16, R.drawable.w_f17, R.drawable.w_f18, R.drawable.w_f19, R.drawable.w_f20, R.drawable.w_f21, R.drawable.w_f22, R.drawable.w_f23};
  private static void fill(RemoteViews v, int id, int with) { v.setInt(id, "setBackgroundResource", with); }
  /** From Android 12 on, the colour follows a change between light and dark by itself. */
  private static void ink(Context c, RemoteViews v, int id, int color) { if (android.os.Build.VERSION.SDK_INT >= 31) v.setColor(id, "setTextColor", color); else v.setTextColor(id, c.getColor(color)); }

  private static PendingIntent open(Context c, String go) { return MainActivity.open(c, go); }
  private static PendingIntent tap(Context c, String what) {
    return PendingIntent.getBroadcast(c, 0, new Intent(c, Taps.class).setData(Uri.parse("qt://" + what)), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }
  /** The two names and the background. */
  private static void top(Context c, RemoteViews v, int id, boolean today) {
    int b = Core.get(c).colour("cover");
    fill(v, android.R.id.background, BACK[b]);
    fill(v, R.id.page, PAGE[b]);
    ink(c, v, today ? R.id.to_capture : R.id.to_today, DIM[b]);
    v.setOnClickPendingIntent(R.id.to_capture, tap(c, "view/" + id + "/capture"));
    v.setOnClickPendingIntent(R.id.to_today, tap(c, "view/" + id + "/today"));
  }

  /** A place to write and the folders. A short one has no names at the top, and the shortest has no folders. */
  static RemoteViews capture(Context c, int id, int height) {
    List<String> names = Core.get(c).buttons();
    int b = Core.get(c).colour("cover");
    RemoteViews v = new RemoteViews(c.getPackageName(), height < NAMES ? R.layout.widget_capture_short : height < TALL ? R.layout.widget_capture_mid : R.layout.widget_capture);
    if (height < NAMES) fill(v, android.R.id.background, SHEET[b]); else top(c, v, id, false);
    fill(v, R.id.write, FIELD[b]);
    ink(c, v, R.id.say, SOFT[b]);
    v.setImageViewResource(R.id.mic, MIC[b]);
    v.setOnClickPendingIntent(R.id.write, open(c, "write"));
    v.setOnClickPendingIntent(R.id.mic, open(c, "speak"));
    v.setViewVisibility(R.id.keys, height < KEYS ? View.GONE : View.VISIBLE);
    int[] ids = {R.id.b0, R.id.b1, R.id.b2, R.id.b3};
    List<Integer> looks = Core.get(c).shades();
    for (int i = 0; i < ids.length; i++) {
      v.setViewVisibility(ids[i], i < names.size() ? View.VISIBLE : View.GONE);
      if (i >= names.size()) continue;
      v.setTextViewText(ids[i], names.get(i));
      if (names.size() > 2) { // three or four names stand closer together
        int gap = Math.round(2 * c.getResources().getDisplayMetrics().density);
        v.setTextViewTextSize(ids[i], android.util.TypedValue.COMPLEX_UNIT_SP, names.size() > 3 ? 12 : 13);
        v.setViewPadding(ids[i], gap, 0, gap, 0);
      }
      fill(v, ids[i], FOLDER[looks.get(i)]);
      ink(c, v, ids[i], INK[looks.get(i)]);
      v.setOnClickPendingIntent(ids[i], open(c, "button" + i));
    }
    return v;
  }

  /** One thing now, and as much of the rest of the day as there is room for. */
  static RemoteViews today(Context c, int id, int height) {
    Core core = Core.get(c);
    int b = core.colour("cover");
    RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);
    top(c, v, id, true);
    fill(v, R.id.foot, LINE[b]);
    fill(v, R.id.done, DO[b]);
    for (int i : new int[]{R.id.kind, R.id.tasks, R.id.projects}) ink(c, v, i, LAB[b]);
    ink(c, v, R.id.first, WORDS[b]);
    ink(c, v, R.id.about, SOFT[b]);
    ink(c, v, R.id.done, ON[b]);
    v.setOnClickPendingIntent(R.id.page, open(c, "today"));
    v.setOnClickPendingIntent(R.id.tasks, open(c, "tasks"));
    v.setOnClickPendingIntent(R.id.projects, open(c, "projects"));
    v.removeAllViews(R.id.rows);
    // The names (46), the first thing (84) and the two links (46) stay; a row is 44.
    int room = Math.max(0, (height - 184) / 44), late = 0, used = 0;
    boolean choose = core.connected() && core.choosing();
    List<JSONObject> l = core.day();
    JSONObject first = !l.isEmpty() && l.get(0).optBoolean("now") ? l.remove(0) : null;
    if (first != null) first(c, v, first.optString("head"), first.optString("name"), first.optString("about"), tap(c, done(first, true)));
    else if (!core.connected() && l.isEmpty()) first(c, v, "Today", "Connect Notion", "For your tasks and projects", null);
    else if (choose && l.isEmpty()) first(c, v, "Today", "Choose your tasks", "In the app’s settings", null);
    else first(c, v, "Today", l.isEmpty() ? "A clear day" : "Nothing left today", l.isEmpty() ? "Nothing is due." : l.size() + " done today.", null);
    for (JSONObject x : l) if (x.optBoolean("late")) late++;
    if (late > 0 && used < room) { line(c, v, late + " overdue", open(c, "overdue")); used++; }
    for (JSONObject x : l) if (!x.optBoolean("late") && used < room) {
      boolean over = x.optBoolean("done");
      RemoteViews r = new RemoteViews(c.getPackageName(), R.layout.widget_task);
      fill(r, R.id.line, used == 0 ? 0 : LINE[b]);
      r.setImageViewResource(R.id.tick, over ? TICKED[b] : BOX[b]);
      r.setTextViewText(R.id.name, x.optString("name"));
      r.setTextViewText(R.id.side, x.optString("side"));
      ink(c, r, R.id.name, over ? SOFT[b] : WORDS[b]);
      ink(c, r, R.id.side, SOFT[b]);
      if (over) r.setInt(R.id.name, "setPaintFlags", android.graphics.Paint.STRIKE_THRU_TEXT_FLAG | android.graphics.Paint.ANTI_ALIAS_FLAG);
      r.setContentDescription(R.id.tick, (over ? "Not done, " : "Done, ") + x.optString("name"));
      r.setOnClickPendingIntent(R.id.tick, tap(c, done(x, !over)));
      r.setOnClickPendingIntent(R.id.name, open(c, "today"));
      v.addView(R.id.rows, r); used++;
    }
    return v;
  }
  private static String done(JSONObject x, boolean done) { return x.optString("kind") + "/" + Uri.encode(x.optString("id")) + "/" + (done ? "done" : "open") + "/" + x.optString("day"); }
  private static void first(Context c, RemoteViews v, String head, String name, String about, PendingIntent done) {
    v.setTextViewText(R.id.kind, head);
    v.setTextViewText(R.id.first, name);
    v.setTextViewText(R.id.about, about);
    v.setViewVisibility(R.id.done, done == null ? View.GONE : View.VISIBLE);
    if (done != null) { v.setOnClickPendingIntent(R.id.done, done); v.setContentDescription(R.id.done, "Done, " + name); }
  }
  private static void line(Context c, RemoteViews v, String text, PendingIntent p) {
    RemoteViews r = new RemoteViews(c.getPackageName(), R.layout.widget_line);
    r.setTextViewText(R.id.name, text);
    fill(r, R.id.line, 0);
    ink(c, r, R.id.name, R.color.hot);
    r.setOnClickPendingIntent(R.id.line, p);
    v.addView(R.id.rows, r);
  }
}
