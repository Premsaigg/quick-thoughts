package app.quickthoughts;

import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/**
 * Finds out what a Notion database calls its status, due date, priority, project and parent task, or an event's date and sign-up deadline. Plain Java.
 * A "base" is what the app keeps of a data source: {id, name, props: [{name, type, options: [{name, group}], first, to, limit}]}.
 */
final class Schema {
  private static final Pattern CLOSED = Pattern.compile("\\b(done|completed?|finished|closed|shipped|dropped|cancell?ed|archived?)\\b", Pattern.CASE_INSENSITIVE),
      RESTING = Pattern.compile("paused?|on hold|someday|dropped|cancell?ed|archived?", Pattern.CASE_INSENSITIVE), DOING = Pattern.compile("progress|doing|active|started", Pattern.CASE_INSENSITIVE),
      IDEA = Pattern.compile("^\\W*ideas?\\W*$", Pattern.CASE_INSENSITIVE), GONE = Pattern.compile("dropped|cancell?ed|archived?|rejected", Pattern.CASE_INSENSITIVE),
      MAYBE = Pattern.compile("\\b(interested|maybe|ideas?|wish ?list|tentative|consider(ing)?|to consider)\\b", Pattern.CASE_INSENSITIVE);

  static JSONObject o(Object... kv) throws JSONException { JSONObject j = new JSONObject(); for (int i = 0; i < kv.length; i += 2) j.put((String) kv[i], kv[i + 1]); return j; }
  private static List<JSONObject> each(JSONArray a) { List<JSONObject> l = new ArrayList<>(); for (int i = 0; a != null && i < a.length(); i++) l.add(a.optJSONObject(i)); return l; }
  static boolean same(String a, String b) { return !a.isEmpty() && a.replace("-", "").equals(b.replace("-", "")); }
  private static boolean like(String name, String words) { return Pattern.compile(words, Pattern.CASE_INSENSITIVE).matcher(name).find(); }

  /** Keeps what matters of one data source, as Notion's search returns it. */
  static JSONObject base(JSONObject ds) throws JSONException {
    JSONArray props = new JSONArray();
    JSONObject all = ds.getJSONObject("properties");
    for (Iterator<String> it = all.keys(); it.hasNext(); ) {
      String name = it.next();
      JSONObject p = all.getJSONObject(name), c = p.optJSONObject(p.optString("type")), k = o("name", name, "type", p.optString("type"));
      switch (p.optString("type")) {
        case "title", "date", "checkbox", "number", "rich_text" -> { }
        case "relation" -> k.put("to", c.optString("data_source_id")).put("limit", c.optInt("limit"));
        case "select", "status" -> {
          Map<String, String> group = new HashMap<>();
          List<JSONObject> groups = each(c.optJSONArray("groups")); // to-do, in progress, complete, in this order; they can be renamed
          for (int g = 0; g < groups.size(); g++) { JSONArray ids = groups.get(g).optJSONArray("option_ids"); for (int i = 0; ids != null && i < ids.length(); i++) group.put(ids.getString(i), g == 0 ? "todo" : g == groups.size() - 1 ? "closed" : "doing"); }
          JSONArray to = new JSONArray();
          for (JSONObject x : each(c.optJSONArray("options"))) {
            String n = x.getString("name"), g = group.get(x.optString("id"));
            to.put(o("name", n, "group", g != null ? g : like(n, "^\\W*not ") ? "todo" : CLOSED.matcher(n).find() ? "closed" : DOING.matcher(n).find() ? "doing" : "todo"));
          }
          k.put("options", to);
          if (!c.isNull("default_option")) k.put("first", c.optString("default_option"));
        }
        default -> { continue; }
      }
      props.put(k);
    }
    String name = Notion.plain(ds.optJSONArray("title")).trim();
    return o("id", ds.getString("id"), "name", name.isEmpty() ? "Untitled" : name, "props", props);
  }

