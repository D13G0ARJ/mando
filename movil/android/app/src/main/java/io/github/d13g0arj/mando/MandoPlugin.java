package io.github.d13g0arj.mando;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.speech.RecognizerIntent;
import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PermissionState;
import android.media.projection.MediaProjectionManager;
import java.util.ArrayList;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.os.Build;
import android.provider.Settings;
import android.view.WindowManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.Set;

@CapacitorPlugin(name = "Mando", permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "sonido") })
public class MandoPlugin extends Plugin {

    static final int PUERTO_DESCUBRIR = 8788;
    private static MandoPlugin instancia;
    private volatile boolean teclasVolumen = false;

    private static String pendienteTexto = null;
    private static String pendienteAsunto = null;

    @Override
    public void load() {
        instancia = this;
    }

    /** Llamado desde MainActivity cuando llega un "Compartir". */
    static void compartido(String texto, String asunto) {
        pendienteTexto = texto; pendienteAsunto = asunto;
        MandoPlugin p = instancia;
        if (p != null) {
            JSObject d = new JSObject();
            d.put("text", texto); d.put("subject", asunto);
            p.notifyListeners("share", d, true);
            pendienteTexto = null; pendienteAsunto = null;
        }
    }

    @PluginMethod
    public void getPendingShare(PluginCall call) {
        JSObject r = new JSObject();
        if (pendienteTexto != null) { r.put("text", pendienteTexto); r.put("subject", pendienteAsunto); }
        pendienteTexto = null; pendienteAsunto = null;
        call.resolve(r);
    }

    // ---------- Servicio de controles (notificación / pantalla de bloqueo) ----------
    @PluginMethod
    public void startService(PluginCall call) {
        Activity a = getActivity();
        if (android.os.Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(a, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(a, new String[]{Manifest.permission.POST_NOTIFICATIONS}, 701);
        }
        try {
            MandoService.iniciar(getContext(), call.getString("host"), call.getInt("port", 8787), call.getString("token"),
                    call.getString("name", "PC"), call.getBoolean("volumeKeys", true));
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void stopService(PluginCall call) {
        if (call.getBoolean("olvidar", false)) MandoService.olvidar(getContext());
        MandoService.detener(getContext());
        call.resolve();
    }

    // ---------- Búsqueda por voz ----------
    @PluginMethod
    public void voice(PluginCall call) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_WEB_SEARCH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "es-419");
        i.putExtra(RecognizerIntent.EXTRA_PROMPT, call.getString("prompt", "¿Qué quieres ver?"));
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        try { startActivityForResult(call, i, "vozResultado"); }
        catch (Exception e) { call.reject("novoice"); }
    }

    @ActivityCallback
    private void vozResultado(PluginCall call, ActivityResult result) {
        JSObject r = new JSObject();
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            ArrayList<String> l = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (l != null && !l.isEmpty()) r.put("text", l.get(0));
        }
        call.resolve(r);
    }

