package app.quickthoughts;

import android.Manifest;
import android.content.*;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import android.security.keystore.*;
import android.util.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.List; import java.util.ArrayList; import java.util.Set; import java.util.HashSet; import java.util.Map; import java.util.HashMap; import java.util.Random; import java.util.Locale;
import java.util.concurrent.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;

/**
 * What the app knows, kept in one private file. Everything a person does goes into the queue first and leaves it
 * only when Drive or Notion has it, so nothing is lost offline or when the app closes.
 */
final class Core {
  private static Core one;
  static synchronized Core get(Context c) { if (one == null) one = new Core(c.getApplicationContext()); return one; }
  static final ExecutorService WORK = Executors.newSingleThreadExecutor();

  final Context ctx;
  private final AtomicFile file;
  private JSONObject s;
  volatile Runnable changed = () -> {};
  volatile String message = "", saved = "";
  volatile boolean refreshing;

  private Core(Context c) {
    ctx = c;
    file = new AtomicFile(new File(c.getFilesDir(), "state.json"));
    try { s = new JSONObject(new String(file.readFully(), StandardCharsets.UTF_8)); }
    catch (FileNotFoundException e) { s = new JSONObject(); }
    catch (Exception e) {
      // Never overwrite a file that can't be read: it may hold notes that are not saved yet.
      file.getBaseFile().renameTo(new File(c.getFilesDir(), "state-" + System.currentTimeMillis() + ".json"));
      s = new JSONObject();
    }
    try {
      for (String k : new String[]{"queue", "entries", "tasks", "projects", "bases"}) if (!s.has(k)) s.put(k, new JSONArray());
      if (!s.has("buttons")) s.put("buttons", new JSONArray().put("Journal").put("Thought"));
      if (!s.has("picks")) s.put("picks", new JSONObject());
      // Up to version 1.5, the kind was the button's name.
      for (int i = 0; i < list("queue").length(); i++) { JSONObject q = list("queue").getJSONObject(i); if (q.optString("kind").matches("journal|thought")) q.put("type", q.getString("kind")).put("kind", "capture"); }
    } catch (JSONException e) { throw new IllegalStateException(e); }
  }
  /** False if the phone could not store it (no room left). */
  private boolean keep() {
    FileOutputStream o = null;
    try { o = file.startWrite(); o.write(s.toString().getBytes(StandardCharsets.UTF_8)); file.finishWrite(o); return true; }
    catch (IOException e) { if (o != null) file.failWrite(o); message = "Your phone could not store this. Is it full?"; return false; }
  }
  private void tell() { changed.run(); Widgets.update(ctx); }

  private JSONArray list(String k) { return s.optJSONArray(k); }
  private static JSONObject by(JSONArray l, String id) { for (int i = 0; i < l.length(); i++) if (l.optJSONObject(i).optString("id").equals(id)) return l.optJSONObject(i); return null; }
  private static void drop(JSONArray l, String id) { for (int i = l.length() - 1; i >= 0; i--) if (l.optJSONObject(i).optString("id").equals(id)) l.remove(i); }

  // ---- What a person does ----

