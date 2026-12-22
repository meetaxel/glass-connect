import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Glass } from "@/glass/Glass";
import { Icon, type GlyphName } from "@/icons/Icon";
import { cn } from "@/utils/cn";

const FOCUSABLE = 'button:not(:disabled), input, textarea, [tabindex]:not([tabindex="-1"])';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  width?: number;
  /** Alerts have no close button and must be answered. */
  alert?: boolean;
  children: ReactNode;
}

/** A pane of thick glass that swells into place over everything else. */
export function Sheet({ open, onClose, title, width = 500, alert = false, children }: SheetProps) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => before?.focus?.();
  }, [open]);

  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
    if (e.key !== "Tab" || !box.current) return;
    const stops = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement === edge || document.activeElement === box.current) {
      e.preventDefault();
      (e.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
    }
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div key="sheet" className="fixed inset-0 z-50 grid place-items-center p-4">
          <motion.div
            className="absolute inset-0 bg-[rgb(0_14_22/0.3)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={alert ? undefined : onClose}
          />
          <motion.div
            ref={box}
            role={alert ? "alertdialog" : "dialog"}
            aria-modal
            aria-label={title}
            tabIndex={-1}
            onKeyDown={keys}
            className="relative w-full outline-none"
            style={{ maxWidth: width }}
            initial={{ scale: 0.88, y: 18, "--mat": 0 } as never}
            animate={{ scale: 1, y: 0, "--mat": 1 } as never}
            exit={{ scale: 0.94, y: 8, "--mat": 0, transition: { duration: 0.16 } } as never}
            transition={{ type: "spring", stiffness: 420, damping: 30, mass: 0.9 }}
          >
            <Glass material="thick" radius={34} contentClassName="flex max-h-[min(680px,calc(100vh-32px))] flex-col">
              {!alert && (
                <header className="flex items-center justify-between py-4 pr-4 pl-6">
                  <h2 className="text-head font-semibold">{title}</h2>
                  <button type="button" className="btn btn-round" aria-label="Close" onClick={onClose}>
                    <Icon name="xmark" size={15} />
                  </button>
                </header>
              )}
              {children}
            </Glass>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export interface MenuItem {
  label: string;
  icon?: GlyphName;
  selected?: boolean;
  onSelect: () => void;
}

interface MenuProps {
  label: string;
  items: MenuItem[];
  className?: string;
  align?: "left" | "right";
  children: ReactNode;
}

/** A button that opens a small glass list, growing out of the button itself. */
export function Menu({ label, items, className, align = "right", children }: MenuProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", away);
    list.current?.querySelector<HTMLElement>("button")?.focus();
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);

  const keys = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      setOpen(false);
      root.current?.querySelector<HTMLElement>("button")?.focus();
    }
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const stops = [...(list.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    const next = (stops.indexOf(document.activeElement as HTMLElement) + step + stops.length) % stops.length;
    stops[next]?.focus();
  };

  return (
    <div ref={root} className="relative" onKeyDown={keys}>
      <button
        type="button"
        className={className}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {children}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={list}
            role="menu"
            className={cn("absolute top-full z-30 mt-1.5 min-w-44", align === "right" ? "right-0" : "left-0")}
            style={{ transformOrigin: align === "right" ? "88% -8%" : "12% -8%" }}
            initial={{ scale: 0.55, "--mat": 0 } as never}
            animate={{ scale: 1, "--mat": 1 } as never}
            exit={{ scale: 0.8, "--mat": 0, transition: { duration: 0.12 } } as never}
            transition={{ type: "spring", stiffness: 520, damping: 30 }}
          >
            <Glass material="thick" radius={20} nested contentClassName="p-1.5">
              {items.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  className="flex h-9 w-full items-center gap-2.5 rounded-[14px] px-3 text-left hover:bg-ink/10 focus-visible:bg-ink/10 focus-visible:outline-none"
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                >
                  {item.icon && <Icon name={item.icon} size={17} />}
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.selected && <Icon name="checkmark_alt" size={15} className="text-accent" />}
                </button>
              ))}
            </Glass>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
