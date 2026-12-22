# Packaging

Glass Connect ships four ways. Only the first three are built and tested; the Flatpak is a manifest that has not been built yet.

| Target | Where the config lives | Status |
| --- | --- | --- |
| .deb (Debian, Ubuntu, Mint) | `desktop/package.json` → `build.deb` | built, in the v1 release |
| AppImage | electron-builder default | built, in the v1 release |
| snap | `desktop/package.json` → `build.snap` | built, in the v1 release, not in the Store |
| Flatpak | `packaging/flatpak` | manifest only, unbuilt, not on Flathub |

All of them are produced from the `desktop` folder:

```bash
cd desktop
npm install
npm run dist           # .deb  → desktop/release
npm run dist:appimage  # AppImage
npm run dist:snap      # snap
```

`npm run dist` builds the interface first (`npm run ui`), then runs electron-builder. Output lands in `desktop/release`.

## Snap

The snap is built with `confinement: classic`. It has to be classic: the app talks to `org.kde.kdeconnect` on the session bus, and a strictly confined snap cannot reach that name without a D-Bus slot the KDE Connect snap does not provide.

Uploading it needs a Snap Store account and the `snapcraft` command on your own machine:

```bash
sudo snap install snapcraft --classic
snapcraft login                     # opens the browser, your account
snapcraft upload glass-connect_1.0.0_amd64.snap --release=stable
```

Classic-confinement snaps go through manual review, which usually takes a day or two. Until that is approved, the file installs with `--dangerous`.

## Flatpak

Files:

- `io.github.meetaxel.GlassConnect.yml` — the manifest, app id `io.github.meetaxel.GlassConnect`
- `io.github.meetaxel.GlassConnect.metainfo.xml` — AppStream metadata
- `io.github.meetaxel.GlassConnect.desktop` — desktop entry
- `glass-connect.sh` — launcher used inside the sandbox
- `icons/` — 128, 256 and 512 px icons

Permissions the app asks for, and why:

| Permission | Why |
| --- | --- |
| `--talk-name=org.kde.kdeconnect` | the daemon this app is a front end for |
| `--talk-name=org.kde.kuiserver`, `org.kde.JobViewServer` | transfer progress jobs |
| `--talk-name=org.kde.StatusNotifierWatcher` | tray icon |
| `--share=network` | device discovery and file transfer on the local network |
| `--filesystem=home` | sending and saving files wherever the user picks them |
| `--filesystem=xdg-run/dconf`, `--talk-name=ca.desrt.dconf` | reading the desktop wallpaper and accent colour |
| `--socket=wayland`, `--socket=fallback-x11`, `--share=ipc`, `--device=dri` | the window |

Local build:

```bash
flatpak install flathub org.electronjs.Electron2.BaseApp//24.08
flatpak-builder --user --install --force-clean --share=network build-dir \
  packaging/flatpak/io.github.meetaxel.GlassConnect.yml
flatpak run io.github.meetaxel.GlassConnect
```

`--share=network` is there because the build runs `npm ci`, which needs to fetch packages. Flathub does not allow that: it builds offline. Before submitting, generate the npm sources and add them to the module:

```bash
flatpak-node-generator npm package-lock.json -o node-sources.json
flatpak-node-generator npm desktop/package-lock.json -o desktop/node-sources.json
```

then add both to `sources:` and change the two `npm ci` lines to `npm ci --offline`.

Submitting to Flathub is a pull request against the `flathub/flathub` repository (`new-pr` branch), from your own GitHub account.
