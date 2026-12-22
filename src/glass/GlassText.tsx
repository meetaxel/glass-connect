import { useEffect, useRef, useState } from "react";
import { cn } from "@/utils/cn";
import { makeCanvas, sampleBezel, solveBezel } from "./optics";
import { LensFilter } from "./registry";
import { canRefract } from "./support";

interface GlassTextProps {
  children: string;
  /** Font size in px. */
  size: number;
  weight?: number;
  className?: string;
}

interface Cut {
  width: number;
  height: number;
  map: string;
  reach: number;
  mask: string;
  light: string;
}

const FAMILY = '"Open Runde", "Inter Variable", system-ui, sans-serif';
/** Direction the light comes from: above and to the left. */
const LIGHT = { x: -0.55, y: -0.835 };

/**
 * Numerals cut from glass. The glyphs are rasterised, turned into a distance
 * field, and given the same curved bezel as the panes, so whatever is behind a
 * digit bends around its strokes.
 */
export function GlassText({ children, size, weight = 600, className }: GlassTextProps) {
  const pane = useRef<HTMLSpanElement | null>(null);
  const [cut, setCut] = useState<Cut | null>(null);

  useEffect(() => {
    let live = true;
    const font = `${weight} ${size}px ${FAMILY}`;
    document.fonts
      .load(font, children)
      .catch(() => undefined)
      .then(() => live && setCut(cutGlyphs(children, font, size)));
    return () => {
      live = false;
    };
  }, [children, size, weight]);

  useEffect(() => {
    if (!cut || !pane.current || !canRefract) return;
    const lens = new LensFilter("text", cut.width, cut.height, cut.map, cut.reach, {
      blur: 0.8,
      saturate: 1.3,
      dispersion: 0.025,
    });
    pane.current.style.setProperty("--lens", `url(#${lens.id})`);
    return () => {
      setTimeout(() => lens.destroy(), 250);
    };
  }, [cut]);

  return (
    <span
      className={cn("glass-text", className)}
      style={cut ? { width: cut.width, height: cut.height } : { height: size }}
      role="text"
      aria-label={children}
    >
      {cut && (
        <>
          {/* Masked first, blurred by the parent after, or the edge would stay hard. */}
          <span className="glass-text-shadow" aria-hidden>
            <span style={{ maskImage: `url(${cut.mask})` }} />
          </span>
          <span ref={pane} className="glass-text-pane" aria-hidden style={{ maskImage: `url(${cut.mask})` }} />
          <img src={cut.light} alt="" aria-hidden draggable={false} className="glass-text-light" />
        </>
      )}
    </span>
  );
}

