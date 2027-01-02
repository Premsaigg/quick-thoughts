package app.quickthoughts;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Insets;
import android.net.Uri;
import android.os.*;
import android.provider.*;
import android.speech.*;
import android.util.Log;
import android.view.*;
import android.view.inputmethod.InputMethodManager;
import android.webkit.*;
import java.io.IOException;
import java.util.*;
import org.json.*;

/** Shows the page (assets/index.html) and does for it what a page can't: speech, files, permissions. */
public final class MainActivity extends Activity {
  private static final int FILE = 1, MIC = 2, CALENDAR = 3, ALERTS = 4, MACS = 5;
  private static final String NO_ALERTS = "Allow notifications for Quick thoughts in your phone's settings.";
  private WebView web;
  private Core core;
  private SpeechRecognizer ear;
  private boolean ready, listening;
  private String go = "", shared = "";

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    core = Core.get(this);
    web = new WebView(this);
    WebSettings w = web.getSettings();
    w.setJavaScriptEnabled(true);
    w.setDomStorageEnabled(true); // keeps the draft
    w.setAllowContentAccess(false);
    w.setBlockNetworkLoads(true); // the page itself never goes online
    // The page is the app's own file, and goes nowhere else.
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
      // Android may close the page's own process to free memory. The draft and the queue are stored, so it opens again.
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { ready = false; recreate(); return true; }
    });
    web.addJavascriptInterface(this, "Native");
    // A plain root takes the keyboard's room; the page gets the bars as CSS values and paints behind them.
    android.widget.FrameLayout root = new android.widget.FrameLayout(this);
    root.addView(web);
    paint();
    setContentView(root);
    if (Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
      root.setOnApplyWindowInsetsListener((v, in) -> {
        Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()), ime = in.getInsets(WindowInsets.Type.ime());
        boolean keys = in.isVisible(WindowInsets.Type.ime());
        v.setPadding(bars.left, 0, bars.right, keys ? ime.bottom : 0);
        float d = getResources().getDisplayMetrics().density;
        insets = "qt.insets(" + Math.round(bars.top / d) + "," + (keys ? 0 : Math.round(bars.bottom / d)) + "," + keys + ")";
        js(insets);
        return WindowInsets.CONSUMED;
      });
      root.post(() -> { WindowInsetsController k = getWindow().getInsetsController(); if (k != null) k.setSystemBarsAppearance((getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES ? 0 : WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS); });
    }
    go = from(getIntent());
    // Opened again from the recent apps, or after Android closed it, the old share is not taken twice.
    if (b == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) shared = sharedIn(getIntent());
    web.loadUrl("file:///android_asset/index.html");
    SyncJob.often(this);
    Alerts.set(this);
  }
  /** The background that the person chose, behind the page and the bars. */
  private void paint() {
    int c = getColor(Widgets.COVER[core.colour("cover")]);
    web.setBackgroundColor(c);
    ((View) web.getParent()).setBackgroundColor(c);
    getWindow().getDecorView().setBackgroundColor(c);
    if (Build.VERSION.SDK_INT < 35) getWindow().setStatusBarColor(c);
  }
  static PendingIntent open(Context c, String go) {
    return PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).setData(Uri.parse("qt://open/" + go)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }
  /** Opens an event where it lives: in Notion, or in the phone's calendar app. */
  private void see(String id) {
    Uri u = id.startsWith("cal-") ? ContentUris.withAppendedId(android.provider.CalendarContract.Events.CONTENT_URI, Long.parseLong(id.substring(4))) : Uri.parse("https://www.notion.so/" + id.replaceAll("[^0-9a-fA-F]", ""));
    try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { say("This phone has no app that opens it."); }
  }
  private String insets = "";

  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); go = from(i); shared = sharedIn(i); open(); }
  /** What another app shared: its title, if it has one, above the text or link. */
  private static String sharedIn(Intent i) {
    if (!Intent.ACTION_SEND.equals(i.getAction())) return "";
    CharSequence t = i.getCharSequenceExtra(Intent.EXTRA_TEXT), h = i.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
    String text = t == null ? "" : t.toString().trim(), title = h == null ? "" : h.toString().trim();
    String all = title.isEmpty() || text.contains(title) ? text : text.isEmpty() ? title : title + "\n" + text;
    return all.length() > 20000 ? all.substring(0, 20000) : all;
  }
  private static String from(Intent i) { Uri u = i.getData(); return u != null && "qt".equals(u.getScheme()) && u.getLastPathSegment() != null ? u.getLastPathSegment() : ""; }
  private void open() {
    if (!ready) return;
    if (!shared.isEmpty()) { js("qt.shared(" + JSONObject.quote(shared) + ")"); shared = ""; go = ""; return; }
    if (go.startsWith("event-")) { js("qt.open('tasks')"); see(go.substring(6)); go = ""; return; }
    js("qt.open(" + JSONObject.quote(go) + ")");
    if (go.equals("speak")) speak();
    go = "";
  }
  @Override protected void onStart() { super.onStart(); core.changed = () -> runOnUiThread(this::show); show(); Core.WORK.execute(core::refresh); }
  @Override protected void onStop() { super.onStop(); core.changed = () -> {}; if (listening) stop(); }
  @Override protected void onDestroy() { if (ear != null) ear.destroy(); web.destroy(); super.onDestroy(); }
  @Override public void onBackPressed() { web.evaluateJavascript("qt.back()", r -> { if (!"true".equals(r)) moveTaskToBack(true); }); }
  @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); js("qt.resize()"); }

  private void js(String code) { if (ready) web.evaluateJavascript(code, null); }
  private void show() { js("qt.show(" + core.view() + ")"); }

  // ---- What the page asks for ----

  @JavascriptInterface public void post(String json) {
    try {
      JSONObject m = new JSONObject(json);
      switch (m.getString("do")) {
        case "ready" -> runOnUiThread(() -> { ready = true; js(insets); js("qt.mic(" + SpeechRecognizer.isRecognitionAvailable(this) + ")"); show(); if (!go.isEmpty() || !shared.isEmpty()) open(); });
        case "add" -> core.add(m.getJSONObject("item"));
        case "edit" -> core.edit(m.getString("id"), m.getString("text").trim());
        case "erase" -> core.erase(m.getString("id"));
        case "share" -> { String t = m.getString("text"), p = m.optString("picture"); runOnUiThread(() -> share(t, p)); }
        case "finish" -> core.finish(m.getString("task"), m.getBoolean("done"));
        case "retry" -> core.retry(m.getString("id"));
        case "remove" -> core.remove(m.getString("id"));
        case "refresh" -> Core.WORK.execute(core::refresh);
        case "notes" -> { String p = m.getString("project"); Core.WORK.execute(() -> { String r = core.notes(p).toString(); runOnUiThread(() -> js("qt.notes(" + r + ")")); }); }
        case "key" -> { String k = m.getString("key").trim(); Core.WORK.execute(() -> { String e = core.setKey(k); runOnUiThread(() -> js("qt.keyed(" + JSONObject.quote(e == null ? "" : e) + ")")); if (e == null) core.refresh(); }); }
        case "forget" -> core.forgetKey();
        case "pick" -> core.pick(m.getString("what"), m.getString("value"));
        case "link" -> core.pickLink(m.getString("what"), m.getString("link"));
        case "look" -> core.lookAgain();
        case "buttons" -> core.setButtons(m.getJSONArray("names"), m.optJSONArray("looks"));
        case "file" -> runOnUiThread(this::choose);
        case "mac" -> runOnUiThread(this::chooseMac);
        case "stage" -> core.stage(m.getString("project"), m.getString("stage"));
        case "attend" -> core.attend(m.getString("event"), m.getString("day"), m.getBoolean("done"));
        case "tick" -> core.tick(m.getString("habit"), m.getString("day"), m.getBoolean("on"), "Phone");
        case "habits" -> core.makeHabits();
        case "later" -> core.later(m.getJSONArray("ids"));
        case "see" -> { String e = m.getString("id"); runOnUiThread(() -> see(e)); }
        case "show" -> core.showCalendar(m.getString("calendar"), m.getBoolean("on"));
        case "colours" -> { core.colours(m.getJSONObject("colours"), m.getJSONArray("looks")); runOnUiThread(this::paint); }
        case "off" -> core.off(m.getJSONArray("off"));
        case "buzz" -> runOnUiThread(() -> web.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS));
        case "alert" -> {
          core.alert(m.getString("what"), m.getString("at"));
          if (!m.getString("at").isEmpty() && !Alerts.allowed(this)) runOnUiThread(() -> { if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, ALERTS); else { core.message = NO_ALERTS; show(); } });
        }
        case "calendar" -> runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.READ_CALENDAR}, CALENDAR));
        case "speak" -> runOnUiThread(this::speak);
        case "stop" -> runOnUiThread(this::stop);
        case "keyboard" -> runOnUiThread(this::keyboard);
        default -> { }
      }
    } catch (JSONException e) { throw new IllegalArgumentException(e); }
  }
  private void keyboard() { web.requestFocus(); getSystemService(InputMethodManager.class).showSoftInput(web, 0); }

  /** Opens the phone's own list of apps. The words are copied too, since some apps take only a picture and drop the text that comes with it. */
  private void share(String text, String picture) {
    Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain");
    if (!text.isEmpty()) {
      i.putExtra(Intent.EXTRA_TEXT, text);
      getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Quick thoughts", text));
    }
    if (!picture.isEmpty()) try {
      Uri u = Picture.keep(this, android.util.Base64.decode(picture, 0));
      i.setType("image/png").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      i.setClipData(ClipData.newUri(getContentResolver(), "Quick thoughts", u));
    } catch (IOException | IllegalArgumentException e) { say("Your phone could not make the picture."); return; }
    startActivity(Intent.createChooser(i, null).putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, new ComponentName[]{new ComponentName(this, MainActivity.class)}));
  }

  /** The person picks, once, where the captures file goes: Google Drive, in the captures folder. */
  private void choose() {
    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain").putExtra(Intent.EXTRA_TITLE, "Phone captures.txt")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
    try { startActivityForResult(i, FILE); } catch (ActivityNotFoundException e) { core.message = "This phone has no file picker."; show(); }
  }
  /** The person picks, once, the file that the Mac app writes in the same folder. Two Macs have one each. */
  private void chooseMac() {
    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
    try { startActivityForResult(i, MACS); } catch (ActivityNotFoundException e) { core.message = "This phone has no file picker."; show(); }
  }
  private void picked(Intent d) {
    List<Uri> l = new ArrayList<>();
    if (d.getClipData() != null) for (int k = 0; k < d.getClipData().getItemCount(); k++) l.add(d.getClipData().getItemAt(k).getUri());
    else if (d.getData() != null) l.add(d.getData());
    for (Uri u : l) {
      String name = "";
      try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst()) name = c.getString(0); } catch (RuntimeException e) { Log.w("QuickThoughts", e); }
      if (name != null && !name.isEmpty() && !name.startsWith("Phone captures Mac")) { core.message = "Pick the file called Phone captures Mac. It is in the captures folder in Google Drive."; show(); return; }
    }
    try {
      for (Uri u : l) getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
      if (!l.isEmpty()) core.setMacs(l);
    } catch (SecurityException e) { core.message = "That place can't be kept open. Choose Google Drive."; show(); }
  }
  @Override protected void onActivityResult(int q, int r, Intent d) {
    if (q == MACS && r == RESULT_OK && d != null) { picked(d); return; }
    if (q != FILE || r != RESULT_OK || d == null || d.getData() == null) return;
    try {
      getContentResolver().takePersistableUriPermission(d.getData(), Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
      core.setInbox(d.getData());
    } catch (SecurityException e) { core.message = "That place can't be kept open. Choose Google Drive."; show(); }
  }
  @Override public void onRequestPermissionsResult(int q, String[] p, int[] g) {
    boolean yes = g.length > 0 && g[0] == PackageManager.PERMISSION_GRANTED;
    if (q == MIC) { if (yes) speak(); else say("Allow the microphone in your phone's settings to speak a note."); }
    if (q == CALENDAR) { if (!yes) core.message = "Allow the calendar in your phone's settings to see your events."; show(); core.calendarChanged(); }
    if (q == ALERTS && !yes) { core.message = NO_ALERTS; show(); }
  }

  // ---- Speech ----

  private void say(String t) { js("qt.say(" + JSONObject.quote(t) + ")"); }
  private void listening(boolean on) { listening = on; web.setKeepScreenOn(on); js("qt.listening(" + on + ")"); }
  private void speak() {
    if (listening) return;
    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC); return; }
    if (!SpeechRecognizer.isRecognitionAvailable(this)) { say("This phone has no speech service. Use the keyboard's microphone."); return; }
    if (ear == null) { ear = SpeechRecognizer.createSpeechRecognizer(this); ear.setRecognitionListener(new Ear()); }
    getSystemService(InputMethodManager.class).hideSoftInputFromWindow(web.getWindowToken(), 0);
    listening(true);
    hear();
  }
  private void hear() {
    ear.startListening(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true).putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName())
        .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 4000).putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 4000));
  }
  private void stop() { if (ear != null) ear.stopListening(); listening(false); }
  private static String first(Bundle b) { List<String> l = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION); return l == null || l.isEmpty() ? "" : l.get(0); }

  private final class Ear implements RecognitionListener {
    @Override public void onPartialResults(Bundle b) { js("qt.heard(" + JSONObject.quote(first(b)) + ",false)"); }
    @Override public void onResults(Bundle b) {
      String t = first(b);
      js("qt.heard(" + JSONObject.quote(t) + ",true)");
      // A pause ends a sentence, not the note: it listens on until a tap, or until a stretch with no words.
      if (listening && !t.isEmpty()) hear(); else if (listening) listening(false);
    }
    @Override public void onError(int e) {
      js("qt.heard('',true)"); // keeps the words heard so far
      if (!listening) return;
      listening(false);
      if (e == SpeechRecognizer.ERROR_NETWORK || e == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) say("Speech needs a connection here. You can still type.");
      else if (e != SpeechRecognizer.ERROR_NO_MATCH && e != SpeechRecognizer.ERROR_SPEECH_TIMEOUT) say("The microphone stopped. Tap it to go on.");
    }
    @Override public void onReadyForSpeech(Bundle b) { }
    @Override public void onBeginningOfSpeech() { }
    @Override public void onRmsChanged(float f) { }
    @Override public void onBufferReceived(byte[] b) { }
    @Override public void onEndOfSpeech() { }
    @Override public void onEvent(int t, Bundle b) { }
  }
}