  /** The properties that can play a part, the likeliest first. */
  static List<JSONObject> fit(JSONObject base, String part) {
    List<JSONObject> l = new ArrayList<>();
    for (JSONObject p : each(base.optJSONArray("props"))) {
      String t = p.optString("type"), n = p.optString("name");
      int score = switch (part) {
        case "title" -> t.equals("title") ? 9 : 0;
        case "status" -> t.equals("status") ? 9 : t.equals("select") && like(n, "status|state|stage") && closes(p) ? 8 : t.equals("checkbox") ? like(n, "done|complete|finished") ? 7 : 1 : 0;
        case "due" -> !t.equals("date") ? 0 : like(n, "due|deadline") ? 9 : like(n, "\\b(do|when|date|day)\\b") ? 5 : 1;
        case "date" -> !t.equals("date") ? 0 : like(n, DEADLINE) ? 0 : like(n, "\\b(event )?(date|when|day)\\b") ? 9 : 5;
        case "by" -> t.equals("date") && like(n, DEADLINE) ? 9 : 0;
        case "place" -> words(t) && like(n, "\\b(venue|place|location|where|address)\\b") ? 9 : 0;
        case "minutes" -> t.equals("number") && like(n, "\\b(focus|minutes?|mins?)\\b") && !like(n, "estimat|\\best\\b|plan") ? 9 : 0;
        case "priority" -> (t.equals("select") || t.equals("status")) && like(n, "priority|importance|urgency") ? 9 : 0;
        case "parent" -> !t.equals("relation") || !same(p.optString("to"), base.optString("id")) ? 0 : like(n, "parent") ? 9 : 0;
        case "often" -> !words(t) ? 0 : like(n, "how often|frequency|\\boften\\b|repeat|schedule|\\bdays\\b|cadence") ? 9 : 0;
        case "self" -> words(t) && like(n, "itself|\\bauto") ? 9 : 0;
        case "state" -> !words(t) ? 0 : like(n, "^\\W*state\\W*$") ? 9 : like(n, "status|stage") ? 7 : 0;
        case "day" -> !t.equals("date") ? 0 : like(n, "\\b(day|date|when|done)\\b") ? 9 : 5;
        case "from" -> words(t) && like(n, "^\\W*(from|source|device)\\W*$") ? 9 : 0;
        default -> 0;
      };
      if (score > 0) { try { l.add(new JSONObject(p.toString()).put("score", score)); } catch (JSONException e) { throw new IllegalStateException(e); } }
    }
    l.sort((a, b) -> b.optInt("score") - a.optInt("score"));
    return l;
  }
  private static final String DEADLINE = "register|registration|rsvp|sign.?up|deadline|closes|\\bdue\\b|\\bby\\b";
  private static boolean closes(JSONObject p) { for (JSONObject x : each(p.optJSONArray("options"))) if (x.optString("group").equals("closed")) return true; return false; }
  static boolean forTasks(JSONObject base) { return !fit(base, "status").isEmpty(); }
  static boolean forEvents(JSONObject base) { return !fit(base, "date").isEmpty(); }

  private static boolean words(String type) { return type.equals("select") || type.equals("status") || type.equals("rich_text"); }
  private static final Pattern HABITS = Pattern.compile("^\\W*(my |all )?habits?( list)?\\W*$", Pattern.CASE_INSENSITIVE), LOG = Pattern.compile("\\bhabits?\\b.*\\b(log|entries|history|check-?ins?)\\b", Pattern.CASE_INSENSITIVE);
  /** A database that can hold the days on which habits were done. */
  static boolean forLog(JSONObject base) { return !fit(base, "day").isEmpty(); }
  /** What the app uses of the list of habits: the name of each property, and its type. */
  static JSONObject habits(JSONObject b) throws JSONException { return parts(b, "often", "self", "state"); }
  /** And of the habit log. habit is its link to the list of habits, if it has one. */
  static JSONObject log(JSONObject b, String habits) throws JSONException {
    JSONObject u = parts(b, "day", "from").put("habit", "");
    for (JSONObject p : each(b.optJSONArray("props"))) if (p.optString("type").equals("relation") && same(p.optString("to"), habits)) u.put("habit", p.optString("name"));
    return u;
  }
  private static JSONObject parts(JSONObject b, String... parts) throws JSONException {
    JSONObject u = o("id", b.getString("id"), "name", b.getString("name"), "title", name(chosen(b, "title", "")));
    for (String part : parts) { JSONObject p = chosen(b, part, ""); u.put(part, name(p)).put(part + "Kind", p == null ? "" : p.optString("type")); }
    return u;
  }

