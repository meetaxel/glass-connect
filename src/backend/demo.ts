import { isLink } from "@/lib/format";
import { demoDevices, message, PLACES, ROLL, ROOT, TRACKS, TREE } from "./demo-data";
import type { Action, Backend, BackendEvent, Conversation, Device, Transfer } from "./types";

/**
 * Simulated devices for the browser preview. Everything on screen responds, but
 * nothing leaves the page.
 */
export function createDemoBackend(): Backend {
  let emit: (event: BackendEvent) => void = () => undefined;
  const devices = new Map(demoDevices().map((d) => [d.id, d]));
  const transfers = new Map<string, { transfer: Transfer; timer: number }>();
  let serial = 0;
  let track = 0;

  const later = (ms: number, run: () => void) => window.setTimeout(run, ms);
  const notice = (icon: Extract<BackendEvent, { type: "notice" }>["notice"]["icon"], text: string) =>
    emit({ type: "notice", notice: { icon, text } });

  const patch = (id: string, change: Partial<Device> | ((d: Device) => Partial<Device>)) => {
    const device = devices.get(id);
    if (!device) return;
    const next = { ...device, ...(typeof change === "function" ? change(device) : change) };
    devices.set(id, next);
    emit({ type: "device", device: next });
  };

  const patchThread = (id: string, thread: string, change: (c: Conversation) => Partial<Conversation>) =>
    patch(id, (d) => ({
      conversations: (d.conversations ?? []).map((c) => (c.id === thread ? { ...c, ...change(c) } : c)),
    }));

  const patchMedia = (id: string, change: Partial<NonNullable<Device["media"]>>) =>
    patch(id, (d) => ({ media: d.media && { ...d.media, ...change } }));

  const position = (d: Device) =>
    d.media ? Math.min(d.media.length, d.media.position + (d.media.playing ? Date.now() - d.media.positionAt : 0)) : 0;

  function run(options: Pick<Transfer, "device" | "deviceName" | "name" | "direction" | "total">, done?: () => void) {
    const id = `t${++serial}`;
    const started = Date.now();
    // 34 MB/s, but never so quick that you cannot see it happen.
    const duration = Math.min(9000, Math.max(1700, (options.total / 34e6) * 1000));
    const transfer: Transfer = {
      ...options,
      id,
      state: "running",
      progress: 0,
      speed: options.total / (duration / 1000),
      started,
      path: null,
      cancellable: true,
    };
    const step = () => {
      const entry = transfers.get(id);
      if (!entry) return;
      const progress = Math.min(1, (Date.now() - started) / duration);
      entry.transfer = {
        ...entry.transfer,
        progress,
        state: progress === 1 ? "done" : "running",
        cancellable: progress < 1,
      };
      emit({ type: "transfer", transfer: entry.transfer });
      if (progress === 1) {
        clearInterval(entry.timer);
        done?.();
      }
    };
    transfers.set(id, { transfer, timer: window.setInterval(step, 90) });
    emit({ type: "transfer", transfer });
  }

  const receiveMessage = (id: string, thread: string, text: string) => {
    patchThread(id, thread, (c) => ({ messages: [...c.messages, message(false, text, Date.now())], unread: true }));
    patch(id, (d) => ({
      notifications: [
        {
          id: `n${++serial}x`,
          app: "Messages",
          title: d.conversations?.find((c) => c.id === thread)?.people[0].name ?? thread,
          text,
          icon: null,
          time: Date.now(),
          dismissable: true,
          replyable: true,
        },
        ...d.notifications,
      ],
    }));
  };

  const REPLIES = ["Perfect, thank you!", "That's the one", "See you at four then", "Bring wood for the stove if you pass a shop"];
  let reply = 0;

  const send = (id: string, thread: string, text: string) => {
    const sent = { ...message(true, text, Date.now()), status: "sending" as const };
    patchThread(id, thread, (c) => ({ messages: [...c.messages, sent], unread: false }));
    later(700, () =>
      patchThread(id, thread, (c) => ({
        messages: c.messages.map((m) => (m.id === sent.id ? { ...m, status: "sent" as const } : m)),
      })),
    );
    if (thread === "maya") later(3600, () => receiveMessage(id, thread, REPLIES[reply++ % REPLIES.length]));
  };

  function act(action: Action) {
    const device = "device" in action ? devices.get(action.device) : undefined;
    const name = device?.name ?? "";
    switch (action.type) {
      case "search":
        return;
      case "pair":
        patch(action.device, { pair: "requested", verificationKey: "A41F9C02" });
        return void later(4200, () => {
          if (devices.get(action.device)?.pair !== "requested") return;
          const model = demoDevices()[0];
          patch(action.device, {
            pair: "paired",
            battery: { charge: 37, charging: false },
            signal: { type: "LTE", strength: 2 },
            features: model.features,
            conversations: [],
          });
          notice("check", `Paired with ${name}`);
        });
      case "accept-pair":
        patch(action.device, { pair: "paired" });
        return notice("check", `Paired with ${name}`);
      case "reject-pair":
        return patch(action.device, { pair: "none", verificationKey: null });
      case "unpair":
        return patch(action.device, {
          pair: "none",
          verificationKey: null,
          battery: null,
          signal: null,
          notifications: [],
          media: null,
          conversations: null,
        });
      case "ring":
        patch(action.device, { ringing: true });
        return void later(5200, () => patch(action.device, { ringing: false }));
      case "ping":
        return notice("ping", `Ping sent to ${name}`);
      case "lock":
        patch(action.device, { locked: action.locked });
        return notice("lock", action.locked ? `${name} is locked` : `${name} is unlocked`);
      case "take-photo":
        notice("photo", `Camera is open on ${name}`);
        return void later(2600, () =>
          run(
            { device: action.device, deviceName: name, name: "photo.jpg", direction: "receive", total: 4_200_000 },
            () => notice("photo", "Photo saved to Pictures"),
          ),
        );
      case "send-clipboard":
        return notice("clipboard", `Clipboard sent to ${name}`);
      case "share-text":
        return notice(
          isLink(action.text) ? "link" : "text",
          isLink(action.text) ? `Link opened on ${name}` : `Text sent to ${name}`,
        );
      case "share-files":
        return action.files.forEach((f) =>
          run({ device: action.device, deviceName: name, name: f.name, direction: "send", total: Math.max(1, f.size) }),
        );
      case "choose-files": {
        const input = document.createElement("input");
        input.type = "file";
        input.multiple = true;
        input.onchange = () =>
          act({
            type: "share-files",
            device: action.device,
            files: [...(input.files ?? [])].map((f) => ({ name: f.name, path: "", size: f.size })),
          });
        return input.click();
      }
      case "cancel-transfer": {
        const entry = transfers.get(action.id);
        if (!entry) return;
        clearInterval(entry.timer);
        transfers.delete(action.id);
        return emit({ type: "transfer", transfer: { ...entry.transfer, state: "cancelled", cancellable: false } });
      }
      case "dismiss":
        return patch(action.device, (d) => ({
          notifications: d.notifications.filter((n) => n.id !== action.notification),
        }));
      case "reply": {
        const from = device?.notifications.find((n) => n.id === action.notification)?.title;
        const thread = device?.conversations?.find((c) => c.people[0].name === from);
        act({ type: "dismiss", device: action.device, notification: action.notification });
        if (thread) send(action.device, thread.id, action.text);
        return notice("text", `Reply sent to ${from}`);
      }
      case "media": {
        if (!device?.media) return;
        if (action.command === "PlayPause") {
          return patchMedia(action.device, {
            playing: !device.media.playing,
            position: position(device),
            positionAt: Date.now(),
          });
        }
        track = (track + (action.command === "Next" ? 1 : TRACKS.length - 1)) % TRACKS.length;
        return patchMedia(action.device, { ...TRACKS[track], position: 0, positionAt: Date.now(), playing: true });
      }
      case "media-seek":
        return patchMedia(action.device, { position: action.position, positionAt: Date.now() });
      case "media-volume":
        return patchMedia(action.device, { volume: action.volume });
      case "media-player":
        return patchMedia(action.device, { player: action.player });
      case "sink-volume":
        return patch(action.device, (d) => ({
          sinks: d.sinks.map((s) => (s.name === action.sink ? { ...s, volume: action.volume, muted: false } : s)),
        }));
      case "sink-mute":
        return patch(action.device, (d) => ({
          sinks: d.sinks.map((s) => (s.name === action.sink ? { ...s, muted: action.muted } : s)),
        }));
      case "run-command":
        return notice("command", `Ran “${device?.commands.find((c) => c.key === action.key)?.name}”`);
      case "mount":
        patch(action.device, (d) => ({ storage: { ...d.storage, mounting: true, error: null } }));
        return void later(650, () =>
          patch(action.device, { storage: { mounted: true, mounting: false, error: null, places: PLACES } }),
        );
      case "open-path":
        return notice("file", "The desktop app opens this in your file manager");
      case "load-thread":
        return patchThread(action.device, action.thread, () => ({ unread: false }));
      case "send-message":
        return send(action.device, action.thread, action.text);
      case "new-message": {
        const known = device?.conversations?.find((c) =>
          c.people.some((p) => p.address === action.address || p.name === action.address),
        );
        if (known) return send(action.device, known.id, action.text);
        return patch(action.device, (d) => ({
          conversations: [
            {
              id: `c${++serial}`,
              people: [{ name: action.address, address: action.address, photo: null }],
              unread: false,
              complete: true,
              messages: [message(true, action.text, Date.now())],
            },
            ...(d.conversations ?? []),
          ],
        }));
      }
      case "set-feature":
        return patch(action.device, (d) => ({
          features: d.features.map((f) =>
            f.id === action.feature ? { ...f, enabled: action.enabled, active: action.enabled && d.reachable } : f,
          ),
        }));
      case "configure-feature":
        return notice("file", "The desktop app opens KDE Connect's own settings for this");
      case "set-name":
        return emit({ type: "daemon", daemon: { name: action.name } });
      case "set-addresses":
        return emit({ type: "daemon", daemon: { addresses: action.addresses } });
      case "simulate":
        return simulate(action.what);
    }
  }

  function simulate(what: "call" | "pair" | "message") {
    if (what === "message") return receiveMessage("pixel", "maya", "Also, the northern lights forecast looks good tonight");
    if (what === "pair") {
      if (devices.get("nearby")?.pair === "paired") act({ type: "unpair", device: "nearby" });
      return patch("nearby", { pair: "incoming", verificationKey: "A41F9C02" });
    }
    emit({ type: "call", call: { device: "pixel", deviceName: "Pixel 9 Pro", who: "Jonas Berg", state: "ringing" } });
    later(7000, () => emit({ type: "call", call: null }));
  }

  return {
    kind: "demo",
    start(listener) {
      emit = listener;
      emit({ type: "daemon", daemon: { status: "running", version: null, name: "aurora-desktop" } });
      devices.forEach((device) => emit({ type: "device", device }));
      // Move on to the next track when one runs out.
      window.setInterval(() => {
        devices.forEach((d) => {
          if (d.media?.playing && position(d) >= d.media.length) act({ type: "media", device: d.id, command: "Next" });
        });
      }, 1000);
    },
    act,
    list: (_device, path) =>
      new Promise((resolve) => later(160, () => resolve(TREE[path.replace(ROOT, "")] ?? []))),
    clipboard: async () => "https://kdeconnect.kde.org",
  };
}

export { ROLL };
