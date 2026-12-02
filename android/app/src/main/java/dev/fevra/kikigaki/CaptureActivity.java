package dev.fevra.kikigaki;

import android.app.Activity;
import android.content.Intent;

import androidx.core.content.ContextCompat;

/** Invisible. Starts one take while visible (as Android 14+ requires for the microphone), then disappears. */
public class CaptureActivity extends Activity {
    private boolean started;

    @Override
    protected void onResume() {
        super.onResume();
        if (!started && !RecorderService.running) {
            started = true;
            int s = getSharedPreferences(RecorderPlugin.PREFS, MODE_PRIVATE).getInt("seconds", 15);
            try {
                ContextCompat.startForegroundService(this, new Intent(this, RecorderService.class).putExtra(RecorderService.EXTRA_SECONDS, s));
            } catch (Exception ignored) { }
        }
        finish();
        overridePendingTransition(0, 0);
    }
}
