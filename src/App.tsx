import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { act, backend, useApp } from "@/backend/store";
import { pathOf } from "@/backend/desktop";
import type { Device } from "@/backend/types";
import { Tabs } from "@/controls/Tabs";
import { sampleBackdrop } from "@/glass/backdrop";
import { Glass } from "@/glass/Glass";
import { Icon } from "@/icons/Icon";
import { useMedia, usePrefs, useTone } from "@/lib/prefs";
import { wallpaperFor } from "@/lib/wallpapers";
import { Activity } from "@/views/Activity";
import { Control } from "@/views/Control";
import { Files } from "@/views/Files";
import { Messages } from "@/views/Messages";
import { AboutSheet, AddSheet, IncomingPair, OptionsSheet, SettingsSheet, type SheetName } from "@/views/Sheets";
import { Sidebar } from "@/views/Sidebar";
import { Pairing, Welcome } from "@/views/States";
import { Toolbar, viewsFor, type View } from "@/views/Toolbar";
import { Trackpad } from "@/views/Trackpad";

export default function App() {
  const devices = useApp((s) => s.devices);
  const narrow = useMedia("(max-width: 920px)");
  const phone = useMedia("(max-width: 760px)");
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState<View>("control");
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [drawer, setDrawer] = useState(false);
  useAppearance();

  const paired = devices.filter((d) => d.pair === "paired");
  const near = paired.filter((d) => d.reachable);
  const device = devices.find((d) => d.id === picked) ?? near.find((d) => d.kind === "phone") ?? near[0] ?? paired[0] ?? null;
  const views = device ? viewsFor(device) : [];
  const shown = views.some((v) => v.id === view) ? view : "control";

  useShortcuts(views.map((v) => v.id), setView, () => setSheet("settings"));

  const sidebar = (
    <Sidebar
      selected={device?.id ?? null}
      onSelect={(id) => {
        setPicked(id);
        setDrawer(false);
      }}
      onAdd={() => {
        setSheet("add");
        setDrawer(false);
      }}
      onSettings={() => {
        setSheet("settings");
        setDrawer(false);
      }}
    />
  );

  return (
    <>
      <Wallpaper />
      <div className="fixed inset-0 flex gap-3.5 p-2.5">
        {!narrow && <div className="w-[252px] shrink-0">{sidebar}</div>}
        <main className="flex min-w-0 flex-1 flex-col gap-3">
          <Toolbar
            device={device}
            view={shown}
            onView={setView}
            narrow={narrow}
            phone={phone}
            onDevices={() => setDrawer(true)}
            onOptions={() => setSheet("options")}
            onAbout={() => setSheet("about")}
          />
          <div key={device?.id} className="scroll -m-2.5 min-h-0 flex-1 p-2.5 max-[760px]:pb-28">
            {!device ? <Welcome /> : device.pair !== "paired" ? <Pairing device={device} /> : <ViewStage view={shown} device={device} />}
          </div>
        </main>
      </div>

      {phone && device?.pair === "paired" && views.length > 1 && (
        <div className="fixed inset-x-0 bottom-5 z-20 flex justify-center">
          <Tabs look="dock" label="View" items={views} value={shown} onChange={setView} />
        </div>
      )}

      <AnimatePresence>
        {narrow && drawer && (
          <div key="drawer" className="fixed inset-0 z-30">
            <motion.div
              className="absolute inset-0 bg-[rgb(0_14_22/0.28)]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawer(false)}
            />
            <motion.div
              className="absolute inset-y-2.5 left-2.5 w-[272px]"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: "spring", stiffness: 380, damping: 36 }}
            >
              {sidebar}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <Activity raised={phone} />
      {device?.pair === "paired" && device.reachable && <DropTarget device={device} />}
      <OptionsSheet device={device} open={sheet === "options" && device?.pair === "paired"} onClose={() => setSheet(null)} />
      <SettingsSheet open={sheet === "settings"} onClose={() => setSheet(null)} onAbout={() => setSheet("about")} />
      <AddSheet open={sheet === "add"} onClose={() => setSheet(null)} />
      <AboutSheet open={sheet === "about"} onClose={() => setSheet(null)} />
      <IncomingPair />
    </>
  );
}

