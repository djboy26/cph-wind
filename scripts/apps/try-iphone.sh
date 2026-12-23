#!/usr/bin/env bash
# Starts the iPhone app on a simulator, opens a trip, plays the ride and takes pictures.   try-iphone.sh <out dir>
set -uo pipefail
OUT=$1 APP=io.github.djboy26.medvind DD="${RUNNER_TEMP:-/tmp}/sim"; mkdir -p "$OUT"
(cd apps/ios/App && xcodebuild -project App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DD" ONLY_ACTIVE_ARCH=NO ARCHS=$(uname -m) CODE_SIGNING_ALLOWED=NO build | tail -n 20) || exit 1
ID=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin)["devices"]; c=[(k,q["name"],q["udid"]) for k,v in d.items() if "iOS" in k for q in v if q["name"].startswith("iPhone")]; c.sort(key=lambda q:(q[0],"Pro" not in q[1])); print(c[-1][2]); print(c[-1][:2],file=sys.stderr)')
xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" -b >/dev/null; xcrun simctl install "$ID" "$DD/Build/Products/Debug-iphonesimulator/App.app" || exit 1
xcrun simctl status_bar "$ID" override --time 9:41 --batteryState charged --batteryLevel 100; xcrun simctl privacy "$ID" grant location $APP; xcrun simctl location "$ID" set 55.70012,12.53815
# Without this the simulator asks "Open in Medvind?" and waits for a finger.
xcrun simctl spawn "$ID" defaults write com.apple.launchservices.schemeapproval "com.apple.CoreSimulator.CoreSimulatorBridge-->medvind" $APP
shot() { xcrun simctl io "$ID" screenshot "$OUT/$1.png" >/dev/null 2>&1; echo "$1 $(stat -f %z "$OUT/$1.png")"; }
xcrun simctl launch --stdout="$PWD/$OUT/out.txt" --stderr="$PWD/$OUT/err.txt" "$ID" $APP; sleep 1; shot 1-starting; sleep 25; shot 2-first-screen
xcrun simctl openurl "$ID" "$TRIP"; sleep 30; shot 3-ways
xcrun simctl openurl "$ID" "$TRIP&play=1"; sleep 45; shot 4-ride; sleep 15; shot 5-ride-later
xcrun simctl spawn "$ID" log show --last 5m --predicate 'process == "App"' --style compact > "$OUT/log.txt" 2>&1; grep -iE "⚡️|error" "$OUT/log.txt" "$OUT/out.txt" "$OUT/err.txt" | grep -v "nw_\|boringssl" | cut -c1-240 | tail -n 40
xcrun simctl spawn "$ID" launchctl list | grep -q $APP || { echo "The app is not running any more"; exit 1; }
[ "$(stat -f %z "$OUT/3-ways.png")" -gt 600000 ] || { echo "The city was not drawn"; exit 1; }
