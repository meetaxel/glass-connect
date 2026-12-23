import { act, backend, isActive, useApp } from "@/backend/store";
import type { Device } from "@/backend/types";
import { Tabs, type TabItem } from "@/controls/Tabs";
import { Glass } from "@/glass/Glass";
import { DeviceArt } from "@/icons/DeviceArt";
import { Icon, type GlyphName } from "@/icons/Icon";
import { cn } from "@/utils/cn";

export type View = "control" | "messages" | "files" | "trackpad";

/** Only the views this device can actually fill. */
export function viewsFor(device: Device): TabItem<View>[] {
  const has = (id: string) => device.features.some((f) => f.id === `kdeconnect_${id}` && f.enabled);
  const views: TabItem<View>[] = [{ id: "control", label: "Control", icon: "square_grid_2x2_fill" }];
  if (has("sms"))
    views.push({
      id: "messages",
      label: "Messages",
      icon: "chat_bubble_2_fill",
      badge: isActive(device, "kdeconnect_sms") && device.conversations?.some((c) => c.unread),
    });
  if (has("sftp") || has("share")) views.push({ id: "files", label: "Files", icon: "folder_fill" });
  if (has("remotecontrol")) views.push({ id: "trackpad", label: "Trackpad", icon: "hand_draw_fill" });
  return views;
}

interface ToolbarProps {
  device: Device | null;
  view: View;
  onView: (view: View) => void;
  narrow: boolean;
  phone: boolean;
  onDevices: () => void;
  onOptions: () => void;
  onAbout: () => void;
}

export function Toolbar({ device, view, onView, narrow, phone, onDevices, onOptions, onAbout }: ToolbarProps) {
  const buttonsRight = useApp((s) => s.desktop?.buttons.side === "right");
  const paired = device?.pair === "paired";
  return (
    <header className="drag relative z-20 grid h-[46px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3">
      <div className="flex min-w-0">
        {narrow && (
          <Glass as="button" radius="full" className="h-[46px] min-w-0" contentClassName="flex items-center gap-1.5 pr-4 pl-2.5" aria-label="Show devices" onClick={onDevices}>
            <DeviceArt kind={device?.kind ?? "phone"} seed={device?.id} size={30} />
            {phone && <b className="truncate font-semibold">{device?.name ?? "Devices"}</b>}
            <Icon name="chevron_down" size={12} className="opacity-70" />
          </Glass>
        )}
      </div>

      {paired && !phone ? <Tabs label="View" items={viewsFor(device)} value={view} onChange={onView} /> : <span />}

      <div className="flex justify-end gap-2.5">
        {backend.kind === "demo" && (
          <Glass as="button" radius="full" className="h-[46px]" contentClassName="flex items-center gap-2 px-4 font-[560]" onClick={onAbout}>
            <Icon name="info_circle_fill" size={17} />
            <span className="max-[1120px]:sr-only">Simulated</span>
          </Glass>
        )}
        {paired && (
          <Glass
            as="button"
            radius="full"
            className="size-[46px] [--press:1.08]"
            contentClassName="grid place-items-center"
            aria-label={`Options for ${device.name}`}
            title={`Options for ${device.name}`}
            onClick={onOptions}
          >
            <Icon name="slider_horizontal_3" size={20} />
          </Glass>
        )}
        {buttonsRight && (
          <Glass radius="full" className="h-[46px]" contentClassName="flex items-center px-1.5">
            <WindowButtons />
          </Glass>
        )}
      </div>
    </header>
  );
}

const GLYPH: Record<string, GlyphName> = { minimize: "minus", maximize: "square", close: "xmark" };
const LABEL: Record<string, string> = { minimize: "Minimise", maximize: "Maximise", close: "Close" };

/** Window buttons, in the order and on the side GNOME is set to. */
export function WindowButtons({ bare }: { bare?: boolean }) {
  const order = useApp((s) => s.desktop?.buttons.order);
  return (
    <div className={cn("flex gap-0.5", bare && "-ml-2")}>
      {order?.map((command) => (
        <button
          key={command}
          type="button"
          aria-label={LABEL[command]}
          className={cn("btn btn-bare btn-round", command === "close" && "hover:!bg-[var(--warn)] hover:text-white")}
          onClick={() => act({ type: "window", command })}
        >
          <Icon name={GLYPH[command]} size={command === "maximize" ? 13 : 15} />
        </button>
      ))}
    </div>
  );
}
