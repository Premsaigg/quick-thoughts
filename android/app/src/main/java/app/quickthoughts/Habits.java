package app.quickthoughts;

import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.regex.*;
import org.json.*;

/**
 * What a habit asks of a week, and how it went. Plain Java. A habit is {id, name, often, self, state, made}:
 * often in words such as "Every day", "Weekdays", "3 a week" or "Mon Wed"; self is the folder whose notes tick it, or "";
 * state is active, formed (second nature) or paused; made is the day it was added. Weeks start on Monday.
 */
final class Habits {
  static final int WEEKS = 5;
  private static final String[] SHORT = {"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"}, LONG = {"Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"}, COUNT = {"once", "twice", "three", "four", "five", "six", "seven"};
  private static final Pattern TIMES = Pattern.compile("\\b([1-7]|once|twice|three|four|five|six|seven) *(times|x|days)? *(a|per|every|each|/) *week"), DAY = Pattern.compile("\\b(mon|tue|wed|thu|fri|sat|sun)");

  /** Which days, Monday first, or times: how many a week on days of the person's choice. */
  record Plan(boolean[] days, int times) {
    int n() { if (times > 0) return times; int n = 0; for (boolean d : days) if (d) n++; return n; }
  }
  static Plan plan(String often) {
    String w = often.toLowerCase(Locale.ROOT);
    boolean[] on = new boolean[7];
    Matcher m = TIMES.matcher(w);
    int times = m.find() ? Character.isDigit(m.group(1).charAt(0)) ? Integer.parseInt(m.group(1)) : List.of(COUNT).indexOf(m.group(1)) + 1 : w.trim().matches("weekly|every week") ? 1 : 0;
    if (times > 0 && times < 7) return new Plan(on, times);
    boolean any = false;
    if (times == 0) {
      if (w.contains("weekday")) for (int i = 0; i < 5; i++) on[i] = any = true;
      if (w.contains("weekend")) on[5] = on[6] = any = true;
      for (m = DAY.matcher(w); m.find(); ) for (int i = 0; i < 7; i++) if (SHORT[i].toLowerCase(Locale.ROOT).equals(m.group(1))) on[i] = any = true;
    }
    if (!any) Arrays.fill(on, true);
    return new Plan(on, 0);
  }
  /** The same thing in the app's own words. */
  static String often(String words) {
    Plan p = plan(words);
    if (p.times > 0) return p.times == 1 ? "Once a week" : p.times + " a week";
    if (p.n() == 7) return "Every day";
    boolean[] d = p.days;
    if (p.n() == 5 && !d[5] && !d[6]) return "Weekdays";
    if (p.n() == 2 && d[5] && d[6]) return "Weekends";
    StringJoiner j = new StringJoiner(" ");
    for (int i = 0; i < 7; i++) if (d[i]) j.add(p.n() == 1 ? LONG[i] : SHORT[i]);
    return j.toString();
  }
  static LocalDate monday(LocalDate d) { return d.minusDays(d.getDayOfWeek().getValue() - 1); }

  /** One week, a letter for each day: x done, X done today, t still open today, o missed, f to come, . not that day. */
  static String week(Plan p, LocalDate monday, Set<String> done, LocalDate made, LocalDate today) {
    StringBuilder b = new StringBuilder();
    int k = 0;
    for (int i = 0; i < 7; i++) if (done.contains(monday.plusDays(i).toString())) k++;
    for (int i = 0; i < 7; i++) {
      LocalDate d = monday.plusDays(i);
      boolean on = done.contains(d.toString()), due = p.times > 0 ? d.equals(today) && k < p.times : p.days[i];
      b.append(on ? d.equals(today) ? 'X' : 'x' : !due ? '.' : d.equals(today) ? 't' : d.isAfter(today) ? 'f' : made != null && d.isBefore(made) ? '.' : 'o');
    }
    return b.toString();
  }

