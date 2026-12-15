package com.mahiman.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Starts and stops the trip sharing that runs on its own, even with the app closed (TripService).
@CapacitorPlugin(name = "Trip")
public class TripPlugin extends Plugin {
    @PluginMethod
    public void start(PluginCall call) {
        String key = call.getString("key"), url = call.getString("url"), apikey = call.getString("apikey");
        if (key == null || url == null || apikey == null) { call.reject("Missing trip details"); return; }
        try { TripService.start(getContext(), key, url, apikey); call.resolve(); }
        catch (Exception e) { call.reject("Couldn't start sharing your trip. Try again."); }
    }

    @PluginMethod
    public void stop(PluginCall call) { TripService.stop(getContext()); call.resolve(); }

    @PluginMethod
    public void running(PluginCall call) { JSObject r = new JSObject(); r.put("on", TripService.running(getContext())); call.resolve(r); }
}
