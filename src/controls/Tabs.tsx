import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { motion, useReducedMotion, useSpring, useTransform, useVelocity } from "motion/react";
import { Glass } from "@/glass/Glass";
import { Icon, type GlyphName } from "@/icons/Icon";
import { cn } from "@/utils/cn";

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: GlyphName;
  badge?: boolean;
}

interface TabsProps<T extends string> {
  label: string;
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** bar: floats on the wallpaper. dock: the same with icons above labels. inset: sits on a pane. */
  look?: "bar" | "dock" | "inset";
}

const LOOKS = {
  bar: { width: 124, height: 46, bulge: 7 },
  dock: { width: 82, height: 60, bulge: 6 },
  inset: { width: 92, height: 36, bulge: 5 },
};

const LENS = { bezel: 7, depth: 5, magnify: 1, blur: 0, saturate: 1.25, dispersion: 0.02 };

/**
 * A segmented bar whose selection is a drop of glass. It lifts off, stretches with
 * speed, and can be dragged between tabs.
 *
 * Labels are never seen through the drop, because refracting small text only smears
 * it. The glass bends the bar and the wallpaper; the words are drawn crisply above
 * it, at the same size and place, every pixel once.
 */
export function Tabs<T extends string>({ label, items, value, onChange, look = "bar" }: TabsProps<T>) {
  const { width: W, height: H, bulge } = LOOKS[look];
  const pad = 4;
  const total = items.length * W;
  const index = Math.max(0, items.findIndex((i) => i.id === value));
  const still = useReducedMotion();
  const bar = useRef<HTMLDivElement>(null);
  const press = useRef<{ from: number; dragging: boolean } | null>(null);
  const swallowClick = useRef(false);
  const settle = useRef(0);

  const x = useSpring(index * W, { stiffness: 480, damping: 34, mass: 0.85 });
  const lift = useSpring(0, { stiffness: 460, damping: 30 });
  const speed = useVelocity(x);
  const scaleX = useTransform([lift, speed], ([l, v]: number[]) => (0.86 + 0.14 * l) * (1 + Math.min(0.24, Math.abs(v) / 7000)));
  const scaleY = useTransform([lift, speed], ([l, v]: number[]) => (0.8 + 0.2 * l) * (1 - Math.min(0.12, Math.abs(v) / 14000)));
  const rest = useTransform(lift, [0, 0.6], [1, 0]);
  // How far the accent labels reach from the middle of the selection. While the drop
  // is lifted this covers all of the glass, so it never has a letter to bend.
  const reach = useTransform([lift, scaleX], ([l, sx]: number[]) => W / 2 + Math.max(0, l) * ((W / 2 + bulge) * sx - W / 2));
  // The plain labels have a hole exactly where the accent labels show.
  const hole = useTransform([x, reach], ([px, half]: number[]) => {
    const from = px + W / 2 - half;
    return `linear-gradient(90deg, #000 ${from}px, #0000 ${from}px ${from + half * 2}px, #000 ${from + half * 2}px)`;
  });
  const window_ = useTransform([x, reach], ([px, half]: number[]) => `inset(0 ${total - px - W / 2 - half}px 0 ${px + W / 2 - half}px)`);

  const first = useRef(true);
  const previousWidth = useRef(W);
  useEffect(() => {
    if (first.current || still || previousWidth.current !== W) {
      x.jump(index * W);
      first.current = false;
      previousWidth.current = W;
      return;
    }
    x.set(index * W);
    if (press.current) return;
    lift.set(1);
    clearTimeout(settle.current);
    settle.current = window.setTimeout(() => lift.set(0), 210);
  }, [index, W, still, x, lift]);

  const at = (e: PointerEvent) => e.clientX - bar.current!.getBoundingClientRect().left - pad;
  const clamp = (px: number) => Math.min(total - W, Math.max(0, px));

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    press.current = { from: at(e), dragging: false };
    if (still) return;
    clearTimeout(settle.current);
    // Only the selected tab lifts at once; others wait to see if this is a drag.
    if (Math.abs(at(e) - (index + 0.5) * W) < W / 2) lift.set(1);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p) return;
    if (!p.dragging && Math.abs(at(e) - p.from) > 5) {
      p.dragging = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      lift.set(1);
    }
    if (p.dragging) x.set(clamp(at(e) - W / 2));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    if (p.dragging) {
      swallowClick.current = true;
      setTimeout(() => (swallowClick.current = false));
      const next = Math.min(items.length - 1, Math.max(0, Math.floor(at(e) / W)));
      x.set(next * W);
      if (next !== index) onChange(items[next].id);
    }
    settle.current = window.setTimeout(() => lift.set(0), 160);
  };

  const keys = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + items.length) % items.length;
    onChange(items[next].id);
    bar.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  const faces = items.map((item) => (
    <span
      key={item.id}
      className={cn(
        "flex h-full shrink-0 items-center justify-center gap-[6px] font-[560]",
        look === "dock" && "flex-col gap-0.5 text-caption",
      )}
      style={{ width: W }}
    >
      {item.icon && <Icon name={item.icon} size={look === "dock" ? 23 : 17} />}
      <span className="relative">
        {item.label}
        {item.badge && <i className="absolute -top-0.5 -right-2 size-[6px] rounded-full bg-accent" />}
      </span>
    </span>
  ));

  const inner = (
    <div
      ref={bar}
      role="tablist"
      aria-label={label}
      className="relative h-full touch-none"
      style={{ padding: pad }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={keys}
    >
      <motion.div
        aria-hidden
        className="absolute rounded-full bg-ink/12 shadow-[inset_0_0.5px_1px_rgb(255_255_255/0.4)]"
        style={{ x, opacity: rest, left: pad, top: pad, width: W, height: H - pad * 2 }}
      />
      <motion.div aria-hidden className="relative flex h-full" style={{ maskImage: hole }}>
        {faces}
      </motion.div>
      {!still && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute"
          style={
            {
              x,
              scaleX,
              scaleY,
              "--mat": lift,
              left: pad - bulge,
              top: -bulge,
              width: W + bulge * 2,
              height: H + bulge * 2,
            } as never
          }
        >
          <Glass material="clear" radius="full" lens optics={LENS} className="h-full" />
        </motion.div>
      )}
      <motion.div aria-hidden className="pointer-events-none absolute text-accent-ink" style={{ inset: pad, clipPath: window_ }}>
        <div className="flex h-full">{faces}</div>
      </motion.div>
      {/* The controls themselves: invisible, on top, so focus rings are never hidden. */}
      <div className="absolute flex" style={{ inset: pad }}>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === value}
            aria-label={item.badge ? `${item.label}, unread` : item.label}
            tabIndex={item.id === value ? 0 : -1}
            className="h-full shrink-0 rounded-full"
            style={{ width: W }}
            onClick={() => !swallowClick.current && onChange(item.id)}
          />
        ))}
      </div>
    </div>
  );

  const size = { width: total + pad * 2, height: H };
  if (look === "inset") {
    return (
      <div className="rounded-full bg-ink/8 shadow-[inset_0_0.5px_2px_rgb(var(--ink)/0.14)]" style={size}>
        {inner}
      </div>
    );
  }
  return (
    // Content scrolls under the dock, so it is frosted enough to keep that unreadable.
    <Glass material={look === "dock" ? "thick" : "regular"} radius="full" style={size} className="no-drag">
      {inner}
    </Glass>
  );
}
