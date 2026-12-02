package dev.fevra.kikigaki;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FolderPlugin.class);    // the person's own folder for takes (Storage Access Framework)
        registerPlugin(RecorderPlugin.class);  // native takes: raw input, survive screen lock, Quick Settings tile
        super.onCreate(savedInstanceState);
    }
}
