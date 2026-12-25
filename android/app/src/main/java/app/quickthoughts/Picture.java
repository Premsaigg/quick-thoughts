package app.quickthoughts;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

/** The last picture made of a note. Another app can read it only while Android lets it, after the person shared it there. */
public final class Picture extends ContentProvider {
  private static File file(Context c) { return new File(c.getCacheDir(), "thought.png"); }

  static Uri keep(Context c, byte[] png) throws IOException {
    try (OutputStream o = new FileOutputStream(file(c))) { o.write(png); }
    // A new address each time, so that no app shows the picture before.
    return Uri.parse("content://app.quickthoughts.picture/" + System.currentTimeMillis() + "/thought.png");
  }

  @Override public boolean onCreate() { return true; }
  @Override public String getType(Uri u) { return "image/png"; }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
    if (!mode.equals("r")) throw new FileNotFoundException("read only");
    return ParcelFileDescriptor.open(file(getContext()), ParcelFileDescriptor.MODE_READ_ONLY);
  }
  @Override public Cursor query(Uri u, String[] columns, String where, String[] args, String order) {
    String[] all = columns == null ? new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : columns;
    Object[] row = new Object[all.length];
    for (int i = 0; i < all.length; i++) row[i] = switch (all[i]) { case OpenableColumns.DISPLAY_NAME -> "thought.png"; case OpenableColumns.SIZE -> file(getContext()).length(); default -> null; };
    MatrixCursor c = new MatrixCursor(all, 1);
    c.addRow(row);
    return c;
  }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int update(Uri u, ContentValues v, String where, String[] args) { return 0; }
  @Override public int delete(Uri u, String where, String[] args) { return 0; }
}
