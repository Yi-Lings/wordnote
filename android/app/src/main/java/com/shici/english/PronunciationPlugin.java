package com.shici.english;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.media.AudioAttributes;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.Log;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Locale;
import java.util.List;
import java.util.Map;
import java.util.Set;

@CapacitorPlugin(name = "Pronunciation")
public class PronunciationPlugin extends Plugin {
    private static final String TAG = "WordnotePronunciation";
    private static final long INITIALIZATION_TIMEOUT_MS = 12000L;
    private static final long TTS_START_TIMEOUT_MS = 6000L;
    private static final long TTS_COMPLETION_TIMEOUT_MS = 10000L;
    private static final String TTS_SUPERSEDED_CODE = "TTS_SUPERSEDED";
    private static final int MAX_PENDING_REQUESTS = 4;

    private TextToSpeech textToSpeech;
    private Handler mainHandler;
    private Runnable initializationTimeout;
    private final ArrayDeque<PendingSpeak> pendingRequests = new ArrayDeque<>();
    private final Map<String, ActiveSpeak> inFlightCalls = new HashMap<>();
    private boolean ready = false;
    private boolean initializationFailed = false;
    private boolean destroyed = false;
    private String activeAccent;
    private int utteranceNumber = 0;

    @Override
    public void load() {
        mainHandler = new Handler(Looper.getMainLooper());
        destroyed = false;
        initializeTextToSpeech();
    }

    private void initializeTextToSpeech() {
        ready = false;
        initializationFailed = false;
        activeAccent = null;
        TextToSpeech.OnInitListener listener = status ->
            postToMain(() -> onTextToSpeechInitialized(status));
        String engine = chooseEnginePackage();
        try {
            textToSpeech = engine == null
                ? new TextToSpeech(getContext(), listener)
                : new TextToSpeech(getContext(), listener, engine);
            Log.d(TAG, "Initializing TTS engine: " + (engine == null ? "system-default" : engine));
        } catch (RuntimeException error) {
            Log.e(TAG, "Unable to create TTS engine", error);
            failInitialization("Android English TTS is unavailable");
            return;
        }
        initializationTimeout = () -> {
            if (!destroyed && !ready) {
                failInitialization("Android English TTS initialization timed out");
            }
        };
        mainHandler.postDelayed(initializationTimeout, INITIALIZATION_TIMEOUT_MS);
    }

    private String chooseEnginePackage() {
        String configured = Settings.Secure.getString(
            getContext().getContentResolver(),
            Settings.Secure.TTS_DEFAULT_SYNTH
        );
        if (!TextUtils.isEmpty(configured)) return configured;

        Intent serviceIntent = new Intent(TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE);
        List<ResolveInfo> services = getContext().getPackageManager()
            .queryIntentServices(serviceIntent, PackageManager.MATCH_ALL);
        for (ResolveInfo service : services) {
            String packageName = service.serviceInfo == null ? null : service.serviceInfo.packageName;
            if ("com.google.android.tts".equals(packageName)) return packageName;
        }
        for (ResolveInfo service : services) {
            if (service.serviceInfo != null) return service.serviceInfo.packageName;
        }
        return null;
    }

