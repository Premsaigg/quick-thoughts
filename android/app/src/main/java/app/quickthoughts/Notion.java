package app.quickthoughts;

import java.io.IOException;
import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/** Everything the app does in Notion. Plain Java, with no Android in it. */
final class Notion {
  // Both come from notion.properties, by way of build.sh.
  private static final String TASKS = Databases.TASKS, PROJECTS = Databases.PROJECTS;
  private static final Pattern THOUGHTS = Pattern.compile("\\bThoughts?\\b", Pattern.CASE_INSENSITIVE);

  /** Notion said no. Trying again without a change will not help, unless later is set. */
  static final class Refused extends Exception {
    final int status; final boolean later;
    Refused(int s, String m) { super(m); status = s; later = s == 409 || s == 429 || s >= 500; }
  }

  private final Http http;
  private final long pause;
  Notion(Http h) { this(h, 1200); }
  Notion(Http h, long pause) { http = h; this.pause = pause; }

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

  /** Every open task: {id, name, due, status, priority, projects}. due keeps the time if it has one. */
  JSONArray tasks() throws IOException, Refused, JSONException {
    JSONObject open = o("and", a(o("property", "Status", "status", o("does_not_equal", "Done")), o("property", "Status", "status", o("does_not_equal", "Dropped"))));
    JSONArray out = new JSONArray();
    for (JSONObject p : query(TASKS, open, a(o("property", "Due date", "direction", "ascending")), 500)) out.put(task(p));
    return out;
  }
  static JSONObject task(JSONObject page) throws JSONException {
    JSONObject p = page.getJSONObject("properties");
    JSONObject due = p.getJSONObject("Due date").optJSONObject("date"), st = p.getJSONObject("Status").optJSONObject("status"), pr = p.getJSONObject("Priority").optJSONObject("select");
    JSONArray ids = new JSONArray(), rel = p.getJSONObject("Projects").optJSONArray("relation");
    for (int i = 0; rel != null && i < rel.length(); i++) ids.put(rel.getJSONObject(i).getString("id"));
    String name = plain(p.getJSONObject("Task name").optJSONArray("title")).trim();
    return o("id", page.getString("id"), "name", name.isEmpty() ? "Untitled" : name, "due", due == null ? "" : due.optString("start"),
        "status", st == null ? "" : st.optString("name"), "priority", pr == null ? "" : pr.optString("name"), "projects", ids);
  }

  /** Every project: {id, name, status}. */
  JSONArray projects() throws IOException, Refused, JSONException {
    JSONArray out = new JSONArray();
    for (JSONObject x : query(PROJECTS, null, null, 500)) {
      JSONObject p = x.getJSONObject("properties"), st = p.getJSONObject("Status").optJSONObject("status");
      String name = plain(p.getJSONObject("Summary").optJSONArray("title")).trim();
      if (!name.isEmpty()) out.put(o("id", x.getString("id"), "name", name, "status", st == null ? "" : st.optString("name")));
    }
    return out;
  }

  void setStatus(String task, String status) throws IOException, Refused, JSONException {
    call("PATCH", "pages/" + task, o("properties", o("Status", o("status", o("name", status)))));
  }
  void setDue(String task, String day) throws IOException, Refused, JSONException {
    call("PATCH", "pages/" + task, o("properties", o("Due date", o("date", day.isEmpty() ? JSONObject.NULL : o("start", day)))));
  }

