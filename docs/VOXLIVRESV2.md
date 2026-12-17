# VOXLIVRE SV2

VOXLIVRE SV2 is the independent Android installation variant of VOXLIVRE.

## Independent installation identity

- Display name: VOXLIVRE SV2
- Expo slug: voxlivresv2
- Android application ID: `fr.voxlivre.sv2`
- Deep-link scheme: `voxlivresv2`
- Target ABI: `arm64-v8a` (POCO F8 Pro)
- Minimum Android SDK: 24

The distinct Android application ID allows VOXLIVRE SV2 to be installed alongside the original VOXLIVRE without replacing its package or app data.

## Included development base

This branch is based on `feature/background-conversion-and-custom-voices`, which contains the in-progress native Android foreground conversion service, notifications, and local custom-voice/Qwen3-TTS work.

These features remain subject to device validation. In particular, verify cold start, model download/storage, MP3 voice import, conversion while backgrounded, lock-screen behavior, cancellation, and final notification on the POCO F8 Pro / HyperOS.

## Build an Android APK

A real APK must be produced by an Android build environment; changing the Expo package identity does not itself create an APK.

With the repository checked out at `feature/voxlivresv2`:

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm test
npx expo prebuild --platform android
cd android
./gradlew assembleRelease
```

Expected APK location (if the native release build succeeds):

`android/app/build/outputs/apk/release/app-release.apk`

Use an ARM64 Android build environment with the Android SDK/NDK and Java versions compatible with the project's Expo/React Native toolchain. Do not distribute the APK until the release build and on-device tests pass.

## Release checklist

- [ ] TypeScript check passes.
- [ ] Unit tests pass.
- [ ] Android release APK compiles for arm64-v8a.
- [ ] APK installs beside the original VOXLIVRE.
- [ ] Existing VOXLIVRE data remains untouched.
- [ ] App opens from a cold start (no logo hang).
- [ ] MP3 import and personal voice profile creation work.
- [ ] Local French synthesis works after model download.
- [ ] Background conversion continues with a persistent notification.
- [ ] Completion/failure/cancellation notifications work.
- [ ] HyperOS battery/background restrictions are documented and tested.