  private static JSONObject chosen(JSONObject base, String part, String pick) {
    List<JSONObject> l = fit(base, part);
    for (JSONObject p : l) if (p.optString("name").equals(pick)) return p;
    return l.isEmpty() ? null : l.get(0);
  }
  private static String name(JSONObject p) { return p == null ? "" : p.optString("name"); }
  private static JSONArray group(JSONObject p, String g) { JSONArray a = new JSONArray(); if (p != null) for (JSONObject x : each(p.optJSONArray("options"))) if (x.optString("group").equals(g)) a.put(x.optString("name")); return a; }

  /** What the Notion code needs: the name of each property, and which statuses mean open, in progress and closed. */
  static JSONObject use(JSONObject base, String projects, JSONObject picks) throws JSONException {
    JSONObject st = chosen(base, "status", picks.optString("status"));
    JSONArray closed = group(st, "closed"), todo = group(st, "todo");
    String done = "", first = st == null ? "" : st.optString("first");
    for (int i = 0; i < closed.length(); i++) if (like(closed.getString(i), "done|complete|finished|attended|went") && done.isEmpty()) done = closed.getString(i);
    if (done.isEmpty() && closed.length() > 0) done = closed.getString(0);
    // An idea is not a project yet, so a new project never starts as one.
    for (int i = 0; first.isEmpty() && i < todo.length(); i++) if (!IDEA.matcher(todo.getString(i)).find()) first = todo.getString(i);
    if (first.isEmpty() && todo.length() > 0) first = todo.getString(0);
    if (st != null && st.optString("type").equals("checkbox")) { done = "Done"; first = "Not started"; closed = new JSONArray().put(done); }
    String project = "";
    for (JSONObject p : each(base.optJSONArray("props"))) if (p.optString("type").equals("relation") && same(p.optString("to"), projects) && (project.isEmpty() || like(p.optString("name"), "project"))) project = p.optString("name");
    JSONArray order = new JSONArray();
    if (st != null) for (JSONObject x : each(st.optJSONArray("options"))) order.put(x.optString("name"));
    JSONObject pr = chosen(base, "priority", ""), pl = chosen(base, "place", "");
    return o("id", base.getString("id"), "name", base.getString("name"), "title", name(chosen(base, "title", "")), "status", name(st), "kind", st == null ? "" : st.optString("type"),
        "closed", closed, "doing", group(st, "doing"), "order", order, "done", done, "first", first, "due", name(chosen(base, "due", picks.optString("due"))),
        "priority", name(pr), "priorityKind", pr == null ? "" : pr.optString("type"), "project", project, "parent", name(chosen(base, "parent", "")), "minutes", name(chosen(base, "minutes", "")),
        "date", name(chosen(base, "date", "")), "by", name(chosen(base, "by", "")), "place", name(pl), "placeKind", pl == null ? "" : pl.optString("type"), "stages", stages(st, done, first));
  }

