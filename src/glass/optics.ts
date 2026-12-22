/**
 * The physics behind the glass.
 *
 * Every pane is modelled as a flat slab whose surface curves down to nothing at
 * the rim. For each pixel in that curved band we find the surface slope, bend a
 * vertical ray through it with Snell's law, and see how far sideways the ray has
 * travelled by the time it leaves the bottom of the slab. That offset is written
 * into an image: red carries the horizontal shift, green the vertical one. An SVG
 * displacement filter then moves the real pixels behind the pane by that amount.
 */

export interface LensShape {
  width: number;
  height: number;
  radius: number;
  /** Superellipse exponent of the corner. 2 is a circular arc, higher is squarer. */
  corner: number;
}

export interface LensOptics {
  /** Width of the curved rim, in px. Never larger than the corner radius. */
  bezel: number;
  /** Thickness of the slab, in px. Thicker glass bends further. */
  depth: number;
  /** Index of refraction. Window glass is about 1.5. */
  ior: number;
  /** 1 leaves the flat centre alone, 1.2 enlarges what is under it by 20%. */
  magnify: number;
}

export interface DisplacementMap {
  href: string;
  /** Largest shift in the map, in px. The SVG filter scale is twice this. */
  reach: number;
}

const SAMPLES = 256;

/** Convex squircle profile: climbs steeply from the rim, then settles flat. */
const surface = (t: number) => Math.pow(1 - Math.pow(1 - t, 4), 0.25);

/** Sideways travel of a vertical ray, sampled from the rim (0) to the flat top (1). */
export function solveBezel({ bezel, depth, ior }: Pick<LensOptics, "bezel" | "depth" | "ior">) {
  const travel = new Float32Array(SAMPLES);
  if (bezel <= 0 || depth <= 0) return travel;
  const base = depth * 0.3;
  const step = 0.5 / SAMPLES;
  for (let i = 0; i < SAMPLES; i++) {
    const t = (i + 0.5) / SAMPLES;
    const rise = (surface(Math.min(1, t + step)) - surface(Math.max(0, t - step))) / (2 * step);
    const incident = Math.atan((rise * depth) / bezel);
    const refracted = Math.asin(Math.sin(incident) / ior);
    travel[i] = (surface(t) * depth + base) * Math.tan(incident - refracted);
  }
  // Ease the last stretch to exactly zero so the band meets the flat centre cleanly.
  for (let i = SAMPLES - 40; i < SAMPLES; i++) travel[i] *= (SAMPLES - 1 - i) / 40;
  return travel;
}

export function sampleBezel(travel: Float32Array, t: number) {
  if (t >= 1) return 0;
  const at = Math.max(0, t) * (SAMPLES - 1);
  const i = at | 0;
  const next = Math.min(SAMPLES - 1, i + 1);
  return travel[i] + (travel[next] - travel[i]) * (at - i);
}

export function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Paints the displacement map for a rounded box, capsule or circle. */
export function renderBoxMap(shape: LensShape, optics: LensOptics): DisplacementMap {
  const { width, height, corner } = shape;
  const hx = width / 2;
  const hy = height / 2;
  const r = Math.min(shape.radius, hx, hy);
  const bezel = Math.min(optics.bezel, r);
  const travel = solveBezel({ ...optics, bezel });
  const pull = 1 - 1 / Math.max(1, optics.magnify);

  let reach = 0;
  for (const v of travel) reach = Math.max(reach, v);
  if (pull > 0) reach = Math.max(reach, Math.hypot(hx, hy) * pull + reach * 0.6);
  if (reach < 0.01) reach = 0.01;

  // Small lenses get a denser map so their tight curves stay smooth.
  const density = Math.max(width, height) < 160 ? 2 : 1;
  const w = Math.max(1, Math.round(width * density));
  const h = Math.max(1, Math.round(height * density));
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(w, h);
  const px = image.data;

  for (let j = 0, k = 0; j < h; j++) {
    const y = (j + 0.5) / density - hy;
    const ay = Math.abs(y);
    const sy = y < 0 ? -1 : 1;
    const qy = ay - (hy - r);
    for (let i = 0; i < w; i++, k += 4) {
      const x = (i + 0.5) / density - hx;
      const ax = Math.abs(x);
      const sx = x < 0 ? -1 : 1;
      const qx = ax - (hx - r);

      // Distance inward from the rim, and the outward direction at that point.
      let inside: number;
      let nx = 0;
      let ny = 0;
      if (qx > 0 && qy > 0) {
        const rho = Math.pow(Math.pow(qx, corner) + Math.pow(qy, corner), 1 / corner);
        const gx = Math.pow(qx / rho, corner - 1);
        const gy = Math.pow(qy / rho, corner - 1);
        const g = Math.hypot(gx, gy) || 1;
        inside = (r - rho) / g;
        nx = (gx / g) * sx;
        ny = (gy / g) * sy;
      } else if (hx - ax < hy - ay) {
        inside = hx - ax;
        nx = sx;
      } else {
        inside = hy - ay;
        ny = sy;
      }

      let dx = 0;
      let dy = 0;
      if (inside < bezel) {
        const shift = sampleBezel(travel, inside / bezel);
        dx = -nx * shift;
        dy = -ny * shift;
      }
      if (pull > 0) {
        dx -= x * pull;
        dy -= y * pull;
      }

      px[k] = 127.5 + (dx / reach) * 127.5 + 0.5;
      px[k + 1] = 127.5 + (dy / reach) * 127.5 + 0.5;
      px[k + 2] = 128;
      px[k + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return { href: canvas.toDataURL("image/png"), reach };
}
