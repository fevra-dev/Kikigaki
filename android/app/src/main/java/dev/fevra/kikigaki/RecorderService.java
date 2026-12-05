package dev.fevra.kikigaki;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.AutomaticGainControl;
import android.media.audiofx.NoiseSuppressor;
import android.os.Build;
import android.os.IBinder;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.service.quicksettings.TileService;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.TimeZone;

/**
 * One take, recorded natively so it survives the screen locking and the app leaving the foreground.
 * Raw input (UNPROCESSED where the device supports it; AGC, noise suppression and echo cancellation off),
 * 48 kHz mono float. The take lands in an inbox (files/inbox/ID.pcm + ID.json, json last = complete);
 * the web layer encodes it and files it the next time it runs.
 */
public class RecorderService extends Service {

    public interface Listener { void onState(boolean recording, long id); void onDone(long id); }

    public static final String EXTRA_SECONDS = "seconds";
    public static final String ACTION_STOP = "dev.fevra.kikigaki.STOP";
    static final int SR = 48000;
    private static final String CHANNEL = "recording";
    private static final int NOTE = 7;

    static volatile boolean running = false;
    static volatile long currentId = 0;
    /** Set by a touch on the dot or the notification's Stop: the take ends early and is kept. */
    static volatile boolean stopAsked = false;
    static volatile Listener listener;

    private Thread worker;

    static File inbox(Context c) {
        File d = new File(c.getFilesDir(), "inbox");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopAsked = true;
            if (!running) stopSelf(startId);      // nothing to stop; startId so a take starting meanwhile is not cut
            return START_NOT_STICKY;
        }
        int seconds = intent == null ? 15 : intent.getIntExtra(EXTRA_SECONDS, 15);
        if (seconds != 15 && seconds != 30) seconds = 15;     // also maps a 10 saved by an older version
        try {
            ServiceCompat.startForeground(this, NOTE, notification(),
                    Build.VERSION.SDK_INT >= 30 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0);
        } catch (Exception e) {            // e.g. started from the background without an exemption
            stopSelf();
            return START_NOT_STICKY;
        }
        if (running) return START_NOT_STICKY;        // one take at a time
        stopAsked = false;
        running = true;
        final int secs = seconds;
        worker = new Thread(() -> record(secs), "kikigaki-take");
        worker.start();
        return START_NOT_STICKY;
    }

    private void record(int seconds) {
        long id = System.currentTimeMillis();
        currentId = id;
        int tz = TimeZone.getDefault().getOffset(id) / 60000;
        File dir = inbox(this), part = new File(dir, id + ".pcm.part"), pcm = new File(dir, id + ".pcm");
        Listener l = listener;
        if (l != null) l.onState(true, id);
        refreshTile();

        AudioRecord ar = null;
        long frames = 0;
        String source = "";
        try {
            boolean raw = false;
            AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
            if (am != null && "true".equals(am.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED))) raw = true;
            int src = raw ? MediaRecorder.AudioSource.UNPROCESSED : MediaRecorder.AudioSource.VOICE_RECOGNITION;
            source = raw ? "unprocessed" : "voice_recognition";

            boolean isFloat = true;
            ar = open(src, AudioFormat.ENCODING_PCM_FLOAT);
            if (ar == null) { isFloat = false; ar = open(src, AudioFormat.ENCODING_PCM_16BIT); }
            if (ar == null) throw new IOException("no microphone");
            quiet(ar.getAudioSessionId());

            long target = (long) SR * seconds;
            float[] f = new float[4800];
            short[] s = isFloat ? null : new short[4800];
            ByteBuffer bb = ByteBuffer.allocate(4800 * 4).order(ByteOrder.LITTLE_ENDIAN);
            try (FileOutputStream out = new FileOutputStream(part)) {
                ar.startRecording();
                while (frames < target && !stopAsked) {   // reads are 100 ms, so a stop lands within one block
                    int want = (int) Math.min(f.length, target - frames), n;
                    if (isFloat) n = ar.read(f, 0, want, AudioRecord.READ_BLOCKING);
                    else { n = ar.read(s, 0, want); for (int i = 0; i < Math.max(n, 0); i++) f[i] = s[i] / 32768f; }
                    if (n <= 0) break;
                    bb.clear();
                    bb.asFloatBuffer().put(f, 0, n);
                    out.write(bb.array(), 0, n * 4);
                    frames += n;
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (ar != null) { try { ar.stop(); } catch (Exception ignored) { } ar.release(); }
        }

        // The mic is closed. Only now the tap, so it never lands in the sound.
        buzz();

        if (frames >= SR / 2 && part.renameTo(pcm)) {
            String meta = "{\"id\":" + id + ",\"tz\":" + tz + ",\"sr\":" + SR + ",\"frames\":" + frames + ",\"source\":\"" + source + "\"}";
            try (FileOutputStream o = new FileOutputStream(new File(dir, id + ".json"))) {
                o.write(meta.getBytes(StandardCharsets.UTF_8));          // written last: the take is now complete
            } catch (IOException ignored) { }
        } else {
            //noinspection ResultOfMethodCallIgnored
            part.delete();
        }
        running = false;
        currentId = 0;
        l = listener;
        if (l != null) { l.onState(false, id); l.onDone(id); }
        refreshTile();
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @SuppressWarnings("MissingPermission")
    private AudioRecord open(int src, int encoding) {
        try {
            int min = AudioRecord.getMinBufferSize(SR, AudioFormat.CHANNEL_IN_MONO, encoding);
            if (min <= 0) return null;
            AudioRecord ar = new AudioRecord.Builder()
                    .setAudioSource(src)
                    .setAudioFormat(new AudioFormat.Builder().setEncoding(encoding).setSampleRate(SR).setChannelMask(AudioFormat.CHANNEL_IN_MONO).build())
                    .setBufferSizeInBytes(Math.max(min, SR * 4 / 2))
                    .build();
            if (ar.getState() == AudioRecord.STATE_INITIALIZED) return ar;
            ar.release();
        } catch (Exception ignored) { }
        return null;
    }

    /** Make sure no voice-call processing is applied, whatever the device's defaults. */
    private void quiet(int session) {
        try { if (AutomaticGainControl.isAvailable()) { AutomaticGainControl a = AutomaticGainControl.create(session); if (a != null) a.setEnabled(false); } } catch (Exception ignored) { }
        try { if (NoiseSuppressor.isAvailable()) { NoiseSuppressor a = NoiseSuppressor.create(session); if (a != null) a.setEnabled(false); } } catch (Exception ignored) { }
        try { if (AcousticEchoCanceler.isAvailable()) { AcousticEchoCanceler a = AcousticEchoCanceler.create(session); if (a != null) a.setEnabled(false); } } catch (Exception ignored) { }
    }

    private void buzz() {
        try {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(35, VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(35);
        } catch (Exception ignored) { }
    }

    private void refreshTile() {
        try { TileService.requestListeningState(this, new ComponentName(this, CaptureTile.class)); } catch (Exception ignored) { }
    }

    private Notification notification() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, getString(R.string.channel_recording), NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            ch.setSound(null, null);
            ch.enableVibration(false);
            nm.createNotificationChannel(ch);
        }
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_tile)
                .setContentTitle(getString(R.string.recording))
                .setContentIntent(open)
                .setOngoing(true)
                .setSilent(true)
                .addAction(0, getString(R.string.stop), PendingIntent.getService(this, 1,
                        new Intent(this, RecorderService.class).setAction(ACTION_STOP),
                        PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .build();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
