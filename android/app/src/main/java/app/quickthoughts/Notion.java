package app.quickthoughts;

import java.io.IOException;
import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/** Everything the app does in Notion. Plain Java, with no Android in it. */
final class Notion {
  private static final Pattern THOUGHTS = Pattern.compile("\\bThoughts?\\b", Pattern.CASE_INSENSITIVE), ALONE = Pattern.compile("^\\W*Notes?\\W*$", Pattern.CASE_INSENSITIVE), NOTES = Pattern.compile("\\bNotes?\\b", Pattern.CASE_INSENSITIVE);

  /** Notion said no. Trying again without a change will not help, unless later is set. */
  static final class Refused extends Exception {
    final int status; final boolean later;
    Refused(int s, String m) { super(m); status = s; later = s == 409 || s == 429 || s >= 500; }
  }

  private final Http http;
  private final long pause;
  private final JSONObject tasks, projects, events; // as Schema.use returns them; empty if none is chosen
  Notion(Http h, JSONObject tasks, JSONObject projects, JSONObject events) { this(h, tasks, projects, events, 1200); }
  Notion(Http h, JSONObject tasks, JSONObject projects, JSONObject events, long pause) { http = h; this.tasks = tasks; this.projects = projects; this.events = events; this.pause = pause; }

  private JSONObject habits = new JSONObject(), log = new JSONObject(); // as Schema.habits and Schema.log return them
  Notion with(JSONObject habits, JSONObject log) { this.habits = habits; this.log = log; return this; }

  private JSONObject call(String method, String path, JSONObject body) throws IOException, Refused, JSONException {
    Http.Reply r = http.send(method, path, body == null ? null : body.toString());
    if (r.status >= 200 && r.status < 300) return new JSONObject(r.body);
    String why = r.status == 401 ? "Notion did not accept the key."
        : r.status == 403 ? "The Notion key may not do this. Check its permissions in Notion."
        : r.status == 404 ? "Notion can't find this page. Check that the key has access to it."
        : r.status == 429 ? "Notion is busy." : r.status >= 500 ? "Notion is not answering." : "Notion refused this.";
    throw new Refused(r.status, why);
  }

  private static JSONObject o(Object... kv) throws JSONException {
    JSONObject j = new JSONObject();
    for (int i = 0; i < kv.length; i += 2) j.put((String) kv[i], kv[i + 1]);
    return j;
  }
  private static JSONArray a(Object... v) { JSONArray j = new JSONArray(); for (Object x : v) j.put(x); return j; }

  /** Rich text in pieces of 1900 characters, since Notion takes 2000 at most. */
  private static void text(JSONArray to, String s, boolean bold) throws JSONException {
    for (int i = 0; i < s.length(); ) {
      int end = Math.min(s.length(), i + 1900);
      if (end < s.length() && Character.isHighSurrogate(s.charAt(end - 1))) end--;
      JSONObject t = o("type", "text", "text", o("content", s.substring(i, end)));
      if (bold) t.put("annotations", o("bold", true));
      to.put(t);
      i = end;
    }
  }
  private static JSONArray text(String s) throws JSONException { JSONArray j = new JSONArray(); text(j, s, false); return j; }
  /** Every database that the key can open, as Schema keeps it. */
  JSONArray bases() throws IOException, Refused, JSONException {
    JSONArray out = new JSONArray();
    JSONObject q = o("filter", o("property", "object", "value", "data_source"), "page_size", 100);
    while (true) {
      JSONObject r = call("POST", "search", q);
      JSONArray x = r.getJSONArray("results");
      for (int i = 0; i < x.length(); i++) if (!x.getJSONObject(i).optBoolean("in_trash") && x.getJSONObject(i).has("title")) out.put(Schema.base(x.getJSONObject(i)));
      if (!r.optBoolean("has_more") || out.length() >= 400) return out;
      q.put("start_cursor", r.getString("next_cursor"));
    }
  }
  private boolean template(String source) throws IOException, Refused, JSONException {
    JSONArray t = call("GET", "data_sources/" + source + "/templates", null).optJSONArray("templates");
    for (int i = 0; t != null && i < t.length(); i++) if (t.getJSONObject(i).optBoolean("is_default")) return true;
    return false;
  }

  static String plain(JSONArray rich) {
    StringBuilder b = new StringBuilder();
    for (int i = 0; rich != null && i < rich.length(); i++) b.append(rich.optJSONObject(i).optString("plain_text"));
    return b.toString();
  }

  private List<JSONObject> query(String source, JSONObject filter, JSONArray sorts, int max) throws IOException, Refused, JSONException {
    List<JSONObject> all = new ArrayList<>();
    JSONObject q = o("page_size", Math.min(100, max));
    if (filter != null) q.put("filter", filter);
    if (sorts != null) q.put("sorts", sorts);
    while (true) {
      JSONObject r = call("POST", "data_sources/" + source + "/query", q);
      JSONArray x = r.getJSONArray("results");
      for (int i = 0; i < x.length(); i++) all.add(x.getJSONObject(i));
      if (!r.optBoolean("has_more") || all.size() >= max) return all;
      q.put("start_cursor", r.getString("next_cursor"));
    }
  }

