import deltaDay from "@/assets/wallpapers/delta-day.webp";
import deltaDayThumb from "@/assets/wallpapers/delta-day-thumb.webp";
import deltaDusk from "@/assets/wallpapers/delta-dusk.webp";
import deltaDuskThumb from "@/assets/wallpapers/delta-dusk-thumb.webp";
import dunes from "@/assets/wallpapers/dunes.webp";
import dunesThumb from "@/assets/wallpapers/dunes-thumb.webp";
import tulips from "@/assets/wallpapers/tulips.webp";
import tulipsThumb from "@/assets/wallpapers/tulips-thumb.webp";
import type { WallpaperChoice } from "./prefs";

type Tone = "light" | "dark";
type Picture = { name: string; full: Record<Tone, string>; thumb: Record<Tone, string> };

const same = (src: string) => ({ light: src, dark: src });

export const PICTURES: Record<Exclude<WallpaperChoice, "desktop">, Picture> = {
  delta: { name: "Delta", full: { light: deltaDay, dark: deltaDusk }, thumb: { light: deltaDayThumb, dark: deltaDuskThumb } },
  dunes: { name: "Dunes", full: same(dunes), thumb: same(dunesThumb) },
  tulips: { name: "Tulips", full: same(tulips), thumb: same(tulipsThumb) },
};

export function thumbFor(choice: WallpaperChoice, tone: Tone, desktop: string | null | undefined) {
  if (choice === "desktop") return desktop ?? PICTURES.delta.thumb[tone];
  return PICTURES[choice].thumb[tone];
}

/** "desktop" means the user's own wallpaper, which only the desktop app can read. */
export function wallpaperFor(choice: WallpaperChoice, tone: Tone, desktop: string | null | undefined) {
  if (choice === "desktop") return desktop ?? PICTURES.delta.full[tone];
  return PICTURES[choice].full[tone];
}
