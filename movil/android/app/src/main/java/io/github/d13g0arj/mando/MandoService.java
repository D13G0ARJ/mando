package io.github.d13g0arj.mando;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.media.VolumeProviderCompat;
import androidx.media.app.NotificationCompat.MediaStyle;

import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * Servicio en primer plano: mantiene su propia conexión con el PC para mostrar los controles
 * en la notificación / pantalla de bloqueo y para que los botones de volumen controlen el PC
 * aunque el teléfono esté bloqueado.
 */
public class MandoService extends Service {

    static final String CANAL = "mando_control";
    static final String CANAL_AVISOS = "mando_avisos";
    static final String ABRIR = "io.github.d13g0arj.mando.ABRIR";
    static final int ID_NOTIF = 7;
    static final String ACCION = "io.github.d13g0arj.mando.ACCION";
    static volatile boolean activo = false;
    static volatile String nombrePc = "PC";
    static volatile int nivelPc = 50;
    private static volatile MandoService instancia;

    private final Handler main = new Handler(Looper.getMainLooper());
    private OkHttpClient http;
    private WebSocket ws;
    private String url;
    private String pcName = "PC";
    private boolean volumeKeys = true;
    private boolean detenido = false;
    private int reintento = 0;

    private MediaSessionCompat session;
    private VolumeProviderCompat volumen;
    private JSONObject np;
    private long npRecibido = 0;
    private int nivel = 50;
    private boolean conectado = false;
    private String artUrl = null;
    private Bitmap art = null;
    private Object router, rutaCb; // MediaRouter2 (Android 11+)

    // Datos de conexión guardados: el widget y el botón rápido arrancan el servicio con la app cerrada.
    private static android.content.SharedPreferences prefs(Context c) { return c.getSharedPreferences("mando_conexion", MODE_PRIVATE); }
    static boolean emparejado(Context c) { return prefs(c).contains("token"); }
    static void olvidar(Context c) { prefs(c).edit().clear().apply(); MandoWidget.actualizar(c); MandoTile.actualizar(c); }

    /** Intent de una orden (pausa, +10 s, volumen…) para widget, botón rápido y notificación. */
    static Intent orden(Context c, String a) { return new Intent(c, MandoService.class).setAction(ACCION).putExtra("a", a); }

    // Lo que muestran el widget y el botón rápido.
    static volatile String titulo = null, subtitulo = "";
    static volatile boolean sonando = false, enLinea = false;
    static volatile Bitmap portada = null;