  /** Every open task: {id, name, due, status, doing, priority, projects, parent, minutes}. due keeps the time if it has one. */
  JSONArray tasks() throws IOException, Refused, JSONException {
    String st = tasks.getString("status"), kind = tasks.getString("kind"), due = tasks.optString("due");
    JSONArray open = new JSONArray(), closed = tasks.getJSONArray("closed"), out = new JSONArray();
    if (kind.equals("checkbox")) open.put(o("property", st, "checkbox", o("equals", false)));
    else for (int i = 0; i < closed.length(); i++) open.put(o("property", st, kind, o("does_not_equal", closed.getString(i))));
    for (JSONObject p : query(tasks.getString("id"), open.length() == 0 ? null : o("and", open), due.isEmpty() ? null : a(o("property", due, "direction", "ascending")), 500)) out.put(task(p));
    return out;
  }
  private static JSONObject value(JSONObject page, String property) throws JSONException {
    JSONObject p = property.isEmpty() ? null : page.getJSONObject("properties").optJSONObject(property);
    return p == null ? new JSONObject() : p;
  }
  private static String option(JSONObject page, String property, String kind) throws JSONException {
    JSONObject v = value(page, property).optJSONObject(kind);
    return v == null ? "" : v.optString("name");
  }
  private static JSONArray links(JSONObject page, String property) throws JSONException {
    JSONArray ids = new JSONArray(), rel = value(page, property).optJSONArray("relation");
    for (int i = 0; rel != null && i < rel.length(); i++) ids.put(rel.getJSONObject(i).getString("id"));
    return ids;
  }
  JSONObject task(JSONObject page) throws JSONException {
    JSONObject due = value(page, tasks.optString("due")).optJSONObject("date");
    String name = plain(value(page, tasks.getString("title")).optJSONArray("title")).trim(), kind = tasks.getString("kind");
    String st = kind.equals("checkbox") ? value(page, tasks.getString("status")).optBoolean("checkbox") ? "Done" : "Not started" : option(page, tasks.getString("status"), kind);
    return o("id", page.getString("id"), "name", name.isEmpty() ? "Untitled" : name, "due", due == null ? "" : due.optString("start"), "end", due == null || due.isNull("end") || due.optString("start").length() < 11 ? "" : due.optString("end"),
        "status", st, "doing", tasks.optString("due").isEmpty() && Schema.has(tasks.optJSONArray("doing"), st), "priority", option(page, tasks.optString("priority"), tasks.optString("priorityKind")),
        "projects", links(page, tasks.optString("project")), "parent", links(page, tasks.optString("parent")).optString(0), "minutes", value(page, tasks.optString("minutes")).optInt("number"), "edited", page.optString("last_edited_time"));
  }

  /** Every project: {id, name, status, old, order}. */
  JSONArray projects() throws IOException, Refused, JSONException {
    JSONArray out = new JSONArray();
    for (JSONObject x : query(projects.getString("id"), null, null, 500)) {
      String name = plain(value(x, projects.getString("title")).optJSONArray("title")).trim(), kind = projects.optString("kind");
      String st = kind.equals("checkbox") ? value(x, projects.getString("status")).optBoolean("checkbox") ? "Done" : "Not started" : option(x, projects.optString("status"), kind);
      if (!name.isEmpty()) out.put(project(o("id", x.getString("id"), "name", name, "edited", x.optString("last_edited_time")), st));
    }
    return out;
  }
  /** Gives a project its status, and what follows from it: stage, old (folded away) and order. */
  JSONObject project(JSONObject p, String status) throws JSONException { return project(projects, p, status); }
  static JSONObject project(JSONObject use, JSONObject p, String status) throws JSONException {
    boolean old = Schema.old(use, status);
    int at = 0;
    JSONArray order = use.optJSONArray("order");
    for (int i = 0; order != null && i < order.length(); i++) if (order.getString(i).equals(status)) at = i;
    String stage = Schema.stage(use, status);
    return p.put("status", status).put("old", old).put("stage", stage).put("order", old ? 10 + at : stage.equals("active") ? 0 : 1);
  }
  /** When a task of each project was last finished, from the latest hundred: {project: time}. */
  JSONObject finished() throws IOException, Refused, JSONException {
    JSONObject to = new JSONObject();
    if (tasks.optString("project").isEmpty() || tasks.getJSONArray("closed").length() == 0) return to;
    String st = tasks.getString("status"), kind = tasks.getString("kind");
    JSONArray any = new JSONArray(), closed = tasks.getJSONArray("closed");
    if (kind.equals("checkbox")) any.put(o("property", st, "checkbox", o("equals", true)));
    else for (int i = 0; i < closed.length(); i++) any.put(o("property", st, kind, o("equals", closed.getString(i))));
    for (JSONObject p : query(tasks.getString("id"), o("or", any), a(o("timestamp", "last_edited_time", "direction", "descending")), 100)) {
      JSONArray in = links(p, tasks.getString("project"));
      for (int i = 0; i < in.length(); i++) if (!to.has(in.getString(i))) to.put(in.getString(i), p.optString("last_edited_time"));
    }
    return to;
  }

