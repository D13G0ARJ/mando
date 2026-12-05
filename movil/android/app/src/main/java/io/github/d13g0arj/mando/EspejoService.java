package io.github.d13g0arj.mando;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioPlaybackCaptureConfiguration;
import android.media.AudioRecord;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.Surface;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.nio.ByteBuffer;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

/**
 * Duplica la pantalla del teléfono en el PC.
 * Video: pantalla → VirtualDisplay → codificador H.264 → WebSocket. Sonido (Android 10+): captura de lo
 * que suena en el teléfono, en PCM 48 kHz estéreo. Cada mensaje binario lleva 1 byte de tipo y 8 de tiempo (µs):
 * 2 = cuadro clave (con SPS/PPS delante), 3 = cuadro normal, 4 = sonido.
 */
public class EspejoService extends Service {

    static final String CANAL = "espejo";
    static final int ID_NOTIF = 72;
    static final String DETENER = "io.github.d13g0arj.mando.ESPEJO_DETENER";
    static final int CAJA_LARGO = 1920, CAJA_CORTO = 1080; // la TV
    static final int FPS = 30;

    static volatile boolean activo = false;
    static volatile String error = null;

    private MediaProjection proyeccion;
    private VirtualDisplay pantalla;
    private MediaCodec codificador;
    private Surface entrada;
    private HandlerThread hilo;
    private Handler h;
    private DisplayManager.DisplayListener oyente;
    private int ancho, alto, dpi;
    private byte[] config = null;
    private volatile boolean pedirClave = false;
    private volatile boolean conectado = false;

    private OkHttpClient http;
    private WebSocket ws;

    private AudioRecord audio;
    private Thread hiloAudio;
    private volatile boolean sonido = false;
    private boolean detenido = false;

    static void iniciar(Context ctx, int codigo, Intent datos, String host, int port, String token, String nombre, boolean conSonido) {
        Intent i = new Intent(ctx, EspejoService.class);
        i.putExtra("codigo", codigo); i.putExtra("datos", datos);
        i.putExtra("host", host); i.putExtra("port", port); i.putExtra("token", token);
        i.putExtra("nombre", nombre); i.putExtra("sonido", conSonido);
        ContextCompat.startForegroundService(ctx, i);
    }

    static void detener(Context ctx) {
        ctx.startService(new Intent(ctx, EspejoService.class).setAction(DETENER));
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || DETENER.equals(intent.getAction())) { terminar(null); return START_NOT_STICKY; }
        if (activo) return START_NOT_STICKY;
        crearCanal();
        // Android 14: el servicio debe estar en primer plano ANTES de pedir la proyección.
        Notification n = notificacion(intent.getStringExtra("nombre"));
        if (Build.VERSION.SDK_INT >= 29) ServiceCompat.startForeground(this, ID_NOTIF, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        else startForeground(ID_NOTIF, n);
        activo = true; error = null; detenido = false;
        avisar();

        try {
            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
            Intent datos = intent.getParcelableExtra("datos");
            proyeccion = mpm.getMediaProjection(intent.getIntExtra("codigo", 0), datos);
            if (proyeccion == null) throw new IllegalStateException("sin permiso");
            proyeccion.registerCallback(new MediaProjection.Callback() {
                @Override public void onStop() { terminar(null); }
            }, new Handler(Looper.getMainLooper()));

            hilo = new HandlerThread("espejo");
            hilo.start();
            h = new Handler(hilo.getLooper());

            medir();
            iniciarCodificador();
            pantalla = proyeccion.createVirtualDisplay("Mando", ancho, alto, dpi,
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, entrada, null, h);
            vigilarGiro();

            sonido = intent.getBooleanExtra("sonido", false) && Build.VERSION.SDK_INT >= 29
                    && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
            if (sonido) iniciarSonido();

            conectar(intent.getStringExtra("host"), intent.getIntExtra("port", 8787), intent.getStringExtra("token"));
        } catch (Exception e) {
            terminar("No se pudo iniciar: " + e.getMessage());
        }
        return START_NOT_STICKY;
    }

    // ---------- Tamaño: lo que quepa en una TV 1920×1080, en la orientación actual ----------
    private boolean medir() {
        DisplayManager dm = (DisplayManager) getSystemService(DISPLAY_SERVICE);
        Display d = dm.getDisplay(Display.DEFAULT_DISPLAY);
        DisplayMetrics m = new DisplayMetrics();
        d.getRealMetrics(m);
        int w = m.widthPixels, hh = m.heightPixels;
        // La TV es apaisada: en vertical el teléfono se ve a 1080 de alto, así que no hace falta más.
        double s = Math.min(1.0, Math.min((double) CAJA_LARGO / w, (double) CAJA_CORTO / hh));
        int nw = Math.max(16, ((int) Math.round(w * s)) / 16 * 16);
        int nh = Math.max(16, ((int) Math.round(hh * s)) / 16 * 16);
        dpi = m.densityDpi;
        boolean cambio = nw != ancho || nh != alto;
        ancho = nw; alto = nh;
        return cambio;
    }

