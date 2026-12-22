import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { motion, useSpring } from "motion/react";
import { Glass } from "@/glass/Glass";
import { Icon, type GlyphName } from "@/icons/Icon";
import { cn } from "@/utils/cn";

interface RangeProps {
  label: string;
  value: number;
  max: number;
  step?: number;
  /** Fires while dragging. */
  onInput?: (value: number) => void;
  /** Fires once, when the pointer is released or a key is pressed. */
  onCommit?: (value: number) => void;
  text?: (value: number) => string;
  disabled?: boolean;
}

/** Shared behaviour: pointer drag along one axis, arrow keys, and ARIA. */
function useRange({ label, value, max, step = max / 20, onInput, onCommit, text, disabled }: RangeProps, axis: "x" | "y") {
  const [held, setHeld] = useState<number | null>(null);
  const live = held ?? value;

  const read = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const t = axis === "x" ? (e.clientX - r.left) / r.width : (r.bottom - e.clientY) / r.height;
    return Math.min(max, Math.max(0, t * max));
  };
  const take = (e: PointerEvent<HTMLElement>) => {
    const next = read(e);
    setHeld(next);
    onInput?.(next);
  };
  const release = () => {
    if (held === null) return;
    onCommit?.(held);
    setHeld(null);
  };

  return {
    live,
    held: held !== null,
    props: {
      role: "slider",
      tabIndex: disabled ? -1 : 0,
      "aria-label": label,
      "aria-valuemin": 0,
      "aria-valuemax": Math.round(max),
      "aria-valuenow": Math.round(live),
      "aria-valuetext": text?.(live),
      "aria-orientation": axis === "x" ? ("horizontal" as const) : ("vertical" as const),
      "aria-disabled": disabled || undefined,
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (disabled || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        take(e);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => held !== null && take(e),
      onPointerUp: release,
      onPointerCancel: release,
      onKeyDown: (e: KeyboardEvent) => {
        const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        const to = by ? live + by * step : e.key === "Home" ? 0 : e.key === "End" ? max : null;
        if (to === null || disabled) return;
        e.preventDefault();
        const next = Math.min(max, Math.max(0, to));
        onInput?.(next);
        onCommit?.(next);
      },
    },
  };
}

const LENS = { bezel: 14, depth: 16, magnify: 1.04, blur: 0, saturate: 1.15, dispersion: 0.025 };

/** A track with a knob that turns to glass while it is held. */
export function Slider({ from, to, ...props }: RangeProps & { from?: ReactNode; to?: ReactNode }) {
  const { live, held, props: aria } = useRange(props, "x");
  const lift = useSpring(0, { stiffness: 520, damping: 30 });
  useEffect(() => lift.set(held ? 1 : 0), [held, lift]);
  const t = live / props.max;
  const at = `calc(${t * 100}% + ${(0.5 - t) * 34}px)`;
  return (
    <div className="flex items-center gap-3">
      {from}
      <div className="relative h-8 flex-1 touch-none rounded-full" {...aria}>
        <div className="absolute inset-x-0 top-1/2 h-[6px] -translate-y-1/2 overflow-hidden rounded-full bg-ink/18">
          <div className="h-full bg-accent" style={{ width: at }} />
        </div>
        <span
          className={cn(
            "absolute top-1/2 h-[23px] w-[34px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_5px_rgb(0_20_30/0.3),0_0_0_0.5px_rgb(0_20_30/0.06)] transition-opacity duration-150",
            held && "opacity-0",
          )}
          style={{ left: at }}
        />
        <motion.span
          className="absolute top-1/2 -mt-[17px] -ml-[25px] h-[34px] w-[50px]"
          style={{ left: at, "--mat": lift, visibility: held ? "visible" : "hidden" } as never}
        >
          <Glass material="clear" radius="full" lens optics={LENS} className="h-full" />
        </motion.span>
      </div>
      {to}
    </div>
  );
}

/** A thin line that thickens under the pointer. For playback position. */
export function Scrubber(props: RangeProps) {
  const { live, held, props: aria } = useRange(props, "x");
  return (
    <div className="group relative h-5 touch-none rounded-full" {...aria}>
      <div
        className={cn(
          "absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-hidden rounded-full bg-ink/20 transition-[height] duration-300 group-hover:h-[8px]",
          held ? "h-[10px]" : "h-[5px]",
        )}
      >
        <div className="h-full rounded-r-[2px] bg-ink/85" style={{ width: `${(live / props.max) * 100}%` }} />
      </div>
    </div>
  );
}

/** A tall capsule filled from the bottom. The whole shape is the handle. */
export function Capsule({ icon, ...props }: RangeProps & { icon: GlyphName }) {
  const { live, held, props: aria } = useRange(props, "y");
  const box = useRef<HTMLDivElement>(null);
  const t = live / props.max;
  return (
    <div
      ref={box}
      className="relative h-full w-full touch-none rounded-full transition-[scale] duration-500 [transition-timing-function:var(--spring)]"
      style={{ scale: held ? "1.03 1.015" : "1" }}
      {...aria}
    >
      <Glass material="clear" radius="full" className="h-full">
        <span className="absolute inset-0 overflow-hidden rounded-full">
          <Icon name={icon} size={30} className="absolute bottom-[calc(var(--u)*0.3)] left-1/2 -translate-x-1/2" />
          <span
            className="absolute inset-x-0 bottom-0 overflow-hidden bg-white/92"
            style={{ height: `${t * 100}%`, transition: held ? "none" : "height 0.5s var(--settle)" }}
          >
            <Icon
              name={icon}
              size={30}
              className="absolute bottom-[calc(var(--u)*0.3)] left-1/2 -translate-x-1/2 text-[#33434c]"
            />
          </span>
        </span>
      </Glass>
    </div>
  );
}
