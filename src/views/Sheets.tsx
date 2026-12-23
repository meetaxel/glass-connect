import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { act, backend, useApp } from "@/backend/store";
import type { Device } from "@/backend/types";
import { Sheet } from "@/controls/Sheet";
import { Slider } from "@/controls/Slider";
import { Tabs } from "@/controls/Tabs";
import { Toggle } from "@/controls/Toggle";
import { DeviceArt } from "@/icons/DeviceArt";
import { Icon } from "@/icons/Icon";
import { featureText, groupFeatures } from "@/lib/features";
import { setPrefs, usePrefs, useTone, type ToneChoice, type WallpaperChoice } from "@/lib/prefs";
import { PICTURES } from "@/lib/wallpapers";
import { cn } from "@/utils/cn";
import { AddSteps, Key } from "./States";

export type SheetName = "options" | "settings" | "add" | "about";

interface SheetProps {
  open: boolean;
  onClose: () => void;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5 first:mt-0">
      <h3 className="mb-1.5 px-1 text-foot font-semibold text-ink/75">{title}</h3>
      {children}
    </section>
  );
}

const Body = ({ children }: { children: ReactNode }) => <div className="scroll-thin min-h-0 flex-1 px-6 pb-6">{children}</div>;

/* ---------- One device ---------- */

