import { act, useApp } from "@/backend/store";
import type { Device, DeviceKind } from "@/backend/types";
import { Glass } from "@/glass/Glass";
import { Battery, DEVICE_GLYPH, Icon } from "@/icons/Icon";
import { cn } from "@/utils/cn";
import { WindowButtons } from "./Toolbar";

/** The things you carry come first. */
const ORDER: DeviceKind[] = ["phone", "tablet", "laptop", "desktop", "tv"];

interface SidebarProps {
  selected: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onSettings: () => void;
}

export function Sidebar({ selected, onSelect, onAdd, onSettings }: SidebarProps) {
  const devices = useApp((s) => s.devices);
  const name = useApp((s) => s.daemon.name);
  const buttonsLeft = useApp((s) => s.desktop?.buttons.side === "left");
  const paired = devices
    .filter((d) => d.pair === "paired")
    .sort(
      (a, b) =>
        Number(b.reachable) - Number(a.reachable) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.name.localeCompare(b.name),
    );
  const nearby = devices.filter((d) => d.pair !== "paired" && d.reachable);

  return (
    <Glass as="aside" radius={26} className="h-full" contentClassName="flex flex-col" aria-label="Devices">
      <header className="drag flex h-14 shrink-0 items-center gap-2 pr-3 pl-5">
        {buttonsLeft && <WindowButtons bare />}
        <h2 className="flex-1 text-head font-semibold">Devices</h2>
        <button type="button" className="btn btn-bare btn-round" aria-label="Add a device" title="Add a device" onClick={onAdd}>
          <Icon name="plus" size={17} />
        </button>
      </header>

      <nav className="scroll flex-1 px-2.5">
        <ul className="space-y-0.5">
          {paired.map((d) => (
            <Row key={d.id} device={d} on={d.id === selected} onSelect={onSelect} />
          ))}
        </ul>
        {!paired.length && <p className="px-3 py-2 text-foot text-ink/72">No paired devices yet.</p>}

        {nearby.length > 0 && (
          <>
            <h3 className="mt-5 mb-1 px-2.5 text-foot font-semibold text-ink/72">Nearby</h3>
            <ul className="space-y-0.5">
              {nearby.map((d) => (
                <Row key={d.id} device={d} on={d.id === selected} onSelect={onSelect} />
              ))}
            </ul>
          </>
        )}
      </nav>

      <footer className="m-2.5 flex items-center gap-3 rounded-[18px] bg-ink/6 py-2 pr-2 pl-3 [corner-shape:superellipse(1.4)]">
        <Icon name="device_desktop" size={20} className="opacity-80" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{name || "This computer"}</p>
          <p className="text-caption text-ink/72">This computer</p>
        </div>
        <button type="button" className="btn btn-bare btn-round" aria-label="Settings" title="Settings" onClick={onSettings}>
          <Icon name="gear_alt_fill" size={18} />
        </button>
      </footer>
    </Glass>
  );
}

function status(d: Device) {
  if (d.pair === "requested") return "Waiting for it to accept";
  if (d.pair === "incoming") return "Wants to pair";
  if (d.pair === "none") return "Not paired";
  if (!d.reachable) return "Out of reach";
  const n = d.notifications.length;
  return n ? `${n} notification${n === 1 ? "" : "s"}` : "Connected";
}

function Row({ device: d, on, onSelect }: { device: Device; on: boolean; onSelect: (id: string) => void }) {
  return (
    <li className="relative">
      <button
        type="button"
        aria-current={on || undefined}
        className={cn(
          "flex w-full items-center gap-3 rounded-[17px] py-2 pr-3 pl-2 text-left transition-colors [corner-shape:superellipse(1.4)]",
          on ? "bg-ink/11" : "hover:bg-ink/6",
          !d.reachable && !on && "opacity-75",
        )}
        onClick={() => onSelect(d.id)}
      >
        <span
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-[11px] transition-colors [corner-shape:superellipse(1.4)]",
            on ? "bg-accent text-white shadow-[inset_0_1px_0.5px_rgb(255_255_255/0.4)]" : "bg-ink/10",
          )}
        >
          <Icon name={DEVICE_GLYPH[d.kind]} size={21} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{d.name}</span>
          <span className="block truncate text-caption text-ink/72">{status(d)}</span>
        </span>
        {d.pair === "paired" && d.reachable && d.battery && <Battery {...d.battery} />}
      </button>
      {d.pair === "none" && (
        <button
          type="button"
          className="btn absolute top-1/2 right-2.5 h-7 -translate-y-1/2 px-3 text-foot"
          onClick={() => {
            onSelect(d.id);
            act({ type: "pair", device: d.id });
          }}
        >
          Pair
        </button>
      )}
    </li>
  );
}
