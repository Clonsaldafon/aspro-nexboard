#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export NODE_ENV=production
export EXPO_NO_TELEMETRY=1
npx expo prebuild --platform android --no-install
cd android
./gradlew :app:assembleRelease --max-workers=6 \
  -PreactNativeArchitectures="${ABIS:-arm64-v8a,x86_64}" \
  -PreactNativeDevServerPort=8081 -Dorg.gradle.jvmargs="-Xmx5g -XX:MaxMetaspaceSize=1g"
cp app/build/outputs/apk/release/app-release.apk ../NEXBOARD.apk