export function OptionsSheet({ device, open, onClose }: SheetProps & { device: Device | null }) {
  const [sure, setSure] = useState(false);
  useEffect(() => setSure(false), [open]);
  if (!device) return null;
  return (
    <Sheet open={open} onClose={onClose} title={device.name} width={520}>
      <Body>
        {groupFeatures(device.features).map((group) => (
          <Section key={group.title} title={group.title}>
            <div className="rows">
              {group.items.map((f) => {
                const text = featureText(f.id);
                return (
                  <div key={f.id} className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{text.name}</p>
                      {text.detail && <p className="text-foot text-ink/72">{text.detail}</p>}
                    </div>
                    {text.options && f.enabled && (
                      <button
                        type="button"
                        className="btn btn-bare btn-round"
                        aria-label={`Settings for ${text.name}`}
                        title="Open in KDE Connect settings"
                        onClick={() => act({ type: "configure-feature", device: device.id, feature: f.id })}
                      >
                        <Icon name="gear_alt_fill" size={16} className="opacity-75" />
                      </button>
                    )}
                    <Toggle
                      label={text.name}
                      checked={f.enabled}
                      onChange={(enabled) => act({ type: "set-feature", device: device.id, feature: f.id, enabled })}
                    />
                  </div>
                );
              })}
            </div>
          </Section>
        ))}
        <Section title="Pairing">
          <div className="rows">
            {device.verificationKey && (
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">Verification key</span>
                <span className="font-medium tracking-wide text-ink/75 tabular-nums select-text">{device.verificationKey.replace(/(.{4})(?=.)/g, "$1 ")}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium">{sure ? `Stop sharing with ${device.name}?` : "Unpair this device"}</span>
              <span className="flex gap-2">
                {sure && (
                  <button type="button" className="btn h-8" onClick={() => setSure(false)}>
                    Keep
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-warn h-8"
                  onClick={() => {
                    if (!sure) return setSure(true);
                    act({ type: "unpair", device: device.id });
                    onClose();
                  }}
                >
                  Unpair
                </button>
              </span>
            </div>
          </div>
        </Section>
      </Body>
    </Sheet>
  );
}

/* ---------- App settings ---------- */

const TONES: { id: ToneChoice; label: string }[] = [
  { id: "auto", label: "Automatic" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

export function SettingsSheet({ open, onClose, onAbout }: SheetProps & { onAbout: () => void }) {
  const prefs = usePrefs();
  const tone = useTone();
  const daemon = useApp((s) => s.daemon);
  const desktop = useApp((s) => s.desktop);

  const choices: { id: WallpaperChoice; name: string; src: string }[] = Object.entries(PICTURES).map(([id, p]) => ({
    id: id as WallpaperChoice,
    name: p.name,
    src: p.thumb[tone],
  }));
  if (desktop?.wallpaper) choices.unshift({ id: "desktop", name: "Your desktop", src: desktop.wallpaper });
  const chosen = prefs.wallpaper === "desktop" && !desktop?.wallpaper ? "delta" : prefs.wallpaper;

  return (
    <Sheet open={open} onClose={onClose} title="Settings" width={500}>
      <Body>
        <Section title="Look">
          <div className="rows">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium">Appearance</span>
              <Tabs look="inset" label="Appearance" items={TONES} value={prefs.tone} onChange={(t) => setPrefs({ tone: t })} />
            </div>
            <div>
              <Slider
                label="Glass"
                value={prefs.tint}
                max={1}
                text={(v) => (v < 0.35 ? "Clear" : v > 0.65 ? "Tinted" : "Balanced")}
                onInput={(tint) => setPrefs({ tint })}
                from={<span className="font-medium">Clear</span>}
                to={<span className="font-medium">Tinted</span>}
              />
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(88px,1fr))] gap-3 !py-3">
              {choices.map((c) => (
                <button key={c.id} type="button" aria-pressed={chosen === c.id} className="group rounded-[16px] text-center" onClick={() => setPrefs({ wallpaper: c.id })}>
                  <img
                    src={c.src}
                    alt=""
                    className={cn(
                      "aspect-[8/5] w-full rounded-[14px] object-cover transition-shadow",
                      chosen === c.id ? "shadow-[0_0_0_2.5px_var(--accent)]" : "shadow-[0_0_0_0.5px_rgb(var(--ink)/0.25)]",
                    )}
                  />
                  <span className="mt-1.5 block text-foot font-medium">{c.name}</span>
                </button>
              ))}
            </div>
          </div>
        </Section>

        <Section title="This computer">
          <div className="rows">
            <NameField name={daemon.name} />
            {desktop && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium">Start when you log in</span>
                  <Toggle label="Start when you log in" checked={desktop.startAtLogin} onChange={(startAtLogin) => act({ type: "set-desktop", startAtLogin })} />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium">Stay in the top bar when closed</span>
                  <Toggle label="Stay in the top bar when closed" checked={desktop.keepInTray} onChange={(keepInTray) => act({ type: "set-desktop", keepInTray })} />
                </div>
              </>
            )}
          </div>
        </Section>

        <Section title="Devices on other networks">
          <Addresses />
        </Section>

        {backend.kind === "demo" && (
          <Section title="Try it">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["call", "Incoming call"],
                  ["message", "New message"],
                  ["pair", "Pairing request"],
                ] as const
              ).map(([what, label]) => (
                <button
                  key={what}
                  type="button"
                  className="btn"
                  onClick={() => {
                    onClose();
                    act({ type: "simulate", what });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </Section>
        )}

        <p className="mt-6 px-1 text-foot text-ink/72">
          {backend.kind === "demo" ? (
            <>
              You are looking at simulated devices.{" "}
              <button type="button" className="rounded font-medium text-ink underline underline-offset-2" onClick={onAbout}>
                Get the desktop app
              </button>
            </>
          ) : (
            `Glass Connect ${desktop?.version ?? ""}${daemon.version ? `, on KDE Connect ${daemon.version}` : ""}`
          )}
        </p>
      </Body>
    </Sheet>
  );
}

function NameField({ name }: { name: string }) {
  const [value, setValue] = useState(name);
  useEffect(() => setValue(name), [name]);
  const save = () => {
    const next = value.trim();
    if (next && next !== name) act({ type: "set-name", name: next });
    else setValue(name);
  };
  return (
    <form
      className="flex items-center gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label htmlFor="computer-name" className="font-medium">
        Name others see
      </label>
      <span className="field min-h-9 flex-1">
        <input id="computer-name" value={value} maxLength={32} onChange={(e) => setValue(e.target.value)} onBlur={save} />
      </span>
    </form>
  );
}

function Addresses() {
  const addresses = useApp((s) => s.daemon.addresses);
  const [value, setValue] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    const next = value.trim();
    if (!next || addresses.includes(next)) return;
    act({ type: "set-addresses", addresses: [...addresses, next] });
    setValue("");
  };
  return (
    <>
      <p className="mb-2 px-1 text-foot text-ink/72">For a VPN, or a network that blocks discovery. Enter an IP address or host name.</p>
      {addresses.length > 0 && (
        <ul className="rows mb-2">
          {addresses.map((a) => (
            <li key={a} className="flex items-center justify-between gap-3">
              <span className="truncate font-medium select-text">{a}</span>
              <button
                type="button"
                className="btn btn-round size-7"
                aria-label={`Remove ${a}`}
                onClick={() => act({ type: "set-addresses", addresses: addresses.filter((x) => x !== a) })}
              >
                <Icon name="minus" size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="flex gap-2" onSubmit={add}>
        <span className="field min-h-9 flex-1">
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="192.168.1.20" aria-label="IP address or host name" />
        </span>
        <button type="submit" className="btn h-9" disabled={!value.trim()}>
          Add
        </button>
      </form>
    </>
  );
}

/* ---------- Adding a device ---------- */

export function AddSheet({ open, onClose }: SheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title="Add a device" width={460}>
      <Body>
        <AddSteps />
        <div className="mt-7">
          <Section title="Not on this network?">
            <Addresses />
          </Section>
        </div>
      </Body>
    </Sheet>
  );
}

/* ---------- Pairing request ---------- */

export function IncomingPair() {
  const device = useApp((s) => s.devices.find((d) => d.pair === "incoming") ?? null);
  // Keep the last request around while the sheet animates out.
  const [shown, setShown] = useState<Device | null>(device);
  useEffect(() => {
    if (device) setShown(device);
  }, [device]);
  const d = device ?? shown;
  const decline = () => d && act({ type: "reject-pair", device: d.id });
  return (
    <Sheet open={!!device} onClose={decline} title="Pairing request" alert width={390}>
      {d && (
        <div className="flex flex-col items-center px-8 py-8 text-center">
          <DeviceArt kind={d.kind} seed={d.id} size={104} />
          <h2 className="mt-3 text-title font-semibold">{d.name} wants to pair</h2>
          <p className="mt-1.5 mb-5 text-ink/75">Accept only if it shows the same key.</p>
          {d.verificationKey && <Key value={d.verificationKey} />}
          <div className="mt-6 grid w-full grid-cols-2 gap-2.5">
            <button type="button" className="btn h-11" onClick={decline}>
              Decline
            </button>
            <button type="button" className="btn btn-accent h-11" onClick={() => act({ type: "accept-pair", device: d.id })}>
              Pair
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/* ---------- About, in the browser ---------- */

export function AboutSheet({ open, onClose }: SheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title="These devices are simulated" width={470}>
      <Body>
        <p className="text-ink/80">
          A web page cannot reach your phone, so this preview runs on made-up devices. The desktop app is this same interface, connected to
          the KDE Connect service on your computer.
        </p>
        <h3 className="mt-5 mb-2 font-semibold">Install it on Ubuntu</h3>
        <pre className="rounded-[18px] bg-ink/8 px-4 py-3.5 font-mono text-foot leading-relaxed select-text">{"cd desktop\n./install.sh"}</pre>
        <p className="mt-3 text-foot text-ink/75">
          The script adds KDE Connect if you do not have it, builds a .deb package from this project and installs it. KDE Connect itself is
          left as it is.
        </p>
      </Body>
    </Sheet>
  );
}
