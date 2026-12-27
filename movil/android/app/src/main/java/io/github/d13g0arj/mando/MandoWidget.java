package io.github.d13g0arj.mando;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

/** Widget de la pantalla de inicio: qué suena, pausa, ±10 s, siguiente, volumen y voz. */
public class MandoWidget extends AppWidgetProvider {

    static final String VOZ = "io.github.d13g0arj.mando.VOZ";

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) pintar(c, m, id); }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { pintar(c, m, id); }

    static void actualizar(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        for (int id : m.getAppWidgetIds(new ComponentName(c, MandoWidget.class))) pintar(c, m, id);
    }

    private static void pintar(Context c, AppWidgetManager m, int id) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_mando);
        boolean par = MandoService.emparejado(c), linea = MandoService.enLinea;
        String t = MandoService.titulo;
        v.setTextViewText(R.id.w_titulo, !par ? "Mando" : t != null && !t.isEmpty() ? t : linea ? "Nada reproduciéndose" : "Mando");
        String s = MandoService.subtitulo;
        v.setTextViewText(R.id.w_sub, !par ? "Abre la app para conectar tu PC" : t != null && s != null && !s.isEmpty() ? s
                : linea ? "Conectado a " + MandoService.nombrePc : "Toca un botón para conectar");

        Bitmap art = redondear(MandoService.portada);
        if (art != null) v.setImageViewBitmap(R.id.w_art, art); else v.setImageViewResource(R.id.w_art, R.mipmap.ic_launcher);
        v.setImageViewResource(R.id.w_play, MandoService.sonando ? R.drawable.w_pause : R.drawable.w_play);
        v.setContentDescription(R.id.w_play, MandoService.sonando ? "Pausa" : "Reproducir");

        // En un widget estrecho solo caben los controles principales.
        int ancho = m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 300);
        int extra = ancho >= 250 ? View.VISIBLE : View.GONE;
        v.setViewVisibility(R.id.w_voldown, extra);
        v.setViewVisibility(R.id.w_volup, extra);

        PendingIntent abrir = PendingIntent.getActivity(c, 40, new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        v.setOnClickPendingIntent(R.id.w_info, abrir);
        PendingIntent voz = PendingIntent.getActivity(c, 41, new Intent(c, MainActivity.class).setAction(VOZ).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        v.setOnClickPendingIntent(R.id.w_voz, voz);
        boton(c, v, par, abrir, R.id.w_back, "back10", 42);
        boton(c, v, par, abrir, R.id.w_play, "toggle", 43);
        boton(c, v, par, abrir, R.id.w_fwd, "fwd10", 44);
        boton(c, v, par, abrir, R.id.w_next, "next", 45);
        boton(c, v, par, abrir, R.id.w_voldown, "voldown", 46);
        boton(c, v, par, abrir, R.id.w_volup, "volup", 47);
        try { m.updateAppWidget(id, v); } catch (Exception ignored) {}
    }

    private static void boton(Context c, RemoteViews v, boolean par, PendingIntent abrir, int vista, String a, int code) {
        if (!par) { v.setOnClickPendingIntent(vista, abrir); return; }
        Intent i = MandoService.orden(c, a);
        int f = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        v.setOnClickPendingIntent(vista, Build.VERSION.SDK_INT >= 26 ? PendingIntent.getForegroundService(c, code, i, f) : PendingIntent.getService(c, code, i, f));
    }

    // Portada cuadrada, pequeña (los widgets tienen un límite de memoria) y con esquinas redondeadas.
    private static Bitmap redondear(Bitmap b) {
        if (b == null) return null;
        int n = 168, lado = Math.min(b.getWidth(), b.getHeight());
        if (lado <= 0) return null;
        Bitmap out = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888);
        BitmapShader sh = new BitmapShader(b, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        Matrix mx = new Matrix();
        float e = n / (float) lado;
        mx.setScale(e, e);
        mx.postTranslate(-(b.getWidth() - lado) / 2f * e, -(b.getHeight() - lado) / 2f * e);
        sh.setLocalMatrix(mx);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        p.setShader(sh);
        new Canvas(out).drawRoundRect(new RectF(0, 0, n, n), 34, 34, p);
        return out;
    }
}
