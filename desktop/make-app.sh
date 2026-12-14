#!/bin/zsh
# Membuat "StockSmith.app" yang menjalankan kode dari folder proyek ini.
# Cukup dijalankan SEKALI. Perubahan kode aplikasi tidak perlu membuat ulang .app.
set -e
cd "$(dirname "$0")/.."
PROJECT="$(pwd)"
ELECTRON_APP="$PROJECT/node_modules/electron/dist/Electron.app"
[ -d "$ELECTRON_APP" ] || { echo "Electron belum terpasang (node_modules/electron/dist)."; exit 1; }

if [ -w /Applications ]; then DEST_DIR=/Applications; else DEST_DIR="$HOME/Applications"; mkdir -p "$DEST_DIR"; fi
APP="$DEST_DIR/StockSmith.app"
TMP="$(mktemp -d)"

echo "→ Menyiapkan ikon…"
node -e "require('sharp')('desktop/icon.svg',{density:300}).resize(1024,1024).png().toFile('$TMP/icon.png').then(()=>{})"
ICONSET="$TMP/StockSmith.iconset"; mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$TMP/icon.png" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$TMP/icon.png" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$TMP/StockSmith.icns"

echo "→ Membuat $APP…"
rm -rf "$APP" "$DEST_DIR/Stock Studio.app"  # nama lama
ditto "$ELECTRON_APP" "$APP"
PL="$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleName StockSmith" "$PL"
/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName StockSmith" "$PL" 2>/dev/null || /usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string StockSmith" "$PL"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier local.stocksmith.app" "$PL"
/usr/libexec/PlistBuddy -c "Set :CFBundleIconFile StockSmith.icns" "$PL"
cp "$TMP/StockSmith.icns" "$APP/Contents/Resources/StockSmith.icns"
rm -f "$APP/Contents/Resources/default_app.asar"

# Kode pembuka kecil: hanya menunjuk ke desktop/main.cjs di folder proyek
mkdir -p "$APP/Contents/Resources/app"
cat > "$APP/Contents/Resources/app/package.json" <<JSON
{ "name": "stock-smith", "productName": "StockSmith", "main": "index.cjs" }
JSON
cat > "$APP/Contents/Resources/app/index.cjs" <<JS
const path = ${(qq)PROJECT};
try { require(path + '/desktop/main.cjs'); }
catch (e) {
  const { app, dialog } = require('electron');
  app.whenReady().then(() => {
    dialog.showErrorBox('StockSmith', 'Folder proyek tidak ditemukan atau rusak:\n' + path + '\n\n' + e.message);
    app.quit();
  });
}
JS

echo "→ Menandatangani (ad-hoc)…"
codesign --force --deep --sign - "$APP" >/dev/null 2>&1
touch "$APP"
rm -rf "$TMP"
echo "✓ Selesai: $APP"
