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

  /** At most max tasks: due today by priority, then ones in progress without a day. Ticked ones stay for the day. */
  static List<JSONObject> tasks(JSONArray all, LocalDate today, ZoneId z, int max) {
    List<JSONObject> due = new ArrayList<>(), doing = new ArrayList<>(), done = new ArrayList<>();
    for (int i = 0; i < all.length(); i++) {
      JSONObject t = all.optJSONObject(i);
      LocalDate d = of(t.optString("due"), z);
      if (t.optString("doneOn").equals(today.toString())) done.add(t);
      else if (!t.optString("doneOn").isEmpty()) continue;
      else if (today.equals(d)) due.add(t);
      else if (d == null && t.optBoolean("doing")) doing.add(t);
    }
    due.sort(Comparator.comparingInt(Day::rank));
    doing.sort(Comparator.comparingInt(Day::rank));
    due.addAll(doing);
    List<JSONObject> out = new ArrayList<>(due.subList(0, Math.min(max, due.size())));
    for (JSONObject t : done) if (out.size() < max) out.add(t);
    return out;
  }
  static int overdue(JSONArray all, LocalDate today, ZoneId z) {
    int n = 0;
    for (int i = 0; i < all.length(); i++) {
      JSONObject t = all.optJSONObject(i);
      LocalDate d = of(t.optString("due"), z);
      if (d != null && d.isBefore(today) && t.optString("doneOn").isEmpty()) n++;
    }
    return n;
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
  /** The next one left today that has a time. */
  static JSONObject next(List<JSONObject> events, LocalDate today, long now) {
    for (JSONObject e : events) if (e.optString("day").equals(today.toString()) && !e.optString("time").equals(WHOLE) && e.optLong("at") >= now && !e.optBoolean("done")) return e;
    return null;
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
