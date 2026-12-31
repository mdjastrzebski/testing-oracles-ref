#!/bin/bash
# Installs the app on the booted emulator and runs the whole suite on it once.
# Logs the machine's load and the device's log next to the results.
#
#   ci-android.sh path/to/shop.apk
set -euo pipefail

logs=${RUNNER_TEMP:-$(mktemp -d)}
adb install -r "$1"

while true; do date; top -b -n 1 | head -20 || true; sleep 30; done > "$logs/machine.log" 2>&1 &
load=$!
adb logcat > "$logs/logcat.log" 2>&1 &
logcat=$!
trap 'kill $load $logcat || true' EXIT

cd "$(dirname "$0")/../.."
# The config has a worker per iOS simulator; there is one emulator.
bun run e2e:android --workers 1
