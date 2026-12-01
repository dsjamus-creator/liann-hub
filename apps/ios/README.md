# LiANN iPhone and iPad preparation

The Hub is the primary entry point. Individual apps are optional installations linked from the Hub to their official store/test listings. iOS installations use App Store or TestFlight, not a downloadable unsigned IPA. No app is silently installed and no App Store IDs have been invented.

The current nine native targets are LiANN Hub, PhrasePath, PhrasePath Notes, ReadReveal, AlongSide, PolyFlow, Pinyin Tiles, Pinyin Puzzle and Pinyin Mahjong Tones. Dual Subs and LyricSync have separate Safari companion/extension projects generated from the exact public Hub packages after byte count and SHA-256 verification. TransApp and the announced video game have no released source app to port yet.

Every app targets iPhone and iPad on iOS/iPadOS 16+. Apps reuse the current deployed web applications and authoritative LWL accounts, roles and data APIs. Native wrappers are preparation builds, not evidence that every web feature has passed iOS acceptance. Native email-code authentication uses the existing Supabase configuration and canonical identity endpoint, stores rotated tokens in device-only Keychain and enters backend apps through the existing 60-second single-use session pass. It never injects bearer tokens into JavaScript. Hub and games use their own existing web sign-in. Institutional OAuth/membership flows need separate device validation.

| App | Native additions | Permission scope |
| --- | --- | --- |
| Hub and Pinyin games | iPhone/iPad container, navigation, downloads/export | No microphone, camera or background location |
| PhrasePath | CoreLocation, protected account-scoped durable queue, explicit acknowledgements, original-observation export, GPS speed/course metadata, live conversation entry | Foreground-started location recording may continue in the background; microphone only on the canonical planner main frame while active; no saved audio recording |
| PhrasePath Notes / ReadReveal | File imports through the system picker, downloads/share sheet, independent app identity | No background location or live microphone access |
| AlongSide | Classroom media requests | Explicit microphone/camera prompts for the trusted visible classroom main frame |
| PolyFlow | CoreMIDI input to the existing embedded player; MIDI stream decoding, touch instruments retained | Trusted visible PolyFlow microphone for existing voice-onset input; no camera |
| Dual Subs / LyricSync | Safari iOS adaptation, mobile YouTube match, responsive controls, existing Hub icons | User enables Safari extension and grants website access; no microphone or camera added |

The PhrasePath recorder starts only when explicitly requested while the app is active. It uses the existing native-session ownership API and `ios_corelocation`, retaining approximate/mock/poor fixes as labelled observations. App termination/restart does not silently restart recording. The protected atomic file outbox remains bound to its original account and trip and only acknowledges the exact IDs returned for its batch. Closing an app or switching accounts never deletes its outbox. Server conflicts/access failures retain observations for retry/export. Native GPS continues separately from foreground-only microphone streaming. Original speed values are metadata, not road speed limits or a certified speedometer.

## Build and validation

On macOS with Xcode, XcodeGen, Python and Pillow installed:

```sh
python3 -m pip install Pillow==11.3.0
bash apps/ios/ci-build.sh
python3 apps/ios/prepare-safari.py
```

The workflow builds all simulator apps, runs core privacy/quality/offline-queue/MIDI tests, and exercises text entry in each real WebKit container on iPhone and iPad. Public-entry tests load each deployed application's signed-out/public page without creating accounts or touching trips. Unsigned device archives and test result bundles are artifacts, never public install links. The two Safari app/extension targets are also compiled for simulator/device; they are not automatically enabled in Safari.

## Acceptance still required

- Apple Team selection, correct production bundle IDs/profiles, signing, TestFlight invitation and physical iPhone/iPad installation.
- Actual account sign-in/refresh/sign-out, institutional memberships, document/photo/URL imports, saved-word persistence and cross-account isolation in each relevant app.
- PhrasePath foreground, Home, lock, precise/reduced accuracy, offline recovery, force quit/restart, battery restrictions, real microphone deny/revoke/background and Azure bidirectional speech/TTS.
- PolyFlow USB/Bluetooth MIDI hardware and voice-onset behavior. External display/pop-up behavior and Safari media export constraints are not yet accepted.
- AlongSide camera/mic/WebRTC classroom session and tutor/student permission tests.
- Dual Subs real mobile YouTube subtitle selection, bilingual overlay/bar, dictionary/saved words and export; LyricSync visible-tab capture, yellow selection rectangle, OCR models/WASM memory, pinyin/translation and export on both iPhone and iPad. App compilation is not a pass for these flows.
- All layouts on real tablet sizes, rotation, split-screen, keyboards, VoiceOver, large text and intermittent network.

Existing trips, browser stores, account/access settings, Google Drive's disconnected state and production download files are preserved. App Store submission is a separate final release action after these checks and signing.
