package dev.fevra.kikigaki;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.OpenableColumns;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * A folder the person chose, through the Storage Access Framework.
 * No storage permission is requested; access is limited to this one folder, and its files outlive the app.
 * Flat folder: every take is NAME.opus|flac|wav plus NAME.json.
 */
@CapacitorPlugin(name = "Folder")
public class FolderPlugin extends Plugin {

    private static final String PREFS = "kikigaki.folder";
    private static final String KEY = "tree";
    private static final int RW = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    private ContentResolver cr() { return getContext().getContentResolver(); }
    private SharedPreferences prefs() { return getContext().getSharedPreferences(PREFS, 0); }
    private Uri tree() { String s = prefs().getString(KEY, null); return s == null ? null : Uri.parse(s); }

    private boolean granted(Uri t) {
        for (UriPermission p : cr().getPersistedUriPermissions()) {
            if (p.getUri().equals(t) && p.isReadPermission() && p.isWritePermission()) return true;
        }
        return false;
    }

    /** The chosen folder's own document URI, or an error if it is gone or no longer allowed. */
    private Uri root() throws IOException {
        Uri t = tree();
        if (t == null || !granted(t)) throw new IOException("no folder");
        Uri doc = DocumentsContract.buildDocumentUriUsingTree(t, DocumentsContract.getTreeDocumentId(t));
        if (nameOf(doc) == null) throw new IOException("folder missing");
        return doc;
    }

