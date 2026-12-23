import { useId, type ReactNode } from "react";
import type { DeviceKind } from "@/backend/types";
import { cn } from "@/utils/cn";

/**
 * Small portraits of real hardware, drawn for this app on a 64 unit grid: a metal
 * body, a black bezel and a lit screen. Each device keeps its own wallpaper, so two
 * phones are still easy to tell apart.
 */

interface Screen {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

const SCREENS: Record<DeviceKind, Screen> = {
  phone: { x: 20.6, y: 5.6, w: 22.8, h: 52.8, r: 6.3 },
  tablet: { x: 13.6, y: 7.6, w: 36.8, h: 48.8, r: 3.4 },
  laptop: { x: 12, y: 13.4, w: 40, h: 27.1, r: 1.4 },
  desktop: { x: 6.6, y: 10.6, w: 50.8, h: 28.4, r: 1.4 },
  tv: { x: 5.2, y: 13.2, w: 53.6, h: 34.2, r: 1.4 },
};

const WALLPAPERS = [
  { sky: ["#0a2a55", "#1aa0ae"], wave: ["#ffd27a", "#f0743f"] },
  { sky: ["#241766", "#8a4bd8"], wave: ["#ffa17a", "#ff4f8b"] },
  { sky: ["#061d2c", "#117267"], wave: ["#c4f56a", "#2cc4a2"] },
  { sky: ["#10255a", "#3577f5"], wave: ["#b4eeff", "#56a3ff"] },
];

const pick = (seed: string) => WALLPAPERS[[...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % WALLPAPERS.length];

const BEZEL = "#05070a";

interface Props {
  kind: DeviceKind;
  size?: number;
  /** Anything stable about the device, to choose its wallpaper. */
  seed?: string;
  /** A picture for the screen instead, such as this computer's real wallpaper. */
  image?: string;
  /** Out of reach: the screen is off and the colour drains away. */
  off?: boolean;
  className?: string;
}

export function DeviceArt({ kind, size = 44, seed = "", image, off, className }: Props) {
  const id = useId().replace(/[^\w-]/g, "");
  const url = (name: string) => `url(#${id}${name})`;
  const s = SCREENS[kind];
  const paint = pick(seed);
  const { x, y, w, h } = s;
  const px = (f: number) => x + w * f;
  const py = (f: number) => y + h * f;

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={cn("shrink-0 overflow-visible drop-shadow-[0_2px_3px_rgb(0_16_26/0.3)]", off && "saturate-0", className)}
      aria-hidden
    >
      <defs>
        {/* Brushed metal: two bands of light across the frame. */}
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fbfcfd" />
          <stop offset="0.34" stopColor="#9aa4ad" />
          <stop offset="0.6" stopColor="#e6ebee" />
          <stop offset="1" stopColor="#77818a" />
        </linearGradient>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f6f8f9" />
          <stop offset="0.5" stopColor="#c3cbd1" />
          <stop offset="1" stopColor="#838c94" />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0.15" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor={off ? "#1c2329" : paint.sky[0]} />
          <stop offset="1" stopColor={off ? "#39444d" : paint.sky[1]} />
        </linearGradient>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={paint.wave[0]} />
          <stop offset="1" stopColor={paint.wave[1]} />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <rect x={x} y={y} width={w} height={h} rx={s.r} />
        </clipPath>
      </defs>

      {BODY[kind](url("m"), url("a"))}

      <g clipPath={url("c")}>
        {image ? (
          <image href={image} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid slice" />
        ) : (
          <>
            <rect x={x} y={y} width={w} height={h} fill={url("s")} />
            {!off && (
              <>
                <path
                  d={`M${x} ${py(0.66)}C${px(0.3)} ${py(0.4)} ${px(0.56)} ${py(0.88)} ${px(1)} ${py(0.5)}V${py(1)}H${x}Z`}
                  fill={url("w")}
                />
                <path
                  d={`M${x} ${py(0.86)}C${px(0.34)} ${py(0.64)} ${px(0.66)} ${py(1.02)} ${px(1)} ${py(0.74)}V${py(1)}H${x}Z`}
                  fill="#fff"
                  opacity="0.3"
                />
              </>
            )}
          </>
        )}
        {/* A reflection across the top left of the glass. */}
        <path d={`M${x} ${y}H${px(0.66)}L${x} ${py(0.7)}Z`} fill="#fff" opacity={off ? 0.07 : 0.11} />
      </g>

      {DETAILS[kind](url("a"), !!off)}
    </svg>
  );
}

type Paint = (metal: string, alu: string) => ReactNode;

const BODY: Record<DeviceKind, Paint> = {
  phone: (metal) => (
    <>
      <path d="M16.9 17.5h1.6v5h-1.6zM16.9 25h1.6v8.4h-1.6zM45.5 21.5h1.6v10.4h-1.6z" fill="#8b949c" />
      <rect x="18" y="3" width="28" height="58" rx="8.8" fill={metal} />
      <rect x="19.2" y="4.2" width="25.6" height="55.6" rx="7.7" fill={BEZEL} />
    </>
  ),
  tablet: (metal) => (
    <>
      <rect x="10" y="4" width="44" height="56" rx="6.8" fill={metal} />
      <rect x="11.2" y="5.2" width="41.6" height="53.6" rx="5.7" fill={BEZEL} />
    </>
  ),
  laptop: (metal) => (
    <>
      <rect x="9.4" y="10.8" width="45.2" height="32" rx="3.8" fill={metal} />
      <rect x="10.4" y="11.8" width="43.2" height="30.2" rx="2.9" fill={BEZEL} />
    </>
  ),
  desktop: (_, alu) => (
    <>
      <path d="M27 45h10l2.2 10H24.800z" fill="#9ba4ac" />
      <rect x="18" y="53.8" width="28" height="3.4" rx="1.7" fill={alu} />
      <rect x="4" y="8" width="56" height="40" rx="4" fill={alu} />
      <rect x="5.2" y="9.2" width="53.6" height="31.2" rx="2.7" fill={BEZEL} />
    </>
  ),
  tv: (metal) => (
    <>
      <path d="M18 48.500 13.500 55M46 48.500 50.500 55" stroke="#848e96" strokeWidth="2.400" strokeLinecap="round" />
      <rect x="3" y="11" width="58" height="38.600" rx="3.200" fill={metal} />
      <rect x="3.800" y="11.800" width="56.400" height="37" rx="2.500" fill={BEZEL} />
    </>
  ),
};

const DETAILS: Record<DeviceKind, (alu: string, off: boolean) => ReactNode> = {
  phone: (_, off) => (
    <>
      <rect x="27" y="7.7" width="10" height="3.5" rx="1.75" fill={BEZEL} />
      {!off && <rect x="27" y="54.800" width="10" height="1.400" rx="0.700" fill="#fff" opacity="0.850" />}
    </>
  ),
  tablet: (_, off) => (
    <>
      <circle cx="32" cy="6.400" r="0.800" fill="#46515b" />
      {!off && <rect x="25" y="53.200" width="14" height="1.300" rx="0.650" fill="#fff" opacity="0.850" />}
    </>
  ),
  laptop: (alu) => (
    <>
      <path d="M27.200 13.400h9.600v1a1.300 1.300 0 0 1-1.300 1.300h-7a1.300 1.300 0 0 1-1.300-1.300z" fill={BEZEL} />
      <path d="M2.500 42.400h59v2.100c0 2.300-1.900 3.900-4.500 3.900H7c-2.600 0-4.500-1.600-4.500-3.900z" fill={alu} />
      <path d="M25.500 42.400h13c0 1.300-1 2.200-2.400 2.200h-8.2c-1.400 0-2.400-.900-2.400-2.200z" fill="#8a939b" />
      <path d="M2.500 42.700h59" stroke="#fff" strokeWidth="0.600" opacity="0.900" />
    </>
  ),
  desktop: () => <circle cx="32" cy="44.200" r="1.300" fill="#8a939b" />,
  tv: () => null,
};
