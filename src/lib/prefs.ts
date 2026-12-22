import { useSyncExternalStore } from "react";

export type ToneChoice = "auto" | "light" | "dark";
export type WallpaperChoice = "desktop" | "delta" | "dunes" | "tulips";

export interface Prefs {
  tone: ToneChoice;
  /** 0 is clear glass, 1 is tinted. */
  tint: number;
  wallpaper: WallpaperChoice;
}

const KEY = "glass-connect";
const DEFAULTS: Prefs = { tone: "auto", tint: 0.5, wallpaper: "desktop" };

function read(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

let prefs = read();
const listeners = new Set<() => void>();

export function setPrefs(next: Partial<Prefs>) {
  prefs = { ...prefs, ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Private windows may refuse storage. The choice still holds for this session.
  }
  listeners.forEach((l) => l());
}

export function usePrefs() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => prefs,
  );
}

const night = window.matchMedia("(prefers-color-scheme: dark)");

export function useTone(): "light" | "dark" {
  const { tone } = usePrefs();
  const system = useSyncExternalStore(
    (l) => {
      night.addEventListener("change", l);
      return () => night.removeEventListener("change", l);
    },
    () => (night.matches ? "dark" : "light"),
  );
  return tone === "auto" ? system : tone;
}

export function useMedia(query: string) {
  return useSyncExternalStore(
    (l) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", l);
      return () => media.removeEventListener("change", l);
    },
    () => window.matchMedia(query).matches,
  );
}
