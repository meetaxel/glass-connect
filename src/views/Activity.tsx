import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { act, useApp } from "@/backend/store";
import type { Notice, Transfer } from "@/backend/types";
import { Glass } from "@/glass/Glass";
import { Icon, Ring, type GlyphName } from "@/icons/Icon";

const GLYPH: Record<Notice["icon"], GlyphName> = {
  check: "checkmark_circle_fill",
  clipboard: "doc_on_clipboard_fill",
  link: "link",
  text: "chat_bubble_fill",
  ping: "dot_radiowaves_left_right",
  photo: "camera_fill",
  command: "play_fill",
  lock: "lock_fill",
  warning: "exclamationmark_triangle_fill",
  file: "folder_fill",
};

/** Transfers that finished in the last moment, so success gets a beat on screen. */
function useJustFinished(transfers: Transfer[]) {
  const [recent, setRecent] = useState<Transfer | null>(null);
  const seen = useRef(new Map<string, Transfer["state"]>());
  useEffect(() => {
    for (const t of transfers) {
      const before = seen.current.get(t.id);
      seen.current.set(t.id, t.state);
      if (before !== "running" || (t.state !== "done" && t.state !== "failed")) continue;
      setRecent(t);
      setTimeout(() => setRecent((r) => (r?.id === t.id ? null : r)), 3200);
    }
  }, [transfers]);
  return recent;
}

/** One pill for whatever is happening right now. */
export function Activity({ raised }: { raised: boolean }) {
  const transfers = useApp((s) => s.transfers);
  const notice = useApp((s) => s.notice);
  const call = useApp((s) => s.call);
  const finished = useJustFinished(transfers);
  const running = transfers.filter((t) => t.state === "running");

  let key = "";
  let body: ReactNode = null;

  if (call) {
    key = `call-${call.state}`;
    body = (
      <>
        <span className="grid size-9 place-items-center rounded-full bg-[var(--good)] text-white">
          <Icon name="phone_fill" size={18} className={call.state === "ringing" ? "ringing" : undefined} />
        </span>
        <Text
          title={call.who}
          detail={{ ringing: `Calling ${call.deviceName}`, talking: `On ${call.deviceName}`, missed: `Missed call on ${call.deviceName}` }[call.state]}
        />
      </>
    );
  } else if (running.length) {
    const known = running.filter((t) => t.progress !== null);
    const total = known.reduce((sum, t) => sum + (t.total || 1), 0);
    const progress = known.length ? known.reduce((sum, t) => sum + t.progress! * (t.total || 1), 0) / total : null;
    const [t] = running;
    key = "transfer";
    body = (
      <>
        <Ring progress={progress} size={36}>
          <Icon name={t.direction === "send" ? "arrow_up" : "arrow_down"} size={15} />
        </Ring>
        <Text
          title={running.length === 1 ? t.name : `${running.length} files`}
          detail={
            (t.direction === "send" ? `To ${t.deviceName}` : `From ${t.deviceName}`) +
            (progress !== null ? `, ${Math.round(progress * 100)}%` : "")
          }
        />
        {running.length === 1 && t.cancellable && (
          <button type="button" className="btn btn-round size-8" aria-label="Cancel transfer" onClick={() => act({ type: "cancel-transfer", id: t.id })}>
            <Icon name="xmark" size={13} />
          </button>
        )}
      </>
    );
  } else if (notice) {
    key = `notice-${notice.id}`;
    body = (
      <>
        <Icon name={GLYPH[notice.icon]} size={22} className={notice.icon === "warning" ? "ml-1 text-[var(--warn)]" : "ml-1 text-accent"} />
        <Text title={notice.text} />
        {notice.open && (
          <button type="button" className="btn h-8" onClick={() => act({ type: "open-path", path: notice.open!.path })}>
            {notice.open.label}
          </button>
        )}
      </>
    );
  } else if (finished) {
    const ok = finished.state === "done";
    key = `done-${finished.id}`;
    body = (
      <>
        <Icon
          name={ok ? "checkmark_circle_fill" : "exclamationmark_triangle_fill"}
          size={24}
          className={ok ? "ml-0.5 text-[var(--good)]" : "ml-0.5 text-[var(--warn)]"}
        />
        <Text title={finished.name} detail={!ok ? "Did not arrive" : finished.direction === "send" ? `Sent to ${finished.deviceName}` : `Received from ${finished.deviceName}`} />
        {ok && finished.path && (
          <button type="button" className="btn h-8" onClick={() => act({ type: "open-path", path: finished.path! })}>
            Open
          </button>
        )}
      </>
    );
  }

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4"
      style={{ bottom: raised ? 96 : 24 }}
    >
      <AnimatePresence mode="popLayout">
        {body && (
          <motion.div
            key={key}
            className="pointer-events-auto max-w-full"
            initial={{ scale: 0.6, y: 36, "--mat": 0 } as never}
            animate={{ scale: 1, y: 0, "--mat": 1 } as never}
            exit={{ scale: 0.8, y: 20, "--mat": 0, transition: { duration: 0.18 } } as never}
            transition={{ type: "spring", stiffness: 460, damping: 28 }}
          >
            <Glass material="thick" radius="full" contentClassName="flex min-h-[54px] items-center gap-3 py-2 pr-2.5 pl-2.5">
              {body}
            </Glass>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Text({ title, detail }: { title: string; detail?: string }) {
  return (
    <span className="min-w-0 pr-2">
      <span className="block max-w-72 truncate font-semibold">{title}</span>
      {detail && <span className="block truncate text-foot text-ink/75 tabular-nums">{detail}</span>}
    </span>
  );
}
