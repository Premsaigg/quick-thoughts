package app.quickthoughts;

import java.time.*;
import java.util.*;
import org.json.*;

/** Decides what the Today view and its widget show. Plain Java. */
final class Day {
  /** The local day of a due date, or null. */
  static LocalDate of(String due, ZoneId z) {
    try {
      if (due.length() <= 10) return due.isEmpty() ? null : LocalDate.parse(due);
      return OffsetDateTime.parse(due).atZoneSameInstant(z).toLocalDate();
    } catch (Exception e) { return null; }
  }
  private static int rank(JSONObject t) { return Schema.rank(t.optString("priority")); }

  /** From this long before an event it comes first, until a little after it began. */
  static final long SOON = 15 * 60_000, BEGUN = 10 * 60_000;

  /**
   * Today for the widget, in the order of the app's Today page: {kind: task or event, id, name, side, day, done, late}.
   * The first one, if anything is left, also has now, head and about: an event that is about to start, then a task with a time, one that is due, one in progress, one that is overdue, and a later event.
   * later: what the person put behind the others with "Not now", in that order.
   */
  static List<JSONObject> day(JSONArray tasks, List<JSONObject> events, JSONArray projects, List<String> later, long now, ZoneId z) {
    LocalDate today = Instant.ofEpochMilli(now).atZone(z).toLocalDate();
    List<JSONObject> open = new ArrayList<>(), done = new ArrayList<>();
    Set<String> here = new HashSet<>();
    for (int i = 0; i < tasks.length(); i++) if (tasks.optJSONObject(i).optString("doneOn").isEmpty() && due(tasks.optJSONObject(i), today, z)) here.add(tasks.optJSONObject(i).optString("id"));
    for (int i = 0; i < tasks.length(); i++) {
      JSONObject t = tasks.optJSONObject(i), r = new JSONObject();
      LocalDate d = of(t.optString("due"), z);
      ZonedDateTime at = time(t.optString("due"), z);
      boolean ticked = t.optString("doneOn").equals(today.toString()), late = d != null && d.isBefore(today);
      if (!ticked && !t.optString("doneOn").isEmpty() || !due(t, today, z)) continue;
      String of = "";
      for (int k = 0; k < projects.length(); k++) if (Schema.has(t.optJSONArray("projects"), projects.optJSONObject(k).optString("id"))) { of = projects.optJSONObject(k).optString("name"); break; }
      String about = late ? "Overdue since " + d.getDayOfMonth() + " " + d.getMonth().getDisplayName(java.time.format.TextStyle.SHORT, Locale.ENGLISH) : at != null ? "Due at " + clock(at) : d != null ? "Due today" : "In progress";
      put(r, "kind", "task", "id", t.optString("id"), "name", t.optString("name"), "side", at != null && !late ? clock(at) : of, "day", today.toString(), "done", ticked, "late", late && !ticked,
          "head", "Now", "about", of.isEmpty() ? about : about + ", for " + of, "rank", late ? 4 : d == null ? 3 : at != null ? 1 : 2, "at", at != null && !late ? at.toInstant().toEpochMilli() : Long.MAX_VALUE, "by", rank(t), "under", here.contains(t.optString("parent")));
      (ticked ? done : open).add(r);
    }
    for (JSONObject e : events) if (e.optString("day").equals(today.toString())) {
      JSONObject r = new JSONObject();
      long at = e.optLong("at"), left = at - now;
      boolean whole = e.optString("time").equals(WHOLE);
      put(r, "kind", "event", "id", e.optString("id"), "name", e.optString("name"), "side", whole ? "" : e.optString("time"), "day", today.toString(), "done", e.optBoolean("done"), "late", false,
          "head", left > 0 ? "Next" : "Now", "about", "At " + e.optString("time"), "rank", left <= SOON ? 0 : 5, "at", whole ? 0 : at, "by", 0, "under", whole || left <= -BEGUN);
      (e.optBoolean("done") ? done : open).add(r);
    }
    open.sort(Comparator.comparingLong((JSONObject r) -> r.optLong("at")).thenComparingInt(r -> r.optInt("rank")).thenComparingInt(r -> r.optInt("by")));
    JSONObject first = open.stream().filter(r -> !r.optBoolean("under")).min(Comparator.comparingInt((JSONObject r) -> later.indexOf(r.optString("id"))).thenComparingInt(r -> r.optInt("rank"))).orElse(null);
    if (first != null) { put(first, "now", true); open.remove(first); open.add(0, first); }
    open.addAll(done);
    return open;
  }
  private static boolean due(JSONObject t, LocalDate today, ZoneId z) { LocalDate d = of(t.optString("due"), z); return d == null ? t.optBoolean("doing") || !t.optString("doneOn").isEmpty() : !d.isAfter(today); }
  /** When the first one changes next by the clock alone, or 0. */
  static long turn(List<JSONObject> events, long now) {
    long next = 0;
    for (JSONObject e : events) if (!e.optString("time").equals(WHOLE) && !e.optBoolean("done")) for (long t : new long[]{e.optLong("at") - SOON, e.optLong("at") + BEGUN}) if (t > now && (next == 0 || t < next)) next = t;
    return next;
  }

