# QuickShare Cross-Platform Native Build Guide

This repository uses an automated multi-platform dependency audit and reusable GitHub Actions pipelines to build QuickShare natively across **Android**, **Windows**, **iOS**, and **macOS** without altering the Vercel web deployment or exposing environment secrets.

## 1. Automated Dependency Management

- **Cross-platform lockfile (`package-lock.json`)**: Contains optional platform-specific native bindings for Windows (`@tauri-apps/cli-win32-x64-msvc`, `@rolldown/binding-win32-x64-msvc`, `@tailwindcss/oxide-win32-x64-msvc`), macOS (`darwin-arm64`, `darwin-x64`), and Linux (`linux-x64-gnu`).
- **Audit script (`scripts/verify-deps.mjs`)**: Run `npm run deps:audit` (or `node scripts/verify-deps.mjs --platform=windows|android|ios|macos`) to validate that `package.json`, `package-lock.json`, and installed optional platform packages match cleanly.
- **Reproducible CI install**: Every workflow installs with:
  ```bash
  npm ci --include=optional --legacy-peer-deps
  ```
  with `npm_config_optional=true` so `esbuild` optional peer bounds (`vite`) and Tauri native platform binaries never fail on `windows-latest`, `macos-latest`, or `ubuntu-latest`.

## 2. Reusable & Master GitHub Actions Workflows

Each platform has its own standalone reusable workflow (`workflow_call` + `workflow_dispatch`) orchestrated independently by `.github/workflows/build-native.yml` (one platform failing does not block the others):

| Platform | Workflow File | Runner | Outputs & Artifact Names |
| --- | --- | --- | --- |
| **Android** | `.github/workflows/build-android.yml` | `ubuntu-latest` (Node 22, Temurin JDK 21, Android SDK 36, Gradle cache) | `QuickShare-android-debug-apk` (`app-debug.apk`), `QuickShare-android-release-aab` (unsigned release-ready `app-release.aab`) |
| **Windows** | `.github/workflows/build-windows.yml` | `windows-latest` (Node 22, Rust stable MSVC, NSIS, Rust cache) | `QuickShare-windows-nsis-installer` (`QuickShare_*_x64-setup.exe`) |
| **iOS** | `.github/workflows/build-ios.yml` | `macos-latest` (Node 22, Xcode, SwiftPM + CocoaPods caches) | `QuickShare-ios-unsigned-app` (unsigned `App.app` validation bundle) |
| **macOS** | `.github/workflows/build-macos.yml` | `macos-latest` (Node 22, Rust `aarch64-apple-darwin` + `x86_64-apple-darwin`, Rust cache) | `QuickShare-macos-universal-dmg` (`QuickShare_*_universal.dmg`) |

### Triggering Builds
- **Automatic**: Any push to `main` touching web source, Capacitor/Tauri config, `package*.json`, `scripts/**`, or `.github/workflows/**` launches all 4 platform jobs in parallel.
- **Manual**: Open **GitHub → Actions → Build Native Packages → Run workflow** and toggle `build_android`, `build_windows`, `build_ios`, or `build_macos` individually (or run a single reusable workflow directly).

## 3. Exporting From Google AI Studio to GitHub (Without VS Code)

1. In Google AI Studio, click **Download / Export project** (or **Export to GitHub** if linked to your account) to obtain the updated project archive.
2. In your GitHub repository (`Deekshith123-ram/QUICKSHARE`), upload or commit the updated files to `main` via GitHub's web UI (**Add file → Upload files** or GitHub web editor), making sure **not** to commit any local `.env` or secret files.
3. Never modify or expose your existing Vercel or Upstash Redis environment variables (`UPSTASH_REDIS_REST_*`, `SESSION_SECRET`).
4. Once pushed to `main`, check the **Actions** tab on GitHub to download each verified build artifact.

## 4. Apple Code Signing & Notarization (Separate Optional Step)

No Apple Developer account or paid certificates are required to compile and validate the **iOS** and **macOS** CI builds above:

- **iOS (`QuickShare-ios-unsigned-app`)**: Built with `CODE_SIGNING_ALLOWED=NO` to verify TypeScript, Capacitor 8 SwiftPM plugins (`App`, `Filesystem`, `LocalNotifications`, `SplashScreen`), `QuickShareNativePlugin.swift`, and `Info.plist` permissions compile cleanly.
  - **To install on an iPhone or publish to TestFlight / App Store**: Open `ios/App/App.xcodeproj` in Xcode on a Mac (or configure CI secrets for a `.p12` Distribution Certificate, `.mobileprovision` provisioning profile, and App Store Connect API key), select your Apple Team under **Signing & Capabilities**, and archive/export a signed `.ipa`.
- **macOS (`QuickShare-macos-universal-dmg`)**: Built as a universal (`arm64` + `x86_64`) Tauri `.dmg` with ad-hoc signing.
  - **On macOS without Developer ID notarization**: Gatekeeper will warn on first launch; users can open via **Right-click → Open** (or **System Settings → Privacy & Security → Open Anyway**).
  - **For silent Gatekeeper verification**: Configure `APPLE_SIGNING_IDENTITY`, `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, and notarization secrets (`APPLE_ID` / App Store Connect API key) in GitHub Secrets for Tauri's signing step.

## 5. Android Play Store Signing (Optional)

- `app-debug.apk` uses standard Android debug signing and installs directly on Android devices (with *Install unknown apps* enabled).
- `app-release.aab` builds unsigned by default. To produce a Play Store-signed AAB locally or in CI, configure `QUICKSHARE_KEYSTORE_FILE`, `QUICKSHARE_KEYSTORE_PASSWORD`, `QUICKSHARE_KEY_ALIAS`, and `QUICKSHARE_KEY_PASSWORD` as referenced in `android/app/build.gradle`.
