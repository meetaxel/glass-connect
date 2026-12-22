import { EventEmitter } from "node:events";
import { basename } from "node:path";
import { Message, plain } from "./bus.js";

/**
 * Live progress for file transfers.
 *
 * kdeconnectd reports its transfers the way every KDE program does: to a "job view
 * server" that Plasma runs. GNOME has none, so on stock Ubuntu that progress goes
 * nowhere. Glass Connect fills the gap by offering the same service.
 *
 * It answers only kdeconnectd. Any other KDE program that asks is turned away, and
 * then falls back to its own progress window exactly as it did before. On Plasma the
 * names are already taken, and we leave them alone.
 */

const NAMES = ["org.kde.kuiserver", "org.kde.JobViewServer"];
const SERVER = "/JobViewServer";
const VIEW = "org.kde.JobViewV3";
const KILLED = 1;

const XML = `<!DOCTYPE node PUBLIC "-//freedesktop//DTD D-BUS Object Introspection 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/introspect.dtd">
<node>
  <interface name="org.kde.JobViewServerV2">
    <method name="requestView">
      <arg name="desktopEntry" type="s" direction="in"/>
      <arg name="capabilities" type="i" direction="in"/>
      <arg name="hints" type="a{sv}" direction="in"/>
      <arg name="path" type="o" direction="out"/>
    </method>
  </interface>
  <interface name="org.kde.kuiserver">
    <method name="requiresJobTracker"><arg type="b" direction="out"/></method>
  </interface>
</node>`;

export class Transfers extends EventEmitter {
  /** Emits "transfer" with a Transfer, as described in src/backend/types.ts. */
  constructor(bus) {
    super();
    this.bus = bus;
    this.jobs = new Map();
    this.serial = 0;
    this.active = false;
    /** Unique bus name of kdeconnectd. Only this caller is served. */
    this.daemon = null;
    /** Finds the device a job belongs to, from the words in its title. */
    this.identify = () => null;
    bus.raw.addMethodHandler((m) => this.handle(m));
  }

  async start() {
    const got = [];
    for (const name of NAMES) got.push(await this.bus.claim(name).catch(() => false));
    this.active = got.every(Boolean);
    return this.active;
  }

  list() {
    return [...this.jobs.values()].map((j) => j.transfer);
  }

  handle(m) {
    if (!m.path?.startsWith(SERVER)) return false;
    const reply = (signature = "", body = []) => {
      this.bus.raw.send(Message.newMethodReturn(m, signature, body));
      return true;
    };
    if (m.sender !== this.daemon) {
      this.bus.raw.send(Message.newError(m, "org.freedesktop.DBus.Error.AccessDenied", "This job server only serves kdeconnectd"));
      return true;
    }
    switch (m.member) {
      case "Introspect":
        return reply("s", [XML]);
      case "requiresJobTracker":
        return reply("b", [false]);
      case "requestView":
        return reply("o", [this.open(m.body[1], plain(m.body[2]))]);
      case "update":
        this.update(m.path, plain(m.body[0]));
        return reply();
      case "terminate":
        this.finish(m.path, m.body[0], m.body[1]);
        return reply();
      default:
        return false;
    }
  }

  open(capabilities, hints) {
    const path = `${SERVER}/${++this.serial}`;
    this.jobs.set(path, {
      state: {},
      seen: 0,
      transfer: {
        id: path,
        device: null,
        deviceName: "",
        name: "",
        direction: "send",
        state: "running",
        progress: null,
        total: 0,
        speed: 0,
        started: Date.now(),
        path: null,
        cancellable: (capabilities & 1) === 1,
      },
    });
    this.update(path, hints ?? {});
    return path;
  }

  update(path, change) {
    const job = this.jobs.get(path);
    if (!job) return;
    const s = Object.assign(job.state, change);
    const t = { ...job.transfer };

    // A send names one thing, the file. A receive names a source and a destination.
    const incoming = Boolean(s.descriptionValue2 || s.destUrl);
    const target = s.descriptionValue2 || s.destUrl || s.descriptionValue1;
    t.direction = incoming ? "receive" : "send";
    if (target) t.name = basename(decodeURIComponentSafe(target));
    const device = this.identify([s.title, s.descriptionValue1, s.infoMessage].filter(Boolean).join(" "));
    if (device) Object.assign(t, { device: device.id, deviceName: device.name });

    if (s.totalBytes) t.total = s.totalBytes;
    if (s.speed) t.speed = s.speed;
    if (s.totalBytes && s.processedBytes !== undefined) t.progress = Math.min(1, s.processedBytes / s.totalBytes);
    else if (s.percent) t.progress = Math.min(1, s.percent / 100);
    if (incoming && target?.startsWith("/")) t.path = target;

    job.transfer = t;
    // The first message is a bare announcement. Wait until there is a name to show.
    if (t.name) this.emit("transfer", t);
  }

  finish(path, code, message) {
    const job = this.jobs.get(path);
    if (!job) return;
    const t = { ...job.transfer, cancellable: false, speed: 0 };
    t.state = code === 0 ? "done" : code === KILLED ? "cancelled" : "failed";
    if (t.state === "done") t.progress = 1;
    job.transfer = t;
    if (t.name) this.emit("transfer", t);
    if (t.state === "failed") this.emit("failed", t, message);
  }

  /** The daemon has written a received file. Remember where, so it can be opened. */
  received(file) {
    const jobs = [...this.jobs.values()].reverse();
    const job = jobs.find((j) => j.transfer.direction === "receive" && (j.transfer.path === file || j.transfer.name === basename(file)));
    if (!job) return false;
    job.transfer = { ...job.transfer, path: file };
    this.emit("transfer", job.transfer);
    return true;
  }

  cancel(id) {
    if (!this.jobs.has(id)) return;
    this.bus.raw.send(Message.newSignal(id, VIEW, "cancelRequested"));
  }
}

function decodeURIComponentSafe(text) {
  try {
    return text.startsWith("file://") ? decodeURIComponent(text.slice(7)) : text;
  } catch {
    return text;
  }
}
