package dev.fevra.kikigaki;

import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Whether the phone's Location switch is on, and a way to the screen that turns it on.
 * With the switch off, the web view's geolocation never asks: it waits out its timeout. The one-touch
 * "Turn on location?" dialog belongs to Google Play services, which an F-Droid build cannot use.
 */
@CapacitorPlugin(name = "Place")
public class PlacePlugin extends Plugin {

    @PluginMethod
    public void status(PluginCall call) {
        LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        boolean on = lm != null && (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? lm.isLocationEnabled()
            : lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER));
        JSObject o = new JSObject();
        o.put("on", on);
        call.resolve(o);
    }

    @PluginMethod
    public void settings(PluginCall call) {
        Intent i = "app".equals(call.getString("of"))
            ? new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null))
            : new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { getContext().startActivity(i); call.resolve(); } catch (Exception e) { call.reject("no settings screen"); }
    }
}
