import { execFile, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { readdir, stat } from "node:fs/promises";
import { basename, extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Variant } from "./bus.js";
import { Contacts } from "./contacts.js";

/**
 * Speaks to kdeconnectd over D-Bus and keeps a mirror of what it knows.
 *
 * Emits "event" with a BackendEvent and takes an Action through act(); both are
 * described in src/backend/types.ts. The daemon is never modified. Everything here
 * uses the interfaces that KDE Connect's own programs use.
 */

const SERVICE = "org.kde.kdeconnect";
const ROOT = "/modules/kdeconnect";
const DAEMON = "org.kde.kdeconnect.daemon";
const DEVICE = "org.kde.kdeconnect.device";
const NOTIFICATION = `${DEVICE}.notifications.notification`;
const CONVERSATIONS = `${DEVICE}.conversations`;

const KINDS = { smartphone: "phone", phone: "phone", tablet: "tablet", laptop: "laptop", desktop: "desktop", tv: "tv" };
const INBOX = 1;
const PAGE = 60;

const devicePath = (id, part) => `${ROOT}/devices/${id}${part ? `/${part}` : ""}`;
const isMissing = (error) => /Unknown(Method|Object|Interface|Property)|InvalidArgs/.test(error?.type ?? "");
const json = (value, fallback) => {
  try {
    return JSON.parse(Buffer.isBuffer(value) ? value.toString() : value) ?? fallback;
  } catch {
    return fallback;
  }
};

const blankStorage = () => ({ mounted: false, mounting: false, error: null, places: [] });
const blank = (id) => ({
  id,
  name: id,
  kind: "phone",
  reachable: false,
  pair: "none",
  verificationKey: null,
  battery: null,
  signal: null,
  features: [],
  notifications: [],
  media: null,
  sinks: [],
  commands: [],
  locked: null,
  storage: blankStorage(),
  conversations: null,
  ringing: false,
});

export class KdeConnect extends EventEmitter {
  /**
   * @param bus        Bus from ./bus.js
   * @param transfers  Transfers from ./transfers.js, or null
   * @param publish    Turns a local file path into a URL the window may load
   */
  constructor({
    bus,
    transfers = null,
    publish = (path) => pathToFileURL(path).href,
    chooseFiles = async () => [],
    openPath = async () => {},
    readClipboard = async () => "",
  }) {
    super();
    this.bus = bus;
    this.transfers = transfers;
    this.publish = publish;
    this.chooseFiles = chooseFiles;
    this.open = openPath;
    this.readClipboard = readClipboard;
    this.contacts = new Contacts();
    this.devices = new Map();
    this.daemon = { status: "connecting", version: null, name: "", addresses: [] };
    /** Devices we have asked to pair. Daemons before 23.04 do not report this. */
    this.asked = new Set();
    /** Devices whose storage we are waiting for. */
    this.mounting = new Set();
    this.threads = new Map();
    this.timers = new Map();
    this.received = new Set();

    bus.on("signal", (s) => this.onSignal(s));
    if (transfers) {
      transfers.identify = (text) => {
        const known = [...this.devices.values()].filter((d) => d.name && text.includes(d.name));
        return known.sort((a, b) => b.name.length - a.name.length)[0] ?? null;
      };
      transfers.on("transfer", (transfer) => {
        if (transfer.path) this.received.add(transfer.path);
        this.emit("event", { type: "transfer", transfer });
      });
    }
  }

  /* ---------- Lifecycle ---------- */

  async start() {
    await this.bus.watch(`type='signal',sender='${SERVICE}',path_namespace='${ROOT}'`);
    await this.bus.watch(`type='signal',sender='org.freedesktop.DBus',member='NameOwnerChanged',arg0='${SERVICE}'`);
    await this.transfers?.start();
    await this.connect();
  }

  /** Finds the daemon, starting it through D-Bus if it is installed but idle. */
  async connect() {
    if (!(await this.bus.hasOwner(SERVICE))) {
      const installed = await this.bus.canStart(SERVICE);
      if (!installed) return this.setDaemon({ status: "missing" });
      this.setDaemon({ status: "connecting" });
      const started = await this.bus.startService(SERVICE).then(() => true, () => false);
      if (!started) return this.setDaemon({ status: "stopped" });
    }
    await this.sync();
  }

  /** Reads everything from scratch. */
  async sync() {
    if (this.transfers) this.transfers.daemon = await this.bus.owner(SERVICE);
    const [name, addresses, version, ids] = await Promise.all([
      this.ask(ROOT, DAEMON, "announcedName").catch(() => ""),
      this.bus.get(SERVICE, ROOT, DAEMON, "customDevices").catch(() => []),
      this.version(),
      this.ask(ROOT, DAEMON, "devices", "bb", [false, false]),
    ]);
    this.setDaemon({ status: "running", name, addresses, version });
    for (const id of this.devices.keys()) if (!ids.includes(id)) this.drop(id);
    await Promise.all(ids.map((id) => this.refresh(id)));
  }

  version() {
    if (this.daemon.version) return this.daemon.version;
    return new Promise((done) => {
      execFile("kdeconnect-cli", ["--version"], { timeout: 4000, env: { ...process.env, QT_QPA_PLATFORM: "offscreen" } }, (_e, out) =>
        done(out?.match(/\d+\.\d+(\.\d+)?/)?.[0] ?? null),
      );
    });
  }

  /** Everything a newly opened window needs. */
  snapshot() {
    return [
      { type: "daemon", daemon: this.daemon },
      ...[...this.devices.values()].map((device) => ({ type: "device", device })),
      ...(this.transfers?.list() ?? []).filter((t) => t.name).map((transfer) => ({ type: "transfer", transfer })),
    ];
  }

  /* ---------- State ---------- */

  setDaemon(change) {
    this.daemon = { ...this.daemon, ...change };
    this.emit("event", { type: "daemon", daemon: this.daemon });
  }

  patch(id, change) {
    const device = this.devices.get(id);
    if (!device) return;
    const next = { ...device, ...(typeof change === "function" ? change(device) : change) };
    this.devices.set(id, next);
    this.emit("event", { type: "device", device: next });
  }

  drop(id) {
    if (this.devices.delete(id)) this.emit("event", { type: "device-gone", id });
  }

  notice(icon, text, open) {
    this.emit("event", { type: "notice", notice: { icon, text, open } });
  }

  ask(path, iface, member, signature, body) {
    return this.bus.call(SERVICE, path, iface, member, signature, body);
  }

  /** Calls a plugin of one device. */
  plugin(id, part, member, signature, body) {
    return this.ask(devicePath(id, part), `${DEVICE}.${part}`, member, signature, body);
  }

  /** Tries names in turn, because methods were renamed in KDE Connect 23.04. */
  async first(path, iface, members) {
    for (const member of members) {
      try {
        return await this.ask(path, iface, member);
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
    throw new Error("This version of KDE Connect cannot do that");
  }

  /** Runs once things settle. The daemon often sends several signals in a row. */
  soon(key, run, wait = 60) {
    clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        // A plugin can unload between its signal and our question. That is not trouble.
        Promise.resolve(run()).catch((error) => isMissing(error) || this.emit("trouble", error));
      }, wait),
    );
  }

  /** Reads a device and the state of each of its running plugins. */
  async refresh(id) {
    const path = devicePath(id);
    let p;
    try {
      p = await this.bus.getAll(SERVICE, path, DEVICE);
    } catch (error) {
      if (isMissing(error)) this.drop(id);
      return;
    }
    const paired = p.isPaired ?? p.isTrusted ?? false;
    if (paired || !p.isReachable) this.asked.delete(id);
    const pair = paired
      ? "paired"
      : (p.isPairRequestedByPeer ?? p.hasPairingRequests)
        ? "incoming"
        : (p.isPairRequested ?? this.asked.has(id))
          ? "requested"
          : "none";

    const loaded = paired ? await this.ask(path, DEVICE, "loadedPlugins").catch(() => []) : [];
    const features = await Promise.all(
      (paired ? (p.supportedPlugins ?? []) : []).map(async (plugin) => ({
        id: plugin,
        enabled: await this.ask(path, DEVICE, "isPluginEnabled", "s", [plugin]).catch(() => false),
        active: p.isReachable && loaded.includes(plugin),
      })),
    );
    const key = await this.ask(path, DEVICE, "verificationKey").catch(() => null);

    const before = this.devices.get(id) ?? blank(id);
    const next = {
      ...before,
      name: p.name || id,
      kind: KINDS[p.type] ?? "phone",
      reachable: p.isReachable,
      pair,
      verificationKey: key?.length ? key.toString().slice(0, 8).toUpperCase() : null,
      features: features.sort((a, b) => a.id.localeCompare(b.id)),
    };

    const parts = await Promise.all(
      Object.entries(this.readers).map(async ([plugin, [read, empty]]) =>
        next.reachable && loaded.includes(plugin) ? read(id, before).catch(() => empty()) : empty(),
      ),
    );
    Object.assign(next, ...parts);
    if (!paired) next.conversations = null;
    this.devices.set(id, next);
    this.emit("event", { type: "device", device: next });
  }

  /** One reader per plugin: how to load its state, and what to show without it. */
  readers = {
    kdeconnect_battery: [
      async (id) => {
        const b = await this.bus.getAll(SERVICE, devicePath(id, "battery"), `${DEVICE}.battery`);
        return { battery: battery(b.isCharging, b.charge) };
      },
      () => ({ battery: null }),
    ],
    kdeconnect_connectivity_report: [
      async (id) => {
        const c = await this.bus.getAll(SERVICE, devicePath(id, "connectivity_report"), `${DEVICE}.connectivity_report`);
        return { signal: signal(c.cellularNetworkType, c.cellularNetworkStrength) };
      },
      () => ({ signal: null }),
    ],
    kdeconnect_notifications: [
      async (id, before) => {
        const ids = await this.plugin(id, "notifications", "activeNotifications");
        const notes = await Promise.all(ids.map((n) => this.readNote(id, n).catch(() => null)));
        const times = new Map(before.notifications.map((n) => [n.id, n.time]));
        return { notifications: notes.filter(Boolean).map((n) => ({ ...n, time: times.get(n.id) ?? null })) };
      },
      () => ({ notifications: [] }),
    ],
    kdeconnect_mprisremote: [(id) => this.readMedia(id), () => ({ media: null })],
    kdeconnect_remotesystemvolume: [
      async (id) => ({ sinks: sinks(await this.bus.get(SERVICE, devicePath(id, "remotesystemvolume"), `${DEVICE}.remotesystemvolume`, "sinks")) }),
      () => ({ sinks: [] }),
    ],
    kdeconnect_remotecommands: [
      async (id) => ({ commands: commands(await this.bus.get(SERVICE, devicePath(id, "remotecommands"), `${DEVICE}.remotecommands`, "commands")) }),
      () => ({ commands: [] }),
    ],
    kdeconnect_lockdevice: [
      async (id) => ({ locked: await this.bus.get(SERVICE, devicePath(id, "lockdevice"), `${DEVICE}.lockdevice`, "isLocked") }),
      () => ({ locked: null }),
    ],
    kdeconnect_sftp: [(id) => this.readStorage(id), () => ({ storage: blankStorage() })],
  };

  async readNote(id, note) {
    const n = await this.bus.getAll(SERVICE, `${devicePath(id, "notifications")}/${note}`, NOTIFICATION);
    return {
      id: note,
      app: n.appName ?? "",
      title: n.title || (n.text ? "" : (n.ticker ?? "")),
      text: n.text || (n.title ? "" : (n.ticker ?? "")),
      icon: n.hasIcon && n.iconPath ? this.publish(n.iconPath) : null,
      time: null,
      dismissable: n.dismissable ?? false,
      replyable: Boolean(n.replyId),
    };
  }

  async readMedia(id) {
    const m = await this.bus.getAll(SERVICE, devicePath(id, "mprisremote"), `${DEVICE}.mprisremote`);
    if (!m.playerList?.length) {
      // Ask once. If something is playing, propertiesChanged brings us back here.
      if (!this.devices.get(id)?.media) this.plugin(id, "mprisremote", "requestPlayerList").catch(() => {});
      return { media: null };
    }
    const art = m.localAlbumArtUrl ? fileURLToPathSafe(m.localAlbumArtUrl) : null;
    return {
      media: {
        players: m.playerList,
        player: m.player || m.playerList[0],
        title: m.title || m.nowPlaying || "",
        artist: m.artist ?? "",
        album: m.album ?? "",
        art: art ? this.publish(art) : null,
        playing: m.isPlaying ?? false,
        canSeek: m.canSeek ?? false,
        length: Math.max(0, m.length ?? 0),
        position: Math.max(0, m.position ?? 0),
        positionAt: Date.now(),
        volume: Math.min(100, Math.max(0, m.volume ?? 0)),
      },
    };
  }

  async readStorage(id) {
    if (!(await this.plugin(id, "sftp", "isMounted"))) {
      // A failed mount also says "unmounted". Keep the reason, or the window would
      // take the silence as a fresh start and ask again, forever.
      const error = this.devices.get(id)?.storage.error ?? null;
      return { storage: { ...blankStorage(), mounting: this.mounting.has(id), error } };
    }
    const folders = await this.plugin(id, "sftp", "getDirectories");
    let places = Object.entries(folders).map(([path, name]) => ({ name: String(name), path }));
    if (!places.length) places = [{ name: "Files", path: await this.plugin(id, "sftp", "mountPoint") }];
    // Named folders are why you came. The root of everything goes last.
    places.sort((a, b) => b.path.length - a.path.length);
    return { storage: { mounted: true, mounting: false, error: null, places } };
  }

  /* ---------- Signals ---------- */

  onSignal({ path, interface: iface, member, body }) {
    if (member === "NameOwnerChanged") return void this.onOwner(body);
    if (!path?.startsWith(ROOT) || !iface?.startsWith(SERVICE)) return;

    if (path === ROOT) {
      switch (member) {
        case "deviceAdded":
        case "deviceVisibilityChanged":
          return this.soon(`device ${body[0]}`, () => this.refresh(body[0]));
        case "deviceRemoved":
          return this.drop(body[0]);
        case "announcedNameChanged":
          return this.setDaemon({ name: body[0] });
        case "customDevicesChanged":
          return this.setDaemon({ addresses: body[0] });
      }
      return;
    }

    const id = path.split("/")[4];
    const part = iface.slice(DEVICE.length + 1);
    switch (`${part}.${member}`) {
      case ".pairingFailed":
      case ".pairingError":
        if (this.asked.delete(id) || this.devices.get(id)?.pair !== "none") this.notice("warning", body[0] || "Pairing did not go through");
      // falls through
      case ".pluginsChanged":
      case ".reachableChanged":
      case ".pairStateChanged":
      case ".trustedChanged":
      case ".hasPairingRequestsChanged":
      case ".nameChanged":
      case ".typeChanged":
        return this.soon(`device ${id}`, () => this.refresh(id));

      case "battery.refreshed":
        return this.patch(id, { battery: battery(body[0], body[1]) });
      case "connectivity_report.refreshed":
        return this.patch(id, { signal: signal(body[0], body[1]) });

      case "notifications.notificationPosted":
      case "notifications.notificationUpdated":
        return void this.onNote(id, body[0]);
      case "notifications.notificationRemoved":
        return this.patch(id, (d) => ({ notifications: d.notifications.filter((n) => n.id !== body[0]) }));
      case "notifications.allNotificationsRemoved":
        return this.patch(id, { notifications: [] });

      case "mprisremote.propertiesChanged":
        return this.soon(`media ${id}`, async () => this.patch(id, await this.readMedia(id)), 30);
      case "remotecommands.commandsChanged":
        return this.patch(id, { commands: commands(body[0]) });
      case "lockdevice.lockedChanged":
        return this.patch(id, { locked: body[0] });

      case "remotesystemvolume.sinksChanged":
        return this.soon(`sinks ${id}`, async () => this.patch(id, await this.readers.kdeconnect_remotesystemvolume[0](id)));
      case "remotesystemvolume.volumeChanged":
        return this.patchSink(id, body[0], { volume: body[1] });
      case "remotesystemvolume.mutedChanged":
        return this.patchSink(id, body[0], { muted: body[1] });

      case "sftp.mounted":
      case "sftp.unmounted":
        return this.soon(`storage ${id}`, async () => this.patch(id, await this.readStorage(id)));

      case "share.shareReceived":
        return this.onReceived(body[0]);
      case "photo.photoReceived":
        return this.onReceived(body[0], "photo");

      case "telephony.callReceived":
        return this.onCall(id, ...body);

      case "contacts.localCacheSynchronized":
        return this.soon(`contacts ${id}`, async () => {
          await this.contacts.load(id);
          this.publishThreads(id);
        });
      case "conversations.conversationCreated":
      case "conversations.conversationUpdated":
        return this.addMessage(id, body[0]);
      case "conversations.conversationRemoved":
        this.threads.get(id)?.delete(String(body[0]));
        return this.publishThreads(id);
      case "conversations.conversationLoaded": {
        const thread = this.threads.get(id)?.get(String(body[0]));
        if (thread) thread.complete = true;
        return this.publishThreads(id);
      }
    }
  }

  onOwner([name, , owner]) {
    if (name !== SERVICE) return;
    if (this.transfers) this.transfers.daemon = owner || null;
    if (owner) return this.soon("sync", () => this.sync(), 250);
    for (const id of [...this.devices.keys()]) this.drop(id);
    this.threads.clear();
    this.setDaemon({ status: "stopped" });
  }

  async onNote(id, note) {
    const next = await this.readNote(id, note).catch(() => null);
    if (!next) return;
    this.patch(id, (d) => {
      const old = d.notifications.find((n) => n.id === note);
      const same = old && old.title === next.title && old.text === next.text;
      next.time = same ? old.time : Date.now();
      if (old) return { notifications: d.notifications.map((n) => (n.id === note ? next : n)) };
      return { notifications: [next, ...d.notifications] };
    });
  }

  patchSink(id, name, change) {
    this.patch(id, (d) => ({ sinks: d.sinks.map((s) => (s.name === name ? { ...s, ...change } : s)) }));
  }

  onReceived(url, kind = "file") {
    const file = fileURLToPathSafe(url);
    if (!file) return;
    this.received.add(file);
    if (kind === "file" && this.transfers?.received(file)) return;
    this.notice(kind, kind === "photo" ? "Photo saved" : `Received ${basename(file)}`, { label: "Open", path: file });
  }

  onCall(id, event, number, contact) {
    const state = { ringing: "ringing", talking: "talking", missedCall: "missed" }[event];
    if (!state) return;
    const device = this.devices.get(id);
    const who = contact || this.contacts.person(id, number ?? "").name || "Unknown number";
    this.emit("event", { type: "call", call: { device: id, deviceName: device?.name ?? "", who, state } });
    // The daemon does not say when a call ends, so each state clears itself.
    this.soon("call", () => this.emit("event", { type: "call", call: null }), state === "ringing" ? 40_000 : 6000);
  }

  /* ---------- Messages ---------- */

  /** (event, body, addresses, date, type, read, thread, uid, subscription, attachments) */
  addMessage(id, m) {
    if (!Array.isArray(m) || m.length < 10) return;
    const [, text, addresses, date, type, read, threadId, uid, , attachments] = m;
    const threads = this.threads.get(id) ?? this.threads.set(id, new Map()).get(id);
    const key = String(threadId);
    const thread = threads.get(key) ?? { addresses: [], messages: new Map(), complete: false, unread: false, latest: 0 };
    const outgoing = type !== INBOX;
    if (outgoing) {
      // The phone confirms what we sent. Drop our placeholder for it.
      const mine = [...thread.messages.values()].find((x) => x.local && x.text === text);
      if (mine) thread.messages.delete(mine.id);
    }
    const messageId = `${uid}.${date}`;
    thread.messages.set(messageId, {
      id: messageId,
      text: text ?? "",
      date,
      outgoing,
      status: type === 5 ? "failed" : "sent",
      attachments: attachments?.length ?? 0,
    });
    if (addresses?.length) thread.addresses = addresses.map((a) => a[0]);
    if (date >= thread.latest) Object.assign(thread, { latest: date, unread: !outgoing && read === 0 });
    threads.set(key, thread);
    this.publishThreads(id);
  }

  publishThreads(id) {
    this.soon(
      `threads ${id}`,
      () => {
        const threads = this.threads.get(id) ?? new Map();
        this.patch(id, {
          conversations: [...threads].map(([key, t]) => ({
            id: key,
            people: t.addresses.map((a) => this.contacts.person(id, a)),
            unread: t.unread,
            complete: t.complete,
            messages: [...t.messages.values()].sort((a, b) => a.date - b.date),
          })),
        });
      },
      40,
    );
  }

  async loadConversations(id) {
    if (this.threads.has(id)) return;
    this.threads.set(id, new Map());
    await this.contacts.load(id);
    this.plugin(id, "contacts", "synchronizeRemoteWithLocal").catch(() => {});
    const known = await this.ask(devicePath(id), CONVERSATIONS, "activeConversations");
    for (const message of known) this.addMessage(id, message);
    await this.ask(devicePath(id), CONVERSATIONS, "requestAllConversationThreads");
    // An empty inbox sends no signals. Settle for "no conversations" after a while.
    setTimeout(() => this.publishThreads(id), known.length ? 0 : 5000);
  }

  sending(id, key, text) {
    const thread = this.threads.get(id)?.get(key);
    if (!thread) return;
    const message = { id: `local-${Date.now()}`, text, date: Date.now(), outgoing: true, status: "sending", attachments: 0, local: true };
    thread.messages.set(message.id, message);
    this.publishThreads(id);
    setTimeout(() => {
      if (thread.messages.get(message.id) !== message) return;
      thread.messages.set(message.id, { ...message, status: "failed" });
      this.publishThreads(id);
    }, 45_000);
  }

  /* ---------- Files ---------- */

  /** Only folders that belong to a mounted phone may be read or opened. */
  allowed(path) {
    const target = resolve(path);
    if (this.received.has(target)) return true;
    return [...this.devices.values()].some((d) => d.storage.places.some((p) => target === resolve(p.path) || target.startsWith(resolve(p.path) + sep)));
  }

  async list(_id, path) {
    if (!this.allowed(path)) throw new Error("Not a folder on a connected phone");
    const names = (await readdir(path, { withFileTypes: true })).filter((e) => !e.name.startsWith("."));
    const entries = await pool(names, 12, async (e) => {
      const full = join(path, e.name);
      const info = await stat(full).catch(() => null);
      if (!info) return null;
      const kind = info.isDirectory() ? "folder" : kindOf(e.name);
      return {
        name: e.name,
        path: full,
        kind,
        size: info.size,
        modified: info.mtimeMs,
        thumbnail: kind === "image" ? this.publish(full, "thumb") : null,
      };
    });
    const pictures = entries.filter((e) => e?.kind === "image").length > entries.length / 2;
    return entries
      .filter(Boolean)
      .sort((a, b) => Number(b.kind === "folder") - Number(a.kind === "folder") || (pictures ? b.modified - a.modified : a.name.localeCompare(b.name)));
  }

  /* ---------- Actions ---------- */

  async act(action) {
    try {
      await this.run(action);
    } catch (error) {
      const name = this.devices.get(action.device)?.name;
      const what = FAILED[action.type]?.replace("%", name ?? "the device") ?? "That did not work";
      this.notice("warning", error.text || error.message ? `${what}: ${error.text ?? error.message}` : what);
    }
  }

  async run(a) {
    const id = a.device;
    const device = this.devices.get(id);
    const name = device?.name ?? "";
    const remote = (body) => this.plugin(id, "remotecontrol", "sendCommand", "a{sv}", [body]);
    const set = (part, property, signature, value) => this.bus.set(SERVICE, devicePath(id, part), `${DEVICE}.${part}`, property, signature, value);

    switch (a.type) {
      case "start-daemon":
        return this.connect();
      case "search":
        return this.ask(ROOT, DAEMON, "forceOnNetworkChange");

      case "pair":
        this.asked.add(id);
        // Since protocol 8 the key depends on the time of the request, so the one we
        // hold is stale. Show none until the daemon reports the real one.
        this.patch(id, { pair: "requested", verificationKey: null });
        await this.first(devicePath(id), DEVICE, ["requestPairing", "requestPair"]);
        return this.soon(`device ${id}`, () => this.refresh(id), 200);
      case "accept-pair":
        await this.ask(devicePath(id), DEVICE, "acceptPairing");
        return this.soon(`device ${id}`, () => this.refresh(id));
      case "reject-pair":
        this.asked.delete(id);
        await this.first(devicePath(id), DEVICE, ["cancelPairing", "rejectPairing"]);
        return this.soon(`device ${id}`, () => this.refresh(id));
      case "unpair":
        await this.ask(devicePath(id), DEVICE, "unpair");
        this.threads.delete(id);
        return this.soon(`device ${id}`, () => this.refresh(id));

      case "ring":
        await this.plugin(id, "findmyphone", "ring");
        // The phone does not report back, so the bell swings for as long as a ring lasts.
        this.patch(id, { ringing: true });
        return this.soon(`ring ${id}`, () => this.patch(id, { ringing: false }), 5000);
      case "ping":
        await this.plugin(id, "ping", "sendPing");
        return this.notice("ping", `Ping sent to ${name}`);
      case "lock":
        return set("lockdevice", "isLocked", "b", a.locked);
      case "take-photo": {
        const file = join(await picturesFolder(), `Photo ${new Date().toISOString().slice(0, 19).replace("T", " ").replace(/:/g, ".")}.jpg`);
        await this.plugin(id, "photo", "requestPhoto", "s", [pathToFileURL(file).href]);
        return this.notice("photo", `Camera is open on ${name}`);
      }
      case "send-clipboard":
        await this.sendClipboard(id);
        return this.notice("clipboard", `Clipboard sent to ${name}`);

      case "share-text": {
        const link = /^(https?:\/\/|www\.)\S+$/i.test(a.text);
        if (link) await this.plugin(id, "share", "shareUrl", "s", [a.text.startsWith("www.") ? `https://${a.text}` : a.text]);
        else await this.plugin(id, "share", "shareText", "s", [a.text]);
        return this.notice(link ? "link" : "text", link ? `Link opened on ${name}` : `Text sent to ${name}`);
      }
      case "choose-files": {
        const paths = await this.chooseFiles(name);
        return paths.length ? this.shareFiles(id, name, paths) : undefined;
      }
      case "share-files":
        return this.shareFiles(id, name, a.files.map((f) => f.path).filter(Boolean));
      case "cancel-transfer":
        return this.transfers?.cancel(a.id);

      case "dismiss":
        await this.ask(`${devicePath(id, "notifications")}/${a.notification}`, NOTIFICATION, "dismiss");
        return this.patch(id, (d) => ({ notifications: d.notifications.filter((n) => n.id !== a.notification) }));
      case "reply": {
        const from = device?.notifications.find((n) => n.id === a.notification)?.title;
        await this.ask(`${devicePath(id, "notifications")}/${a.notification}`, NOTIFICATION, "sendReply", "s", [a.text]);
        return this.notice("text", `Reply sent${from ? ` to ${from}` : ""}`);
      }

      case "media":
        if (a.command === "PlayPause" && device?.media) {
          this.patch(id, { media: { ...device.media, playing: !device.media.playing, position: now(device.media), positionAt: Date.now() } });
        }
        return this.plugin(id, "mprisremote", "sendAction", "s", [a.command]);
      case "media-seek":
        await set("mprisremote", "position", "i", a.position);
        return this.patch(id, (d) => ({ media: d.media && { ...d.media, position: a.position, positionAt: Date.now() } }));
      case "media-volume":
        await set("mprisremote", "volume", "i", a.volume);
        return this.patch(id, (d) => ({ media: d.media && { ...d.media, volume: a.volume } }));
      case "media-player":
        return set("mprisremote", "player", "s", a.player);
      case "sink-volume":
        await this.plugin(id, "remotesystemvolume", "sendVolume", "si", [a.sink, a.volume]);
        return this.patchSink(id, a.sink, { volume: a.volume });
      case "sink-mute":
        await this.plugin(id, "remotesystemvolume", "sendMuted", "sb", [a.sink, a.muted]);
        return this.patchSink(id, a.sink, { muted: a.muted });

      case "run-command":
        await this.plugin(id, "remotecommands", "triggerCommand", "s", [a.key]);
        return this.notice("command", `Ran “${device?.commands.find((c) => c.key === a.key)?.name ?? "command"}”`);

      case "mount": {
        if (this.mounting.has(id)) return;
        this.mounting.add(id);
        this.patch(id, (d) => ({ storage: { ...d.storage, mounting: true, error: null } }));
        const ok = await this.plugin(id, "sftp", "mountAndWait").catch(() => false);
        this.mounting.delete(id);
        if (ok) return this.patch(id, await this.readStorage(id));
        const reason = await this.plugin(id, "sftp", "getMountError").catch(() => "");
        return this.patch(id, { storage: { ...blankStorage(), error: reason || "The phone did not answer. Unlock it and try again." } });
      }
      case "open-path":
        if (!this.allowed(a.path)) throw new Error("That file is not from a connected device");
        return this.open(a.path);

      case "load-conversations":
        return this.loadConversations(id);
      case "load-thread": {
        const thread = this.threads.get(id)?.get(a.thread);
        if (!thread || thread.complete) return;
        return this.ask(devicePath(id), CONVERSATIONS, "requestConversation", "xii", [BigInt(a.thread), 0, PAGE]);
      }
      case "send-message":
        this.sending(id, a.thread, a.text);
        return this.ask(devicePath(id), CONVERSATIONS, "replyToConversation", "xsav", [BigInt(a.thread), a.text, []]);
      case "new-message":
        await this.ask(devicePath(id), CONVERSATIONS, "sendWithoutConversation", "avsav", [[new Variant("(s)", [a.address])], a.text, []]);
        return this.notice("text", `Message handed to ${name}`);

      case "set-feature":
        this.patch(id, (d) => ({ features: d.features.map((f) => (f.id === a.feature ? { ...f, enabled: a.enabled } : f)) }));
        await this.ask(devicePath(id), DEVICE, "setPluginEnabled", "sb", [a.feature, a.enabled]);
        return this.soon(`device ${id}`, () => this.refresh(id), 250);
      case "configure-feature":
        return spawn("kdeconnect-settings", ["--args", `${id}:${a.feature}`], { detached: true, stdio: "ignore" })
          .on("error", () => this.notice("warning", "KDE Connect's settings window is not installed"))
          .unref();

      case "pointer-move":
        return remote({ dx: new Variant("d", a.dx), dy: new Variant("d", a.dy) });
      case "pointer-scroll":
        return remote({ scroll: new Variant("b", true), dx: new Variant("d", a.dx), dy: new Variant("d", a.dy) });
      case "pointer-click":
        return remote({ [a.kind]: new Variant("b", true) });
      case "key": {
        const { key = "", special = 0, shift = false, ctrl = false, alt = false } = a.stroke;
        // Letters already arrive shifted, so shift only matters for special keys.
        const held = { shift: new Variant("b", special > 0 && shift), ctrl: new Variant("b", ctrl), alt: new Variant("b", alt) };
        return remote(special ? { specialKey: new Variant("i", special), ...held } : { key: new Variant("s", key), ...held });
      }

      case "set-name":
        await this.ask(ROOT, DAEMON, "setAnnouncedName", "s", [a.name]);
        // Newer versions drop some punctuation. Show what others will actually see.
        return this.setDaemon({ name: await this.ask(ROOT, DAEMON, "announcedName") });
      case "set-addresses":
        await this.bus.set(SERVICE, ROOT, DAEMON, "customDevices", "as", a.addresses);
        this.setDaemon({ addresses: a.addresses });
        return this.ask(ROOT, DAEMON, "forceOnNetworkChange");
    }
  }

  /**
   * KDE Connect before 23.04 has no call for this. Android puts text shared with it
   * straight onto its clipboard, so sharing the text does the same job there.
   */
  async sendClipboard(id) {
    try {
      await this.plugin(id, "clipboard", "sendClipboard");
    } catch (error) {
      if (!isMissing(error)) throw error;
      const text = await this.readClipboard();
      if (!text) throw new Error("there is no text on the clipboard");
      await this.plugin(id, "share", "shareText", "s", [text]);
    }
  }

  async shareFiles(id, name, paths) {
    for (const path of paths) {
      if ((await stat(path)).isDirectory()) throw new Error(`${basename(path)} is a folder. Compress it first`);
    }
    await this.plugin(id, "share", "shareUrls", "as", [paths.map((p) => pathToFileURL(p).href)]);
    // With no job server of our own there is no progress to show, so say something.
    if (!this.transfers?.active) this.notice("file", paths.length === 1 ? `Sending ${basename(paths[0])} to ${name}` : `Sending ${paths.length} files to ${name}`);
  }
}

