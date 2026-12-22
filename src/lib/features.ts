/** Plain names for KDE Connect's plugins, grouped by who controls what. */

interface FeatureText {
  name: string;
  detail: string;
  /** Has its own page in KDE Connect's settings. */
  options?: boolean;
}

const TEXT: Record<string, FeatureText> = {
  battery: { name: "Battery", detail: "Show its charge here" },
  connectivity_report: { name: "Signal strength", detail: "Show its mobile network here" },
  notifications: { name: "Notifications", detail: "Show its notifications here", options: true },
  sms: { name: "Messages", detail: "Read and send texts from here" },
  telephony: { name: "Calls", detail: "Show who is calling" },
  contacts: { name: "Contacts", detail: "Put names to phone numbers" },
  sftp: { name: "File access", detail: "Browse its storage" },
  photo: { name: "Camera", detail: "Take a photo and save it here" },
  findmyphone: { name: "Ring", detail: "Make it play a sound" },
  mprisremote: { name: "Its media", detail: "Control what it is playing" },
  remotecontrol: { name: "Trackpad", detail: "Move its pointer from here" },
  remotekeyboard: { name: "Keyboard", detail: "Type on it from here" },
  remotecommands: { name: "Its commands", detail: "Run commands set up there" },
  remotesystemvolume: { name: "Its volume", detail: "Change its volume from here" },

  clipboard: { name: "Clipboard", detail: "Copy on one, paste on the other", options: true },
  share: { name: "Sharing", detail: "Send and receive files, links and text", options: true },
  ping: { name: "Ping", detail: "Send a test notification" },
  lockdevice: { name: "Locking", detail: "Lock each other's screens" },
  virtualmonitor: { name: "Second screen", detail: "Extend this desktop onto it" },
  bigscreen: { name: "TV voice control", detail: "Send voice commands to a TV" },

  mousepad: { name: "Pointer and typing", detail: "Let it move the pointer and type here" },
  mpriscontrol: { name: "Media on this computer", detail: "Let it control what plays here" },
  systemvolume: { name: "Volume of this computer", detail: "Let it change the volume here" },
  runcommand: { name: "Commands on this computer", detail: "Let it run commands you set up", options: true },
  presenter: { name: "Slide pointer", detail: "Let it point at slides on this screen" },
  findthisdevice: { name: "Find this computer", detail: "Let it make this computer play a sound", options: true },
  sendnotifications: { name: "Send notifications", detail: "Show this computer's notifications on it", options: true },
  pausemusic: { name: "Quiet for calls", detail: "Pause or mute this computer during calls", options: true },
  screensaver_inhibit: { name: "Stay awake", detail: "No screen saver while it is connected" },
  mmtelephony: { name: "Modem calls", detail: "Show calls to this computer's modem" },
  digitizer: { name: "Drawing tablet", detail: "Draw here with its screen" },
  shareinputdevices: { name: "Share pointer", detail: "Slide this pointer over to it", options: true },
  shareinputdevicesremote: { name: "Accept its pointer", detail: "Let its pointer slide over to here" },
};

const GROUPS = [
  {
    title: "What you see here",
    ids: "notifications battery connectivity_report sms telephony contacts sftp photo mprisremote remotesystemvolume remotecommands findmyphone remotecontrol remotekeyboard",
  },
  { title: "Both ways", ids: "clipboard share ping lockdevice virtualmonitor bigscreen" },
  {
    title: "What it may do to this computer",
    ids: "mousepad mpriscontrol systemvolume runcommand presenter findthisdevice sendnotifications pausemusic screensaver_inhibit mmtelephony digitizer shareinputdevices shareinputdevicesremote",
  },
];

export const featureText = (id: string): FeatureText => {
  const short = id.replace(/^kdeconnect_/, "");
  return TEXT[short] ?? { name: short.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), detail: "" };
};

export function groupFeatures<T extends { id: string }>(features: T[]) {
  const rest = new Map(features.map((f) => [f.id.replace(/^kdeconnect_/, ""), f]));
  const groups = GROUPS.map(({ title, ids }) => ({
    title,
    items: ids.split(" ").flatMap((id) => {
      const f = rest.get(id);
      rest.delete(id);
      return f ? [f] : [];
    }),
  }));
  if (rest.size) groups.push({ title: "Other", items: [...rest.values()] });
  return groups.filter((g) => g.items.length);
}
