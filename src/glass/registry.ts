import { renderBoxMap, type LensOptics, type LensShape } from "./optics";

/**
 * Builds and shares the SVG filters that bend light. Two panes with the same
 * geometry use one filter, and a filter is dropped once nothing points at it.
 */

export interface LensRecipe extends LensOptics {
  blur: number;
  saturate: number;
  /** Colour fringing at the rim. 0 is none, 0.1 is visible. */
  dispersion: number;
}

const SVG = "http://www.w3.org/2000/svg";
const XLINK = "http://www.w3.org/1999/xlink";

let defs: SVGDefsElement | null = null;
let serial = 0;

function host() {
  if (defs?.isConnected) return defs;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
  defs = document.createElementNS(SVG, "defs");
  svg.append(defs);
  document.body.append(svg);
  return defs;
}

export function node<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>) {
  const el = document.createElementNS(SVG, name);
  for (const key in attrs) el.setAttribute(key, String(attrs[key]));
  return el;
}

export class LensFilter {
  readonly id = `lens-${++serial}`;
  refs = 0;
  private filter: SVGFilterElement;
  private image: SVGFEImageElement;
  private benders: { el: SVGFEDisplacementMapElement; gain: number }[] = [];

  constructor(
    readonly key: string,
    width: number,
    height: number,
    href: string,
    private reach: number,
    recipe: Pick<LensRecipe, "blur" | "saturate" | "dispersion">,
  ) {
    this.filter = node("filter", {
      id: this.id,
      x: 0,
      y: 0,
      width,
      height,
      filterUnits: "userSpaceOnUse",
      primitiveUnits: "userSpaceOnUse",
      "color-interpolation-filters": "sRGB",
    });
    this.image = node("feImage", { x: 0, y: 0, width, height, preserveAspectRatio: "none", result: "map" });
    this.image.setAttribute("href", href);
    this.image.setAttributeNS(XLINK, "xlink:href", href);
    this.filter.append(this.image);

    let source = "SourceGraphic";
    if (recipe.blur > 0) {
      this.filter.append(node("feGaussianBlur", { in: source, stdDeviation: recipe.blur, result: "soft" }));
      source = "soft";
    }

    if (recipe.dispersion > 0) {
      // Red bends least and blue most, as in a real prism.
      const channels: [string, number, string][] = [
        ["r", 1 - recipe.dispersion, "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"],
        ["g", 1, "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"],
        ["b", 1 + recipe.dispersion, "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"],
      ];
      for (const [name, gain, matrix] of channels) {
        this.bend(source, gain, `bent-${name}`);
        this.filter.append(node("feColorMatrix", { in: `bent-${name}`, type: "matrix", values: matrix, result: name }));
      }
      this.filter.append(node("feBlend", { in: "r", in2: "g", mode: "screen", result: "rg" }));
      this.filter.append(node("feBlend", { in: "rg", in2: "b", mode: "screen", result: "bent" }));
    } else {
      this.bend(source, 1, "bent");
    }

    if (recipe.saturate !== 1) {
      this.filter.append(node("feColorMatrix", { in: "bent", type: "saturate", values: recipe.saturate }));
    }
    host().append(this.filter);
  }

  private bend(source: string, gain: number, result: string) {
    const el = node("feDisplacementMap", {
      in: source,
      in2: "map",
      scale: this.reach * 2 * gain,
      xChannelSelector: "R",
      yChannelSelector: "G",
      result,
    });
    this.benders.push({ el, gain });
    this.filter.append(el);
  }

  /** Stretches the current map over a new size. Cheap, for use while resizing. */
  stretch(width: number, height: number) {
    for (const el of [this.filter, this.image]) {
      el.setAttribute("width", String(width));
      el.setAttribute("height", String(height));
    }
  }

  /** 0 is flat glass, 1 is the full bend. Lets a lens swell into being. */
  setStrength(strength: number) {
    for (const { el, gain } of this.benders) {
      el.setAttribute("scale", (this.reach * 2 * gain * strength).toFixed(2));
    }
  }

  destroy() {
    this.filter.remove();
  }
}

const shared = new Map<string, LensFilter>();

export function acquireLens(shape: LensShape, recipe: LensRecipe, exclusive = false) {
  const key = [
    shape.width,
    shape.height,
    shape.radius,
    shape.corner,
    recipe.bezel,
    recipe.depth,
    recipe.ior,
    recipe.magnify,
    recipe.blur,
    recipe.saturate,
    recipe.dispersion,
    exclusive ? ++serial : 0,
  ].join("/");
  let lens = shared.get(key);
  if (!lens) {
    const map = renderBoxMap(shape, recipe);
    lens = new LensFilter(key, shape.width, shape.height, map.href, map.reach, recipe);
    shared.set(key, lens);
  }
  lens.refs++;
  return lens;
}

export function releaseLens(lens: LensFilter) {
  if (--lens.refs > 0) return;
  // Wait out the current frame, so an element never points at a missing filter.
  setTimeout(() => {
    if (lens.refs > 0) return;
    shared.delete(lens.key);
    lens.destroy();
  }, 250);
}
