package app.quickthoughts;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;

/** One JSON request. An interface, so that the Notion code can be tested without a network. */
interface Http {
  final class Reply { final int status; final String body; Reply(int s, String b) { status = s; body = b; } }
  Reply send(String method, String path, String body) throws IOException;

  /** Talks to Notion only. */
  static Http notion(String key) {
    return (method, path, body) -> {
      HttpURLConnection c = (HttpURLConnection) new URL("https://api.notion.com/v1/" + path).openConnection();
      try {
        c.setRequestMethod(method);
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setRequestProperty("Authorization", "Bearer " + key);
        c.setRequestProperty("Notion-Version", "2026-03-11");
        if (body != null) {
          c.setRequestProperty("Content-Type", "application/json");
          c.setDoOutput(true);
          try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
        }
        int s = c.getResponseCode();
        InputStream in = s < 400 ? c.getInputStream() : c.getErrorStream();
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        if (in != null) try (InputStream i = in) { byte[] a = new byte[8192]; for (int n; (n = i.read(a)) > 0; ) b.write(a, 0, n); }
        return new Reply(s, b.toString("UTF-8"));
      } finally { c.disconnect(); }
    };
  }
}
