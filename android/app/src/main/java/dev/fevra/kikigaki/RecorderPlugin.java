package dev.fevra.kikigaki;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.util.Base64;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** Bridge to RecorderService and its inbox. Events: "state" {recording, id}, "done" {id}. */
@CapacitorPlugin(name = "Recorder", permissions = {
        @Permission(alias = "microphone", strings = {Manifest.permission.RECORD_AUDIO})
})
public class RecorderPlugin extends Plugin {

    static final String PREFS = "kikigaki.recorder";

    @Override
    public void load() {
        RecorderService.listener = new RecorderService.Listener() {
            @Override public void onState(boolean recording, long id) {
                JSObject o = new JSObject(); o.put("recording", recording); o.put("id", id);
                notifyListeners("state", o);
            }
            @Override public void onDone(long id) {
                JSObject o = new JSObject(); o.put("id", id);
                notifyListeners("done", o, true);     // kept until the page is listening
            }
        };
    }

    @Override
    protected void handleOnDestroy() {
        RecorderService.listener = null;
    }

    /** The tile records with the duration last chosen in the app. */
    @PluginMethod
    public void setDuration(PluginCall call) {
        int s = call.getInt("seconds", 15);
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putInt("seconds", s).apply();
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject o = new JSObject();
        o.put("recording", RecorderService.running);
        o.put("id", RecorderService.currentId);
        call.resolve(o);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "afterPermission");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) begin(call);
        else call.reject("microphone permission denied");
    }

    private void begin(PluginCall call) {
        if (RecorderService.running) { call.reject("already recording"); return; }
        int s = call.getInt("seconds", 15);
        Intent i = new Intent(getContext(), RecorderService.class).putExtra(RecorderService.EXTRA_SECONDS, s);
        try {
            ContextCompat.startForegroundService(getContext(), i);
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    /** Ends the current take early; it is kept like any other. */
    @PluginMethod
    public void stop(PluginCall call) {
        if (RecorderService.running) RecorderService.stopAsked = true;
        call.resolve();
    }

    /** Complete takes waiting to be encoded and filed. */
    @PluginMethod
    public void inbox(PluginCall call) {
        JSArray a = new JSArray();
        File[] fs = RecorderService.inbox(getContext()).listFiles();
        if (fs != null) for (File f : fs) {
            if (!f.getName().endsWith(".json")) continue;
            try { a.put(new JSObject(new String(read(f), StandardCharsets.UTF_8))); } catch (Exception ignored) { }
        }
        JSObject o = new JSObject();
        o.put("takes", a);
        call.resolve(o);
    }

    /** Raw float32 little-endian PCM, base64. */
    @PluginMethod
    public void read(PluginCall call) {
        long id = call.getLong("id", 0L);
        File f = new File(RecorderService.inbox(getContext()), id + ".pcm");
        try {
            JSObject o = new JSObject();
            o.put("data", Base64.encodeToString(read(f), Base64.NO_WRAP));
            call.resolve(o);
        } catch (IOException e) {
            call.reject("missing");
        }
    }

    /** Called once the take is safely filed. */
    @PluginMethod
    public void drop(PluginCall call) {
        long id = call.getLong("id", 0L);
        File d = RecorderService.inbox(getContext());
        //noinspection ResultOfMethodCallIgnored
        new File(d, id + ".json").delete();
        //noinspection ResultOfMethodCallIgnored
        new File(d, id + ".pcm").delete();
        call.resolve();
    }

    private static byte[] read(File f) throws IOException {
        byte[] b = new byte[(int) f.length()];
        try (FileInputStream in = new FileInputStream(f)) {
            int o = 0, n;
            while (o < b.length && (n = in.read(b, o, b.length - o)) > 0) o += n;
            if (o != b.length) throw new IOException("short read");
        }
        return b;
    }
}
