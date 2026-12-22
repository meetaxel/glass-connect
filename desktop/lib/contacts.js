import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Names and pictures for phone numbers. KDE Connect's contacts plugin saves the
 * phone's address book as vCards, one folder per device; this reads them.
 */

const home = () => process.env.XDG_DATA_HOME || join(homedir(), ".local/share");

/** Numbers are compared by their last nine digits, so +46 70... equals 070... */
const tail = (number) => {
  const digits = number.replace(/\D/g, "");
  return digits.length >= 7 ? digits.slice(-9).replace(/^0+/, "") : digits;
};

const unescape = (text) => text.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();

const decode = (params, value) => {
  if (!/QUOTED-PRINTABLE/i.test(params)) return unescape(value);
  const bytes = value.replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return unescape(Buffer.from(bytes, "latin1").toString("utf8"));
};

export function parseCard(text) {
  const card = { name: "", numbers: [], photo: null };
  // Long lines are folded: a continuation starts with a space, or follows a trailing "=".
  const lines = text.replace(/=\r?\n(?=[^\r\n]*)/g, (m, at) => (/QUOTED-PRINTABLE/i.test(lineAt(text, at)) ? "" : m)).replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^(?:item\d+\.)?([A-Z-]+)((?:;[^:]*)?):(.*)$/i);
    if (!match) continue;
    const [, key, params, value] = match;
    switch (key.toUpperCase()) {
      case "FN":
        card.name = decode(params, value);
        break;
      case "N":
        card.name ||= decode(params, value).split(";").slice(0, 2).reverse().filter(Boolean).join(" ");
        break;
      case "TEL":
        card.numbers.push(value.replace(/^tel:/i, "").trim());
        break;
      case "PHOTO":
        if (/^data:image\//i.test(value)) card.photo = value;
        else if (/ENCODING=(B|BASE64)/i.test(params)) {
          card.photo = `data:image/${/PNG/i.test(params) ? "png" : "jpeg"};base64,${value.replace(/\s/g, "")}`;
        }
        break;
    }
  }
  return card;
}

const lineAt = (text, at) => text.slice(text.lastIndexOf("\n", at - 1) + 1, at);

export class Contacts {
  #books = new Map();

  /** Rereads the cards for one device. */
  async load(device) {
    const book = new Map();
    const folder = join(home(), "kpeoplevcard", `kdeconnect-${device}`);
    const files = await readdir(folder).catch(() => []);
    for (const file of files) {
      if (!/\.vc(f|ard)$/i.test(file)) continue;
      const card = parseCard(await readFile(join(folder, file), "utf8").catch(() => ""));
      for (const number of card.numbers) if (card.name) book.set(tail(number), card);
    }
    this.#books.set(device, book);
    return book.size;
  }

  person(device, address) {
    const card = this.#books.get(device)?.get(tail(address));
    return { name: card?.name || address, address, photo: card?.photo ?? null };
  }
}
