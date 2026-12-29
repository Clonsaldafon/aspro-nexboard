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
# Never replace the last usable installer with a partial or damaged copy.
source_apk=app/build/outputs/apk/release/app-release.apk
candidate=$(mktemp ../.NEXBOARD.XXXXXX.apk)
trap 'rm -f "$candidate"' EXIT
cp "$source_apk" "$candidate"
cmp "$source_apk" "$candidate"
"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify "$candidate"
mv -f "$candidate" ../NEXBOARD.apk