    static void iniciar(Context ctx, String host, int port, String token, String name, boolean volumeKeys) {
        prefs(ctx).edit().putString("host", host).putInt("port", port).putString("token", token)
                .putString("name", name).putBoolean("volumeKeys", volumeKeys).apply();
        Intent i = new Intent(ctx, MandoService.class);
        i.putExtra("host", host); i.putExtra("port", port); i.putExtra("token", token);
        i.putExtra("name", name); i.putExtra("volumeKeys", volumeKeys);
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i); else ctx.startService(i);
    }

    static void detener(Context ctx) { ctx.stopService(new Intent(ctx, MandoService.class)); }

    @Override
    public void onCreate() {
        super.onCreate();
        activo = true;
        http = new OkHttpClient.Builder().pingInterval(20, TimeUnit.SECONDS).connectTimeout(5, TimeUnit.SECONDS).build();
        crearCanal();
        session = new MediaSessionCompat(this, "Mando");
        session.setCallback(new MediaSessionCompat.Callback() {
            @Override public void onPlay() { player("play", null); }
            @Override public void onPause() { player("pause", null); }
            @Override public void onSkipToNext() { player("next", null); }
            @Override public void onSkipToPrevious() { player("prev", null); }
            @Override public void onFastForward() { player("seek", 10); }
            @Override public void onRewind() { player("seek", -10); }
            @Override public void onSeekTo(long pos) { player("seekTo", pos / 1000.0); }
            @Override public void onStop() { player("pause", null); }
        });
        Intent abrir = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        session.setSessionActivity(PendingIntent.getActivity(this, 1, abrir, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        volumen = new VolumeProviderCompat(VolumeProviderCompat.VOLUME_CONTROL_ABSOLUTE, 50, 25) {
            @Override public void onSetVolumeTo(int v) {
                setCurrentVolume(v);
                enviar("{\"t\":\"volume\",\"level\":" + (v * 2) + "}");
            }
            @Override public void onAdjustVolume(int dir) {
                if (dir == 0) return;
                int v = Math.max(0, Math.min(50, getCurrentVolume() + (dir > 0 ? 2 : -2)));
                setCurrentVolume(v);
                enviar("{\"t\":\"volume\",\"step\":" + (dir > 0 ? 4 : -4) + "}");
            }
        };
        session.setActive(true);
        instancia = this;
    }

    /** Volumen pedido por el sistema a través de la ruta (control de salida de Android). */
    static void volumenDesdeSistema(int v) {
        MandoService s = instancia;
        if (s == null) return;
        s.main.post(() -> {
            s.volumen.setCurrentVolume(Math.round(v / 2f));
            s.enviar("{\"t\":\"volume\",\"level\":" + v + "}");
        });
    }

    // Conecta la app a la ruta "PC" para que Android entregue los botones de volumen a la sesión remota.
    private void rutaPc(boolean usar) {
        if (Build.VERSION.SDK_INT < 30) return;
        android.media.MediaRouter2 r = android.media.MediaRouter2.getInstance(this);
        if (!usar) {
            if (rutaCb != null) { r.unregisterRouteCallback((android.media.MediaRouter2.RouteCallback) rutaCb); rutaCb = null; }
            try { r.stop(); } catch (Exception ignored) {}
            return;
        }
        if (rutaCb != null) { transferir(r); return; }
        android.media.MediaRouter2.RouteCallback cb = new android.media.MediaRouter2.RouteCallback() {
            @Override public void onRoutesAdded(java.util.List<android.media.MediaRoute2Info> routes) { transferir(r); }
            @Override public void onRoutesChanged(java.util.List<android.media.MediaRoute2Info> routes) { transferir(r); }
            @Override public void onRoutesUpdated(java.util.List<android.media.MediaRoute2Info> routes) { transferir(r); }
        };
        rutaCb = cb;
        router = r;
        r.registerRouteCallback(getMainExecutor(), cb,
                new android.media.RouteDiscoveryPreference.Builder(java.util.Collections.singletonList(MandoRutas.FEATURE), true).build());
        transferir(r);
    }

    private void transferir(android.media.MediaRouter2 r) {
        if (Build.VERSION.SDK_INT < 30 || rutaCb == null) return;
        for (android.media.MediaRoute2Info ruta : r.getRoutes()) {
            if (!ruta.getFeatures().contains(MandoRutas.FEATURE)) continue;
            boolean ya = false;
            for (android.media.MediaRouter2.RoutingController c : r.getControllers()) {
                for (android.media.MediaRoute2Info x : c.getSelectedRoutes()) if (x.getId().equals(ruta.getId())) ya = true;
            }
            if (!ya) r.transferTo(ruta);
            return;
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACCION.equals(intent.getAction())) {
            String a = intent.getStringExtra("a");
            if ("cerrar".equals(a)) { arrancarPrimerPlano(); stopSelf(); return START_NOT_STICKY; }
            arrancarPrimerPlano();
            // Desde el widget con la app cerrada: primero se conecta y la orden sale al abrir la conexión.
            if (url == null && !configurar()) { stopSelf(); return START_NOT_STICKY; }
            if (conectado) hacer(a);
            else { pendiente = a; pendienteDesde = System.currentTimeMillis(); reintento = 0; main.removeCallbacks(conectarLuego); conectar(); }
            return START_STICKY;
        }
        if (url == null || (intent != null && intent.hasExtra("host"))) {
            android.content.SharedPreferences p = prefs(this);
            if (!p.contains("token")) { arrancarPrimerPlano(); stopSelf(); return START_NOT_STICKY; }
            String nuevo = "ws://" + p.getString("host", "") + ":" + p.getInt("port", 8787)
                    + "/ws/phone?kind=service&token=" + android.net.Uri.encode(p.getString("token", ""));
            pcName = p.getString("name", "PC");
            nombrePc = pcName;
            volumeKeys = p.getBoolean("volumeKeys", true);
            if (volumeKeys) session.setPlaybackToRemote(volumen); else session.setPlaybackToLocal(android.media.AudioManager.STREAM_MUSIC);
            rutaPc(volumeKeys);
            arrancarPrimerPlano();
            if (!nuevo.equals(url)) {
                url = nuevo;
                if (ws != null) ws.close(1000, null);
                conectar();
            }
        } else {
            arrancarPrimerPlano();
        }
        return START_STICKY;
    }

    private String pendiente = null; // orden que espera a que haya conexión
    private long pendienteDesde = 0;
    private final Runnable conectarLuego = this::conectar;

    // Arranque sin la app: usa los datos guardados.
    private boolean configurar() {
        if (!emparejado(this)) return false;
        onStartCommand(null, 0, 0);
        return url != null;
    }

    private void hacer(String a) {
        if (a == null) return;
        switch (a) {
            case "toggle": player("toggle", null); break;
            case "next": player("next", null); break;
            case "back10": player("seek", -10); break;
            case "fwd10": player("seek", 10); break;
            case "volup": enviar("{\"t\":\"volume\",\"step\":5}"); break;
            case "voldown": enviar("{\"t\":\"volume\",\"step\":-5}"); break;
        }
    }

    private void arrancarPrimerPlano() {
        Notification n = construir();
        if (Build.VERSION.SDK_INT >= 29) {
            ServiceCompat.startForeground(this, ID_NOTIF, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(ID_NOTIF, n);
        }
    }

    @Override
    public void onDestroy() {
        activo = false;
        detenido = true;
        main.removeCallbacksAndMessages(null);
        if (instancia == this) instancia = null;
        enLinea = false; sonando = false; titulo = null; portada = null;
        MandoWidget.actualizar(this);
        MandoTile.actualizar(this);
        rutaPc(false);
        if (ws != null) ws.close(1000, null);
        session.setActive(false);
        session.release();
        super.onDestroy();
    }

    @Nullable @Override public IBinder onBind(Intent intent) { return null; }

    // ---------- Conexión ----------
    private void conectar() {
        if (detenido || url == null) return;
        if (ws != null) ws.cancel();
        ws = http.newWebSocket(new Request.Builder().url(url).build(), new WebSocketListener() {
            @Override public void onOpen(WebSocket s, Response r) {
                reintento = 0;
                main.post(() -> {
                    if (s != ws) return;
                    conectado = true;
                    actualizar();
                    // Una orden vieja (el PC tardó en aparecer) ya no se manda.
                    if (pendiente != null && System.currentTimeMillis() - pendienteDesde < 8000) hacer(pendiente);
                    pendiente = null;
                });
            }
            @Override public void onMessage(WebSocket s, String text) {
                main.post(() -> recibir(text));
            }
            @Override public void onClosing(WebSocket s, int code, String reason) { s.close(1000, null); }
            @Override public void onClosed(WebSocket s, int code, String reason) { caido(s, code); }
            @Override public void onFailure(WebSocket s, Throwable t, Response r) { caido(s, r != null ? r.code() : 0); }
        });
    }

    private void caido(WebSocket s, int code) {
        main.post(() -> {
            if (s != ws) return;
            conectado = false;
            actualizar();
            if (detenido) return;
            if (code == 4001 || code == 401) { stopSelf(); return; } // el PC quitó este teléfono
            reintento++;
            main.postDelayed(conectarLuego, Math.min(1000L * reintento, 10000L));
        });
    }

    private void enviar(String json) { if (ws != null) ws.send(json); }

    private void player(String a, Object v) {
        enviar("{\"t\":\"player\",\"a\":\"" + a + "\"" + (v != null ? ",\"v\":" + v : "") + "}");
    }

    private void recibir(String text) {
        try {
            JSONObject m = new JSONObject(text);
            String t = m.optString("t");
            if ("np".equals(t)) {
                np = m.isNull("np") ? null : m.getJSONObject("np");
                npRecibido = System.currentTimeMillis();
                actualizar();
            } else if ("volume".equals(t)) {
                nivel = m.optInt("level", nivel);
                nivelPc = nivel;
                volumen.setCurrentVolume(Math.round(nivel / 2f));
            } else if ("aviso".equals(t)) {
                mostrarAviso(m);
            } else if ("hello".equals(t)) {
                pcName = m.optString("name", pcName);
                nombrePc = pcName;
                if (Build.VERSION.SDK_INT >= 30 && MandoRutas.instancia != null) MandoRutas.instancia.publicar();
                actualizar();
            }
        } catch (Exception ignored) {}
    }

    // ---------- Sesión multimedia y notificación ----------
    private void actualizar() {
        boolean playing = np != null && np.optBoolean("playing");
        long dur = np == null ? 0 : (long) (np.optDouble("duration", 0) * 1000);
        long pos = np == null ? 0 : (long) (np.optDouble("time", 0) * 1000);
        float rate = np == null ? 1f : (float) np.optDouble("rate", 1);

        MediaMetadataCompat.Builder md = new MediaMetadataCompat.Builder();
        if (np != null) {
            md.putString(MediaMetadataCompat.METADATA_KEY_TITLE, np.optString("title"));
            md.putString(MediaMetadataCompat.METADATA_KEY_ARTIST, np.optString("subtitle"));
            md.putString(MediaMetadataCompat.METADATA_KEY_ALBUM, np.optString("siteName", ""));
            if (dur > 0 && !np.optBoolean("live")) md.putLong(MediaMetadataCompat.METADATA_KEY_DURATION, dur);
            String a = np.optString("artwork", "");
            if (!a.isEmpty() && !a.equals(artUrl)) descargarArte(a);
            if (art != null) md.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, art);
        } else {
            md.putString(MediaMetadataCompat.METADATA_KEY_TITLE, conectado ? "Nada reproduciéndose" : "Conectando…");
            md.putString(MediaMetadataCompat.METADATA_KEY_ARTIST, pcName);
        }
        session.setMetadata(md.build());

        long acciones = PlaybackStateCompat.ACTION_PLAY | PlaybackStateCompat.ACTION_PAUSE | PlaybackStateCompat.ACTION_PLAY_PAUSE
                | PlaybackStateCompat.ACTION_SKIP_TO_NEXT | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
                | PlaybackStateCompat.ACTION_FAST_FORWARD | PlaybackStateCompat.ACTION_REWIND | PlaybackStateCompat.ACTION_STOP;
        if (dur > 0) acciones |= PlaybackStateCompat.ACTION_SEEK_TO;
        int estado = np == null ? PlaybackStateCompat.STATE_STOPPED : playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED;
        session.setPlaybackState(new PlaybackStateCompat.Builder()
                .setActions(acciones)
                .setState(estado, pos, playing ? rate : 0f, android.os.SystemClock.elapsedRealtime())
                .build());

        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        nm.notify(ID_NOTIF, construir());

        enLinea = conectado;
        sonando = playing && conectado;
        titulo = np == null ? null : np.optString("title");
        subtitulo = np == null ? "" : np.optString("subtitle");
        portada = np == null ? null : art;
        // Solo se redibujan si cambió algo que muestran (el estado llega varias veces por minuto).
        String clave = enLinea + "|" + sonando + "|" + titulo + "|" + subtitulo + "|" + System.identityHashCode(portada);
        if (!clave.equals(claveVista)) { claveVista = clave; MandoWidget.actualizar(this); MandoTile.actualizar(this); }
    }
    private String claveVista = "";

    private Notification construir() {
        boolean playing = np != null && np.optBoolean("playing");
        Intent abrir = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CANAL)
                .setSmallIcon(R.drawable.ic_stat_mando)
                .setContentIntent(PendingIntent.getActivity(this, 1, abrir, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setOngoing(true)
                .setColor(0xFFFF7A45)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_TRANSPORT);
        if (np != null) {
            b.setContentTitle(np.optString("title")).setContentText(np.optString("subtitle"));
            if (art != null) b.setLargeIcon(art);
        } else {
            b.setContentTitle(conectado ? "Mando · " + pcName : "Conectando con " + pcName + "…")
             .setContentText(conectado ? "Nada reproduciéndose" : "Buscando el PC en la red");
        }
        b.addAction(android.R.drawable.ic_media_rew, "−10 s", accion("back10", 11));
        b.addAction(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, playing ? "Pausa" : "Reproducir", accion("toggle", 12));
        b.addAction(android.R.drawable.ic_media_ff, "+10 s", accion("fwd10", 13));
        b.addAction(android.R.drawable.ic_media_next, "Siguiente", accion("next", 14));
        b.addAction(android.R.drawable.ic_menu_close_clear_cancel, "Cerrar", accion("cerrar", 15));
        b.setStyle(new MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        return b.build();
    }

    private PendingIntent accion(String a, int code) {
        return PendingIntent.getService(this, code, orden(this, a), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private void descargarArte(String u) {
        artUrl = u;
        new Thread(() -> {
            Bitmap bmp = null;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
                c.setConnectTimeout(5000); c.setReadTimeout(8000);
                try (InputStream in = c.getInputStream()) { bmp = BitmapFactory.decodeStream(in); }
            } catch (Exception ignored) {}
            final Bitmap fin = bmp;
            main.post(() -> { if (u.equals(artUrl)) { art = fin; actualizar(); } });
        }).start();
    }

    // ---------- Avisos (p. ej. episodio nuevo de una serie que sigues) ----------
    // Al tocarlo se abre Mando, que lo pone en la TV.
    private void mostrarAviso(JSONObject m) {
        final String id = m.optString("id", String.valueOf(System.currentTimeMillis()));
        final String titulo = m.optString("titulo", "Mando");
        final String texto = m.optString("texto", "");
        final String url = m.optString("url", "");
        final String thumb = m.optString("thumb", "");
        new Thread(() -> {
            Bitmap img = null;
            if (thumb.startsWith("https://")) {
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(thumb).openConnection();
                    c.setConnectTimeout(5000); c.setReadTimeout(8000);
                    try (InputStream in = c.getInputStream()) { img = BitmapFactory.decodeStream(in); }
                } catch (Exception ignored) {}
            }
            final Bitmap fin = img;
            main.post(() -> {
                int code = 1000 + (id.hashCode() & 0x7fff);
                Intent ver = new Intent(this, MainActivity.class).setAction(ABRIR).putExtra("url", url).putExtra("titulo", texto)
                        .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
                PendingIntent pi = PendingIntent.getActivity(this, code, ver, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
                NotificationCompat.Builder b = new NotificationCompat.Builder(this, CANAL_AVISOS)
                        .setSmallIcon(R.drawable.ic_stat_mando)
                        .setContentTitle(titulo).setContentText(texto)
                        .setStyle(fin != null ? new NotificationCompat.BigPictureStyle().bigPicture(fin).setSummaryText(texto) : new NotificationCompat.BigTextStyle().bigText(texto))
                        .setColor(0xFFFF7A45)
                        .setAutoCancel(true)
                        .setContentIntent(pi)
                        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                        .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION);
                if (fin != null) b.setLargeIcon(fin);
                if (!url.isEmpty()) b.addAction(android.R.drawable.ic_media_play, "Ver en la TV", pi);
                try { ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(code, b.build()); } catch (SecurityException ignored) {}
            });
        }).start();
    }

    private void crearCanal() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel av = new NotificationChannel(CANAL_AVISOS, "Episodios nuevos", NotificationManager.IMPORTANCE_DEFAULT);
        av.setDescription("Aviso cuando sale un episodio nuevo de una serie que sigues");
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(av);
        NotificationChannel ch = new NotificationChannel(CANAL, "Control de reproducción", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Controles de Mando en la notificación y la pantalla de bloqueo");
        ch.setShowBadge(false);
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(ch);
    }
}
