import { EventEmitter } from "node:events";
import dbus from "dbus-next";

const { Message, MessageType, Variant } = dbus;

const PROPERTIES = "org.freedesktop.DBus.Properties";
const BUS = ["org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus"];

/** Strips D-Bus wrapping: variants become their value, 64 bit integers become numbers. */
export function plain(value) {
  if (value instanceof Variant) return plain(value.value);
  if (typeof value === "bigint") return Number(value);
  if (Buffer.isBuffer(value)) return value;
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  }
  return value;
}

/**
 * A thin layer over dbus-next. Every call states its own signature, because KDE
 * Connect overloads method names and proxies built from introspection guess wrong.
 */
export class Bus extends EventEmitter {
  constructor(address) {
    super();
    this.raw = dbus.sessionBus(address ? { busAddress: address } : {});
    this.raw.on("error", (error) => this.emit("lost", error));
    this.raw.on("message", (m) => {
      if (m.type !== MessageType.SIGNAL) return;
      this.emit("signal", {
        sender: m.sender,
        path: m.path,
        interface: m.interface,
        member: m.member,
        body: m.body.map(plain),
      });
    });
  }

  async call(service, path, iface, member, signature = "", body = []) {
    const reply = await this.raw.call(
      new Message({ destination: service, path, interface: iface, member, signature, body }),
    );
    return plain(reply.body[0]);
  }

  get(service, path, iface, name) {
    return this.call(service, path, PROPERTIES, "Get", "ss", [iface, name]);
  }

  getAll(service, path, iface) {
    return this.call(service, path, PROPERTIES, "GetAll", "s", [iface]);
  }

  set(service, path, iface, name, signature, value) {
    return this.call(service, path, PROPERTIES, "Set", "ssv", [iface, name, new Variant(signature, value)]);
  }

  /** Asks the bus to deliver signals that match. They arrive as "signal" events. */
  watch(rule) {
    return this.call(...BUS, "AddMatch", "s", [rule]);
  }

  hasOwner(name) {
    return this.call(...BUS, "NameHasOwner", "s", [name]);
  }

  owner(name) {
    return this.call(...BUS, "GetNameOwner", "s", [name]).catch(() => null);
  }

  /** True if D-Bus knows how to start this service on demand. */
  async canStart(name) {
    return (await this.call(...BUS, "ListActivatableNames")).includes(name);
  }

  startService(name) {
    return this.call(...BUS, "StartServiceByName", "su", [name, 0]);
  }

  /** Takes a name only if it is free. Returns whether we got it. */
  async claim(name) {
    const DO_NOT_QUEUE = 4;
    const reply = await this.raw.requestName(name, DO_NOT_QUEUE);
    return reply === 1 || reply === 4;
  }

  close() {
    this.raw.disconnect();
  }
}

export { Message, Variant };
