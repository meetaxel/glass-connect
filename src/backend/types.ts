/**
 * The contract between the interface and whatever is feeding it.
 *
 * Two backends speak this language: `desktop` (KDE Connect over D-Bus, running in
 * the Electron main process) and `demo` (simulated devices, for the browser).
 */

export type DeviceKind = "phone" | "tablet" | "laptop" | "desktop" | "tv";
export type PairState = "none" | "requested" | "incoming" | "paired";

export interface PhoneNotification {
  id: string;
  app: string;
  title: string;
  text: string;
  icon: string | null;
  /** When it arrived. Null if it was already there when we connected. */
  time: number | null;
  dismissable: boolean;
  replyable: boolean;
}

export interface Media {
  players: string[];
  player: string;
  title: string;
  artist: string;
  album: string;
  art: string | null;
  playing: boolean;
  canSeek: boolean;
  /** Milliseconds. */
  length: number;
  position: number;
  /** Clock time at which `position` was true. */
  positionAt: number;
  /** 0 to 100. */
  volume: number;
}

export interface Sink {
  name: string;
  label: string;
  volume: number;
  max: number;
  muted: boolean;
}

export interface RemoteCommand {
  key: string;
  name: string;
  command: string;
}

export interface Message {
  id: string;
  text: string;
  date: number;
  outgoing: boolean;
  status: "sending" | "sent" | "failed";
  /** Number of pictures or files that came with it. */
  attachments: number;
}

export interface Person {
  name: string;
  address: string;
  photo: string | null;
}

export interface Conversation {
  id: string;
  people: Person[];
  unread: boolean;
  /** Oldest first. Holds only the latest message until the thread is opened. */
  messages: Message[];
  complete: boolean;
}

export interface Place {
  name: string;
  path: string;
}

export interface Storage {
  mounted: boolean;
  mounting: boolean;
  error: string | null;
  places: Place[];
}

export interface FileEntry {
  name: string;
  path: string;
  kind: "folder" | "image" | "video" | "audio" | "document" | "archive" | "other";
  size: number;
  modified: number;
  thumbnail: string | null;
}

export interface Feature {
  id: string;
  enabled: boolean;
  /** The plugin is running right now, so its controls will work. */
  active: boolean;
}

export interface Device {
  id: string;
  name: string;
  kind: DeviceKind;
  reachable: boolean;
  pair: PairState;
  verificationKey: string | null;
  battery: { charge: number; charging: boolean } | null;
  /** Strength is 0 to 4, or -1 when unknown. */
  signal: { type: string; strength: number } | null;
  features: Feature[];
  notifications: PhoneNotification[];
  media: Media | null;
  sinks: Sink[];
  commands: RemoteCommand[];
  locked: boolean | null;
  storage: Storage;
  /** Null until first asked for. */
  conversations: Conversation[] | null;
  ringing: boolean;
}

export interface Transfer {
  id: string;
  device: string | null;
  deviceName: string;
  name: string;
  direction: "send" | "receive";
  state: "running" | "done" | "failed" | "cancelled";
  /** 0 to 1, or null when the daemon has not said. */
  progress: number | null;
  total: number;
  speed: number;
  started: number;
  path: string | null;
  cancellable: boolean;
}

export interface Call {
  device: string;
  deviceName: string;
  who: string;
  state: "ringing" | "talking" | "missed";
}

export interface Daemon {
  /** missing: not installed. stopped: installed but not on the bus. */
  status: "connecting" | "running" | "stopped" | "missing";
  version: string | null;
  /** The name other devices see. */
  name: string;
  addresses: string[];
}

export interface DesktopInfo {
  wallpaper: string | null;
  accent: string | null;
  /** Side of the title bar the window buttons sit on, as set in GNOME. */
  buttons: { side: "left" | "right"; order: ("minimize" | "maximize" | "close")[] };
  maximized: boolean;
  /** What this computer is, to draw it. */
  chassis: "laptop" | "desktop";
  startAtLogin: boolean;
  keepInTray: boolean;
  version: string;
}

