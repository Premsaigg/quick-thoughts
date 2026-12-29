package app.quickthoughts;

import java.time.*;
import java.time.format.TextStyle;
import java.util.*;
import org.json.*;

/**
 * The day in a few sentences, for when no brief was written in Notion. Plain Java.
 * A brief is a list of paragraphs, and a paragraph a list of runs: {t: words, id: what they name}. The page colours the names.
 */
final class Brief {
  private final JSONArray paras = new JSONArray();
  private JSONArray para = new JSONArray();

  private Brief say(String words) { return run(words, ""); }
  private Brief run(String words, String id) { if (words.isEmpty()) return this; try { JSONObject r = new JSONObject().put("t", words); para.put(id.isEmpty() ? r : r.put("id", id)); } catch (JSONException e) { throw new IllegalStateException(e); } return this; }
  private void end() { if (para.length() > 0) paras.put(para); para = new JSONArray(); }
  /** Adds a sentence, with a space before it if it is not the first one. */
  private Brief next() { return para.length() > 0 ? say(" ") : this; }
  private static String joint(int i, int n) { return i == 0 ? "" : i == n - 1 ? " and " : ", "; }
  private static final String[] COUNT = {"No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"};
  private static String count(int n) { return n < COUNT.length ? COUNT[n] : "" + n; }
  /** A name that ends its sentence brings its own full stop, question mark or exclamation mark. */
  private static String stop(String name) { return name.matches("(?s).*[.!?…]") ? "" : "."; }
  private static String day(LocalDate d, LocalDate today) { return d.equals(today) ? "today" : d.equals(today.plusDays(1)) ? "tomorrow" : "on " + d.getDayOfWeek().getDisplayName(TextStyle.FULL, Locale.ENGLISH); }
  private static String brief(String clock) { return clock.replace(":00", ""); }

  /** tasks and projects as the app keeps them, each project with its look; events as Day.events gives them; notion as Notion.events does. */
  static JSONArray write(JSONArray tasks, List<JSONObject> events, JSONArray notion, List<JSONObject> projects, LocalDate today, ZoneId z) {
    Brief b = new Brief();
    List<JSONObject> due = new ArrayList<>(), late = new ArrayList<>(), now = new ArrayList<>(), whole = new ArrayList<>(), soon = new ArrayList<>();
    for (int i = 0; i < tasks.length(); i++) { JSONObject t = tasks.optJSONObject(i); if (today.equals(Day.of(t.optString("due"), z)) && (t.optString("doneOn").isEmpty() || t.optString("doneOn").equals(today.toString()))) due.add(t); }
    due.sort(Comparator.comparingInt(t -> Schema.rank(t.optString("priority")))); // a ticked one keeps its place, crossed out
    for (int i = 0; i < tasks.length(); i++) { JSONObject t = tasks.optJSONObject(i); LocalDate d = Day.of(t.optString("due"), z); if (d != null && d.isBefore(today) && t.optString("doneOn").isEmpty()) late.add(t); }
    for (JSONObject e : events) (!e.optString("day").equals(today.toString()) ? soon : e.optString("time").equals(Day.WHOLE) ? whole : now).add(e);

    // What to do first.
    int n = due.size();
    if (n == 0) b.say(now.isEmpty() && whole.isEmpty() && late.isEmpty() ? "A clear day. Nothing is due." : "Nothing is due today.");
    else {
      b.say(n == 1 ? "One thing matters today: " : n <= 3 ? count(n) + " things matter today: " : count(n) + " things are due today. Start with ");
      int m = Math.min(n, 3);
      for (int i = 0; i < m; i++) b.say(joint(i, m)).run(due.get(i).optString("name"), due.get(i).optString("id"));
      b.say(stop(due.get(m - 1).optString("name")));
    }
    b.end();

    // How the day runs.
    if (!whole.isEmpty()) { b.say("All day: "); for (int i = 0; i < whole.size(); i++) b.say(joint(i, whole.size())).run(whole.get(i).optString("name"), whole.get(i).optString("id")); b.say(stop(whole.get(whole.size() - 1).optString("name"))); }
    if (!now.isEmpty()) {
      b.next().say(n > 0 || !whole.isEmpty() ? "You also have " : "You have ");
      for (int i = 0; i < now.size(); i++) b.say(joint(i, now.size())).run(now.get(i).optString("name"), now.get(i).optString("id")).say(" at " + brief(now.get(i).optString("time")));
      b.say(".");
    }
    if (late.size() == 1) b.next().run(late.get(0).optString("name"), late.get(0).optString("id")).say(" is overdue.");
    else if (late.size() > 1) b.next().run(count(late.size()) + " tasks are overdue", "overdue").say(".");
    b.end();

    // What to plan for.
    List<JSONObject> near = new ArrayList<>();
    for (JSONObject e : soon) if (near.size() < 2 && !Day.of(e.optString("day"), z).isAfter(today.plusDays(3))) near.add(e);
    if (!near.isEmpty()) { b.say("Coming up: "); for (int i = 0; i < near.size(); i++) b.say(joint(i, near.size())).run(near.get(i).optString("name"), near.get(i).optString("id")).say(" " + day(Day.of(near.get(i).optString("day"), z), today)); b.say("."); }
    int more = 0;
    for (JSONObject e : Day.closing(notion, today, today.plusDays(6), z)) if (more++ < 2) b.next().say("Sign-up for ").run(e.optString("name"), e.optString("id")).say(" closes " + day(Day.of(e.optString("by"), z), today) + ".");
    for (JSONObject p : projects) if (more < 2 && p.optString("look").equals("No next task")) { more = 2; b.next().run(p.optString("name"), p.optString("id")).say(" has no next task."); }
    b.end();
    return b.paras;
  }

  static String words(JSONArray para) { StringBuilder b = new StringBuilder(); for (int i = 0; i < para.length(); i++) b.append(para.optJSONObject(i).optString("t")); return b.toString().trim(); }
  /** For a notification: the first sentence, and what comes after it. */
  static String[] opening(JSONArray paras) {
    if (paras.length() == 0) return new String[]{"", ""};
    String first = words(paras.optJSONArray(0)), then = paras.length() > 1 ? words(paras.optJSONArray(1)) : "";
    java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?<=[\\p{L}\\p{N}\\p{Pe}\\p{Pf}]{3}[.!?])\\s+(?=[\\p{Lu}\\p{N}])").matcher(first);
    return m.find() ? new String[]{first.substring(0, m.start()), first.substring(m.end()) + (then.isEmpty() ? "" : " " + then)} : new String[]{first, then};
  }
}
