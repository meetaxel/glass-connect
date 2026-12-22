import { useSyncExternalStore } from "react";
import { createDemoBackend } from "./demo";
import { createDesktopBackend } from "./desktop";
import type { Action, AppState, BackendEvent, Device } from "./types";

export const backend = createDesktopBackend() ?? createDemoBackend();

let state: AppState = {
  daemon: { status: "connecting", version: null, name: "", addresses: [] },
  desktop: null,
  devices: [],
  transfers: [],
  call: null,
  notice: null,
};

const listeners = new Set<() => void>();
let noticeId = 0;
let noticeTimer = 0;

function update(next: Partial<AppState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function receive(event: BackendEvent) {
  switch (event.type) {
    case "daemon":
      return update({ daemon: { ...state.daemon, ...event.daemon } });
    case "desktop":
      return update({ desktop: { ...(state.desktop as AppState["desktop"] & object), ...event.desktop } });
    case "device": {
      const known = state.devices.some((d) => d.id === event.device.id);
      return update({
        devices: known
          ? state.devices.map((d) => (d.id === event.device.id ? event.device : d))
          : [...state.devices, event.device],
      });
    }
    case "device-gone":
      return update({ devices: state.devices.filter((d) => d.id !== event.id) });
    case "transfer": {
      const known = state.transfers.some((t) => t.id === event.transfer.id);
      return update({
        transfers: known
          ? state.transfers.map((t) => (t.id === event.transfer.id ? event.transfer : t))
          : [event.transfer, ...state.transfers].slice(0, 40),
      });
    }
    case "call":
      return update({ call: event.call });
    case "notice": {
      const id = ++noticeId;
      clearTimeout(noticeTimer);
      noticeTimer = window.setTimeout(() => state.notice?.id === id && update({ notice: null }), 3600);
      return update({ notice: { ...event.notice, id } });
    }
  }
}

backend.start(receive);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The selector must return something already in the state, not a new object. */
export function useApp<T>(select: (state: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

export const act = (action: Action) => backend.act(action);

export const isActive = (device: Device, feature: string) =>
  device.reachable && device.features.some((f) => f.id === feature && f.active);
