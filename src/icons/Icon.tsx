import type { ReactNode } from "react";
import type { DeviceKind, FileEntry } from "@/backend/types";
import { cn } from "@/utils/cn";
import { GLYPHS, type GlyphName } from "./glyphs";

export type { GlyphName };

export function Icon({ name, size = 18, className }: { name: GlyphName; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 56 56" width={size} height={size} fill="currentColor" className={cn("shrink-0", className)} aria-hidden>
      <path d={GLYPHS[name]} />
    </svg>
  );
}

/**
 * Device glyphs, drawn to sit with the rest of the set: a solid body with the
 * screen knocked out, on the same 56 unit grid. Even-odd fill does the knocking.
 */
const DEVICES: Record<DeviceKind, string> = {
  phone:
    "M23.5 4h9a5.5 5.5 0 0 1 5.5 5.5v37A5.5 5.5 0 0 1 32.5 52h-9A5.5 5.5 0 0 1 18 46.5v-37A5.5 5.5 0 0 1 23.5 4z" +
    "M24.4 9.2h7.2a3.2 3.2 0 0 1 3.2 3.2v31.2a3.2 3.2 0 0 1-3.2 3.2h-7.2a3.2 3.2 0 0 1-3.2-3.2V12.4a3.2 3.2 0 0 1 3.2-3.2z" +
    "M25.45 6.6h5.1a.85.85 0 0 1 0 1.7h-5.1a.85.85 0 0 1 0-1.7z" +
    "M25.45 48.7h5.1a.85.85 0 0 1 0 1.7h-5.1a.85.85 0 0 1 0-1.7z",
  tablet:
    "M17 6h22a5 5 0 0 1 5 5v34a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5V11a5 5 0 0 1 5-5z" +
    "M18.8 11.5h18.4a3 3 0 0 1 3 3v27a3 3 0 0 1-3 3H18.8a3 3 0 0 1-3-3v-27a3 3 0 0 1 3-3z" +
    "M28 7.7a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2z",
  laptop:
    "M13.5 10h29a3.5 3.5 0 0 1 3.5 3.5v20a3.5 3.5 0 0 1-3.5 3.5h-29A3.5 3.5 0 0 1 10 33.5v-20A3.5 3.5 0 0 1 13.5 10z" +
    "M15.4 13.2h25.2a2.2 2.2 0 0 1 2.2 2.2v15.4a2.2 2.2 0 0 1-2.2 2.2H15.4a2.2 2.2 0 0 1-2.2-2.2V15.4a2.2 2.2 0 0 1 2.2-2.2z" +
    "M5 40h46l1.6 4.8A2.6 2.6 0 0 1 50.1 48H5.9a2.6 2.6 0 0 1-2.5-3.2L5 40z" +
    "M25.2 40h5.6a.9.9 0 0 1 0 1.8h-5.6a.9.9 0 0 1 0-1.8z",
  desktop:
    "M9.5 10h37a3.5 3.5 0 0 1 3.5 3.5v22a3.5 3.5 0 0 1-3.5 3.5h-37A3.5 3.5 0 0 1 6 35.5v-22A3.5 3.5 0 0 1 9.5 10z" +
    "M11.6 13.4h32.8a2.2 2.2 0 0 1 2.2 2.2v17a2.2 2.2 0 0 1-2.2 2.2H11.6a2.2 2.2 0 0 1-2.2-2.2v-17a2.2 2.2 0 0 1 2.2-2.2z" +
    "M25.2 39h5.6v6.5h-5.6z" +
    "M17.6 45.5h20.8a1.6 1.6 0 0 1 0 3.2H17.6a1.6 1.6 0 0 1 0-3.2z",
  tv:
    "M7.5 12h41a3.5 3.5 0 0 1 3.5 3.5v20a3.5 3.5 0 0 1-3.5 3.5h-41A3.5 3.5 0 0 1 4 35.5v-20A3.5 3.5 0 0 1 7.5 12z" +
    "M9.7 15.4h36.6a2.2 2.2 0 0 1 2.2 2.2v14.8a2.2 2.2 0 0 1-2.2 2.2H9.7a2.2 2.2 0 0 1-2.2-2.2V17.6a2.2 2.2 0 0 1 2.2-2.2z" +
    "M24.4 39h7.2v5h-7.2z" +
    "M18.5 44h19a1.5 1.5 0 0 1 0 3h-19a1.5 1.5 0 0 1 0-3z",
};

