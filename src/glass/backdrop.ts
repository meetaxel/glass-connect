/**
 * Knows how bright the wallpaper is, anywhere in the window. Panes ask what they
 * are lying on and adjust their own tint, so text stays readable on any picture
 * without fogging the glass more than it needs.
 */

const COLS = 64;
const ROWS = 40;

let light: Float32Array | null = null;
let aspect = 1.6;
const listeners = new Set<() => void>();

export function onBackdrop(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export async function sampleBackdrop(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = COLS;
  canvas.height = ROWS;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, COLS, ROWS);
  const { data } = ctx.getImageData(0, 0, COLS, ROWS);
  const next = new Float32Array(COLS * ROWS);
  for (let i = 0; i < next.length; i++) {
    next[i] = (data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722) / 255;
  }
  light = next;
  aspect = image.naturalWidth / image.naturalHeight;
  listeners.forEach((l) => l());
}

/** Perceived lightness under a rectangle, 0 to 1. Weighted toward its bright parts. */
export function lightnessUnder(rect: DOMRect) {
  if (!light) return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // The wallpaper is laid out like background-size: cover, centred.
  const w = Math.max(vw, vh * aspect);
  const h = w / aspect;
  const left = (vw - w) / 2;
  const top = (vh - h) / 2;
  const cell = (v: number, size: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor((v / size) * n)));
  const x0 = cell(rect.left - left, w, COLS);
  const x1 = cell(rect.right - left, w, COLS);
  const y0 = cell(rect.top - top, h, ROWS);
  const y1 = cell(rect.bottom - top, h, ROWS);
  let sum = 0;
  let squares = 0;
  let count = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const v = light[y * COLS + x];
      sum += v;
      squares += v * v;
      count++;
    }
  }
  const mean = sum / count;
  const spread = Math.sqrt(Math.max(0, squares / count - mean * mean));
  return Math.min(1, mean + spread * 0.5);
}
