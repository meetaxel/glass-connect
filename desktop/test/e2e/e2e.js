import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Bus, Message } from "../../lib/bus.js";
import { KdeConnect } from "../../lib/kdeconnect.js";
import { Transfers } from "../../lib/transfers.js";

const work = process.argv[2];
const SERVICE = "org.kde.kdeconnect";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(what, test, ms = 20_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await test();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await wait(80);
  }
}

async function open(name) {
  const bus = new Bus(`unix:path=${work}/${name}/bus`);
  await until(`${name} on the bus`, () => bus.hasOwner(SERVICE));
  const transfers = new Transfers(bus);
  const kde = new KdeConnect({ bus, transfers, readClipboard: async () => `copied on ${name}` });
  const events = [];
  kde.on("event", (e) => events.push(e));
  kde.on("trouble", (e) => console.log("   trouble:", e.text ?? e.message));
  await kde.start();
  const self = await bus.call(SERVICE, "/modules/kdeconnect", "org.kde.kdeconnect.daemon", "selfId");
  return { name, bus, transfers, kde, events, self, only: () => [...kde.devices.values()][0], notices: () => events.filter((e) => e.type === "notice").map((e) => e.notice.text) };
}

let failed = 0;
async function check(what, run) {
  try {
    const detail = await run();
    console.log(`ok    ${what}${detail ? `  (${detail})` : ""}`);
  } catch (error) {
    failed++;
    console.log(`FAIL  ${what}\n      ${error.message.split("\n").slice(0, 6).join("\n      ")}`);
  }
}

const desk = await open("desk");
const pocket = await open("pocket");
console.log(`KDE Connect ${desk.kde.daemon.version}\n`);

await check("finds the other device on the network", async () => {
  // On a virtual cable with no latency, KDE Connect 25.04 can miss the other side's
  // identity during the TLS handshake until more data arrives. A pairing request,
  // withdrawn at once, is harmless and wakes it. Real Wi-Fi is never that fast.
  if (!(await until("discovery", () => desk.only(), 3000).catch(() => null))) {
    const them = (await until("the other side", () => pocket.only())).id;
    await pocket.kde.act({ type: "pair", device: them });
    await wait(500);
    await pocket.kde.act({ type: "reject-pair", device: them });
    console.log("      (nudged the link)");
  }
  const d = await until("discovery", () => desk.only()?.pair === "none" && desk.only());
  assert.equal(d.name, "pocket");
  assert.equal(d.pair, "none");
  assert.equal(d.reachable, true);
  return `${d.name}, ${d.kind}`;
});

await check("asks to pair, and the other side sees the same key", async () => {
  await desk.kde.act({ type: "pair", device: pocket.self });
  const mine = await until("requested", () => desk.only().pair === "requested" && desk.only().verificationKey && desk.only());
  const theirs = await until("incoming", () => pocket.only()?.pair === "incoming" && pocket.only());
  assert.match(mine.verificationKey, /^[0-9A-F]{8}$/);
  assert.equal(mine.verificationKey, theirs.verificationKey);
  return mine.verificationKey;
});

await check("pairs when the other side accepts", async () => {
  await pocket.kde.act({ type: "accept-pair", device: desk.self });
  await until("paired here", () => desk.only().pair === "paired");
  await until("paired there", () => pocket.only().pair === "paired");
  const d = await until("plugins", () => desk.only().features.filter((f) => f.active).length > 5 && desk.only());
  return `${d.features.filter((f) => f.active).length} of ${d.features.length} plugins running`;
});

await check("sends a ping", async () => {
  await desk.kde.act({ type: "ping", device: pocket.self });
  assert.ok(desk.notices().includes("Ping sent to pocket"), desk.notices().join(" | "));
});

await check("sends the clipboard without error", async () => {
  await desk.kde.act({ type: "send-clipboard", device: pocket.self });
  assert.ok(desk.notices().includes("Clipboard sent to pocket"), desk.notices().join(" | "));
});

