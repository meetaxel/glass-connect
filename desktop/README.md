# Glass Connect

A liquid glass front end for KDE Connect on Ubuntu. It talks to `kdeconnectd` over
D-Bus and changes nothing in it: no fork, no patches, no rebuilt Qt. Your paired
devices stay paired.

## Install

From the project folder:

```sh
cd desktop
./install.sh
```

The script installs KDE Connect and `sshfs` from Ubuntu, builds a `.deb` and
installs it. It needs internet access. To remove the app: `sudo apt remove glass-connect`.

On your phone, install KDE Connect from Google Play, F-Droid or the App Store and
join the same network. It shows up in the sidebar under Nearby.

## What it does

- Pair and unpair, with the verification key shown on both sides
- Battery, signal strength and the phone's notifications (reply, dismiss, copy codes)
- Send files, links, notes and the clipboard; drag and drop anywhere
- Live transfer progress with cancel, which stock GNOME otherwise never shows
- Media controls, volume, ring, ping, lock, take a photo, run commands
- Read and send text messages, with names and pictures from the phone's contacts
- Browse the phone's files and photos
- Trackpad and keyboard for the phone or another computer
- Turn each KDE Connect plugin on or off; extra addresses for VPNs
- Follows your wallpaper, accent colour, light or dark mode and window buttons

## How it fits together

```
window (React)  <-- preload bridge -->  main process  <-- D-Bus -->  kdeconnectd
src/                desktop/preload.cjs  desktop/lib/                  (untouched)
```

- `lib/kdeconnect.js` mirrors the daemon's devices and turns clicks into D-Bus calls.
  It handles the method names from both before and after KDE Connect 23.04.
- `lib/transfers.js`: GNOME has no "job view server", the Plasma service KDE programs
  report progress to. The app provides one, but only answers `kdeconnectd`. On Plasma
  the name is taken and the app leaves it alone.
- `lib/system.js` reads the GNOME settings. `lib/contacts.js` reads the vCards that
  KDE Connect saves.

The window is sandboxed, may not navigate anywhere, and sees local files only
through one-time tokens that the main process hands out.

## Developing

```sh
npm install          # in this folder, after `npm install` in the project root
npm start            # build the interface and open the app
npm test             # unit tests
test/e2e/run.sh      # two real daemons talking over a virtual network (needs sudo)
```

In a browser, the same interface runs on simulated devices (`npm run dev` in the
project root).

## Credits

Icons: [Framework7 Icons](https://github.com/framework7io/framework7-icons) (MIT);
device and app icons drawn for this project. Fonts: Inter and Open Runde (OFL).
Motion (MIT), dbus-next (MIT), Electron (MIT).