  /** Events of the coming weeks, those still running, and those whose sign-up is still open: {id, name, start, end, status, state, by, place}. */
  JSONArray events(java.time.LocalDate today) throws IOException, Refused, JSONException {
    String date = events.getString("date"), by = events.optString("by"), st = events.optString("status"), kind = events.optString("kind");
    // Notion compares the first day of an event, so one that began up to a month ago is asked for too.
    JSONObject soon = o("and", a(o("property", date, "date", o("on_or_after", today.minusDays(31).toString())), o("property", date, "date", o("on_or_before", today.plusDays(90).toString()))));
    JSONObject f = by.isEmpty() ? soon : o("or", a(soon, o("property", by, "date", o("on_or_after", today.toString()))));
    JSONArray out = new JSONArray();
    for (JSONObject p : query(events.getString("id"), f, a(o("property", date, "direction", "ascending")), 300)) {
      JSONObject d = value(p, date).optJSONObject("date"), r = value(p, by).optJSONObject("date");
      String name = plain(value(p, events.getString("title")).optJSONArray("title")).trim();
      String is = kind.equals("checkbox") ? value(p, st).optBoolean("checkbox") ? "Done" : "Not started" : kind.isEmpty() ? "" : option(p, st, kind);
      out.put(o("id", p.getString("id"), "name", name.isEmpty() ? "Untitled" : name, "start", d == null ? "" : d.optString("start"), "end", d == null || d.isNull("end") ? "" : d.optString("end"),
          "status", is, "state", Schema.event(events, is), "by", r == null ? "" : r.optString("start"), "place", said(p, events.optString("place"), events.optString("placeKind"))));
    }
    return out;
  }

  /** What Notion finds for query, of which pages with this word in their name count, which may hold a daily brief or the notes: {id, name}. Entries of a database are left out. */
  JSONArray pages(String query, String word) throws IOException, Refused, JSONException {
    JSONArray out = new JSONArray(), x = call("POST", "search", o("query", query, "filter", o("property", "object", "value", "page"), "page_size", 50)).getJSONArray("results");
    for (int i = 0; i < x.length() && out.length() < 20; i++) {
      JSONObject p = x.getJSONObject(i);
      String name = name(p);
      if (!p.optBoolean("in_trash") && name.toLowerCase(Locale.ROOT).contains(word) && !(p.optJSONObject("parent") + "").contains("data_source_id")) out.put(o("id", p.getString("id"), "name", name));
    }
    return out;
  }
  private static String name(JSONObject page) {
    JSONObject props = page.optJSONObject("properties");
    for (Iterator<String> k = props == null ? Collections.emptyIterator() : props.keys(); k.hasNext(); ) { JSONObject v = props.optJSONObject(k.next()); if (v != null && v.optString("type").equals("title")) return plain(v.optJSONArray("title")).trim(); }
    return "";
  }
  /** The page behind a pasted link: {id, name}. Notion's search lists a page only some time after the key got access to it; this finds it at once. */
  JSONObject page(String link) throws IOException, Refused, JSONException {
    java.util.regex.Matcher m = PAGE.matcher(link.trim().toLowerCase(Locale.ROOT));
    if (!m.find()) throw new Refused(0, "This is not a link to a Notion page.");
    JSONObject p = call("GET", "pages/" + String.join("-", m.group(1), m.group(2), m.group(3), m.group(4), m.group(5)), null);
    return o("id", p.getString("id"), "name", name(p).isEmpty() ? "Untitled" : name(p));
  }
  private static final Pattern PAGE = Pattern.compile("([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})(?:$|[?#])");
  /** The text of a brief: {day, paras: [[{t, id}]]}. A run has an id if it links to a page. The first line can be the day, as 2026-12-26; else it is the day of the last change. */
  JSONObject brief(String page, java.time.ZoneId z) throws IOException, Refused, JSONException {
    JSONArray paras = new JSONArray();
    String day = "", edited = "";
    for (JSONObject b : children(page)) {
      JSONObject body = b.optJSONObject(b.optString("type"));
      JSONArray rich = body == null ? null : body.optJSONArray("rich_text"), runs = new JSONArray();
      String all = plain(rich).trim();
      if (all.isEmpty() || paras.length() >= 12) continue;
      if (b.optString("last_edited_time").compareTo(edited) > 0) edited = b.optString("last_edited_time");
      if (paras.length() == 0 && day.isEmpty() && all.matches("\\d{4}-\\d\\d-\\d\\d")) { day = all; continue; }
      for (int i = 0; i < rich.length(); i++) {
        JSONObject r = rich.getJSONObject(i), an = r.optJSONObject("annotations"), run = o("t", r.optString("plain_text"));
        String to = to(r);
        if (!to.isEmpty()) run.put("id", to);
        else if (an != null && an.optBoolean("bold")) run.put("named", true); // the name of something without a page, such as an event on the phone's calendar
        runs.put(run);
      }
      paras.put(runs);
    }
    if (day.isEmpty() && !edited.isEmpty()) day = java.time.Instant.parse(edited).atZone(z).toLocalDate().toString();
    return o("day", day, "paras", paras);
  }

