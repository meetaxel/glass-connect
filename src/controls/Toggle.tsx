import { useEffect, useRef, useState, type PointerEvent } from "react";
import { motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import { Glass } from "@/glass/Glass";

const TRACK = { width: 54, height: 28 };
const KNOB = { width: 32, height: 23 };
const LENS_SIZE = { width: 46, height: 34 };
const INSET = 2.5;
const TRAVEL = TRACK.width - KNOB.width - INSET * 2;
const LENS = { bezel: 15, depth: 16, magnify: 1.04, blur: 0, saturate: 1.15, dispersion: 0.025 };

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}

/** A switch whose knob turns to glass while it is held. */
export function Toggle({ checked, onChange, label, disabled }: ToggleProps) {
  const still = useReducedMotion();
  const x = useSpring(checked ? TRAVEL : 0, { stiffness: 560, damping: 34, mass: 0.8 });
  const lift = useSpring(0, { stiffness: 520, damping: 30 });
  const solid = useTransform(lift, [0, 0.8], [1, 0]);
  const swell = useTransform(lift, [0, 1], [0.7, 1]);
  const [held, setHeld] = useState(false);
  const press = useRef<{ from: number; start: number; moved: boolean } | null>(null);
  const timer = useRef(0);

  useEffect(() => {
    if (still) x.jump(checked ? TRAVEL : 0);
    else x.set(checked ? TRAVEL : 0);
  }, [checked, still, x]);

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (disabled || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { from: e.clientX, start: x.get(), moved: false };
    clearTimeout(timer.current);
    if (still) return;
    setHeld(true);
    lift.set(1);
  };
  const move = (e: PointerEvent) => {
    const p = press.current;
    if (!p) return;
    const by = e.clientX - p.from;
    if (Math.abs(by) > 3) p.moved = true;
    if (p.moved) x.set(Math.min(TRAVEL, Math.max(0, p.start + by)));
  };
  const up = () => {
    const p = press.current;
    if (!p) return;
    lift.set(0);
    timer.current = window.setTimeout(() => setHeld(false), 420);
    if (!p.moved) return void (press.current = null);
    const next = x.get() > TRAVEL / 2;
    x.set(next ? TRAVEL : 0);
    if (next !== checked) onChange(next);
    // Leave a trace for the click that follows a drag, so it does not flip back.
    setTimeout(() => (press.current = null));
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="relative shrink-0 touch-none rounded-full"
      style={TRACK}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={() => !press.current?.moved && onChange(!checked)}
    >
      <span
        className="absolute inset-0 rounded-full shadow-[inset_0_0.5px_2px_rgb(var(--ink)/0.2)] transition-colors duration-300"
        style={{ background: checked ? "var(--accent)" : "rgb(var(--ink) / 0.2)" }}
      />
      <motion.span
        className="absolute rounded-full bg-white shadow-[0_1px_4px_rgb(0_20_30/0.28),0_0_0_0.5px_rgb(0_20_30/0.06)]"
        style={{ x, opacity: solid, left: INSET, top: INSET, ...KNOB }}
      />
      {held && (
        <motion.span
          className="absolute"
          style={
            {
              x,
              scale: swell,
              "--mat": lift,
              left: INSET - (LENS_SIZE.width - KNOB.width) / 2,
              top: (TRACK.height - LENS_SIZE.height) / 2,
              ...LENS_SIZE,
            } as never
          }
        >
          <Glass material="clear" radius="full" lens optics={LENS} className="h-full" />
        </motion.span>
      )}
    </button>
  );
}
