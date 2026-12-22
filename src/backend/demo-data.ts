import coverEstuary from "@/assets/covers/0.webp";
import coverFerry from "@/assets/covers/1.webp";
import coverHills from "@/assets/covers/2.webp";
import coverFrost from "@/assets/covers/3.webp";
import type { Conversation, Device, Feature, FileEntry, Media, Message } from "./types";

const rollModules = import.meta.glob<string>("@/assets/roll/*.webp", { eager: true, import: "default" });
export const ROLL = Object.keys(rollModules)
  .sort()
  .map((k) => rollModules[k]);

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const start = Date.now();

const features = (ids: string, active = true): Feature[] =>
  ids.split(" ").map((id) => ({ id: `kdeconnect_${id}`, enabled: true, active }));

const PHONE =
  "battery clipboard connectivity_report contacts findmyphone mousepad mpriscontrol mprisremote notifications " +
  "pausemusic photo ping presenter remotecontrol remotekeyboard runcommand sftp share sms systemvolume telephony";
const COMPUTER =
  "battery clipboard findmyphone findthisdevice lockdevice mousepad mpriscontrol mprisremote notifications ping " +
  "remotecommands remotecontrol remotesystemvolume runcommand share systemvolume";

export const TRACKS: Pick<Media, "title" | "artist" | "album" | "art" | "length">[] = [
  { title: "Slow Water", artist: "Hanna Ekvall", album: "Estuary", art: coverEstuary, length: 222_000 },
  { title: "Night Ferry", artist: "Oskar Lund", album: "Last Crossing", art: coverFerry, length: 257_000 },
  { title: "Teal Hills", artist: "Sunday Printshop", album: "Big Orange", art: coverHills, length: 178_000 },
  { title: "Frostwork", artist: "Ida Marsh", album: "Veins", art: coverFrost, length: 305_000 },
];

let messageId = 0;
export const message = (outgoing: boolean, text: string, date: number, attachments = 0): Message => ({
  id: `m${++messageId}`,
  text,
  date,
  outgoing,
  status: "sent",
  attachments,
});

const conversations = (): Conversation[] => [
  {
    id: "maya",
    people: [{ name: "Maya Lindqvist", address: "+46 70 555 01 42", photo: ROLL[5] }],
    unread: true,
    complete: true,
    messages: [
      message(false, "Just checked in. The cabin is ridiculous, you can see the glacier from the bathtub", start - 17 * HOUR),
      message(true, "Jealous. Did the key box code work?", start - 17 * HOUR + 2 * MIN),
      message(false, "Third try. My fingers were frozen", start - 17 * HOUR + 3 * MIN),
      message(true, "Road 1 is open again past Vík, so I should be there by four", start - 48 * MIN),
      message(true, "Stopping for cinnamon rolls on the way. Want one?", start - 47 * MIN),
      message(false, "Get two", start - 44 * MIN),
      message(false, "Can you send me the photo of the church? The one with the red roof", start - 3 * MIN),
    ],
  },
  {
    id: "jonas",
    people: [{ name: "Jonas Berg", address: "+46 73 555 01 77", photo: null }],
    unread: false,
    complete: true,
    messages: [
      message(false, "Fed the cat. She screamed at me for ten minutes first", start - 27 * HOUR),
      message(true, "That's how you know she likes you", start - 26.8 * HOUR),
      message(false, "There's a parcel for you at my place, looks like the lens", start - 5 * HOUR),
      message(true, "Finally! I'll pick it up on Sunday", start - 4.9 * HOUR),
    ],
  },
  {
    id: "mum",
    people: [{ name: "Mum", address: "+46 70 555 01 03", photo: null }],
    unread: false,
    complete: true,
    messages: [
      message(true, "Landed, roads are clear", start - 2 * DAY),
      message(false, "Good. Wear the wool socks", start - 2 * DAY + 4 * MIN),
      message(false, "The thick ones", start - 2 * DAY + 5 * MIN),
    ],
  },
  {
    id: "sigrun",
    people: [{ name: "Sigrún, cabin", address: "+354 555 0119", photo: null }],
    unread: false,
    complete: true,
    messages: [
      message(
        false,
        "Checkout is at 11. Please leave the key in the box and close the gate, the sheep know how to open it",
        start - 3 * DAY,
      ),
      message(true, "Will do, thank you!", start - 3 * DAY + 20 * MIN),
    ],
  },
  {
    id: "1819",
    people: [{ name: "1819", address: "1819", photo: null }],
    unread: false,
    complete: true,
    messages: [message(false, "Your sign-in code is 482 901. It expires in 10 minutes.", start - 41 * MIN)],
  },
];

const blankStorage = { mounted: false, mounting: false, error: null, places: [] };

export const PLACES = [
  { name: "Camera", path: "/storage/emulated/0/DCIM/Camera" },
  { name: "All files", path: "/storage/emulated/0" },
];

