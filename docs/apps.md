# Medvind on Android and iPhone

The phone apps are the same page as on the web, carried inside an app with [Capacitor](https://capacitorjs.com)
8. The whole city (42 MB) is in the app, so routes, search and the 3D map work without a signal; only the
forecast needs one, and the last one is kept for twelve hours. The phone's own GPS, share sheet, back
button, status bar and stay-awake are used in place of the browser's (`src/native/start.ts`).

| | |
|---|---|
| Page the apps carry | `node scripts/native.mjs` → `dist-app/` |
| Projects | `apps/android`, `apps/ios`; `npx cap sync` copies the page in |
| Name and identity | `capacitor.config.ts`: Medvind, `io.github.djboy26.medvind` (fixed for good once in a store) |
| Icons | `apps/art/draw.py` |
| Needs | Android 7 with an up-to-date WebView; iOS 16.4 |
| Links | `medvind://trip#s=<lat>,<lon>,<name>&e=<lat>,<lon>,<name>`, `&play=1` shows the ride |

**Building.** `.github/workflows/apps.yml` builds on GitHub's machines, starts the app on a simulated
phone and hangs the app and its pictures on the run. Trouble on the simulated phone does not fail the
run, so look at the pictures. Android is built on every push that touches the app. iPhone is built only
when asked for (Run workflow, or `[iphone]` in the commit message), because it needs a Mac and GitHub
does not always have one free. The Android trial app is signed with `apps/android/trial.keystore`,
which is public on purpose and good for nothing but trying; it installs beside a store version.

**Trying it.** Android: open the `.apk` on the phone and allow the install. iPhone: Apple lets an app on
only when an Apple account has signed it. With a free account and Sideloadly or AltStore the unsigned
`.ipa` runs for seven days at a time; with the paid programme, TestFlight.

**Stores.** Google Play: a developer account (once), DJ's own signing key in `MEDVIND_KEYSTORE` and
friends, `./gradlew bundleRelease`. App Store: the yearly programme, signing in Xcode. Both want a
privacy page. The app collects nothing: the position stays on the phone, and the forecast is asked for
the middle of the city.
