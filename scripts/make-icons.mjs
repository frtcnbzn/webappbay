// Generates the store's PNG icons with no dependencies. Run: node scripts/make-icons.mjs
import { deflateSync } from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};

const rect = (x0, y0, x1, y1) => (u, v) => u >= x0 && u <= x1 && v >= y0 && v <= y1;
const tri = (ax, ay, bx, by, cx, cy) => (u, v) => {
  const d = (px, py, qx, qy) => (u - qx) * (py - qy) - (px - qx) * (v - qy);
  const d1 = d(ax, ay, bx, by), d2 = d(bx, by, cx, cy), d3 = d(cx, cy, ax, ay);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};
// Down arrow dropping into a tray, inside the maskable safe zone (centre 60%).
const glyph = [
  rect(0.46, 0.26, 0.54, 0.5),
  tri(0.36, 0.46, 0.64, 0.46, 0.5, 0.6),
  rect(0.28, 0.66, 0.72, 0.72),
  rect(0.28, 0.58, 0.34, 0.72),
  rect(0.66, 0.58, 0.72, 0.72),
];

function png(size, width = size) {
  const raw = Buffer.alloc(size * (width * 4 + 1));
  const SS = 3;
  for (let y = 0; y < size; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      let hit = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const u = (x - (width - size) / 2 + (sx + 0.5) / SS) / size, v = (y + (sy + 0.5) / SS) / size;
          if (glyph.some((f) => f(u, v))) hit++;
        }
      const a = hit / (SS * SS);
      const t = y / size; // vertical indigo -> violet gradient
      const bg = [79 + 60 * t, 70 + 10 * t, 229 - 10 * t];
      const o = y * (width * 4 + 1) + 1 + x * 4;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round(bg[i] * (1 - a) + 255 * a);
      raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]);
}

const out = new URL("../src/static/icons/", import.meta.url);
await mkdir(out, { recursive: true });
for (const s of [180, 192, 512]) {
  await writeFile(new URL(`icon-${s}.png`, out), png(s));
  console.log(`icons/icon-${s}.png`);
}
await writeFile(new URL("og.png", out), png(630, 1200)); // 1200x630 social card
console.log("icons/og.png");
