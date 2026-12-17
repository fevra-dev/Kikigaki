package dev.fevra.kikigaki;

import android.graphics.Color;
import android.os.Bundle;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FolderPlugin.class);    // the person's own folder for takes (Storage Access Framework)
        registerPlugin(RecorderPlugin.class);  // native takes: raw input, survive screen lock, Quick Settings tile
        registerPlugin(PlacePlugin.class);     // is the phone's Location switch on; open the screen that turns it on
        super.onCreate(savedInstanceState);
        // See-through until the page paints, so the window's paper shows (res/values*/paper.xml: light or dark with
        // the phone) instead of a fixed light colour flashing before a dark page.
        if (getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
        // Back asks the page first: it closes Settings, puts the pin away, or leaves the year view (window.__back in
        // app.js returns true when it used the press). Only when the page has nothing to close does the app go back.
        // Capacitor's core does not handle back at all (that lives in @capacitor/app, not installed).
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) { leave(this); return; }
                getBridge().getWebView().evaluateJavascript("(window.__back && window.__back()) === true", v -> {
                    if (!"true".equals(v)) leave(this);
                });
            }
        });
    }

    private void leave(OnBackPressedCallback cb) {
        cb.setEnabled(false);
        getOnBackPressedDispatcher().onBackPressed();
        cb.setEnabled(true);
    }
}
