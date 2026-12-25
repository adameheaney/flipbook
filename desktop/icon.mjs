import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const INK = '#111111';
const TURNING = '#f81cb7';
const PAPER = '#ffffff';

const large = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><rect width="160" height="160" rx="36" fill="${PAPER}"/><g transform="translate(30 29)"><path transform="rotate(-9 50 50)" d="M6 26H76V96H6Z" fill="${INK}"/><g transform="rotate(5 50 50)"><path d="M25 6H77L95 24V76H25Z" fill="${TURNING}" stroke="${PAPER}" stroke-width="6"/><path d="M40.2 53.5Q48.2 42 56.2 53.5M65.8 53.5Q73.8 42 81.8 53.5" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/></g></g></svg>`;
const small = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><rect width="20" height="20" rx="4" fill="${PAPER}"/><g transform="translate(2 2)"><path d="M0 5H2V14H11V16H0Z" fill="${INK}"/><path d="M3 0H13L16 3V13H3Z" fill="${TURNING}"/><path d="M5 8.6Q6.5 5.6 8 8.6M11 8.6Q12.5 5.6 14 8.6" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/></g></svg>`;

const png = (size) => sharp(Buffer.from(size <= 32 ? small : large), { density: 72 * Math.ceil(size / 16) }).resize(size, size).png().toBuffer();

const sizes = [16, 20, 24, 32, 48, 64, 128, 256];
const pictures = await Promise.all(sizes.map(png));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let at = head.length;
sizes.forEach((size, i) => {
  const entry = 6 + 16 * i;
  head.writeUInt8(size % 256, entry);
  head.writeUInt8(size % 256, entry + 1);
  head.writeUInt16LE(1, entry + 4);
  head.writeUInt16LE(32, entry + 6);
  head.writeUInt32LE(pictures[i].length, entry + 8);
  head.writeUInt32LE(at, entry + 12);
  at += pictures[i].length;
});
fs.writeFileSync(path.join(HERE, 'icon.ico'), Buffer.concat([head, ...pictures]));
fs.writeFileSync(path.join(HERE, 'icon.png'), await png(512));

const mac = large.replace('viewBox="0 0 160 160"', 'viewBox="-19.4 -19.4 198.8 198.8"');
const macPng = (size) => sharp(Buffer.from(mac), { density: 72 * Math.ceil(size / 16) }).resize(size, size).png().toBuffer();
const entries = await Promise.all(Object.entries({ ic11: 32, ic12: 64, ic07: 128, ic13: 256, ic08: 256, ic14: 512, ic09: 512, ic10: 1024 }).map(async ([type, size]) => {
  const picture = await macPng(size);
  const start = Buffer.alloc(8);
  start.write(type, 0, 'ascii');
  start.writeUInt32BE(picture.length + 8, 4);
  return Buffer.concat([start, picture]);
}));
const icns = Buffer.alloc(8);
icns.write('icns', 0, 'ascii');
icns.writeUInt32BE(8 + entries.reduce((sum, entry) => sum + entry.length, 0), 4);
fs.writeFileSync(path.join(HERE, 'icon.icns'), Buffer.concat([icns, ...entries]));

const [width, height] = [328, 628];
const side = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${TURNING}"/><svg x="74" y="224" width="180" height="180" viewBox="0 0 160 160">${large.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg></svg>`;
const { data } = await sharp(Buffer.from(side)).removeAlpha().flip().raw().toBuffer({ resolveWithObject: true });
for (let i = 0; i < data.length; i += 3) [data[i], data[i + 2]] = [data[i + 2], data[i]];
const bmp = Buffer.alloc(54);
bmp.write('BM', 0, 'ascii');
bmp.writeUInt32LE(54 + data.length, 2);
bmp.writeUInt32LE(54, 10);
bmp.writeUInt32LE(40, 14);
bmp.writeInt32LE(width, 18);
bmp.writeInt32LE(height, 22);
bmp.writeUInt16LE(1, 26);
bmp.writeUInt16LE(24, 28);
bmp.writeUInt32LE(data.length, 34);
fs.writeFileSync(path.join(HERE, 'installerSide.bmp'), Buffer.concat([bmp, data]));