const sum = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const big = join(work, "south coast.bin");
writeFileSync(big, randomBytes(180_000_000));

await check("sends a file with live progress", async () => {
  assert.ok(desk.transfers.active, "job server names were not free");
  const from = desk.events.length;
  await desk.kde.act({ type: "share-files", device: pocket.self, files: [{ name: "south coast.bin", path: big, size: 0 }] });
  const steps = () => desk.events.slice(from).filter((e) => e.type === "transfer").map((e) => e.transfer);
  const last = await until("transfer to finish", () => steps().find((t) => t.state !== "running"), 40_000);
  assert.equal(last.state, "done");
  assert.equal(last.name, "south coast.bin");
  assert.equal(last.direction, "send");
  assert.equal(last.device, pocket.self);
  const moving = steps().filter((t) => t.state === "running" && t.progress > 0 && t.progress < 1);
  assert.ok(moving.length > 0, `no progress in ${steps().length} updates`);
  return `${moving.length} progress updates, ${last.total} bytes`;
});

await check("the file arrives intact, and the receiver can open it", async () => {
  const got = await until("received", () => pocket.events.map((e) => e.transfer).find((t) => t?.direction === "receive" && t.state === "done" && t.path));
  await until("on disk", () => statSync(got.path, { throwIfNoEntry: false })?.size === 180_000_000);
  assert.equal(sum(got.path), sum(big));
  assert.ok(pocket.kde.allowed(got.path));
  assert.equal(pocket.kde.allowed("/etc/passwd"), false);
  return got.path.replace(work, "");
});

await check("cancels a transfer halfway", async () => {
  writeFileSync(join(work, "cancel me.bin"), randomBytes(260_000_000));
  const from = desk.events.length;
  await desk.kde.act({ type: "share-files", device: pocket.self, files: [{ name: "", path: join(work, "cancel me.bin"), size: 0 }] });
  const steps = () => desk.events.slice(from).filter((e) => e.type === "transfer").map((e) => e.transfer);
  const t = await until("start", () => steps().find((s) => s.name === "cancel me.bin"));
  await desk.kde.act({ type: "cancel-transfer", id: t.id });
  const last = await until("end", () => steps().find((s) => s.id === t.id && s.state !== "running"));
  assert.equal(last.state, "cancelled");
});

await check("other programs are refused by the job server", async () => {
  const other = new Bus(`unix:path=${work}/desk/bus`);
  await other.hasOwner(SERVICE);
  const error = await other.call("org.kde.kuiserver", "/JobViewServer", "org.freedesktop.DBus.Introspectable", "Introspect").then(() => null, (e) => e);
  other.close();
  assert.equal(error?.type, "org.freedesktop.DBus.Error.AccessDenied");
});

await check("lists and runs a command set up on the other device", async () => {
  const folder = join(work, "pocket/.config/kdeconnect", desk.self, "kdeconnect_runcommand");
  mkdirSync(folder, { recursive: true });
  const mark = join(work, "ran");
  writeFileSync(join(folder, "config"), `[General]\ncommands="@ByteArray({\\"k1\\":{\\"name\\":\\"Leave a mark\\",\\"command\\":\\"touch ${mark}\\"}})"\n`);
  // The daemon reads the list when its plugins load, so switch one off and on.
  for (const enabled of [false, true]) {
    await pocket.kde.act({ type: "set-feature", device: desk.self, feature: "kdeconnect_runcommand", enabled });
    await wait(700);
  }
  const d = await until("commands", () => desk.only().commands.length && desk.only());
  assert.deepEqual(d.commands[0], { key: "k1", name: "Leave a mark", command: `touch ${mark}` });
  await desk.kde.act({ type: "run-command", device: pocket.self, key: "k1" });
  await until("mark", () => readdirSync(work).includes("ran"));
});