  /** The page that a piece of text links to, or "". */
  private static String to(JSONObject run) {
    JSONObject m = run.optJSONObject("mention"), page = m == null ? null : m.optJSONObject("page");
    if (page != null) return page.optString("id");
    java.util.regex.Matcher to = PAGE.matcher(run.isNull("href") ? "" : run.optString("href"));
    return to.find() ? String.join("-", to.group(1), to.group(2), to.group(3), to.group(4), to.group(5)) : "";
  }

  // ---- General notes: one page, a heading for each day with the newest on top, and a line for each note ----

  private static final java.time.format.DateTimeFormatter DAY = java.time.format.DateTimeFormatter.ofPattern("EEEE, d MMMM yyyy", Locale.ENGLISH);
  private static final Pattern DATE = Pattern.compile("\\b(\\d{1,2}) (\\p{L}+)(?: (\\d{4}))?\\s*$"), JOT = Pattern.compile("(?s)^(?:([^·]{1,40}) · )?(\\d{1,2}:\\d\\d [ap]m)(?: ·)? (.*)$");
  /** The day that a heading names, or null. Without a year it is the last such day. */
  private static java.time.LocalDate day(JSONObject block, java.time.LocalDate today) {
    java.util.regex.Matcher m = DATE.matcher(words(block).trim());
    if (!block.optString("type").startsWith("heading_") || !m.find()) return null;
    try {
      java.time.LocalDate d = java.time.LocalDate.parse(m.group(1) + " " + m.group(2) + " " + (m.group(3) == null ? "" + today.getYear() : m.group(3)), java.time.format.DateTimeFormatter.ofPattern("d MMMM yyyy", Locale.ENGLISH));
      return m.group(3) == null && d.isAfter(today) ? d.minusYears(1) : d;
    } catch (java.time.DateTimeException e) { return null; }
  }
  /** The latest notes: {id, day, type, time, text, to, name, ask}. type is empty until the note is sorted; to is the page of what it became, and name its name. ask: what the daily run could not decide. */
  JSONArray jots(String page, java.time.LocalDate today) throws IOException, Refused, JSONException {
    JSONArray out = new JSONArray();
    String day = "";
    int asked = 0;
    for (JSONObject b : children(page, 300)) {
      java.time.LocalDate d = day(b, today);
      if (d != null) { day = d.toString(); continue; }
      JSONObject body = b.optJSONObject(b.optString("type"));
      JSONArray rich = body == null || b.optString("type").startsWith("heading_") ? null : body.optJSONArray("rich_text");
      if (plain(rich).trim().isEmpty()) continue;
      // The link at the end is what the note became. Its name is not part of the note.
      int end = rich.length();
      while (end > 0 && rich.getJSONObject(end - 1).optString("plain_text").trim().isEmpty()) end--;
      String to = end > 1 ? to(rich.getJSONObject(end - 1)) : "";
      StringBuilder t = new StringBuilder();
      for (int i = 0; i < end; i++) t.append(rich.getJSONObject(i).optString("plain_text"));
      String all = t.toString().trim(), before = all.substring(0, Math.max(0, all.length() - rich.getJSONObject(end - 1).optString("plain_text").trim().length())).trim();
      // One that became an event links to the calendar, which has no page here.
      JSONObject tail = rich.getJSONObject(end - 1);
      boolean led = end > 1 && before.endsWith("→") && (!to.isEmpty() || !tail.isNull("href"));
      if (led) all = before.substring(0, before.length() - 1).trim(); else to = "";
      java.util.regex.Matcher m = JOT.matcher(all);
      boolean is = m.find();
      out.put(o("day", day, "type", is && m.group(1) != null ? m.group(1).trim() : "", "time", is ? m.group(2) : "", "text", is ? m.group(3).trim() : all, "to", to, "id", b.optString("id"), "kind", b.optString("type"), "name", !led ? "" : tail.optString("plain_text").trim()));
      if (is && "Unsure".equals(m.group(1)) && b.optBoolean("has_children") && asked++ < 5) { List<JSONObject> under = children(b.getString("id"), 1); if (!under.isEmpty()) out.getJSONObject(out.length() - 1).put("ask", words(under.get(0)).trim()); }
    }
    return out;
  }
  /** Adds a note under the heading of its day. A new day gets its heading above the older ones. */
  void addJot(String page, java.time.LocalDate day, String time, String words, boolean again) throws IOException, Refused, JSONException {
    List<JSONObject> all = children(page, 1000);
    JSONArray rich = a(o("type", "text", "text", o("content", time), "annotations", o("color", "gray")));
    text(rich, " " + words, false);
    JSONObject line = o("type", "bulleted_list_item", "bulleted_list_item", o("rich_text", rich));
    String above = "";
    for (int i = 0; i < all.size(); i++) {
      java.time.LocalDate d = day(all.get(i), day);
      if (d == null || d.isAfter(day)) { above = all.get(i).getString("id"); continue; }
      if (d.isBefore(day)) break;
      if (again) for (int k = i + 1; k < all.size() && day(all.get(k), day) == null; k++) if (words(all.get(k)).endsWith(time + " " + words)) return;
      put(page, a(line), all.get(i).getString("id"));
      return;
    }
    put(page, a(o("type", "heading_3", "heading_3", o("rich_text", text(day.format(DAY)))), line), above);
  }
  /** Writes a general note's line again, sorted as type. to and name: what it became, or "" for one that stays a note. */
  void sortJot(String block, String kind, String type, String time, String words, String to, String name) throws IOException, Refused, JSONException {
    JSONArray rich = a(o("type", "text", "text", o("content", type), "annotations", o("bold", true)), o("type", "text", "text", o("content", " · ")));
    if (!time.isEmpty()) rich.put(o("type", "text", "text", o("content", time), "annotations", o("color", "gray")));
    text(rich, (time.isEmpty() ? "" : " ") + words + (to.isEmpty() ? "" : " → "), false);
    if (!to.isEmpty()) rich.put(o("type", "text", "text", o("content", name.length() > 1900 ? name.substring(0, 1900) : name, "link", o("url", "https://www.notion.so/" + to.replace("-", "")))));
    String is = kind.isEmpty() ? "bulleted_list_item" : kind;
    call("PATCH", "blocks/" + block, o(is, o("rich_text", rich)));
  }
  /** Changes the words of a general note. What stands before them, such as its time, and the link after them stay. */
  void reword(String block, String was, String words) throws IOException, Refused, JSONException {
    JSONObject b = call("GET", "blocks/" + block, null), body = b.optJSONObject(b.optString("type"));
    JSONArray rich = body == null || body.optJSONArray("rich_text") == null ? new JSONArray() : body.getJSONArray("rich_text"), out = new JSONArray();
    String all = plain(rich);
    int at = all.lastIndexOf(was);
    if (at < 0) { if (all.contains(words)) return; throw new Refused(400, "This note was changed in Notion, so its words there stay."); }
    part(rich, 0, at, out); text(out, words, false); part(rich, at + was.length(), all.length(), out);
    call("PATCH", "blocks/" + block, o(b.getString("type"), o("rich_text", out)));
  }
  private static void part(JSONArray rich, int from, int to, JSONArray out) throws JSONException {
    for (int i = 0, k = 0; i < rich.length(); i++) {
      JSONObject r = rich.getJSONObject(i);
      String t = r.optString("plain_text"), type = r.optString("type", "text");
      int a = Math.max(0, from - k), z = Math.min(t.length(), to - k);
      k += t.length();
      if (a >= z) continue;
      JSONObject x = type.equals("text") ? o("content", t.substring(a, z)) : r.getJSONObject(type);
      if (type.equals("text") && r.optJSONObject("text") != null && r.getJSONObject("text").optJSONObject("link") != null) x.put("link", r.getJSONObject("text").get("link"));
      JSONObject p = o("type", type, type, x);
      if (r.has("annotations")) p.put("annotations", r.get("annotations"));
      out.put(p);
    }
  }
  void dropBlock(String block) throws IOException, Refused, JSONException { try { call("DELETE", "blocks/" + block, null); } catch (Refused e) { if (e.status != 404) throw e; } }
  /** Deletes what stands under a line, such as the daily run's question. */
  void dropUnder(String block) throws IOException, Refused, JSONException { for (JSONObject b : children(block, 20)) dropBlock(b.getString("id")); }
  /** Takes a note away from a project's page, if a line there ends with exactly these words. */
  void dropNote(String project, String words) throws IOException, Refused, JSONException {
    Spot s = spot(project);
    if (s != null) for (JSONObject b : s.under) if (words(b).trim().equals(words) || words(b).trim().matches("(?s)\\d{1,2} \\w{3} \\d{4}.{0,14}? " + Pattern.quote(words))) { dropBlock(b.getString("id")); return; }
  }