    // ---------- Wake-on-LAN ----------
    @PluginMethod
    public void wake(PluginCall call) {
        final String mac = call.getString("mac", "");
        final String bc = call.getString("broadcast", "255.255.255.255");
        final Context ctx = getContext();
        new Thread(() -> {
            try {
                if (!enviarWol(ctx, mac, bc)) { call.reject("mac"); return; }
                call.resolve();
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
        }).start();
    }

    /** Envía el "paquete mágico" de Wake-on-LAN (bloquea: llamar fuera del hilo principal). */
    static boolean enviarWol(Context ctx, String mac, String bc) throws Exception {
        String[] p = String.valueOf(mac).split("[:-]");
        if (p.length != 6) return false;
        byte[] m = new byte[6];
        for (int i = 0; i < 6; i++) m[i] = (byte) Integer.parseInt(p[i], 16);
        byte[] pkt = new byte[102];
        for (int i = 0; i < 6; i++) pkt[i] = (byte) 0xFF;
        for (int i = 6; i < 102; i += 6) System.arraycopy(m, 0, pkt, i, 6);
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true);
            Set<InetAddress> dest = destinos(ctx);
            try { dest.add(InetAddress.getByName(bc == null || bc.isEmpty() ? "255.255.255.255" : bc)); } catch (Exception ignored) {}
            for (int rep = 0; rep < 3; rep++) {
                for (InetAddress d : dest) {
                    for (int port : new int[]{9, 7}) {
                        try { s.send(new DatagramPacket(pkt, pkt.length, d, port)); } catch (Exception ignored) {}
                    }
                }
                Thread.sleep(120);
            }
        }
        return true;
    }

    static MandoPlugin get() { return instancia; }

    // ---------- Abrir en la TV desde una notificación (episodio nuevo) ----------
    private static String pendienteAbrir = null;
    static void abrirEnTv(String url) {
        MandoPlugin p = instancia;
        if (p != null && p.hasListeners("abrir")) {
            JSObject d = new JSObject();
            d.put("url", url);
            p.notifyListeners("abrir", d, true);
        } else pendienteAbrir = url;
    }
    @PluginMethod
    public void getPendingOpen(PluginCall call) {
        JSObject r = new JSObject();
        if (pendienteAbrir != null) { r.put("url", pendienteAbrir); pendienteAbrir = null; }
        call.resolve(r);
    }

    // ---------- Voz pedida desde el widget ----------
    private static boolean pendienteVoz = false;
    static void pedirVoz() {
        MandoPlugin p = instancia;
        if (p != null && p.hasListeners("voz")) p.notifyListeners("voz", new JSObject());
        else pendienteVoz = true;
    }
    @PluginMethod
    public void getPendingVoice(PluginCall call) {
        JSObject r = new JSObject();
        r.put("voice", pendienteVoz);
        pendienteVoz = false;
        call.resolve(r);
    }

    // ---------- Widget y botón de ajustes rápidos ----------
    @PluginMethod
    public void pinWidget(PluginCall call) {
        JSObject r = new JSObject();
        boolean ok = false;
        android.appwidget.AppWidgetManager m = android.appwidget.AppWidgetManager.getInstance(getContext());
        android.content.ComponentName w = new android.content.ComponentName(getContext(), MandoWidget.class);
        int antes = m.getAppWidgetIds(w).length;
        if (Build.VERSION.SDK_INT >= 26) {
            try { ok = m.isRequestPinAppWidgetSupported() && m.requestPinAppWidget(w, null, null); }
            catch (Exception ignored) {}
        }
        if (!ok) { r.put("ok", false); call.resolve(r); return; }
        // Xiaomi y otros dicen que sí aunque el permiso esté denegado y no muestran nada:
        // si no apareció ningún diálogo ni un widget nuevo, no funcionó.
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
            boolean anadido = m.getAppWidgetIds(w).length > antes;
            Activity a = getActivity();
            r.put("ok", anadido || a == null || !a.hasWindowFocus());
            r.put("added", anadido);
            call.resolve(r);
        }, 1500);
    }

    @PluginMethod
    public void addTile(PluginCall call) {
        JSObject r = new JSObject();
        if (Build.VERSION.SDK_INT < 33) { r.put("ok", false); call.resolve(r); return; }
        android.app.StatusBarManager sb = getContext().getSystemService(android.app.StatusBarManager.class);
        try {
            sb.requestAddTileService(new android.content.ComponentName(getContext(), MandoTile.class), "Mando",
                    android.graphics.drawable.Icon.createWithResource(getContext(), R.drawable.ic_stat_mando), getContext().getMainExecutor(), res -> {
                        r.put("ok", res == android.app.StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED || res == android.app.StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_NOT_ADDED);
                        r.put("ya", res == android.app.StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED);
                        call.resolve(r);
                    });
        } catch (Exception e) { r.put("ok", false); call.resolve(r); }
    }

    // ---------- Rutinas: encender el PC a su hora ----------
    @PluginMethod
    public void scheduleWake(PluginCall call) {
        try {
            JSArray rutinas = call.getArray("rutinas", new JSArray());
            JSArray wake = call.getArray("wake", new JSArray());
            MandoAlarmas.guardar(getContext(), rutinas, wake);
            JSObject r = new JSObject();
            r.put("next", MandoAlarmas.proximo(getContext(), System.currentTimeMillis() + 30_000));
            call.resolve(r);
        } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
    }

    // ---------- Compartir una imagen (tarjeta de "Tu resumen") ----------
    @PluginMethod
    public void shareImage(PluginCall call) {
        String data = call.getString("data", "");
        String texto = call.getString("text", "");
        try {
            int coma = data.indexOf(',');
            byte[] png = android.util.Base64.decode(coma >= 0 ? data.substring(coma + 1) : data, android.util.Base64.DEFAULT);
            java.io.File dir = new java.io.File(getContext().getCacheDir(), "compartir");
            dir.mkdirs();
            java.io.File f = new java.io.File(dir, "mando-resumen.png");
            try (java.io.FileOutputStream o = new java.io.FileOutputStream(f)) { o.write(png); }
            android.net.Uri uri = androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (!texto.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, texto);
            Intent ch = Intent.createChooser(i, "Compartir tu resumen");
            ch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(ch);
            call.resolve();
        } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
    }

    // ---------- Pantalla del teléfono en la TV ----------
    @PluginMethod
    public void startMirror(PluginCall call) {
        if (EspejoService.activo) { call.resolve(); return; }
        if (call.getBoolean("audio", true) && Build.VERSION.SDK_INT >= 29 && getPermissionState("sonido") != PermissionState.GRANTED) {
            requestPermissionForAlias("sonido", call, "sonidoPermiso");
            return;
        }
        pedirCaptura(call);
    }

    @PermissionCallback
    private void sonidoPermiso(PluginCall call) { pedirCaptura(call); }

    private void pedirCaptura(PluginCall call) {
        Activity a = getActivity();
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(a, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(a, new String[]{Manifest.permission.POST_NOTIFICATIONS}, 702);
        }
        MediaProjectionManager m = (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        try { startActivityForResult(call, m.createScreenCaptureIntent(), "capturaResultado"); }
        catch (Exception e) { call.reject("nocapture"); }
    }

    @ActivityCallback
    private void capturaResultado(PluginCall call, ActivityResult result) {
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) { call.reject("cancelado"); return; }
        try {
            EspejoService.iniciar(getContext(), result.getResultCode(), result.getData(), call.getString("host"),
                    call.getInt("port", 8787), call.getString("token"), call.getString("name", "PC"), call.getBoolean("audio", true));
            call.resolve();
        } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
    }

    @PluginMethod
    public void stopMirror(PluginCall call) {
        if (EspejoService.activo) EspejoService.detener(getContext());
        call.resolve();
    }

    @PluginMethod
    public void mirrorState(PluginCall call) {
        JSObject r = new JSObject();
        r.put("active", EspejoService.activo);
        if (EspejoService.error != null) r.put("error", EspejoService.error);
        call.resolve(r);
    }

    void espejoCambio(boolean activo, String error) {
        JSObject d = new JSObject();
        d.put("active", activo);
        if (error != null) d.put("error", error);
        notifyListeners("espejo", d, true);
    }

    /** Llamado desde MainActivity: devuelve true si consumió la tecla. */
    boolean onVolumeKey(boolean subir, boolean abajo) {
        if (!teclasVolumen) return false;
        if (abajo) {
            JSObject d = new JSObject();
            d.put("dir", subir ? "up" : "down");
            notifyListeners("volumeKey", d);
        }
        return true;
    }

    // Abre un enlace en el teléfono: la descarga del APK nuevo, o un video para seguir viéndolo
    // en la app de YouTube / YouTube Music / Crunchyroll (Android elige la app que abre ese enlace).
    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        String host = "";
        try { host = android.net.Uri.parse(url).getHost(); } catch (Exception ignored) {}
        boolean ok = url.startsWith("https://github.com/D13G0ARJ/mando/") || (url.startsWith("https://") && host != null &&
                host.matches("(www\\.|m\\.|music\\.)?youtube\\.com|youtu\\.be|(www\\.)?crunchyroll\\.com"));
        if (!ok) { call.reject("url"); return; }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void setVolumeKeys(PluginCall call) {
        teclasVolumen = call.getBoolean("enabled", false);
        call.resolve();
    }

    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @PluginMethod
    public void deviceName(PluginCall call) {
        String nombre = null;
        try { nombre = Settings.Global.getString(getContext().getContentResolver(), "device_name"); } catch (Exception ignored) {}
        if (nombre == null || nombre.trim().isEmpty()) {
            String fab = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
            String mod = Build.MODEL == null ? "" : Build.MODEL;
            nombre = mod.toLowerCase().startsWith(fab.toLowerCase()) ? mod : (capitalizar(fab) + " " + mod).trim();
        }
        JSObject r = new JSObject();
        r.put("name", nombre);
        call.resolve(r);
    }

    private static String capitalizar(String s) {
        if (s.isEmpty()) return s;
        return Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    /** Envía "MANDO?" por difusión UDP y junta las respuestas de los PCs. */
    @PluginMethod
    public void discover(PluginCall call) {
        final int timeout = call.getInt("timeout", 1500);
        new Thread(() -> {
            JSArray pcs = new JSArray();
            Set<String> vistos = new HashSet<>();
            try (DatagramSocket s = new DatagramSocket()) {
                s.setBroadcast(true);
                byte[] msg = "MANDO?".getBytes(StandardCharsets.US_ASCII);
                for (InetAddress destino : destinos(getContext())) {
                    try { s.send(new DatagramPacket(msg, msg.length, destino, PUERTO_DESCUBRIR)); } catch (Exception ignored) {}
                }
                long fin = System.currentTimeMillis() + timeout;
                byte[] buf = new byte[2048];
                while (true) {
                    int resta = (int) (fin - System.currentTimeMillis());
                    if (resta <= 0) break;
                    s.setSoTimeout(resta);
                    DatagramPacket p = new DatagramPacket(buf, buf.length);
                    try { s.receive(p); } catch (SocketTimeoutException e) { break; }
                    try {
                        JSONObject o = new JSONObject(new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8));
                        if (!o.has("mando")) continue;
                        String id = o.optString("id");
                        if (!vistos.add(id)) continue;
                        JSObject pc = new JSObject();
                        pc.put("id", id);
                        pc.put("name", o.optString("name", "PC"));
                        pc.put("port", o.optInt("port", 8787));
                        pc.put("host", p.getAddress().getHostAddress());
                        pcs.put(pc);
                    } catch (Exception ignored) {}
                }
            } catch (Exception ignored) {}
            JSObject r = new JSObject();
            r.put("pcs", pcs);
            call.resolve(r);
        }).start();
    }

    /** Difusión general + la dirección de difusión de la red WiFi actual. */
    private static Set<InetAddress> destinos(Context ctx) {
        Set<InetAddress> out = new LinkedHashSet<>();
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            Network red = cm.getActiveNetwork();
            LinkProperties lp = red == null ? null : cm.getLinkProperties(red);
            if (lp != null) {
                for (LinkAddress la : lp.getLinkAddresses()) {
                    if (!(la.getAddress() instanceof Inet4Address)) continue;
                    byte[] ip = la.getAddress().getAddress();
                    int pref = la.getPrefixLength();
                    int mask = pref == 0 ? 0 : 0xFFFFFFFF << (32 - pref);
                    int v = ((ip[0] & 0xFF) << 24) | ((ip[1] & 0xFF) << 16) | ((ip[2] & 0xFF) << 8) | (ip[3] & 0xFF);
                    int b = v | ~mask;
                    out.add(InetAddress.getByAddress(new byte[]{(byte) (b >>> 24), (byte) (b >>> 16), (byte) (b >>> 8), (byte) b}));
                }
            }
        } catch (Exception ignored) {}
        try { out.add(InetAddress.getByName("255.255.255.255")); } catch (Exception ignored) {}
        return out;
    }
}
