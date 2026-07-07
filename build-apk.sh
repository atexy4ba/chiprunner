#!/usr/bin/env bash
# Builds a debug APK locally. Run on your own machine: bash build-apk.sh
# Installs JDK 17 (apt) + Android SDK into ~/Android/Sdk, then gradle builds.
set -euo pipefail

# --- 1. JDK 17 (RN/gradle need 17; your system JDK 25 is too new) -------------
if [ ! -d /usr/lib/jvm/java-17-openjdk-amd64 ]; then
  echo ">> installing JDK 17 + unzip (needs sudo password)"
  sudo apt-get update
  sudo apt-get install -y openjdk-17-jdk unzip
fi
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64

# --- 2. Android command-line tools -------------------------------------------
export ANDROID_HOME="$HOME/Android/Sdk"
CLT="$ANDROID_HOME/cmdline-tools/latest"
if [ ! -x "$CLT/bin/sdkmanager" ]; then
  echo ">> downloading Android command-line tools"
  mkdir -p "$ANDROID_HOME/cmdline-tools"
  cd /tmp
  # If this 404s, grab the current link from
  # https://developer.android.com/studio#command-line-tools-only and swap the URL.
  curl -L -o cmdtools.zip \
    "https://dl.google.com/android/repository/commandline-tools-linux-13114758_latest.zip"
  unzip -q -o cmdtools.zip -d "$ANDROID_HOME/cmdline-tools"
  rm -rf "$CLT"
  mv "$ANDROID_HOME/cmdline-tools/cmdline-tools" "$CLT"
fi
export PATH="$CLT/bin:$ANDROID_HOME/platform-tools:$PATH"

# --- 3. SDK packages (Expo 54 = API 36) + accept licenses --------------------
echo ">> installing SDK packages"
yes | sdkmanager --licenses >/dev/null
sdkmanager "platform-tools" "platforms;android-36" "build-tools;36.0.0"

# --- 4. Build the debug APK --------------------------------------------------
PROJ="$(cd "$(dirname "$0")" && pwd)/android"
echo "sdk.dir=$ANDROID_HOME" > "$PROJ/local.properties"
cd "$PROJ"
./gradlew assembleDebug

APK="$PROJ/app/build/outputs/apk/debug/app-debug.apk"
echo
echo ">> DONE. APK at:"
echo "   $APK"
echo ">> Install on a USB-connected phone with: adb install -r \"$APK\""
echo "   (or copy the file to your phone and tap it)"