  // ---- Habits: a list of them, and a log with an entry for each day on which one was done ----

  private static String said(JSONObject page, String property, String kind) throws JSONException { return kind.equals("rich_text") ? plain(value(page, property).optJSONArray(kind)).trim() : kind.isEmpty() ? "" : option(page, property, kind); }
  private static Object say(String kind, String words) throws JSONException { return o(kind, kind.equals("rich_text") ? text(words) : words.isEmpty() ? JSONObject.NULL : o("name", words)); }

  /** Every habit, the oldest first: {id, name, often, self, state, made}. */
  JSONArray habits(java.time.ZoneId z) throws IOException, Refused, JSONException {
    JSONArray out = new JSONArray();
    for (JSONObject p : query(habits.getString("id"), null, a(o("timestamp", "created_time", "direction", "ascending")), 100)) {
      String name = plain(value(p, habits.getString("title")).optJSONArray("title")).trim(), made = p.optString("created_time");
      if (!name.isEmpty()) out.put(o("id", p.getString("id"), "name", name, "often", said(p, habits.optString("often"), habits.optString("oftenKind")), "self", Habits.self(said(p, habits.optString("self"), habits.optString("selfKind"))),
          "state", Habits.state(said(p, habits.optString("state"), habits.optString("stateKind"))), "made", made.isEmpty() ? "" : java.time.Instant.parse(made).atZone(z).toLocalDate().toString()));
    }
    return out;
  }
  /** The days on which each habit was done since a day: {habit: [day]}. An entry without a link counts for the habit of its name. */
  JSONObject ticked(JSONArray all, java.time.LocalDate since) throws IOException, Refused, JSONException {
    JSONObject to = new JSONObject();
    for (JSONObject p : query(log.getString("id"), o("property", log.getString("day"), "date", o("on_or_after", since.toString())), null, 1000)) {
      JSONObject d = value(p, log.getString("day")).optJSONObject("date");
      String id = owner(p, all);
      if (d == null || id.isEmpty()) continue;
      String day = d.getString("start").substring(0, 10);
      if (!to.has(id)) to.put(id, new JSONArray());
      if (!Schema.has(to.getJSONArray(id), day)) to.getJSONArray(id).put(day);
    }
    return to;
  }
  private String owner(JSONObject entry, JSONArray all) throws JSONException {
    String id = links(entry, log.optString("habit")).optString(0), name = plain(value(entry, log.getString("title")).optJSONArray("title")).trim();
    if (!id.isEmpty()) return id;
    for (int i = 0; i < all.length(); i++) if (all.getJSONObject(i).optString("name").trim().equalsIgnoreCase(name)) return all.getJSONObject(i).getString("id");
    return "";
  }
  private JSONObject habit(JSONObject h) throws JSONException {
    JSONObject p = new JSONObject();
    String self = h.optString("self");
    if (!habits.optString("often").isEmpty()) p.put(habits.getString("often"), say(habits.getString("oftenKind"), h.optString("often")));
    if (!habits.optString("self").isEmpty()) p.put(habits.getString("self"), say(habits.getString("selfKind"), self.isEmpty() ? "" : "With a " + self.substring(0, 1).toUpperCase(Locale.ROOT) + self.substring(1) + " note"));
    if (!habits.optString("state").isEmpty()) p.put(habits.getString("state"), say(habits.getString("stateKind"), Habits.state(h.optString("state"), true)));
    return p;
  }
  String newHabit(JSONObject h, String name, long at, boolean again) throws IOException, Refused, JSONException {
    if (again) { String was = find(habits.getString("id"), habits.getString("title"), name, at); if (was != null) return was; }
    return call("POST", "pages", o("parent", o("type", "data_source_id", "data_source_id", habits.getString("id")), "properties", habit(h).put(habits.getString("title"), o("title", text(name))))).getString("id");
  }
  void setHabit(String id, JSONObject h) throws IOException, Refused, JSONException { call("PATCH", "pages/" + id, o("properties", habit(h))); }
  /** Moves a habit to Notion's trash. Its days stay in the log. */
  void dropPage(String id) throws IOException, Refused, JSONException { try { call("PATCH", "pages/" + id, o("in_trash", true)); } catch (Refused e) { if (e.status != 404) throw e; } }
  /** Makes the log say that a habit was done on a day, or was not. A repeat does no harm, and neither does a tick on another device. */
  void tick(String id, String name, String day, boolean on, String from) throws IOException, Refused, JSONException {
    JSONArray only = a(o("id", id, "name", name));
    boolean there = false;
    for (JSONObject p : query(log.getString("id"), o("property", log.getString("day"), "date", o("equals", day)), null, 200)) if (owner(p, only).equals(id)) { there = true; if (!on) dropPage(p.getString("id")); }
    if (!on || there) return;
    JSONObject p = o(log.getString("title"), o("title", text(name)), log.getString("day"), o("date", o("start", day)));
    if (!log.optString("habit").isEmpty()) p.put(log.getString("habit"), o("relation", a(o("id", id))));
    if (!log.optString("from").isEmpty()) p.put(log.getString("from"), say(log.getString("fromKind"), from));
    call("POST", "pages", o("parent", o("type", "data_source_id", "data_source_id", log.getString("id")), "properties", p));
  }
  /** Makes the two lists on a page that the key can open. Answers both as Schema keeps them. */
  JSONArray makeHabits(String page) throws IOException, Refused, JSONException {
    JSONObject list = makeList(page, "Habits", o("Name", o("title", new JSONObject()), "How often", options("Every day", "blue", "Weekdays", "green", "3 a week", "yellow"), "Ticks itself", options("With a Journal note", "purple"), "State", options("Active", "green", "Second nature", "blue", "Paused", "gray")));
    return a(list, makeList(page, "Habit log", o("Name", o("title", new JSONObject()), "Day", o("date", new JSONObject()), "Habit", o("relation", o("data_source_id", list.getString("id"), "type", "single_property", "single_property", new JSONObject())), "From", options("Phone", "blue", "Mac", "gray", "By itself", "purple"))));
  }
  private JSONObject makeList(String page, String name, JSONObject props) throws IOException, Refused, JSONException {
    JSONObject d = call("POST", "databases", o("parent", o("type", "page_id", "page_id", page), "title", text(name), "is_inline", true, "initial_data_source", o("properties", props)));
    return Schema.base(call("GET", "data_sources/" + d.getJSONArray("data_sources").getJSONObject(0).getString("id"), null));
  }
  private static JSONObject options(String... v) throws JSONException { JSONArray l = new JSONArray(); for (int i = 0; i < v.length; i += 2) l.put(o("name", v[i], "color", v[i + 1])); return o("select", o("options", l)); }