function cutGlyphs(text: string, font: string, size: number): Cut {
  const density = 2;
  const probe = makeCanvas(1, 1).getContext("2d")!;
  probe.font = font;
  probe.letterSpacing = `${-size * 0.035}px`;
  const metrics = probe.measureText(text);
  const pad = 14;
  const ascent = Math.ceil(metrics.actualBoundingBoxAscent);
  const width = Math.ceil(metrics.width + pad * 2);
  const height = ascent + Math.ceil(metrics.actualBoundingBoxDescent) + pad * 2;
  const w = width * density;
  const h = height * density;

  const mask = makeCanvas(w, h);
  const ink = mask.getContext("2d", { willReadFrequently: true })!;
  ink.scale(density, density);
  ink.font = font;
  ink.letterSpacing = probe.letterSpacing;
  ink.fillStyle = "#fff";
  ink.fillText(text, pad, pad + ascent);
  const alpha = ink.getImageData(0, 0, w, h).data;

  const field = soften(distanceInside(alpha, w, h), w, h, 2);
  const stroke = size * 0.092 * density;
  const travel = solveBezel({ bezel: stroke, depth: stroke * 1.5, ior: 1.5 });
  let reach = 0;
  for (const v of travel) reach = Math.max(reach, v);

  const map = makeCanvas(w, h);
  const mapCtx = map.getContext("2d")!;
  const mapImage = mapCtx.createImageData(w, h);
  const light = makeCanvas(w, h);
  const lightCtx = light.getContext("2d")!;
  const lightImage = lightCtx.createImageData(w, h);

  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const k = i * 4;
      const left = field[x > 0 ? i - 1 : i];
      const right = field[x < w - 1 ? i + 1 : i];
      const up = field[y > 0 ? i - w : i];
      const down = field[y < h - 1 ? i + w : i];
      // Gradient of the field points inward; its length fades on the stroke's spine.
      const gx = (right - left) / 2;
      const gy = (down - up) / 2;
      const inside = field[i];
      const shift = sampleBezel(travel, inside / stroke);
      mapImage.data[k] = 128 + ((gx * shift) / reach) * 127;
      mapImage.data[k + 1] = 128 + ((gy * shift) / reach) * 127;
      mapImage.data[k + 2] = 128;
      mapImage.data[k + 3] = 255;

      const cover = alpha[k + 3] / 255;
      if (cover > 0) {
        const px = Math.max(0, inside) / density;
        const facing = -(gx * LIGHT.x + gy * LIGHT.y);
        const key = Math.max(0, facing) ** 1.6;
        const bounce = Math.max(0, -facing) ** 2;
        const rim = Math.exp(-(((px - 0.9) / 1.1) ** 2));
        const glow = Math.exp(-px / 5);
        const lit = rim * (0.16 + key * 0.95 + bounce * 0.62) + glow * (key * 0.34 + bounce * 0.14);
        lightImage.data[k] = 255;
        lightImage.data[k + 1] = 255;
        lightImage.data[k + 2] = 255;
        lightImage.data[k + 3] = Math.min(1, lit) * cover * 255;
      }
    }
  }
  mapCtx.putImageData(mapImage, 0, 0);
  lightCtx.putImageData(lightImage, 0, 0);
  return {
    width,
    height,
    map: map.toDataURL(),
    reach: reach / density,
    mask: mask.toDataURL(),
    light: light.toDataURL(),
  };
}

/** Signed distance to the glyph outline, positive inside (Felzenszwalb and Huttenlocher). */
function distanceInside(alpha: Uint8ClampedArray, w: number, h: number) {
  const FAR = 1e10;
  const inner = new Float64Array(w * h);
  const outer = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = alpha[i * 4 + 3] / 255;
    const d = 0.5 - a;
    inner[i] = a === 1 ? FAR : a === 0 ? 0 : Math.max(0, -d) ** 2;
    outer[i] = a === 0 ? FAR : a === 1 ? 0 : Math.max(0, d) ** 2;
  }
  transform(inner, w, h);
  transform(outer, w, h);
  const field = new Float32Array(w * h);
  for (let i = 0; i < field.length; i++) field[i] = Math.sqrt(inner[i]) - Math.sqrt(outer[i]);
  return field;
}

function transform(grid: Float64Array, w: number, h: number) {
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const v = new Uint16Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) pass(grid, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) pass(grid, y * w, 1, w, f, v, z);
}

function pass(
  grid: Float64Array,
  offset: number,
  stride: number,
  length: number,
  f: Float64Array,
  v: Uint16Array,
  z: Float64Array,
) {
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  f[0] = grid[offset];
  for (let q = 1, k = 0, s = 0; q < length; q++) {
    f[q] = grid[offset + q * stride];
    const q2 = q * q;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  for (let q = 0, k = 0; q < length; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    grid[offset + q * stride] = f[r] + (q - r) ** 2;
  }
}

/** Repeated box blur. Rounds off the crease where opposite edges meet. */
function soften(field: Float32Array, w: number, h: number, passes: number) {
  let from = field;
  for (let p = 0; p < passes; p++) {
    const to = new Float32Array(from.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = Math.min(h - 1, Math.max(0, y + dy)) * w;
          for (let dx = -1; dx <= 1; dx++) sum += from[yy + Math.min(w - 1, Math.max(0, x + dx))];
        }
        to[y * w + x] = sum / 9;
      }
    }
    from = to;
  }
  return from;
}
