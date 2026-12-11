package io.github.d13g0arj.mando;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

/**
 * Rutinas que encienden el PC: el PC está apagado o dormido, así que no puede despertarse solo.
 * El teléfono guarda a qué hora tocan y, dos minutos antes, envía la señal de Wake-on-LAN.
 * Cuando el PC arranca, Mando (en el PC) hace el resto de la rutina a su hora.
 */
public class MandoAlarmas extends BroadcastReceiver {

    static final String PREFS = "mando_rutinas";
    static final String DESPERTAR = "io.github.d13g0arj.mando.DESPERTAR_PC";
    static final int ANTES_MS = 2 * 60 * 1000;

    /** rutinas: [{ id, hora: "07:00", dias: [0..6] (0 = domingo) }]; wake: [{ mac, broadcast }]. */
    static void guardar(Context ctx, JSONArray rutinas, JSONArray wake) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        SharedPreferences.Editor e = p.edit().putString("rutinas", rutinas.toString());
        if (wake != null && wake.length() > 0) e.putString("wake", wake.toString());
        e.apply();
        programar(ctx);
    }

    /** Programa una sola alarma: la del próximo encendido de todas las rutinas. */
    static void programar(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 41, new Intent(ctx, MandoAlarmas.class).setAction(DESPERTAR),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        am.cancel(pi);
        long cuando = proximo(ctx, System.currentTimeMillis() + 30_000);
        if (cuando <= 0) return;
        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cuando, pi);
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cuando, pi);
            }
        } catch (SecurityException ex) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cuando, pi);
        }
    }

    /** Momento (ms) del próximo encendido a partir de "desde", o 0 si no hay ninguno. */
    static long proximo(Context ctx, long desde) {
        long mejor = 0;
        try {
            JSONArray rs = new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("rutinas", "[]"));
            for (int i = 0; i < rs.length(); i++) {
                JSONObject r = rs.getJSONObject(i);
                String[] hm = r.optString("hora", "07:00").split(":");
                int h = Integer.parseInt(hm[0]), m = Integer.parseInt(hm[1]);
                JSONArray dias = r.optJSONArray("dias");
                for (int d = 0; d < 8; d++) {
                    Calendar c = Calendar.getInstance();
                    c.setTimeInMillis(desde);
                    c.add(Calendar.DAY_OF_YEAR, d);
                    c.set(Calendar.HOUR_OF_DAY, h); c.set(Calendar.MINUTE, m); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
                    long t = c.getTimeInMillis() - ANTES_MS;
                    if (t < desde) continue;
                    int dia = c.get(Calendar.DAY_OF_WEEK) - 1; // 0 = domingo, como en JavaScript
                    if (!incluye(dias, dia)) continue;
                    if (mejor == 0 || t < mejor) mejor = t;
                    break;
                }
            }
        } catch (Exception ignored) {}
        return mejor;
    }

    private static boolean incluye(JSONArray dias, int d) {
        if (dias == null || dias.length() == 0) return true;
        for (int i = 0; i < dias.length(); i++) if (dias.optInt(i, -1) == d) return true;
        return false;
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String a = intent.getAction();
        if (DESPERTAR.equals(a)) {
            final PendingResult pr = goAsync();
            final Context app = ctx.getApplicationContext();
            new Thread(() -> {
                try {
                    JSONArray wake = new JSONArray(app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("wake", "[]"));
                    // Se repite un par de veces por si el Wi-Fi del teléfono estaba despertando.
                    for (int rep = 0; rep < 3; rep++) {
                        for (int i = 0; i < wake.length(); i++) {
                            JSONObject w = wake.getJSONObject(i);
                            MandoPlugin.enviarWol(app, w.optString("mac"), w.optString("broadcast", "255.255.255.255"));
                        }
                        Thread.sleep(15000);
                    }
                } catch (Exception ignored) {
                } finally {
                    programar(app);
                    pr.finish();
                }
            }).start();
        } else {
            // Reinicio del teléfono, cambio de hora o actualización de Mando: las alarmas se pierden.
            programar(ctx);
        }
    }
}
