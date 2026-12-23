#!/usr/bin/env bash
# Starts the Android app on an emulator, opens a trip, plays the ride, follows a made-up GPS, and takes
# pictures. Fails when the app dies or never draws the city.   try-android.sh <apk> <out dir>
set -uo pipefail
APK=$1 OUT=$2 APP=io.github.djboy26.medvind.trial IMG="system-images;android-36;google_apis;x86_64"; mkdir -p "$OUT"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
export ANDROID_AVD_HOME="$HOME/.android/avd"; mkdir -p "$ANDROID_AVD_HOME"
yes | sdkmanager --licenses >/dev/null 2>&1; sdkmanager --install "$IMG" emulator platform-tools >/dev/null || exit 1
echo no | avdmanager create avd -f -n t -k "$IMG" -d pixel_7 >/dev/null || exit 1
# Not swiftshader_indirect: that old translator leaves the city black and then crashes the emulator itself.
emulator -avd t -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -gpu "${GPU:-swangle_indirect}" -memory 4096 -cores 4 > "$OUT/emulator.txt" 2>&1 &
sleep 5; pgrep -f "avd t" >/dev/null || { cat "$OUT/emulator.txt"; exit 1; }
adb() { timeout 60 "$ANDROID_HOME/platform-tools/adb" "$@"; }   # a busy emulator sometimes never answers
timeout 300 adb wait-for-device; for _ in $(seq 100); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 3; done
adb shell settings put global hide_error_dialogs 1; adb shell settings put global window_animation_scale 0; adb shell settings put system screen_off_timeout 1800000; adb shell svc power stayon true; grep -i "graphics\|gpu\|renderer" "$OUT/emulator.txt" | head -n 8; adb shell dumpsys package com.google.android.webview | grep -m1 versionName
timeout 200 "$ANDROID_HOME/platform-tools/adb" install -r "$APK" || exit 1; adb logcat -c
shot() { adb exec-out screencap -p > "$OUT/$1.png"; echo "$1 $(stat -c %s "$OUT/$1.png")"; }
ask() { adb forward tcp:9222 "localabstract:webview_devtools_remote_$(adb shell pidof $APP | tr -d "\r")" >/dev/null && timeout 280 node scripts/apps/ask.mjs > "$OUT/$1.json" 2>&1; cat "$OUT/$1.json"; }
view() { adb shell "am start -a android.intent.action.VIEW -d '$1' $APP" >/dev/null; }
said() { adb logcat -d | grep -c "$1"; }
adb shell am start -W -n "$APP/io.github.djboy26.medvind.MainActivity"; sleep 3; shot 1-starting; sleep 60; shot 2-first-screen; ask drawing
view "$TRIP"; sleep 60; shot 3-ways
view "$TRIP&play=1"; sleep 60; shot 4-ride; sleep 15; shot 5-ride-later
adb shell input keyevent BACK; sleep 6; shot 6-back-from-ride
# "Ride along": the phone asks for the position first
adb emu geo fix 12.53815 55.70012 >/dev/null; adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml "$OUT/ui.xml" >/dev/null 2>&1
tap() { python3 - "$OUT/ui.xml" "$1" <<'P'
import re, sys
for n in re.findall(r"<node [^>]*>", open(sys.argv[1], encoding="utf8").read()):
    t = re.search(r'text="([^"]*)"', n)[1]; b = list(map(int, re.findall(r"\d+", re.search(r'bounds="([^"]*)"', n)[1])))
    if re.fullmatch(sys.argv[2], t): print((b[0] + b[2]) // 2, (b[1] + b[3]) // 2); break
P
}
P=$(tap "Ride along|Kør med"); echo "ride along at: $P"; if [ -n "$P" ]; then adb shell input tap $P; sleep 5; shot 7-asks-for-position; adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml "$OUT/ui.xml" >/dev/null 2>&1; P=$(tap "While using the app"); [ -n "$P" ] && adb shell input tap $P; for i in 0 1 2 3 4 5 6 7 8 9 10 11; do adb emu geo fix "$(python3 -c "print(12.53815+$i*.0004)")" "$(python3 -c "print(55.70012-$i*.00021)")" >/dev/null; sleep 3; done; shot 8-ride-along; fi
adb logcat -d > "$OUT/log.txt"; adb logcat -d | grep -E "Capacitor/Console|chromium.*(ERROR|CONSOLE)|FATAL|AndroidRuntime" | grep -v "GPU stall\|Cronet\|cronet" | tail -n 40
adb shell pidof $APP >/dev/null || { echo "The app is not running any more"; exit 1; }
[ "$(stat -c %s "$OUT/3-ways.png")" -gt 600000 ] || { echo "The city was not drawn"; exit 1; }
adb emu kill >/dev/null 2>&1; exit 0