  /** kind: capture (with the name of its button as type), note, task, project, status or due. */
  boolean add(JSONObject item) {
    boolean ok;
    synchronized (this) {
      try {
        long at = System.currentTimeMillis();
        item.put("id", at + "-" + Integer.toHexString(new Random().nextInt(0xffff))).put("at", at).put("state", "waiting");
        String kind = item.getString("kind");
        // A second change to the same thing replaces the first one if that is still waiting.
        if (kind.equals("status") || kind.equals("due")) for (int i = list("queue").length() - 1; i >= 0; i--) {
          JSONObject q = list("queue").getJSONObject(i);
          if (q.optString("kind").equals(kind) && q.optString("task").equals(item.optString("task")) && !q.optBoolean("tried")) list("queue").remove(i);
        }
        list("queue").put(item);
        if (kind.equals("capture"))
          list("entries").put(new JSONObject().put("id", item.getString("id")).put("type", item.getString("type"))
              .put("created", LocalDateTime.ofInstant(Instant.ofEpochMilli(at), ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss"))).put("text", item.getString("text")));
        overlay(list("tasks"), item);
      } catch (JSONException e) { throw new IllegalStateException(e); }
      ok = keep();
    }
    message = ok ? "" : message;
    tell();
    SyncJob.now(ctx);
    WORK.execute(this::flush);
    return ok;
  }
  /** Changes a saved capture. The captures file is written again, and Obsidian's add-on takes over the new text. */
  void edit(String id, String text) {
    synchronized (this) {
      JSONObject e = by(list("entries"), id), q = by(list("queue"), id);
      if (e == null || text.isEmpty()) return;
      try {
        e.put("text", text).put("edited", System.currentTimeMillis());
        if (q != null) q.put("text", text);
        s.put("rewrite", true).put("changed", true);
      } catch (JSONException x) { throw new IllegalStateException(x); }
      message = "";
      keep();
    }
    tell();
    SyncJob.now(ctx);
    WORK.execute(this::flush);
  }
  /** Deletes a saved capture from the phone and the captures file. What Obsidian has taken over already stays there. */
  void erase(String id) {
    synchronized (this) {
      if (by(list("entries"), id) == null) return;
      drop(list("queue"), id); drop(list("entries"), id);
      try { s.put("rewrite", true); } catch (JSONException x) { throw new IllegalStateException(x); }
      message = "";
      keep();
    }
    tell();
    SyncJob.now(ctx);
    WORK.execute(this::flush);
  }
  void finish(String task, boolean done) {
    try {
      String to;
      synchronized (this) {
        JSONObject t = by(list("tasks"), task);
        if (t == null || done == !t.optString("doneOn").isEmpty()) return;
        String was = t.optString("status");
        to = done ? use(true).optString("done", "Done") : was.isEmpty() ? use(true).optString("first", "Not started") : was;
      }
      add(new JSONObject().put("kind", "status").put("task", task).put("status", to).put("done", done));
    } catch (JSONException e) { throw new IllegalStateException(e); }
  }
  void retry(String id) {
    synchronized (this) { JSONObject i = by(list("queue"), id); if (i != null) try { i.put("state", "waiting").remove("why"); } catch (JSONException ignored) { } keep(); }
    message = ""; tell(); WORK.execute(this::flush);
  }
  void remove(String id) {
    synchronized (this) {
      JSONObject i = by(list("queue"), id);
      drop(list("queue"), id); drop(list("entries"), id); drop(list("tasks"), "new-" + id);
      keep();
    }
    tell(); WORK.execute(this::refresh);
  }

  /** Shows a waiting change in the task list before Notion has it. */
  private static void overlay(JSONArray tasks, JSONObject i) throws JSONException {
    JSONObject t = by(tasks, i.optString("task"));
    switch (i.getString("kind")) {
      case "status" -> { if (t != null) t.put("doneOn", i.optBoolean("done", i.getString("status").equals("Done")) ? LocalDate.now().toString() : ""); }
      case "due" -> { if (t != null) t.put("due", i.getString("day")); }
      case "task" -> { if (by(tasks, "new-" + i.getString("id")) == null) tasks.put(new JSONObject().put("id", "new-" + i.getString("id")).put("name", i.getString("text")).put("due", i.optString("day")).put("status", "").put("priority", "").put("parent", i.optString("parent"))
          .put("projects", i.optString("project").isEmpty() ? new JSONArray() : new JSONArray().put(i.getString("project")))); }
      default -> { }
    }
  }

  // ---- Sending ----

  private final Object sending = new Object();

  /** Sends what waits, oldest first. True if nothing is left to try again. */
  boolean flush() {
    synchronized (sending) {
      boolean left = false;
      if (!inbox()) left = true;
      Notion n = notion();
      Set<String> held = new HashSet<>();
      while (n != null) {
        JSONObject i = null;
        synchronized (this) {
          for (int k = 0; k < list("queue").length() && i == null; k++) {
            JSONObject q = list("queue").optJSONObject(k);
            String task = q.optString("task");
            if (!q.optString("state").equals("waiting") || q.optString("kind").equals("capture") || !ready(q) || held.contains(q.optString("id"))) continue;
            if (task.startsWith("new-") || q.optString("parent").startsWith("new-")) { held.add(q.optString("id")); continue; } // its task is not in Notion yet
            i = q;
          }
          if (i == null) break;
        }
        try {
          boolean again = i.optBoolean("tried");
          synchronized (this) { i.put("tried", true); keep(); }
          send(n, i, again);
          synchronized (this) { drop(list("queue"), i.getString("id")); keep(); }
          message = "";
          String k = i.getString("kind");
          saved = k.equals("note") ? "Saved to " + i.optString("projectName") + "." : k.equals("task") ? "Task saved." : k.equals("project") ? "Project saved." : "";
          held.clear();
          tell(); saved = "";
        } catch (Notion.Refused e) {
          message = e.getMessage();
          if (e.later || e.status == 401) { left = e.later; tell(); break; }
          synchronized (this) { try { i.put("state", "failed").put("why", e.getMessage()); } catch (JSONException ignored) { } keep(); }
          tell();
        } catch (IOException e) { left = true; tell(); break; } // offline: the job tries again by itself
        catch (InterruptedException e) { return false; }
        catch (JSONException e) { Log.w("QuickThoughts", e); synchronized (this) { try { i.put("state", "failed").put("why", "Notion's answer was not understood."); } catch (JSONException ignored) { } keep(); } tell(); }
      }
      return !left;
    }
  }
  private void send(Notion n, JSONObject i, boolean again) throws IOException, Notion.Refused, JSONException, InterruptedException {
    long at = i.getLong("at");
    String zone = ZoneId.systemDefault().getId();
    switch (i.getString("kind")) {
      case "status" -> n.setStatus(i.getString("task"), i.getString("status"));
      case "due" -> n.setDue(i.getString("task"), i.getString("day"));
      case "task" -> {
        String id = n.newTask(i.getString("text"), i.optString("day"), i.optString("project"), i.optString("parent"), at, again), was = "new-" + i.getString("id");
        synchronized (this) {
          JSONObject t = by(list("tasks"), was);
          if (t != null) t.put("id", id);
          for (int k = 0; k < list("queue").length(); k++) { JSONObject q = list("queue").getJSONObject(k); if (q.optString("task").equals(was)) q.put("task", id); if (q.optString("parent").equals(was)) q.put("parent", id); }
          for (int k = 0; k < list("tasks").length(); k++) { JSONObject q = list("tasks").getJSONObject(k); if (q.optString("parent").equals(was)) q.put("parent", id); }
        }
      }
      case "project" -> addProject(n.newProject(i.getString("text"), at, again, zone), i.getString("text"));
      case "note" -> {
        if (i.optString("project").isEmpty()) {
          String id = n.newProject(i.getString("projectName"), at, again, zone);
          synchronized (this) { i.put("project", id).put("fresh", true); addProject(id, i.getString("projectName")); keep(); } // kept at once, so it is never made twice
        }
        n.addNote(i.getString("project"), when(at), i.getString("text"), i.optBoolean("fresh"), again);
      }
      default -> { }
    }
  }
  private synchronized void addProject(String id, String name) throws JSONException {
    if (by(list("projects"), id) == null) list("projects").put(new JSONObject().put("id", id).put("name", name).put("status", "").put("old", false).put("order", 1));
  }
  static String when(long at) {
    ZonedDateTime d = Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault());
    return d.format(DateTimeFormatter.ofPattern("d MMM yyyy, h:mm ", Locale.ENGLISH)) + (d.getHour() < 12 ? "am" : "pm");
  }

  /** Writes the captures file that Obsidian's add-on reads. It holds every entry of the last 90 days, so a repeat does no harm.
   *  Older ones leave the file at the next save, but stay on the phone, and an edit puts one back so that the add-on sees it. The add-on takes no notice of a line that is gone. */
  private boolean inbox() {
    String uri; boolean changed; StringBuilder b = new StringBuilder(); List<String> ids = new ArrayList<>(); String last = "";
    synchronized (this) {
      for (int k = 0; k < list("queue").length(); k++) { JSONObject q = list("queue").optJSONObject(k); if (q.optString("kind").equals("capture")) { ids.add(q.optString("id")); last = q.optString("type"); } }
      uri = s.optString("inbox");
      if (ids.isEmpty() && !s.optBoolean("rewrite")) return true;
      if (uri.isEmpty()) return true; // waits for the person to choose the file
      JSONArray e = list("entries");
      while (e.length() > 2000) e.remove(0);
      long since = System.currentTimeMillis() - 90L * 24 * 60 * 60 * 1000;
      String day = LocalDateTime.ofInstant(Instant.ofEpochMilli(since), ZoneId.systemDefault()).toString();
      for (int k = 0; k < e.length(); k++) {
        JSONObject x = e.optJSONObject(k);
        if (x.optString("created").compareTo(day) >= 0 || x.optLong("edited") >= since || ids.contains(x.optString("id"))) b.append(x).append('\n');
      }
      changed = s.optBoolean("changed");
      s.remove("rewrite"); s.remove("changed"); // an edit made during the write sets them again
    }
    try (OutputStream o = ctx.getContentResolver().openOutputStream(Uri.parse(uri), "wt")) {
      if (o == null) throw new IOException("no file");
      o.write(b.toString().getBytes(StandardCharsets.UTF_8));
    } catch (SecurityException | FileNotFoundException e) {
      Log.w("QuickThoughts", e);
      again(changed);
      synchronized (this) { s.remove("inbox"); keep(); }
      message = "The captures file can't be opened any more. Choose it again."; tell();
      return true;
    } catch (Exception e) { again(changed); Log.w("QuickThoughts", e); message = "Google Drive did not take the note yet. It will be tried again."; tell(); return false; }
    synchronized (this) { for (String id : ids) drop(list("queue"), id); keep(); }
    message = "";
    saved = ids.isEmpty() ? changed ? "Change saved." : "" : "Saved as " + button(last) + ".";
    tell(); saved = "";
    return true;
  }
  private synchronized void again(boolean changed) { try { s.put("rewrite", true); if (changed) s.put("changed", true); } catch (JSONException ignored) { } keep(); }
  void setInbox(Uri u) {
    synchronized (this) { try { s.put("inbox", u.toString()).put("rewrite", true); } catch (JSONException ignored) { } keep(); }
    message = ""; tell(); WORK.execute(this::flush);
  }

  // ---- Reading ----

  void refresh() {
    flush();
    Notion n = notion();
    if (n == null) { tell(); return; }
    refreshing = true; changed.run();
    try {
      if (!known()) { look(n); n = notion(); flush(); }
      JSONArray t, p;
      try { t = tasks(n); p = projects(n); }
      catch (Notion.Refused e) {
        // A property may have a new name, or a database may be gone.
        if (e.status != 400 && e.status != 404) throw e;
        look(n); n = notion(); t = tasks(n); p = projects(n);
      }
      synchronized (this) {
        JSONArray old = list("tasks");
        String today = LocalDate.now().toString();
        // Tasks ticked today stay on show, crossed out, until tomorrow.
        for (int i = 0; i < old.length(); i++) { JSONObject o = old.getJSONObject(i); if (o.optString("doneOn").equals(today) && by(t, o.getString("id")) == null && !o.getString("id").startsWith("new-")) t.put(o); }
        for (int i = 0; i < list("queue").length(); i++) overlay(t, list("queue").getJSONObject(i));
        s.put("tasks", t).put("projects", p).put("read", System.currentTimeMillis());
        keep();
      }
      message = "";
    } catch (Notion.Refused e) { message = e.getMessage(); }
    catch (IOException e) { message = "Could not reach Notion. Showing the last list."; }
    catch (JSONException e) { Log.w("QuickThoughts", e); message = "Notion's answer was not understood. Has a database changed?"; }
    finally { refreshing = false; tell(); }
  }
  private JSONArray tasks(Notion n) throws IOException, Notion.Refused, JSONException { return use(true).has("id") ? n.tasks() : new JSONArray(); }
  private JSONArray projects(Notion n) throws IOException, Notion.Refused, JSONException { return use(false).has("id") ? n.projects() : new JSONArray(); }

  // ---- Which databases ----

  /** Databases change, so the app looks again after a day. */
  private synchronized boolean known() { return System.currentTimeMillis() - s.optLong("looked") < 24 * 3600 * 1000L; }
  /** Asks Notion which databases the key can open. The first time, it picks the ones plainly meant. */
  private void look(Notion n) throws IOException, Notion.Refused, JSONException {
    JSONArray b = n.bases();
    synchronized (this) {
      s.put("bases", b);
      List<JSONObject> l = new ArrayList<>();
      for (int i = 0; i < b.length(); i++) l.add(b.getJSONObject(i));
      JSONObject picks = s.getJSONObject("picks");
      for (String k : new String[]{"tasks", "projects"}) if (!picks.has(k) || !picks.getString(k).isEmpty() && by(b, picks.getString(k)) == null) {
        String id = Schema.guess(l, k.equals("tasks"));
        if (id.isEmpty()) picks.remove(k); else picks.put(k, id);
      }
      s.put("looked", System.currentTimeMillis());
      keep();
    }
  }
  /** What the app uses of the chosen database for tasks or projects. Empty if none is chosen. */
  private synchronized JSONObject use(boolean tasks) {
    JSONObject picks = s.optJSONObject("picks"), b = by(list("bases"), picks.optString(tasks ? "tasks" : "projects"));
    try { return b == null ? new JSONObject() : Schema.use(b, picks.optString("projects"), tasks ? picks : new JSONObject()); } catch (JSONException e) { throw new IllegalStateException(e); }
  }
  /** Whether the database that a waiting change needs is known. */
  private boolean ready(JSONObject q) {
    return switch (q.optString("kind")) { case "task", "status", "due" -> use(true).has("id"); case "project" -> use(false).has("id"); case "note" -> !q.optString("project").isEmpty() || use(false).has("id"); default -> true; };
  }
  boolean choosing() { synchronized (this) { return s.has("looked") && !use(true).has("id"); } }
  /** what: tasks or projects, with a database's id or "" for none; or status or due, with a property's name. */
  void pick(String what, String value) {
    synchronized (this) {
      try {
        JSONObject p = s.getJSONObject("picks").put(what, value);
        if (what.equals("tasks")) { p.remove("status"); p.remove("due"); }
        if (what.equals("projects")) s.put("projects", new JSONArray()); else s.put("tasks", new JSONArray());
        keep();
      } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    message = ""; tell(); WORK.execute(this::refresh);
  }
  void lookAgain() { WORK.execute(() -> { synchronized (this) { s.remove("looked"); } refresh(); }); }
  private JSONObject choices() throws JSONException {
    JSONObject t = use(true), p = use(false), r = new JSONObject().put("looked", s.has("looked")).put("sub", !t.optString("parent").isEmpty()).put("due", !t.optString("due").isEmpty());
    JSONArray all = new JSONArray(), parts = new JSONArray();
    for (int i = 0; i < list("bases").length(); i++) { JSONObject b = list("bases").getJSONObject(i); all.put(new JSONObject().put("id", b.getString("id")).put("name", b.getString("name")).put("tasks", Schema.forTasks(b))); }
    if (t.has("id")) for (String part : new String[]{"status", "due"}) {
      JSONArray names = new JSONArray();
      for (JSONObject x : Schema.fit(by(list("bases"), t.getString("id")), part)) names.put(x.getString("name"));
      if (names.length() > 1) parts.put(new JSONObject().put("part", part).put("value", t.optString(part)).put("options", names));
    }
    return r.put("all", all).put("parts", parts).put("tasks", t.optString("name")).put("projects", p.optString("name"));
  }

  // ---- The capture buttons ----

  synchronized List<String> buttons() { List<String> l = new ArrayList<>(); for (int i = 0; i < list("buttons").length(); i++) l.add(list("buttons").optString(i)); return l; }
  /** An entry's type is its button's name in small letters. */
  private String button(String type) { for (String b : buttons()) if (b.toLowerCase(Locale.ROOT).equals(type)) return b; return type.isEmpty() ? type : type.substring(0, 1).toUpperCase(Locale.ROOT) + type.substring(1); }
  /** A colour for each button, 0 to 3. It stays with the button when the order changes. */
  synchronized List<Integer> looks() { return looks(s.optJSONArray("looks"), list("buttons").length()); }
  private static List<Integer> looks(JSONArray from, int n) {
    List<Integer> l = new ArrayList<>();
    for (int i = 0; i < n; i++) {
      int c = from == null ? i : from.optInt(i, -1);
      if (c < 0 || c > 3 || l.contains(c)) for (c = 0; l.contains(c); ) c++;
      l.add(c);
    }
    return l;
  }
  void setButtons(JSONArray names, JSONArray looks) {
    JSONArray to = new JSONArray(), colours = new JSONArray(); Set<String> seen = new HashSet<>();
    for (int i = 0; i < names.length() && to.length() < 4; i++) { String n = names.optString(i).trim(); if (!n.isEmpty() && seen.add(n.toLowerCase(Locale.ROOT))) { to.put(n); colours.put(looks == null ? i : looks.optInt(i, -1)); } }
    if (to.length() == 0) return;
    synchronized (this) { try { s.put("buttons", to).put("looks", new JSONArray(looks(colours, to.length()))); } catch (JSONException e) { throw new IllegalStateException(e); } keep(); }
    tell();
  }

  JSONObject notes(String project) {
    JSONObject r = new JSONObject();
    try {
      r.put("project", project);
      Notion n = notion();
      if (n != null) r.put("list", n.notes(project));
    } catch (Exception e) { try { r.put("error", e instanceof Notion.Refused ? e.getMessage() : "Could not reach Notion."); } catch (JSONException ignored) { } }
    return r;
  }

  /** The next event left today, from the phone's own calendar. */
  JSONObject event() {
    if (!calendar()) return null;
    long now = System.currentTimeMillis(), end = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli();
    Uri.Builder u = CalendarContract.Instances.CONTENT_URI.buildUpon();
    ContentUris.appendId(u, now); ContentUris.appendId(u, end - 1);
    String where = "visible=1 AND allDay=0 AND begin>=" + now + " AND begin<" + end + " AND eventStatus IS NOT 2 AND selfAttendeeStatus IS NOT 2";
    try (Cursor c = ctx.getContentResolver().query(u.build(), new String[]{"title", "begin"}, where, null, "begin ASC")) {
      if (c == null || !c.moveToFirst()) return null;
      String t = c.getString(0);
      ZonedDateTime d = Instant.ofEpochMilli(c.getLong(1)).atZone(ZoneId.systemDefault());
      return new JSONObject().put("name", t == null || t.isEmpty() ? "Busy" : t).put("time", d.format(DateTimeFormatter.ofPattern("h:mm ", Locale.ENGLISH)) + (d.getHour() < 12 ? "am" : "pm"));
    } catch (Exception e) { Log.w("QuickThoughts", e); return null; }
  }
  boolean calendar() { return ctx.checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED; }
  boolean connected() { synchronized (this) { return s.has("key"); } }
  List<JSONObject> today(int max) {
    synchronized (this) {
      try {
        List<JSONObject> copy = new ArrayList<>();
        for (JSONObject t : Day.tasks(list("tasks"), LocalDate.now(), ZoneId.systemDefault(), max)) copy.add(new JSONObject(t.toString()));
        return copy;
      } catch (JSONException e) { return new ArrayList<>(); }
    }
  }
  int overdue() { synchronized (this) { return Day.overdue(list("tasks"), LocalDate.now(), ZoneId.systemDefault()); } }

  /** What the page shows. The Notion key is never in it. */
  String view() {
    JSONObject ev = event();
    synchronized (this) {
      try {
        JSONArray ids = new JSONArray(), q = new JSONArray(), recent = new JSONArray(), e = list("entries");
        // The last 50 of each folder.
        Map<String, Integer> shown = new HashMap<>();
        for (int i = e.length() - 1; i >= 0 && recent.length() < 250; i--) if (shown.merge(e.getJSONObject(i).optString("type"), 1, Integer::sum) <= 50) recent.put(e.get(i));
        for (JSONObject t : Day.tasks(list("tasks"), LocalDate.now(), ZoneId.systemDefault(), 3)) ids.put(t.getString("id"));
        for (int i = 0; i < list("queue").length(); i++) q.put(list("queue").get(i));
        return new JSONObject().put("buttons", list("buttons")).put("looks", new JSONArray(looks())).put("db", choices()).put("queue", q).put("recent", recent).put("tasks", list("tasks")).put("projects", list("projects")).put("today", ids).put("overdue", Day.overdue(list("tasks"), LocalDate.now(), ZoneId.systemDefault()))
            .put("event", ev == null ? JSONObject.NULL : ev).put("inbox", !s.optString("inbox").isEmpty()).put("notion", s.has("key")).put("calendar", calendar())
            .put("message", message).put("saved", saved).put("refreshing", refreshing).put("read", s.optLong("read")).toString();
      } catch (JSONException e) { throw new IllegalStateException(e); }
    }
  }

  // ---- The Notion key, encrypted with a key that never leaves the phone's secure store ----

  /** Null if the key works; else what is wrong. */
  String setKey(String key) {
    try {
      JSONArray b = new Notion(Http.notion(key), new JSONObject(), new JSONObject()).bases();
      if (b.length() == 0) return "The key works, but it can't open a database yet. Give it access to yours in Notion.";
      Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
      c.init(Cipher.ENCRYPT_MODE, secret());
      String v = Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(c.doFinal(key.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
      synchronized (this) { s.put("key", v); s.remove("looked"); keep(); }
      return null;
    } catch (Notion.Refused e) { return e.getMessage(); }
    catch (IOException e) { return "Could not reach Notion."; }
    catch (Exception e) { Log.w("QuickThoughts", "The key could not be stored"); return "Your phone could not store the key."; }
  }
  void forgetKey() { synchronized (this) { s.remove("key"); keep(); } tell(); }
  private Notion notion() {
    String v;
    synchronized (this) { v = s.optString("key"); }
    if (v.isEmpty()) return null;
    try {
      String[] p = v.split(":");
      Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
      c.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, Base64.decode(p[0], 0)));
      return new Notion(Http.notion(new String(c.doFinal(Base64.decode(p[1], 0)), StandardCharsets.UTF_8)), use(true), use(false));
    } catch (Exception e) { message = "Connect Notion again."; forgetKey(); return null; }
  }
  private static SecretKey secret() throws Exception {
    KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
    ks.load(null);
    if (ks.getKey("notion", null) instanceof SecretKey k) return k;
    KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
    g.init(new KeyGenParameterSpec.Builder("notion", KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
    return g.generateKey();
  }
}
