package app.quickthoughts;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.json.JSONObject;

/** The two widgets. A tall one can also show the other view, by a tap on its name at the top. A short one only captures. */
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
    }
  }

  private static SharedPreferences views(Context c) { return c.getSharedPreferences("widgets", Context.MODE_PRIVATE); }

  static void update(Context c) {
    AppWidgetManager m = AppWidgetManager.getInstance(c);
    if (m == null) return;
    for (Class<?> k : new Class<?>[]{Capture.class, Today.class}) for (int id : m.getAppWidgetIds(new ComponentName(c, k))) draw(c, m, id, k);
  }
  // Heights in dp below which a layout does not fit. TALL is 48 (names), 54 (date), 108 (Journal, Thought) and room for a 100 dp microphone.
  private static final int SHORT = 200, TALL = 330;
  private static void draw(Context c, AppWidgetManager m, int id, Class<?> k) {
    boolean today = views(c).getBoolean("" + id, k == Today.class);
    int h = m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 480);
    m.updateAppWidget(id, h < SHORT ? capture(c, id, h) : today ? today(c, id, h) : capture(c, id, h));
  }

  // One of each for the four backgrounds, and one for each folder colour, the eight to choose from and four that match each background: across the lower edge (END), above another folder (OVER), or side by side (SIDE).
  static final int[] COVER = {R.color.cover0, R.color.cover1, R.color.cover2, R.color.cover3};
  private static final int[] LAB = {R.color.lab0, R.color.lab1, R.color.lab2, R.color.lab3}, DIM = {R.color.dim0, R.color.dim1, R.color.dim2, R.color.dim3}, PAPER = {R.color.paper0, R.color.paper1, R.color.paper2, R.color.paper3},
      BACK = {R.drawable.w_cover0, R.drawable.w_cover1, R.drawable.w_cover2, R.drawable.w_cover3}, SHEET = {R.drawable.w_short0, R.drawable.w_short1, R.drawable.w_short2, R.drawable.w_short3}, PAGE = {R.drawable.w_page0, R.drawable.w_page1, R.drawable.w_page2, R.drawable.w_page3},
      MIC = {R.drawable.w_mic0, R.drawable.w_mic1, R.drawable.w_mic2, R.drawable.w_mic3}, LINE = {R.drawable.line0, R.drawable.line1, R.drawable.line2, R.drawable.line3},
      BOX = {R.drawable.box0, R.drawable.box1, R.drawable.box2, R.drawable.box3}, TICKED = {R.drawable.ticked0, R.drawable.ticked1, R.drawable.ticked2, R.drawable.ticked3},
      INK = {R.color.x0, R.color.x1, R.color.x2, R.color.x3, R.color.x4, R.color.x5, R.color.x6, R.color.x7,
          R.color.x8, R.color.x9, R.color.x10, R.color.x11, R.color.x12, R.color.x13, R.color.x14, R.color.x15,
          R.color.x16, R.color.x17, R.color.x18, R.color.x19, R.color.x20, R.color.x21, R.color.x22, R.color.x23},
      END = {R.drawable.w_e0, R.drawable.w_e1, R.drawable.w_e2, R.drawable.w_e3, R.drawable.w_e4, R.drawable.w_e5, R.drawable.w_e6, R.drawable.w_e7,
          R.drawable.w_e8, R.drawable.w_e9, R.drawable.w_e10, R.drawable.w_e11, R.drawable.w_e12, R.drawable.w_e13, R.drawable.w_e14, R.drawable.w_e15,
          R.drawable.w_e16, R.drawable.w_e17, R.drawable.w_e18, R.drawable.w_e19, R.drawable.w_e20, R.drawable.w_e21, R.drawable.w_e22, R.drawable.w_e23},
      OVER = {R.drawable.w_t0, R.drawable.w_t1, R.drawable.w_t2, R.drawable.w_t3, R.drawable.w_t4, R.drawable.w_t5, R.drawable.w_t6, R.drawable.w_t7,
          R.drawable.w_t8, R.drawable.w_t9, R.drawable.w_t10, R.drawable.w_t11, R.drawable.w_t12, R.drawable.w_t13, R.drawable.w_t14, R.drawable.w_t15,
          R.drawable.w_t16, R.drawable.w_t17, R.drawable.w_t18, R.drawable.w_t19, R.drawable.w_t20, R.drawable.w_t21, R.drawable.w_t22, R.drawable.w_t23},
      SIDE = {R.drawable.w_s0, R.drawable.w_s1, R.drawable.w_s2, R.drawable.w_s3, R.drawable.w_s4, R.drawable.w_s5, R.drawable.w_s6, R.drawable.w_s7,
          R.drawable.w_s8, R.drawable.w_s9, R.drawable.w_s10, R.drawable.w_s11, R.drawable.w_s12, R.drawable.w_s13, R.drawable.w_s14, R.drawable.w_s15,
          R.drawable.w_s16, R.drawable.w_s17, R.drawable.w_s18, R.drawable.w_s19, R.drawable.w_s20, R.drawable.w_s21, R.drawable.w_s22, R.drawable.w_s23};
  private static void fill(RemoteViews v, int id, int with) { v.setInt(id, "setBackgroundResource", with); }
  /** From Android 12 on, the colour follows a change between light and dark by itself. */
  private static void ink(Context c, RemoteViews v, int id, int color) { if (android.os.Build.VERSION.SDK_INT >= 31) v.setColor(id, "setTextColor", color); else v.setTextColor(id, c.getColor(color)); }
  private static void folder(Context c, RemoteViews v, int id, int[] shape, int colour) { fill(v, id, shape[colour]); ink(c, v, id, INK[colour]); }

  private static PendingIntent open(Context c, String go) { return MainActivity.open(c, go); }
  private static PendingIntent tap(Context c, String what) {
    return PendingIntent.getBroadcast(c, 0, new Intent(c, Taps.class).setData(Uri.parse("qt://" + what)), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }
  /** The date, the two names and the background. On a short one there is only the page. */
  private static void top(Context c, RemoteViews v, int id, boolean today, boolean small) {
    int b = Core.get(c).colour("cover");
    fill(v, android.R.id.background, small ? SHEET[b] : BACK[b]);
    ink(c, v, R.id.date, LAB[b]);
    if (!small) { fill(v, R.id.page, PAGE[b]); fill(v, R.id.foot, PAPER[b]); ink(c, v, today ? R.id.to_capture : R.id.to_today, DIM[b]); }
    v.setTextViewText(R.id.date, LocalDate.now().format(DateTimeFormatter.ofPattern("EEEE, d MMMM", Locale.ENGLISH)));
    v.setOnClickPendingIntent(R.id.to_capture, tap(c, "view/" + id + "/capture"));
    v.setOnClickPendingIntent(R.id.to_today, tap(c, "view/" + id + "/today"));
  }

  static RemoteViews capture(Context c, int id, int height) {
    List<String> names = Core.get(c).buttons();
    boolean tall = height >= TALL && names.size() == 2; // it has two folders, one behind the other
    RemoteViews v = new RemoteViews(c.getPackageName(), height < SHORT ? R.layout.widget_capture_short : tall ? R.layout.widget_capture : R.layout.widget_capture_mid);
    top(c, v, id, false, height < SHORT);
    int back = Core.get(c).colour("cover");
    fill(v, R.id.mic, MIC[back]);
    if (tall) for (int l : new int[]{R.id.l0, R.id.l1, R.id.l2, R.id.l3, R.id.l4, R.id.l5, R.id.l6}) fill(v, l, LINE[back]);
    if (height < 110) v.setViewVisibility(R.id.date, View.GONE);
    v.setOnClickPendingIntent(R.id.page, open(c, "write"));
    v.setOnClickPendingIntent(R.id.mic, open(c, "speak"));
    int[] ids = {R.id.b0, R.id.b1, R.id.b2, R.id.b3};
    List<Integer> looks = Core.get(c).shades();
    for (int i = 0; i < (tall ? 2 : 4); i++) {
      v.setViewVisibility(ids[i], i < names.size() ? View.VISIBLE : View.GONE);
      if (i >= names.size()) continue;
      v.setTextViewText(ids[i], names.get(i));
      folder(c, v, ids[i], !tall ? SIDE : i == 0 ? OVER : END, looks.get(i));
      v.setOnClickPendingIntent(ids[i], open(c, "button" + i));
      // Four names need the room beside them.
      if (!tall && names.size() > 2) v.setViewPadding(ids[i], (int) (12 * c.getResources().getDisplayMetrics().density), 0, 0, 0);
    }
    return v;
  }

  static RemoteViews today(Context c, int id, int height) {
    Core core = Core.get(c);
    RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);
    top(c, v, id, true, false);
    folder(c, v, R.id.tasks, OVER, core.shade("tasks"));
    folder(c, v, R.id.projects, END, core.shade("projects"));
    int back = core.colour("cover");
    v.setOnClickPendingIntent(R.id.page, open(c, "today"));
    v.setOnClickPendingIntent(R.id.tasks, open(c, "tasks"));
    v.setOnClickPendingIntent(R.id.projects, open(c, "projects"));
    // Rows of 50 dp between the top (102) and the two dividers (108).
    // Without room for one row, the date gives way.
    boolean date = height >= 260;
    v.setViewVisibility(R.id.date, date ? View.VISIBLE : View.GONE);
    int room = Math.max(1, Math.min(6, (height - (date ? 210 : 156)) / 50));
    JSONObject ev = core.event();
    int late = core.overdue(), extra = (ev != null ? 1 : 0) + (late > 0 ? 1 : 0);
    v.removeAllViews(R.id.rows);
    int used = 0;
    if (!core.connected()) { line(c, v, "Connect Notion", "", LAB[back], open(c, "today")); used++; }
    else if (core.choosing()) { line(c, v, "Choose your tasks", "", LAB[back], open(c, "tasks")); used++; }
    else {
      List<JSONObject> tasks = core.today(Math.max(1, Math.min(3, room - extra)));
      if (tasks.isEmpty() && late == 0) { line(c, v, "Nothing due today", "", R.color.soft, open(c, "tasks")); used++; }
      for (JSONObject t : tasks) {
        boolean done = !t.optString("doneOn").isEmpty();
        RemoteViews r = new RemoteViews(c.getPackageName(), done ? R.layout.widget_done : R.layout.widget_task);
        fill(r, R.id.line, LINE[back]);
        r.setImageViewResource(R.id.tick, done ? TICKED[back] : BOX[back]);
        r.setTextViewText(R.id.name, t.optString("name"));
        if (done) r.setInt(R.id.name, "setPaintFlags", android.graphics.Paint.STRIKE_THRU_TEXT_FLAG | android.graphics.Paint.ANTI_ALIAS_FLAG);
        r.setContentDescription(R.id.tick, (done ? "Not done, " : "Done, ") + t.optString("name"));
        r.setOnClickPendingIntent(R.id.tick, tap(c, "task/" + Uri.encode(t.optString("id")) + "/" + (done ? "open" : "done")));
        r.setOnClickPendingIntent(R.id.name, open(c, "tasks"));
        v.addView(R.id.rows, r); used++;
      }
    }
    if (ev != null && used < room) { line(c, v, ev.optString("name"), ev.optString("time"), R.color.ink, open(c, "tasks")); used++; }
    if (late > 0 && used < room) { line(c, v, late + " overdue", "", R.color.hot, open(c, "overdue")); used++; }
    for (; used < room; used++) line(c, v, "", "", R.color.ink, null);
    return v;
  }
  private static void line(Context c, RemoteViews v, String text, String side, int color, PendingIntent p) {
    RemoteViews r = new RemoteViews(c.getPackageName(), R.layout.widget_line);
    r.setTextViewText(R.id.name, text);
    r.setTextViewText(R.id.side, side);
    fill(r, R.id.line, LINE[Core.get(c).colour("cover")]);
    ink(c, r, R.id.name, color);
    r.setViewVisibility(R.id.side, side.isEmpty() ? View.GONE : View.VISIBLE);
    if (p != null) r.setOnClickPendingIntent(R.id.line, p);
    v.addView(R.id.rows, r);
  }
}
