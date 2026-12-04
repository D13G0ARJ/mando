package io.github.d13g0arj.mando;

import android.media.MediaRoute2Info;
import android.media.MediaRoute2ProviderService;
import android.media.RoutingSessionInfo;
import android.os.Build;
import android.os.Bundle;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.RequiresApi;

import java.util.Collections;

/**
 * Publica el PC como "salida" de Mando. Desde Android 13 el sistema solo envía los botones de volumen
 * a una sesión multimedia remota si la app tiene una sesión de enrutamiento asociada: esto la crea.
 * El volumen real lo sigue gestionando el VolumeProvider de {@link MandoService}.
 */
@RequiresApi(Build.VERSION_CODES.R)
public class MandoRutas extends MediaRoute2ProviderService {

    static final String FEATURE = "io.github.d13g0arj.mando.PC";
    static final String RUTA = "mando-pc";

    static volatile MandoRutas instancia;

    @Override
    public void onCreate() {
        super.onCreate();
        instancia = this;
        publicar();
    }

    @Override
    public void onDestroy() {
        if (instancia == this) instancia = null;
        super.onDestroy();
    }

    private MediaRoute2Info ruta() {
        return new MediaRoute2Info.Builder(RUTA, MandoService.nombrePc)
                .addFeature(FEATURE)
                .addFeature(MediaRoute2Info.FEATURE_REMOTE_PLAYBACK)
                .setDescription("Mando")
                .setVolumeHandling(MediaRoute2Info.PLAYBACK_VOLUME_VARIABLE)
                .setVolumeMax(100)
                .setVolume(MandoService.nivelPc)
                .setConnectionState(MediaRoute2Info.CONNECTION_STATE_CONNECTED)
                .build();
    }

    void publicar() {
        try { notifyRoutes(Collections.singletonList(ruta())); } catch (Exception ignored) {}
    }

    @Override
    public void onCreateSession(long requestId, @NonNull String packageName, @NonNull String routeId, @Nullable Bundle hints) {
        if (!RUTA.equals(routeId)) { notifyRequestFailed(requestId, REASON_ROUTE_NOT_AVAILABLE); return; }
        RoutingSessionInfo s = new RoutingSessionInfo.Builder("mando-" + packageName, packageName)
                .addSelectedRoute(routeId)
                .setName(MandoService.nombrePc)
                .setVolumeHandling(MediaRoute2Info.PLAYBACK_VOLUME_VARIABLE)
                .setVolumeMax(100)
                .setVolume(MandoService.nivelPc)
                .build();
        notifySessionCreated(requestId, s);
    }

    @Override
    public void onReleaseSession(long requestId, @NonNull String sessionId) { notifySessionReleased(sessionId); }

    @Override
    public void onSetRouteVolume(long requestId, @NonNull String routeId, int volume) { MandoService.volumenDesdeSistema(volume); }

    @Override
    public void onSetSessionVolume(long requestId, @NonNull String sessionId, int volume) { MandoService.volumenDesdeSistema(volume); }

    @Override public void onSelectRoute(long requestId, @NonNull String sessionId, @NonNull String routeId) {}
    @Override public void onDeselectRoute(long requestId, @NonNull String sessionId, @NonNull String routeId) {}
    @Override public void onTransferToRoute(long requestId, @NonNull String sessionId, @NonNull String routeId) {}
}
