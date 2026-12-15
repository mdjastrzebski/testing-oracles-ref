#!/bin/bash
# Creates and boots a new simulator, installs the app on it, and points the
# next CI steps at it through E2E_DEVICE.
#
#   ci-simulator.sh "iPhone 17e" path/to/Shop.app
set -euo pipefail

udid=$(xcrun simctl create "e2e $1" "$1" "${IOS_RUNTIME:-com.apple.CoreSimulator.SimRuntime.iOS-27-2}")
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b

# The first keyboard on a new simulator opens a "slide to type" introduction
# that covers the keys.
xcrun simctl spawn "$udid" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true

xcrun simctl install "$udid" "$2"
echo "E2E_DEVICE=$udid" >> "${GITHUB_ENV:-/dev/stdout}"