    private void onTextToSpeechInitialized(int status) {
        if (destroyed || textToSpeech == null) return;
        if (status != TextToSpeech.SUCCESS) {
            failInitialization("Android English TTS is unavailable");
            return;
        }

        if (initializationTimeout != null) {
            mainHandler.removeCallbacks(initializationTimeout);
            initializationTimeout = null;
        }

        textToSpeech.setAudioAttributes(new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build());
        textToSpeech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override
            public void onStart(String utteranceId) {
                Log.d(TAG, "TTS started: " + utteranceId);
                postToMain(() -> markInFlightCallStarted(utteranceId));
            }

            @Override
            public void onDone(String utteranceId) {
                Log.d(TAG, "TTS completed: " + utteranceId);
                postToMain(() -> completeInFlightCall(utteranceId));
            }

            @Override
            public void onAudioAvailable(String utteranceId, byte[] audio) {
                if (audio == null || audio.length == 0) return;
                postToMain(() -> markInFlightAudioAvailable(utteranceId));
            }

            @Override
            public void onError(String utteranceId) {
                Log.e(TAG, "TTS error: " + utteranceId);
                postToMain(() -> rejectInFlightCall(
                    utteranceId,
                    "Android TTS failed to synthesize audio",
                    false
                ));
            }

            @Override
            public void onError(String utteranceId, int errorCode) {
                Log.e(TAG, "TTS error " + errorCode + ": " + utteranceId);
                postToMain(() -> rejectInFlightCall(
                    utteranceId,
                    "Android TTS failed to synthesize audio",
                    false
                ));
            }

            @Override
            public void onStop(String utteranceId, boolean interrupted) {
                Log.d(TAG, "TTS stopped: " + utteranceId + ", interrupted=" + interrupted);
                postToMain(() -> rejectInFlightCall(
                    utteranceId,
                    "Android TTS playback stopped",
                    false
                ));
            }
        });

        ready = true;
        initializationFailed = false;
        Log.d(TAG, "TTS engine ready");
        if (mainHandler != null) {
            mainHandler.post(this::drainPendingRequests);
        } else {
            drainPendingRequests();
        }
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "").trim();
        String accent = normalizeAccent(call.getString("accent", "us"));
        if (text.isEmpty()) {
            call.reject("Text is required");
            return;
        }

        if (mainHandler == null) {
            call.reject("Android English TTS is unavailable");
            return;
        }
        mainHandler.post(() -> queueSpeak(call, text, accent));
    }

    private void queueSpeak(PluginCall call, String text, String accent) {
        if (destroyed || initializationFailed) {
            call.reject("Android English TTS is unavailable");
            return;
        }
        if (!ready || textToSpeech == null) {
            if (pendingRequests.size() >= MAX_PENDING_REQUESTS) {
                PendingSpeak dropped = pendingRequests.removeFirst();
                dropped.call.reject("Android TTS request was superseded", TTS_SUPERSEDED_CODE);
            }
            pendingRequests.addLast(new PendingSpeak(call, text, accent));
            return;
        }

        speakNow(call, text, accent);
    }

    private void drainPendingRequests() {
        while (!pendingRequests.isEmpty() && ready && !destroyed) {
            PendingSpeak request = pendingRequests.removeFirst();
            speakNow(request.call, request.text, request.accent);
        }
    }

    private void speakNow(PluginCall call, String text, String accent) {
        rejectSupersededCalls();
        if (!configureVoice(accent)) {
            call.reject("No " + ("uk".equals(accent) ? "en-GB" : "en-US") + " voice is available");
            return;
        }

        queueUtterance(call, text, accent);
    }

    private void queueUtterance(PluginCall call, String text, String accent) {
        String utteranceId = "wordnote-pronunciation-" + (++utteranceNumber);
        Runnable startTimeout = () -> timeoutInFlightCall(utteranceId, "Android TTS did not start");
        inFlightCalls.put(
            utteranceId,
            new ActiveSpeak(call, startTimeout, "uk".equals(accent))
        );
        mainHandler.postDelayed(startTimeout, TTS_START_TIMEOUT_MS);
        int result;
        try {
            result = textToSpeech.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId);
        } catch (RuntimeException error) {
            Log.e(TAG, "Unable to queue TTS audio", error);
            rejectInFlightCall(
                utteranceId,
                "Android TTS failed to queue audio",
                false
            );
            return;
        }
        if (result == TextToSpeech.ERROR) {
            rejectInFlightCall(
                utteranceId,
                "Android TTS failed to queue audio",
                false
            );
        }
    }

    private boolean configureVoice(String accent) {
        if (textToSpeech == null) return false;
        Locale requestedLocale = "uk".equals(accent) ? Locale.UK : Locale.US;
        if (accent.equals(activeAccent) && activeVoiceMatches(requestedLocale)) return true;

        boolean configured = configureExactVoice(requestedLocale, false)
            || configureExactVoice(requestedLocale, true)
            || setLanguageIfAvailable(requestedLocale);

        activeAccent = configured ? accent : null;
        if (configured) logConfiguredVoice(accent);
        return configured;
    }

    private boolean activeVoiceMatches(Locale locale) {
        Voice voice = textToSpeech.getVoice();
        if (voice == null) {
            Set<Voice> voices = textToSpeech.getVoices();
            return voices == null || voices.isEmpty();
        }
        Locale voiceLocale = voice.getLocale();
        return isUsableEnglishVoice(voice, true)
            && voiceLocale != null
            && locale.getLanguage().equalsIgnoreCase(voiceLocale.getLanguage())
            && locale.getCountry().equalsIgnoreCase(voiceLocale.getCountry());
    }

    private boolean configureExactVoice(Locale locale, boolean networkRequired) {
        Voice selectedVoice = findBestVoice(locale, networkRequired);
        if (selectedVoice != null) {
            return textToSpeech.setVoice(selectedVoice) == TextToSpeech.SUCCESS;
        }

        // Some older engines do not expose Voice records. In that case setLanguage
        // is the only way to request a country-specific local voice.
        Set<Voice> voices = textToSpeech.getVoices();
        if (voices != null && !voices.isEmpty()) return false;
        return setLanguageIfAvailable(locale);
    }

    private boolean setLanguageIfAvailable(Locale locale) {
        int languageStatus = textToSpeech.setLanguage(locale);
        return languageStatus == TextToSpeech.LANG_COUNTRY_AVAILABLE
            || languageStatus == TextToSpeech.LANG_COUNTRY_VAR_AVAILABLE;
    }

    private void logConfiguredVoice(String accent) {
        Voice voice = textToSpeech == null ? null : textToSpeech.getVoice();
        if (voice == null) {
            Log.d(TAG, "Configured TTS voice: accent=" + accent + ", voice=language-default");
            return;
        }
        Locale locale = voice.getLocale();
        Log.d(TAG, "Configured TTS voice: accent=" + accent
            + ", voice=" + voice.getName()
            + ", locale=" + (locale == null ? "unknown" : locale.toLanguageTag())
            + ", network=" + voice.isNetworkConnectionRequired()
            + ", latency=" + voice.getLatency()
            + ", quality=" + voice.getQuality());
    }

    private Voice findBestVoice(Locale locale, boolean networkRequired) {
        Set<Voice> voices = textToSpeech.getVoices();
        if (voices == null) return null;

        Voice best = null;
        for (Voice voice : voices) {
            Locale voiceLocale = voice.getLocale();
            if (!isUsableEnglishVoice(voice, true)
                || voice.isNetworkConnectionRequired() != networkRequired
                || voiceLocale == null
                || !locale.getLanguage().equalsIgnoreCase(voiceLocale.getLanguage())
                || !locale.getCountry().equalsIgnoreCase(voiceLocale.getCountry())) {
                continue;
            }
            if (best == null
                || voice.getLatency() < best.getLatency()
                || (voice.getLatency() == best.getLatency() && voice.getQuality() > best.getQuality())) {
                best = voice;
            }
        }
        return best;
    }

    private boolean isUsableEnglishVoice(Voice voice, boolean allowNetwork) {
        if (voice == null || (!allowNetwork && voice.isNetworkConnectionRequired())) return false;
        Locale locale = voice.getLocale();
        if (locale == null || !Locale.ENGLISH.getLanguage().equalsIgnoreCase(locale.getLanguage())) {
            return false;
        }
        Set<String> features = voice.getFeatures();
        return features == null
            || !features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);
    }

    private void failInitialization(String message) {
        ready = false;
        initializationFailed = true;
        if (initializationTimeout != null && mainHandler != null) {
            mainHandler.removeCallbacks(initializationTimeout);
            initializationTimeout = null;
        }
        while (!pendingRequests.isEmpty()) {
            pendingRequests.removeFirst().call.reject(message);
        }
        rejectAllInFlightCalls(message);
        Log.e(TAG, message);
    }

    private void postToMain(Runnable action) {
        if (mainHandler != null) mainHandler.post(action);
    }

    private void resolveInFlightCall(String utteranceId) {
        ActiveSpeak active = removeInFlightCall(utteranceId);
        if (active == null) return;
        active.call.resolve();
    }

    private void completeInFlightCall(String utteranceId) {
        ActiveSpeak active = inFlightCalls.get(utteranceId);
        if (active == null) return;
        if (active.requiresAudioEvidence && !active.audioAvailable) {
            rejectInFlightCall(
                utteranceId,
                "en-GB voice completed without producing audio",
                false
            );
            return;
        }
        resolveInFlightCall(utteranceId);
    }

    private void markInFlightAudioAvailable(String utteranceId) {
        ActiveSpeak active = inFlightCalls.get(utteranceId);
        if (active != null) active.audioAvailable = true;
    }

    private void markInFlightCallStarted(String utteranceId) {
        ActiveSpeak active = inFlightCalls.get(utteranceId);
        if (active == null || mainHandler == null) return;
        mainHandler.removeCallbacks(active.timeout);
        active.timeout = () -> timeoutInFlightCall(utteranceId, "Android TTS playback timed out");
        mainHandler.postDelayed(active.timeout, TTS_COMPLETION_TIMEOUT_MS);
    }

    private ActiveSpeak removeInFlightCall(String utteranceId) {
        ActiveSpeak active = inFlightCalls.remove(utteranceId);
        if (active != null && mainHandler != null) mainHandler.removeCallbacks(active.timeout);
        return active;
    }

    private void timeoutInFlightCall(String utteranceId, String message) {
        rejectInFlightCall(utteranceId, message, true);
    }

    private void rejectInFlightCall(
        String utteranceId,
        String message,
        boolean stopCurrentUtterance
    ) {
        ActiveSpeak active = removeInFlightCall(utteranceId);
        if (active == null) return;
        if (stopCurrentUtterance && textToSpeech != null) textToSpeech.stop();
        active.call.reject(message);
    }

    private void rejectSupersededCalls() {
        boolean wasSpeaking = !inFlightCalls.isEmpty();
        for (ActiveSpeak active : inFlightCalls.values()) {
            if (mainHandler != null) mainHandler.removeCallbacks(active.timeout);
            active.call.reject("Android TTS request was superseded", TTS_SUPERSEDED_CODE);
        }
        inFlightCalls.clear();
        if (wasSpeaking && textToSpeech != null) textToSpeech.stop();
    }

    private void rejectAllInFlightCalls(String message) {
        for (ActiveSpeak active : inFlightCalls.values()) {
            if (mainHandler != null) mainHandler.removeCallbacks(active.timeout);
            active.call.reject(message);
        }
        inFlightCalls.clear();
    }

    private String normalizeAccent(String accent) {
        return "uk".equalsIgnoreCase(accent) ? "uk" : "us";
    }

    @Override
    protected void handleOnDestroy() {
        destroyed = true;
        failInitialization("Android English TTS stopped");
        if (textToSpeech != null) {
            textToSpeech.stop();
            textToSpeech.shutdown();
            textToSpeech = null;
        }
        ready = false;
        activeAccent = null;
        super.handleOnDestroy();
    }

    private static final class ActiveSpeak {
        private final PluginCall call;
        private final boolean requiresAudioEvidence;
        private boolean audioAvailable;
        private Runnable timeout;

        private ActiveSpeak(
            PluginCall call,
            Runnable timeout,
            boolean requiresAudioEvidence
        ) {
            this.call = call;
            this.timeout = timeout;
            this.requiresAudioEvidence = requiresAudioEvidence;
        }
    }

    private static final class PendingSpeak {
        private final PluginCall call;
        private final String text;
        private final String accent;

        private PendingSpeak(PluginCall call, String text, String accent) {
            this.call = call;
            this.text = text;
            this.accent = accent;
        }
    }
}
