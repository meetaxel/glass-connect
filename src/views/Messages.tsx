import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { act } from "@/backend/store";
import type { Conversation, Device, Message } from "@/backend/types";
import { Glass } from "@/glass/Glass";
import { Avatar, Icon } from "@/icons/Icon";
import { stamp, when } from "@/lib/format";
import { useMedia } from "@/lib/prefs";
import { cn } from "@/utils/cn";
import { Blank } from "./States";

const title = (c: Conversation) => c.people.map((p) => p.name).join(", ");
const latest = (c: Conversation) => c.messages[c.messages.length - 1];

export function Messages({ device }: { device: Device }) {
  const narrow = useMedia("(max-width: 760px)");
  const [picked, setPicked] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => act({ type: "load-conversations", device: device.id }), [device.id]);

  const all = [...(device.conversations ?? [])]
    .filter((c) => c.messages.length)
    .sort((a, b) => latest(b).date - latest(a).date);
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? all.filter((c) => title(c).toLowerCase().includes(needle) || c.messages.some((m) => m.text.toLowerCase().includes(needle)))
    : all;
  const thread = writing ? null : (all.find((c) => c.id === picked) ?? (narrow ? null : all[0]) ?? null);

  const open = (id: string) => {
    setPicked(id);
    setWriting(false);
  };

  if (!device.reachable) return <Blank icon="chat_bubble_2_fill" title={`${device.name} is out of reach`} text="Messages live on the phone. They show up here when it is back on the network." />;
  if (!device.conversations) return <Blank icon="chat_bubble_2_fill" title="Reading messages" text={`Asking ${device.name} for its conversations.`} busy />;

  const list = (
    <Glass as="section" radius={30} className={cn("h-full", narrow ? "w-full" : "w-[290px] shrink-0")} contentClassName="flex flex-col" aria-label="Conversations">
      <div className="flex items-center gap-2 p-3">
        <label className="field min-h-9 flex-1 px-3">
          <Icon name="search" size={16} className="opacity-70" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search messages" className="w-0" />
        </label>
        <button
          type="button"
          className="btn btn-round size-9"
          aria-label="New message"
          onClick={() => {
            setWriting(true);
            setPicked(null);
          }}
        >
          <Icon name="square_pencil" size={18} />
        </button>
      </div>
      <ul className="scroll flex-1 px-2 pb-2">
        {shown.map((c) => {
          const last = latest(c);
          const on = thread?.id === c.id;
          return (
            <li key={c.id}>
              <button
                type="button"
                aria-current={on || undefined}
                className={cn(
                  "flex w-full items-center gap-3 rounded-[20px] px-2.5 py-2.5 text-left [corner-shape:superellipse(1.4)]",
                  on ? "bg-accent text-white" : "hover:bg-ink/8",
                )}
                onClick={() => open(c.id)}
              >
                <span className="relative">
                  <Avatar name={title(c)} photo={c.people[0]?.photo ?? null} size={42} />
                  {c.unread && !on && <i className="absolute -top-0.5 -left-0.5 size-3 rounded-full border-2 border-white bg-accent" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <b className="min-w-0 flex-1 truncate font-semibold">{title(c)}</b>
                    <span className={cn("shrink-0 text-caption", on ? "text-white/90" : "text-ink/65")}>{when(last.date)}</span>
                  </span>
                  <span className={cn("line-clamp-2 text-foot", on ? "text-white/90" : c.unread ? "font-medium" : "text-ink/70")}>
                    {last.outgoing && "You: "}
                    {last.text || "Attachment"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="px-3 py-6 text-center text-ink/70">{needle ? "Nothing matches" : "No conversations yet"}</li>}
      </ul>
    </Glass>
  );

  const pane = writing ? (
    <Compose device={device} people={all} onSent={() => setWriting(false)} onBack={narrow ? () => setWriting(false) : undefined} />
  ) : thread ? (
    <Thread key={thread.id} device={device.id} conversation={thread} onBack={narrow ? () => setPicked(null) : undefined} />
  ) : (
    <Glass radius={30} className="h-full flex-1" contentClassName="grid place-items-center text-ink/70">
      Pick a conversation
    </Glass>
  );

  if (narrow) return thread || writing ? pane : list;
  return (
    <div className="flex h-full gap-3">
      {list}
      {pane}
    </div>
  );
}

const HOUR = 3_600_000;

function Thread({ device, conversation, onBack }: { device: string; conversation: Conversation; onBack?: () => void }) {
  const { id, messages, people, unread } = conversation;
  const scroller = useRef<HTMLDivElement>(null);
  const count = messages.length;

  useEffect(() => act({ type: "load-thread", device, thread: id }), [device, id, unread]);

  const first = useRef(true);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: first.current ? "instant" : "smooth" });
    first.current = false;
  }, [count]);

  return (
    <Glass as="section" radius={30} className="h-full min-w-0 flex-1" aria-label={title(conversation)}>
      <div ref={scroller} className="scroll thread-scroll h-full rounded-[30px] px-5 pt-[84px] pb-[82px]">
        <div className="relative z-0 flex min-h-full flex-col justify-end">
          {messages.map((m, i) => (
            <Bubble key={m.id} message={m} before={messages[i - 1]} after={messages[i + 1]} />
          ))}
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
        <Glass nested radius="full" optics={{ blur: 3 }} contentClassName="pointer-events-auto flex items-center gap-2.5 py-1.5 pr-5 pl-1.5">
          {onBack && (
            <button type="button" className="btn btn-bare btn-round size-8" aria-label="All conversations" onClick={onBack}>
              <Icon name="chevron_left" size={18} />
            </button>
          )}
          <Avatar name={title(conversation)} photo={people[0]?.photo ?? null} size={36} />
          <span>
            <b className="block text-foot leading-tight font-semibold">{title(conversation)}</b>
            {people.length === 1 && people[0].address !== people[0].name && (
              <span className="block text-caption leading-tight text-ink/70">{people[0].address}</span>
            )}
          </span>
        </Glass>
      </div>

      <Composer label={`Message ${title(conversation)}`} onSend={(text) => act({ type: "send-message", device, thread: id, text })} />
    </Glass>
  );
}

