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
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        recibirCompartido(intent);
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