  /** What every page shows of the habits: the habit with n (times this week), k (done), today (x done, t open, "" not today), sub, and weeks, the present one last. */
  static List<JSONObject> view(JSONArray habits, JSONObject ticked, LocalDate today) throws JSONException {
    List<JSONObject> l = new ArrayList<>();
    for (int i = 0; i < habits.length(); i++) {
      JSONObject h = new JSONObject(habits.getJSONObject(i).toString());
      Plan p = plan(h.optString("often"));
      Set<String> done = days(ticked, h.getString("id"));
      LocalDate made = null;
      try { made = LocalDate.parse(h.optString("made")); } catch (DateTimeException e) { }
      JSONArray weeks = new JSONArray(), from = new JSONArray();
      String now = "";
      for (int w = WEEKS - 1; w >= 0; w--) { LocalDate m = monday(today).minusWeeks(w); weeks.put(now = week(p, m, done, made, today)); from.put(m.toString()); }
      int k = 0;
      for (char c : now.toCharArray()) if (c == 'x' || c == 'X') k++;
      char t = now.charAt((int) ChronoUnit.DAYS.between(monday(today), today));
      int n = p.n();
      l.add(h.put("often", often(h.optString("often"))).put("n", n).put("k", Math.min(k, n)).put("today", t == 'X' ? "x" : t == 't' ? "t" : "")
          .put("sub", p.times == 0 && n == 1 ? often(h.optString("often")) : k + " of " + n).put("weeks", weeks).put("from", from));
    }
    return l;
  }
  static Set<String> days(JSONObject ticked, String id) { Set<String> s = new HashSet<>(); JSONArray a = ticked.optJSONArray(id); for (int i = 0; a != null && i < a.length(); i++) s.add(a.optString(i)); return s; }

  /** The habits in the ring and in the reminders: today's, without those that are second nature. open: only the ones left. */
  static List<JSONObject> today(List<JSONObject> view, boolean open) {
    List<JSONObject> l = new ArrayList<>();
    for (JSONObject h : view) if (h.optString("state").equals("active") && (open ? h.optString("today").equals("t") : !h.optString("today").isEmpty())) l.add(h);
    return l;
  }
  static String names(List<JSONObject> l) {
    StringBuilder b = new StringBuilder();
    for (int i = 0; i < l.size(); i++) b.append(i == 0 ? "" : i == l.size() - 1 ? " and " : ", ").append(l.get(i).optString("name"));
    return b.toString();
  }
  /** What stands at the end of the morning notification, or "". */
  static String morning(List<JSONObject> view) { List<JSONObject> l = today(view, true); return l.isEmpty() ? "" : "Habits today: " + names(l) + "."; }
  /** The evening notification, its title and its text, or null if nothing is left. */
  static String[] evening(List<JSONObject> view) {
    List<JSONObject> left = today(view, true), done = today(view, false);
    done.removeAll(left);
    int n = left.size();
    if (n == 0) return null;
    if (n > 3) return new String[]{n + " habits are left", names(left) + "."};
    return new String[]{names(left) + (n == 1 ? " is left" : " are left"), done.isEmpty() ? "" : names(done) + (done.size() == 1 ? " is done." : " are done.")};
  }

  // ---- In Notion ----

  static String state(String words) { String w = words.toLowerCase(Locale.ROOT); return w.matches(".*(second nature|formed|automatic).*") ? "formed" : w.matches(".*(paused?|on hold|stopped|archived?|dropped|done).*") ? "paused" : "active"; }
  static String state(String state, boolean words) { return state.equals("formed") ? "Second nature" : state.equals("paused") ? "Paused" : "Active"; }
  /** The folder in "With a Journal note", or "". */
  static String self(String words) { Matcher m = Pattern.compile("(?i)^\\W*with an? (.+?) note\\W*$").matcher(words); return m.find() ? m.group(1).toLowerCase(Locale.ROOT) : ""; }
}