function Bubble({ message, before, after }: { message: Message; before?: Message; after?: Message }) {
  const gap = !before || message.date - before.date > HOUR;
  const last = !after || after.outgoing !== message.outgoing || after.date - message.date > HOUR;
  return (
    <>
      {gap && <time className="my-3 text-center text-caption font-medium text-ink/70">{stamp(message.date)}</time>}
      <div
        className={cn(
          "bubble",
          message.outgoing ? "bubble-out self-end" : "self-start",
          last ? "bubble-tail mb-2" : "mb-[3px]",
        )}
      >
        {message.attachments > 0 && (
          <span className="flex items-center gap-1.5 font-medium">
            <Icon name="photo_fill" size={16} />
            {message.attachments === 1 ? "Attachment" : `${message.attachments} attachments`}
          </span>
        )}
        {message.text}
      </div>
      {last && message.outgoing && message.status !== "sent" && (
        <span className={cn("-mt-1 mb-2 self-end text-caption", message.status === "failed" ? "text-[var(--warn)]" : "text-ink/70")}>
          {message.status === "failed" ? "Not sent" : "Sending"}
        </span>
      )}
    </>
  );
}

function Composer({ label, onSend, disabled }: { label: string; onSend: (text: string) => void; disabled?: boolean }) {
  const [text, setText] = useState("");
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || disabled) return;
    onSend(text.trim());
    setText("");
  };
  return (
    <Glass
      as="form"
      nested
      radius="full"
      optics={{ blur: 2.5 }}
      className="glass-focus absolute inset-x-3 bottom-3"
      contentClassName="flex h-[46px] items-center gap-2 pr-[7px] pl-4.5"
      onSubmit={send as never}
    >
      <input
        className="min-w-0 flex-1 bg-transparent"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Text message"
        aria-label={label}
      />
      <button type="submit" className="btn btn-accent btn-round size-8" aria-label="Send" disabled={!text.trim() || disabled}>
        <Icon name="arrow_up" size={16} />
      </button>
    </Glass>
  );
}

function Compose({ device, people, onSent, onBack }: { device: Device; people: Conversation[]; onSent: () => void; onBack?: () => void }) {
  const [to, setTo] = useState("");
  const known = people.flatMap((c) => (c.people.length === 1 ? c.people : []));
  const needle = to.trim().toLowerCase();
  const exact = known.find((p) => p.name.toLowerCase() === needle || p.address === to.trim());
  const matches = exact || !needle ? [] : known.filter((p) => p.name.toLowerCase().includes(needle) || p.address.includes(needle)).slice(0, 5);
  const address = exact?.address ?? (/^\+?[\d\s()-]{3,}$/.test(to.trim()) ? to.trim() : null);

  return (
    <Glass as="section" radius={30} className="h-full min-w-0 flex-1" contentClassName="p-3" aria-label="New message">
      <div className="flex items-center gap-2">
        {onBack && (
          <button type="button" className="btn btn-bare btn-round" aria-label="All conversations" onClick={onBack}>
            <Icon name="chevron_left" size={18} />
          </button>
        )}
        <label className="field flex-1">
          <span className="text-ink/70">To</span>
          <input autoFocus value={to} onChange={(e) => setTo(e.target.value)} placeholder="Name or number" aria-label="Recipient" />
        </label>
      </div>
      <ul className="mt-2">
        {matches.map((p) => (
          <li key={p.address}>
            <button type="button" className="flex w-full items-center gap-3 rounded-[18px] px-3 py-2 text-left hover:bg-ink/8" onClick={() => setTo(p.name)}>
              <Avatar name={p.name} photo={p.photo} size={34} />
              <span>
                <b className="block font-semibold">{p.name}</b>
                <span className="block text-foot text-ink/70">{p.address}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Composer
        label="New message"
        disabled={!address}
        onSend={(text) => {
          act({ type: "new-message", device: device.id, address: address!, text });
          onSent();
        }}
      />
    </Glass>
  );
}
