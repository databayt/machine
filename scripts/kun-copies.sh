#!/bin/bash
# This Mac keeps two Kun apps: /Applications/Kun.app (the release) and /Applications/Kun Dev.app (local
# work, black icon). Deletes every other copy, matched by exact bundle id, and the downloaded installers.
# KunTeamReader (org.databayt.kun.team-reader) is a background helper, not a copy, and never matches.
#   scripts/kun-copies.sh [--dry-run]
set -u
[ "$(uname)" = Darwin ] || exit 0
root=$(cd "$(dirname "$0")/.." && pwd)
lsregister=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
dry=""; [ "${1:-}" = --dry-run ] && dry=1
if [ ! -d /Applications/Kun.app ]; then
  echo "kun-copies: /Applications/Kun.app is missing, so nothing is deleted" >&2; exit 1
fi

# Spotlight does not index the Trash or target/, so those are listed by hand.
candidates() {
  mdfind 'kMDItemCFBundleIdentifier == "org.databayt.machine*"'
  find "$root/machine/target" -maxdepth 5 -type d -path '*/bundle/macos/*.app' -prune 2>/dev/null
  find "$HOME/.Trash" /Applications "$HOME/Applications" "$HOME/Desktop" "$HOME/Downloads" -maxdepth 2 \
    -type d \( -iname 'Kun*.app' -o -iname 'Kun*.app.*' \) -prune 2>/dev/null
}

candidates | sort -u | while IFS= read -r app; do
  case "$app" in
    "/Applications/Kun.app" | "/Applications/Kun Dev.app" | /Volumes/*) continue ;;
  esac
  id=$(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist" 2>/dev/null) || continue
  case "$id" in org.databayt.machine | org.databayt.machine.*) ;; *) continue ;; esac
  if [ -n "$dry" ]; then echo "would delete $app"; continue; fi
  "$lsregister" -u "$app" >/dev/null 2>&1
  rm -rf "$app" && echo "deleted $app"
done

find "$HOME/Downloads" "$HOME/Desktop" -maxdepth 1 -type f \
  \( -name 'Kun-mac*.dmg' -o -name 'Kun_*.dmg' -o -name 'Kun.app*.tar.gz' \) 2>/dev/null | while IFS= read -r f; do
  if [ -n "$dry" ]; then echo "would delete $f"; else rm -f "$f" && echo "deleted $f"; fi
done
exit 0
