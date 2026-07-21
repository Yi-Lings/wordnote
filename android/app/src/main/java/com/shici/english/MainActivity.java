package com.shici.english;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(PronunciationPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