await check("shows a notification from the other device, and dismisses it", async () => {
  // A stand-in notification service for "pocket", since no desktop is running there.
  const fake = new Bus(`unix:path=${work}/pocket/bus`);
  await fake.claim("org.freedesktop.Notifications");
  fake.raw.addMethodHandler((m) => {
    if (m.interface !== "org.freedesktop.Notifications") return false;
    fake.raw.send(m.member === "Notify" ? Message.newMethodReturn(m, "u", [7]) : Message.newMethodReturn(m, "as", [["body"]]));
    return true;
  });
  await pocket.kde.act({ type: "set-feature", device: desk.self, feature: "kdeconnect_sendnotifications", enabled: true });
  await wait(1500);
  const caller = new Bus(`unix:path=${work}/pocket/bus`);
  await caller.call("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify", "susssasa{sv}i", [
    "Post", 0, "", "Parcel at the door", "Left with Jonas", [], {}, -1,
  ]);
  const n = await until("notification", () => desk.only().notifications.find((x) => x.text.includes("Left with Jonas") || x.title.includes("Parcel")), 8000);
  await desk.kde.act({ type: "dismiss", device: pocket.self, notification: n.id });
  await until("gone", () => !desk.only().notifications.some((x) => x.id === n.id));
  fake.close();
  caller.close();
  return `${n.app}: ${n.title} / ${n.text}`;
});

await check("turns a plugin off and on again", async () => {
  const on = () => desk.only().features.find((f) => f.id === "kdeconnect_ping");
  await desk.kde.act({ type: "set-feature", device: pocket.self, feature: "kdeconnect_ping", enabled: false });
  await until("off", () => on().enabled === false && on().active === false);
  await desk.kde.act({ type: "set-feature", device: pocket.self, feature: "kdeconnect_ping", enabled: true });
  await until("on", () => on().enabled && on().active);
});

await check("renames this computer", async () => {
  await desk.kde.act({ type: "set-name", name: "desk, renamed" });
  const stored = desk.kde.daemon.name;
  assert.match(stored, /^desk,? renamed$/);
  const seen = () => pocket.only().name === stored;
  // The rename opens a fresh link, with the same race as at discovery.
  if (!(await until("seen", seen, 3000).catch(() => null))) await desk.kde.act({ type: "ping", device: pocket.self });
  await until("seen by the other side", seen, 12_000);
});

await check("keeps a list of extra addresses", async () => {
  await desk.kde.act({ type: "set-addresses", addresses: ["10.77.0.2"] });
  const stored = await desk.bus.get(SERVICE, "/modules/kdeconnect", "org.kde.kdeconnect.daemon", "customDevices");
  assert.deepEqual(stored, ["10.77.0.2"]);
});

await check("asks once for storage that will not open, and keeps the reason", async () => {
  // Desktop peers serve no files, so this fails the way a locked phone does.
  await desk.kde.act({ type: "mount", device: pocket.self });
  const d = await until("an answer", () => !desk.only().storage.mounting && (desk.only().storage.error || desk.only().storage.mounted) && desk.only(), 45_000);
  await wait(2500);
  assert.equal(desk.only().storage.mounting, false);
  assert.equal(desk.only().storage.error, d.storage.error, "a late signal wiped the reason");
  return d.storage.error ?? "mounted";
});

await check("explains a failure in words", async () => {
  await desk.kde.act({ type: "share-files", device: pocket.self, files: [{ name: "", path: work, size: 0 }] });
  assert.match(desk.notices().at(-1), /is a folder\. Compress it first/);
  return desk.notices().at(-1);
});

if (!process.env.KEEP) {
  await check("unpairs", async () => {
    await desk.kde.act({ type: "unpair", device: pocket.self });
    await until("gone here", () => desk.only()?.pair !== "paired");
    await until("gone there", () => pocket.only()?.pair !== "paired");
  });
}

console.log(failed ? `\n${failed} failed` : "\nAll good");
process.exit(failed ? 1 : 0);
