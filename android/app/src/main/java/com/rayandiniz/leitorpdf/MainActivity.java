package com.rayandiniz.leitorpdf;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugin do próprio app: recebe o PDF que outro app mandou abrir ("Abrir com" e "Compartilhar").
        registerPlugin(ArquivoAbertoPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
