package com.mahiman.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.os.Build;
import android.os.IBinder;
import android.os.Looper;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Scanner;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/* The worker's trip to a job, sent by the phone itself. It keeps going when the worker swipes Mahi Man closed,
   until the server says the trip is over (start code entered, job cancelled or reassigned) or 12 hours pass.
   The key it sends only works for this one trip. */
public class TripService extends Service {
    static final String PREFS = "mm-trip";
    private static final String CHANNEL = "trip";
    private static final int NOTE_ID = 4870;

    private FusedLocationProviderClient fused;
    private final ExecutorService net = Executors.newSingleThreadExecutor();
    private long lastSent = 0;
    private String key, url, apikey;

    static void start(Context c, String key, String url, String apikey) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("key", key).putString("url", url).putString("apikey", apikey).apply();
        Intent i = new Intent(c, TripService.class);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    static void stop(Context c) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().clear().apply();
        c.stopService(new Intent(c, TripService.class));
    }

    static boolean running(Context c) { return c.getSharedPreferences(PREFS, MODE_PRIVATE).getString("key", null) != null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        SharedPreferences p = getSharedPreferences(PREFS, MODE_PRIVATE);
        key = p.getString("key", null); url = p.getString("url", null); apikey = p.getString("apikey", null);
        try {
            ServiceCompat.startForeground(this, NOTE_ID, note(), Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0);
        } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        if (key == null || url == null) { finish(); return START_NOT_STICKY; }
        if (fused == null) {
            fused = LocationServices.getFusedLocationProviderClient(this);
            LocationRequest req = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 5000).setMinUpdateDistanceMeters(15).build();
            try { fused.requestLocationUpdates(req, callback, Looper.getMainLooper()); } catch (SecurityException e) { finish(); }
        }
        // Brought back by Android after being stopped for memory: carry on from the saved key.
        return START_STICKY;
    }

    private final LocationCallback callback = new LocationCallback() {
        @Override public void onLocationResult(LocationResult r) {
            Location l = r.getLastLocation();
            if (l == null || System.currentTimeMillis() - lastSent < 5000) return;
            lastSent = System.currentTimeMillis();
            net.execute(() -> send(l));
        }
    };

    private void send(Location l) {
        HttpURLConnection c = null;
        try {
            JSONObject b = new JSONObject();
            b.put("p_key", key); b.put("p_lat", l.getLatitude()); b.put("p_lng", l.getLongitude());
            b.put("p_heading", l.hasBearing() ? l.getBearing() : JSONObject.NULL);
            b.put("p_accuracy", l.hasAccuracy() ? l.getAccuracy() : JSONObject.NULL);
            c = (HttpURLConnection) new URL(url + "/rest/v1/rpc/share_location_key").openConnection();
            c.setRequestMethod("POST"); c.setConnectTimeout(10000); c.setReadTimeout(10000); c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("apikey", apikey); c.setRequestProperty("Authorization", "Bearer " + apikey);
            try (OutputStream o = c.getOutputStream()) { o.write(b.toString().getBytes(StandardCharsets.UTF_8)); }
            if (c.getResponseCode() >= 400) return; // try again on the next update
            String out;
            try (InputStream in = c.getInputStream(); Scanner s = new Scanner(in, "UTF-8").useDelimiter("\\A")) { out = s.hasNext() ? s.next().trim() : ""; }
            if ("false".equals(out)) finish(); // arrived, cancelled or reassigned
        } catch (Exception e) {
            // No signal for a moment: the next update tries again.
        } finally { if (c != null) c.disconnect(); }
    }

    private void finish() {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().clear().apply();
        stopSelf();
    }

    private Notification note() {
        NotificationManager m = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && m.getNotificationChannel(CHANNEL) == null)
            m.createNotificationChannel(new NotificationChannel(CHANNEL, "Trip to a job", NotificationManager.IMPORTANCE_LOW));
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_mahi).setColor(getResources().getColor(R.color.mahi_green, null))
            .setContentTitle("Mahi Man").setContentText("Sharing your location with your customer until you arrive.")
            .setOngoing(true).setContentIntent(pi).setPriority(NotificationCompat.PRIORITY_LOW).build();
    }

    @Override public void onDestroy() {
        if (fused != null) fused.removeLocationUpdates(callback);
        net.shutdown();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
