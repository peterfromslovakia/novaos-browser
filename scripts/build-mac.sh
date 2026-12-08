#!/usr/bin/env bash
set -e

VERSION=$(node -p "require('./package.json').version")
APP="release/mac-arm64/NovaOS Browser.app"
DMG="release/NovaOS Browser-${VERSION}-arm64.dmg"

echo "▶ Building Vite..."
npm run build

echo "▶ Packaging with electron-builder (zip only)..."
npx electron-builder --mac zip --arch arm64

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
