import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, protocol, session, shell, Tray } from "electron";
import { Bus } from "./lib/bus.js";
import { KdeConnect } from "./lib/kdeconnect.js";
import { chassis, Desktop, embeddedPreview, setStartAtLogin, startsAtLogin } from "./lib/system.js";
import { Transfers } from "./lib/transfers.js";

const here = dirname(fileURLToPath(import.meta.url));
const asset = (name) => join(here, "assets", name);
// The packaged app carries its own copy of the interface. From source, use the last build.
const page = [join(here, "ui/index.html"), join(here, "../dist/index.html")].find(existsSync);

app.setName("Glass Connect");
app.setDesktopName?.("glass-connect.desktop");
protocol.registerSchemesAsPrivileged([{ scheme: "glass", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

/** @type {BrowserWindow | null} */ let win = null;
/** @type {Tray | null} */ let tray = null;
/** @type {KdeConnect | null} */ let kde = null;
let desktop = null;
let look = null;
let quitting = false;

/* ---------- Remembered settings ---------- */

const settingsFile = () => join(app.getPath("userData"), "settings.json");
const settings = { keepInTray: true, bounds: null };

function loadSettings() {
  try {
    Object.assign(settings, JSON.parse(readFileSync(settingsFile(), "utf8")));
  } catch {
    // First run, or a damaged file. The defaults are fine.
  }
}
function saveSettings() {
  try {
    writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  } catch (error) {
    console.error("Could not save settings:", error.message);
  }
}

/* ---------- glass:// ---------- */

/**
 * Local files reach the window only through here, and only those the main process has
 * put on the shelf. The window cannot ask for a path; it can only hand back a token.
 */
const shelf = new Map();
const tokens = new Map();

function publish(path, kind = "file") {
  const key = `${kind}:${path}`;
  let token = tokens.get(key);
  if (!token) {
    token = createHash("sha256").update(key).digest("hex").slice(0, 24);
    tokens.set(key, token);
    shelf.set(token, { path, kind });
  }
  let version = 0;
  try {
    version = Math.round(statSync(path).mtimeMs);
  } catch {
    // Not there yet. The next publish picks up its real version.
  }
  return `glass://app/${kind}/${token}?v=${version}`;
}

const TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
};

function serve() {
  const html = page ? readFileSync(page, "utf8") : "";
  // Allow exactly the script this build shipped with, and nothing injected later.
  const hashes = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
  const policy = [
    "default-src 'none'",
    `script-src ${hashes.join(" ")}`,
    "style-src 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src data:",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  const missing = () => new Response("Not found", { status: 404 });

  protocol.handle("glass", async (request) => {
    const { pathname } = new URL(request.url);
    if (pathname === "/") {
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": policy } });
    }
    const item = shelf.get(pathname.split("/").pop());
    if (!item) return missing();
    try {
      if (item.kind === "thumb") {
        const preview = await embeddedPreview(item.path);
        if (preview) return new Response(preview, { headers: { "content-type": "image/jpeg" } });
        if (statSync(item.path).size > 3_000_000) return missing();
      }
      const type = TYPES[extname(item.path).toLowerCase()] ?? "application/octet-stream";
      return new Response(await readFile(item.path), { headers: { "content-type": type, "cache-control": "max-age=3600" } });
    } catch {
      return missing();
    }
  });
}

/* ---------- Window ---------- */

const send = (event) => win?.webContents.send("event", event);

function createWindow(show) {
  win = new BrowserWindow({
    width: 1180,
    height: 760,
    ...settings.bounds,
    minWidth: 380,
    minHeight: 560,
    title: "Glass Connect",
    icon: asset("icon.png"),
    frame: false,
    show: false,
    backgroundColor: "#22333a",
    webPreferences: { preload: join(here, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  win.loadURL("glass://app/");
  if (show) win.once("ready-to-show", () => win.show());

  // This window shows one page, forever.
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  const sized = () => send({ type: "desktop", desktop: { maximized: win.isMaximized() } });
  win.on("maximize", sized);
  win.on("unmaximize", sized);
  win.on("close", (e) => {
    if (!win.isMaximized()) settings.bounds = win.getBounds();
    saveSettings();
    if (quitting || !settings.keepInTray) return;
    e.preventDefault();
    win.hide();
  });
  win.on("closed", () => (win = null));
}

function reveal() {
  if (!win) return createWindow(true);
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/* ---------- Top bar ---------- */

function refreshTray() {
  if (!settings.keepInTray) {
    tray?.destroy();
    tray = null;
    return;
  }
  if (!tray) {
    tray = new Tray(nativeImage.createFromPath(asset("tray.png")));
    tray.setToolTip("Glass Connect");
    tray.on("click", reveal);
  }
  const near = [...(kde?.devices.values() ?? [])].filter((d) => d.pair === "paired" && d.reachable);
  const has = (d, plugin) => d.features.some((f) => f.id === plugin && f.active);
  const doing = (d, type) => () => kde.act({ type, device: d.id });
  tray.setContextMenu(
    Menu.buildFromTemplate([
      ...near.flatMap((d) => [
        { label: d.battery ? `${d.name}, ${d.battery.charge}%${d.battery.charging ? " and charging" : ""}` : d.name, enabled: false },
        { label: "Send clipboard", visible: has(d, "kdeconnect_clipboard"), click: doing(d, "send-clipboard") },
        { label: "Send files…", visible: has(d, "kdeconnect_share"), click: doing(d, "choose-files") },
        { label: "Ring", visible: has(d, "kdeconnect_findmyphone"), click: doing(d, "ring") },
        { type: "separator" },
      ]),
      ...(near.length ? [] : [{ label: "No device in reach", enabled: false }, { type: "separator" }]),
      { label: "Open Glass Connect", click: reveal },
      {
        label: "Quit",
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
}

/* ---------- Desktop look ---------- */

async function readLook() {
  const { wallpaper, accent, buttons } = await desktop.read();
  look = {
    wallpaper: wallpaper && publish(wallpaper),
    accent,
    buttons,
    maximized: win?.isMaximized() ?? false,
    chassis: await chassis(),
    startAtLogin: await startsAtLogin(),
    keepInTray: settings.keepInTray,
    version: app.getVersion(),
  };
  send({ type: "desktop", desktop: look });
}

async function setDesktop({ startAtLogin, keepInTray }) {
  if (startAtLogin !== undefined) await setStartAtLogin(startAtLogin, app.isPackaged ? "glass-connect" : `${process.execPath} ${here}`);
  if (keepInTray !== undefined) {
    settings.keepInTray = keepInTray;
    saveSettings();
    refreshTray();
  }
  await readLook();
}

const WINDOW = {
  minimize: () => win?.minimize(),
  maximize: () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()),
  close: () => win?.close(),
};

/* ---------- Start ---------- */

async function start() {
  loadSettings();
  serve();
  session.defaultSession.setPermissionRequestHandler((_w, permission, allow) => allow(permission === "clipboard-sanitized-write"));

  desktop = new Desktop(join(app.getPath("userData"), "cache"));
  const bus = new Bus();
  const transfers = new Transfers(bus);
  kde = new KdeConnect({
    bus,
    transfers,
    publish,
    readClipboard: async () => clipboard.readText(),
    openPath: async (path) => {
      const problem = await shell.openPath(path);
      if (problem) throw new Error(problem);
    },
    chooseFiles: async (name) => {
      const { filePaths } = await dialog.showOpenDialog(win?.isVisible() ? win : undefined, {
        title: `Send to ${name}`,
        buttonLabel: "Send",
        properties: ["openFile", "multiSelections"],
      });
      return filePaths;
    },
  });
  kde.on("event", (event) => {
    send(event);
    if (event.type.startsWith("device")) refreshTraySoon();
  });
  kde.on("trouble", (error) => console.error("KDE Connect:", error.text ?? error.message));
  bus.on("lost", (error) => {
    console.error("Lost the session bus:", error.message);
    send({ type: "daemon", daemon: { status: "stopped" } });
  });

  ipcMain.on("ready", () => {
    if (look) send({ type: "desktop", desktop: look });
    kde.snapshot().forEach(send);
  });
  ipcMain.on("act", (_e, action) => {
    if (action.type === "window") return WINDOW[action.command]?.();
    if (action.type === "set-desktop") return setDesktop(action);
    kde.act(action);
  });
  ipcMain.handle("list", (_e, device, path) => kde.list(device, path));
  // Electron 45 made the clipboard asynchronous.
  ipcMain.handle("clipboard", async () => (await clipboard.readText()).slice(0, 4000) || null);

  await readLook();
  desktop.on("change", readLook);
  desktop.watch();
  createWindow(!process.argv.includes("--hidden"));
  refreshTray();
  await kde.start().catch((error) => {
    console.error("Could not reach D-Bus:", error.message);
    kde.setDaemon({ status: "stopped" });
  });
}

let trayTimer;
function refreshTraySoon() {
  clearTimeout(trayTimer);
  trayTimer = setTimeout(refreshTray, 400);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", reveal);
  app.on("activate", reveal);
  app.on("before-quit", () => (quitting = true));
  app.on("window-all-closed", () => app.quit());
  app.on("quit", () => desktop?.stop());
  Menu.setApplicationMenu(null);
  app.whenReady().then(start);
}