function ViewStage({ view, device }: { view: View; device: Device }) {
  const Current = { control: Control, messages: Messages, files: Files, trackpad: Trackpad }[view];
  return (
    <motion.div
      key={view}
      className="h-full max-[760px]:h-auto"
      initial={{ scale: 0.975, y: 8, "--mat": 0.2 } as never}
      animate={{ scale: 1, y: 0, "--mat": 1 } as never}
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
    >
      <Current device={device} />
    </motion.div>
  );
}

/* ---------- Backdrop ---------- */

function Wallpaper() {
  const tone = useTone();
  const { wallpaper } = usePrefs();
  const desktop = useApp((s) => s.desktop?.wallpaper);
  const src = wallpaperFor(wallpaper, tone, desktop);
  const [layers, setLayers] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    // Swap only once the picture is decoded, so there is never a blank frame.
    sampleBackdrop(src).then(
      () => live && setLayers((l) => (l[l.length - 1] === src ? l : [...l.slice(-1), src])),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [src]);

  return layers.map((layer, i) => (
    <div
      key={layer}
      aria-hidden
      className={i > 0 ? "wallpaper wallpaper-new" : "wallpaper"}
      style={{ backgroundImage: `url("${layer}")` }}
      onAnimationEnd={() => setLayers((l) => l.slice(-1))}
    />
  ));
}

/** Puts tone, tint and accent on the root element, where the styles read them. */
function useAppearance() {
  const tone = useTone();
  const { tint } = usePrefs();
  const accent = useApp((s) => s.desktop?.accent);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.tone = tone;
    root.style.setProperty("--tint", tint === 0.5 ? "" : String(0.55 + tint * 0.9));
    root.style.setProperty("--accent", accent ?? "");
  }, [tone, tint, accent]);
}

function useShortcuts(views: View[], onView: (view: View) => void, onSettings: () => void) {
  const latest = useRef({ views, onView, onSettings });
  latest.current = { views, onView, onSettings };
  useEffect(() => {
    if (backend.kind !== "desktop") return;
    const keys = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const view = latest.current.views[Number(e.key) - 1];
      if (view) latest.current.onView(view);
      else if (e.key === ",") latest.current.onSettings();
      else if (e.key === "w" || e.key === "q") act({ type: "window", command: "close" });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
}

/* ---------- Dropping files ---------- */

function DropTarget({ device }: { device: Device }) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let depth = 0;
    const carries = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => {
      if (!carries(e)) return;
      depth++;
      setOver(true);
    };
    const leave = (e: DragEvent) => carries(e) && --depth <= 0 && setOver(false);
    const hover = (e: DragEvent) => carries(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!carries(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      const files = [...e.dataTransfer!.files].map((f) => ({ name: f.name, path: pathOf(f), size: f.size }));
      if (files.length) act({ type: "share-files", device: device.id, files });
    };
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].map((f) => ({ name: f.name, path: pathOf(f), size: f.size }));
      if (files.some((f) => f.path || backend.kind === "demo")) act({ type: "share-files", device: device.id, files });
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", hover);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", hover);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
    };
  }, [device.id]);

  return (
    <AnimatePresence>
      {over && (
        <div key="drop" className="pointer-events-none fixed inset-0 z-50 grid place-items-center">
          <motion.div
            className="absolute inset-0 bg-[rgb(0_14_22/0.35)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
          <motion.div
            className="relative"
            initial={{ scale: 0.7, "--mat": 0 } as never}
            animate={{ scale: 1, "--mat": 1 } as never}
            exit={{ scale: 0.85, "--mat": 0 } as never}
            transition={{ type: "spring", stiffness: 420, damping: 24 }}
          >
            <Glass material="clear" radius="full" optics={{ bezel: 60, depth: 90, blur: 10 }} className="size-[260px]" contentClassName="grid place-content-center justify-items-center gap-3 px-8 text-center">
              <Icon name="tray_arrow_down_fill" size={52} />
              <p className="text-head font-semibold">Drop to send to {device.name}</p>
            </Glass>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