  /** Puts blocks after another one, or at the top. */
  private void put(String page, JSONArray blocks, String after) throws IOException, Refused, JSONException {
    call("PATCH", "blocks/" + page + "/children", o("children", blocks, "position", after.isEmpty() ? o("type", "start") : o("type", "after_block", "after_block", o("id", after))));
  }

  private static Object status(JSONObject db, String to) throws JSONException {
    return db.getString("kind").equals("checkbox") ? o("checkbox", to.equals(db.getString("done"))) : o(db.getString("kind"), o("name", to));
  }
  void setStatus(String task, String to) throws IOException, Refused, JSONException {
    call("PATCH", "pages/" + task, o("properties", o(tasks.getString("status"), status(tasks, to))));
  }
  void setStage(String project, String to) throws IOException, Refused, JSONException {
    call("PATCH", "pages/" + project, o("properties", o(projects.getString("status"), status(projects, to))));
  }
  void setEvent(String event, String to) throws IOException, Refused, JSONException {
    call("PATCH", "pages/" + event, o("properties", o(events.getString("status"), status(events, to))));
  }
  /** end: when a task with a time is planned to be over, or "". */
  void setDue(String task, String day, String end) throws IOException, Refused, JSONException {
    call("PATCH", "pages/" + task, o("properties", o(tasks.getString("due"), o("date", day.isEmpty() ? JSONObject.NULL : end.isEmpty() ? o("start", day) : o("start", day, "end", end)))));
  }

