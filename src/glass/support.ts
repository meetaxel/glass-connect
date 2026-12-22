/**
 * Only Chromium runs SVG filters inside backdrop-filter. The desktop app always
 * has it; a browser preview in Safari or Firefox falls back to frosted glass.
 */
export const canRefract = (() => {
  if (typeof navigator === "undefined") return false;
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands;
  if (brands) return brands.some((b) => b.brand === "Chromium");
  return /Chrome\/\d+/.test(navigator.userAgent) && !/Edge\/\d+/.test(navigator.userAgent);
})();

/** Continuous "squircle" corners. Falls back to circular arcs. */
export const canSquircle =
  typeof CSS !== "undefined" && CSS.supports("corner-shape", "superellipse(1.5)");

/** CSS superellipse(k) draws |x|^n + |y|^n = 1 with n = 2^k. */
export const SQUIRCLE_K = 1.4;
export const SQUIRCLE_N = Math.pow(2, SQUIRCLE_K);
