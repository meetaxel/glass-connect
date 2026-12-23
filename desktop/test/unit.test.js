import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Contacts, parseCard } from "../lib/contacts.js";
import { chassis, parseButtons, previewIn } from "../lib/system.js";

test("reads a contact card, including folded and encoded lines", () => {
  const card = parseCard(
    [
      "BEGIN:VCARD",
      "VERSION:2.1",
      "N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Bj=C3=B6rk;Sigr=C3=BAn;;;",
      "TEL;CELL:+354 555 0119",
      "PHOTO;ENCODING=BASE64;JPEG:/9j/4AAQ",
      " SkZJRg==",
      "END:VCARD",
    ].join("\r\n"),
  );
  assert.equal(card.name, "Sigrún Björk");
  assert.deepEqual(card.numbers, ["+354 555 0119"]);
  assert.equal(card.photo, "data:image/jpeg;base64,/9j/4AAQSkZJRg==");
});

test("matches a number however it is written", async () => {
  const data = await mkdtemp(join(tmpdir(), "gc-"));
  process.env.XDG_DATA_HOME = data;
  const folder = join(data, "kpeoplevcard", "kdeconnect-abc");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "1.vcf"), "BEGIN:VCARD\nFN:Maya Lindqvist\nTEL:070-555 01 42\nEND:VCARD\n");
  const contacts = new Contacts();
  assert.equal(await contacts.load("abc"), 1);
  assert.equal(contacts.person("abc", "+46705550142").name, "Maya Lindqvist");
  assert.equal(contacts.person("abc", "1819").name, "1819");
  await rm(data, { recursive: true });
});

test("puts the window buttons where GNOME has them", () => {
  assert.deepEqual(parseButtons(":minimize,maximize,close"), { side: "right", order: ["minimize", "maximize", "close"] });
  assert.deepEqual(parseButtons("close,minimize,maximize:appmenu"), { side: "left", order: ["close", "minimize", "maximize"] });
  assert.deepEqual(parseButtons("appmenu:close"), { side: "right", order: ["close"] });
  assert.deepEqual(parseButtons(null), { side: "right", order: ["minimize", "maximize", "close"] });
});

test("knows a laptop from a desktop", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gc-"));
  await writeFile(join(dir, "laptop"), "10\n");
  await writeFile(join(dir, "tower"), "3\n");
  assert.equal(await chassis(join(dir, "laptop")), "laptop");
  assert.equal(await chassis(join(dir, "tower")), "desktop");
  assert.equal(await chassis(join(dir, "missing")), "desktop");
  await rm(dir, { recursive: true });
});

/** A JPEG whose EXIF block carries a tiny second JPEG, the way cameras write them. */
function photo({ orientation = 1 } = {}) {
  const thumb = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const tiff = Buffer.alloc(8 + 2 + 12 + 4 + 2 + 24 + 4);
  tiff.write("MM", 0);
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  const entry = (at, tag, type, value) => {
    tiff.writeUInt16BE(tag, at);
    tiff.writeUInt16BE(type, at + 2);
    tiff.writeUInt32BE(1, at + 4);
    if (type === 3) tiff.writeUInt16BE(value, at + 8);
    else tiff.writeUInt32BE(value, at + 8);
  };
  const second = 8 + 2 + 12 + 4;
  tiff.writeUInt16BE(1, 8);
  entry(10, 0x0112, 3, orientation);
  tiff.writeUInt32BE(second, 22);
  tiff.writeUInt16BE(2, second);
  entry(second + 2, 0x0201, 4, tiff.length);
  entry(second + 14, 0x0202, 4, thumb.length);
  const body = Buffer.concat([Buffer.from("Exif\0\0"), tiff, thumb]);
  const size = Buffer.alloc(2);
  size.writeUInt16BE(body.length + 2);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), size, body, Buffer.alloc(8)]);
}

test("takes the small preview out of a photo", () => {
  assert.deepEqual(previewIn(photo()), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  const turned = previewIn(photo({ orientation: 6 }));
  assert.ok(turned.length > 4, "keeps the orientation");
  assert.equal(turned.readUInt16BE(30), 6, "orientation tag, after the JPEG header");
  assert.equal(previewIn(Buffer.from("not a picture at all, sorry")), null);
});