export const demoDevices = (): Device[] => [
  {
    id: "pixel",
    name: "Pixel 9 Pro",
    kind: "phone",
    reachable: true,
    pair: "paired",
    verificationKey: "7C41E09B",
    battery: { charge: 82, charging: false },
    signal: { type: "5G", strength: 3 },
    features: features(PHONE),
    notifications: [
      {
        id: "n1",
        app: "Messages",
        title: "Maya Lindqvist",
        text: "Can you send me the photo of the church? The one with the red roof",
        icon: null,
        time: start - 3 * MIN,
        dismissable: true,
        replyable: true,
      },
      {
        id: "n2",
        app: "Maps",
        title: "Route 1, Vík to Höfn",
        text: "Open. Icy patches expected after 18:00.",
        icon: null,
        time: start - 26 * MIN,
        dismissable: true,
        replyable: false,
      },
      {
        id: "n3",
        app: "Messages",
        title: "1819",
        text: "Your sign-in code is 482 901. It expires in 10 minutes.",
        icon: null,
        time: start - 41 * MIN,
        dismissable: true,
        replyable: false,
      },
      {
        id: "n4",
        app: "Photos",
        title: "Backup complete",
        text: "9 new photos from today are saved.",
        icon: null,
        time: start - 72 * MIN,
        dismissable: true,
        replyable: false,
      },
    ],
    media: {
      players: ["Spotify", "Podcasts"],
      player: "Spotify",
      ...TRACKS[0],
      playing: true,
      canSeek: true,
      position: 84_000,
      positionAt: start,
      volume: 62,
    },
    sinks: [],
    commands: [],
    locked: null,
    storage: { mounted: false, mounting: false, error: null, places: [] },
    conversations: conversations(),
    ringing: false,
  },
  {
    id: "laptop",
    name: "framework-13",
    kind: "laptop",
    reachable: true,
    pair: "paired",
    verificationKey: "19F2A6D0",
    battery: { charge: 64, charging: true },
    signal: null,
    features: features(COMPUTER),
    notifications: [
      {
        id: "l1",
        app: "Terminal",
        title: "Build finished",
        text: "mkdocs build took 12.4 s",
        icon: null,
        time: start - 9 * MIN,
        dismissable: true,
        replyable: false,
      },
    ],
    media: {
      players: ["Firefox"],
      player: "Firefox",
      ...TRACKS[2],
      playing: false,
      canSeek: true,
      position: 31_000,
      positionAt: start,
      volume: 40,
    },
    sinks: [
      { name: "speakers", label: "Laptop speakers", volume: 45, max: 100, muted: false },
      { name: "dock", label: "USB dock", volume: 70, max: 100, muted: true },
    ],
    commands: [
      { key: "c1", name: "Sync notes", command: "rclone sync ~/Notes drive:notes" },
      { key: "c2", name: "Restart docs server", command: "systemctl --user restart mkdocs" },
      { key: "c3", name: "Suspend", command: "systemctl suspend" },
    ],
    locked: false,
    storage: blankStorage,
    conversations: null,
    ringing: false,
  },
  {
    id: "tablet",
    name: "Galaxy Tab S9",
    kind: "tablet",
    reachable: false,
    pair: "paired",
    verificationKey: null,
    battery: null,
    signal: null,
    features: features(PHONE, false),
    notifications: [],
    media: null,
    sinks: [],
    commands: [],
    locked: null,
    storage: blankStorage,
    conversations: null,
    ringing: false,
  },
  {
    id: "nearby",
    name: "Nothing Phone",
    kind: "phone",
    reachable: true,
    pair: "none",
    verificationKey: null,
    battery: null,
    signal: null,
    features: [],
    notifications: [],
    media: null,
    sinks: [],
    commands: [],
    locked: null,
    storage: blankStorage,
    conversations: null,
    ringing: false,
  },
];

const photoName = (time: number) => {
  const d = new Date(time);
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    `PXL_${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}` +
    `_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.jpg`
  );
};

const ROOT = PLACES[1].path;
const folder = (path: string, days: number): FileEntry => ({
  name: path.split("/").pop()!,
  path: `${ROOT}/${path}`,
  kind: "folder",
  size: 0,
  modified: start - days * DAY,
  thumbnail: null,
});
const file = (path: string, kind: FileEntry["kind"], size: number, days: number): FileEntry => ({
  ...folder(path, days),
  kind,
  size,
});

export const TREE: Record<string, FileEntry[]> = {
  "": [folder("DCIM", 0), folder("Documents", 6), folder("Download", 1), folder("Movies", 90), folder("Music", 14), folder("Pictures", 2), folder("Recordings", 3)],
  "/DCIM": [folder("DCIM/Camera", 0), folder("DCIM/Panoramas", 20)],
  "/DCIM/Panoramas": [],
  "/DCIM/Camera": ROLL.map((thumbnail, i) => {
    const time = start - (1.2 + i * 2.7) * HOUR;
    const name = photoName(time);
    return {
      name,
      path: `${ROOT}/DCIM/Camera/${name}`,
      kind: "image" as const,
      size: 3_400_000 + ((i * 1_370_000) % 2_900_000),
      modified: time,
      thumbnail,
    };
  }),
  "/Documents": [
    file("Documents/packing list.txt", "document", 1_240, 6),
    file("Documents/rental agreement.pdf", "document", 412_000, 4),
    file("Documents/south coast.gpx", "other", 88_400, 5),
  ],
  "/Download": [
    file("Download/ferry ticket.pdf", "document", 184_000, 3),
    file("Download/cabin booking.pdf", "document", 96_300, 8),
    file("Download/offline map, south.zip", "archive", 218_000_000, 2),
  ],
  "/Movies": [file("Movies/drone, glacier tongue.mp4", "video", 486_000_000, 90)],
  "/Music": [folder("Music/Estuary", 14), file("Music/Night Ferry.flac", "audio", 31_200_000, 14)],
  "/Music/Estuary": [file("Music/Estuary/01 Slow Water.flac", "audio", 27_800_000, 14)],
  "/Pictures": [folder("Pictures/Screenshots", 2)],
  "/Pictures/Screenshots": [],
  "/Recordings": [file("Recordings/geysir.wav", "audio", 12_600_000, 3), file("Recordings/surf at night.wav", "audio", 48_100_000, 3)],
};
export { ROOT };
