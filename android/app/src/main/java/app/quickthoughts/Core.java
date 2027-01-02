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
import java.util.List; import java.util.Iterator; import java.util.ArrayList; import java.util.Set; import java.util.HashSet; import java.util.Map; import java.util.HashMap; import java.util.Random; import java.util.Locale;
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
      for (String k : new String[]{"queue", "entries", "tasks", "projects", "bases", "events", "briefs", "away", "jots", "notePages", "macs", "macNotes", "gone", "macGone", "off", "habits"}) if (!s.has(k)) s.put(k, new JSONArray());
      for (String k : new String[]{"ticks", "finished", "alerts", "colours", "marks", "macMarks", "ticked", "reminded"}) if (!s.has(k)) s.put(k, new JSONObject());
      // Up to version 4.0, the captures file did not say which folders there are.
      if (!s.has("foldersAt")) s.put("foldersAt", System.currentTimeMillis()).put("rewrite", true);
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
  private void tell() { changed.run(); Widgets.update(ctx); Alerts.still(ctx, this); Alerts.ahead(ctx, this); }

  private JSONArray list(String k) { return s.optJSONArray(k); }
  private static JSONObject by(JSONArray l, String id) { for (int i = 0; i < l.length(); i++) if (l.optJSONObject(i).optString("id").equals(id)) return l.optJSONObject(i); return null; }
  private static void drop(JSONArray l, String id) { for (int i = l.length() - 1; i >= 0; i--) if (l.optJSONObject(i).optString("id").equals(id)) l.remove(i); }

  // ---- What a person does ----

  /** kind: capture (with the name of its button as type), note (of a project), jot (a general note), task, project (or an idea), status, due, stage (of a project), event,
   *  sort (puts a general note somewhere else), rejot (changes its words), unjot (deletes one), habit (a new one), habitset (how it goes on), habitgone or tick (a habit on a day). */
  boolean add(JSONObject item) {
    boolean ok, here = item.optString("kind").matches("habit|habitset|habitgone|tick") && where("habits").equals("here");
    List<JSONObject> self = new ArrayList<>();
    synchronized (this) {
      try {
        long at = System.currentTimeMillis();
        item.put("id", at + "-" + Integer.toHexString(new Random().nextInt(0xffff))).put("at", at).put("state", "waiting");
        String kind = item.getString("kind");
        if (kind.matches("habit|habitset")) item.put("often", Habits.often(item.optString("often")));
        // A second change to the same thing replaces the first one if that is still waiting.
        if (kind.matches("status|due|stage|event|habitset|tick")) for (int i = list("queue").length() - 1; i >= 0; i--) {
          JSONObject q = list("queue").getJSONObject(i);
          if (q.optString("kind").equals(kind) && q.optString("day").equals(kind.equals("tick") ? item.optString("day") : q.optString("day")) && q.optString("task").equals(item.optString("task")) && !q.optBoolean("tried")) list("queue").remove(i);
        }
        if (!here) list("queue").put(item); // habits that are kept on this phone alone are done with at once
        // A note can tick a habit by itself.
        if (kind.equals("capture")) for (JSONObject h : habits()) if (!h.optString("self").isEmpty() && h.optString("self").equals(item.getString("type")) && !h.optString("state").equals("paused") && h.optString("today").equals("t")) self.add(h);
        if (kind.equals("capture"))
          list("entries").put(new JSONObject().put("id", item.getString("id")).put("type", item.getString("type"))
              .put("created", LocalDateTime.ofInstant(Instant.ofEpochMilli(at), ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss"))).put("text", item.getString("text")));
        overlay(item);
      } catch (JSONException e) { throw new IllegalStateException(e); }
      ok = keep();
    }
    message = ok ? "" : message;
    tell();
    SyncJob.now(ctx);
    WORK.execute(this::flush);
    for (JSONObject h : self) tick(h.optString("id"), LocalDate.now().toString(), true, "By itself");
    return ok;
  }
  /** Changes a saved capture. The captures file is written again, and Obsidian's add-on takes over the new text. One from the Mac comes into this phone's file, where the later change counts. */
  void edit(String id, String text) {
    synchronized (this) {
      JSONObject e = by(list("entries"), id), q = by(list("queue"), id), m = by(list("macNotes"), id);
      if (e == null && m == null || text.isEmpty()) return;
      try {
        if (e == null) list("entries").put(e = new JSONObject().put("id", id).put("type", m.getString("type")).put("created", m.getString("created")));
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
  /** Deletes a saved capture from the phone and the captures file, which then says so: Obsidian's add-on removes its copy, unless that was changed there. */
  void erase(String id) {
    synchronized (this) {
      JSONObject e = by(list("entries"), id);
      if (e == null) e = by(list("macNotes"), id);
      if (e == null) return;
      drop(list("queue"), id); drop(list("entries"), id);
      try { list("gone").put(new JSONObject().put("id", id).put("type", e.optString("type")).put("created", e.optString("created")).put("at", System.currentTimeMillis())); s.put("rewrite", true); } catch (JSONException x) { throw new IllegalStateException(x); }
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
        to = done ? use("tasks").optString("done", "Done") : was.isEmpty() ? use("tasks").optString("first", "Not started") : was;
      }
      add(new JSONObject().put("kind", "status").put("task", task).put("status", to).put("done", done));
      // Its times in the calendar go with it.
      for (JSONObject e : events()) if (e.optString("task").equals(task)) {
        JSONObject k; synchronized (this) { k = s.getJSONObject("ticks").optJSONObject(e.optString("id") + "/" + e.optString("day")); }
        if (done ? !e.optBoolean("done") : k != null && k.optString("by").equals(task)) attend(e.optString("id"), e.optString("day"), done, task);
      }
    } catch (JSONException e) { throw new IllegalStateException(e); }
  }
  /** Moves a project to one of the stages, if its database has a status for it. */
  void stage(String project, String stage) {
    String to = use("projects").optJSONObject("stages") == null ? "" : use("projects").optJSONObject("stages").optString(stage);
    if (!to.isEmpty()) try { add(new JSONObject().put("kind", "stage").put("task", project).put("status", to)); } catch (JSONException e) { throw new IllegalStateException(e); }
  }
  /** Ticks an event for one of its days. The last day of one in Notion also sets its status there; the phone's calendar is never changed. */
  void attend(String id, String day, boolean done) { attend(id, day, done, ""); }
  /** by: the task that ticked it, if the person ticked that. */
  private void attend(String id, String day, boolean done, String by) {
    try {
      String to = "", of = "";
      synchronized (this) {
        JSONObject ticks = s.getJSONObject("ticks"), marks = s.getJSONObject("marks"), was = ticks.optJSONObject(id + "/" + day), e = by(list("events"), id), db = use("events");
        boolean last = false;
        for (JSONObject r : events()) if (r.optString("id").equals(id) && r.optString("day").equals(day)) { last = r.optBoolean("last"); of = r.optString("task"); marks.put(mark(r), new JSONArray().put(done ? 1 : 0).put(System.currentTimeMillis())); }
        if (done) ticks.put(id + "/" + day, new JSONObject().put("was", e == null || e.optString("state").equals("done") ? "" : e.optString("status")).put("by", by)); else ticks.remove(id + "/" + day);
        s.put("rewrite", true); // the Mac reads the ticks in the captures file
        for (JSONObject l : new JSONObject[]{ticks, marks}) for (Iterator<String> k = l.keys(); k.hasNext(); ) if (k.next().replaceAll(".*/", "").compareTo(LocalDate.now().minusDays(60).toString()) < 0) k.remove();
        if (e != null && last && !db.optString("status").isEmpty()) {
          String before = was == null ? "" : was.optString("was");
          if (before.isEmpty()) before = db.getJSONArray("doing").length() > 0 ? db.getJSONArray("doing").getString(0) : db.optString("first");
          to = done ? db.optString("done") : before;
        }
        keep();
      }
      // A task with an open part is not finished. What was ticked along with it comes back too.
      if (!done && by.isEmpty() && !of.isEmpty()) finish(of, false);
      if (!to.isEmpty()) add(new JSONObject().put("kind", "event").put("task", id).put("status", to)); else { tell(); SyncJob.now(ctx); WORK.execute(this::flush); }
    } catch (JSONException e) { throw new IllegalStateException(e); }
  }
  /** The name of an event's tick in the files. A calendar gives the same event another id on each device, so its name and time stand for it. */
  private static String mark(JSONObject e) { String id = e.optString("id"); return (id.startsWith("cal-") ? "cal/" + e.optString("name").trim().toLowerCase(Locale.ROOT) + "/" + e.optString("time") : id) + "/" + e.optString("day"); }
  void retry(String id) {
    synchronized (this) { JSONObject i = by(list("queue"), id); if (i != null) try { i.put("state", "waiting").remove("why"); } catch (JSONException ignored) { } keep(); }
    message = ""; tell(); WORK.execute(this::flush);
  }
  void remove(String id) {
    synchronized (this) {
      JSONObject i = by(list("queue"), id);
      drop(list("queue"), id); drop(list("entries"), id); drop(list("tasks"), "new-" + id); drop(list("habits"), "new-" + id);
      keep();
    }
    tell(); WORK.execute(this::refresh);
  }

  // ---- Habits ----

  /** Where the habits are: "here" for this phone alone, "notion", or "" until the person has said it. */
  private synchronized String where(String what) { String p = s.optJSONObject("picks").optString("habits"); return p.equals("here") ? p : !what.isEmpty() && use("habits").has("id") && use("habitLog").has("id") ? "notion" : ""; }
  /** Every habit with how its last five weeks went. */
  synchronized List<JSONObject> habits() { try { return where("habits").isEmpty() ? new ArrayList<>() : Habits.view(list("habits"), s.getJSONObject("ticked"), LocalDate.now()); } catch (JSONException e) { throw new IllegalStateException(e); } }
  void tick(String id, String day, boolean on, String from) {
    JSONObject h; synchronized (this) { h = by(list("habits"), id); }
    if (h == null || Habits.days(s.optJSONObject("ticked"), id).contains(day) == on) return;
    try { add(new JSONObject().put("kind", "tick").put("task", id).put("name", h.optString("name")).put("day", day).put("on", on).put("from", from)); } catch (JSONException e) { throw new IllegalStateException(e); }
  }
  /** Makes the two lists in Notion: on a page called Habits, else beside the notes or the brief, else on any page that the key can open. */
  void makeHabits() {
    WORK.execute(() -> {
      Notion n = notion();
      if (n == null) return;
      try {
        look(n); // they may be there already
        if (!where("habits").equals("notion")) {
          JSONObject picks = s.getJSONObject("picks");
          List<JSONObject> all = new ArrayList<>(); synchronized (this) { for (int i = 0; i < list("bases").length(); i++) all.add(list("bases").getJSONObject(i)); }
          String a = Schema.guess(all, "habits"), b = Schema.guess(all, "habitLog");
          if (!a.isEmpty() && !b.isEmpty()) { pick("habitLog", b); pick("habits", a); return; }
          JSONArray l = n.pages("Habits", "habits"), any = l.length() > 0 ? l : n.pages("", "");
          String page = l.length() > 0 ? l.getJSONObject(0).getString("id") : !picks.optString("notes").isEmpty() ? picks.getString("notes") : !picks.optString("brief").isEmpty() ? picks.getString("brief") : any.length() > 0 ? any.getJSONObject(0).getString("id") : "";
          if (page.isEmpty()) throw new Notion.Refused(0, "Give the key access to a page in Notion first. The lists go there.");
          JSONArray made = n.makeHabits(page);
          synchronized (this) { for (int i = 0; i < 2; i++) list("bases").put(made.get(i)); s.put("madeHabits", System.currentTimeMillis()); }
          pick("habitLog", made.getJSONObject(1).getString("id"));
          pick("habits", made.getJSONObject(0).getString("id"));
        }
        message = ""; tell();
      } catch (Notion.Refused e) { message = e.getMessage(); tell(); }
      catch (IOException e) { message = "Could not reach Notion."; tell(); }
      catch (JSONException e) { Log.w("QuickThoughts", e); message = "Notion's answer was not understood."; tell(); }
    });
  }
  /** Sends the habits that were kept on this phone to the list that was just chosen. */
  private void moveHabits() throws JSONException {
    JSONArray l = list("habits"); JSONObject days = s.getJSONObject("ticked");
    s.put("habits", new JSONArray()).put("ticked", new JSONObject());
    long at = System.currentTimeMillis();
    for (int i = 0; i < l.length(); i++) {
      JSONObject h = l.getJSONObject(i); String id = at + "-h" + i;
      List<JSONObject> q = new ArrayList<>(List.of(new JSONObject().put("id", id).put("kind", "habit").put("text", h.getString("name")).put("often", h.optString("often")).put("self", h.optString("self")).put("state", "waiting").put("mode", h.optString("state")).put("made", h.optString("made"))));
      int k = 0;
      for (String d : Habits.days(days, h.getString("id"))) q.add(new JSONObject().put("id", id + "-" + k++).put("kind", "tick").put("task", "new-" + id).put("name", h.getString("name")).put("day", d).put("on", true).put("from", "Phone").put("state", "waiting"));
      for (JSONObject x : q) { list("queue").put(x.put("at", at)); overlay(x); }
    }
  }

  /** Shows a waiting change in the lists before Notion has it. */
  private void overlay(JSONObject i) throws JSONException {
    JSONArray tasks = list("tasks");
    JSONObject t = by(tasks, i.optString("task"));
    switch (i.getString("kind")) {
      case "status" -> { if (t != null) t.put("doneOn", i.optBoolean("done", i.getString("status").equals("Done")) ? LocalDate.now().toString() : ""); }
      case "due" -> { if (t != null) t.put("due", i.getString("day")).put("end", i.optString("end")); }
      case "task" -> { if (by(tasks, "new-" + i.getString("id")) == null) tasks.put(new JSONObject().put("id", "new-" + i.getString("id")).put("name", i.getString("text")).put("due", i.optString("day")).put("status", "").put("priority", "").put("parent", i.optString("parent"))
          .put("projects", i.optString("project").isEmpty() ? new JSONArray() : new JSONArray().put(i.getString("project")))); }
      case "stage" -> { JSONObject p = by(list("projects"), i.getString("task")); if (p != null) Notion.project(use("projects"), p, i.getString("status")); }
      case "event" -> { JSONObject e = by(list("events"), i.getString("task")); if (e != null) e.put("status", i.getString("status")).put("state", Schema.event(use("events"), i.getString("status"))); }
      case "sort" -> { JSONObject j = by(list("jots"), i.getString("note")); if (j != null) j.put("type", sorted(i)).put("to", i.optString("made", i.optString("project"))).put("name", i.optString("projectName")).remove("ask"); }
      case "rejot" -> { JSONObject j = by(list("jots"), i.getString("note")); if (j != null) j.put("text", i.getString("text")); }
      case "unjot" -> drop(list("jots"), i.getString("note"));
      case "habit" -> { if (by(list("habits"), "new-" + i.getString("id")) == null) list("habits").put(new JSONObject().put("id", "new-" + i.getString("id")).put("name", i.getString("text")).put("often", i.optString("often")).put("self", i.optString("self")).put("state", i.optString("mode", "active")).put("made", i.optString("made", LocalDate.now().toString()))); }
      case "habitset" -> { JSONObject h = by(list("habits"), i.getString("task")); if (h != null) h.put("often", i.getString("often")).put("self", i.optString("self")).put("state", i.getString("mode")); }
      case "habitgone" -> drop(list("habits"), i.getString("task"));
      case "tick" -> {
        JSONObject all = s.getJSONObject("ticked"); Set<String> d = Habits.days(all, i.getString("task"));
        if (i.getBoolean("on")) d.add(i.getString("day")); else d.remove(i.getString("day"));
        d.removeIf(x -> x.compareTo(LocalDate.now().minusDays(60).toString()) < 0);
        all.put(i.getString("task"), new JSONArray(d));
      }
      default -> { }
    }
  }
  /** What stands before a general note that a person sorted. */
  private static String sorted(JSONObject i) { return switch (i.optString("into")) { case "task" -> "Task"; case "idea" -> "Idea"; case "project" -> i.optString("projectName"); default -> "Kept"; }; }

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
          saved = k.equals("note") ? "Saved to " + i.optString("projectName") + "." : k.equals("task") ? "Task saved." : k.equals("project") ? i.optString("stage").equals("idea") ? "Idea saved." : "Project saved." : k.equals("jot") ? "Note saved." : k.equals("rejot") ? "Change saved." : k.equals("habit") ? "Habit saved." : k.equals("sort") ? "Moved to " + sorted(i) + "." : "";
          if (k.equals("sort") && i.optString("into").equals("note")) saved = "Kept as a note.";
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
      case "stage" -> n.setStage(i.getString("task"), i.getString("status"));
      case "event" -> n.setEvent(i.getString("task"), i.getString("status"));
      case "due" -> n.setDue(i.getString("task"), i.getString("day"), i.optString("end"));
      case "task" -> {
        String id = n.newTask(i.getString("text"), i.optString("day"), i.optString("project"), i.optString("parent"), at, again), was = "new-" + i.getString("id");
        synchronized (this) {
          JSONObject t = by(list("tasks"), was);
          if (t != null) t.put("id", id);
          for (int k = 0; k < list("queue").length(); k++) { JSONObject q = list("queue").getJSONObject(k); if (q.optString("task").equals(was)) q.put("task", id); if (q.optString("parent").equals(was)) q.put("parent", id); }
          for (int k = 0; k < list("tasks").length(); k++) { JSONObject q = list("tasks").getJSONObject(k); if (q.optString("parent").equals(was)) q.put("parent", id); }
        }
      }
      case "project" -> {
        JSONObject stages = use("projects").optJSONObject("stages");
        String st = i.optString("stage").isEmpty() || stages == null ? "" : stages.optString(i.getString("stage"));
        addProject(n.newProject(i.getString("text"), st, at, again, zone), i.getString("text"), st);
      }
      case "jot" -> {
        ZonedDateTime d = Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault());
        String page; synchronized (this) { page = s.getJSONObject("picks").getString("notes"); }
        n.addJot(page, d.toLocalDate(), Day.clock(d), i.getString("text"), again);
        // The note is saved by now, so the list may fail: the next reading brings it.
        try { JSONArray l = n.jots(page, LocalDate.now()); synchronized (this) { s.put("jots", l); } } catch (IOException | Notion.Refused e) { Log.w("QuickThoughts", e); }
      }
      case "sort" -> sort(n, i, at, again, zone);
      case "rejot" -> n.reword(i.getString("note"), i.getString("was"), i.getString("text"));
      case "unjot" -> n.dropBlock(i.getString("note"));
      case "habit" -> {
        String id = n.newHabit(new JSONObject().put("often", i.optString("often")).put("self", i.optString("self")).put("state", i.optString("mode", "active")), i.getString("text"), at, again), was = "new-" + i.getString("id");
        synchronized (this) {
          JSONObject h = by(list("habits"), was), all = s.getJSONObject("ticked");
          if (h != null) h.put("id", id);
          if (all.has(was)) all.put(id, all.remove(was));
          for (int k = 0; k < list("queue").length(); k++) { JSONObject q = list("queue").getJSONObject(k); if (q.optString("task").equals(was)) q.put("task", id); }
        }
      }
      case "habitset" -> n.setHabit(i.getString("task"), new JSONObject().put("often", i.getString("often")).put("self", i.optString("self")).put("state", i.getString("mode")));
      case "habitgone" -> n.dropPage(i.getString("task"));
      case "tick" -> n.tick(i.getString("task"), i.optString("name"), i.getString("day"), i.getBoolean("on"), i.optString("from"));
      case "note" -> {
        if (i.optString("project").isEmpty()) {
          String id = n.newProject(i.getString("projectName"), "", at, again, zone);
          synchronized (this) { i.put("project", id).put("fresh", true); addProject(id, i.getString("projectName"), ""); keep(); } // kept at once, so it is never made twice
        }
        n.addNote(i.getString("project"), when(at), i.getString("text"), i.optBoolean("fresh"), again);
      }
      default -> { }
    }
  }
  /** Makes a general note what the person says it is, writes that into its line, and takes back what the daily run made of it. Each step is kept, so a repeat goes on where it stopped. */
  private void sort(Notion n, JSONObject i, long at, boolean again, String zone) throws IOException, Notion.Refused, JSONException, InterruptedException {
    String into = i.getString("into"), text = i.getString("text"), was = i.optString("was"), old = i.optString("to");
    if (!i.has("made")) {
      String made = "";
      if (into.equals("task")) made = n.newTask(i.optString("short", text), i.optString("due"), "", "", at, again);
      if (into.equals("idea")) { String st = use("projects").optJSONObject("stages") == null ? "" : use("projects").optJSONObject("stages").optString("idea"); made = n.newProject(text, st, at, again, zone); addProject(made, text, st); }
      if (into.equals("project")) { made = i.getString("project"); n.addNote(made, i.optString("when"), text, false, again); }
      synchronized (this) { i.put("made", made); keep(); }
    }
    n.sortJot(i.getString("note"), i.optString("block"), sorted(i), i.optString("time"), text, i.getString("made"), into.equals("project") ? i.getString("projectName") : i.optString("short", text));
    if (was.equals("Unsure")) n.dropUnder(i.getString("note"));
    if (!old.isEmpty() && !old.equals(i.getString("made"))) {
      String t = Schema.dropped(use("tasks")), p = use("projects").optJSONObject("stages") == null ? "" : use("projects").optJSONObject("stages").optString("dropped");
      JSONObject in; synchronized (this) { in = by(list("projects"), old); }
      if (was.equals("Task")) { if (!t.isEmpty()) n.setStatus(old, t); }
      else if (was.equals("Idea")) { if (!p.isEmpty()) n.setStage(old, p); }
      else if (in != null && !was.equals("Update")) n.dropNote(old, i.optString("said", text));
    }
  }
  private synchronized void addProject(String id, String name, String status) throws JSONException {
    if (by(list("projects"), id) == null) list("projects").put(Notion.project(use("projects"), new JSONObject().put("id", id).put("name", name).put("edited", Instant.now().toString()), status.isEmpty() ? use("projects").optString("first") : status));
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
      JSONArray gone = list("gone");
      while (gone.length() > 0 && gone.optJSONObject(0).optLong("at") < since) gone.remove(0);
      if (gone.length() > 0) try { b.append(new JSONObject().put("gone", gone)).append('\n'); } catch (JSONException x) { throw new IllegalStateException(x); }
      // Two lines for the Mac app: the ticks on events, and the folders. Obsidian's add-on takes no notice of them.
      try {
        if (s.getJSONObject("marks").length() > 0) b.append(new JSONObject().put("ticks", s.get("marks"))).append('\n');
        b.append(new JSONObject().put("setup", new JSONObject().put("folders", list("buttons")).put("at", s.optLong("foldersAt")))).append('\n');
      } catch (JSONException x) { throw new IllegalStateException(x); }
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

  // ---- The Mac ----

  /** The files that the Mac app writes in the captures folder, picked once by the person. */
  void setMacs(List<Uri> l) {
    synchronized (this) { try { JSONArray a = new JSONArray(); for (Uri u : l) a.put(u.toString()); s.put("macs", a).remove("macLost"); } catch (JSONException e) { throw new IllegalStateException(e); } keep(); }
    message = ""; tell(); WORK.execute(this::look);
  }
  /** Reads the notes and the ticks that were made on the Mac. They are only shown here. */
  void look() {
    List<String> files = new ArrayList<>();
    synchronized (this) { for (int i = 0; i < list("macs").length(); i++) files.add(list("macs").optString(i)); }
    if (files.isEmpty()) return;
    JSONArray notes = new JSONArray(), lost = new JSONArray(); JSONObject marks = new JSONObject(), remind = null;
    try {
      for (String f : files) try (InputStream in = ctx.getContentResolver().openInputStream(Uri.parse(f))) {
        if (in == null) throw new FileNotFoundException(f);
        ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] part = new byte[16384];
        for (int n; (n = in.read(part)) > 0 && b.size() < 8 << 20; ) b.write(part, 0, n);
        for (String line : b.toString("UTF-8").split("\n")) {
          JSONObject e; try { e = new JSONObject(line); } catch (JSONException x) { continue; }
          JSONObject t = e.optJSONObject("ticks"); JSONArray g = e.optJSONArray("gone");
          if (g != null) for (int i = 0; i < g.length(); i++) if (g.optJSONObject(i) != null) lost.put(g.optJSONObject(i).optString("id"));
          if (t != null) for (Iterator<String> k = t.keys(); k.hasNext(); ) { String m = k.next(); if (t.optJSONArray(m) != null && newer(t.optJSONArray(m), marks.optJSONArray(m))) marks.put(m, t.get(m)); }
          else if (e.has("remind")) { JSONObject r = e.optJSONObject("remind"); if (r != null && (remind == null || r.optString("day").compareTo(remind.optString("day")) >= 0)) remind = r; }
          else if (!e.optString("id").isEmpty() && !e.optString("type").isEmpty() && !e.optString("text").isEmpty() && e.optString("created").length() >= 19)
            notes.put(new JSONObject().put("id", e.getString("id")).put("type", e.getString("type").toLowerCase(Locale.ROOT)).put("created", e.getString("created")).put("text", e.getString("text")).put("edited", e.optLong("edited")).put("mac", true));
        }
      }
      synchronized (this) { s.put("macNotes", notes).put("macGone", lost).put("macMarks", marks).put("macRemind", remind).remove("macLost"); keep(); }
    } catch (SecurityException | FileNotFoundException e) { Log.w("QuickThoughts", e); synchronized (this) { try { s.put("macLost", true); } catch (JSONException x) { throw new IllegalStateException(x); } keep(); } } // what was read before stays on show
    catch (Exception e) { Log.w("QuickThoughts", e); } // offline
    tell();
  }
  /** What the Mac does about a daily reminder: "has" if it is the Mac's, or came there today, "may" if it comes on the device that is in use, else "". */
  synchronized String mac(String what) {
    JSONObject r = s.optJSONObject("macRemind");
    if (r == null || list("macs").length() == 0 || !(r.optJSONArray("what") + "").contains('"' + what + '"')) return "";
    return r.optString("on").equals("mac") || r.optString("day").equals(LocalDate.now().toString()) && (r.optJSONArray("rang") + "").contains('"' + what + '"') ? "has" : "may";
  }
  private static boolean newer(JSONArray a, JSONArray b) { return b == null || a != null && a.optLong(1) > b.optLong(1); }

  // ---- Reading ----

  void refresh() { fromNotion(); look(); }
  private void fromNotion() {
    flush();
    Notion n = notion();
    if (n == null) { tell(); return; }
    refreshing = true; changed.run();
    try {
      if (!known()) { look(n); n = notion(); flush(); }
      Read r;
      try { r = new Read(n); }
      catch (Notion.Refused e) {
        // A property may have a new name, or a database may be gone.
        if (e.status != 400 && e.status != 404) throw e;
        look(n); n = notion(); r = new Read(n);
      }
      JSONArray t = r.tasks;
      synchronized (this) {
        JSONArray old = list("tasks");
        String today = LocalDate.now().toString();
        // Tasks ticked today stay on show, crossed out, until tomorrow.
        for (int i = 0; i < old.length(); i++) { JSONObject o = old.getJSONObject(i); if (o.optString("doneOn").equals(today) && by(t, o.getString("id")) == null && !o.getString("id").startsWith("new-")) t.put(o); }
        s.put("tasks", t).put("projects", r.projects).put("events", r.events).put("finished", r.finished).put("read", System.currentTimeMillis());
        if (r.brief == null) s.remove("brief"); else s.put("brief", r.brief);
        if (r.jots != null) s.put("jots", r.jots);
        if (r.habits != null) s.put("habits", r.habits).put("ticked", r.ticked);
        for (int i = 0; i < list("queue").length(); i++) overlay(list("queue").getJSONObject(i));
        keep();
      }
      message = "";
    } catch (Notion.Refused e) { message = e.getMessage(); }
    catch (IOException e) { message = "Could not reach Notion. Showing the last list."; }
    catch (JSONException e) { Log.w("QuickThoughts", e); message = "Notion's answer was not understood. Has a database changed?"; }
    finally { refreshing = false; tell(); }
  }
  /** One reading of everything that the app shows from Notion. */
  private final class Read {
    final JSONArray tasks, projects, events; JSONObject finished = new JSONObject(), brief, ticked; JSONArray jots, habits;
    Read(Notion n) throws IOException, Notion.Refused, JSONException {
      boolean t = use("tasks").has("id"), p = use("projects").has("id");
      tasks = t ? n.tasks() : new JSONArray();
      projects = p ? n.projects() : new JSONArray();
      events = use("events").has("id") ? n.events(LocalDate.now()) : new JSONArray();
      if (t && p) finished = n.finished();
      String page, notes; synchronized (Core.this) { page = s.optJSONObject("picks").optString("brief"); notes = s.optJSONObject("picks").optString("notes"); }
      // Without its page, the app writes the brief itself.
      if (!page.isEmpty()) try { brief = n.brief(page, ZoneId.systemDefault()); } catch (Notion.Refused e) { if (e.later || e.status == 401) throw e; }
      if (where("habits").equals("notion")) { habits = n.habits(ZoneId.systemDefault()); ticked = n.ticked(habits, Habits.monday(LocalDate.now()).minusWeeks(Habits.WEEKS - 1)); }
      if (!notes.isEmpty()) try { jots = n.jots(notes, LocalDate.now()); } catch (Notion.Refused e) { if (e.later || e.status == 401) throw e; }
    }
  }

  // ---- Which databases ----

  /** Databases change, so the app looks again after a day, and after an hour while there is no events database, brief or page for notes yet. */
  private synchronized boolean known() {
    JSONObject p = s.optJSONObject("picks");
    return s.optInt("schema") == 7 && System.currentTimeMillis() - s.optLong("looked") < (p.has("events") && p.has("brief") && p.has("notes") && p.has("habits") ? 24 : 1) * 3600 * 1000L;
  }
  /** Asks Notion which databases the key can open. The first time, it picks the ones plainly meant. */
  private void look(Notion n) throws IOException, Notion.Refused, JSONException {
    JSONArray b = n.bases(), briefs = n.pages("brief", "brief"), notes = n.pages("notes", "note"), pages = notes.length() > 0 ? notes : n.pages("note", "note");
    synchronized (this) {
      // A page that was chosen by its link may not be in the search yet.
      for (String k : new String[]{"brief", "notes"}) {
        JSONArray found = k.equals("brief") ? briefs : pages;
        JSONObject was = by(list(k.equals("brief") ? "briefs" : "notePages"), s.getJSONObject("picks").optString(k));
        if (was != null && by(found, was.getString("id")) == null) found.put(was);
      }
      // The same goes for the lists of habits, for a day after the app made them.
      if (System.currentTimeMillis() - s.optLong("madeHabits") < 864e5) for (String k : new String[]{"habits", "habitLog"}) {
        JSONObject was = by(list("bases"), s.getJSONObject("picks").optString(k));
        if (was != null && by(b, was.getString("id")) == null) b.put(was);
      }
      s.put("bases", b).put("briefs", briefs).put("notePages", pages).put("schema", 7);
      List<JSONObject> l = new ArrayList<>();
      for (int i = 0; i < b.length(); i++) l.add(b.getJSONObject(i));
      JSONObject picks = s.getJSONObject("picks");
      for (String k : new String[]{"tasks", "projects", "events", "habits", "habitLog"}) if (!picks.has(k) || !picks.getString(k).matches("|here") && by(b, picks.getString(k)) == null) {
        String id = k.startsWith("habit") && picks.optString("habits").equals("here") ? "" : Schema.guess(l, k);
        if (id.isEmpty()) picks.remove(k); else picks.put(k, id);
      }
      if (!picks.has("brief")) for (int i = 0; i < briefs.length(); i++) if (briefs.getJSONObject(i).getString("name").toLowerCase(Locale.ROOT).matches("\\W*daily brief\\W*")) { picks.put("brief", briefs.getJSONObject(i).getString("id")); break; }
      if (!picks.has("notes")) {
        String only = "";
        for (int i = 0; i < pages.length(); i++) if (pages.getJSONObject(i).getString("name").toLowerCase(Locale.ROOT).matches("\\W*notes\\W*")) only = only.isEmpty() ? pages.getJSONObject(i).getString("id") : "?";
        if (!only.isEmpty() && !only.equals("?")) picks.put("notes", only);
      }
      s.put("looked", System.currentTimeMillis());
      keep();
    }
  }
  /** Chooses the page for the brief or the notes by its link. */
  void pickLink(String what, String link) {
    WORK.execute(() -> {
      Notion n = notion();
      if (n == null) return;
      try {
        JSONObject p = n.page(link);
        synchronized (this) { JSONArray l = list(what.equals("brief") ? "briefs" : "notePages"); if (by(l, p.getString("id")) == null) l.put(p); }
        message = "";
        pick(what, p.getString("id"));
      } catch (Notion.Refused e) { message = e.getMessage(); tell(); }
      catch (IOException e) { message = "Could not reach Notion."; tell(); }
      catch (JSONException e) { throw new IllegalStateException(e); }
    });
  }
  /** What the app uses of the chosen database for tasks, projects, events, habits or habitLog. Empty if none is chosen. */
  private synchronized JSONObject use(String what) {
    JSONObject picks = s.optJSONObject("picks"), b = by(list("bases"), picks.optString(what));
    try { return b == null ? new JSONObject() : what.equals("habits") ? Schema.habits(b) : what.equals("habitLog") ? Schema.log(b, picks.optString("habits")) : Schema.use(b, picks.optString("projects"), what.equals("tasks") ? picks : new JSONObject()); } catch (JSONException e) { throw new IllegalStateException(e); }
  }
  /** Whether the database that a waiting change needs is known. */
  private boolean ready(JSONObject q) {
    return switch (q.optString("kind")) { case "task", "status", "due" -> use("tasks").has("id"); case "project", "stage" -> use("projects").has("id"); case "event" -> use("events").has("id"); case "habit", "habitset", "habitgone", "tick" -> where("habits").equals("notion"); case "sort", "rejot", "unjot", "jot" -> !s.optJSONObject("picks").optString("notes").isEmpty(); case "note" -> !q.optString("project").isEmpty() || use("projects").has("id"); default -> true; };
  }
  boolean choosing() { synchronized (this) { return s.has("looked") && !use("tasks").has("id"); } }
  /** what: tasks, projects, events, brief or notes, habits or habitLog, with an id or "" for none ("here" keeps the habits on this phone alone); or status or due, with a property's name. */
  void pick(String what, String value) {
    synchronized (this) {
      try {
        boolean here = where("habits").equals("here");
        JSONObject p = s.getJSONObject("picks").put(what, value);
        if (value.equals("here")) p.remove("habitLog");
        if (here && what.equals("habits") && !value.matches("|here")) moveHabits();
        if (what.equals("tasks")) { p.remove("status"); p.remove("due"); }
        if (what.equals("brief")) s.remove("brief"); else if (what.equals("notes")) s.put("jots", new JSONArray()); else if (what.startsWith("habit")) { if (!here) s.put("habits", new JSONArray()).put("ticked", new JSONObject()); } else s.put(what.matches("projects|events") ? what : "tasks", new JSONArray());
        keep();
      } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    message = ""; tell(); WORK.execute(this::refresh);
  }
  void lookAgain() { WORK.execute(() -> { synchronized (this) { if (s.has("looked")) try { s.put("looked", 0); } catch (JSONException e) { throw new IllegalStateException(e); } } refresh(); }); }
  private JSONObject choices() throws JSONException {
    JSONObject t = use("tasks"), p = use("projects"), r = new JSONObject().put("looked", s.has("looked")).put("sub", !t.optString("parent").isEmpty()).put("due", !t.optString("due").isEmpty());
    JSONArray all = new JSONArray(), parts = new JSONArray();
    for (int i = 0; i < list("bases").length(); i++) { JSONObject b = list("bases").getJSONObject(i); all.put(new JSONObject().put("id", b.getString("id")).put("name", b.getString("name")).put("tasks", Schema.forTasks(b)).put("events", Schema.forEvents(b)).put("log", Schema.forLog(b))); }
    if (t.has("id")) for (String part : new String[]{"status", "due"}) {
      JSONArray names = new JSONArray();
      for (JSONObject x : Schema.fit(by(list("bases"), t.getString("id")), part)) names.put(x.getString("name"));
      if (names.length() > 1) parts.put(new JSONObject().put("part", part).put("value", t.optString(part)).put("options", names));
    }
    JSONObject brief = by(list("briefs"), s.getJSONObject("picks").optString("brief")), notes = by(list("notePages"), s.getJSONObject("picks").optString("notes"));
    return r.put("all", all).put("parts", parts).put("tasks", t.optString("name")).put("projects", p.optString("name")).put("events", use("events").optString("name")).put("habits", use("habits").optString("name")).put("habitLog", use("habitLog").optString("name"))
        .put("briefs", list("briefs")).put("brief", brief == null ? "" : brief.optString("name")).put("notePages", list("notePages")).put("notes", notes == null ? "" : notes.optString("name")).put("stages", p.has("stages") ? p.get("stages") : new JSONObject());
  }

  // ---- The capture buttons ----

  synchronized List<String> buttons() { List<String> l = new ArrayList<>(); for (int i = 0; i < list("buttons").length(); i++) l.add(list("buttons").optString(i)); return l; }
  /** An entry's type is its button's name in small letters. */
  private String button(String type) { for (String b : buttons()) if (b.toLowerCase(Locale.ROOT).equals(type)) return b; return type.isEmpty() ? type : type.substring(0, 1).toUpperCase(Locale.ROOT) + type.substring(1); }
  /** A colour for each button, 0 to 7. It stays with the button when the order changes. */
  synchronized List<Integer> looks() { return looks(s.optJSONArray("looks"), list("buttons").length()); }
  private static List<Integer> looks(JSONArray from, int n) {
    List<Integer> l = new ArrayList<>();
    for (int i = 0; i < n; i++) {
      int c = from == null ? i : from.optInt(i, -1);
      if (c < 0 || c > 7 || l.contains(c)) for (c = 0; l.contains(c); ) c++;
      l.add(c);
    }
    return l;
  }
  void setButtons(JSONArray names, JSONArray looks) {
    JSONArray to = new JSONArray(), colours = new JSONArray(); Set<String> seen = new HashSet<>();
    for (int i = 0; i < names.length() && to.length() < 4; i++) { String n = names.optString(i).trim(); if (!n.isEmpty() && seen.add(n.toLowerCase(Locale.ROOT))) { to.put(n); colours.put(looks == null ? i : looks.optInt(i, -1)); } }
    if (to.length() == 0) return;
    synchronized (this) { try { s.put("buttons", to).put("looks", new JSONArray(looks(colours, to.length()))).put("foldersAt", System.currentTimeMillis()).put("rewrite", true); } catch (JSONException e) { throw new IllegalStateException(e); } keep(); }
    tell(); WORK.execute(this::flush); // the Mac app takes the folders over from the captures file
  }

  /** The colours that show. They match the background (8 to 23, four for each), unless a person chose their own. */
  synchronized List<Integer> shades() {
    if (own()) return looks();
    List<Integer> l = new ArrayList<>();
    for (int i = 0; i < list("buttons").length(); i++) l.add(8 + colour("cover") * 4 + i);
    return l;
  }
  synchronized int shade(String of) { return own() ? colour(of) : 8 + colour("cover") * 4 + (of.equals("tasks") ? 2 : 3); }
  synchronized boolean own() { return s.optJSONObject("colours").optBoolean("own"); }
  /** What a person chose on the Colours page: cover (0 to 3), and for My own tasks and projects (0 to 7). */
  synchronized int colour(String of) { return s.optJSONObject("colours").optInt(of, switch (of) { case "tasks" -> 3; case "projects" -> 2; default -> 0; }); }
  void colours(JSONObject c, JSONArray looks) {
    synchronized (this) {
      try { s.put("colours", new JSONObject().put("cover", c.optInt("cover") & 3).put("tasks", c.optInt("tasks", 3) & 7).put("projects", c.optInt("projects", 2) & 7).put("own", c.optBoolean("own"))).put("looks", new JSONArray(looks(looks, list("buttons").length()))); } catch (JSONException e) { throw new IllegalStateException(e); }
      keep();
    }
    tell();
  }

  // ---- Notifications ----

  /** When each one comes, as 07:00, or "" while it is off: brief, habits, closing or nudge. For event it is the minutes before one begins. */
  synchronized String alert(String what) {
    boolean on = switch (what) { case "event", "closing" -> on("today"); case "brief" -> on("brief") || on("habits"); case "habits" -> on("habits"); case "nudge" -> on("capture"); default -> true; };
    return on ? s.optJSONObject("alerts").optString(what) : "";
  }

  // ---- Pages and sections that are switched off ----

  /** what: capture with notes, today with brief, soon and habits, or projects. A section goes with its page. */
  synchronized boolean on(String what) { return !Schema.has(list("off"), what) && switch (what) { case "notes" -> on("capture"); case "brief", "soon", "habits" -> on("today"); default -> true; }; }
  /** Only hides them: nothing is deleted. */
  void off(JSONArray l) {
    synchronized (this) { try { s.put("off", l); } catch (JSONException e) { throw new IllegalStateException(e); } keep(); }
    Alerts.set(ctx); tell();
  }

  void alert(String what, String at) {
    synchronized (this) { try { s.getJSONObject("alerts").put(what, at.matches(what.equals("event") ? "10|30|60" : "\\d\\d:\\d\\d") ? at : ""); } catch (JSONException e) { throw new IllegalStateException(e); } keep(); }
    Alerts.set(ctx); tell();
  }
  /** How long before an event the reminder comes, or 0 while it is off. */
  private long lead() { String m = alert("event"); return m.isEmpty() ? 0 : Long.parseLong(m) * 60000; }
  /** The events ahead that had no reminder yet. */
  private List<JSONObject> ahead(long now) {
    JSONObject had = s.optJSONObject("reminded");
    boolean status = !use("events").optString("status").isEmpty();
    List<JSONObject> l = Day.starts(list("events"), phone(), s.optJSONObject("ticks"), now, ZoneId.systemDefault());
    l.removeIf(e -> { JSONArray m = tick(e); return had.has(e.optString("key")) || m != null && m.optInt(0) == 1 && !(status && !e.optString("id").startsWith("cal-")); });
    return l;
  }
  /** When the next reminder before an event is due, or 0. One that is due already comes at once. */
  synchronized long nextAhead(long now) { long lead = lead(); if (lead > 0) for (JSONObject e : ahead(now)) return Math.max(now + 1000, e.optLong("starts") - lead); return 0; }
  /** The events to remind of now. Each comes once, unless its time or name changes. */
  synchronized List<JSONObject> remind(long now) {
    List<JSONObject> l = new ArrayList<>();
    long lead = lead();
    if (lead == 0) return l;
    JSONObject had = s.optJSONObject("reminded");
    for (Iterator<String> k = had.keys(); k.hasNext(); ) if (had.optLong(k.next()) < now) k.remove();
    for (JSONObject e : ahead(now)) if (e.optLong("starts") - lead <= now) { try { had.put(e.optString("key"), e.optLong("starts")); } catch (JSONException x) { throw new IllegalStateException(x); } l.add(e); }
    keep();
    return l;
  }
  /** Whether nothing was written since midnight, on the phone or on the Mac. */
  synchronized boolean quiet() { for (JSONObject e : captures()) if (e.optString("created").startsWith(LocalDate.now().toString())) return false; return true; }
  private List<JSONObject> captures() { return Day.captures(list("entries"), list("macNotes"), list("gone"), list("macGone")); }
  /** Events whose sign-up closes tomorrow. */
  synchronized List<JSONObject> closing() { LocalDate d = LocalDate.now().plusDays(1); return Day.closing(list("events"), d, d, ZoneId.systemDefault()); }

  JSONObject notes(String project) {
    JSONObject r = new JSONObject();
    try {
      r.put("project", project);
      Notion n = notion();
      if (n != null) r.put("list", n.notes(project));
    } catch (Exception e) { try { r.put("error", e instanceof Notion.Refused ? e.getMessage() : "Could not reach Notion."); } catch (JSONException ignored) { } }
    return r;
  }

  // ---- Events ----

  void calendarChanged() { tell(); }
  /** The phone's own calendars: {id, name, account, on}. */
  private JSONArray calendars() {
    JSONArray to = new JSONArray();
    if (!calendar()) return to;
    try (Cursor c = ctx.getContentResolver().query(CalendarContract.Calendars.CONTENT_URI, new String[]{"_id", "calendar_displayName", "account_name"}, "visible=1", null, "account_name ASC, calendar_displayName ASC")) {
      while (c != null && c.moveToNext()) { String id = c.getString(0); to.put(new JSONObject().put("id", id).put("name", c.getString(1)).put("account", c.getString(2)).put("on", !Schema.has(list("away"), id))); }
    } catch (Exception e) { Log.w("QuickThoughts", e); }
    return to;
  }
  void showCalendar(String id, boolean on) {
    synchronized (this) {
      JSONArray away = new JSONArray();
      for (int i = 0; i < list("away").length(); i++) if (!list("away").optString(i).equals(id)) away.put(list("away").optString(i));
      if (!on) away.put(id);
      try { s.put("away", away); } catch (JSONException e) { throw new IllegalStateException(e); }
      keep();
    }
    tell();
  }
  /** What the phone's calendars have from today to two weeks ahead. */
  private JSONArray phone() {
    JSONArray to = new JSONArray();
    if (!calendar()) return to;
    ZoneId z = ZoneId.systemDefault();
    long begin = LocalDate.now().atStartOfDay(z).toInstant().toEpochMilli(), end = LocalDate.now().plusDays(Day.AHEAD + 1).atStartOfDay(z).toInstant().toEpochMilli() - 1;
    Uri.Builder u = CalendarContract.Instances.CONTENT_URI.buildUpon();
    ContentUris.appendId(u, begin); ContentUris.appendId(u, end);
    String where = "visible=1 AND eventStatus IS NOT 2 AND selfAttendeeStatus IS NOT 2";
    try (Cursor c = ctx.getContentResolver().query(u.build(), new String[]{"event_id", "title", "begin", "end", "allDay", "calendar_id", "description", "eventLocation"}, where, null, "begin ASC")) {
      while (c != null && c.moveToNext()) {
        if (Schema.has(list("away"), c.getString(5))) continue;
        String t = c.getString(1);
        to.put(new JSONObject().put("event", c.getString(0)).put("name", t == null || t.isEmpty() ? "Busy" : t).put("begin", c.getLong(2)).put("end", c.getLong(3)).put("allDay", c.getInt(4) == 1).put("pages", Day.pages(c.getString(6))).put("place", c.getString(7) == null ? "" : c.getString(7)));
      }
    } catch (Exception e) { Log.w("QuickThoughts", e); }
    return to;
  }
  /** What stands under Events. */
  synchronized List<JSONObject> events() {
    List<JSONObject> l = Day.events(list("events"), phone(), s.optJSONObject("ticks"), LocalDate.now(), ZoneId.systemDefault());
    Day.tie(l, list("tasks"));
    boolean status = !use("events").optString("status").isEmpty();
    // The latest tick counts, whichever device it was made on. For the last day of an event in Notion, its status there does.
    for (JSONObject e : l) {
      JSONArray m = tick(e);
      if (m != null && !(status && e.optBoolean("last") && !e.optString("id").startsWith("cal-"))) try { e.put("done", m.optInt(0) == 1); } catch (JSONException x) { throw new IllegalStateException(x); }
    }
    return l;
  }
  private JSONArray tick(JSONObject e) { JSONArray a = s.optJSONObject("marks").optJSONArray(mark(e)), b = s.optJSONObject("macMarks").optJSONArray(mark(e)); return b != null && newer(b, a) ? b : a; }
  boolean calendar() { return ctx.checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED; }
  boolean connected() { synchronized (this) { return s.has("key"); } }
  /** Today for the widget; what comes first has now. */
  synchronized List<JSONObject> day() {
    JSONObject put = s.optJSONObject("later");
    List<String> later = new ArrayList<>();
    if (put != null && put.optString("day").equals(LocalDate.now().toString())) for (int i = 0; i < put.optJSONArray("ids").length(); i++) later.add(put.optJSONArray("ids").optString(i));
    return Day.day(use("tasks").has("id") ? list("tasks") : new JSONArray(), events(), list("projects"), later, System.currentTimeMillis(), ZoneId.systemDefault(), Math.max(Day.SOON, lead()));
  }
  synchronized long turn() { return Day.turn(events(), list("tasks"), ZoneId.systemDefault(), System.currentTimeMillis(), Math.max(Day.SOON, lead())); }
  /** What the person put behind the others with "Not now", for today. */
  void later(JSONArray ids) {
    synchronized (this) { try { s.put("later", new JSONObject().put("day", LocalDate.now().toString()).put("ids", ids)); } catch (JSONException e) { throw new IllegalStateException(e); } keep(); }
    Widgets.update(ctx);
  }

  /** The projects, each with the reason why it needs a look. */
  private List<JSONObject> projects() throws JSONException {
    List<JSONObject> l = new ArrayList<>();
    boolean linked = !use("tasks").optString("project").isEmpty();
    for (int i = 0; i < list("projects").length(); i++) { JSONObject p = new JSONObject(list("projects").getJSONObject(i).toString()); l.add(p.put("look", Day.look(p, list("tasks"), linked, s.getJSONObject("finished"), Instant.now()))); }
    return l;
  }
  /** Today's brief from Notion, or else the app's own: {paras, own}. */
  synchronized JSONObject brief() {
    try {
      JSONObject b = s.optJSONObject("brief");
      if (b != null && b.optString("day").equals(LocalDate.now().toString()) && b.getJSONArray("paras").length() > 0) return new JSONObject().put("paras", b.get("paras")).put("own", false);
      return new JSONObject().put("own", true).put("paras", Brief.write(list("tasks"), events(), list("events"), projects(), LocalDate.now(), ZoneId.systemDefault()));
    } catch (JSONException e) { throw new IllegalStateException(e); }
  }

  /** What the page shows. The Notion key is never in it. */
  String view() {
    synchronized (this) {
      try {
        JSONArray q = new JSONArray(), recent = new JSONArray();
        // The last 50 of each folder, from the phone and the Mac, the newest first.
        Map<String, Integer> shown = new HashMap<>();
        for (JSONObject x : captures()) if (recent.length() < 250 && shown.merge(x.optString("type"), 1, Integer::sum) <= 50) recent.put(x);
        for (int i = 0; i < list("queue").length(); i++) q.put(list("queue").get(i));
        return new JSONObject().put("buttons", list("buttons")).put("looks", new JSONArray(looks())).put("db", choices()).put("queue", q).put("recent", recent).put("tasks", list("tasks")).put("projects", new JSONArray(projects()))
            .put("events", new JSONArray(events())).put("others", list("events")).put("jots", list("jots")).put("habits", new JSONArray(habits())).put("kept", where("habits")).put("off", list("off")).put("brief", brief()).put("calendars", calendars()).put("alerts", s.get("alerts"))
            .put("colours", new JSONObject().put("cover", colour("cover")).put("tasks", colour("tasks")).put("projects", colour("projects")).put("own", own())).put("inbox", !s.optString("inbox").isEmpty()).put("mac", list("macs").length() == 0 ? "" : s.optBoolean("macLost") ? "lost" : "on").put("notion", s.has("key")).put("calendar", calendar())
            .put("message", message).put("saved", saved).put("refreshing", refreshing).put("read", s.optLong("read")).toString();
      } catch (JSONException e) { throw new IllegalStateException(e); }
    }
  }

  // ---- The Notion key, encrypted with a key that never leaves the phone's secure store ----

  /** Null if the key works; else what is wrong. */
  String setKey(String key) {
    try {
      JSONArray b = new Notion(Http.notion(key), new JSONObject(), new JSONObject(), new JSONObject()).bases();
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
  void forgetKey() { synchronized (this) { s.remove("key"); s.remove("brief"); keep(); } tell(); }
  private Notion notion() {
    String v;
    synchronized (this) { v = s.optString("key"); }
    if (v.isEmpty()) return null;
    try {
      String[] p = v.split(":");
      Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
      c.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, Base64.decode(p[0], 0)));
      return new Notion(Http.notion(new String(c.doFinal(Base64.decode(p[1], 0)), StandardCharsets.UTF_8)), use("tasks"), use("projects"), use("events")).with(use("habits"), use("habitLog"));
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
