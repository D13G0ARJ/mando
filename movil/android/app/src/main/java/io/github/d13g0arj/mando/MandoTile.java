package io.github.d13g0arj.mando;

import android.content.ComponentName;
import android.content.Context;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

import androidx.annotation.RequiresApi;
import androidx.core.content.ContextCompat;

/** Botón de ajustes rápidos: pausa o sigue lo que suena en la TV. */
@RequiresApi(24)
public class MandoTile extends TileService {

    static void actualizar(Context c) {
        if (Build.VERSION.SDK_INT < 24) return;
        try { requestListeningState(c, new ComponentName(c, MandoTile.class)); } catch (Exception ignored) {}
    }

    @Override
    public void onStartListening() {
        Tile t = getQsTile();
        if (t == null) return;
        boolean par = MandoService.emparejado(this);
        String titulo = MandoService.titulo;
        t.setState(!par ? Tile.STATE_UNAVAILABLE : MandoService.sonando ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
        t.setIcon(Icon.createWithResource(this, titulo == null ? R.drawable.ic_stat_mando : MandoService.sonando ? R.drawable.w_pause : R.drawable.w_play));
        t.setLabel("Mando");
        if (Build.VERSION.SDK_INT >= 29) t.setSubtitle(titulo != null ? titulo : MandoService.enLinea ? "Nada en la TV" : "Pausar la TV");
        t.updateTile();
    }

    @Override
    public void onClick() {
        try { ContextCompat.startForegroundService(this, MandoService.orden(this, "toggle")); } catch (Exception ignored) {}
    }
}
