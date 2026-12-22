import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { act, backend, isActive } from "@/backend/store";
import type { Device, Media } from "@/backend/types";
import { Menu } from "@/controls/Sheet";
import { Capsule, Scrubber } from "@/controls/Slider";
import { Glass } from "@/glass/Glass";
import { Icon, type GlyphName } from "@/icons/Icon";
import { clock, isLink } from "@/lib/format";
import { cn } from "@/utils/cn";
import { Phone } from "./Phone";
import { Unreachable } from "./States";

export function Control({ device }: { device: Device }) {
  return (
    <div className="control">
      <Phone device={device} />
      <div className="control-modules">{device.reachable ? <Modules device={device} /> : <Unreachable device={device} />}</div>
    </div>
  );
}

function Modules({ device }: { device: Device }) {
  const { id, name } = device;
  const can = (feature: string) => isActive(device, `kdeconnect_${feature}`);
  const sink = device.sinks.find((s) => !s.muted) ?? device.sinks[0];

  return (
    <div className="modules" style={device.commands.length ? ({ "--more": "126px" } as CSSProperties) : undefined}>
      {can("mprisremote") && <NowPlaying device={id} media={device.media} />}

      {sink ? (
        <div className="span-tall">
          <Capsule
            label={`${sink.label} volume`}
            icon="speaker_2_fill"
            value={sink.volume}
            max={sink.max}
            text={(v) => `${Math.round((v / sink.max) * 100)}%`}
            onInput={throttle((v) => act({ type: "sink-volume", device: id, sink: sink.name, volume: Math.round(v) }))}
          />
        </div>
      ) : (
        device.media && (
          <div className="span-tall">
            <Capsule
              label="Volume"
              icon="speaker_2_fill"
              value={device.media.volume}
              max={100}
              text={(v) => `${Math.round(v)}%`}
              onInput={throttle((v) => act({ type: "media-volume", device: id, volume: Math.round(v) }))}
            />
          </div>
        )
      )}

      {can("findmyphone") && (
        <Round
          icon="bell_fill"
          label={device.ringing ? "Ringing" : "Ring"}
          title={`Make ${name} ring`}
          active={device.ringing}
          onClick={() => act({ type: "ring", device: id })}
        />
      )}
      {can("lockdevice") && device.locked !== null && (
        <Round
          icon={device.locked ? "lock_fill" : "lock_open_fill"}
          label={device.locked ? "Locked" : "Lock"}
          title={device.locked ? `Unlock ${name}` : `Lock ${name}`}
          onClick={() => act({ type: "lock", device: id, locked: !device.locked })}
        />
      )}
      {can("photo") && (
        <Round
          icon="camera_fill"
          label="Camera"
          title={`Take a photo with ${name} and save it here`}
          onClick={() => act({ type: "take-photo", device: id })}
        />
      )}
      {can("clipboard") && <Clipboard device={device} />}
      {can("ping") && (
        <Round icon="dot_radiowaves_left_right" label="Ping" title={`Send a test notification to ${name}`} onClick={() => act({ type: "ping", device: id })} />
      )}
      {can("share") && (
        <Round icon="doc_fill" label="Send file" title={`Choose files to send to ${name}`} onClick={() => act({ type: "choose-files", device: id })} />
      )}
      {can("share") && <Send device={device} />}
      {device.commands.length > 0 && <Commands device={device} />}
    </div>
  );
}

/* ---------- Media ---------- */

function usePosition(media: Media | null) {
  const [, tick] = useState(0);
  const playing = media?.playing ?? false;
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [playing]);
  if (!media) return 0;
  return Math.min(media.length, media.position + (playing ? Date.now() - media.positionAt : 0));
}

