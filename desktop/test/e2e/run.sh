#!/usr/bin/env bash
# Runs two real KDE Connect daemons, "desk" and "pocket", each in its own network
# namespace with a virtual cable between them, and drives both through the bridge.
# Your own session, network and pairings are not touched.
#
# Needs: kdeconnect, dbus, iproute2 and sudo.
#   ./run.sh           run the checks, then clean up
#   KEEP=1 ./run.sh    leave both daemons running afterwards
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
work="${WORK:-/tmp/glass-connect-e2e}"
daemon="$(ls /usr/lib/*/libexec/kdeconnectd /usr/libexec/kdeconnectd /usr/bin/kdeconnectd 2>/dev/null | head -1)"
user="$(id -un)"

cleanup() {
  for side in desk pocket; do
    sudo ip netns pids "gc-$side" 2>/dev/null | xargs -r sudo kill 2>/dev/null || true
    sudo ip netns del "gc-$side" 2>/dev/null || true
    [ -f "$work/$side/bus.pid" ] && kill "$(cat "$work/$side/bus.pid")" 2>/dev/null || true
  done
}
cleanup
[ -z "${KEEP:-}" ] && trap cleanup EXIT
rm -rf "$work"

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
  dbus-daemon --session --fork --address="unix:path=$home/bus" --print-pid=3 3> "$home/bus.pid"
  sudo ip netns exec "gc-$side" sudo -u "$user" env -i \
    PATH="$PATH" HOME="$home" LANG=C.UTF-8 QT_QPA_PLATFORM=offscreen \
    XDG_CONFIG_HOME="$home/.config" XDG_DATA_HOME="$home/.local/share" XDG_CACHE_HOME="$home/.cache" \
    XDG_RUNTIME_DIR="$home/run" DBUS_SESSION_BUS_ADDRESS="unix:path=$home/bus" \
    QT_LOGGING_RULES="kdeconnect.*=true" \
    "$daemon" > "$home/daemon.log" 2>&1 &
done

node "$here/e2e.js" "$work"
