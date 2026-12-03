#!/bin/bash
# Tries to build Ciphwren for iOS on a Mac, for the simulator and without signing, and says where it
# stopped. Everything is also written to build-mac-<time>.log in the repository, to send back.
#
#   scripts/mac-build.sh                 # install, check, pod install, build for the simulator
#   RUN=1 scripts/mac-build.sh           # then install and open it in a simulator
#   BUNDLE=1 scripts/mac-build.sh        # also make the JS bundle the app ships with (expo export)
#   NODE_VERSION=14 scripts/mac-build.sh # another Node.js (default 16; Expo SDK 36 is from 2020)
#
# Needs: Xcode (with its command line tools), CocoaPods (`sudo gem install cocoapods` or
# `brew install cocoapods`), and nvm or fnm for the old Node.js. Nothing is signed or uploaded.

set -uo pipefail

cd "$(dirname "$0")/.."
ROOT=$(pwd)
LOG="$ROOT/build-mac-$(date +%Y%m%d-%H%M%S).log"
exec > >(tee "$LOG") 2>&1

NODE_VERSION=${NODE_VERSION:-16}
STEP=""
step() { STEP="$1"; echo; echo "=== $1"; }
fail() {
  echo
  echo "FAILED at: $STEP"
  [ $# -gt 0 ] && echo "$*"
  echo "The whole output is in $LOG"
  exit 1
}

step "The Mac"
[ "$(uname)" = "Darwin" ] || fail "This script is for macOS."
sw_vers
echo "Architecture: $(uname -m)"
command -v xcodebuild >/dev/null || fail "Xcode isn't installed (or xcode-select doesn't point to it)."
xcodebuild -version
xcode-select -p
command -v pod >/dev/null || fail "CocoaPods isn't installed: brew install cocoapods (or sudo gem install cocoapods)."
echo "CocoaPods $(pod --version)"

step "Node.js $NODE_VERSION"
if [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  nvm install "$NODE_VERSION" || fail "nvm couldn't install Node.js $NODE_VERSION."
  nvm use "$NODE_VERSION" || fail
elif command -v fnm >/dev/null; then
  eval "$(fnm env)"
  fnm install "$NODE_VERSION" && fnm use "$NODE_VERSION" || fail "fnm couldn't install Node.js $NODE_VERSION."
else
  fail "Install nvm (https://github.com/nvm-sh/nvm) or fnm (brew install fnm): the app needs an old Node.js."
fi
node -v
# Node.js 17+ refuses the old webpack's hashes; harmless on older ones
if [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 17 ]; then
  export NODE_OPTIONS=--openssl-legacy-provider
fi

step "JavaScript packages (yarn)"
npx --yes yarn@1 install --frozen-lockfile || fail "yarn install failed: look above for the package that failed."

step "Type check, lint, unit tests"
npx --yes yarn@1 tsc || fail
npx --yes yarn@1 lint || fail
npx jest --ci || fail

if [ "${BUNDLE:-0}" = 1 ]; then
  step "The JS bundle the app ships with (expo export)"
  rm -rf dist
  # (only built here, not uploaded: the address is a placeholder)
  npx --yes yarn@1 run expo export --public-url "https://expo.example.com/release/5" || fail
  cp dist/bundles/ios-*.js ios/ciphwren/Supporting/shell-app.bundle || fail
  cp dist/ios-index.json ios/ciphwren/Supporting/shell-app-manifest.json || fail
  echo "Copied into ios/ciphwren/Supporting (don't commit them unless releasing)."
fi

step "Pods (pod install)"
cd ios
if ! pod install; then
  if [ "$(uname -m)" = "arm64" ]; then
    echo "pod install failed; trying again under Rosetta (old pods often need it on Apple silicon)"
    arch -x86_64 pod install || fail "pod install failed, also under Rosetta."
  else
    fail "pod install failed."
  fi
fi

step "Build for the simulator (Debug, unsigned)"
BUILD_DIR="$ROOT/build-mac"
build() {
  xcodebuild \
    -workspace ciphwren.xcworkspace \
    -scheme ciphwren \
    -configuration Debug \
    -sdk iphonesimulator \
    -destination "generic/platform=iOS Simulator" \
    -derivedDataPath "$BUILD_DIR" \
    CODE_SIGNING_ALLOWED=NO \
    IPHONEOS_DEPLOYMENT_TARGET=12.4 \
    "$@" \
    build
}
if ! build; then
  if [ "$(uname -m)" = "arm64" ]; then
    # Old prebuilt libraries have no arm64 simulator slice: build for the Intel simulator instead
    echo "The build failed; trying again for the x86_64 simulator only"
    build ARCHS=x86_64 ONLY_ACTIVE_ARCH=NO "EXCLUDED_ARCHS[sdk=iphonesimulator*]=arm64" || fail "xcodebuild failed: the first error above (search for 'error:') is the one to look at."
  else
    fail "xcodebuild failed: the first error above (search for 'error:') is the one to look at."
  fi
fi
APP=$(find "$BUILD_DIR/Build/Products" -name "*.app" -maxdepth 2 | head -1)
echo "Built: $APP"

if [ "${RUN:-0}" = 1 ]; then
  step "Run in a simulator"
  DEVICE=$(xcrun simctl list devices available | grep -m1 -oE "iPhone [^(]+\(([0-9A-F-]{36})\)" | grep -oE "[0-9A-F-]{36}")
  [ -n "$DEVICE" ] || fail "No iPhone simulator found (Xcode → Settings → Platforms)."
  xcrun simctl boot "$DEVICE" 2>/dev/null || true
  open -a Simulator
  xcrun simctl install "$DEVICE" "$APP" || fail
  xcrun simctl launch "$DEVICE" com.ciphwren.ios || fail
  echo "Started on simulator $DEVICE. In Debug the app loads its JS from the packager: run 'npx expo start' in the repository if it asks for it."
fi

echo
echo "DONE. The whole output is in $LOG"