function NowPlaying({ device, media }: { device: string; media: Media | null }) {
  const position = usePosition(media);
  const [seek, setSeek] = useState<number | null>(null);
  const shown = seek ?? position;

  if (!media || !media.title) {
    return (
      <Glass material="clear" radius={34} optics={{ blur: 3 }} legible className="span-2 span-tall" contentClassName="grid place-content-center justify-items-center gap-2 text-center">
        <Icon name="music_note_2" size={34} />
        <p className="font-semibold">Nothing playing</p>
      </Glass>
    );
  }

  const send = (command: "PlayPause" | "Next" | "Previous") => act({ type: "media", device, command });
  return (
    <Glass
      as="section"
      material="clear"
      radius={34}
      optics={{ blur: 3 }} legible
      className="span-2 span-tall"
      contentClassName="flex flex-col p-[calc(var(--u)*0.13)]"
      aria-label="Now playing"
    >
      <div className="flex items-start justify-between">
        {media.art ? (
          <img
            src={media.art}
            alt=""
            className="size-[calc(var(--u)*0.56)] rounded-[16px] object-cover shadow-[0_4px_14px_rgb(0_14_22/0.35),0_0_0_0.5px_rgb(255_255_255/0.25)] [corner-shape:superellipse(1.4)]"
          />
        ) : (
          <span className="grid size-[calc(var(--u)*0.56)] place-items-center rounded-[16px] bg-white/18">
            <Icon name="music_note_2" size={30} />
          </span>
        )}
        {media.players.length > 1 && (
          <Menu
            label="Choose player"
            className="btn h-7 px-2.5 text-foot"
            items={media.players.map((player) => ({
              label: player,
              selected: player === media.player,
              onSelect: () => act({ type: "media-player", device, player }),
            }))}
          >
            {media.player}
            <Icon name="chevron_down" size={11} />
          </Menu>
        )}
      </div>
      <div className="mt-auto min-w-0">
        <p className="truncate text-head font-semibold">{media.title}</p>
        <p className="truncate text-foot text-white/85">{media.artist || media.album}</p>
      </div>
      {media.length > 0 && (
        <div className="mt-1.5">
          <Scrubber
            label="Position"
            value={position}
            max={media.length}
            step={5000}
            text={clock}
            disabled={!media.canSeek}
            onInput={setSeek}
            onCommit={(v) => {
              setSeek(null);
              act({ type: "media-seek", device, position: Math.round(v) });
            }}
          />
          <div className="-mt-0.5 flex justify-between text-caption font-medium text-white/85 tabular-nums">
            <span>{clock(shown)}</span>
            <span>-{clock(media.length - shown)}</span>
          </div>
        </div>
      )}
      <div className="flex items-center justify-around">
        <Transport icon="backward_fill" label="Previous" size={27} onClick={() => send("Previous")} />
        <Transport icon={media.playing ? "pause_fill" : "play_fill"} label={media.playing ? "Pause" : "Play"} size={36} onClick={() => send("PlayPause")} />
        <Transport icon="forward_fill" label="Next" size={27} onClick={() => send("Next")} />
      </div>
    </Glass>
  );
}

function Transport({ icon, label, size, onClick }: { icon: GlyphName; label: string; size: number; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} className="btn btn-bare size-11 p-0" onClick={onClick}>
      <Icon name={icon} size={size} />
    </button>
  );
}

/* ---------- Round tiles ---------- */

interface RoundProps {
  icon: GlyphName;
  label: string;
  title: string;
  active?: boolean;
  onClick: () => void;
}

function Round({ icon, label, title, active, onClick }: RoundProps) {
  return (
    <div className="relative">
      {active && (
        <>
          <span className="ripple" />
          <span className="ripple [animation-delay:0.8s]" />
        </>
      )}
      <Glass
        as="button"
        material="clear"
        radius="full"
        className="h-full w-full [--press:1.06]"
        contentClassName="flex flex-col items-center justify-center gap-[calc(var(--u)*0.045)]"
        title={title}
        aria-label={title}
        onClick={onClick}
      >
        <Icon name={icon} size={30} className={cn("size-[calc(var(--u)*0.25)]", active && "ringing")} />
        <span className="text-[clamp(0.6875rem,calc(var(--u)*0.1),0.8125rem)] font-semibold">{label}</span>
      </Glass>
    </div>
  );
}

/* ---------- Clipboard ---------- */

/** Says what is on the clipboard without showing it, since it could be a password. */
const describe = (text: string | null) => {
  if (!text) return "Send what you copied";
  if (isLink(text)) return text.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
  return `${text.length} ${text.length === 1 ? "character" : "characters"} of text`;
};