/* ---------- Helpers ---------- */

const FAILED = {
  pair: "% could not be asked to pair",
  ring: "% did not get the ring",
  ping: "% did not get the ping",
  mount: "The storage of % did not open",
  "send-clipboard": "The clipboard did not reach %",
  "share-text": "That did not reach %",
  "share-files": "The files were not sent",
  "choose-files": "The files were not sent",
  "send-message": "The message was not sent",
  "new-message": "The message was not sent",
  reply: "The reply was not sent",
  "run-command": "The command did not run",
};

const battery = (charging, charge) => (charge >= 0 ? { charge: Math.min(100, charge), charging } : null);
const signal = (type, strength) => (type && type !== "Unknown" ? { type, strength } : null);
const now = (m) => Math.min(m.length, m.position + (m.playing ? Date.now() - m.positionAt : 0));

const sinks = (value) =>
  json(value, []).map((s) => ({ name: s.name, label: s.description || s.name, volume: s.volume, max: s.maxVolume || 100, muted: Boolean(s.muted) }));
const commands = (value) => Object.entries(json(value, {})).map(([key, c]) => ({ key, name: c.name, command: c.command }));

function fileURLToPathSafe(url) {
  try {
    return url.startsWith("file:") ? fileURLToPath(url) : url.startsWith("/") ? url : null;
  } catch {
    return null;
  }
}

const KIND = {
  image: [".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".avif", ".bmp"],
  video: [".mp4", ".mkv", ".webm", ".mov", ".3gp", ".avi"],
  audio: [".mp3", ".flac", ".ogg", ".opus", ".m4a", ".wav", ".aac"],
  document: [".pdf", ".txt", ".md", ".doc", ".docx", ".odt", ".xls", ".xlsx", ".ods", ".ppt", ".pptx", ".epub", ".csv"],
  archive: [".zip", ".tar", ".gz", ".7z", ".rar", ".xz", ".apk"],
};
const kindOf = (name) => Object.keys(KIND).find((k) => KIND[k].includes(extname(name).toLowerCase())) ?? "other";

const picturesFolder = () =>
  new Promise((done) => execFile("xdg-user-dir", ["PICTURES"], (_e, out) => done(out?.trim() || process.env.HOME)));

/** Runs an async job over a list, a few at a time. A phone over Wi-Fi is not a disk. */
async function pool(items, size, run) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await run(items[i]);
      }
    }),
  );
  return results;
}
