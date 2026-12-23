#!/usr/bin/env bash
# Runs two real KDE Connect daemons, "desk" and "pocket", each in its own network
# namespace with a virtual cable between them, and drives both through the bridge.
# Your own session, network and pairings are not touched.
#
# Needs: kdeconnect, dbus, iproute2 and sudo.
#   ./run.sh                     test against the installed KDE Connect
#   CHROOT=/srv/trixie ./run.sh  test against the KDE Connect inside a chroot
#   KEEP=1 ./run.sh              leave both daemons running afterwards
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
work="${WORK:-/tmp/glass-connect-e2e}"
root="${CHROOT:-}"
daemon="$(ls "$root"/usr/lib/*/libexec/kdeconnectd "$root"/usr/libexec/kdeconnectd "$root"/usr/bin/kdeconnectd 2>/dev/null | head -1 || true)"
[ -n "$daemon" ] || { echo "kdeconnectd not found. Install the kdeconnect package first."; exit 1; }
daemon="${daemon#"$root"}"
ids="$(id -u):$(id -g)"

# Runs a program as ourselves, inside the chroot if one is given.
inside() {
  if [ -n "$root" ]; then sudo chroot --userspec="$ids" "$root" "$@"; else "$@"; fi
}

cleanup() {
  for side in desk pocket; do
    sudo ip netns pids "gc-$side" 2>/dev/null | xargs -r sudo kill 2>/dev/null || true
    sudo ip netns del "gc-$side" 2>/dev/null || true
    [ -f "$work/$side/bus.pid" ] && sudo kill "$(cat "$work/$side/bus.pid")" 2>/dev/null || true
  done
  if [ -n "$root" ]; then
    sleep 0.5
    for point in "$work" /proc /dev; do sudo umount -l "$root$point" 2>/dev/null || true; done
  fi
}
cleanup
[ -z "${KEEP:-}" ] && trap cleanup EXIT
sudo rm -rf "$work"
mkdir -p "$work"

if [ -n "$root" ]; then
  # The same paths must mean the same files on both sides of the chroot.
  sudo mkdir -p "$root$work"
  sudo mount --bind "$work" "$root$work"
  sudo mount -t proc proc "$root/proc"
  sudo mount --bind /dev "$root/dev"
  echo "Daemon from $root: $(inside env QT_QPA_PLATFORM=offscreen kdeconnect-cli --version 2>/dev/null)"
fi

sudo ip netns add gc-desk
sudo ip netns add gc-pocket
sudo ip link add gc0 netns gc-desk type veth peer name gc1 netns gc-pocket
i=0
for side in desk pocket; do
  sudo ip -n "gc-$side" link set lo up
  sudo ip -n "gc-$side" addr add "10.77.0.$((i + 1))/24" broadcast 10.77.0.255 dev "gc$i"
  sudo ip -n "gc-$side" link set "gc$i" up
  sudo ip -n "gc-$side" route add default via "10.77.0.$((2 - i))"
  i=$((i + 1))

  home="$work/$side"
  mkdir -p "$home"/{.config/kdeconnect,.local/share,.cache,run,Downloads,Pictures}
  chmod 700 "$home/run"
  printf '[General]\nname=%s\n' "$side" > "$home/.config/kdeconnect/config"
  inside dbus-daemon --session --fork --address="unix:path=$home/bus" --print-pid=1 > "$home/bus.pid"
  env_=(PATH=/usr/local/bin:/usr/bin:/bin HOME="$home" LANG=C.UTF-8 QT_QPA_PLATFORM=offscreen
    XDG_CONFIG_HOME="$home/.config" XDG_DATA_HOME="$home/.local/share" XDG_CACHE_HOME="$home/.cache"
    XDG_RUNTIME_DIR="$home/run" DBUS_SESSION_BUS_ADDRESS="unix:path=$home/bus" QT_LOGGING_RULES="kdeconnect.*=true")
  # For trying the app by hand, e.g. POCKET_ENV=PLASMA_PLATFORM=phone
  [ "$side" = pocket ] && [ -n "${POCKET_ENV:-}" ] && env_+=("$POCKET_ENV")
  if [ -n "$root" ]; then
    sudo ip netns exec "gc-$side" chroot --userspec="$ids" "$root" /usr/bin/env -i "${env_[@]}" "$daemon" > "$home/daemon.log" 2>&1 &
  else
    sudo ip netns exec "gc-$side" sudo -u "$(id -un)" env -i "${env_[@]}" "$daemon" > "$home/daemon.log" 2>&1 &
  fi
  # Started in the same instant, both would connect to each other at once and newer
  # daemons then drop one link mid-pairing. A phone joins a computer already running.
  [ "$side" = desk ] && sleep 3
done

node "${E2E:-$here/e2e.js}" "$work"
