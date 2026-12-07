# Building an Android APK Locally

This project is configured for local Android APK builds with package ID `com.wihn.wihnnotes` (in `app.json`) and an `apk` build profile (`preview` in `eas.json`).

## Prerequisites

1. **Java Development Kit (JDK 17+)**
   Verify with:
   ```bash
   java -version
   ```
2. **Android SDK (`ANDROID_HOME` / `sdk.dir`)**
   Your Android SDK is located at `/Users/mdabidhossain/Library/Android/sdk`. Ensure `ANDROID_HOME` is exported in your shell (for example, in `~/.zshrc`):
   ```bash
   export ANDROID_HOME="/Users/mdabidhossain/Library/Android/sdk"
   export PATH="$PATH:$ANDROID_HOME/platform-tools"
   ```
   Verify in a terminal:
   ```bash
   echo "$ANDROID_HOME"
   adb --version
   ```

## Pre-Build Checks

Run these before building to catch config, lint, or TypeScript issues early:

```bash
npx expo-doctor
npx expo lint
npx tsc --noEmit
```

---

## Option 1: Local EAS Build (Recommended)

This runs the exact EAS build pipeline locally on your Mac and outputs a signed `.apk` in the project directory.

### One-Time Expo Project Link
Even for `--local` builds, EAS CLI requires an Expo account session and a linked `extra.eas.projectId` in `app.json`:

```bash
npx eas-cli@latest login
npx eas-cli@latest init
```

> **Optional — Manage Signing Keystore Locally:**
> By default, EAS manages your Android keystore remotely on your Expo account. If you prefer to keep your keystore and passwords purely local:
> 1. Add `"credentialsSource": "local"` to the `preview` profile in `eas.json`.
> 2. Create a `credentials.json` file at the project root (already ignored by `.gitignore`):
>    ```json
>    {
>      "android": {
>        "keystore": {
>          "keystorePath": "path/to/your-release.keystore",
>          "keystorePassword": "YOUR_KEYSTORE_PASSWORD",
>          "keyAlias": "YOUR_KEY_ALIAS",
>          "keyPassword": "YOUR_KEY_PASSWORD"
>        }
>      }
>    }
>    ```

### Build the APK

```bash
npx eas-cli@latest build --platform android --profile preview --local
```

When finished, EAS CLI prints the path to the generated `.apk` file in your project root.

---

## Option 2: Pure Local Gradle Build (No Expo Account Required)

Because this project uses Continuous Native Generation (`android/` is generated and gitignored), you can generate the native Android project and build directly with Gradle:

1. Generate the `android/` directory:
   ```bash
   npx expo prebuild --platform android
   ```
2. Ensure `android/local.properties` points to your Android SDK (if not already generated from `ANDROID_HOME`):
   ```bash
   echo "sdk.dir=/Users/mdabidhossain/Library/Android/sdk" > android/local.properties
   ```
3. Build the release APK:
   ```bash
   cd android && ./gradlew assembleRelease
   ```
   *(For a quick debug APK instead, run `./gradlew assembleDebug`.)*

4. Find the output APK at:
   - Release: `android/app/build/outputs/apk/release/app-release.apk`
   - Debug: `android/app/build/outputs/apk/debug/app-debug.apk`

> **Note:** Do not edit files inside `android/` by hand. Put native configuration and permissions in `app.json`, then regenerate with `npx expo prebuild --platform android --clean` when needed. Also note that `assembleRelease` signs with the default debug keystore unless you configure release signing in Gradle.

---

## Installing the APK on a Device or Emulator

Connect an Android device (with USB debugging enabled) or start an emulator, then run:

```bash
adb install path/to/your-app.apk
```

If reinstalling over a build signed with a different key, uninstall the existing app first:

```bash
adb uninstall com.wihn.wihnnotes
adb install path/to/your-app.apk
```

## Bumping the Version Before a New Release

Update both `expo.version` and `expo.android.versionCode` in `app.json`:

- `expo.version`: User-facing version string (e.g. `"1.0.1"`)
- `expo.android.versionCode`: Integer that must increase for each release (e.g. `2`)
