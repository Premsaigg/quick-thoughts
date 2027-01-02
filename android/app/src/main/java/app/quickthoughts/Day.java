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
   * The first one, if anything is left, also has now, head and about: an event or a task that is about to start, then what was missed today, the next task with a time, one that is due, one in progress, one that is overdue, and a later event.
   * later: what the person put behind the others with "Not now", in that order.
   */
  static List<JSONObject> day(JSONArray tasks, List<JSONObject> events, JSONArray projects, List<String> later, long now, ZoneId z) { return day(tasks, events, projects, later, now, z, SOON); }
  /** soon: from how long before an event it comes first. */
  static List<JSONObject> day(JSONArray tasks, List<JSONObject> events, JSONArray projects, List<String> later, long now, ZoneId z, long soon) {
    LocalDate today = Instant.ofEpochMilli(now).atZone(z).toLocalDate();
    List<JSONObject> open = new ArrayList<>(), done = new ArrayList<>();
    // A task whose own times are still to come, in the calendar or as sub-tasks, stands there, and not a second time as itself.
    Set<String> here = new HashSet<>(), aside = new HashSet<>();
    Map<String, JSONObject> by = new HashMap<>();
    for (int i = 0; i < tasks.length(); i++) by.put(tasks.optJSONObject(i).optString("id"), tasks.optJSONObject(i));
    for (JSONObject e : events) {
      JSONObject t = by.get(e.optString("task"));
      LocalDate d = t == null ? null : of(t.optString("due"), z);
      if (t != null && !e.optBoolean("done") && (d == null || !d.isBefore(today)) && (e.optString("day").equals(today.toString()) || !today.equals(d))) aside.add(t.optString("id"));
    }
    for (int i = 0; i < tasks.length(); i++) {
      JSONObject c = tasks.optJSONObject(i), t = by.get(c.optString("parent"));
      LocalDate at = of(c.optString("due"), z), d = t == null ? null : of(t.optString("due"), z);
      if (t != null && gives(t, c, today, z)) aside.add(t.optString("id"));
      if (t != null && c.optString("doneOn").isEmpty() && time(c.optString("due"), z) != null && !at.isBefore(today) && (d == null || !d.isBefore(today)) && (at.equals(today) || !today.equals(d))) aside.add(t.optString("id"));
    }
    for (int i = 0; i < tasks.length(); i++) if (tasks.optJSONObject(i).optString("doneOn").isEmpty() && due(tasks.optJSONObject(i), today, z) && !aside.contains(tasks.optJSONObject(i).optString("id"))) here.add(tasks.optJSONObject(i).optString("id"));
    for (int i = 0; i < tasks.length(); i++) {
      JSONObject t = tasks.optJSONObject(i), r = new JSONObject();
      LocalDate d = of(t.optString("due"), z);
      ZonedDateTime at = time(t.optString("due"), z);
      boolean ticked = t.optString("doneOn").equals(today.toString()), late = d != null && d.isBefore(today);
      if (!ticked && !t.optString("doneOn").isEmpty() || !due(t, today, z) || !ticked && aside.contains(t.optString("id"))) continue;
      String of = of(t, by, projects);
      if (at != null && !late) { (ticked ? done : open).add(put(put(r, "kind", "task", "id", t.optString("id"), "name", t.optString("name"), "day", today.toString(), "done", ticked, "late", false, "by", rank(t), "under", here.contains(t.optString("parent"))), sitting(at.toInstant().toEpochMilli(), end(t, z), ticked, of, now, z, SOON))); continue; }
      String about = late ? "Overdue since " + d.getDayOfMonth() + " " + d.getMonth().getDisplayName(java.time.format.TextStyle.SHORT, Locale.ENGLISH) : d != null ? "Due today" : "In progress";
      put(r, "kind", "task", "id", t.optString("id"), "name", t.optString("name"), "side", of, "day", today.toString(), "done", ticked, "late", late && !ticked,
          "head", "Now", "about", of.isEmpty() ? about : about + ", for " + of, "rank", late ? 5 : d == null ? 4 : 3, "at", Long.MAX_VALUE, "by", rank(t), "under", here.contains(t.optString("parent")));
      (ticked ? done : open).add(r);
    }
    for (JSONObject e : events) if (e.optString("day").equals(today.toString())) {
      JSONObject r = new JSONObject();
      long at = e.optLong("at"), left = at - now;
      boolean whole = e.optString("time").equals(WHOLE);
      JSONObject t = by.get(e.optString("task"));
      if (t != null && !whole) {
        boolean ticked = e.optBoolean("done") || !t.optString("doneOn").isEmpty();
        (ticked ? done : open).add(put(put(r, "kind", "event", "id", e.optString("id"), "name", e.optString("name"), "day", today.toString(), "done", ticked, "late", false, "by", 0, "under", false), sitting(at, e.optLong("end"), ticked, of(t, by, projects), now, z, soon)));
        continue;
      }
      put(r, "kind", "event", "id", e.optString("id"), "name", e.optString("name"), "side", whole ? "" : e.optString("time"), "day", today.toString(), "done", e.optBoolean("done"), "late", false,
          "head", left > 0 ? "Next" : "Now", "about", "At " + e.optString("time") + (e.optString("place").isEmpty() ? "" : ", " + e.optString("place")), "rank", left <= soon ? 0 : 6, "at", whole ? 0 : at, "by", 0, "under", whole || left <= -BEGUN);
      (e.optBoolean("done") ? done : open).add(r);
    }
    open.sort(Comparator.comparingLong((JSONObject r) -> r.optLong("at")).thenComparingInt(r -> r.optInt("rank")).thenComparingInt(r -> r.optInt("by")));
    JSONObject first = open.stream().filter(r -> !r.optBoolean("under")).min(Comparator.comparingInt((JSONObject r) -> later.indexOf(r.optString("id"))).thenComparingInt(r -> r.optInt("rank"))).orElse(null);
    if (first != null) { put(first, "now", true); open.remove(first); open.add(0, first); }
    open.addAll(done);
    return open;
  }
  /** A time set aside for a task: its own, or that of an event in the calendar which links to it. Without an end it counts as missed half an hour after its time. */
  private static JSONObject sitting(long at, long end, boolean done, String of, long now, ZoneId z, long soon) {
    String from = clock(time(at, z));
    boolean missed = !done && now >= over(at, end);
    JSONObject r = new JSONObject();
    put(r, "side", from, "at", at, "missed", missed, "head", missed ? "Missed at " + from : end > 0 && at > now ? "Next" : "Now",
        "about", missed ? of.isEmpty() ? "" : "For " + of : (end > 0 ? from + " to " + clock(time(end, z)) : "Due at " + from) + (of.isEmpty() ? "" : ", for " + of), "rank", missed ? 1 : at - now <= soon ? 0 : 2);
    return r;
  }
  private static JSONObject put(JSONObject r, JSONObject more) { for (Iterator<String> k = more.keys(); k.hasNext(); ) { String n = k.next(); put(r, n, more.opt(n)); } return r; }
  static long over(long at, long end) { return end > 0 ? end : at + 30 * 60_000; }
  private static long end(JSONObject t, ZoneId z) { ZonedDateTime a = time(t.optString("due"), z), b = time(t.optString("end"), z); return a != null && b != null && b.isAfter(a) ? b.toInstant().toEpochMilli() : 0; }
  /** Whether a task leaves the day to this sub-task: it is for that day, with a time if the task has one itself. */
  private static boolean gives(JSONObject t, JSONObject c, LocalDate day, ZoneId z) {
    return t.optString("doneOn").isEmpty() && c.optString("doneOn").isEmpty() && day.equals(of(c.optString("due"), z)) && (time(c.optString("due"), z) != null || !day.equals(of(t.optString("due"), z)) || time(t.optString("due"), z) == null);
  }
  /** What a task is for: the task it is a part of, or else its project. */
  private static String of(JSONObject t, Map<String, JSONObject> by, JSONArray projects) { JSONObject p = by.get(t.optString("parent")); return p != null ? p.optString("name") : of(t, projects); }
  private static String of(JSONObject t, JSONArray projects) { for (int k = 0; k < projects.length(); k++) if (Schema.has(t.optJSONArray("projects"), projects.optJSONObject(k).optString("id"))) return projects.optJSONObject(k).optString("name"); return ""; }
  private static final java.util.regex.Pattern PAGE = java.util.regex.Pattern.compile("(?i)https?://(?:[\\w-]+\\.)*notion\\.(?:so|com|site)/[^\\s\"'<>]*?([0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12})(?![0-9a-f])");
  /** The Notion pages that an event's description links to. Nothing else of it is kept. */
  static JSONArray pages(String text) {
    JSONArray l = new JSONArray();
    if (text != null) for (java.util.regex.Matcher m = PAGE.matcher(text); m.find(); ) l.put(m.group(1).replace("-", "").toLowerCase(Locale.ROOT));
    return l;
  }
  /** Gives each event the task that it links to, as task. */
  static void tie(List<JSONObject> events, JSONArray tasks) {
    for (JSONObject e : events) {
      JSONArray l = e.optJSONArray("pages");
      e.remove("pages");
      for (int i = 0; l != null && i < l.length() && !e.has("task"); i++) for (int k = 0; k < tasks.length(); k++) if (tasks.optJSONObject(k).optString("id").replace("-", "").equals(l.optString(i))) { put(e, "task", tasks.optJSONObject(k).optString("id")); break; }
    }
  }
  private static boolean due(JSONObject t, LocalDate today, ZoneId z) { LocalDate d = of(t.optString("due"), z); return d == null ? t.optBoolean("doing") || !t.optString("doneOn").isEmpty() : !d.isAfter(today); }
  /** When the first one changes next by the clock alone, or 0. */
  static long turn(List<JSONObject> events, JSONArray tasks, ZoneId z, long now) { return turn(events, tasks, z, now, SOON); }
  static long turn(List<JSONObject> events, JSONArray tasks, ZoneId z, long now, long soon) {
    long next = 0;
    List<Long> l = new ArrayList<>();
    for (int i = 0; i < tasks.length(); i++) {
      ZonedDateTime at = time(tasks.optJSONObject(i).optString("due"), z);
      if (at == null || !tasks.optJSONObject(i).optString("doneOn").isEmpty()) continue;
      long a = at.toInstant().toEpochMilli(); l.addAll(List.of(a - SOON, a, over(a, end(tasks.optJSONObject(i), z))));
    }
    for (JSONObject e : events) if (!e.optString("task").isEmpty() && !e.optBoolean("done")) l.addAll(List.of(e.optLong("at") - soon, e.optLong("at"), over(e.optLong("at"), e.optLong("end"))));
    for (long t : l) if (t > now && (next == 0 || t < next)) next = t;
    for (JSONObject e : events) if (!e.optString("time").equals(WHOLE) && !e.optBoolean("done")) for (long t : new long[]{e.optLong("at") - soon, e.optLong("at") + BEGUN}) if (t > now && (next == 0 || t < next)) next = t;
    return next;
  }

  // ---- Captures in several files ----

  /** The captures of this phone and of the Mac, the newest first. One that stands in both shows once, as it was changed last; one that was deleted on either is left out. */
  static List<JSONObject> captures(JSONArray here, JSONArray mac, JSONArray gone, JSONArray macGone) {
    Set<String> off = new HashSet<>();
    Map<String, JSONObject> all = new LinkedHashMap<>();
    for (JSONArray g : new JSONArray[]{gone, macGone}) for (int i = 0; g != null && i < g.length(); i++) off.add(g.optJSONObject(i) == null ? g.optString(i) : g.optJSONObject(i).optString("id"));
    for (JSONArray l : new JSONArray[]{mac, here}) for (int i = l.length() - 1; i >= 0; i--) {
      JSONObject e = l.optJSONObject(i), was = all.get(e.optString("id"));
      if (!off.contains(e.optString("id")) && (was == null || was.optLong("edited") <= e.optLong("edited"))) all.put(e.optString("id"), e);
    }
    List<JSONObject> out = new ArrayList<>(all.values());
    out.sort((a, b) -> b.optString("created").compareTo(a.optString("created")));
    return out;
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
      if (r != null) by.put(same(r), put(r, "place", place(e.optString("place"))));
    }
    for (int i = 0; i < phone.length(); i++) {
      JSONObject e = phone.optJSONObject(i);
      boolean whole = e.optBoolean("allDay");
      ZoneId in = whole ? ZoneOffset.UTC : z; // the phone keeps whole days in UTC
      ZonedDateTime from = time(e.optLong("begin"), in), to = time(Math.max(e.optLong("begin"), e.optLong("end") - 1), in);
      JSONObject r = row("cal-" + e.optString("event"), e.optString("name"), from.toLocalDate(), to.toLocalDate(), whole ? null : from, false, ticks, today, z);
      if (r == null || !seen.add(r.optString("id"))) continue; // one that repeats stands there for its next day only
      if (!whole && !r.optString("time").equals(WHOLE) && e.optLong("end") > e.optLong("begin")) put(r, "end", e.optLong("end"));
      if (e.optJSONArray("pages") != null && e.optJSONArray("pages").length() > 0) put(r, "pages", e.optJSONArray("pages"));
      put(r, "place", place(e.optString("place")));
      JSONObject twin = by.putIfAbsent(same(r), r);
      if (twin != null && twin.optString("place").isEmpty()) put(twin, "place", r.opt("place"));
      // Notion's one stays, and takes the time over if it has none.
      if (twin != null && !twin.optString("id").startsWith("cal-") && twin.optString("time").equals(WHOLE) && !whole) put(twin, "time", r.opt("time"), "at", r.opt("at"));
    }
    List<JSONObject> l = new ArrayList<>(by.values());
    l.sort(Comparator.comparing((JSONObject r) -> r.optString("day")).thenComparingLong(r -> r.optLong("at")).thenComparing(r -> r.optString("name")));
    return l;
  }
  /**
   * Every event that has yet to begin, in order, for the reminder before it: {key, id, name, day, time, starts, place}. Unlike the list above it has each time of one that repeats,
   * and one that goes on past midnight has its start. One that is in Notion and on the phone, with the same name and day, is there once, at Notion's time.
   */
  static List<JSONObject> starts(JSONArray notion, JSONArray phone, JSONObject ticks, long now, ZoneId z) {
    Map<String, JSONObject> by = new LinkedHashMap<>();
    Map<String, String> there = new HashMap<>();
    for (int i = 0; i < notion.length(); i++) {
      JSONObject e = notion.optJSONObject(i);
      ZonedDateTime from = time(e.optString("start"), z), to = time(e.optString("end"), z);
      String state = e.optString("state");
      if (state.equals("maybe") || state.equals("skip") || from == null && !state.equals("done")) continue;
      LocalDate day = of(e.optString("start"), z);
      if (day == null) continue;
      there.put(e.optString("name").trim().toLowerCase(Locale.ROOT) + "/" + day, state);
      if (!state.equals("done")) begin(by, e, e.optString("id"), from, to == null || to.minusSeconds(1).toLocalDate().equals(day), ticks, now);
    }
    for (int i = 0; i < phone.length(); i++) {
      JSONObject e = phone.optJSONObject(i);
      ZonedDateTime from = time(e.optLong("begin"), z), to = time(Math.max(e.optLong("begin"), e.optLong("end") - 1), z);
      if (e.optBoolean("allDay") || there.containsKey(e.optString("name").trim().toLowerCase(Locale.ROOT) + "/" + from.toLocalDate())) continue;
      begin(by, e, "cal-" + e.optString("event"), from, to.toLocalDate().equals(from.toLocalDate()), ticks, now);
    }
    List<JSONObject> l = new ArrayList<>(by.values());
    l.sort(Comparator.comparingLong((JSONObject r) -> r.optLong("starts")).thenComparing(r -> r.optString("name")));
    return l;
  }
  private static void begin(Map<String, JSONObject> by, JSONObject e, String id, ZonedDateTime from, boolean one, JSONObject ticks, long now) {
    long at = from.toInstant().toEpochMilli();
    String key = e.optString("name").trim().toLowerCase(Locale.ROOT) + "/" + at;
    if (at <= now || ticks.has(id + "/" + from.toLocalDate()) || by.containsKey(key)) return;
    by.put(key, put(new JSONObject(), "key", key, "id", id, "name", e.optString("name"), "day", from.toLocalDate().toString(), "time", one ? clock(from) : WHOLE, "starts", at, "last", one, "place", place(e.optString("place"))));
  }
  /** The first words of a place that say something: no street, town or link after them. */
  static String place(String text) {
    String t = text.replaceAll("https?://\\S+", "").trim(), out = "";
    for (String s : t.split("[,\\n]")) { s = s.trim(); if (!s.isEmpty()) out += out.isEmpty() ? s : ", " + s; if (out.replaceAll("[^\\p{L}]", "").length() > 2) break; }
    return out;
  }
  /** What a reminder says: its title and its text. */
  static String[] ahead(JSONObject e, long now, ZoneId z) {
    long m = Math.max(1, Math.round((e.optLong("starts") - now) / 60000.0));
    return new String[]{e.optString("name").trim() + " in " + (m == 60 ? "an hour" : m == 1 ? "a minute" : m + " minutes"), clock(time(e.optLong("starts"), z)) + (e.optString("place").isEmpty() ? "" : ", " + e.optString("place"))};
  }
  static final String WHOLE = "All day";
  private static String same(JSONObject r) { return r.optString("name").trim().toLowerCase(Locale.ROOT) + "/" + r.optString("day"); }
  private static JSONObject put(JSONObject o, Object... kv) { try { for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; } catch (JSONException e) { throw new IllegalStateException(e); } }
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