    private void iniciarCodificador() throws Exception {
        MediaFormat f = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, ancho, alto);
        f.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        f.setInteger(MediaFormat.KEY_BIT_RATE, Math.max(3_000_000, Math.min(10_000_000, ancho * alto * 5)));
        f.setInteger(MediaFormat.KEY_FRAME_RATE, FPS);
        f.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2);
        f.setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, 100_000); // pantalla quieta: repite cuadros
        if (Build.VERSION.SDK_INT >= 23) f.setInteger(MediaFormat.KEY_PRIORITY, 0);
        if (Build.VERSION.SDK_INT >= 30) f.setInteger(MediaFormat.KEY_LATENCY, 1);
        MediaCodec c = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
        c.setCallback(new MediaCodec.Callback() {
            @Override public void onInputBufferAvailable(MediaCodec mc, int i) {}
            @Override public void onOutputBufferAvailable(MediaCodec mc, int i, MediaCodec.BufferInfo info) {
                if (mc != codificador) { try { mc.releaseOutputBuffer(i, false); } catch (Exception ignored) {} return; }
                try {
                    ByteBuffer b = mc.getOutputBuffer(i);
                    if (b != null && info.size > 0) {
                        byte[] datos = new byte[info.size];
                        b.position(info.offset); b.limit(info.offset + info.size); b.get(datos);
                        if ((info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) config = datos;
                        else enviarCuadro(datos, (info.flags & MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0, info.presentationTimeUs);
                    }
                    mc.releaseOutputBuffer(i, false);
                } catch (Exception ignored) {}
            }
            @Override public void onError(MediaCodec mc, MediaCodec.CodecException e) { if (mc == codificador) terminar("Error del codificador"); }
            @Override public void onOutputFormatChanged(MediaCodec mc, MediaFormat format) {}
        }, h);
        c.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        entrada = c.createInputSurface();
        config = null;
        codificador = c;
        c.start();
    }

    // Al girar el teléfono se rehace el codificador con el tamaño nuevo.
    private void vigilarGiro() {
        DisplayManager dm = (DisplayManager) getSystemService(DISPLAY_SERVICE);
        oyente = new DisplayManager.DisplayListener() {
            @Override public void onDisplayAdded(int id) {}
            @Override public void onDisplayRemoved(int id) {}
            @Override public void onDisplayChanged(int id) {
                if (id != Display.DEFAULT_DISPLAY || detenido) return;
                h.post(() -> {
                    if (detenido || !medir()) return;
                    MediaCodec viejo = codificador;
                    Surface vieja = entrada;
                    try {
                        iniciarCodificador();
                        pantalla.resize(ancho, alto, dpi);
                        pantalla.setSurface(entrada);
                    } catch (Exception e) { terminar("Error al girar"); return; }
                    try { viejo.stop(); } catch (Exception ignored) {}
                    try { viejo.release(); } catch (Exception ignored) {}
                    try { vieja.release(); } catch (Exception ignored) {}
                    enviarTexto("{\"t\":\"tam\",\"w\":" + ancho + ",\"h\":" + alto + "}");
                });
            }
        };
        dm.registerDisplayListener(oyente, new Handler(Looper.getMainLooper()));
    }

    private void pedirCuadroClave() {
        MediaCodec c = codificador;
        if (c == null) return;
        Bundle b = new Bundle();
        b.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
        try { c.setParameters(b); } catch (Exception ignored) {}
    }

    private void enviarCuadro(byte[] datos, boolean clave, long pts) {
        WebSocket s = ws;
        if (s == null || !conectado) return;
        // Si la red no da abasto, se tiran cuadros hasta el siguiente cuadro clave.
        if (s.queueSize() > 1_500_000) { if (!pedirClave) { pedirClave = true; pedirCuadroClave(); } return; }
        if (pedirClave && !clave) return;
        if (clave) pedirClave = false;
        byte[] cfg = clave && config != null ? config : new byte[0];
        byte[] m = new byte[9 + cfg.length + datos.length];
        m[0] = (byte) (clave ? 2 : 3);
        escribirTiempo(m, pts);
        System.arraycopy(cfg, 0, m, 9, cfg.length);
        System.arraycopy(datos, 0, m, 9 + cfg.length, datos.length);
        s.send(ByteString.of(m));
    }

    private static void escribirTiempo(byte[] m, long t) {
        for (int i = 8; i >= 1; i--) { m[i] = (byte) (t & 0xFF); t >>= 8; }
    }

    // ---------- Sonido (Android 10+) ----------
    private void iniciarSonido() {
        try {
            AudioPlaybackCaptureConfiguration cfg = new AudioPlaybackCaptureConfiguration.Builder(proyeccion)
                    .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                    .addMatchingUsage(AudioAttributes.USAGE_GAME)
                    .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                    .build();
            AudioFormat fmt = new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(48000).setChannelMask(AudioFormat.CHANNEL_IN_STEREO).build();
            int min = AudioRecord.getMinBufferSize(48000, AudioFormat.CHANNEL_IN_STEREO, AudioFormat.ENCODING_PCM_16BIT);
            audio = new AudioRecord.Builder().setAudioFormat(fmt).setBufferSizeInBytes(Math.max(min, 3840 * 4))
                    .setAudioPlaybackCaptureConfig(cfg).build();
            audio.startRecording();
            hiloAudio = new Thread(() -> {
                byte[] buf = new byte[3840]; // 20 ms
                while (!detenido && audio != null) {
                    int n = audio.read(buf, 0, buf.length);
                    if (n <= 0) continue;
                    WebSocket s = ws;
                    if (s == null || !conectado || s.queueSize() > 1_500_000) continue;
                    byte[] m = new byte[9 + n];
                    m[0] = 4;
                    escribirTiempo(m, System.nanoTime() / 1000);
                    System.arraycopy(buf, 0, m, 9, n);
                    s.send(ByteString.of(m));
                }
            }, "espejo-audio");
            hiloAudio.start();
        } catch (Exception e) {
            sonido = false;
        }
    }

    // ---------- Conexión con el PC ----------
    private void conectar(String host, int port, String token) {
        http = new OkHttpClient.Builder().pingInterval(15, TimeUnit.SECONDS).connectTimeout(6, TimeUnit.SECONDS).build();
        Request req = new Request.Builder().url("ws://" + host + ":" + port + "/ws/espejo?token=" + token).build();
        ws = http.newWebSocket(req, new WebSocketListener() {
            @Override public void onOpen(WebSocket s, Response r) {
                conectado = true;
                enviarTexto("{\"t\":\"hola\",\"w\":" + ancho + ",\"h\":" + alto + ",\"audio\":" + sonido + ",\"name\":" + JSONObject.quote(Build.MODEL) + "}");
                pedirCuadroClave();
            }
            @Override public void onMessage(WebSocket s, String texto) {
                try {
                    JSONObject o = new JSONObject(texto);
                    String t = o.optString("t");
                    if ("clave".equals(t)) { pedirClave = true; pedirCuadroClave(); }
                    else if ("fin".equals(t)) terminar(null);
                } catch (Exception ignored) {}
            }
            @Override public void onClosed(WebSocket s, int code, String reason) { terminar(null); }
            @Override public void onFailure(WebSocket s, Throwable t, Response r) {
                terminar(conectado ? "Se perdió la conexión con el PC" : "No se pudo conectar con el PC");
            }
        });
    }

    private void enviarTexto(String s) { WebSocket w = ws; if (w != null) w.send(s); }

    // ---------- Fin ----------
    private synchronized void terminar(String motivo) {
        if (detenido) { stopSelf(); return; }
        detenido = true;
        if (motivo != null) error = motivo;
        conectado = false;
        try { if (ws != null) ws.close(1000, "fin"); } catch (Exception ignored) {}
        ws = null;
        try { if (oyente != null) ((DisplayManager) getSystemService(DISPLAY_SERVICE)).unregisterDisplayListener(oyente); } catch (Exception ignored) {}
        try { if (audio != null) { audio.stop(); audio.release(); } } catch (Exception ignored) {}
        audio = null;
        try { if (pantalla != null) pantalla.release(); } catch (Exception ignored) {}
        pantalla = null;
        final MediaCodec c = codificador; codificador = null;
        final Surface s = entrada; entrada = null;
        Runnable cerrar = () -> {
            try { if (c != null) { c.stop(); c.release(); } } catch (Exception ignored) {}
            try { if (s != null) s.release(); } catch (Exception ignored) {}
            try { if (hilo != null) hilo.quitSafely(); } catch (Exception ignored) {}
        };
        if (h != null) h.post(cerrar); else cerrar.run();
        try { if (proyeccion != null) proyeccion.stop(); } catch (Exception ignored) {}
        proyeccion = null;
        activo = false;
        avisar();
        stopForeground(true);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        if (!detenido) terminar(null);
        super.onDestroy();
    }

    private void avisar() {
        MandoPlugin p = MandoPlugin.get();
        if (p != null) p.espejoCambio(activo, error);
    }

    private void crearCanal() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel ch = new NotificationChannel(CANAL, "Pantalla en la TV", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Aviso mientras la pantalla del teléfono se ve en la TV");
        ch.setShowBadge(false);
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(ch);
    }

    private Notification notificacion(String pc) {
        PendingIntent parar = PendingIntent.getService(this, 3,
                new Intent(this, EspejoService.class).setAction(DETENER), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent abrir = PendingIntent.getActivity(this, 4,
                new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CANAL)
                .setSmallIcon(R.drawable.ic_stat_mando)
                .setContentTitle("Tu pantalla se ve en la TV")
                .setContentText("Transmitiendo a " + (pc == null ? "el PC" : pc))
                .setOngoing(true)
                .setContentIntent(abrir)
                .addAction(0, "Detener", parar)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .build();
    }
}
