#!/bin/sh
# Flatpak launcher: run the Electron shell against the interface and the
# node modules staged in /app/glass-connect.
set -eu
export TMPDIR="${XDG_RUNTIME_DIR}/app/${FLATPAK_ID}"
exec zypak-wrapper /usr/lib/electron/electron /app/glass-connect "$@"
