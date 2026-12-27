#!/bin/sh
# Builds "Quick thoughts.app" into mac/out, on a Mac with Xcode's command line tools. "sh mac/build.sh test" builds the one for tests/app.sh.
set -eu
cd "$(dirname "$0")"
app="out/Quick thoughts.app"; src="app/main.swift"; flags="-O"
if [ "${1:-}" = test ]; then app="out/Test.app"; src="app/main.swift tests/app.swift"; flags="-D TEST"; fi
rm -rf "$app" out/tmp; mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" out/tmp/icon.iconset
archs="arm64 x86_64"; if [ "${1:-}" = test ]; then archs=$(uname -m); fi
for a in $archs; do swiftc -swift-version 5 $flags -target $a-apple-macos13.0 -o out/tmp/$a $src; done
(cd out/tmp && lipo -create $archs -output "../../$app/Contents/MacOS/Quick thoughts")
cp app/Info.plist "$app/Contents/Info.plist"; cp -R web "$app/Contents/Resources/web"
for s in 16 32 128 256 512; do
  sips -z $s $s app/icon.png --out out/tmp/icon.iconset/icon_${s}x$s.png >/dev/null
  sips -z $((s * 2)) $((s * 2)) app/icon.png --out out/tmp/icon.iconset/icon_${s}x$s@2x.png >/dev/null
done
iconutil -c icns out/tmp/icon.iconset -o "$app/Contents/Resources/icon.icns"
if [ "${1:-}" = test ]; then plutil -replace CFBundleIdentifier -string app.quickthoughts.mac.test "$app/Contents/Info.plist"; plutil -insert NSAppTransportSecurity -json '{"NSAllowsLocalNetworking":true}' "$app/Contents/Info.plist"; fi
codesign --force --sign - "$app"
rm -rf out/tmp
