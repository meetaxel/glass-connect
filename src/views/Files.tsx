import { useEffect, useRef, useState } from "react";
import { act, backend, useApp } from "@/backend/store";
import type { Device, FileEntry, Transfer } from "@/backend/types";
import { Glass } from "@/glass/Glass";
import { FolderIcon, Icon, PageIcon, Ring } from "@/icons/Icon";
import { ago, bytes, shorten, stamp } from "@/lib/format";
import { Blank } from "./States";

export function Files({ device }: { device: Device }) {
  const transfers = useApp((s) => s.transfers);
  const mine = transfers.filter((t) => t.device === device.id || t.device === null);
  if (!device.reachable) return <Blank icon="folder_fill" title={`${device.name} is out of reach`} text="Its files show up here when it is back on the network." />;
  return (
    <div className="flex h-full gap-3 max-[980px]:flex-col max-[760px]:h-auto">
      <Browser device={device} />
      <Glass as="section" radius={30} className="w-[272px] shrink-0 max-[980px]:w-full" contentClassName="flex min-h-0 flex-col" aria-label="Transfers">
        <div className="p-4">
          <h2 className="font-semibold">Send files</h2>
          <p className="mt-0.5 text-foot text-ink/70">Drop them anywhere in this window.</p>
          <button type="button" className="btn btn-accent mt-3 w-full" onClick={() => act({ type: "choose-files", device: device.id })}>
            Choose files
          </button>
        </div>
        <ul className="scroll flex-1 border-t-[0.5px] border-ink/16 px-4 py-2">
          {mine.map((t) => (
            <TransferRow key={t.id} transfer={t} />
          ))}
          {!mine.length && <li className="py-3 text-foot text-ink/70">Files you send and receive are listed here.</li>}
        </ul>
      </Glass>
    </div>
  );
}

const STATE_TEXT = { running: "", done: "", failed: "Failed", cancelled: "Cancelled" };

function TransferRow({ transfer: t }: { transfer: Transfer }) {
  const running = t.state === "running";
  const detail = running
    ? [t.progress !== null && `${Math.round(t.progress * 100)}%`, t.speed > 0 && `${bytes(t.speed)}/s`].filter(Boolean).join(", ")
    : [STATE_TEXT[t.state], t.total > 0 && bytes(t.total), ago(t.started)].filter(Boolean).join(", ");
  return (
    <li className="flex items-center gap-3 py-2">
      <Ring progress={running ? t.progress : t.state === "done" ? 1 : 0} size={32}>
        <Icon name={t.direction === "send" ? "arrow_up" : "arrow_down"} size={14} />
      </Ring>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-foot font-semibold">{t.name}</span>
        <span className="block text-caption text-ink/70 tabular-nums">{detail}</span>
      </span>
      {running && t.cancellable && (
        <button type="button" className="btn btn-round size-7" aria-label={`Cancel ${t.name}`} onClick={() => act({ type: "cancel-transfer", id: t.id })}>
          <Icon name="xmark" size={11} />
        </button>
      )}
      {t.path && t.state === "done" && (
        <button type="button" className="btn h-7 px-2.5 text-caption" onClick={() => act({ type: "open-path", path: t.path! })}>
          Open
        </button>
      )}
    </li>
  );
}