  /** Makes a task. After a lost connection (again), it first looks for the one it may have made. */
  String newTask(String name, String day, String project, String parent, long at, boolean again) throws IOException, Refused, JSONException {
    String id = tasks.getString("id"), first = tasks.optString("first");
    if (again) {
      String was = find(id, tasks.getString("title"), name, at);
      if (was != null) return was;
    }
    JSONObject p = o(tasks.getString("title"), o("title", text(name)));
    if (!first.isEmpty()) p.put(tasks.getString("status"), status(tasks, first));
    if (!day.isEmpty() && !tasks.optString("due").isEmpty()) p.put(tasks.getString("due"), o("date", o("start", day)));
    if (!project.isEmpty() && !tasks.optString("project").isEmpty()) p.put(tasks.getString("project"), o("relation", a(o("id", project))));
    if (!parent.isEmpty() && !tasks.optString("parent").isEmpty()) p.put(tasks.getString("parent"), o("relation", a(o("id", parent))));
    return call("POST", "pages", o("parent", o("type", "data_source_id", "data_source_id", id), "properties", p)).getString("id");
  }
  /** Makes a project, from the database's own template if it has one. status: "" for the usual first one. */
  String newProject(String name, String status, long at, boolean again, String zone) throws IOException, Refused, JSONException, InterruptedException {
    String id = projects.getString("id"), first = status.isEmpty() ? projects.optString("first") : status;
    if (again) {
      String was = find(id, projects.getString("title"), name, at);
      if (was != null) { if (!status.isEmpty()) setStage(was, status); return was; }
    }
    JSONObject p = o(projects.getString("title"), o("title", text(name))), body = o("parent", o("type", "data_source_id", "data_source_id", id), "properties", p);
    if (!first.isEmpty()) p.put(projects.getString("status"), status(projects, first));
    boolean template = template(id);
    if (template) body.put("template", o("type", "default", "timezone", zone));
    String made = call("POST", "pages", body).getString("id");
    // The template comes a moment later and can bring its own status, so another one is set again after it.
    if (template && !status.isEmpty()) { for (int k = 0; k < 5 && children(made, 1).isEmpty(); k++) Thread.sleep(pause); setStage(made, status); }
    return made;
  }
  private String find(String source, String title, String name, long at) throws IOException, Refused, JSONException {
    // Notion rounds created times down to the minute.
    String since = java.time.Instant.ofEpochMilli(at - 120000).toString();
    JSONObject f = o("and", a(o("property", title, "title", o("equals", name)), o("timestamp", "created_time", "created_time", o("on_or_after", since))));
    List<JSONObject> r = query(source, f, null, 1);
    return r.isEmpty() ? null : r.get(0).getString("id");
  }

