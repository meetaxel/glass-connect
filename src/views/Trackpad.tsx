import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { motion, useSpring } from "motion/react";
import { act } from "@/backend/store";
import type { ClickKind, Device, KeyStroke } from "@/backend/types";
import { Glass } from "@/glass/Glass";
import { Icon, type GlyphName } from "@/icons/Icon";
import { cn } from "@/utils/cn";
import { Blank } from "./States";

/** Positions in KDE Connect's special key table. */
const SPECIAL: Record<string, number> = {
  Backspace: 1,
  Tab: 2,
  ArrowLeft: 4,
  ArrowUp: 5,
  ArrowRight: 6,
  ArrowDown: 7,
  PageUp: 8,
  PageDown: 9,
  Home: 10,
  End: 11,
  Enter: 12,
  Delete: 13,
  Escape: 14,
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, 21 + i])),
};

/** How KDE Connect for Android reads these clicks: middle is Home, double is Recents. */
const NAVIGATION: { label: string; click: ClickKind; icon: GlyphName }[] = [
  { label: "Back", click: "backclick", icon: "chevron_left" },
  { label: "Home", click: "middleclick", icon: "house_fill" },
  { label: "Recents", click: "doubleclick", icon: "rectangle_on_rectangle" },
];

export function Trackpad({ device }: { device: Device }) {
  if (!device.reachable) return <Blank icon="hand_draw_fill" title={`${device.name} is out of reach`} text="The trackpad works again when it is back on the network." />;
  return (
    <div className="flex h-full flex-col gap-3 max-[760px]:h-[calc(100vh-190px)]">
      <Pad device={device} />
      <Keyboard device={device} />
    </div>
  );
}

const DROP = 116;
const LENS = { bezel: 36, depth: 42, magnify: 1.18, blur: 0, saturate: 1.15, dispersion: 0.03 };