  /** Makes a task. After a lost connection (again), it first looks for the one it may have made. */
  String newTask(String name, String day, String project, long at, boolean again) throws IOException, Refused, JSONException {
    if (again) {
      String was = find(TASKS, "Task name", name, at);
      if (was != null) return was;
    }
    JSONObject p = o("Task name", o("title", text(name)), "Status", o("status", o("name", "Not started")));
    if (!day.isEmpty()) p.put("Due date", o("date", o("start", day)));
    if (!project.isEmpty()) p.put("Projects", o("relation", a(o("id", project))));
    return call("POST", "pages", o("parent", o("type", "data_source_id", "data_source_id", TASKS), "properties", p)).getString("id");
  }
  /** Makes a project from the database's own template. */
  String newProject(String name, long at, boolean again, String zone) throws IOException, Refused, JSONException {
    if (again) {
      String was = find(PROJECTS, "Summary", name, at);
      if (was != null) return was;
    }
    return call("POST", "pages", o("parent", o("type", "data_source_id", "data_source_id", PROJECTS),
        "properties", o("Summary", o("title", text(name)), "Status", o("status", o("name", "Planned"))),
        "template", o("type", "default", "timezone", zone))).getString("id");
  }
  private String find(String source, String title, String name, long at) throws IOException, Refused, JSONException {
    // Notion rounds created times down to the minute.
    String since = java.time.Instant.ofEpochMilli(at - 120000).toString();
    JSONObject f = o("and", a(o("property", title, "title", o("equals", name)), o("timestamp", "created_time", "created_time", o("on_or_after", since))));
    List<JSONObject> r = query(source, f, null, 1);
    return r.isEmpty() ? null : r.get(0).getString("id");
  }

  private List<JSONObject> children(String id) throws IOException, Refused, JSONException {
    List<JSONObject> all = new ArrayList<>();
    String next = "";
    do {
      JSONObject r = call("GET", "blocks/" + id + "/children?page_size=100" + (next.isEmpty() ? "" : "&start_cursor=" + next), null);
      JSONArray x = r.getJSONArray("results");
      for (int i = 0; i < x.length(); i++) all.add(x.getJSONObject(i));
      next = r.optBoolean("has_more") ? r.getString("next_cursor") : "";
    } while (!next.isEmpty() && all.size() < 1000);
    return all;
  }
  private static String words(JSONObject block) {
    JSONObject b = block.optJSONObject(block.optString("type"));
    return b == null ? "" : plain(b.optJSONArray("rich_text"));
  }

  /** The place for notes in a project: the Thoughts heading, its parent, and what stands under it. */
  private static final class Spot { String parent, heading; List<JSONObject> under = new ArrayList<>(); }
  private Spot spot(String parent, int depth) throws IOException, Refused, JSONException {
    List<JSONObject> all = children(parent);
    for (int i = 0; i < all.size(); i++) {
      JSONObject b = all.get(i);
      if (!b.optString("type").startsWith("heading_") || !THOUGHTS.matcher(words(b)).find()) continue;
      Spot s = new Spot();
      s.parent = parent; s.heading = b.getString("id");
      for (int k = i + 1; k < all.size() && !all.get(k).optString("type").startsWith("heading_"); k++) s.under.add(all.get(k));
      return s;
    }
    if (depth < 3) for (JSONObject b : all) if (b.optString("type").startsWith("column")) {
      Spot s = spot(b.getString("id"), depth + 1);
      if (s != null) return s;
    }
    return null;
  }

  /** Adds a note under the project's Thoughts heading, newest first. A page without one gets it at its end. */
  void addNote(String project, String when, String words, boolean fresh, boolean again) throws IOException, Refused, JSONException, InterruptedException {
    Spot s = spot(project, 0);
    // A new page gets its template a moment after it is made.
    for (int k = 0; fresh && s == null && k < 5; k++) { Thread.sleep(pause); s = spot(project, 0); }
    if (again && s != null) for (JSONObject b : s.under) if (words(b).equals(when + " " + words)) return;
    JSONArray rich = new JSONArray();
    text(rich, when, true);
    text(rich, " " + words, false);
    JSONObject item = o("type", "bulleted_list_item", "bulleted_list_item", o("rich_text", rich));
    if (s != null) call("PATCH", "blocks/" + s.parent + "/children", o("children", a(item), "position", o("type", "after_block", "after_block", o("id", s.heading))));
    else call("PATCH", "blocks/" + project + "/children", o("children", a(o("type", "heading_2", "heading_2", o("rich_text", text("💭Thoughts"))), item)));
  }

  /** The latest notes of a project, as plain words. */
  JSONArray notes(String project) throws IOException, Refused, JSONException {
    JSONArray out = new JSONArray();
    Spot s = spot(project, 0);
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

  /** Says whether the key opens both databases. */
  void check() throws IOException, Refused, JSONException {
    call("GET", "data_sources/" + TASKS, null);
    call("GET", "data_sources/" + PROJECTS, null);
  }
}