  private List<JSONObject> children(String id) throws IOException, Refused, JSONException { return children(id, 1000); }
  private List<JSONObject> children(String id, int max) throws IOException, Refused, JSONException {
    List<JSONObject> all = new ArrayList<>();
    String next = "";
    do {
      JSONObject r = call("GET", "blocks/" + id + "/children?page_size=100" + (next.isEmpty() ? "" : "&start_cursor=" + next), null);
      JSONArray x = r.getJSONArray("results");
      for (int i = 0; i < x.length(); i++) all.add(x.getJSONObject(i));
      next = r.optBoolean("has_more") ? r.getString("next_cursor") : "";
    } while (!next.isEmpty() && all.size() < max);
    return all;
  }
  private static String words(JSONObject block) {
    JSONObject b = block.optJSONObject(block.optString("type"));
    return b == null ? "" : plain(b.optJSONArray("rich_text"));
  }

  /** The place for notes in a project: the Thoughts or Notes heading, its parent, and what stands under it. */
  private static final class Spot { String parent, heading; List<JSONObject> under = new ArrayList<>(); }
  private Spot spot(String page) throws IOException, Refused, JSONException {
    Map<String, List<JSONObject>> read = new HashMap<>();
    Spot s = spot(page, 0, THOUGHTS, read);
    if (s == null) s = spot(page, 0, ALONE, read);
    return s != null ? s : spot(page, 0, NOTES, read);
  }
  private Spot spot(String parent, int depth, Pattern heading, Map<String, List<JSONObject>> read) throws IOException, Refused, JSONException {
    if (!read.containsKey(parent)) read.put(parent, children(parent));
    List<JSONObject> all = read.get(parent);
    for (int i = 0; i < all.size(); i++) {
      JSONObject b = all.get(i);
      if (!b.optString("type").startsWith("heading_") || !heading.matcher(words(b)).find()) continue;
      Spot s = new Spot();
      s.parent = parent; s.heading = b.getString("id");
      for (int k = i + 1; k < all.size() && !all.get(k).optString("type").startsWith("heading_"); k++) s.under.add(all.get(k));
      return s;
    }
    if (depth < 3) for (JSONObject b : all) if (b.optString("type").startsWith("column")) {
      Spot s = spot(b.getString("id"), depth + 1, heading, read);
      if (s != null) return s;
    }
    return null;
  }

  /** Adds a note under the project's Notes or Thoughts heading, newest first. A page without one gets it at its end. */
  void addNote(String project, String when, String words, boolean fresh, boolean again) throws IOException, Refused, JSONException, InterruptedException {
    Spot s = spot(project);
    // A new page gets its template a moment after it is made.
    for (int k = 0; fresh && s == null && k < 5; k++) { Thread.sleep(pause); s = spot(project); }
    if (again && s != null) for (JSONObject b : s.under) if (words(b).equals(when + " " + words)) return;
    JSONArray rich = new JSONArray();
    text(rich, when, true);
    text(rich, " " + words, false);
    JSONObject item = o("type", "bulleted_list_item", "bulleted_list_item", o("rich_text", rich));
    if (s != null) call("PATCH", "blocks/" + s.parent + "/children", o("children", a(item), "position", o("type", "after_block", "after_block", o("id", s.heading))));
    else call("PATCH", "blocks/" + project + "/children", o("children", a(o("type", "heading_2", "heading_2", o("rich_text", text("Notes"))), item)));
  }

  /** The latest notes of a project, as plain words. */
  JSONArray notes(String project) throws IOException, Refused, JSONException {
    JSONArray out = new JSONArray();
    Spot s = spot(project);
    if (s != null) for (JSONObject b : s.under) {
      JSONObject body = b.optJSONObject(b.optString("type"));
      JSONArray rich = body == null ? null : body.optJSONArray("rich_text");
      String all = plain(rich).trim();
      if (all.isEmpty() || out.length() >= 10) continue;
      String when = "";
      JSONObject first = rich.getJSONObject(0), an = first.optJSONObject("annotations");
      if (an != null && an.optBoolean("bold") && first.optString("plain_text").matches("\\d{1,2} \\w{3} \\d{4}, .*")) { when = first.optString("plain_text").trim(); all = all.substring(when.length()).trim(); }
      out.put(o("when", when, "text", all));
    }
    return out;
  }
}
