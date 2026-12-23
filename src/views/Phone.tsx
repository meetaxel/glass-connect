import { useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { act } from "@/backend/store";
import type { Device, PhoneNotification } from "@/backend/types";
import { Glass } from "@/glass/Glass";
import { GlassText } from "@/glass/GlassText";
import { DeviceArt } from "@/icons/DeviceArt";
import { AppIcon, Icon, SignalBars } from "@/icons/Icon";
import { ago } from "@/lib/format";
import { useMedia } from "@/lib/prefs";

const RADIUS = { phone: 54, tablet: 40, laptop: 32, desktop: 32, tv: 32 };

/** The device itself, as a slab of clear glass lying on the wallpaper. */
export function Phone({ device }: { device: Device }) {
  const snug = useMedia("(min-width: 761px) and (max-width: 1040px)");
  const { battery, signal } = device;
  const digits = battery ? String(battery.charge) : "";
  const size = (snug ? 138 : 158) * (digits.length > 2 ? 0.78 : 1);

  return (
    <Glass
      as="section"
      material="clear"
      radius={RADIUS[device.kind]}
      optics={{ bezel: 32, depth: 70 }}
      className="control-slab"
      contentClassName="flex min-h-0 flex-col"
      aria-label={device.name}
    >
      <div className="flex h-5 items-center justify-between px-7 pt-9 text-foot font-semibold">
        {!device.reachable ? (
          <span>Out of reach</span>
        ) : signal ? (
          <span className="flex items-center gap-1.5">
            <SignalBars strength={signal.strength} />
            {signal.type}
          </span>
        ) : (
          <span />
        )}
        {battery && (
          <span className="flex items-center gap-1">
            {battery.charging && <Icon name="bolt_fill" size={12} />}
            {battery.charging ? "Charging" : "On battery"}
          </span>
        )}
      </div>

      <div className="mt-7 flex flex-col items-center">
        <h1 className="max-w-[80%] truncate text-head font-semibold">{device.name}</h1>
        {battery ? (
          <div className="-mt-1 flex items-start justify-center" role="img" aria-label={`Battery ${digits}%`}>
            <GlassText size={size}>{digits}</GlassText>
            <GlassText size={size * 0.33} className="-ml-4 mt-2.5">
              %
            </GlassText>
          </div>
        ) : (
          <DeviceArt kind={device.kind} seed={device.id} size={160} off={!device.reachable} className="my-1" />
        )}
      </div>

      {(device.reachable || device.notifications.length > 0) && <Notifications device={device} />}
    </Glass>
  );
}

function Notifications({ device }: { device: Device }) {
  const { notifications } = device;
  const clearable = notifications.filter((n) => n.dismissable);
  return (
    <>
      <div className="mt-2 flex h-8 items-center justify-between px-6 text-foot font-semibold">
        <h2>{notifications.length ? "Notifications" : "No notifications"}</h2>
        {clearable.length > 1 && (
          <button
            type="button"
            className="btn btn-bare h-7 px-2.5 text-foot font-semibold"
            onClick={() => clearable.forEach((n) => act({ type: "dismiss", device: device.id, notification: n.id }))}
          >
            Clear all
          </button>
        )}
      </div>
      <div className="scroll mx-2.5 mb-2.5 min-h-24 flex-1 rounded-t-[21px] rounded-b-[42px] p-0.5 max-[760px]:mb-4 max-[760px]:rounded-b-[21px]">
        <AnimatePresence initial={false} mode="popLayout">
          {notifications.map((n) => (
            <motion.div
              key={n.id}
              layout="position"
              className="note mb-2 last:mb-0"
              initial={{ scale: 0.9, y: -18, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ x: 70, scale: 0.94, opacity: 0, transition: { duration: 0.2 } }}
              transition={{ type: "spring", stiffness: 420, damping: 34 }}
            >
              <Note device={device.id} note={n} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}

/** Finds a sign-in code, so it can be copied without retyping. */
function codeIn(note: PhoneNotification) {
  const text = `${note.title} ${note.text}`;
  if (!/\b(code|kod|pin|otp|passcode|verification|verify)\b/i.test(text)) return null;
  return note.text.match(/\b(\d{3}[ -]\d{3}|\d{4,8})\b/)?.[1] ?? null;
}

function Note({ device, note }: { device: string; note: PhoneNotification }) {
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState("");
  const [copied, setCopied] = useState(false);
  const code = codeIn(note);

  const send = (e: FormEvent) => {
    e.preventDefault();
    if (reply.trim()) act({ type: "reply", device, notification: note.id, text: reply.trim() });
  };

  return (
    <div className="group p-3">
      <button
        type="button"
        className="flex w-full items-start gap-2.5 rounded-xl text-left"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <AppIcon app={note.app} src={note.icon} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <b className="min-w-0 flex-1 truncate font-semibold">{note.title || note.app}</b>
            {note.time && (
              <span className="shrink-0 text-caption text-ink/65 transition-opacity group-focus-within:opacity-0 group-hover:opacity-0">
                {ago(note.time)}
              </span>
            )}
          </span>
          <span className={open ? "block text-foot" : "line-clamp-2 text-foot"}>{note.text}</span>
        </span>
      </button>

      {note.dismissable && (
        <button
          type="button"
          aria-label={`Dismiss ${note.title || note.app}`}
          className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-ink/12 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-ink/20"
          onClick={() => act({ type: "dismiss", device, notification: note.id })}
        >
          <Icon name="xmark" size={11} />
        </button>
      )}

      {code && (
        <button
          type="button"
          className="btn mt-2 ml-[46px] h-7 px-3 text-foot"
          onClick={() => {
            navigator.clipboard?.writeText(code.replace(/\D/g, "")).then(
              () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              },
              () => undefined,
            );
          }}
        >
          <Icon name={copied ? "checkmark_alt" : "doc_on_doc"} size={13} />
          {copied ? "Copied" : `Copy ${code}`}
        </button>
      )}

      {open && note.replyable && (
        <form className="field mt-2.5 min-h-9 pr-1 pl-3.5" onSubmit={send}>
          <input
            autoFocus
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder={`Reply to ${note.title}`}
            aria-label={`Reply to ${note.title}`}
          />
          <button type="submit" className="btn btn-accent btn-round size-7" aria-label="Send reply" disabled={!reply.trim()}>
            <Icon name="arrow_up" size={14} />
          </button>
        </form>
      )}
    </div>
  );
}
