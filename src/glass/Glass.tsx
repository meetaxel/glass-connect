import {
  useCallback,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ElementType,
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { cn } from "@/utils/cn";
import { lightnessUnder, onBackdrop } from "./backdrop";
import { acquireLens, releaseLens, type LensFilter, type LensRecipe } from "./registry";
import { canRefract, canSquircle, SQUIRCLE_N } from "./support";

export type Material = "regular" | "clear" | "thick";

/**
 * regular: frosted enough to read text on. Panels, lists, bars.
 * clear:   nearly transparent, with a deep rim. Media, round controls, the phone.
 * thick:   sheets and menus, which sit above other glass.
 */
const MATERIALS: Record<Material, LensRecipe> = {
  regular: { bezel: 22, depth: 46, ior: 1.5, magnify: 1, blur: 6, saturate: 1.55, dispersion: 0 },
  clear: { bezel: 30, depth: 62, ior: 1.5, magnify: 1, blur: 0.5, saturate: 1.2, dispersion: 0 },
  thick: { bezel: 26, depth: 56, ior: 1.5, magnify: 1, blur: 16, saturate: 1.7, dispersion: 0 },
};

export interface GlassProps extends HTMLAttributes<HTMLElement> {
  as?: "div" | "button" | "aside" | "section" | "nav" | "form";
  material?: Material;
  /** Corner radius in px. "full" makes a capsule or circle. */
  radius?: number | "full";
  /** Overrides for this pane's optics. */
  optics?: Partial<LensRecipe>;
  /** Lights up under the pointer and gives when pressed. */
  interactive?: boolean;
  /** Carries small text on clear glass, so it shades itself a little more. */
  legible?: boolean;
  /** A bare lens with no tint: knobs, selections, the trackpad drop. */
  lens?: boolean;
  /** Rests on another pane, so it should not sample the wallpaper. */
  nested?: boolean;
  contentClassName?: string;
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
  disabled?: boolean;
  type?: "button" | "submit";
}

export function Glass({
  as = "div",
  material = "regular",
  radius = 26,
  optics,
  interactive = as === "button",
  legible = false,
  lens = false,
  nested = lens,
  className,
  contentClassName,
  style,
  children,
  ref,
  onPointerMove,
  ...rest
}: GlassProps) {
  const Tag = as as ElementType;
  // A button may hold only phrasing content.
  const Layer = as === "button" ? "span" : "div";
  const box = useRef<HTMLElement | null>(null);
  const pane = useRef<HTMLElement | null>(null);
  const recipe = { ...MATERIALS[material], ...optics };
  useRefraction(box, pane, radius, recipe, Object.values(recipe).join("/"), nested);

  const setBox = useCallback(
    (el: HTMLElement | null) => {
      box.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );

  const track = (e: PointerEvent<HTMLElement>) => {
    onPointerMove?.(e);
    if (!interactive) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--py", `${e.clientY - r.top}px`);
  };

  return (
    <Tag
      ref={setBox}
      data-material={material}
      className={cn(
        "glass",
        radius !== "full" && "glass-squircle",
        interactive && "glass-live",
        legible && "glass-legible",
        lens && "glass-lens",
        nested && "glass-nested",
        className,
      )}
      style={{ ...style, "--r": radius === "full" ? "999px" : `${radius}px` } as CSSProperties}
      onPointerMove={track}
      {...(as === "button" ? { type: "button" } : null)}
      {...rest}
    >
      <Layer ref={pane as Ref<never>} className="glass-pane" aria-hidden />
      {interactive && <Layer className="glass-glow" aria-hidden />}
      <Layer className={cn("glass-content", contentClassName)}>{children}</Layer>
      <Layer className="glass-rim" aria-hidden />
    </Tag>
  );
}

/** Measures the pane, keeps a matching lens on it, and reads the light beneath. */
function useRefraction(
  box: RefObject<HTMLElement | null>,
  pane: RefObject<HTMLElement | null>,
  radius: number | "full",
  recipe: LensRecipe,
  recipeKey: string,
  nested: boolean,
) {
  const latest = useRef(recipe);
  latest.current = recipe;
  const lens = useRef<LensFilter | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    const target = pane.current;
    if (!el || !target) return;

    let settle = 0;
    const meter = () => {
      if (nested) return;
      const lightness = lightnessUnder(el.getBoundingClientRect());
      if (lightness !== null) el.style.setProperty("--under", lightness.toFixed(3));
    };
    const grind = (width: number, height: number) => {
      meter();
      if (!canRefract || width < 4 || height < 4) return;
      const full = radius === "full";
      const r = full ? Math.min(width, height) / 2 : Math.min(radius, width / 2, height / 2);
      const next = acquireLens(
        { width, height, radius: r, corner: full || !canSquircle ? 2 : SQUIRCLE_N },
        latest.current,
      );
      const previous = lens.current;
      lens.current = next;
      target.style.setProperty("--lens", `url(#${next.id})`);
      if (previous) releaseLens(previous);
    };

    const measure = () => ({ width: Math.round(el.offsetWidth), height: Math.round(el.offsetHeight) });
    let size = measure();
    grind(size.width, size.height);

    const observer = new ResizeObserver(() => {
      const now = measure();
      if (now.width === size.width && now.height === size.height) return;
      size = now;
      // Stretch what we have while the size is moving, then regrind once it rests.
      if (lens.current?.refs === 1) lens.current.stretch(now.width, now.height);
      clearTimeout(settle);
      settle = window.setTimeout(() => grind(now.width, now.height), 90);
    });
    observer.observe(el);
    const offBackdrop = onBackdrop(meter);

    return () => {
      observer.disconnect();
      offBackdrop();
      clearTimeout(settle);
      if (lens.current) releaseLens(lens.current);
      lens.current = null;
    };
  }, [box, pane, radius, recipeKey, nested]);
}