function Browser({ device }: { device: Device }) {
  const { storage } = device;
  const [path, setPath] = useState<string | null>(null);
  const [entries, setEntries] = useState<FileEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const available = device.features.some((f) => f.id === "kdeconnect_sftp" && f.active);

  // Open the storage by itself once per visit. After that, only the button asks.
  const asked = useRef("");
  useEffect(() => {
    if (!available) asked.current = "";
    if (!available || storage.mounted || storage.mounting || storage.error || asked.current === device.id) return;
    asked.current = device.id;
    act({ type: "mount", device: device.id });
  }, [available, device.id, storage.mounted, storage.mounting, storage.error]);

  const here = path ?? storage.places[0]?.path ?? null;
  useEffect(() => {
    if (!here || !storage.mounted) return;
    let live = true;
    setEntries(null);
    setFailed(false);
    backend.list(device.id, here).then(
      (list) => live && setEntries(list),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [device.id, here, storage.mounted]);

  const place = [...storage.places].sort((a, b) => b.path.length - a.path.length).find((p) => here === p.path || here?.startsWith(p.path + "/"));
  const crumbs = here && place ? here.slice(place.path.length).split("/").filter(Boolean) : [];
  const upTo = (n: number) => [place!.path, ...crumbs.slice(0, n)].join("/");

  let body;
  if (!available) {
    body = <Note title="File access is off" text={`Turn on “File access” in the options for ${device.name} to browse it here.`} />;
  } else if (storage.error) {
    body = (
      <Note title="The phone's storage did not open" text={storage.error}>
        <button type="button" className="btn btn-accent mt-4" onClick={() => act({ type: "mount", device: device.id })}>
          Try again
        </button>
      </Note>
    );
  } else if (!storage.mounted && !storage.mounting && asked.current === device.id) {
    body = (
      <Note title="Its storage is closed" text="Open it to browse the files on this device.">
        <button type="button" className="btn btn-accent mt-4" onClick={() => act({ type: "mount", device: device.id })}>
          Open storage
        </button>
      </Note>
    );
  } else if (!storage.mounted || (!entries && !failed)) {
    body = (
      <div className="grid h-full place-items-center">
        <Ring progress={null} size={34} />
      </div>
    );
  } else if (failed) {
    body = <Note title="This folder did not open" text="The phone may have refused access or dropped off the network." />;
  } else if (!entries!.length) {
    body = <Note title="Empty folder" text="There is nothing in here." />;
  } else if (entries!.every((e) => e.kind === "image" && e.thumbnail)) {
    // A folder of nothing but pictures is easier to scan as pictures.
    body = (
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] gap-2.5 px-1">
        {entries!.map((entry) => (
          <li key={entry.path}>
            <button
              type="button"
              aria-label={entry.name}
              title={`${entry.name}\n${bytes(entry.size)}, ${stamp(entry.modified)}`}
              className="block w-full overflow-hidden rounded-[20px] shadow-[0_3px_10px_-2px_rgb(0_20_30/0.3),0_0_0_0.5px_rgb(0_20_30/0.12)] transition-[scale] duration-500 [corner-shape:superellipse(1.4)] [transition-timing-function:var(--spring)] hover:scale-[1.035] active:scale-[0.98]"
              onClick={() => act({ type: "open-path", path: entry.path })}
            >
              <img src={entry.thumbnail!} alt="" loading="lazy" className="aspect-square w-full object-cover" />
            </button>
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-x-2 gap-y-3">
        {entries!.map((entry) => (
          <li key={entry.path}>
            <button
              type="button"
              title={entry.kind === "folder" ? entry.name : `${entry.name}, ${bytes(entry.size)}`}
              className="flex w-full flex-col items-center gap-2 rounded-[18px] p-2 hover:bg-ink/8"
              onClick={() => (entry.kind === "folder" ? setPath(entry.path) : act({ type: "open-path", path: entry.path }))}
            >
              <span className="grid h-[84px] place-items-center">
                {entry.kind === "folder" ? (
                  <FolderIcon size={78} />
                ) : entry.thumbnail ? (
                  <img
                    src={entry.thumbnail}
                    alt=""
                    loading="lazy"
                    className="size-[84px] rounded-[14px] object-cover shadow-[0_2px_8px_rgb(0_20_30/0.22),0_0_0_0.5px_rgb(0_20_30/0.1)]"
                  />
                ) : (
                  <PageIcon entry={entry} size={58} />
                )}
              </span>
              <span className="line-clamp-2 w-full text-center text-foot leading-tight font-medium [overflow-wrap:anywhere]">{shorten(entry.name)}</span>
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Glass as="section" radius={30} className="min-h-0 min-w-0 flex-1 max-[760px]:min-h-[420px]" contentClassName="flex min-h-0 flex-col" aria-label="Files on the phone">
      <header className="flex h-14 shrink-0 items-center gap-1 px-3">
        {storage.places.map((p) => (
          <button
            key={p.path}
            type="button"
            aria-pressed={p === place}
            className={p === place ? "btn h-8" : "btn btn-bare h-8 text-ink/75"}
            onClick={() => setPath(p.path)}
          >
            {p.name}
          </button>
        ))}
        {crumbs.map((c, i) => (
          <span key={i} className="flex min-w-0 items-center">
            <Icon name="chevron_right" size={11} className="opacity-60" />
            <button type="button" className="btn btn-bare h-8 min-w-0 px-2" disabled={i === crumbs.length - 1} style={{ opacity: 1 }} onClick={() => setPath(upTo(i + 1))}>
              <span className="truncate">{c}</span>
            </button>
          </span>
        ))}
        {storage.mounted && here && (
          <button type="button" className="btn btn-bare ml-auto h-8 text-ink/75" onClick={() => act({ type: "open-path", path: here })}>
            <Icon name="arrow_up_right" size={13} />
            Open in Files
          </button>
        )}
      </header>
      <div className="scroll-thin min-h-0 flex-1 rounded-b-[30px] px-3 pb-4">{body}</div>
    </Glass>
  );
}

function Note({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="grid h-full place-content-center justify-items-center px-8 text-center">
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 max-w-80 text-ink/70">{text}</p>
      {children}
    </div>
  );
}