export function DeviceIcon({ kind, size = 18, className }: { kind: DeviceKind; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 56 56" width={size} height={size} fill="currentColor" fillRule="evenodd" className={cn("shrink-0", className)} aria-hidden>
      <path d={DEVICES[kind]} />
    </svg>
  );
}

/** The battery shows its number inside itself, so one mark does both jobs. */
export function Battery({ charge, charging }: { charge: number; charging: boolean }) {
  const fill = charging ? "var(--good)" : charge <= 20 ? "var(--warn)" : "rgb(var(--ink) / 0.82)";
  const inverted = !charging && charge > 20;
  return (
    <span
      role="img"
      aria-label={`Battery ${charge}%${charging ? ", charging" : ""}`}
      className="relative inline-flex shrink-0 items-center"
    >
      <span
        className="relative grid h-[14px] w-[27px] place-items-center overflow-hidden rounded-[4.5px]"
        style={{ background: "rgb(var(--ink) / 0.4)" }}
      >
        <span className="absolute inset-y-0 left-0" style={{ width: `${charge}%`, background: fill }} />
        <span
          className="relative text-[10px] leading-none font-bold tracking-tight tabular-nums"
          style={{ color: inverted ? "var(--battery-text, #fff)" : "#fff" }}
        >
          {charge}
        </span>
      </span>
      <span className="ml-[1px] h-[5px] w-[1.75px] rounded-r-full" style={{ background: "rgb(var(--ink) / 0.4)" }} />
    </span>
  );
}

export function SignalBars({ strength }: { strength: number }) {
  return (
    <svg viewBox="0 0 18 12" width="18" height="12" fill="currentColor" role="img" aria-label={`Signal ${Math.max(0, strength)} of 4`}>
      {[4.5, 7, 9.5, 12].map((h, i) => (
        <rect key={h} x={i * 4.8} y={12 - h} width="3.3" height={h} rx="1.1" opacity={i < strength ? 1 : 0.35} />
      ))}
    </svg>
  );
}

const APPS: Record<string, { from: string; to: string; glyph: GlyphName }> = {
  Messages: { from: "#62f07c", to: "#12b83a", glyph: "chat_bubble_fill" },
  Maps: { from: "#5cc7ff", to: "#1478e6", glyph: "location_fill" },
  Photos: { from: "#ffb648", to: "#f2542d", glyph: "photo_fill" },
  Terminal: { from: "#4b545b", to: "#171c20", glyph: "chevron_left_slash_chevron_right" },
};

/** The app's own icon when the phone sent one, otherwise a plain tile. */
export function AppIcon({ app, src, size = 36 }: { app: string; src: string | null; size?: number }) {
  const style = { width: size, height: size, borderRadius: size * 0.29 };
  if (src) return <img src={src} alt="" className="shrink-0 object-cover" style={style} />;
  const known = APPS[app];
  return (
    <span
      className="grid shrink-0 place-items-center text-white shadow-[inset_0_0.5px_0.5px_rgb(255_255_255/0.5),0_1px_3px_rgb(0_20_30/0.25)] [corner-shape:superellipse(1.4)]"
      style={{
        ...style,
        background: known
          ? `linear-gradient(${known.from}, ${known.to})`
          : `linear-gradient(hsl(${hue(app)} 32% 58%), hsl(${hue(app)} 38% 40%))`,
      }}
      aria-hidden
    >
      {known ? <Icon name={known.glyph} size={size * 0.58} /> : <b style={{ fontSize: size * 0.46 }}>{app[0]?.toUpperCase()}</b>}
    </span>
  );
}

