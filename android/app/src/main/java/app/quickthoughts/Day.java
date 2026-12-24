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
  private static int rank(JSONObject t) { return switch (t.optString("priority")) { case "High" -> 0; case "Medium" -> 1; case "Low" -> 3; default -> 2; }; }

  /** At most max tasks: due today by priority, then ones in progress without a day. Ticked ones stay for the day. */
  static List<JSONObject> tasks(JSONArray all, LocalDate today, ZoneId z, int max) {
    List<JSONObject> due = new ArrayList<>(), doing = new ArrayList<>(), done = new ArrayList<>();
    for (int i = 0; i < all.length(); i++) {
      JSONObject t = all.optJSONObject(i);
      LocalDate d = of(t.optString("due"), z);
      if (t.optString("doneOn").equals(today.toString())) done.add(t);
      else if (!t.optString("doneOn").isEmpty()) continue;
      else if (today.equals(d)) due.add(t);
      else if (d == null && t.optString("status").equals("In progress")) doing.add(t);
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
}
