#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")"
app="dist/KlassenDeck Verwaltung.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" .build
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>KlassenDeck Verwaltung</string>
  <key>CFBundleDisplayName</key><string>KlassenDeck Verwaltung</string>
  <key>CFBundleExecutable</key><string>KlassenDeckAdmin</string>
  <key>CFBundleIdentifier</key><string>de.klassendeck.admin</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
sdk="$(xcrun --show-sdk-path)"
# CLT's newer SDK can expose SwiftUI macros only shipped with full Xcode.
# Prefer the installed stable macOS 26.5 SDK when present.
if [[ -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk ]]; then
  sdk=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk
fi
swiftc -parse-as-library -sdk "$sdk" -module-cache-path "$PWD/.build" -target "$(uname -m)-apple-macos14.0" Sources/KlassenDeckAdmin.swift -o "$app/Contents/MacOS/KlassenDeckAdmin"
codesign --force --sign - "$app"
echo "Erstellt: $PWD/$app"