export function hue(text: string) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function FolderIcon({ size = 64 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 52" width={size} height={(size * 52) / 64} aria-hidden>
      <defs>
        <linearGradient id="folder-back" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#4fa9ee" />
          <stop offset="1" stopColor="#2f86d6" />
        </linearGradient>
        <linearGradient id="folder-front" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#8fd0ff" />
          <stop offset="1" stopColor="#4ba4f0" />
        </linearGradient>
      </defs>
      <path
        fill="url(#folder-back)"
        d="M2 9.5C2 5.4 4.6 3 8.4 3h12.2c2 0 3.4.6 4.8 1.9l1.9 1.7c1 .9 1.9 1.3 3.4 1.3h24.9C59.4 7.900 62 10.300 62 14.100V24H2z"
      />
      <path
        fill="url(#folder-front)"
        d="M2 19.200c0-3.600 2.400-6 6.200-6h47.600c3.800 0 6.200 2.400 6.200 6v22.200c0 4.200-2.600 6.600-6.800 6.600H8.800C4.600 48 2 45.600 2 41.400z"
      />
      <path d="M3 19.200c0-3 2-5.200 5.400-5.200h47.200c3.400 0 5.400 2.200 5.400 5.200" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth=".9" />
    </svg>
  );
}

const FILE_GLYPH: Partial<Record<FileEntry["kind"], GlyphName>> = {
  video: "film_fill",
  audio: "music_note_2",
  image: "photo_fill",
  archive: "archivebox_fill",
};

export function PageIcon({ entry, size = 48 }: { entry: Pick<FileEntry, "name" | "kind">; size?: number }) {
  const ext = entry.name.includes(".") ? entry.name.split(".").pop()!.slice(0, 4).toUpperCase() : "";
  const glyph = FILE_GLYPH[entry.kind];
  return (
    <svg viewBox="0 0 48 60" width={size} height={(size * 60) / 48} aria-hidden className="drop-shadow-[0_2px_4px_rgb(0_20_30/0.22)]">
      <defs>
        <linearGradient id="page" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#e9eef1" />
        </linearGradient>
      </defs>
      <path fill="url(#page)" d="M4 8.500C4 4.800 6.300 2.500 10 2.500h17.500L44 19v32.500c0 3.700-2.300 6-6 6H10c-3.700 0-6-2.300-6-6z" />
      <path fill="#cbd6dc" d="M27.500 2.500 44 19H31.700c-2.700 0-4.200-1.500-4.200-4.200z" />
      {glyph ? (
        <svg x="12" y="23" width="24" height="24" viewBox="0 0 56 56" fill="#6d7f89">
          <path d={GLYPHS[glyph]} />
        </svg>
      ) : (
        <text x="24" y="44" textAnchor="middle" fontSize="11" fontWeight="700" fill="#6d7f89" fontFamily="Inter Variable, sans-serif">
          {ext}
        </text>
      )}
    </svg>
  );
}

export function Avatar({ name, photo, size = 40 }: { name: string; photo: string | null; size?: number }) {
  if (photo) return <img src={photo} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  const letters = name
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w))
    .map((w) => w[0].toUpperCase());
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4, background: "linear-gradient(#a3b2bb, #74858f)" }}
      aria-hidden
    >
      {letters.length ? letters[0] + (letters.length > 1 ? letters[letters.length - 1] : "") : <Icon name="person_fill" size={size * 0.55} />}
    </span>
  );
}

export function Ring({ progress, size = 26, children }: { progress: number | null; size?: number; children?: ReactNode }) {
  const r = 10.500;
  const length = 2 * Math.PI * r;
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" className={cn("absolute inset-0 -rotate-90", progress === null && "spin")} aria-hidden>
        <circle cx="12" cy="12" r={r} fill="none" stroke="rgb(var(--ink) / 0.18)" strokeWidth="2.600" />
        <circle
          cx="12"
          cy="12"
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.600"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - (progress ?? 0.25))}
          style={{ transition: "stroke-dashoffset 0.12s linear" }}
        />
      </svg>
      {children}
    </span>
  );
}
