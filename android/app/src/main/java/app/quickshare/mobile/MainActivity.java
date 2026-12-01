package app.quickshare.mobile;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(QuickShareNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
