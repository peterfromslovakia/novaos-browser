#!/usr/bin/env bash
set -e

VERSION=$(node -p "require('./package.json').version")
ARCH=$(uname -m)
if [ "$ARCH" = "arm64" ]; then
  APP="release/mac-arm64/NovaOS Browser.app"
  DMG="release/NovaOS Browser-${VERSION}-arm64.dmg"
  BUILDER_ARCH="--arm64"
else
  APP="release/mac/NovaOS Browser.app"
  DMG="release/NovaOS Browser-${VERSION}-x64.dmg"
  BUILDER_ARCH="--x64"
fi

echo "▶ Building Vite..."
npm run build

echo "▶ Packaging with electron-builder (zip only, arch: $ARCH)..."
npx electron-builder --mac zip $BUILDER_ARCH --publish=never

echo "▶ Ad-hoc signing .app..."
codesign --force --deep --sign - "${APP}"

echo "▶ Creating DMG..."
rm -f "${DMG}"
hdiutil create \
  -srcfolder "${APP}" \
  -volname "NovaOS Browser" \
  -format UDZO \
  -fs HFS+ \
  -o "${DMG}"

echo "✓ Done: ${DMG}"
