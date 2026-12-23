#!/bin/bash
# Build this tree and install it as /Applications/Kun Dev.app, replacing the last one. A debug build with the
# pages inside it: it needs no dev server, and it never updates itself (health/mod.rs).
set -euo pipefail
[ "$(uname)" = Darwin ] || { echo "kun-dev-install: macOS only" >&2; exit 1; }
cd "$(dirname "$0")/.."
free_gb=$(df -g "$PWD" | awk 'NR==2{print $4}')
if [ "$free_gb" -lt 5 ]; then
  echo "kun-dev-install: ${free_gb} GB free; a build needs about 5. Free some space first." >&2; exit 1
fi
app="/Applications/Kun Dev.app"
built="machine/target/debug/bundle/macos/Kun Dev.app"
pnpm tauri build --debug --bundles app --no-sign --config machine/tauri.dev.conf.json

# A stable identity keeps the microphone, screen and Keychain permissions across rebuilds (see dev-sign-run.sh).
name="${KUN_DEV_SIGN_IDENTITY:-Kun Dev Signing}"
hash=$(security find-certificate -c "$name" -Z 2>/dev/null | awk '/SHA-1/{print $3; exit}' || true)
[ -n "$hash" ] || echo "kun-dev-install: no \"$name\" identity; macOS will ask for permissions after each build" >&2
codesign --force --sign "${hash:--}" --entitlements machine/Entitlements.plist "$built"
codesign --verify --strict "$built"

rm -rf "$app"
mv "$built" "$app"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app"
bash scripts/kun-copies.sh
echo "installed $app"
