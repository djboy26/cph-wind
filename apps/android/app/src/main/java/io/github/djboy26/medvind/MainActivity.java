package io.github.djboy26.medvind;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(StripPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
