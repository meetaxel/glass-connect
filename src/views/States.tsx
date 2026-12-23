import { useState } from "react";
import { act, useApp } from "@/backend/store";
import type { Device } from "@/backend/types";
import { Glass } from "@/glass/Glass";
import { DeviceArt } from "@/icons/DeviceArt";
import { Icon, Ring, type GlyphName } from "@/icons/Icon";

export function Blank({ icon, title, text, busy }: { icon: GlyphName; title: string; text: string; busy?: boolean }) {
  return (
    <div className="grid h-full min-h-80 place-items-center">
      <Glass radius={34} className="w-[min(400px,100%)]" contentClassName="flex flex-col items-center px-8 py-9 text-center">
        {busy ? <Ring progress={null} size={40} /> : <Icon name={icon} size={42} className="opacity-85" />}
        <h1 className="mt-4 text-head font-semibold">{title}</h1>
        <p className="mt-1 text-ink/72">{text}</p>
      </Glass>
    </div>
  );
}

export function Unreachable({ device }: { device: Device }) {
  return (
    <Glass as="section" radius={34} contentClassName="p-7">
      <h2 className="text-title font-semibold">{device.name} is out of reach</h2>
      <p className="mt-2 max-w-[44ch] text-ink/75">
        It needs to be on the same network, with KDE Connect allowed to run in the background. This page picks up again by itself when it
        comes back.
      </p>
      <div className="mt-5 flex gap-2">
        <button type="button" className="btn btn-accent" onClick={() => act({ type: "search" })}>
          Search again
        </button>
      </div>
    </Glass>
  );
}

const pretty = (key: string) => key.replace(/(.{4})(?=.)/g, "$1 ");

export function Key({ value }: { value: string }) {
  return (
    <p className="rounded-[20px] bg-ink/8 px-6 py-3 text-center text-[1.75rem] leading-tight font-semibold tracking-[0.08em] tabular-nums select-text">
      {pretty(value)}
    </p>
  );
}

/** Shown in place of the tabs while a device is not paired yet. */
export function Pairing({ device }: { device: Device }) {
  const waiting = device.pair === "requested";
  return (
    <div className="grid h-full min-h-96 place-items-center">
      <Glass as="section" radius={38} className="w-[min(420px,100%)]" contentClassName="flex flex-col items-center px-9 py-9 text-center" aria-label={`Pair with ${device.name}`}>
        <DeviceArt kind={device.kind} seed={device.id} size={128} />
        {waiting ? (
          <>
            <h1 className="mt-4 text-title font-semibold">Accept on {device.name}</h1>
            <p className="mt-1.5 mb-5 text-ink/75">Before you do, check that it shows the same key.</p>
            {device.verificationKey && <Key value={device.verificationKey} />}
            <button type="button" className="btn mt-6" onClick={() => act({ type: "reject-pair", device: device.id })}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <h1 className="mt-4 text-title font-semibold">Pair with {device.name}</h1>
            <p className="mt-1.5 text-ink/75">
              Paired devices share files, the clipboard and notifications over an encrypted link. You can turn off any of it later.
            </p>
            <button type="button" className="btn btn-accent mt-6 px-7" disabled={!device.reachable} onClick={() => act({ type: "pair", device: device.id })}>
              Pair
            </button>
          </>
        )}
      </Glass>
    </div>
  );
}

const INSTALL = "sudo apt install kdeconnect";

/** No device to show: the service is missing, stopped, or has found nobody. */
export function Welcome() {
  const daemon = useApp((s) => s.daemon);
  const [copied, setCopied] = useState(false);

  if (daemon.status === "connecting") return <Blank icon="link" title="Connecting" text="Looking for the KDE Connect service." busy />;

  return (
    <div className="grid h-full min-h-96 place-items-center">
      <Glass as="section" radius={38} className="w-[min(460px,100%)]" contentClassName="px-9 py-9">
        {daemon.status === "missing" ? (
          <>
            <h1 className="text-title font-semibold">KDE Connect is not installed</h1>
            <p className="mt-2 text-ink/75">Glass Connect is a face for the KDE Connect service, which does the actual work. Install it from a terminal:</p>
            <div className="field mt-4 pr-1">
              <code className="flex-1 truncate font-mono text-foot select-text">{INSTALL}</code>
              <button type="button" className="btn h-8" onClick={() => navigator.clipboard?.writeText(INSTALL).then(() => setCopied(true))}>
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <button type="button" className="btn btn-accent mt-5" onClick={() => act({ type: "start-daemon" })}>
              Check again
            </button>
          </>
        ) : daemon.status === "stopped" ? (
          <>
            <h1 className="text-title font-semibold">KDE Connect is not running</h1>
            <p className="mt-2 text-ink/75">The service is installed but nothing answers. Your devices show up as soon as it starts.</p>
            <button type="button" className="btn btn-accent mt-5" onClick={() => act({ type: "start-daemon" })}>
              Start it
            </button>
          </>
        ) : (
          <>
            <h1 className="text-title font-semibold">Bring a phone over</h1>
            <AddSteps />
          </>
        )}
      </Glass>
    </div>
  );
}

export function AddSteps() {
  return (
    <>
      <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-ink/80 marker:font-semibold marker:text-ink">
        <li>Install KDE Connect on the phone, from Google Play, F-Droid or the App Store.</li>
        <li>Put it on the same network as this computer.</li>
        <li>Open the app. The phone appears in the sidebar under Nearby.</li>
      </ol>
      <button type="button" className="btn btn-accent mt-5" onClick={() => act({ type: "search" })}>
        Search again
      </button>
    </>
  );
}
