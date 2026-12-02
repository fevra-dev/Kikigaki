#!/bin/sh
# Prepares the Android build without the Capacitor CLI (works on Debian's Node/npm, as F-Droid uses).
# The CLI-generated bridge files (capacitor.config.json, capacitor.plugins.json, capacitor.settings.gradle,
# capacitor.build.gradle) are committed; this only refreshes the web assets.
set -e
cd "$(dirname "$0")/.."
rm -rf android/app/src/main/assets/public
mkdir -p android/app/src/main/assets
cp -r www android/app/src/main/assets/public
echo "android web assets ready"
