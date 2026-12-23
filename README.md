# Glass Connect

A liquid glass front end for [KDE Connect](https://kdeconnect.kde.org) on Linux.

Glass Connect is a separate desktop client. It talks to the `kdeconnectd` daemon your phone is already paired with, over D-Bus, so it uses your existing pairings and plugins instead of starting a second connection of its own.

It is not part of KDE and is not affiliated with or endorsed by the KDE community.

![The control view: device list, notifications, media and quick actions](docs/screenshots/control.png)

*Screenshots use the built-in simulated devices, so no real phone data appears in them.*

## Features

- **Devices**: everything the daemon knows about, with battery, connectivity and pairing state.
- **Notifications**: the phone's notification stream, with reply and dismiss.
- **Messages**: conversation list and threads, and sending SMS from the desktop.
- **Files**: browse the phone's storage and pull files down; drop files on the window to send them.
- **Media**: now playing with transport controls and volume, per device.
- **Remote input**: trackpad, keyboard and the phone's own controls (ring, camera, clipboard, ping).
- **Tray**: keeps running in the tray, with quick access to paired devices.
- **Look**: glass panels over your own wallpaper, light and dark.

| Messages | Files |
| --- | --- |
| ![Messages, with a conversation open](docs/screenshots/messages.png) | ![Files: the phone's storage, ready to send](docs/screenshots/files.png) |

| Trackpad | Settings |
| --- | --- |
| ![Trackpad](docs/screenshots/trackpad.png) | ![Settings](docs/screenshots/settings.png) |

## Requirements

- A Linux desktop. Developed and tested on Ubuntu 24.04.
- KDE Connect installed, with `kdeconnectd` running on your session bus. On Ubuntu: `sudo apt install kdeconnect`, then open KDE Connect once so the daemon starts.
- A phone paired with that daemon. The app can also accept a pairing request from a nearby device.
- For source builds: Node.js 20.19+ or 22.12+, and npm.

Glass Connect does not ship a KDE Connect daemon. It is a front end for the one already on your system, and everything it does happens over D-Bus on your own machine.

## Versions

| Release | What it is |
| --- | --- |
| [v1.2.0](https://github.com/meetaxel/glass-connect/releases/tag/v1.2.0) | Current. Device artwork drawn per device, crisp tab labels, working clipboard send on Electron 45, laptop/desktop detection, new icon set, and an `install.sh` for the desktop. |
| [v1.1.0](https://github.com/meetaxel/glass-connect/releases/tag/v1.1.0) | Reworked glass controls, icons, toolbar and sheets, plus a cleaner sidebar and empty states. |
| [v1.0.0](https://github.com/meetaxel/glass-connect/releases/tag/v1.0.0) | First release, the original interface. |

Both are built and packaged on their own; package files carry the version in their names. `main` holds v1.2.0.

## Install from a release

Grab a file from [Releases](https://github.com/meetaxel/glass-connect/releases).

### Debian, Ubuntu, Mint (.deb)

```bash
sudo apt install ./glass-connect_1.2.0_amd64.deb
```

`apt` pulls in the dependencies. Afterwards the app is in your application menu as **Glass Connect**, and `glass-connect` works in a terminal.

### AppImage (any distribution)

```bash
chmod +x glass-connect-1.2.0-x86_64.AppImage
./glass-connect-1.2.0-x86_64.AppImage
```

Ubuntu 24.04 does not ship libfuse2, which AppImages need: `sudo apt install libfuse2t64`.

### Snap

Not in the Snap Store yet. Install the file from the release directly:

```bash
sudo snap install --dangerous glass-connect_1.2.0_amd64.snap
```

The snap uses classic confinement, because it has to reach `org.kde.kdeconnect` on the session bus.

### Flatpak

There is no published Flatpak yet. The manifest lives in [`packaging/flatpak`](packaging/flatpak) and builds a bundle locally; see [`packaging/README.md`](packaging/README.md).

## Build from source

```bash
git clone https://github.com/meetaxel/glass-connect.git
cd glass-connect
npm install
cd desktop
npm install
npm start
```

`npm start` builds the interface and opens the app. The first run takes a few minutes, because Electron downloads its own runtime (~100 MB).

To build packages:

```bash
cd desktop
npm run dist        # .deb, in desktop/release
npm run dist:appimage
npm run dist:snap
```

## Troubleshooting

### `The SUID sandbox helper binary was found, but is not configured correctly`

Electron's sandbox helper lost its setuid bit, which happens when `node_modules` is unpacked as an ordinary user. Give it back:

```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

This only applies when running from source. The .deb, AppImage and snap set it up themselves.

### The preview port is already in use

`npm run dev` starts Vite on port 5173. If something else holds that port, Vite takes the next free one and prints the address it chose. To pick one yourself: `npm run dev -- --port 5180`. The packaged app does not open a port at all.

### The app shows no devices

1. **Is the daemon running?** `systemctl --user status kdeconnectd`, or `pgrep -a kdeconnectd`.
2. **Is it the same bus?** The app talks to `org.kde.kdeconnect` on your session bus. Running it with `sudo`, as another user, or from a snap that is not classic-confined puts it on a different bus, where it will see nothing.
3. **Is the phone paired?** `kdeconnect-cli -l` lists what the daemon knows. Unpaired devices show up under **Nearby**.
4. **Is the firewall letting UDP 1716 through** on the local network? Devices find each other by broadcast.
5. **Under Flatpak**, the sandbox needs `--talk-name=org.kde.kdeconnect`. Without it the app sees an empty device list.

### Media, volume or notification tiles are empty

Those come from the phone's own plugins. Open KDE Connect on the phone and check that the plugin is enabled for this desktop.

## Packaging

| Target | Config | Status |
| --- | --- | --- |
| .deb | `desktop/package.json`, `build.deb` | builds with `npm run dist` |
| AppImage | electron-builder default target | builds with `npm run dist:appimage` |
| snap | `desktop/package.json`, `build.snap` | builds with `npm run dist:snap` |
| Flatpak | `packaging/flatpak` | manifest only, not built or published |

## License

MIT. See [LICENSE](LICENSE).

KDE Connect is a KDE project, licensed separately. Glass Connect shares no code with it.