  /** The four stages of a project, an idea before them, and dropped, each with the status that the database has for it. One without a status is left out. */
  private static JSONObject stages(JSONObject st, String done, String first) throws JSONException {
    JSONObject to = new JSONObject();
    if (st == null) return to;
    if (st.optString("type").equals("checkbox")) return to.put("active", first).put("finished", done);
    for (JSONObject x : each(st.optJSONArray("options"))) {
      String n = x.optString("name"), g = x.optString("group"), k = g.equals("closed") ? GONE.matcher(n).find() ? "dropped" : "" : IDEA.matcher(n).find() ? "idea" : like(n, "paused?|on hold") ? "paused" : RESTING.matcher(n).find() ? "" : g.equals("doing") ? "active" : "planned";
      if (!k.isEmpty() && (!to.has(k) || k.equals("planned") && n.equals(first))) to.put(k, n);
    }
    return done.isEmpty() ? to : to.put("finished", done);
  }
  /** Which of the four, or idea, a status belongs to. */
  static String stage(JSONObject use, String status) {
    return has(use.optJSONArray("closed"), status) ? "finished" : IDEA.matcher(status).find() ? "idea" : RESTING.matcher(status).find() ? "paused" : has(use.optJSONArray("doing"), status) || use.optString("kind").equals("checkbox") ? "active" : "planned";
  }
  /** What a status says of an event: done, skip, maybe (not decided yet) or open. */
  static String event(JSONObject use, String status) {
    return status.isEmpty() ? "open" : status.equals(use.optString("done")) ? "done" : has(use.optJSONArray("closed"), status) ? "skip" : MAYBE.matcher(status).find() ? "maybe" : "open";
  }

  /** The status for a task that turned out to be none, or "". */
  static String dropped(JSONObject use) { JSONArray c = use.optJSONArray("closed"); for (int i = 0; c != null && i < c.length(); i++) if (GONE.matcher(c.optString(i)).find()) return c.optString(i); return ""; }
  /** A paused or finished project is folded away. */
  static boolean old(JSONObject use, String status) { return has(use.optJSONArray("closed"), status) || RESTING.matcher(status).find(); }
  static boolean has(JSONArray a, String s) { for (int i = 0; a != null && i < a.length(); i++) if (a.optString(i).equals(s)) return true; return false; }

  /** The database that is plainly meant for tasks, projects or events, or "" if a person has to say. */
  static String guess(List<JSONObject> bases, String what) {
    if (what.startsWith("habit")) {
      String id = "";
      for (JSONObject b : bases) if (what.equals("habits") ? HABITS.matcher(b.optString("name")).find() : LOG.matcher(b.optString("name")).find() && forLog(b)) { if (!id.isEmpty()) return ""; id = b.optString("id"); }
      return id;
    }
    String exact = switch (what) { case "tasks" -> "^\\W*(my |all )?(tasks?|to-?dos?|to do( list)?)\\W*$"; case "events" -> "^\\W*(my |all )?events?\\W*$"; default -> "^\\W*(my |all )?projects?\\W*$"; },
        near = switch (what) { case "tasks" -> "\\btasks?\\b|to-?do"; case "events" -> "\\bevents?\\b"; default -> "\\bprojects?\\b"; };
    for (String words : new String[]{exact, near}) {
      String id = ""; int n = 0;
      for (JSONObject b : bases) if (fits(b, what) && like(b.optString("name"), words)) { id = b.optString("id"); n++; }
      if (n == 1) return id;
      if (n > 1) return "";
    }
    return "";
  }
  static boolean fits(JSONObject base, String what) { return what.equals("tasks") ? forTasks(base) : !what.equals("events") || forEvents(base); }

  /** 0 is high. Unknown words stand between medium and low. */
  static int rank(String p) { return like(p, "urgent|immediate|critical|asap|highest|\\bp0\\b") ? -1 : like(p, "lowest|low|minor|\\bp[3-9]\\b") ? 3 : like(p, "high|\\bp1\\b") ? 0 : like(p, "medium|normal|\\bp2\\b") ? 1 : 2; }
}
