#!/usr/bin/env bash
# Builds Glass Connect from this folder and installs it as a .deb package.
# KDE Connect comes from Ubuntu's own packages and is left exactly as it is.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(dirname "$here")"
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }

if [ "$(id -u)" = 0 ]; then
  echo "Run this as yourself, not with sudo. It asks for your password when it needs it."
  exit 1
fi

say "1/4  KDE Connect and a few tools, from Ubuntu"
sudo apt-get update
sudo apt-get install -y kdeconnect sshfs curl ca-certificates xz-utils

# The build needs Node 22.12 or newer. Ubuntu's own package is often older.
recent_node() {
  command -v node >/dev/null && command -v npm >/dev/null &&
    node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 12) ? 0 : 1)'
}
if ! recent_node; then
  say "Fetching a private Node.js for the build (nothing system-wide changes)"
  case "$(dpkg --print-architecture)" in
    amd64) arch=x64 ;;
    arm64) arch=arm64 ;;
    *) echo "Only amd64 and arm64 are supported."; exit 1 ;;
  esac
  cache="${XDG_CACHE_HOME:-$HOME/.cache}/glass-connect"
  base=https://nodejs.org/dist/latest-v22.x
  mkdir -p "$cache/node"
  sums="$(curl -fsSL "$base/SHASUMS256.txt")"
  file="$(awk -v end="linux-$arch.tar.xz" 'index($2, end) { print $2 }' <<<"$sums")"
  curl -fL --progress-bar "$base/$file" -o "$cache/$file"
  (cd "$cache" && grep " $file\$" <<<"$sums" | sha256sum -c -)
  tar -xJf "$cache/$file" -C "$cache/node" --strip-components=1
  export PATH="$cache/node/bin:$PATH"
fi

say "2/4  Building the interface"
cd "$root"
npm ci --no-audit --no-fund

say "3/4  Packaging the app"
cd "$here"
npm ci --omit=optional --no-audit --no-fund
rm -rf release
npm run dist

deb="$(ls "$here"/release/*.deb | head -1)"
say "4/4  Installing $(basename "$deb")"
sudo apt-get install -y "$deb"

say "Done. Glass Connect is in your applications."
if command -v ufw >/dev/null && sudo ufw status | grep -q "Status: active"; then
  echo "Your firewall is on. So that phones can connect, also run:"
  echo "  sudo ufw allow 1714:1764/tcp && sudo ufw allow 1714:1764/udp"
fi
if command -v gnome-extensions >/dev/null && gnome-extensions list --enabled 2>/dev/null | grep -q gsconnect; then
  echo "GSConnect is on. It uses the same network ports as KDE Connect, so turn it off:"
  echo "  gnome-extensions disable gsconnect@andyholmes.github.io"
fi