/** Drag to move, click to tap, wheel to scroll. A drop of glass follows along. */
function Pad({ device }: { device: Device }) {
  const surface = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState(false);
  const [used, setUsed] = useState(false);
  const [over, setOver] = useState(false);
  const x = useSpring(0, { stiffness: 700, damping: 42, mass: 0.6 });
  const y = useSpring(0, { stiffness: 700, damping: 42, mass: 0.6 });
  const swell = useSpring(1, { stiffness: 500, damping: 22 });
  const touch = useRef<{ x: number; y: number; travel: number; hold: number; dragging: boolean } | null>(null);
  const owed = useRef({ dx: 0, dy: 0, sx: 0, sy: 0, frame: 0 });

  useEffect(() => {
    const r = surface.current!.getBoundingClientRect();
    x.jump(r.width / 2 - DROP / 2);
    y.jump(r.height / 2 - DROP / 2);
  }, [x, y]);

  // Moves pile up between frames and go out as one packet.
  const flush = () => {
    const o = owed.current;
    o.frame = 0;
    if (o.dx || o.dy) act({ type: "pointer-move", device: device.id, dx: o.dx, dy: o.dy });
    if (o.sx || o.sy) act({ type: "pointer-scroll", device: device.id, dx: o.sx, dy: o.sy });
    o.dx = o.dy = o.sx = o.sy = 0;
  };
  const owe = (part: Partial<Record<"dx" | "dy" | "sx" | "sy", number>>) => {
    const o = owed.current;
    for (const k in part) o[k as "dx"] += part[k as "dx"]!;
    o.frame ||= requestAnimationFrame(flush);
  };

  const click = (kind: ClickKind) => act({ type: "pointer-click", device: device.id, kind });
  const follow = (e: PointerEvent) => {
    const r = surface.current!.getBoundingClientRect();
    x.set(e.clientX - r.left - DROP / 2);
    y.set(e.clientY - r.top - DROP / 2);
  };

  useEffect(() => {
    const el = surface.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setUsed(true);
      owe({ sx: -e.deltaX, sy: -e.deltaY });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  return (
    <Glass material="clear" radius={38} optics={{ bezel: 32, depth: 70 }} className="min-h-0 flex-1">
      <div
        ref={surface}
        role="application"
        aria-label={`Trackpad for ${device.name}. Drag to move its pointer, click to tap.`}
        className="relative h-full touch-none overflow-hidden rounded-[38px]"
        onContextMenu={(e) => e.preventDefault()}
        onPointerEnter={(e) => {
          setOver(true);
          follow(e);
        }}
        onPointerLeave={() => {
          if (touch.current) return;
          setOver(false);
          const r = surface.current!.getBoundingClientRect();
          x.set(r.width / 2 - DROP / 2);
          y.set(r.height / 2 - DROP / 2);
        }}
        onPointerDown={(e) => {
          if (e.button === 1) return click("middleclick");
          if (e.button === 2) return click("rightclick");
          e.currentTarget.setPointerCapture(e.pointerId);
          setHeld(true);
          setUsed(true);
          swell.set(0.86);
          const hold = window.setTimeout(() => {
            if (!touch.current || touch.current.travel > 4) return;
            touch.current.dragging = true;
            swell.set(1.12);
            click("singlehold");
          }, 480);
          touch.current = { x: e.clientX, y: e.clientY, travel: 0, hold, dragging: false };
        }}
        onPointerMove={(e) => {
          follow(e);
          const t = touch.current;
          if (!t) return;
          const dx = e.clientX - t.x;
          const dy = e.clientY - t.y;
          t.travel += Math.hypot(dx, dy);
          t.x = e.clientX;
          t.y = e.clientY;
          if (t.travel > 4) owe({ dx, dy });
        }}
        onPointerUp={() => {
          const t = touch.current;
          touch.current = null;
          setHeld(false);
          swell.set(1);
          if (!t) return;
          clearTimeout(t.hold);
          if (t.dragging) click("singlerelease");
          else if (t.travel <= 4) click("singleclick");
        }}
        onPointerCancel={() => {
          clearTimeout(touch.current?.hold);
          touch.current = null;
          setHeld(false);
          swell.set(1);
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: "radial-gradient(circle, rgb(255 255 255 / 0.62) 1.3px, transparent 1.9px)",
            backgroundSize: "26px 26px",
            backgroundPosition: "center",
          }}
        />
        <p
          className={cn(
            // Gone while the drop is out, so the glass never passes over words.
            "pointer-events-none absolute inset-x-0 top-1/2 mt-20 text-center font-semibold transition-opacity duration-200",
            (used || over) && "opacity-0",
          )}
        >
          Drag to move the pointer on {device.name}
          <span className="mt-0.5 block text-foot font-medium text-white/88">Click to tap, hold to drag, scroll to scroll</span>
        </p>
        <motion.div className="pointer-events-none absolute top-0 left-0" style={{ x, y, scale: swell, width: DROP, height: DROP }}>
          <Glass material="clear" radius="full" nested optics={LENS} className="h-full" contentClassName={cn("transition-colors", held && "bg-white/12")} />
        </motion.div>
      </div>
    </Glass>
  );
}

const PRINTABLE = /^.$/u;

function Keyboard({ device }: { device: Device }) {
  const [typed, setTyped] = useState("");
  const [focused, setFocused] = useState(false);
  const press = (stroke: KeyStroke) => act({ type: "key", device: device.id, stroke });

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    // Shift+Escape hands the keyboard back to this computer.
    if (e.key === "Escape" && e.shiftKey) return e.currentTarget.blur();
    const held = { shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey };
    if (PRINTABLE.test(e.key)) {
      press({ key: e.key, ...held });
      if (!e.ctrlKey && !e.altKey) setTyped((t) => (t + e.key).slice(-48));
    } else if (SPECIAL[e.key]) {
      press({ special: SPECIAL[e.key], ...held });
      if (e.key === "Backspace") setTyped((t) => t.slice(0, -1));
      if (e.key === "Enter") setTyped("");
    } else return;
    e.preventDefault();
  };

  return (
    <Glass radius={30} contentClassName="flex items-center gap-2 p-2 max-[760px]:flex-wrap">
      <div
        role="textbox"
        tabIndex={0}
        aria-label={`Type on ${device.name}`}
        className="field min-w-0 flex-1 cursor-text max-[760px]:basis-full"
        onKeyDown={keys}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setTyped("");
        }}
      >
        <Icon name="keyboard" size={20} className="opacity-75" />
        {typed ? (
          <span className="min-w-0 truncate whitespace-pre [direction:rtl]">
            <bdi>{typed}</bdi>
          </span>
        ) : (
          <span className="truncate text-ink/70">{focused ? `Typing on ${device.name}. Shift+Esc to stop` : `Click here to type on ${device.name}`}</span>
        )}
        {focused && <span className="-ml-1.5 h-4.5 w-[2px] animate-pulse rounded-full bg-accent" />}
      </div>
      {(device.kind === "phone" || device.kind === "tablet") && (
        <div className="flex gap-1 max-[760px]:flex-1 max-[760px]:justify-around">
          {NAVIGATION.map((n) => (
            <button
              key={n.click}
              type="button"
              className="btn btn-bare h-10 px-3.5"
              onClick={() => act({ type: "pointer-click", device: device.id, kind: n.click })}
            >
              <Icon name={n.icon} size={17} />
              {n.label}
            </button>
          ))}
        </div>
      )}
    </Glass>
  );
}
