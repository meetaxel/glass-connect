export function bytes(n: number) {
  if (n < 1000) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let i = -1;
  do {
    n /= 1000;
    i++;
  } while (n >= 1000 && i < units.length - 1);
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${units[i]}`;
}

/** 194000 -> "3:14" */
export function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const tail = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${tail}` : `${m}:${tail}`;
}

/** "now", "4 min", "2 h", then a date. */
export function ago(time: number, now = Date.now()) {
  const min = Math.floor((now - time) / 60000);
  if (min < 1) return "now";
  if (min < 60) return `${min} min`;
  if (min < 60 * 24) return `${Math.floor(min / 60)} h`;
  return new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** Time today, weekday this week, date before that. For conversation lists. */
export function when(time: number) {
  const then = new Date(time);
  const now = new Date();
  if (sameDay(then, now)) return then.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const days = (now.getTime() - time) / 86400000;
  if (days < 6) return then.toLocaleDateString(undefined, { weekday: "short" });
  return then.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** "Today 14:02", for separators inside a thread. */
export function stamp(time: number) {
  const then = new Date(time);
  const now = new Date();
  const hm = then.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (sameDay(then, now)) return `Today ${hm}`;
  if (sameDay(then, new Date(now.getTime() - 86400000))) return `Yesterday ${hm}`;
  return `${then.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}, ${hm}`;
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  if (!words.length) return "";
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

/** Shortens a long file name in the middle, so its start and extension stay readable. */
export function shorten(name: string, max = 30) {
  if (name.length <= max) return name;
  const tail = name.slice(-11);
  return `${name.slice(0, max - tail.length - 1).trimEnd()}…${tail.trimStart()}`;
}

export const isLink = (text: string) => /^(https?:\/\/|www\.)\S+$/i.test(text.trim());