function Clipboard({ device }: { device: Device }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const look = () => void backend.clipboard().then((t) => live && setText(t));
    look();
    const timer = setInterval(() => document.hasFocus() && look(), 2500);
    window.addEventListener("focus", look);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", look);
    };
  }, []);
  return (
    <Glass
      as="button"
      material="clear"
      radius="full"
      optics={{ blur: 2 }}
      legible
      className="span-2 [--press:1.025]"
      contentClassName="flex items-center gap-[calc(var(--u)*0.12)] pr-6 pl-[calc(var(--u)*0.19)] text-left"
      title={`Send this computer's clipboard to ${device.name}`}
      onClick={() => act({ type: "send-clipboard", device: device.id })}
    >
      <span className="grid size-[calc(var(--u)*0.62)] shrink-0 place-items-center rounded-full bg-white/94 text-[#2c3c45] shadow-[0_2px_8px_rgb(0_14_22/0.25)] [text-shadow:none]">
        <Icon name="doc_on_clipboard_fill" size={30} className="size-[calc(var(--u)*0.27)]" />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold">Send clipboard</span>
        <span className="block truncate text-foot text-white/85">{describe(text)}</span>
      </span>
    </Glass>
  );
}

/* ---------- Send ---------- */

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Glass as="section" material="clear" radius={34} optics={{ blur: 3 }} legible className="span-row" contentClassName="flex flex-col p-4 pt-3.5" aria-label={title}>
      <h2 className="mb-2.5 px-1.5 font-semibold">{title}</h2>
      {children}
    </Glass>
  );
}

function Send({ device }: { device: Device }) {
  const [text, setText] = useState("");
  const link = isLink(text);
  const send = () => {
    if (!text.trim()) return;
    act({ type: "share-text", device: device.id, text: text.trim() });
    setText("");
  };
  return (
    <Panel title={`Send to ${device.name}`}>
      <form
        className="relative min-h-[76px] flex-1 rounded-[22px] bg-white/16 shadow-[inset_0_0.5px_2px_rgb(0_14_22/0.3)] transition-shadow [corner-shape:superellipse(1.4)] focus-within:shadow-[0_0_0_2.5px_rgb(255_255_255/0.75)]"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey) return;
            e.preventDefault();
            send();
          }}
          placeholder="Paste a link or write a note"
          aria-label={`Link or note to send to ${device.name}`}
          className="scroll absolute inset-0 resize-none rounded-[inherit] bg-transparent py-3 pr-14 pl-4 text-[0.9375rem] placeholder:text-white/82"
        />
        <button
          type="submit"
          className="btn btn-accent btn-round absolute right-2 bottom-2 size-9 [text-shadow:none]"
          aria-label={link ? `Open link on ${device.name}` : "Send note"}
          disabled={!text.trim()}
        >
          <Icon name={link ? "link" : "arrow_up"} size={17} />
        </button>
      </form>
      <p className="mt-2.5 flex items-center gap-2 px-1.5 text-foot font-medium text-white/92">
        <Icon name="tray_arrow_down_fill" size={16} />
        Drop files anywhere in this window to send them
      </p>
    </Panel>
  );
}

function Commands({ device }: { device: Device }) {
  return (
    <Panel title={`Run on ${device.name}`}>
      <div className="flex flex-wrap gap-2">
        {device.commands.map((c) => (
          <button key={c.key} type="button" className="btn bg-white/16" title={c.command} onClick={() => act({ type: "run-command", device: device.id, key: c.key })}>
            <Icon name="play_fill" size={12} />
            {c.name}
          </button>
        ))}
      </div>
    </Panel>
  );
}

/* ---------- Helpers ---------- */

let lastRun = 0;
let pending = 0;

/** Sends at most one value every 60 ms, and always the final one. */
function throttle(run: (value: number) => void) {
  return (value: number) => {
    clearTimeout(pending);
    const wait = 60 - (Date.now() - lastRun);
    const go = () => {
      lastRun = Date.now();
      run(value);
    };
    if (wait <= 0) go();
    else pending = window.setTimeout(go, wait);
  };
}
