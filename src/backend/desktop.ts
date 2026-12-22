import type { Action, Backend, BackendEvent, FileEntry } from "./types";

/** What desktop/preload.cjs exposes. Present only inside the Electron app. */
interface Bridge {
  onEvent(listener: (event: BackendEvent) => void): void;
  act(action: Action): void;
  list(device: string, path: string): Promise<FileEntry[]>;
  clipboard(): Promise<string | null>;
  pathOf(file: File): string;
}

declare global {
  interface Window {
    glassConnect?: Bridge;
  }
}

export function createDesktopBackend(): Backend | null {
  const bridge = typeof window === "undefined" ? undefined : window.glassConnect;
  if (!bridge) return null;
  return {
    kind: "desktop",
    start: (emit) => bridge.onEvent(emit),
    act: (action) => bridge.act(action),
    list: (device, path) => bridge.list(device, path),
    clipboard: () => bridge.clipboard(),
  };
}

/** Real path of a dropped file. Browsers keep this private; Electron does not. */
export const pathOf = (file: File) => window.glassConnect?.pathOf(file) ?? "";
