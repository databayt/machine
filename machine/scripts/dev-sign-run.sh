#!/bin/sh
# Cargo runner for macOS (see .cargo/config.toml). A linker-signed debug binary is ad-hoc:
# its Keychain identity is its code hash, so every rebuild loses "Always Allow" and the
# "machine wants to use … org.databayt.kun.machine" prompt returns. Re-signing with a
# stable identity makes the Keychain trust "identifier machine + this certificate" instead,
# which survives rebuilds. No identity on this machine → run unsigned, as before.
# Identity name: KUN_DEV_SIGN_IDENTITY (default "Kun Dev Signing").
bin="$1"
id="${KUN_DEV_SIGN_IDENTITY:-Kun Dev Signing}"
case "$bin" in
  */deps/*) ;; # test binaries: no Keychain, no signing
  *)
    hash=$(security find-certificate -c "$id" -Z 2>/dev/null | awk '/SHA-1/{print $3; exit}')
    if [ -n "$hash" ]; then
      codesign --force --sign "$hash" --identifier machine "$bin" >/dev/null 2>&1 \
        || echo "dev-sign-run: could not sign $bin with \"$id\"; Keychain may prompt" >&2
    fi
    ;;
esac
exec "$@"
