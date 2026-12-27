package io.github.d13g0arj.mando;

import android.content.Intent;
import android.os.Bundle;
import android.view.KeyEvent;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MandoPlugin.class);
        super.onCreate(savedInstanceState);
        recibirCompartido(getIntent());
        recibirAbrir(getIntent());
        recibirVoz(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        recibirCompartido(intent);
        recibirAbrir(intent);
        recibirVoz(intent);
    }

    // Micrófono del widget: la app se abre escuchando.
    private void recibirVoz(Intent intent) {
        if (intent == null || !MandoWidget.VOZ.equals(intent.getAction())) return;
        intent.setAction(Intent.ACTION_MAIN);
        MandoPlugin.pedirVoz();
    }

    // Toque en un aviso (episodio nuevo): la app lo pone en la TV.
    private void recibirAbrir(Intent intent) {
        if (intent == null || !MandoService.ABRIR.equals(intent.getAction())) return;
        String url = intent.getStringExtra("url");
        intent.setAction(Intent.ACTION_MAIN);
        if (url != null && url.startsWith("https://")) MandoPlugin.abrirEnTv(url);
    }

    // "Compartir → Mando": guarda el texto/enlace para que la app lo procese.
    private void recibirCompartido(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        String texto = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (texto == null) return;
        String asunto = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        MandoPlugin.compartido(texto, asunto);
        intent.setAction(Intent.ACTION_MAIN);
    }

    // Los botones de volumen del teléfono controlan el volumen del PC (si el ajuste está activo).
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        if (code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN) {
            MandoPlugin p = MandoPlugin.get();
            if (p != null && p.onVolumeKey(code == KeyEvent.KEYCODE_VOLUME_UP, event.getAction() == KeyEvent.ACTION_DOWN)) return true;
        }
        return super.dispatchKeyEvent(event);
    }
}
