import { execFile, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdir, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** What the desktop is set to: wallpaper, accent colour, window buttons, autostart. */

const INTERFACE = "org.gnome.desktop.interface";
const BACKGROUND = "org.gnome.desktop.background";
const WINDOWS = "org.gnome.desktop.wm.preferences";

const run = (command, args) =>
  new Promise((done) => execFile(command, args, { timeout: 8000 }, (error, out) => done(error ? null : out.trim())));

/** GVariant text to a plain string: 'file:///a.jpg' becomes file:///a.jpg */
const setting = async (schema, key) => {
  const value = await run("gsettings", ["get", schema, key]);
  return value === null ? null : value.replace(/^'(.*)'$/s, "$1");
};

/** GNOME's accent palette. Its blue is close to ours, so blue means "no change". */
const ACCENTS = {
  teal: "#1c8595",
  green: "#2f8a43",
  yellow: "#a96f00",
  orange: "#d9480f",
  red: "#d92b3f",
  pink: "#c94589",
  purple: "#8a3fa5",
  slate: "#5c7285",
};

const DISPLAYABLE = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".bmp", ".svg"]);

export class Desktop extends EventEmitter {
  constructor(cache) {
    super();
    this.cache = cache;
    this.monitors = [];
  }

  /** Watches the settings and emits "change" when any of them moves. */
  watch() {
    let timer;
    const poke = () => {
      clearTimeout(timer);
      timer = setTimeout(() => this.emit("change"), 200);
    };
    for (const schema of [BACKGROUND, INTERFACE, WINDOWS]) {
      const child = spawn("gsettings", ["monitor", schema], { stdio: ["ignore", "pipe", "ignore"] });
      child.on("error", () => {});
      child.stdout.on("data", (text) => {
        if (/picture-uri|color-scheme|accent-color|button-layout/.test(String(text))) poke();
      });
      this.monitors.push(child);
    }
  }

  stop() {
    for (const child of this.monitors) child.kill();
  }

  async read() {
    const [wallpaper, accent, layout] = await Promise.all([this.wallpaper(), setting(INTERFACE, "accent-color"), setting(WINDOWS, "button-layout")]);
    return { wallpaper, accent: ACCENTS[accent] ?? null, buttons: parseButtons(layout) };
  }

  /** Path of the wallpaper as an image Chromium can show, or null. */
  async wallpaper() {
    const dark = (await setting(INTERFACE, "color-scheme")) === "prefer-dark";
    const uri = (dark && (await setting(BACKGROUND, "picture-uri-dark"))) || (await setting(BACKGROUND, "picture-uri"));
    if (!uri?.startsWith("file:")) return null;
    let path = fileURLToPath(uri);
    if (extname(path) === ".xml") {
      // A slideshow. Use its first picture.
      const xml = await readFile(path, "utf8").catch(() => "");
      path = xml.match(/<(?:file|size[^>]*)>\s*(\/[^<]+?)\s*</)?.[1];
      if (!path) return null;
    }
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) return null;
    if (DISPLAYABLE.has(extname(path).toLowerCase())) return path;

    // JPEG XL and friends: let the desktop's own loaders turn it into a PNG.
    await mkdir(this.cache, { recursive: true });
    const converted = join(this.cache, `wallpaper-${Math.round(info.mtimeMs)}-${info.size}.png`);
    if (await stat(converted).catch(() => null)) return converted;
    const ok = await run("gdk-pixbuf-thumbnailer", ["-s", "2560", path, converted]);
    return ok === null ? null : converted;
  }
}

/** ":minimize,maximize,close" or "close,minimize:" as GNOME writes it. */
export function parseButtons(layout) {
  const known = ["minimize", "maximize", "close"];
  const [left = "", right = ""] = (layout ?? ":minimize,maximize,close").split(":");
  const pick = (side) => side.split(",").filter((b) => known.includes(b));
  const onLeft = pick(left);
  const side = onLeft.includes("close") ? "left" : "right";
  const order = side === "left" ? onLeft : pick(right);
  return { side, order: order.length ? order : ["close"] };
}

/* ---------- Hardware ---------- */

/** The firmware's word on what kind of case this is: portables, notebooks, convertibles. */
const PORTABLE = new Set([8, 9, 10, 11, 14, 30, 31, 32]);

export async function chassis(file = "/sys/class/dmi/id/chassis_type") {
  const type = Number(await readFile(file, "utf8").catch(() => ""));
  return PORTABLE.has(type) ? "laptop" : "desktop";
}

/* ---------- Starting at login ---------- */

const autostart = () => join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "autostart/glass-connect.desktop");

export const startsAtLogin = async () => Boolean(await stat(autostart()).catch(() => null));

export async function setStartAtLogin(on, command) {
  if (!on) return rm(autostart(), { force: true });
  await mkdir(join(autostart(), ".."), { recursive: true });
  await writeFile(
    autostart(),
    ["[Desktop Entry]", "Type=Application", "Name=Glass Connect", `Exec=${command} --hidden`, "Icon=glass-connect", "X-GNOME-Autostart-enabled=true", ""].join("\n"),
  );
}

/* ---------- Photo previews ---------- */

/**
 * The small preview a camera stores inside each JPEG. Reading it takes the first few
 * kilobytes instead of the whole picture, which matters over Wi-Fi.
 */
export async function embeddedPreview(path) {
  const file = await open(path, "r").catch(() => null);
  if (!file) return null;
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(196_608), 0, 196_608, 0);
    return previewIn(buffer.subarray(0, bytesRead));
  } finally {
    await file.close();
  }
}

export function previewIn(data) {
  if (data.length < 20 || data.readUInt16BE(0) !== 0xffd8) return null;
  for (let at = 2; at + 10 < data.length && data[at] === 0xff; at += 2 + data.readUInt16BE(at + 2)) {
    if (data[at + 1] !== 0xe1 || data.toString("latin1", at + 4, at + 8) !== "Exif") continue;
    const tiff = data.subarray(at + 10);
    const little = tiff.toString("latin1", 0, 2) === "II";
    const u16 = (o) => (little ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
    const u32 = (o) => (little ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
    try {
      const tags = (dir) => {
        const found = new Map();
        const n = u16(dir);
        for (let i = 0; i < n; i++) {
          const entry = dir + 2 + i * 12;
          found.set(u16(entry), u16(entry + 2) === 3 ? u16(entry + 8) : u32(entry + 8));
        }
        return { found, next: u32(dir + 2 + n * 12) };
      };
      const main = tags(u32(4));
      if (!main.next) return null;
      const thumb = tags(main.next).found;
      const start = thumb.get(0x0201);
      const length = thumb.get(0x0202);
      if (!start || !length || start + length > tiff.length) return null;
      const jpeg = tiff.subarray(start, start + length);
      if (jpeg.readUInt16BE(0) !== 0xffd8) return null;
      return turned(jpeg, main.found.get(0x0112) ?? 1);
    } catch {
      return null;
    }
  }
  return null;
}

/** Tags a preview with the picture's orientation, so the browser turns it upright. */
function turned(jpeg, orientation) {
  if (orientation < 2 || orientation > 8) return jpeg;
  const exif = Buffer.from("ffe100224578696600004d4d002a00000008000101120003000000010000000000000000", "hex");
  exif.writeUInt16BE(orientation, 28);
  return Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
}
