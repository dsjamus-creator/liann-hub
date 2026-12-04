# PhrasePath Windows test app

Version 0.1.0-test.1; application ID `com.lwliann.phrasepath.desktop`.

This Windows x64 Electron app opens the canonical LWL PhrasePath planner. It has its own persistent account/cookie and IndexedDB profile, Windows Start menu/desktop shortcuts, user-selected imports and downloads, and a connection-recovery screen. It uses the existing LWL email-code sign-in; Google or Microsoft sign-in may need the system browser and is not claimed as verified in this wrapper.

Only the LWL backend origin stays inside the isolated, sandboxed renderer. Other HTTPS destinations open in the system browser. Camera, microphone, screen sharing and unrelated permissions are denied. A top-level LWL location request needs an explicit window-scoped native prompt. Revocation is available in the menu. Actual Windows location delivery, precise fixes and sleep/minimize behavior require physical-device acceptance; this is not the Android Fused Location tracker. Closing the app stops capture.

The web service updates independently. The desktop binary has a separate version; this first test installer has no automatic binary updater. The installer is unsigned, not a Microsoft Store release. No account, real location or personal file is used by CI tests.

Build on Windows with Node 22: `npm ci`, `npm test`, `npm run dist:win`. The icon is prepared from the existing Hub PhrasePath asset. CI also launches the packaged executable in a disposable profile with `--phrasepath-smoke-test` to check packaged identity and renderer isolation; this does not prove live sign-in or location delivery. The release workflow publishes immutable files under their source SHA, with byte count and SHA-256.
