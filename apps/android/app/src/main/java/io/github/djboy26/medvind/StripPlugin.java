package io.github.djboy26.medvind;

import android.graphics.Color;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Paints what shows behind the clock and the navigation bar when the page cannot reach there. */
@CapacitorPlugin(name = "Strip")
public class StripPlugin extends Plugin {

    @PluginMethod
    public void paint(PluginCall call) {
        int color = Color.parseColor(call.getString("color", "#ffffff"));
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(color);
            call.resolve();
        });
    }
}