  // ---- Events ----

  static final int AHEAD = 14;
  static String clock(ZonedDateTime d) { return d.getHour() % 12 == 0 ? "12" + min(d) + (d.getHour() < 12 ? " am" : " pm") : d.getHour() % 12 + min(d) + (d.getHour() < 12 ? " am" : " pm"); }
  private static String min(ZonedDateTime d) { return String.format(Locale.ROOT, ":%02d", d.getMinute()); }
  private static ZonedDateTime time(String at, ZoneId z) { try { return at.length() <= 10 ? null : OffsetDateTime.parse(at).atZoneSameInstant(z); } catch (Exception e) { return null; } }
  private static ZonedDateTime time(long at, ZoneId z) { return Instant.ofEpochMilli(at).atZone(z); }

  /**
   * What stands under Events: {id, name, day, time, at, last, done}, from today to two weeks ahead, in order.
   * notion: as Notion.events gives them. phone: {event, name, begin, end, allDay}. ticks: {"id/day": …}, what the person ticked.
   * An event of several days stands there once, on the day that comes next, and each of its days is ticked by itself.
   */
  static List<JSONObject> events(JSONArray notion, JSONArray phone, JSONObject ticks, LocalDate today, ZoneId z) {
    Map<String, JSONObject> by = new LinkedHashMap<>();
    Set<String> seen = new HashSet<>();
    for (int i = 0; i < notion.length(); i++) {
      JSONObject e = notion.optJSONObject(i);
      String state = e.optString("state");
      LocalDate first = of(e.optString("start"), z);
      if (first == null || state.equals("maybe") || state.equals("skip")) continue;
      ZonedDateTime from = time(e.optString("start"), z), to = time(e.optString("end"), z);
      LocalDate last = to != null ? to.minusSeconds(1).toLocalDate() : of(e.optString("end"), z);
      JSONObject r = row(e.optString("id"), e.optString("name"), first, last, from, state.equals("done"), ticks, today, z);
      if (r != null) by.put(same(r), r);
    }
    for (int i = 0; i < phone.length(); i++) {
      JSONObject e = phone.optJSONObject(i);
      boolean whole = e.optBoolean("allDay");
      ZoneId in = whole ? ZoneOffset.UTC : z; // the phone keeps whole days in UTC
      ZonedDateTime from = time(e.optLong("begin"), in), to = time(Math.max(e.optLong("begin"), e.optLong("end") - 1), in);
      JSONObject r = row("cal-" + e.optString("event"), e.optString("name"), from.toLocalDate(), to.toLocalDate(), whole ? null : from, false, ticks, today, z);
      if (r == null || !seen.add(r.optString("id"))) continue; // one that repeats stands there for its next day only
      JSONObject twin = by.putIfAbsent(same(r), r);
      // Notion's one stays, and takes the time over if it has none.
      if (twin != null && !twin.optString("id").startsWith("cal-") && twin.optString("time").equals(WHOLE) && !whole) put(twin, "time", r.opt("time"), "at", r.opt("at"));
    }
    List<JSONObject> l = new ArrayList<>(by.values());
    l.sort(Comparator.comparing((JSONObject r) -> r.optString("day")).thenComparingLong(r -> r.optLong("at")).thenComparing(r -> r.optString("name")));
    return l;
  }
  static final String WHOLE = "All day";
  private static String same(JSONObject r) { return r.optString("name").trim().toLowerCase(Locale.ROOT) + "/" + r.optString("day"); }
  private static void put(JSONObject o, Object... kv) { try { for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); } catch (JSONException e) { throw new IllegalStateException(e); } }
  private static JSONObject row(String id, String name, LocalDate first, LocalDate end, ZonedDateTime from, boolean over, JSONObject ticks, LocalDate today, ZoneId z) {
    LocalDate last = end == null || end.isBefore(first) ? first : end, day = first.isBefore(today) ? today : first;
    if (last.isBefore(today) || day.isAfter(today.plusDays(AHEAD))) return null;
    boolean ticked = ticks.has(id + "/" + day);
    if (over && !ticked && !(day.equals(today) && last.equals(today))) return null;
    boolean timed = from != null && first.equals(last);
    JSONObject r = new JSONObject();
    put(r, "id", id, "name", name, "day", day.toString(), "time", timed ? clock(from) : WHOLE, "at", timed ? from.toInstant().toEpochMilli() : day.atStartOfDay(z).toInstant().toEpochMilli(), "last", day.equals(last), "done", over || ticked);
    return r;
  }
  /** Events whose sign-up closes on one of these days, and that the person has not signed up for. */
  static List<JSONObject> closing(JSONArray notion, LocalDate from, LocalDate to, ZoneId z) {
    List<JSONObject> l = new ArrayList<>();
    for (int i = 0; i < notion.length(); i++) {
      JSONObject e = notion.optJSONObject(i);
      LocalDate by = of(e.optString("by"), z);
      if (by != null && !by.isBefore(from) && !by.isAfter(to) && (e.optString("state").equals("maybe") || e.optString("status").isEmpty())) l.add(e);
    }
    l.sort(Comparator.comparing((JSONObject e) -> e.optString("by")));
    return l;
  }

  // ---- Projects ----

  /** Why an active project needs a look: it has no next task, or nothing happened for three weeks. "" if it does not. */
  static String look(JSONObject project, JSONArray tasks, boolean linked, JSONObject finished, Instant now) {
    if (!project.optString("stage").equals("active")) return "";
    String id = project.optString("id"), moved = project.optString("edited");
    boolean next = false;
    if (finished.optString(id).compareTo(moved) > 0) moved = finished.optString(id);
    for (int i = 0; i < tasks.length(); i++) {
      JSONObject t = tasks.optJSONObject(i);
      if (!Schema.has(t.optJSONArray("projects"), id)) continue;
      if (!t.optString("doneOn").isEmpty()) { moved = now.toString(); continue; } // finished today
      next = true;
      if (t.optString("id").startsWith("new-")) return ""; // just added
      if (t.optString("edited").compareTo(moved) > 0) moved = t.optString("edited");
    }
    if (linked && !next) return "No next task";
    if (moved.isEmpty()) return "";
    try { long weeks = Duration.between(Instant.parse(moved), now).toDays() / 7; return weeks >= 3 ? "Quiet for " + weeks + " weeks" : ""; } catch (Exception e) { return ""; }
  }
}
