package dev.fevra.kikigaki;

import android.Manifest;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/**
 * Quick Settings tile: one touch, one take, without opening the app.
 * Android 14+ only lets a *visible* app start a microphone service, so the tile opens CaptureActivity,
 * an invisible activity that starts the take and closes at once.
 */
public class CaptureTile extends TileService {

    @Override
    public void onStartListening() {
        Tile t = getQsTile();
        if (t == null) return;
        t.setState(RecorderService.running ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
        t.setLabel(getString(R.string.tile_label));
        if (Build.VERSION.SDK_INT >= 29) t.setSubtitle(RecorderService.running ? getString(R.string.recording) : null);
        t.updateTile();
    }

    @Override
    public void onClick() {
        if (RecorderService.running) return;                         // one take at a time; it ends on its own
        boolean mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
        // Without the microphone permission yet, open the app so it can ask.
        Intent i = new Intent(this, mic ? CaptureActivity.class : MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, mic ? 1 : 2, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        } else {
            startActivityAndCollapse(i);
        }
    }
}