export interface Notice {
  id: number;
  icon: "check" | "clipboard" | "link" | "text" | "ping" | "photo" | "command" | "lock" | "warning" | "file";
  text: string;
  open?: { label: string; path: string };
}

export interface AppState {
  daemon: Daemon;
  desktop: DesktopInfo | null;
  devices: Device[];
  transfers: Transfer[];
  call: Call | null;
  notice: Notice | null;
}

export type BackendEvent =
  | { type: "daemon"; daemon: Partial<Daemon> }
  | { type: "desktop"; desktop: Partial<DesktopInfo> }
  | { type: "device"; device: Device }
  | { type: "device-gone"; id: string }
  | { type: "transfer"; transfer: Transfer }
  | { type: "call"; call: Call | null }
  | { type: "notice"; notice: Omit<Notice, "id"> };

export type MediaCommand = "PlayPause" | "Next" | "Previous";
export type ClickKind =
  | "singleclick"
  | "doubleclick"
  | "rightclick"
  | "middleclick"
  | "backclick"
  | "singlehold"
  | "singlerelease";

export interface KeyStroke {
  key?: string;
  /** Index into KDE Connect's special key table. */
  special?: number;
  shift?: boolean;
  ctrl?: boolean;
  alt?: boolean;
}

export type Action =
  | { type: "start-daemon" }
  | { type: "search" }
  | { type: "pair"; device: string }
  | { type: "accept-pair"; device: string }
  | { type: "reject-pair"; device: string }
  | { type: "unpair"; device: string }
  | { type: "ring"; device: string }
  | { type: "ping"; device: string }
  | { type: "lock"; device: string; locked: boolean }
  | { type: "take-photo"; device: string }
  | { type: "send-clipboard"; device: string }
  | { type: "share-text"; device: string; text: string }
  | { type: "share-files"; device: string; files: { name: string; path: string; size: number }[] }
  | { type: "choose-files"; device: string }
  | { type: "cancel-transfer"; id: string }
  | { type: "dismiss"; device: string; notification: string }
  | { type: "reply"; device: string; notification: string; text: string }
  | { type: "media"; device: string; command: MediaCommand }
  | { type: "media-seek"; device: string; position: number }
  | { type: "media-volume"; device: string; volume: number }
  | { type: "media-player"; device: string; player: string }
  | { type: "sink-volume"; device: string; sink: string; volume: number }
  | { type: "sink-mute"; device: string; sink: string; muted: boolean }
  | { type: "run-command"; device: string; key: string }
  | { type: "mount"; device: string }
  | { type: "open-path"; path: string }
  | { type: "load-conversations"; device: string }
  | { type: "load-thread"; device: string; thread: string }
  | { type: "send-message"; device: string; thread: string; text: string }
  | { type: "new-message"; device: string; address: string; text: string }
  | { type: "set-feature"; device: string; feature: string; enabled: boolean }
  | { type: "configure-feature"; device: string; feature: string }
  | { type: "pointer-move"; device: string; dx: number; dy: number }
  | { type: "pointer-scroll"; device: string; dx: number; dy: number }
  | { type: "pointer-click"; device: string; kind: ClickKind }
  | { type: "key"; device: string; stroke: KeyStroke }
  | { type: "set-name"; name: string }
  | { type: "set-addresses"; addresses: string[] }
  | { type: "window"; command: "minimize" | "maximize" | "close" }
  | { type: "set-desktop"; startAtLogin?: boolean; keepInTray?: boolean }
  | { type: "simulate"; what: "call" | "pair" | "message" };

export interface Backend {
  readonly kind: "desktop" | "demo";
  start(emit: (event: BackendEvent) => void): void;
  act(action: Action): void;
  list(device: string, path: string): Promise<FileEntry[]>;
  /** Text on this computer's clipboard, or null if we may not look. */
  clipboard(): Promise<string | null>;
}