    private String nameOf(Uri doc) {
        try (Cursor c = cr().query(doc, new String[]{Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            return c != null && c.moveToFirst() ? c.getString(0) : null;
        } catch (Exception e) {
            return null;
        }
    }

    /** One query for the whole folder: display name → document URI. */
    private Map<String, Uri> children() throws IOException {
        Uri t = tree(), r = root();
        Uri q = DocumentsContract.buildChildDocumentsUriUsingTree(t, DocumentsContract.getDocumentId(r));
        Map<String, Uri> m = new HashMap<>();
        try (Cursor c = cr().query(q, new String[]{Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE}, null, null, null)) {
            if (c != null) while (c.moveToNext()) {
                if (Document.MIME_TYPE_DIR.equals(c.getString(2))) continue;
                m.put(c.getString(1), DocumentsContract.buildDocumentUriUsingTree(t, c.getString(0)));
            }
        }
        return m;
    }

    private byte[] readAll(Uri u) throws IOException {
        try (InputStream in = cr().openInputStream(u); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            if (in == null) throw new IOException("cannot open");
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    @PluginMethod
    public void current(PluginCall call) {
        JSObject r = new JSObject();
        try { r.put("name", nameOf(root())); } catch (IOException e) { r.put("name", (String) null); }
        call.resolve(r);
    }

    @PluginMethod
    public void pick(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(RW | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(call, i, "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.reject("cancelled");
            return;
        }
        Uri t = data.getData();
        try {
            cr().takePersistableUriPermission(t, RW);
        } catch (SecurityException e) {
            call.reject("permission refused");
            return;
        }
        Uri old = tree();
        if (old != null && !old.equals(t)) {
            try { cr().releasePersistableUriPermission(old, RW); } catch (Exception ignored) { }
        }
        prefs().edit().putString(KEY, t.toString()).apply();
        JSObject r = new JSObject();
        try { r.put("name", nameOf(root())); } catch (IOException e) { r.put("name", ""); }
        call.resolve(r);
    }

    @PluginMethod
    public void forget(PluginCall call) {
        Uri t = tree();
        if (t != null) { try { cr().releasePersistableUriPermission(t, RW); } catch (Exception ignored) { } }
        prefs().edit().remove(KEY).apply();
        call.resolve();
    }

    @PluginMethod
    public void list(PluginCall call) {
        try {
            JSArray a = new JSArray();
            for (String n : children().keySet()) a.put(n);
            JSObject r = new JSObject();
            r.put("names", a);
            call.resolve(r);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void readTexts(PluginCall call) {
        try {
            JSArray names = call.getArray("names", new JSArray());
            Map<String, Uri> m = children();
            JSObject texts = new JSObject();
            for (int i = 0; i < names.length(); i++) {
                String n = names.getString(i);
                Uri u = m.get(n);
                if (u == null) continue;
                try { texts.put(n, new String(readAll(u), StandardCharsets.UTF_8)); } catch (IOException ignored) { }
            }
            JSObject r = new JSObject();
            r.put("texts", texts);
            call.resolve(r);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void read(PluginCall call) {
        try {
            Uri u = children().get(call.getString("name"));
            if (u == null) { call.reject("missing"); return; }
            JSObject r = new JSObject();
            r.put("data", Base64.encodeToString(readAll(u), Base64.NO_WRAP));
            call.resolve(r);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void write(PluginCall call) {
        String name = call.getString("name"), data = call.getString("data", "");
        if (name == null || name.contains("/") || name.startsWith(".")) { call.reject("bad name"); return; }
        try {
            byte[] bytes = Boolean.TRUE.equals(call.getBoolean("text", false))
                    ? data.getBytes(StandardCharsets.UTF_8)
                    : Base64.decode(data, Base64.DEFAULT);
            Uri u = children().get(name);
            if (u == null) {
                // octet-stream keeps the exact file name (no extension is added by the provider)
                u = DocumentsContract.createDocument(cr(), root(), "application/octet-stream", name);
                if (u == null) throw new IOException("cannot create");
            }
            OutputStream o;
            try { o = cr().openOutputStream(u, "wt"); } catch (Exception e) { o = cr().openOutputStream(u, "w"); }
            if (o == null) throw new IOException("cannot write");
            try (OutputStream out = o) { out.write(bytes); }
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        try {
            Uri u = children().get(call.getString("name"));
            if (u != null) DocumentsContract.deleteDocument(cr(), u);
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    /* Import: the system document picker, audio and exports only, opening at Recordings.
       Unlike a web file input, this never offers Camera or Photos first. Files are read once and handed to JS;
       no permission is kept. */
    @PluginMethod
    public void pickFiles(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "audio/*", "application/zip", "application/x-zip-compressed", "application/ogg" });
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        if (Build.VERSION.SDK_INT >= 26)
            i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Recordings"));
        startActivityForResult(call, i, "filesPicked");
    }

    @ActivityCallback
    private void filesPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null) { call.reject("cancelled"); return; }
        java.util.List<Uri> uris = new java.util.ArrayList<>();
        if (data.getClipData() != null) for (int k = 0; k < data.getClipData().getItemCount(); k++) uris.add(data.getClipData().getItemAt(k).getUri());
        else if (data.getData() != null) uris.add(data.getData());
        JSArray out = new JSArray();
        for (Uri u : uris) {
            JSObject f = new JSObject();
            String name = "audio"; long size = -1, mod = 0;
            try (Cursor c = cr().query(u, null, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    int n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME), z = c.getColumnIndex(OpenableColumns.SIZE), m = c.getColumnIndex(Document.COLUMN_LAST_MODIFIED);
                    if (n >= 0 && !c.isNull(n)) name = c.getString(n);
                    if (z >= 0 && !c.isNull(z)) size = c.getLong(z);
                    if (m >= 0 && !c.isNull(m)) mod = c.getLong(m);
                }
            } catch (Exception ignored) { }
            f.put("name", name); f.put("type", String.valueOf(cr().getType(u))); f.put("lastModified", mod);
            if (size > 256L * 1024 * 1024) { f.put("error", "too large"); out.put(f); continue; }
            try { f.put("data", Base64.encodeToString(readAll(u), Base64.NO_WRAP)); }
            catch (Exception e) { f.put("error", String.valueOf(e.getMessage())); }
            out.put(f);
        }
        JSObject r = new JSObject(); r.put("files", out); call.resolve(r);
    }
}
